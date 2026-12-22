import isNumber from 'lodash-es/isNumber.js'
import size from 'lodash-es/size.js'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import isFiniteNum from './isFiniteNum.mjs'


/**
 * 計算各週期之ATS(Average Trade Size，平均單筆成交額)
 *
 * ats(i)=NumberOfTrades(i)>0 ? QuoteAssetVolume(i)/NumberOfTrades(i) : 0
 * atsRatio為當根ats相對最近len根(含當根)簡單平均之倍數，baseline為0時回1；atsChange為當根ats相對前一根之變化率，前一根ats為0時回0
 * 第一筆對應輸入索引len-1，資料筆數n小於len+1時該期vs回空陣列
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcAts.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、QuoteAssetVolume、NumberOfTrades欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取QuoteAssetVolume/NumberOfTrades欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本指標用不用〕)即reject `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,atsRatio,atsChange}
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

    let caAts = (arr, len, opt = {}) => {

        //check
        if (!isNumber(len)) {
            throw new Error(`len is not a number`)
        }

        //n
        let n = size(arr)

        //check, 需 len 根供 SMA baseline + 至少 1 根算 atsChange
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        let kQuoteVol = 'QuoteAssetVolume'
        let kNumTrades = 'NumberOfTrades'

        //計算各根 raw ATS
        //nt=0 時 ats=0 (d12 行為; ETH 4hr 不會踩到, 防呆而已)
        let atss = new Array(n).fill(0)
        for (let i = 0; i < n; i++) {
            let qv = arr[i][kQuoteVol]
            let nt = arr[i][kNumTrades]

            //check
            if (!isFiniteNum(qv)) {
                throw new Error(`invalid arr[${i}].QuoteAssetVolume: must be a finite number`)
            }
            if (!isFiniteNum(nt)) {
                throw new Error(`invalid arr[${i}].NumberOfTrades: must be a finite number`)
            }

            if (nt > 0) {
                atss[i] = qv / nt
            }
            //else: atss[i] = 0 (預設值)
        }

        //rolling SMA baseline (視窗 [i-len+1, i] 之 ATS 均值)
        //running sum 維護, 第一個 baseline 對應 index = len-1
        let sumAts = 0
        for (let i = 0; i < len; i++) {
            sumAts += atss[i]
        }

        //rs
        let rs = []

        //第一筆 atsRatio 對應 index = len-1, atsChange 對應 index = len-1 (需 len-2 之前根存在)
        {
            let i = len - 1
            let ats = atss[i]
            let baseline = sumAts / len
            let atsRatio = baseline !== 0 ? ats / baseline : 1
            //i = 0 (len = 1) 無前根可比, atsChange 為 0 (同 atrChange、BBwidthChange、dcWidthChange 首筆無前值為 0 之慣例); 否則 atss[-1] 為 undefined 使結果為 NaN
            let atsPrev = i >= 1 ? atss[i - 1] : 0
            let atsChange = atsPrev !== 0 ? (ats - atsPrev) / atsPrev : 0

            rs.push({
                time: arr[i][kTime],
                atsRatio,
                atsChange,
            })
        }

        //後續 i >= len
        for (let i = len; i < n; i++) {
            //視窗滑動: 排掉 i-len, 加上 i
            sumAts = sumAts - atss[i - len] + atss[i]

            let ats = atss[i]
            let baseline = sumAts / len
            let atsRatio = baseline !== 0 ? ats / baseline : 1

            let atsPrev = atss[i - 1]
            let atsChange = atsPrev !== 0 ? (ats - atsPrev) / atsPrev : 0

            rs.push({
                time: arr[i][kTime],
                atsRatio,
                atsChange,
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caAtss = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriods(KP, opt)

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caAts
            let rs = caAts(arr, len, opt)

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
