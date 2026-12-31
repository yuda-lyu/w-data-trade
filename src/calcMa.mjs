import size from 'lodash-es/size.js'
import slice from 'lodash-es/slice.js'
import sumBy from 'lodash-es/sumBy.js'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import pickValue from './pickValue.mjs'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import finOrNull from './finOrNull.mjs'
import NORM_BASES from './normBases.mjs'


/**
 * 計算各週期之移動平均MA(Moving Average)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，資料筆數不足該期len時，該期vs為空陣列
 * 各期第1筆對應輸入索引len-1，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcMa.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為非空陣列：非陣列reject `invalid arr: must be an array`，空陣列reject `invalid arr: must be a non-empty array`)，各元素需含time與計算所用之數值欄位；元素不是物件(null、陣列之空洞、數字、字串等)、沒有time、time不是字串或該欄之值為NaN、不是數字者(缺漏、null、空字串、文字、布林等)略過該元素而不reject，其餘照序計算(故各期之視窗以留下之元素計數)；該欄之值為Infinity、-Infinity(含'1e400'等轉為無限大之數字字串)或絕對值大於1e15者不略過，reject `invalid arr[i][key]: must be a number with an absolute value of at most 1e15`
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.norm出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcMa')，未給則用console.warn，預設未給
 * @param {Boolean} [opt.norm=false] 輸入是否將param改為均線與現值之偏離比例(MA-現值)/現值布林值，預設false；只收true與false(不收1、0、'true'、'y'等)，非預期之輸入視為未給而改用預設
 * @param {String} [opt.normBase='value'] 輸入opt.norm為true時偏離比例之分母字串，須恰為'value'(現值，現值為0時給0；只適用於恆正之欄位)或'meanAbs'(同一視窗len根之絕對值之平均，不小於0，為0時給0；供會變號或可接近0之欄位使用，例如買量減賣量之差及其占比)，區分大小寫、只收原始字串，undefined與null視為未給(取預設'value')；給了而無效者reject `invalid opt.normBase: must be one of 'value', 'meanAbs'`(訊息不含傳入之值)；不論opt.norm之值一律檢核，opt.norm不為true時不影響輸出
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,param}；opt.norm為true且opt.normBase為'value'而現值極小使商溢位者param為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 7173.32 },
 *     { time: '2020-01-01T04:00:00', Close: 7195.23 },
 *     { time: '2020-01-01T08:00:00', Close: 7225.01 },
 *     { time: '2020-01-01T12:00:00', Close: 7209.83 },
 *     { time: '2020-01-01T16:00:00', Close: 7188.77 },
 *     { time: '2020-01-01T20:00:00', Close: 7200.85 },
 * ]
 *
 * calcMa(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '1day',
 *         //   len: 6,
 *         //   vs: [ { time: '2020-01-01T20:00:00', param: 7198.835 } ]
 *         // }
 *     })
 *
 */
let calcMa = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '1day': 6, // 1 day = 6 * 4 hours
        '2day': 12, // 2 days = 12 * 4 hours
        '4day': 24, // 4 days = 24 * 4 hours
        '7day': 42, // 7 days = 42 * 4 hours
        '15day': 90, // 15 days = 90 * 4 hours
        '30day': 180, // 30 days = 180 * 4 hours
    }

    //norm, normBase, 由caMas經getOptReader讀取一次(見其處)
    let caMa = (vs, len, norm, normBase) => {

        //n
        let n = size(vs)

        //check
        if (n < len) {
            return []
        }

        //rs
        let rs = []
        for (let i = len - 1; i < n; i++) {

            //indStart
            let indStart = i - len + 1
            indStart = Math.max(indStart, 0)

            //indEnd
            let indEnd = i + 1
            indEnd = Math.min(indEnd, n)

            //prs
            let prs = slice(vs, indStart, indEnd)
            // console.log('prs', prs)

            //sum
            let sum = sumBy(prs, 'value')
            // console.log('sum', sum)

            //ma
            let ma = sum / len

            //diffMa
            let diffMa = ma - vs[i].value //ma-現在

            //ratioDiffMa
            let ratioDiffMa = 0
            if (vs[i].value !== 0) {
                ratioDiffMa = diffMa / vs[i].value
            }

            //param
            let param = ma
            if (norm) {
                param = ratioDiffMa
            }
            if (norm && normBase === 'meanAbs') {

                //mabs, 同一視窗之絕對值平均(不小於0; 為0即視窗內全為0, 偏離亦為0)
                let mabs = sumBy(prs, (v) => Math.abs(v.value)) / len

                param = mabs === 0 ? 0 : diffMa / mabs
            }

            //r
            let r = {
                time: vs[i].time,
                param: finOrNull(param), //opt.norm為true而現值極小, 商溢位者為null
            }

            //push
            rs.push(r)

        }

        return rs
    }

    let caMas = (vs, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcMa', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE_INT)

        //norm, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 布林只收true與false
        let norm = rd('norm', false, (v) => typeof v === 'boolean', 'a boolean', 'false')

        //normBase, 偏離比例之分母('value'為現值, 'meanAbs'為同一視窗之絕對值平均; K3之例外, 決定偏離比例之分母之定義: 給了而非此二者即拋, 不改用預設, 訊息不含傳入之值), 不論norm之值一律檢核
        let normBase = rd.strictEnum('normBase', NORM_BASES[0], NORM_BASES)

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caMa
            let rs = caMa(vs, len, norm, normBase)

            //push
            rrs.push({
                period,
                len,
                vs: rs,
            })

        })

        return rrs
    }

    let calcMa = async (arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,"Volumn":4657.972543,"CloseTime":"2020-01-01T03:59:59","QuoteAssetVolume":33441599.81960844,"NumberOfTrades":46046,"TakerBuyBaseAssetVolume":2161.591103,"TakerBuyQuoteAssetVolume":15520451.66291961},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,"Volumn":2091.720176,"CloseTime":"2020-01-01T07:59:59","QuoteAssetVolume":15032938.06298061,"NumberOfTrades":29738,"TakerBuyBaseAssetVolume":1010.628114,"TakerBuyQuoteAssetVolume":7263338.98247078},
        //   {"time":"2020-01-01T08:00:00","Open":7195.24,"High":7245,"Low":7175.46,"Close":7225.01,"Volumn":2833.74918,"CloseTime":"2020-01-01T11:59:59","QuoteAssetVolume":20445895.8017956,"NumberOfTrades":32476,"TakerBuyBaseAssetVolume":1548.865619,"TakerBuyQuoteAssetVolume":11176594.41972043},
        //   {"time":"2020-01-01T12:00:00","Open":7225,"High":7236.27,"Low":7199.11,"Close":7209.83,"Volumn":2061.295051,"CloseTime":"2020-01-01T15:59:59","QuoteAssetVolume":14890182.27509305,"NumberOfTrades":29991,"TakerBuyBaseAssetVolume":1049.711236,"TakerBuyQuoteAssetVolume":7582850.37593562},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //pickValue
        let vs = pickValue(arr, key) //轉為 { time, value }

        //caMas
        let rs = caMas(vs, opt)

        return rs
    }

    return calcMa
})()


export default calcMa
