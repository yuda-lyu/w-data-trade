import map from 'lodash-es/map.js'
import get from 'lodash-es/get.js'
import has from 'lodash-es/has.js'
import keys from 'lodash-es/keys.js'
import size from 'lodash-es/size.js'
import every from 'lodash-es/every.js'
import filter from 'lodash-es/filter.js'
import each from 'lodash-es/each.js'
import sum from 'lodash-es/sum.js'
import range from 'lodash-es/range.js'
import sumBy from 'lodash-es/sumBy.js'
import mean from 'lodash-es/mean.js'
import findIndex from 'lodash-es/findIndex.js'
import uniq from 'lodash-es/uniq.js'
import isfun from 'wsemi/src/isfun.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import chkArr from './chkArr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { readIntervalSec } from './resolvePeriods.mjs'
import snapOpt from './snapOpt.mjs'
import hasOutKey from './hasOutKey.mjs'
import isPeriodResults from './isPeriodResults.mjs'


//各opt鍵之預設值(與getOptReader之警告用之預設描述)
const MAGS_DEF = [1e-4, 3e-4, 1e-3, 3e-3, 0.01, 0.03, 0.1, 0.3]
const THRESHOLD_DEF = 0.15
const THRESHOLD_ABS_DEF = 0.01

//MSG_CALC_NONE、MSG_CALC_FINAL, 來源側之calcFn拋錯而無從得到結果時之固定訊息(原錯誤於err.cause): 沒有任何候選得到有限分數(其中可有計算成功而形狀無法估計者, 故不寫「全部失敗」); 最終optMethod之形狀對照計算失敗
const MSG_CALC_NONE = 'invalid calcFn: must give a usable result for at least one candidate'
const MSG_CALC_FINAL = 'invalid calcFn: must succeed for the resulting optMethod'

//MSG_CALC_RESULTS, calcFn之回傳不是各期物件之陣列時之固定訊息(參考側與來源側共用)
const MSG_CALC_RESULTS = 'invalid calcFn: must return an array of { period, len, vs } objects'
//MSG_PARAMS_NONE, 未給opt.params而optMethodInit沒有任何起始值為有效數字之鍵(沒有可搜尋之參數)時之固定訊息, 同opt.params為空陣列者
const MSG_PARAMS_NONE = 'invalid opt.params: must be a non-empty array of non-empty strings'

//N_SHAPE, 可估計形狀之最少筆數; 各期攤平後之總列數達此數而整批沒有keyOut該鍵者, 不得視為資料筆數不足
const N_SHAPE = 100

/**
 * 校正calc函式之optMethod: 搜尋參數，使來源側(src)各keyOut之z-score分布形狀對齊參考側(ref)對應keyOut
 *
 * 本專案用例: src=溢價指數(index) OHLC，ref=價格(price) OHLC，校正index系變換偏移量
 * 搜尋為逐維座標下降: 每維先粗掃(現值+0+正負mags量級)，再以粗掃最佳為中心做倍率細化與微調
 * 防churn: 需(score0-scoreBest)/score0 > threshold，且(score0-scoreBest) > thresholdAbs，兩者皆達門檻才採納搜尋結果，否則optMethod維持optMethodInit；score0非有限(起點計算失敗，或其形狀無法估計)而scoreBest為有限者無從計算改善比例，直接採納搜尋結果
 * 計算失敗(calcFn拋錯或reject，其回傳不是各期物件{period,len,vs}之陣列〔vs須為陣列，period與len不得為undefined或null，其內容不限〕，或其回傳之各期全部列皆沒有keyOutSrc該鍵〔列之鍵含自有鍵與類別實例之存取器，不含只由Object.prototype繼承者如'toString'；keyOutRef同〕)之候選不採用，其餘候選照常比較，失敗數附於opt.funLog之進度訊息(有失敗者才附，如`(score 0.0123, eval 26, fail 3)`)；沒有任何候選(含起點)得到有限分數而其中有失敗者，不回傳「不採納」，而以第一個失敗之原因reject：calcFn拋錯者為`invalid calcFn: must give a usable result for at least one candidate`，原錯誤於err.cause；回傳不是各期物件之陣列者為`invalid calcFn: must return an array of { period, len, vs } objects`；沒有該鍵者為`invalid pairs[i].keyOutSrc: must be a key of the rows returned by calcFn`。但參考側任一pair之形狀無法估計(見下)者，任何候選之分數皆為Infinity而與候選失敗與否無關，不因候選失敗而reject，照常回傳adopt為false。搜尋後以最終之optMethod計算形狀對照(detail)失敗者(如opt.params含optMethodInit沒有之鍵，而calcFn於缺該鍵時拋錯)亦reject：calcFn拋錯者為`invalid calcFn: must succeed for the resulting optMethod`，原錯誤於err.cause；其餘兩種之訊息同上。參考側之計算於搜尋前進行：calcFn拋錯者照原樣傳出，回傳不是各期物件之陣列者以上述之同一訊息reject，沒有keyOutRef該鍵者reject `invalid pairs[i].keyOutRef: must be a key of the rows returned by calcFn`(i為pairs元素之索引；訊息皆不含輸入值)
 * 有效數字(數字字串轉為數值；缺值，即沒有該鍵、null、空字串與其他非有效數字者〔以wsemi之isenum判定〕，不計入)不足100筆(含各期皆至多1列且總列數不足100列，而無從判定有無該鍵者)、標準差為0(離均差平方於浮點下溢為0者視同標準差為0)，或平均或標準差不是有限值(極大值溢位)者形狀無法估計，其分數為Infinity，不屬計算失敗：沒有候選失敗而皆如此者照常回傳(adopt為false，score0與scoreBest為Infinity)
 * opt.params與opt.keyIn決定搜尋之參數與傳入calcFn之欄位，屬跨套件規格K3之例外：給了而無效即reject固定訊息(不含輸入值)、不改用預設；其餘opt鍵經wsemi之getOptReader宣告(K3、K4、V11)：非預期之opt輸入視為未給、改用預設
 * optMethodInit與opt.optMethodRef之intervalSec(每根秒數，見resolvePeriods)給了而無效時，於任何計算(calcFn之呼叫)之前即reject(訊息同calc)，兩者為類別實例等原型非Object.prototype與null之物件者reject `invalid opt: must be a readable object`，同calc(optMethodRef為陣列、函數、原始值等者不屬此而視為未給，見opt.optMethodRef)；未給時行為與既有相同；intervalSec為固定之每根時長，不是校正參數，須以opt.params排除(預設params含optMethodInit內起始值為有效數字之全部鍵)
 * optMethodInit與opt.optMethodRef(一般物件者)各於入口取一份快照：每個鍵於本次呼叫只讀使用端物件一次(跨套件規格V11)，intervalSec之檢核、calcFn與回傳之optMethod皆由快照而來；快照與原物件同原型、含其全部可列舉之自有鍵(本套件不認得之鍵與Symbol鍵亦保留；不可列舉之鍵視為沒有，兩側之calcFn皆收不到)，存取器於首次被讀到值時呼叫一次並留存該值(拋錯者照原樣傳出、不留存)，對既有鍵之寫入照舊寫回原物件、刪除鍵只作用於快照；calcFn自optMethodRef取得者不是原物件本身，於其上新增原物件沒有之鍵不會出現在原物件上
 * 必須參數(calcFn、arrSrc、arrRef、pairs、optMethodInit)給錯值即reject，依此次序檢核、報第一個無效者，先於pairs元素與opt之檢核及任何計算(calcFn不被呼叫)；訊息依跨套件規格V19(`invalid <名稱>: must <種類>`，固定詞彙、不含輸入值)：`invalid calcFn: must be a function`、`invalid arrSrc: must be a non-empty array`、`invalid arrRef: must be a non-empty array`、`invalid pairs: must be a non-empty array`、`invalid optMethodInit: must be a non-empty object`(arrSrc、arrRef、pairs不是陣列者之訊息為`invalid <名稱>: must be an array`，上列non-empty之訊息只用於是陣列但為空者, 含只有一個無效元素之陣列如[null])
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-dataCalibrate.test.mjs Github}
 * @function
 * @param {Function} calcFn 輸入指標計算函式，簽章為(arr,keyIn,optMethod)=>rrs(各期{period,len,vs:[{time,...keyOuts}]}之陣列，可回傳Promise)，須為函式，否則reject `invalid calcFn: must be a function`
 * @param {Array} arrSrc 輸入來源側(src)之K線陣列，須為非空陣列；不是陣列者reject `invalid arrSrc: must be an array`，空陣列reject `invalid arrSrc: must be a non-empty array`
 * @param {Array} arrRef 輸入參考側(ref)之K線陣列，須為非空陣列；不是陣列者reject `invalid arrRef: must be an array`，空陣列reject `invalid arrRef: must be a non-empty array`
 * @param {Array} pairs 輸入兩側keyOut對應表，須為非空陣列(不是陣列者reject `invalid pairs: must be an array`，空陣列reject `invalid pairs: must be a non-empty array`)，元素為{keyOutSrc,keyOutRef}物件或字串(代表兩側同名之縮寫)，元素之keyOutSrc、keyOutRef須為非空字串，否則reject固定訊息`invalid pairs[i].keyOutSrc: must be a non-empty string`或`invalid pairs[i].keyOutRef: must be a non-empty string`(i為元素之索引，不含輸入值)
 * @param {Object} optMethodInit 輸入現行optMethod(搜尋起點與防churn比較基準)，params中不存在之鍵搜尋時以0起算；opt.params所列之鍵，其起始值給了(undefined與null為未給)而非有效數字(以wsemi之isenum判定，數字字串為有效)者，先於任何計算reject `invalid optMethodInit[i]: must be a valid number for the key opt.params[i]`(i為該鍵於opt.params之索引；不含鍵名與輸入值)；不在opt.params內之鍵不限型別，每次皆原樣傳入calcFn並原樣回傳
 * @param {Object} [opt={}] 輸入設定物件，預設{}；每鍵只讀一次、給了即檢測。params與keyIn外之各鍵：非預期之輸入(型別或範圍不符)視為未給而改用預設、不reject，opt.debug恰為true時每個鍵每個行程警告一次(固定詞彙、不含傳入之值，出口為opt.funLog或console.warn)，鍵之讀取拋錯視為未給(opt.debug恰為true時以同一文字警告，reason為'unreadable')，數字類檢測通過之數字字串轉為數值後使用；opt須為一般物件(原型為Object.prototype或null)，只讀其自有屬性：params與keyIn屬K3之例外，經rd.strict嚴格讀取(跨套件規格V4)，故opt給了而非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)或不可讀即reject `invalid opt: must be a readable object`(undefined與null視為未給)，params與keyIn給了而無效亦reject(見各鍵)，皆先於任何計算
 * @param {Array} [opt.params] 輸入要校正之參數名陣列，預設為optMethodInit內起始值為有效數字之全部鍵(其餘鍵，如字串、布林、物件與未給值者，不搜尋；沒有任何可搜尋之鍵者以下述之同一訊息reject)；未給(undefined、null)取預設，給了須為非空陣列且元素皆為非空字串，否則(含鍵或元素之讀取拋錯)於任何計算之前reject `invalid opt.params: must be a non-empty array of non-empty strings`
 * @param {String} [opt.keyIn='none'] 輸入傳入calcFn之keyIn，預設'none'；未給(undefined、null)取預設，給了須為非空字串，否則(含鍵之讀取拋錯)於任何計算之前reject `invalid opt.keyIn: must be a non-empty string`
 * @param {Object} [opt.optMethodRef={}] 輸入參考側呼叫calcFn所用之optMethod，須為一般物件(可為空物件)，預設{}；undefined與null為未給，陣列、函數、原始值(數字、字串、布林、Symbol、BigInt)、Map、Date、已撤銷之Proxy等視為未給(取預設，opt.debug恰為true時警告)，類別實例等原型非Object.prototype與null之物件於任何計算之前reject `invalid opt: must be a readable object`
 * @param {Array} [opt.mags=[1e-4,3e-4,1e-3,3e-3,0.01,0.03,0.1,0.3]] 輸入粗掃量級階梯(正值，內部自動含正負與0)，須為陣列(可為空陣列)且元素皆為有效數字(數字字串轉為數值)
 * @param {Number|String} [opt.threshold=0.15] 輸入採納門檻(相對改善比例)，須為有效數字，預設0.15
 * @param {Number|String} [opt.thresholdAbs=0.01] 輸入採納門檻(絕對改善量)，須為有效數字，預設0.01
 * @param {Number|String} [opt.nSweep] 輸入逐維掃描輪數，須為不小於0之整數(0為不搜尋)，預設單參數為1輪，多參數為2輪
 * @param {Function} [opt.funLog] 輸入搜尋進度回呼函式(msg)，可選；回傳Promise者等待其完成才繼續搜尋，其拋錯與拒絕皆照原樣由本函數之Promise傳出；opt.debug為true時亦為警告之出口(以(msg, { fn, reason, key })呼叫，fn為'w-data-trade dataCalibrate'；此時之拋錯與拒絕忽略)
 * @returns {Promise} 回傳Promise，resolve為{adopt,optMethod,optMethodBest,score0,scoreBest,nEval,detail}，adopt為是否採納搜尋結果之布林值，optMethod為依防churn判定之最終值(adopt=false時即optMethodInit)，optMethodBest為搜尋所得最佳值(不論是否採納)，score0為起始參數之目標函數值(計算失敗或形狀無法估計者為Infinity)，scoreBest為搜尋所得最佳目標函數值，nEval為calcFn對arrSrc之實際評估次數(含失敗者)，detail為各pair於最終optMethod下之形狀對照陣列，各元素為{keyOutSrc,keyOutRef,dist,pNearZeroSrc,pNearZeroRef}
 * @example
 *
 * let mkArr = (n) => {
 *     let arr = []
 *     for (let i = 0; i < n; i++) {
 *         arr.push({ time: `t${i}`, u: Math.sin(i * 1.7) })
 *     }
 *     return arr
 * }
 *
 * let calcFn = async (arr, keyIn, optMethod) => {
 *     let a = optMethod.a !== undefined ? optMethod.a : 0
 *     let vs = arr.map((v) => {
 *         let x = v.u + a * v.u * v.u
 *         return { time: v.time, X: x }
 *     })
 *     return [{ period: 'p1', len: 1, vs }]
 * }
 *
 * let arr = mkArr(400)
 *
 * dataCalibrate(calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
 *     .then((r) => {
 *         console.log(r)
 *         // => {
 *         //   adopt: true,
 *         //   optMethod: { a: 0.1 },
 *         //   optMethodBest: { a: 0.1 },
 *         //   score0: 0.0478199962161957,
 *         //   scoreBest: 0,
 *         //   nEval: 26,
 *         //   detail: [
 *         //     { keyOutSrc: 'X', keyOutRef: 'X', dist: 0, pNearZeroSrc: 0.0425, pNearZeroRef: 0.0425 }
 *         //   ]
 *         // }
 *     })
 *
 */
let dataCalibrate = async (calcFn, arrSrc, arrRef, pairs, optMethodInit, opt = {}) => {

    //check, 必須參數給錯值即拒(依此次序、報第一個無效者, 先於pairs元素與opt之檢核及任何計算); 訊息依跨套件規格V19(`invalid <名稱>: must <種類>`, 固定詞彙、不含輸入值)
    if (!isfun(calcFn)) {
        throw new Error(`invalid calcFn: must be a function`)
    }
    chkArr(arrSrc, 'arrSrc') //非陣列之判準同各calc(chkArr: Array.isArray), 訊息`invalid <名稱>: must be an array`; 空陣列之訊息見下
    if (!isearr(arrSrc)) {
        throw new Error(`invalid arrSrc: must be a non-empty array`)
    }
    chkArr(arrRef, 'arrRef')
    if (!isearr(arrRef)) {
        throw new Error(`invalid arrRef: must be a non-empty array`)
    }
    chkArr(pairs, 'pairs')
    if (!isearr(pairs)) {
        throw new Error(`invalid pairs: must be a non-empty array`)
    }
    if (!iseobj(optMethodInit)) {
        throw new Error(`invalid optMethodInit: must be a non-empty object`)
    }

    //optMethodInit, 一般物件者改用快照(其後之參數名、intervalSec之檢核、搜尋起點與回傳皆讀快照, 同一鍵於本次呼叫只讀使用端物件一次; 跨套件規格V11); 只含可列舉之自有鍵(見snapOpt之onlyEnum), optMethodRef同
    let omSnaps = new Map()
    optMethodInit = snapOpt(optMethodInit, omSnaps, true)

    //ps: 正規化 pairs(字串縮寫展開)並逐元素檢核
    //  pairs為必須參數, 各元素無效即拒; 訊息為固定詞彙(位置與期望之種類, 不含輸入值; 跨套件規格V19、V20)
    let ps = map(pairs, (p, i) => {
        if (isestr(p)) {
            return { keyOutSrc: p, keyOutRef: p }
        }
        let keyOutSrc = get(p, 'keyOutSrc')
        let keyOutRef = get(p, 'keyOutRef')
        if (!isestr(keyOutSrc)) {
            throw new Error(`invalid pairs[${i}].keyOutSrc: must be a non-empty string`)
        }
        if (!isestr(keyOutRef)) {
            throw new Error(`invalid pairs[${i}].keyOutRef: must be a non-empty string`)
        }
        return { keyOutSrc, keyOutRef }
    })

    //opt, 除params與keyIn外之各鍵經getOptReader讀取(每鍵只讀一次; 給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告; 跨套件規格K3、K4、V11)
    //  數字類檢測通過之數字字串轉為數值後使用(K4); 陣列類於檢測時取一份快照, 其後只用快照(檢測之值即使用之值)
    let rd = getOptReader('w-data-trade dataCalibrate', opt)

    //params與keyIn決定搜尋之參數與傳入calcFn之欄位, 屬跨套件規格K3之例外(決定資料口徑之opt), 以rd.strict嚴格讀取(跨套件規格V4): 未給(undefined、null)取預設; 給了而無效即拒, 不改用預設(改用預設會得到看似成功之空輸出)
    //  opt給了而非一般物件(陣列、函數、類別實例、已撤銷之Proxy等)即拒`invalid opt: must be a readable object`; 鍵或元素之讀取拋錯(存取器、陷阱、已撤銷之陣列Proxy)視為給了而無效, 訊息固定(不含拋出之訊息); 各讀一次, 其後只用讀得之值(檢測之值即使用之值)
    //params, 非空陣列且元素皆為非空字串, 預設為optMethodInit之起始值為有效數字之鍵(其餘鍵為文字、布林等設定, 原樣傳入calcFn而不搜尋: 搜尋會把它改成數字); 陣列於檢測時取快照(isearr對長度1之陣列會另讀v[0], 故不用)
    let params = null
    let paramsSnap = null
    rd.strict('params', null, (v) => {
        if (!isarr(v)) {
            return false
        }
        let c = Array.from(v)
        if (c.length === 0 || !every(c, (x) => isestr(x))) {
            return false
        }
        paramsSnap = c
        return true
    }, 'a non-empty array of non-empty strings')
    params = paramsSnap !== null ? paramsSnap : filter(keys(optMethodInit), (p) => isenum(optMethodInit[p]))

    //keyIn, 非空字串, 預設'none'
    let keyIn = rd.strict('keyIn', 'none', (v) => isestr(v), 'a non-empty string')

    //optMethodRef, 一般物件(可為空物件); 一般物件者同optMethodInit改用快照
    let optMethodRef = snapOpt(rd('optMethodRef', {}, isobj, 'an object', 'an empty object'), omSnaps, true)

    //mags, 數字陣列(可為空陣列), 元素之數字字串轉為數值
    let mags = MAGS_DEF
    let magsSnap = null
    rd('mags', null, (v) => {
        if (!isarr(v)) {
            return false
        }
        let a = Array.from(v)
        if (!every(a, (x) => isenum(x))) {
            return false
        }
        magsSnap = map(a, Number)
        return true
    }, 'an array of valid numbers', 'the built-in steps')
    if (magsSnap !== null) {
        mags = magsSnap
    }

    //threshold、thresholdAbs, 有效數字
    let threshold = Number(rd('threshold', THRESHOLD_DEF, (v) => isenum(v), 'a valid number', `${THRESHOLD_DEF}`))
    let thresholdAbs = Number(rd('thresholdAbs', THRESHOLD_ABS_DEF, (v) => isenum(v), 'a valid number', `${THRESHOLD_ABS_DEF}`))

    //nSweep, 不小於0之整數(rd.int: 數字字串轉為數值), 預設為params多於1個時2輪、否則1輪(警告之預設值描述為該數值)
    let nSweepDef = size(params) > 1 ? 2 : 1
    let nSweep = rd.int('nSweep', nSweepDef, { min: 0 }, 'an integer >= 0')

    //funLog, 進度輸出函數(以(msg)呼叫, 回傳Promise者等待其完成; 其拒絕同於同步拋錯, 由本函數之Promise傳出); opt.debug為true時亦為警告之出口(以(msg, { fn, reason, key })呼叫, 其拋錯與拒絕由getOptReader忽略)
    let funLog = rd('funLog', null, isfun, 'a function', 'none')
    let log = async (msg) => {
        if (isfun(funLog)) {
            await funLog(msg)
        }
    }

    //check, optMethodInit與optMethodRef之intervalSec(每根秒數)先行檢核, 給了而無效即拒(與calc同一檢核, 先於任何計算)
    each([optMethodInit, optMethodRef], (om) => {
        readIntervalSec(om)
    })

    //check, 搜尋起點(先於任何計算): 至少一個可搜尋之參數; opt.params所列之鍵給了起始值者(undefined與null為未給)須為有效數字
    if (size(params) === 0) {
        throw new Error(MSG_PARAMS_NONE)
    }
    each(params, (p, i) => {
        let v = has(optMethodInit, [p]) ? optMethodInit[p] : null
        if (v !== undefined && v !== null && !isenum(v)) {
            throw new Error(`invalid optMethodInit[${i}]: must be a valid number for the key opt.params[${i}]`)
        }
    })

    //pool: 跑 calc 後彙集指定 keyOut 之全期有效數字(數字字串轉為數值, 缺值不計入)
    let pool = (rrs, keyOut) => {
        let vs = []
        each(rrs, (v) => {
            each(v.vs, (m) => {
                let x = m[keyOut]
                if (isenum(x)) {
                    vs.push(Number(x))
                }
            })
        })
        return vs
    }

    //zshape: 自解 avg/std 轉 z-score 後取形狀特徵(十分位 + |z|<0.1 佔比)
    let zshape = (vs) => {
        let n = size(vs)
        if (n < N_SHAPE) {
            return null
        }
        let avg = sum(vs) / n
        let std = Math.sqrt(sum(map(vs, (x) => (x - avg) ** 2)) / n)
        if (!(std > 0) || !Number.isFinite(std)) { //加總或平方溢位者(平均非有限值時標準差亦非有限值), 其z-score全為0或NaN, 無從估計形狀
            return null
        }
        let zs = map(vs, (x) => (x - avg) / std)
        zs.sort((a, b) => a - b)
        let qs = map(range(1, 10), (i) => zs[Math.floor(n * i / 10)]) //十分位
        let pNearZero = sumBy(zs, (z) => Math.abs(z) < 0.1 ? 1 : 0) / n
        return { qs, pNearZero }
    }

    //dist: 兩形狀距離 = 十分位平均絕對差 + |z|<0.1 佔比差
    let dist = (a, b) => {
        if (!a || !b) {
            return Infinity
        }
        let dq = mean(map(a.qs, (q, i) => Math.abs(q - b.qs[i])))
        return dq + Math.abs(a.pNearZero - b.pNearZero)
    }

    //ref 側參考形狀(僅算一次)
    let refShapes = {}
    if (true) {
        let rrs = await calcFn(arrRef, keyIn, optMethodRef)
        if (!isPeriodResults(rrs)) {
            throw new Error(MSG_CALC_RESULTS)
        }
        each(ps, (p, i) => {
            if (!hasOutKey(rrs, p.keyOutRef, N_SHAPE)) { //參考側沒有該鍵則任何候選皆無從比較, 不進行搜尋
                throw new Error(`invalid pairs[${i}].keyOutRef: must be a key of the rows returned by calcFn`)
            }
            refShapes[p.keyOutRef] = zshape(pool(rrs, p.keyOutRef))
        })
    }

    //canScore: 參考側各形狀皆可用以評分(與自身之距離為有限數); 任一不可者, 任何候選之分數皆非有限數
    let canScore = every(ps, (p) => {
        let s = refShapes[p.keyOutRef]
        return Number.isFinite(dist(s, s))
    })

    //srcShapes: 以某 optMethod 計算來源側各 pair 之形狀, 回傳{ shapes }; 計算失敗者沒有shapes: { notResults }為回傳不是各期物件之陣列, { i }為結果列沒有ps[i].keyOutSrc, { err }為calcFn拋出者
    let srcShapes = async (om) => {
        try {
            let rrs = await calcFn(arrSrc, keyIn, om)
            if (!isPeriodResults(rrs)) {
                return { notResults: true }
            }
            let i = findIndex(ps, (p) => !hasOutKey(rrs, p.keyOutSrc, N_SHAPE))
            if (i >= 0) {
                return { i }
            }
            return { shapes: map(ps, (p) => zshape(pool(rrs, p.keyOutSrc))) }
        }
        catch (err) {
            return { err }
        }
    }

    //throwFail: 將srcShapes之失敗拋出為固定訊息(不含拋出之訊息, 原錯誤放cause); isFinal為是否為最終 optMethod 之形狀對照
    let throwFail = ({ notResults, i, err }, isFinal) => {
        if (notResults) {
            throw new Error(MSG_CALC_RESULTS)
        }
        if (i !== undefined) {
            throw new Error(`invalid pairs[${i}].keyOutSrc: must be a key of the rows returned by calcFn`)
        }
        if (isFinal) {
            throw new Error(MSG_CALC_FINAL, { cause: err })
        }
        throw new Error(MSG_CALC_NONE, { cause: err })
    }

    //score: 候選 optMethod 之目標函數(各 pair 距離平均), 含快取; 計算失敗者之分數為Infinity, 並記其數目與第一個失敗
    let nEval = 0
    let nFail = 0
    let failFirst = null
    let cache = new Map()
    //keyOf, 快取鍵之一段: 數值(-0與0相同)與數字字串分開, 未給者(undefined、null)相同; 各段皆不含逗號
    let keyOf = (v) => {
        if (typeof v === 'string') {
            return `s${v}`
        }
        return v === undefined || v === null ? 'null' : String(v)
    }
    let score = async (om) => {
        let k = map(params, (p) => keyOf(om[p])).join(',')
        if (cache.has(k)) {
            return cache.get(k)
        }
        nEval++
        let s = Infinity
        let r = await srcShapes(om)
        if (r.shapes !== undefined) {
            s = mean(map(ps, (p, i) => dist(r.shapes[i], refShapes[p.keyOutRef])))
        }
        else {
            nFail++
            if (failFirst === null) {
                failFirst = r
            }
        }
        if (!Number.isFinite(s)) {
            s = Infinity
        }
        cache.set(k, s)
        return s
    }

    //best: 搜尋起點(params 中不存在之鍵以 0 起算); 有無只看自有鍵, 寫入一律以計算屬性建立自有鍵(不以best[p] = v賦值: p為'__proto__'者會改到原型而不成為鍵)
    let best = { ...optMethodInit }
    each(params, (p) => {
        if (!has(best, [p])) {
            best = { ...best, [p]: 0 }
        }
    })

    //搜尋: 逐維座標下降, 每維三階段(粗網格跨數量級 → 倍率細化 → 微調)
    let s0 = await score(best)
    let sBest = s0
    for (let sweep = 1; sweep <= nSweep; sweep++) {
        for (let p of params) {

            //cands: 現值 + 0 + 正負粗網格
            let cands = [best[p], 0]
            each(mags, (m) => {
                cands.push(m, -m)
            })

            //粗掃
            let vBest = best[p]
            for (let v of uniq(cands)) {
                let s = await score({ ...best, [p]: v })
                if (s < sBest) {
                    sBest = s
                    vBest = v
                }
            }

            //倍率細化 + 微調(以粗掃最佳為中心)
            if (vBest !== 0) {
                for (let ratios of [[0.3, 0.5, 0.7, 1.5, 2, 3], [0.85, 0.9, 1.1, 1.2]]) {
                    let vC = vBest
                    for (let r of ratios) {
                        let v = vC * r
                        let s = await score({ ...best, [p]: v })
                        if (s < sBest) {
                            sBest = s
                            vBest = v
                        }
                    }
                }
            }

            best = { ...best, [p]: vBest }
            await log(`sweep${sweep} ${p}: ${vBest} (score ${sBest.toFixed(4)}, eval ${nEval}${nFail > 0 ? `, fail ${nFail}` : ''})`)

        }
    }

    //check, 沒有任何候選(含起點)得到有限分數而其中有計算失敗者: 拋第一個失敗之原因, 不得回傳看似正常之「不採納」(其餘候選之形狀無法估計, 不足以代表計算成功)
    //  參考側無從評分者除外: 分數非有限數非由候選失敗所致, 照常回傳「不採納」
    if (canScore && nFail > 0 && !Number.isFinite(sBest)) {
        throwFail(failFirst, false)
    }

    //防churn: 相對與絕對改善皆達門檻才採納; 起點分數非有限者改善比例為NaN(恆不採納), 故最佳為有限者直接採納
    let adopt = Number.isFinite(sBest)
    if (Number.isFinite(s0)) {
        adopt = (s0 - sBest) / s0 > threshold && (s0 - sBest) > thresholdAbs
    }
    let optMethod = adopt ? { ...best } : { ...optMethodInit }

    //detail: 最終 optMethod 下各 pair 形狀對照
    let detail = []
    if (true) {
        let r = await srcShapes(optMethod)
        if (r.shapes === undefined) { //最終 optMethod 不必然為已評估之候選: 不採納時為optMethodInit原值, 不含搜尋時以0起算之鍵
            throwFail(r, true)
        }
        each(ps, (p, i) => {
            let si = r.shapes[i]
            let sp = refShapes[p.keyOutRef]
            detail.push({
                keyOutSrc: p.keyOutSrc,
                keyOutRef: p.keyOutRef,
                dist: dist(si, sp),
                pNearZeroSrc: si ? si.pNearZero : null,
                pNearZeroRef: sp ? sp.pNearZero : null,
            })
        })
    }

    return { adopt, optMethod, optMethodBest: { ...best }, score0: s0, scoreBest: sBest, nEval, detail }
}


export default dataCalibrate
