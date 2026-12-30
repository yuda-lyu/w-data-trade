import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'
import sumRange from './sumRange.mjs'


/**
 * 計算各週期之ATS(Average Trade Size，平均單筆成交額)
 *
 * ats(i)=NumberOfTrades(i)>0 ? QuoteAssetVolume(i)/NumberOfTrades(i) : 0
 * atsRatio為當根ats相對最近len根(含當根)簡單平均之倍數，baseline為0(視窗內各根ats皆為0，與其前之資料無關)時回1；atsChange為當根ats相對前一根之變化率，前一根ats為0時回0
 * 第一筆對應輸入索引len-1，資料筆數n小於len+1時該期vs回空陣列
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcAts.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、QuoteAssetVolume、NumberOfTrades欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取QuoteAssetVolume/NumberOfTrades欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,atsRatio,atsChange}；視窗內有NumberOfTrades極小而使ats溢位之根，或前一根ats極小而使商溢位者，各該欄為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', QuoteAssetVolume: 33441599, NumberOfTrades: 46046 },
 *     { time: '2020-01-01T04:00:00', QuoteAssetVolume: 15032938, NumberOfTrades: 29738 },
 *     { time: '2020-01-01T08:00:00', QuoteAssetVolume: 20445895, NumberOfTrades: 32476 },
 *     { time: '2020-01-01T12:00:00', QuoteAssetVolume: 14890182, NumberOfTrades: 29991 },
 * ]
 *
 * calcAts(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T08:00:00', atsRatio: 1.0146995613283087, atsChange: 0.2454075213472537 },
 *         //     { time: '2020-01-01T12:00:00', atsRatio: 0.9129026732554982, atsChange: -0.21138421472562993 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcAts = (() => {

    //ATS (Average Trade Size) = QuoteAssetVolume / NumberOfTrades = 平均單筆成交額 (USDT)
    //反映「大戶介入 vs 散戶 FOMO」之單筆規模維度, 與既有 volumn 系列完全互補
    //
    //len = baseline SMA 視窗期數 (n 根; 每根4hr時為 n × 4hr)
    //atsRatio  = ats[i] / SMA(ats, len)       (相對 N 期均值倍數, 跨時期可比, 對應 d12 vol_volumeSpike 的 atsSpike)
    //atsChange = (ats[i] - ats[i-1]) / ats[i-1]  (相對前一根%變化, 抓突發大單事件)
    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6,
        '2day': 12,
        '4day': 24,
        '7day': 42,
        '15day': 90,
        '30day': 180,
    }

    //caRaws, 逐根檢核並計算各根之ATS(與週期無關, 由各期共用)
    let caRaws = (arr) => {

        let kQuoteVol = 'QuoteAssetVolume'
        let kNumTrades = 'NumberOfTrades'

        //n
        let n = size(arr)

        //計算各根 raw ATS
        //nt=0 時 ats=0 (d12 行為; ETH 4hr 不會踩到, 防呆而已)
        let atss = new Array(n).fill(0)
        for (let i = 0; i < n; i++) {
            chkBar(arr, i)
            let qv = arr[i][kQuoteVol]
            let nt = arr[i][kNumTrades]

            //check
            chkField(qv, i, '.QuoteAssetVolume')
            chkField(nt, i, '.NumberOfTrades')

            if (nt > 0) {
                atss[i] = qv / nt
            }
            //else: atss[i] = 0 (預設值)
        }

        return atss
    }

    let caAts = (arr, len, getAtss) => {

        //n
        let n = size(arr)

        //check, 需 len 根供 SMA baseline + 至少 1 根算 atsChange
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'

        //atss, 各根之ATS
        let atss = getAtss()

        //rolling SMA baseline (視窗 [i-len+1, i] 之 ATS 均值)
        //running sum 維護, 第一個 baseline 對應 index = len-1
        //nAts, 視窗內不為0之根數: 全為0時和視為0(滾動和於此留有捨入之殘差而不為0, 其值隨資料之起點而異)
        let sumAts = 0
        let nAts = 0
        for (let i = 0; i < len; i++) {
            sumAts += atss[i]
            if (atss[i] !== 0) {
                nAts++
            }
        }

        //calcRatio, 當根 ATS 對視窗均值之比; 視窗內有溢位之 ATS(成交筆數極小)者均值不是有限數值, 為null
        let calcRatio = (ats) => {
            let baseline = nAts > 0 ? sumAts / len : 0
            if (baseline === 0) {
                return 1
            }
            return Number.isFinite(baseline) ? finOrNull(ats / baseline) : null
        }

        //rs
        let rs = []

        //第一筆 atsRatio 對應 index = len-1, atsChange 對應 index = len-1 (需 len-2 之前根存在)
        {
            let i = len - 1
            let ats = atss[i]
            let atsRatio = calcRatio(ats)
            //i = 0 (len = 1) 無前根可比, atsChange 為 0 (同 atrChange、BBwidthChange、dcWidthChange 首筆無前值為 0 之慣例); 否則 atss[-1] 為 undefined 使結果為 NaN
            let atsPrev = i >= 1 ? atss[i - 1] : 0
            let atsChange = atsPrev !== 0 ? (ats - atsPrev) / atsPrev : 0

            rs.push({
                time: arr[i][kTime],
                atsRatio,
                atsChange: finOrNull(atsChange),
            })
        }

        //後續 i >= len
        for (let i = len; i < n; i++) {
            //視窗滑動: 排掉 i-len, 加上 i
            sumAts = sumAts - atss[i - len] + atss[i]
            if (atss[i] !== 0) {
                nAts++
            }
            if (atss[i - len] !== 0) {
                nAts--
            }
            if (!Number.isFinite(sumAts)) { //溢位後減去舊值不能復原, 改由視窗內重加
                sumAts = sumRange(atss, i - len + 1, i)
            }

            let ats = atss[i]
            let atsRatio = calcRatio(ats)

            let atsPrev = atss[i - 1]
            let atsChange = atsPrev !== 0 ? (ats - atsPrev) / atsPrev : 0

            rs.push({
                time: arr[i][kTime],
                atsRatio,
                atsChange: finOrNull(atsChange),
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caAtss = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //getAtss, 第一個筆數足夠之期別始計算, 只計算一次
        let getAtss = once(() => caRaws(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caAts
            let rs = caAts(arr, len, getAtss)

            //push
            rrs.push({
                period,
                len,
                vs: rs,
            })
            // console.log('rrs', rrs)

        })

        return rrs
    }

    let calcAts = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00",...,"QuoteAssetVolume":33441599.81960844,"NumberOfTrades":46046,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caAtss
        let rs = caAtss(arr, opt)

        return rs
    }

    return calcAts
})()


export default calcAts
