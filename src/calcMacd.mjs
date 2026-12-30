import isNumber from 'lodash-es/isNumber.js'
import size from 'lodash-es/size.js'
import get from 'lodash-es/get.js'
import pickValue from './pickValue.mjs'
import caEma from './caEma.mjs'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'


/**
 * 計算各週期之指數平滑異同移動平均線MACD(Moving Average Convergence Divergence)
 *
 * 各週期len為基準倍率(根數為本，任何每根時長下不變)，實際採用快線期數fastPeriod=len*12、慢線期數slowPeriod=len*26、訊號線期數signalPeriod=len*9(即標準MACD(12,26,9)之等比放大)
 * DIF(快線)為收盤價快線EMA減慢線EMA，DEM(慢線，即訊號線)為DIF之EMA，OSC(柱狀動能)為DIF減DEM
 * 資料筆數n小於len或小於slowPeriod+signalPeriod-1時，該期vs為空陣列；此時有缺time或Close之列者亦先回空陣列，不reject(筆數足夠者有缺漏即reject)
 * 各期第1筆對應輸入索引35*len-2(即(slowPeriod-1)+(signalPeriod-1))，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcMacd.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time(字串)與Close；筆數足夠之期，任一元素不是物件(null、陣列之空洞、數字、字串等)、沒有time、time不是字串或Close不是有效數字即reject `invalid data`；Close之絕對值大於1e15者reject `invalid arr[i][key]: must be a number with an absolute value of at most 1e15`
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外未讀取其他鍵值(保留參數)
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,DIF,DEM,OSC}
 * @example
 *
 * //收盤價1至34之等差序列，time自2020-01-01T00:00:00起每根間隔4小時
 * let arr = []
 * for (let i = 0; i < 34; i++) {
 *     let d = new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000)
 *     arr.push({ time: d.toISOString().slice(0, 19), Close: i + 1 })
 * }
 *
 * calcMacd(arr, 'Close')
 *     .then((rs) => {
 *         let r = rs.find((v) => v.period === '4hr')
 *         console.log(r)
 *         // => {
 *         //   period: '4hr',
 *         //   len: 1,
 *         //   vs: [ { time: '2020-01-06T12:00:00', DIF: 7, DEM: 7, OSC: 0 } ]
 *         // }
 *         //其餘各期(8hr,12hr,16hr,20hr,1day)因資料筆數未達門檻(35*len-2)，vs皆為[]
 *     })
 *
 */
let calcMacd = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '4hr': 1,
        '8hr': 2,
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6, // 1 day = 6 * 4 hours, 若1day, 此時MACD的26根k線代表26日
    }

    let caMacd = (arr, len, opt = {}) => {

        //n
        let n = size(arr)

        //check
        if (n < len) {
            return []
        }

        let kTime = 'time'
        // let kHigh = 'High'
        // let kLow = 'Low'
        let kClose = 'Close'

        //pickValue
        let vs = pickValue(arr, kClose) //轉為 { time, value }

        //params, base by standard MACD(12, 26, 9)
        let fastPeriod = Math.floor(len * 12)
        let slowPeriod = Math.floor(len * 26)
        let signalPeriod = Math.floor(len * 9)

        //check
        if (n < slowPeriod + signalPeriod - 1) {
            return []
        }

        //ensure
        if (slowPeriod <= fastPeriod) slowPeriod = fastPeriod + 1
        if (signalPeriod < 1) signalPeriod = 1
        // console.log('fastPeriod', fastPeriod)
        // console.log('slowPeriod', slowPeriod)
        // console.log('signalPeriod', signalPeriod)
        // console.log('n', n)

        //Fast EMA
        let emasFast = caEma(vs, fastPeriod, { norm: false })
        // console.log('emasFast', last(emasFast), size(emasFast), n)

        //Slow EMA
        let emasSlow = caEma(vs, slowPeriod, { norm: false })
        // console.log('emasSlow', last(emasSlow), size(emasSlow), n)

        //firstFastIndex, firstSlowIndex
        let firstFastIndex = (fastPeriod - 1)
        let firstSlowIndex = (slowPeriod - 1)

        //difs(Fast-Slow); 逐根取值以索引取元素, 不用lodash之字串路徑(路徑逐根不同, 每次皆須重新解析, 萬根級K線耗時約十倍)
        let difs = []
        for (let i = slowPeriod - 1; i < n; i++) {

            //t
            let t = get(vs[i], kTime, null)
            // console.log('t', t)

            //f
            let f = null
            if (i >= firstFastIndex) {
                f = get(emasFast[i - firstFastIndex], 'param', null)
            }
            // console.log('f', f)

            //s
            let s = null
            if (i >= firstSlowIndex) {
                s = get(emasSlow[i - firstSlowIndex], 'param', null)
            }
            // console.log('s', s)

            //push
            if (isNumber(f) && isNumber(s)) {
                let v = f - s
                difs.push({
                    time: t,
                    value: v,
                })
            }
            else {
                throw new Error(`invalid data`)
            }

        }
        // console.log('difs', last(difs), size(difs), n)

        //dems
        let dems = caEma(difs, signalPeriod, { norm: false })
        // console.log('dems', last(dems), size(dems), n)

        //firstDifIndex, firstDemIndex
        let firstDifIndex = slowPeriod - 1
        let firstDemIndex = (slowPeriod - 1) + (signalPeriod - 1)

        //rs
        let rs = []
        for (let i = 0; i < n; i++) {

            //t
            let t = get(vs[i], kTime, null)
            // console.log('t', t)

            //dif
            let dif = null
            if (i >= firstDifIndex) {
                dif = get(difs[i - firstDifIndex], 'value', null)
            }
            // console.log('dif', dif)

            //dem
            let dem = null
            if (i >= firstDemIndex) {
                dem = get(dems[i - firstDemIndex], 'param', null)
            }
            // console.log('dmf', dem)

            //osc
            let osc = null // Histogram (Bar)
            if (isNumber(dif) && isNumber(dem)) {
                osc = dif - dem
            }
            // console.log('osc', osc)

            //DIF: 快線, 趨勢有沒有開始動
            //DEM(DEA): 慢線, 趨勢有沒有被確認
            //OSC(MACD柱狀): 動能, 兩者差距有多大
            if (isNumber(dif) && isNumber(dem) && isNumber(osc)) {
                rs.push({
                    time: t,
                    DIF: dif,
                    DEM: dem,
                    OSC: osc,
                })
            }

        }
        // console.log('rs', last(rs), size(rs), n)

        return rs
    }

    let caMacds = (vs, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caMacd
            let rs = caMacd(vs, len, opt)

            //push
            rrs.push({
                period,
                len,
                vs: rs,
            })

        })

        return rrs
    }

    let calcMacd = async(arr, key, opt = {}) => {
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

        //caMacds
        let rs = caMacds(arr, opt)

        return rs
    }

    return calcMacd
})()


export default calcMacd
