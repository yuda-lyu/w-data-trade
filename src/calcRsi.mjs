import isNumber from 'lodash-es/isNumber.js'
import size from 'lodash-es/size.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import isFiniteNum from './isFiniteNum.mjs'


/**
 * 計算各週期之相對強弱指標RSI(Relative Strength Index，採Wilder平滑法)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，資料筆數n小於len+1時，該期vs為空陣列
 * 每根漲跌diff=Close-前一根Close，漲幅up=max(diff,0)，跌幅down=max(-diff,0)
 * 種子(opt.seed='sma'，預設)：avgGain為第1至len根up之算術平均，avgLoss為第1至len根down之算術平均
 * 種子(opt.seed='first')：avgGain、avgLoss分別取第1根之up、down，再以Wilder遞推方式(avg=(avg*(len-1)+x)/len)推進至第len根
 * 其後每根皆以avg=(avg*(len-1)+x)/len遞推；RS=avgGain/avgLoss，RSI=100-100/(1+RS)
 * avgGain與avgLoss皆小於等於opt.eps時RSI給50(完全平盤)，僅avgLoss小於等於opt.eps時給100(一路上漲)，僅avgGain小於等於opt.eps時給0(一路下跌)
 * 各期第1筆對應輸入之第len根，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcRsi.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Close等欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本指標用不用〕)即reject `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.seed、opt.eps出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcRsi')，未給則用console.warn，預設未給
 * @param {String} [opt.seed='sma'] 輸入種子avgGain、avgLoss之計算方式，'sma'為前len根之算術平均，'first'為取第1根再以Wilder遞推至第len根，預設'sma'；只收'sma'與'first'(區分大小寫)，非預期之輸入視為未給而改用預設'sma'
 * @param {Number|String} [opt.eps=1e-12] 輸入視avgGain、avgLoss為0之門檻值，須為不小於0之有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設1e-12，非預期之輸入(含負數、NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,RSI,rsiAvgGain,rsiAvgLoss,rsiUp,rsiDown}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 10 },
 *     { time: '2020-01-01T04:00:00', Close: 11 },
 *     { time: '2020-01-01T08:00:00', Close: 10.5 },
 *     { time: '2020-01-01T12:00:00', Close: 12 },
 * ]
 *
 * calcRsi(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [ { time: '2020-01-01T12:00:00', RSI: 83.33333333333334, rsiAvgGain: 0.8333333333333334, rsiAvgLoss: 0.16666666666666666, rsiUp: 1.5, rsiDown: 0 } ]
 *         // }
 *     })
 *
 */
let calcRsi = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6, // 1 day = 6 * 4 hours
        '2day': 12, // 2 days = 12 * 4 hours
        '4day': 24, // 4 days = 24 * 4 hours
        '7day': 42, // 7 days = 42 * 4 hours
    }

    //SEEDS, opt.seed之允許值(第一個為預設)
    let SEEDS = ['sma', 'first']

    //EPS_DEF, opt.eps之預設(視avgGain、avgLoss為0之門檻值)
    let EPS_DEF = 1e-12

    //seed、eps, 由caRsis經getOptReader讀取一次(見其處)
    let caRsi = (arr, len, seed, eps) => {

        //check
        if (!isNumber(len)) {
            throw new Error(`len is not a number`)
        }

        //n
        let n = size(arr)

        //check
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        // let kHigh = 'High'
        // let kLow = 'Low'
        let kClose = 'Close'

        //每根的漲跌ups, downs
        let ups = new Array(n).fill(0)
        let downs = new Array(n).fill(0)
        for (let i = 1; i < n; i++) {

            let c0 = arr[i - 1][kClose]
            let c1 = arr[i][kClose]

            //check
            if (!isFiniteNum(c0)) {
                throw new Error(`invalid arr[${i - 1}].Close: must be a finite number`)
            }
            if (!isFiniteNum(c1)) {
                throw new Error(`invalid arr[${i}].Close: must be a finite number`)
            }

            //diff
            let diff = c1 - c0

            //save
            ups[i] = diff > 0 ? diff : 0
            downs[i] = diff < 0 ? -diff : 0

        }

        //種子avgGain, avgLoss
        let avgGain = 0
        let avgLoss = 0
        if (seed === 'first') {
            avgGain = ups[1]
            avgLoss = downs[1]
            //把2至len用Wilder方式跑到len
            for (let i = 2; i <= len; i++) {
                avgGain = (avgGain * (len - 1) + ups[i]) / len
                avgLoss = (avgLoss * (len - 1) + downs[i]) / len
            }
        }
        else {
            //sma用1至len的平均做初始
            let sumGain = 0
            let sumLoss = 0
            for (let i = 1; i <= len; i++) {
                sumGain += ups[i]
                sumLoss += downs[i]
            }
            avgGain = sumGain / len
            avgLoss = sumLoss / len
        }

        let calcRsiValue = (g, l) => {
            //avgLoss=0 -> RSI=100 (一路上漲)
            //avgGain=0 & avgLoss=0 -> RSI=50 (完全平盤)
            if (l <= eps && g <= eps) return 50
            if (l <= eps) return 100
            if (g <= eps) return 0
            let RS = g / l
            return 100 - (100 / (1 + RS))
        }

        //rs
        let rs = []
        {
            let rsi = calcRsiValue(avgGain, avgLoss)
            rs.push({
                time: arr[len][kTime],
                RSI: rsi,
                rsiAvgGain: avgGain,
                rsiAvgLoss: avgLoss,
                rsiUp: ups[len],
                rsiDown: downs[len],
            })
        }
        for (let i = len + 1; i < n; i++) {
            avgGain = (avgGain * (len - 1) + ups[i]) / len
            avgLoss = (avgLoss * (len - 1) + downs[i]) / len
            let rsi = calcRsiValue(avgGain, avgLoss)
            rs.push({
                time: arr[i][kTime],
                RSI: rsi, //相對強弱
                rsiAvgGain: avgGain, //上漲動能
                rsiAvgLoss: avgLoss, //下跌動能
                rsiUp: ups[i], //單根上漲
                rsiDown: downs[i], //單根下跌
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caRsis = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcRsi', opt)
        let kp = resolvePeriods(KP, opt, rd)

        //seed、eps, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用, seed只收SEEDS內之字串(區分大小寫)
        let seed = rd.enum('seed', SEEDS[0], SEEDS)
        let eps = Number(rd('eps', EPS_DEF, (v) => isenum(v, { min: 0 }), 'a non-negative number', `${EPS_DEF}`))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caRsi
            let rs = caRsi(arr, len, seed, eps)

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

    let calcRsi = async(arr, key, opt = {}) => {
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

        //caRsis
        let rs = caRsis(arr, opt)

        return rs
    }

    return calcRsi
})()


export default calcRsi
