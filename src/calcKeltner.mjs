import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import { resolvePeriodsBy, KP_RULE_LEN_MULT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之肯特納通道Keltner Channel
 *
 * 各期(period)對應之kp設定為{len,mult}參數配對(len單位為根數，任何每根時長下不變)，
 * len為EMA(中線)與ATR(通道厚度基準)共用之平滑期數，mult為ATR通道厚度倍數，錨點1day=(len:6,mult:2)對應Linda Raschke經典(20,10,2)標準：
 *   '12hr': { len: 3,   mult: 1.5 }
 *   '16hr': { len: 4,   mult: 1.5 }
 *   '20hr': { len: 5,   mult: 1.5 }
 *   '1day':  { len: 6,   mult: 2 }
 *   '2day':  { len: 12,  mult: 2 }
 *   '4day':  { len: 24,  mult: 2 }
 *   '7day':  { len: 42,  mult: 2.5 }
 *   '15day': { len: 90,  mult: 2.5 }
 *   '30day': { len: 180, mult: 3 }
 * middle=EMA(Close,len)，ATR以Wilder平滑遞推(種子為前len筆TR之算術平均SMA)，upper=middle+mult*ATR，lower=middle-mult*ATR
 * 第1筆對應輸入索引len(此時EMA與ATR皆已就緒)，資料筆數不足len+1時，該期vs為空陣列，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcKeltner.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'(僅供介面一致性，本函式實際計算取用High/Low/Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為{ len, mult }參數物件(len為至少1之整數根數，數字字串轉為數值；mult為ATR通道厚度倍數，須為有限且大於0之數值或數字字串，數字字串轉為數值使用；兩者皆不可缺)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、值為正整數(無mult)、參數物件之len缺漏、mult缺漏或無效、任一根數欄給了而無效)即reject `invalid opt.kp: must be an object of { len, mult } with a positive integer len and a positive number mult`
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.plusMiddle出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcKeltner')，未給則用console.warn，預設未給
 * @param {Number|String} [opt.plusMiddle=0] 輸入偏移middle之量，用於穩定kcWidthMod之分母，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設0，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,kcPctB,kcWidth,kcWidthMod}；中線極小而使商溢位者kcWidth為null，通道極窄而使商溢位者kcPctB為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 101, High: 101.5, Low: 100.5, Close: 101 },
 *     { time: '2020-01-01T04:00:00', Open: 101, High: 105.17, Low: 99.28, Close: 103.45 },
 *     { time: '2020-01-01T08:00:00', Open: 103.45, High: 108.74, Low: 101.35, Close: 106.64 },
 *     { time: '2020-01-01T12:00:00', Open: 106.64, High: 111.54, Low: 104.68, Close: 109.58 },
 * ]
 *
 * calcKeltner(arr, 'Close')
 *     .then((rs) => {
 *         let r = rs.find((v) => v.period === '12hr')
 *         console.log(r.vs)
 *         // => [
 *         //   {
 *         //     time: '2020-01-01T12:00:00',
 *         //     kcPctB: 0.6460609069844429,
 *         //     kcWidth: 0.18886266664582768,
 *         //     kcWidthMod: 0.18886266664582768
 *         //   }
 *         // ]
 *     })
 *
 */
let calcKeltner = (() => {

    //Keltner Channel 各 period 對應 (len, mult) 配對 (根數; 標籤以每根4hr寫定)
    //len  = EMA 與 ATR 共用之平滑期數 (n 根; 每根4hr時為 n × 4hr)
    //mult = ATR 通道厚度倍數 (k)
    //設計原則: 經典 Linda Raschke (20,10,2) 對應於 1day(6,2). Keltner 經典 k=2, 區間 1.5~3
    //錨點: 1day=(6,2) 對應 Raschke 標準
    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': { len: 3, mult: 1.5 },
        '16hr': { len: 4, mult: 1.5 },
        '20hr': { len: 5, mult: 1.5 },
        '1day': { len: 6, mult: 2 },
        '2day': { len: 12, mult: 2 },
        '4day': { len: 24, mult: 2 },
        '7day': { len: 42, mult: 2.5 },
        '15day': { len: 90, mult: 2.5 },
        '30day': { len: 180, mult: 3 },
    }

    //plusMiddle: 偏移 middle (EMA close) 為穩定 kcWidth 分母, 用於 kcWidthMod (由caKeltners經getOptReader讀取一次, 見其處)
    //  原 kcWidth = bandWidth / middle, index OHLC 之 middle 可 ≈0 或負 → ratio 爆
    //  kcWidthMod = bandWidth / (middle + plusMiddle), 用 diviProt 額外保護 |分母|<0.00001 邊界
    //  bandWidth = upper-lower ≥0 不需偏移
    //  middle 直接命名 (不沿用 plusClose) 因 middle 是 EMA(close), 跟 c 隔一層, 直接對應 middle 較清晰
    //caTrs, 逐根檢核並計算各根之TR(索引1起; 與週期無關, 由各期共用)
    let caTrs = (arr) => {

        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //n
        let n = size(arr)

        //計算各根 TR (從 i=1 開始, 需要前一根 Close), 對齊 calcAtr 風格
        let trs = new Array(n).fill(0)
        chkBar(arr, 0) //第0根只作前一根使用, 不經下列迴圈之檢核
        for (let i = 1; i < n; i++) {
            chkBar(arr, i)
            let h = arr[i][kHigh]
            let l = arr[i][kLow]
            let cPrev = arr[i - 1][kClose]
            chkField(h, i, '.High')
            chkField(l, i, '.Low')
            chkField(cPrev, i - 1, '.Close')
            let tr = Math.max(Math.abs(h - l), Math.abs(h - cPrev), Math.abs(l - cPrev))
            trs[i] = tr
        }

        //check, 末根之Close未經上列之cPrev檢核
        chkField(arr[n - 1][kClose], n - 1, '.Close')

        return trs
    }

    let caKeltner = (arr, len, mult, plusMiddle, getTrs) => {

        //n
        let n = size(arr)

        //check, 須夠根數同時供 EMA 種子 (前 len 筆) 與 ATR 種子 (TR 從 i=1 起算共 len 筆)
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        let kClose = 'Close'

        //trs, 各根之TR
        let trs = getTrs()

        //ATR 種子: 前 len 根 TR 的 SMA, 第一筆 ATR 對應 index = len (對齊 calcAtr)
        let sumTr = 0
        for (let i = 1; i <= len; i++) {
            sumTr += trs[i]
        }
        let atrPrev = sumTr / len

        //EMA 種子: 前 len 根 Close 的 SMA, 第一筆 EMA 對應 index = len - 1 (對齊 caEma)
        let sumClose = 0
        for (let i = 0; i < len; i++) {
            sumClose += arr[i][kClose]
        }
        let ema0 = sumClose / len
        let alpha = 2 / (len + 1)

        //先 forward EMA 到 index = len (與 ATR 第一筆對齊)
        let cAtLen = arr[len][kClose]
        let emaPrev = cAtLen * alpha + ema0 * (1 - alpha)

        //rs
        let rs = []

        //第一筆 Keltner: 對應 index = len (此時 EMA 與 ATR 皆已就緒)
        {
            let c = cAtLen
            let middle = emaPrev
            let upper = middle + mult * atrPrev
            let lower = middle - mult * atrPrev
            let bandWidth = upper - lower
            let kcPctB = bandWidth !== 0 ? (c - lower) / bandWidth : 0.5
            let kcWidth = middle !== 0 ? bandWidth / middle : 0
            let middlep = middle + plusMiddle
            let kcWidthMod = diviProt(bandWidth, middlep)

            rs.push({
                time: arr[len][kTime],
                kcPctB: finOrNull(kcPctB),
                kcWidth: finOrNull(kcWidth), //中線極小而商溢位者為null
                kcWidthMod,
            })
        }

        //後續: EMA + ATR 遞推
        for (let i = len + 1; i < n; i++) {

            let c = arr[i][kClose]

            //EMA 遞推 (對齊 caEma 公式)
            let ema = c * alpha + emaPrev * (1 - alpha)

            //ATR 遞推 (Wilder smoothing, 對齊 calcAtr 公式)
            let atr = (atrPrev * (len - 1) + trs[i]) / len

            //Keltner 通道
            let middle = ema
            let upper = middle + mult * atr
            let lower = middle - mult * atr
            let bandWidth = upper - lower
            let kcPctB = bandWidth !== 0 ? (c - lower) / bandWidth : 0.5
            let kcWidth = middle !== 0 ? bandWidth / middle : 0
            let middlep = middle + plusMiddle
            let kcWidthMod = diviProt(bandWidth, middlep)

            rs.push({
                time: arr[i][kTime],
                kcPctB: finOrNull(kcPctB),
                kcWidth: finOrNull(kcWidth), //中線極小而商溢位者為null
                kcWidthMod,
            })

            //next iter
            emaPrev = ema
            atrPrev = atr

        }
        // console.log('rs', rs)

        return rs
    }

    let caKeltners = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcKeltner', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE_LEN_MULT)

        //plusMiddle, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
        let plusMiddle = Number(rd('plusMiddle', 0, (v) => isenum(v), 'a valid number', '0'))

        //getTrs, 第一個筆數足夠之期別始計算, 只計算一次
        let getTrs = once(() => caTrs(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (cfg, period) => {

            //caKeltner
            let rs = caKeltner(arr, cfg.len, Number(cfg.mult), plusMiddle, getTrs)

            //push
            rrs.push({
                period,
                len: cfg.len,
                vs: rs,
            })
            // console.log('rrs', rrs)

        })

        return rrs
    }

    let calcKeltner = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caKeltners
        let rs = caKeltners(arr, opt)

        return rs
    }

    return calcKeltner
})()


export default calcKeltner
