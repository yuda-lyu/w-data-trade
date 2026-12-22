import isNumber from 'lodash-es/isNumber.js'
import size from 'lodash-es/size.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import { isNonFiniteNum } from './isFiniteNum.mjs'


/**
 * 計算各週期之K線OHLC比值(K-Line OHLC Ratio)
 *
 * 僅一期'4hr'(len固定為1)，逐根獨立計算同根Open/High/Low/Close間之六種比值，不需回看歷史根數，
 * 輸出自輸入索引0起，逐根對齊至最後一根，資料筆數不足len(即輸入為空陣列)時，該期vs為空陣列
 * ho=H/O，lo=L/O，co=C/O，hc=H/C，lc=L/C，hl=H/L，六比值皆先將O/H/L/C同步加上opt.plusClose後才經diviProt計算(分母保護：|分母|<0.00001時clamp至±0.00001，保留符號)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcKlr.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Open、High、Low、Close欄位，四欄為數值型而非有限(NaN、±Infinity)者reject `invalid arr[i].<欄位>: must be a finite number`(其餘型別不檢核)
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'(僅供介面一致性，本函式實際計算取用Open/High/Low/Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject，本指標為單根型態(1根)，期別標籤即每根時長本身(例：每根1day時為'1day')
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本指標用不用〕)即reject `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.plusClose出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcKlr')，未給則用console.warn，預設未給
 * @param {Number|String} [opt.plusClose=0] 輸入對Open/High/Low/Close同步加上之偏移量，加完後才計算六比值，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設0，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,ho,lo,co,hc,lc,hl}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 101, High: 101.5, Low: 100.5, Close: 101 },
 * ]
 *
 * calcKlr(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0].vs)
 *         // => [
 *         //   {
 *         //     time: '2020-01-01T00:00:00',
 *         //     ho: 1.004950495049505,
 *         //     lo: 0.995049504950495,
 *         //     co: 1,
 *         //     hc: 1.004950495049505,
 *         //     lc: 0.995049504950495,
 *         //     hl: 1.0099502487562189
 *         //   }
 *         // ]
 *     })
 *
 */
let calcKlr = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '4hr': 1,
    }

    //plusClose, 由caKlrs經getOptReader讀取一次(見其處)
    let caKlr = (arr, len, plusClose) => {

        //check
        if (!isNumber(len)) {
            throw new Error(`len is not a number`)
        }

        //n
        let n = size(arr)

        //check
        if (n < len) {
            return []
        }

        let kTime = 'time'
        let kOpen = 'Open'
        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //rs
        let rs = []
        for (let i = 0; i < n; i++) {

            //vo, vh, vl, vc, 各欄只讀一次; check, 數值型而非有限(NaN、±Infinity)即拒(其餘型別照舊)
            let vo = arr[i][kOpen]
            let vh = arr[i][kHigh]
            let vl = arr[i][kLow]
            let vc = arr[i][kClose]
            if (isNonFiniteNum(vo)) {
                throw new Error(`invalid arr[${i}].Open: must be a finite number`)
            }
            if (isNonFiniteNum(vh)) {
                throw new Error(`invalid arr[${i}].High: must be a finite number`)
            }
            if (isNonFiniteNum(vl)) {
                throw new Error(`invalid arr[${i}].Low: must be a finite number`)
            }
            if (isNonFiniteNum(vc)) {
                throw new Error(`invalid arr[${i}].Close: must be a finite number`)
            }

            //o, h, l, c
            let o = vo + plusClose
            let h = vh + plusClose
            let l = vl + plusClose
            let c = vc + plusClose
            // console.log(`arr[${i}]`, arr[i])

            //ho, h/o
            let ho = diviProt(h, o)

            //lo, l/o
            let lo = diviProt(l, o)

            //co, c/o
            let co = diviProt(c, o)

            //hc, h/c
            let hc = diviProt(h, c)

            //lc, l/c
            let lc = diviProt(l, c)

            //hl, h/l
            let hl = diviProt(h, l)

            //push
            rs.push({
                time: arr[i][kTime],
                ho,
                lo,
                co,
                hc,
                lc,
                hl,
            })

        }
        // console.log('rs', rs)

        return rs
    }

    let caKlrs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcKlr', opt)
        let kp = resolvePeriods(KP, opt, rd)

        //plusClose, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
        let plusClose = Number(rd('plusClose', 0, (v) => isenum(v), 'a valid number', '0'))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caKlr
            let rs = caKlr(arr, len, plusClose)

            //push
            rrs.push({
                period,
                len,
                vs: rs,
            })

        })

        return rrs
    }

    let calcKlr = async(arr, key, opt = {}) => {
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

        //caKlrs
        let rs = caKlrs(arr, opt)

        return rs
    }

    return calcKlr
})()


export default calcKlr
