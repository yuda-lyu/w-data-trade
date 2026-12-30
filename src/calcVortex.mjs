import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之Vortex Indicator(VI+/VI-，Etienne Botes與Douglas Siepman原始定義)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，直接讀取輸入arr內High、Low、Close欄位計算，資料筆數不足len+1根時，該期vs為空陣列
 * 各期第1筆對應輸入索引len(因每根計算VM+/VM-/TR皆需前一根資料，故自輸入索引1起算，累積滿len根視窗後才有第1筆輸出)，其後逐根對齊至最後一根
 * sum(TR)為0(視窗內各根TR皆為0，與其前之資料無關)時，VI+與VI-皆直接給0以避免除以0
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcVortex.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 保留參數(與同系列calc函式介面一致)，目前函式內部未使用
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外函式內部未使用其他鍵值
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,VIplus,VIminus,VIdiff,VIsum}；視窗內之TR和極小而使商溢位者各該欄為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', High: 105, Low: 95, Close: 100 },
 *     { time: '2020-01-01T04:00:00', High: 110, Low: 100, Close: 108 },
 *     { time: '2020-01-01T08:00:00', High: 112, Low: 104, Close: 106 },
 *     { time: '2020-01-01T12:00:00', High: 109, Low: 101, Close: 103 },
 * ]
 *
 * calcVortex(arr, 'Close')
 *     .then((rs) => {
 *         let r = rs.find((v) => v.period === '12hr')
 *         console.log(r)
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     {
 *         //       time: '2020-01-01T12:00:00',
 *         //       VIplus: 1.2307692307692308,
 *         //       VIminus: 0.8461538461538461,
 *         //       VIdiff: 0.3846153846153847,
 *         //       VIsum: 2.076923076923077
 *         //     }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcVortex = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6, // 1 day = 6 * 4 hours
        '2day': 12, // 2 days = 12 * 4 hours
        '4day': 24, // 4 days = 24 * 4 hours
        '7day': 42, // 7 days = 42 * 4 hours
    }

    //caBars, 逐根檢核並計算各根之 vm+/vm-/tr, 取用索引i代表「第i根K所計算的量」(需要i-1; 與週期無關, 由各期共用)
    let caBars = (arr) => {

        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //n
        let n = size(arr)

        let vps = new Array(n).fill(0)
        let vms = new Array(n).fill(0)
        let trs = new Array(n).fill(0)
        chkBar(arr, 0) //第0根只作前一根使用, 不經下列迴圈之檢核
        for (let i = 1; i < n; i++) {

            chkBar(arr, i)
            let h = arr[i][kHigh]
            let l = arr[i][kLow]
            let cPrev = arr[i - 1][kClose]
            let hPrev = arr[i - 1][kHigh]
            let lPrev = arr[i - 1][kLow]

            //check
            chkField(h, i, '.High')
            chkField(l, i, '.Low')
            chkField(cPrev, i - 1, '.Close')
            chkField(hPrev, i - 1, '.High')
            chkField(lPrev, i - 1, '.Low')

            //VM+ / VM-
            vps[i] = Math.abs(h - lPrev)
            vms[i] = Math.abs(l - hPrev)

            //TR
            let tr1 = Math.abs(h - l)
            let tr2 = Math.abs(h - cPrev)
            let tr3 = Math.abs(l - cPrev)
            trs[i] = Math.max(tr1, tr2, tr3)

        }

        return { vps, vms, trs }
    }

    let caVortex = (arr, len, getBars) => {

        //n
        let n = size(arr)

        //check
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'

        //用running sum維持 period 內 sum(VM+), sum(VM-), sum(TR)
        let sumVp = 0 //sum(VM+)
        let sumVm = 0 //sum(VM-)
        let sumTr = 0 //sum(TR)
        let nTr = 0 //視窗內TR不為0之根數: 全為0時和視為0(滾動和於此留有捨入之殘差而不為0, 其值隨資料之起點而異)

        //每根的 vm+/vm-/tr, 視窗滑動時據以扣掉最舊那根
        let { vps, vms, trs } = getBars()

        //rs
        let rs = []
        for (let i = 1; i < n; i++) {

            //加入running sum
            sumVp += vps[i]
            sumVm += vms[i]
            sumTr += trs[i]
            if (trs[i] !== 0) {
                nTr++
            }

            //維護視窗大小, 視窗涵蓋的指標是(i-len+1)至i, 所以移動視窗後皆要扣掉已超出視窗的前1個也就是(i-len)位置的值, 且因為計算量從i=1才開始, 故使用idxDrop>=1
            let idxDrop = i - len
            if (idxDrop >= 1) {
                sumVp -= vps[idxDrop]
                sumVm -= vms[idxDrop]
                sumTr -= trs[idxDrop]
                if (trs[idxDrop] !== 0) {
                    nTr--
                }
            }

            //check, 視窗未滿len, 需要累積到i>=len才有len根量
            if (i < len) {
                continue
            }

            //VI+ / VI-
            let VIplus = null
            let VIminus = null
            if (nTr === 0 || sumTr === 0) {
                //極端情況，避免除以0
                VIplus = 0
                VIminus = 0
            }
            else {
                VIplus = sumVp / sumTr
                VIminus = sumVm / sumTr
            }

            //push
            rs.push({
                time: arr[i][kTime],
                VIplus: finOrNull(VIplus), //TR極小而商溢位者為null, 下三欄同
                VIminus: finOrNull(VIminus),
                VIdiff: finOrNull(VIplus - VIminus),
                VIsum: finOrNull(VIplus + VIminus),
            })

        }
        // console.log('rs', rs)

        return rs
    }

    let caVortexs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //getBars, 第一個筆數足夠之期別始計算, 只計算一次
        let getBars = once(() => caBars(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caVortex
            let rs = caVortex(arr, len, getBars)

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

    let calcVortex = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,"Volumn":4657.972543,"CloseTime":"2020-01-01T03:59:59","QuoteAssetVolume":33441599.81960844,"NumberOfTrades":46046,"TakerBuyBaseAssetVolume":2161.591103,"TakerBuyQuoteAssetVolume":15520451.66291961},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,"Volumn":2091.720176,"CloseTime":"2020-01-01T07:59:59","QuoteAssetVolume":15032938.06298061,"NumberOfTrades":29738,"TakerBuyBaseAssetVolume":1010.628114,"TakerBuyQuoteAssetVolume":7263338.98247078},
        //   {"time":"2020-01-01T08:00:00","Open":7195.24,"High":7245,"Low":7175.46,"Close":7225.01,"Volumn":2833.74918,"CloseTime":"2020-01-01T11:59:59","QuoteAssetVolume":20445895.8017956,"NumberOfTrades":32476,"TakerBuyBaseAssetVolume":1548.865619,"TakerBuyQuoteAssetVolume":11176594.41972043},
        //   {"time":"2020-01-01T12:00:00","Open":7225,"High":7236.27,"Low":7199.11,"Close":7209.83,"Volumn":2061.295051,"CloseTime":"2020-01-01T15:59:59","QuoteAssetVolume":14890182.27509305,"NumberOfTrades":29991,"TakerBuyBaseAssetVolume":1049.711236,"TakerBuyQuoteAssetVolume":7582850.37593562},
        //   ...
        // ]

        // //pickValue
        // let vs = pickValue(arr, key) //轉為 { time, value }

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caVortexs
        let rs = caVortexs(arr, opt)

        return rs
    }

    return calcVortex
})()


export default calcVortex
