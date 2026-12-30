import size from 'lodash-es/size.js'
import { resolvePeriodsBy, KP_RULE_ANY, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finRow from './finRow.mjs'


/**
 * 計算各根K線之型態特徵量(Candle Pattern，含實體、影線比例與吞噬強度)
 *
 * 本指標僅反映當下該根K線自身形狀，無週期累積概念，內建表僅含'4hr':1一組；根數(len)只原樣帶至輸出之len，不影響計算(opt.kp給其他根數或參數物件者，筆數與各值皆同)
 * bodyRatio、upperWickRatio、lowerWickRatio、candleDir分別為實體、上影線、下影線佔全根範圍(High-Low)之比例與收開差方向強度，範圍(High-Low)為0時四值皆回0
 * engulfStrength僅於當根與前一根方向相反且前一根有範圍時計算，為方向號誌乘上當根實體與前一根範圍之比值，否則回0
 * 因engulfStrength需前一根資料，第一筆對應輸入第2根(index 1)，資料筆數n小於2時回空陣列
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcCandle.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Open、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、null、undefined、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`，i為該根之索引)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核(資料筆數小於2時不檢核任何根)。掃描次序：第0根依Open、High、Low、Close之次序，其後自第1根起逐根依同一次序
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取Open/High/Low/Close欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject，本指標為單根型態(1根)，期別標籤即每根時長本身(例：每根1day時為'1day')
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本指標用不用〕)即reject `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,bodyRatio,upperWickRatio,lowerWickRatio,candleDir,engulfStrength}；前一根之範圍極小而使商溢位者engulfStrength為null，Open或Close在High與Low之外(互相矛盾)而使商溢位者其餘各欄亦為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 10, High: 12, Low: 9, Close: 11 },
 *     { time: '2020-01-01T04:00:00', Open: 11, High: 13, Low: 10, Close: 12 },
 *     { time: '2020-01-01T08:00:00', Open: 12, High: 12.5, Low: 9, Close: 9.5 },
 * ]
 *
 * calcCandle(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '4hr',
 *         //   len: 1,
 *         //   vs: [
 *         //     { time: '2020-01-01T04:00:00', bodyRatio: 0.3333333333333333, upperWickRatio: 0.3333333333333333, lowerWickRatio: 0.3333333333333333, candleDir: 0.3333333333333333, engulfStrength: 0 },
 *         //     { time: '2020-01-01T08:00:00', bodyRatio: 0.7142857142857143, upperWickRatio: 0.14285714285714285, lowerWickRatio: 0.14285714285714285, candleDir: -0.7142857142857143, engulfStrength: -0.8333333333333334 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcCandle = (() => {

    //Candle Pattern (K 線型態) - 連續強度版
    //
    //K 線型態本質是每根 K 線自身的形狀, 無 period 累積概念
    //period='4hr'(每根4hr之標籤) 對應「當下這根 K 線本身」, len=1; 給 opt.intervalSec 時標籤為每根時長本身(如每根1day為'1day')
    //
    //keyOut (5 個): 4 個結構特徵 + 1 個雙根關係
    //  bodyRatio       = |Close - Open| / (High - Low)     實體佔比 (0~1)
    //  upperWickRatio  = (High - max(O,C)) / (High - Low)  上影佔比 (0~1)
    //  lowerWickRatio  = (min(O,C) - Low) / (High - Low)   下影佔比 (0~1)
    //  candleDir       = (Close - Open) / (High - Low)     方向 + 強度 (-1~+1)
    //  engulfStrength  = signCurr × body_curr / prev_range (當兩根反向時, 否則 0)
    //                    正值大 → 強多吞噬, 負值大 → 強空吞噬
    //                    注: 用 prev_range 而非 prev_body 當分母, 避免 prev 為 doji 時除小爆炸
    //
    //設計原則: DE 自學「型態」組合 (如 bodyRatio<0.3 + lowerWickRatio>0.5 + candleDir>0 → Hammer-like)
    //不硬編型態名稱, 避免 boolean DE 不友善問題
    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '4hr': 1, // 4 小時 = 1 根 4hr K (僅當下根, 無累積)
    }

    let caCandle = (arr, len, opt = {}) => {

        //len 在此固定為 1, 保留參數對齊 d03 介面慣例

        //n
        let n = size(arr)

        //check, 需至少 2 根 (engulfStrength 需前一根)
        if (n < 2) {
            return []
        }

        let kTime = 'time'
        let kOpen = 'Open'
        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //check, 首根只作前根使用(不經下列之逐根檢核), 亦須為有限數值
        chkBar(arr, 0)
        for (let k of [kOpen, kHigh, kLow, kClose]) {
            chkField(arr[0][k], 0, `.${k}`)
        }

        //rs
        let rs = []

        //從 i=1 開始 (engulfStrength 需 i-1)
        for (let i = 1; i < n; i++) {

            chkBar(arr, i)
            let bar = arr[i]
            let o = bar[kOpen]
            let h = bar[kHigh]
            let l = bar[kLow]
            let c = bar[kClose]

            //check
            chkField(o, i, '.Open')
            chkField(h, i, '.High')
            chkField(l, i, '.Low')
            chkField(c, i, '.Close')

            //K 線結構量
            let range = h - l
            let body = Math.abs(c - o)
            let upperWick = h - Math.max(o, c)
            let lowerWick = Math.min(o, c) - l

            //結構特徵 (4 個 ratio, range=0 時設 0; 真實 K 線 range 極少為 0)
            let bodyRatio = range !== 0 ? body / range : 0
            let upperWickRatio = range !== 0 ? upperWick / range : 0
            let lowerWickRatio = range !== 0 ? lowerWick / range : 0
            //candleDir: (c-o)/range, 含方向 (sign) + 強度 (magnitude), -1~+1
            let candleDir = range !== 0 ? (c - o) / range : 0

            //engulfStrength: 雙根反向時, signCurr × body/prevRange; 同向時為 0
            //用 prevRange (前根 H-L) 而非 prevBody 當分母, 避免 prev 為 doji 時除小爆炸
            let pH = arr[i - 1][kHigh]
            let pL = arr[i - 1][kLow]
            let pO = arr[i - 1][kOpen]
            let pC = arr[i - 1][kClose]
            let prevRange = pH - pL
            let signCurr = Math.sign(c - o)
            let signPrev = Math.sign(pC - pO)

            let engulfStrength = 0
            if (signCurr !== 0 && signPrev !== 0 && signCurr !== signPrev && prevRange > 0) {
                //兩根反向 + prev 有範圍, 才視為 engulf 候選
                engulfStrength = signCurr * (body / prevRange)
                //bullish (curr 陽, prev 陰): +1 × ratio = 正
                //bearish (curr 陰, prev 陽): -1 × ratio = 負
            }

            //r
            let r = {
                time: bar[kTime],
                bodyRatio,
                upperWickRatio,
                lowerWickRatio,
                candleDir,
                engulfStrength,
            }

            //check, 前一根之範圍極小而商溢位者為null(高低收互相矛盾之資料, 其餘各欄亦可溢位)
            if (!Number.isFinite(bodyRatio + upperWickRatio + lowerWickRatio + candleDir + engulfStrength)) {
                finRow(r)
            }

            //push
            rs.push(r)
        }
        // console.log('rs', rs)

        return rs
    }

    let caCandles = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_ANY)

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caCandle
            let rs = caCandle(arr, len, opt)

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

    let calcCandle = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caCandles
        let rs = caCandles(arr, opt)

        return rs
    }

    return calcCandle
})()


export default calcCandle
