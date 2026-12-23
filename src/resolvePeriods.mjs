import each from 'lodash-es/each.js'
import isPlainObject from 'lodash-es/isPlainObject.js'
import iseint from 'wsemi/src/iseint.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'


//INTERVAL_SEC_BASE, 各calc內建週期表之標籤所依之每根秒數(4hr=14400秒, 標籤之時間跨度 = 根數 × 14400秒), 亦為opt.intervalSec之預設
let INTERVAL_SEC_BASE = 14400

//INTERVAL_SEC_MAX, opt.intervalSec之上限(365日)
let INTERVAL_SEC_MAX = 31536000

//SCALE_KEYS, 週期表之參數物件內以「根數」計之欄位(opt.kp之一般檢核要求其為正整數), 其餘欄位(如mult倍數)為無因次值, 一般檢核不管, 由各calc之kp規則判定
let SCALE_KEYS = ['len', 'tenkan', 'kijun', 'senkouB']

//UNIT_SEC, 期別標籤之單位與其秒數
let UNIT_SEC = { day: 86400, hr: 3600, m: 60 }

//RE_LABEL, 期別標籤之格式: 正整數(無前導零)接單位day、hr或m
let RE_LABEL = /^([1-9][0-9]*)(day|hr|m)$/

//DESC_INTERVAL_SEC, opt.intervalSec之種類描述(嚴格讀取rd.strict與chkIntervalSec之訊息共用)
const DESC_INTERVAL_SEC = `a positive integer multiple of 60 up to ${INTERVAL_SEC_MAX}`

//MSG_INTERVAL_SEC, opt.intervalSec無效時之固定訊息(不含輸入值; 與rd.strict之訊息逐字相同)
const MSG_INTERVAL_SEC = `invalid opt.intervalSec: must be ${DESC_INTERVAL_SEC}`

//DESC_KP, opt.kp之一般描述(wdt.resolvePeriods與收任一形狀之calc用; 只收特定形狀之calc以其kp規則之desc代之)
const DESC_KP = 'a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers'

//每個calc(calcOrig除外, 其不讀opt)皆以一個kp規則{ desc, ok }宣告自己收之週期表形狀: desc為訊息之描述(訊息為invalid opt.kp: must be <desc>), ok判定正規化後之各期值; 形狀不合即拒, 各calc不另檢
//KP_RULE_ANY, 收一般檢核通過之任一形狀(正整數根數或任意參數物件)之calc(calcCandle: 單根型態, 各期之值原樣帶為輸出之len)
const KP_RULE_ANY = { desc: DESC_KP, ok: () => true }

//KP_RULE_INT, 各期之值須為正整數根數(不收參數物件)之calc之opt.kp規則
const KP_RULE_INT = { desc: 'an object of positive integers', ok: Number.isInteger }

//KP_RULE_INT2, 各期之值須為至少2之整數之calc(calcLinFit、calcMomz、calcVolx)之opt.kp規則
const KP_RULE_INT2 = { desc: 'an object of integers >= 2', ok: (v) => Number.isInteger(v) && v >= 2 }

//KP_RULE_LEN_MULT, 各期須為{ len, mult }參數物件之calc(calcKeltner、calcSupertrend、calcDirChangeAdp)之opt.kp規則: len為整數(chkKp已保證給了之len為至少1之整數並將數字字串轉為數值, 故正整數之值與缺len者之len為undefined), mult為有限且大於0之數值或數字字串(calc以Number(mult)使用)
const KP_RULE_LEN_MULT = { desc: 'an object of { len, mult } with a positive integer len and a positive number mult', ok: (cfg) => Number.isInteger(cfg.len) && isenum(cfg.mult) && Number(cfg.mult) > 0 }


/**
 * 由時間跨度之秒數組出期別標籤(根數為本之標籤規則，各calc之期別標籤皆經此產生)
 *
 * 規則：秒數為86400之整數倍者為`${N}day`，否則為3600之整數倍者為`${N}hr`，否則為60之整數倍者為`${N}m`(N為正整數、無前導零)
 * 每個秒數恰有一種標籤，不同秒數之標籤必不同(標籤與秒數一一對應)，故同一每根時長下根數不同之期別不會同名
 * 秒數非60之正整數倍(含非整分鐘、0、負數、非安全整數、非數值)無法以上列單位表示，throw
 *
 * @function
 * @param {Number} sec 輸入時間跨度之秒數，60之正整數倍之數值(不接受字串)，無效時throw
 * @returns {String} 回傳期別標籤字串
 * @example
 *
 * console.log(spanLabelOf(14400), spanLabelOf(43200), spanLabelOf(86400), spanLabelOf(259200), spanLabelOf(5400))
 * // => 4hr 12hr 1day 3day 90m
 *
 */
let spanLabelOf = (sec) => {

    //check
    if (!(Number.isSafeInteger(sec) && sec > 0 && sec % 60 === 0)) {
        throw new Error(`invalid sec: must be a positive integer multiple of 60`)
    }

    if (sec % UNIT_SEC.day === 0) {
        return `${sec / UNIT_SEC.day}day`
    }
    if (sec % UNIT_SEC.hr === 0) {
        return `${sec / UNIT_SEC.hr}hr`
    }
    return `${sec / UNIT_SEC.m}m`
}


/**
 * 解析期別標籤為時間跨度之秒數(spanLabelOf之反函數)
 *
 * 只接受spanLabelOf會產生之標準寫法(如'12hr'、'1day'、'90m')；非標準寫法(如'24hr'應為'1day'、'60m'應為'1hr'、前導零、小數、大寫、其他單位)與非字串回傳null
 *
 * @function
 * @param {String} label 輸入期別標籤字串
 * @returns {Number|null} 回傳秒數，非標準標籤回傳null
 * @example
 *
 * console.log(spanSecOf('12hr'), spanSecOf('3day'), spanSecOf('24hr'), spanSecOf('none'))
 * // => 43200 259200 null null
 *
 */
let spanSecOf = (label) => {
    if (typeof label !== 'string') {
        return null
    }
    let m = RE_LABEL.exec(label)
    if (m === null) {
        return null
    }
    let sec = Number(m[1]) * UNIT_SEC[m[2]]
    if (!Number.isSafeInteger(sec)) {
        return null
    }
    if (spanLabelOf(sec) !== label) {
        return null //非標準寫法
    }
    return sec
}


//okIntervalSec, opt.intervalSec之檢測函數(60之正整數倍且至多INTERVAL_SEC_MAX之整數, 數值或數字字串; chkIntervalSec與rd.strict共用)
let okIntervalSec = (v) => iseint(v, { min: 60, max: INTERVAL_SEC_MAX }) && Number(v) % 60 === 0


/**
 * 檢核opt.intervalSec(每根K線之秒數)並轉為數值
 *
 * 有效值為60之正整數倍且至多31536000(365日)之整數(數值或數字字串，檢測之值即使用之值)；其餘一律throw(訊息不含傳入之值)
 * 不採「非預期視為未給」：每根秒數錯誤時若改用預設4hr，期別標籤(即參數鍵名)會靜默錯置，故拋錯
 *
 * @function
 * @param {Number|String} v 輸入每根K線之秒數
 * @returns {Number} 回傳秒數
 * @example
 *
 * console.log(chkIntervalSec(86400), chkIntervalSec('3600'))
 * // => 86400 3600
 *
 */
let chkIntervalSec = (v) => {
    if (!okIntervalSec(v)) {
        throw new Error(MSG_INTERVAL_SEC)
    }
    return Number(v)
}


/**
 * 讀取opt.intervalSec並檢核(各處讀取opt.intervalSec之單一入口)
 *
 * opt.intervalSec為決定資料口徑之選項，屬跨套件規格K3之例外：給了而無效即throw，不改用預設(錯誤之每根秒數若改用預設4hr，期別標籤即參數鍵名會靜默錯置)
 * 以wsemi之getOptReader之rd.strict嚴格讀取(跨套件規格V4)：opt須為一般物件(原型為Object.prototype或null)，只讀其自有屬性，鍵只取一次，檢測之值即使用之值
 * 未給(opt為undefined或null、鍵之值為undefined或null)回傳null；有效回傳轉為數值之秒數；無效回傳前throw(訊息固定、不含傳入之值)
 * opt給了而非一般物件(陣列、函數、數字、字串、布林、類別實例、原型非Object.prototype與null者、Map、已撤銷之Proxy等)或判型即拋錯者throw `invalid opt: must be a readable object`；鍵之讀取拋錯(存取器、陷阱)視為給了而無效，throw `invalid opt.intervalSec: …`，不洩漏拋出之訊息
 *
 * @function
 * @param {Object} [opt] 輸入設定物件，讀其自有屬性intervalSec，須為一般物件，undefined與null視為未給，其餘非一般物件throw
 * @param {Number|String} [opt.intervalSec] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)
 * @param {Function} [rd] 輸入同一個opt之getOptReader讀取器，供呼叫端共用(opt之每個鍵單次呼叫只取一次，不為此另建讀取器)，未給則自建
 * @returns {Number|null} 回傳秒數，未給回傳null
 * @example
 *
 * console.log(readIntervalSec({ intervalSec: '3600' }), readIntervalSec({}), readIntervalSec(null))
 * // => 3600 null null
 *
 */
let readIntervalSec = (opt, rd = null) => {
    let r = rd !== null ? rd : getOptReader('w-data-trade readIntervalSec', opt)
    let v = r.strict('intervalSec', null, okIntervalSec, DESC_INTERVAL_SEC)
    return v === null ? null : Number(v)
}


//eachPeriod, 週期表之走訪(本套件各處走訪週期表之單一入口): 只走訪自有且可列舉之字串鍵(Object.keys之次序), 以fn(值, 期別標籤)呼叫, fn回傳false即停
//  不用lodash之each: 表有鍵名'length'而其值為數值時, each把表當類陣列而改走索引, 該表之各期即消失
let eachPeriod = (kp, fn) => {
    for (let period of Object.keys(kp)) {
        if (fn(kp[period], period) === false) {
            break
        }
    }
}


//setPeriod, 週期表加一期: 一律以定義自有屬性寫入(r[period] = v於period為'__proto__'時改的是原型而非建立鍵, 該期即消失)
let setPeriod = (r, period, v) => {
    Object.defineProperty(r, period, { value: v, enumerable: true, writable: true, configurable: true })
}


//relabel, 根數為本: 各期之值(根數或參數物件)不變, 期別標籤改為「標籤所代表之根數 × 每根秒數」之時間跨度; 標籤所代表之根數 = 標籤秒數 ÷ 14400(各calc內建表之標籤皆為4hr之整數倍, 與其len一致)
let relabel = (kp, intervalSec) => {
    let r = {}
    eachPeriod(kp, (v, period) => {
        let sec = spanSecOf(period)
        if (sec === null || sec % INTERVAL_SEC_BASE !== 0) {
            throw new Error(`invalid kp[${period}]: must be labeled with a time span that is a multiple of 4hr`)
        }
        let label = spanLabelOf((sec / INTERVAL_SEC_BASE) * intervalSec)
        setPeriod(r, label, isPlainObject(v) ? { ...v } : v) //新物件, 參數物件亦複製
    })
    return r
}


//chkKp, 檢核並正規化opt.kp, 有效回傳新物件(數字字串轉為數值), 無效回傳null
let chkKp = (kpOpt) => {

    //check, 以自有且可列舉之字串鍵數判定空表(不用lodash之size: 表有鍵名'length'時回該鍵之值)
    if (!isPlainObject(kpOpt) || Object.keys(kpOpt).length === 0) {
        return null
    }

    let r = {}
    let ok = true
    eachPeriod(kpOpt, (v, period) => {

        //數值: 正整數根數
        if (iseint(v, { min: 1 })) {
            setPeriod(r, period, Number(v))
            return true
        }

        //參數物件: 根數類欄位須為正整數, 其餘欄位(如mult)原樣保留由calc之kp規則判定
        if (isPlainObject(v)) {
            let o = { ...v }
            each(SCALE_KEYS, (k) => {
                //x, 每個根數欄只讀一次(檢測之值即使用之值): 淺複製已讀者取其值, 不可列舉者讀原物件
                let x = Object.prototype.hasOwnProperty.call(o, k) ? o[k] : v[k]
                if (x !== undefined) {
                    if (iseint(x, { min: 1 })) {
                        o[k] = Number(x)
                    }
                    else {
                        ok = false
                    }
                }
            })
            if (ok) {
                setPeriod(r, period, o)
            }
            return ok
        }

        ok = false
        return false
    })

    return ok ? r : null
}


//readKp, 嚴格讀取opt.kp(K3之例外: 週期表是呼叫端指定之口徑, 給了而無效即拋, 不改用內建表): 未給(undefined、null)回傳null, 有效回傳正規化之新物件
//  rule(各calc傳入之kp規則{ desc, ok })之desc為訊息之描述, ok另判定正規化後之各期值; null(wdt.resolvePeriods)為只依一般檢核、描述為DESC_KP
let readKp = (rd, rule = null) => {
    let res = null
    rd.strict('kp', null, (v) => {
        res = chkKp(v)
        return res !== null && (rule === null || Object.values(res).every(rule.ok))
    }, rule === null ? DESC_KP : rule.desc)
    return res
}


//resolvePeriodsBy, resolvePeriods之實作, 另收kp規則rule(見readKp): 各calc以此宣告收之形狀, 不於取表後再檢值; 參數與回傳同resolvePeriods
let resolvePeriodsBy = (kp, opt, rd, rule) => {

    //check, kp為內建週期表(必須參數)
    if (!isPlainObject(kp) || Object.keys(kp).length === 0) {
        throw new Error(`invalid kp: must be a non-empty object`)
    }
    eachPeriod(kp, (v, period) => {
        if (!(iseint(v, { min: 1 }) || isPlainObject(v))) {
            throw new Error(`invalid kp[${period}]: must be a positive integer or an object`)
        }
    })

    //reader, opt之讀取器(opt.intervalSec與opt.kp共用同一個, opt之每個鍵單次呼叫只取一次); 呼叫端(有宣告選項之calc)傳入其讀取器rd者沿用之, 不另建(另建會使opt.debug、opt.funLog讀兩次); 第3參數非getOptReader之讀取器(非函數或無strict方法)者屬非預期之輸入, 視為未給而自建, 不拋錯
    let reader = typeof rd === 'function' && typeof rd.strict === 'function' ? rd : getOptReader('w-data-trade resolvePeriods', opt)

    //opt.intervalSec, 給了即檢核, 無效即拋(先於其他處理; K3之例外, rd.strict嚴格讀取: opt給了而非一般物件亦拋); 檢測之值即使用之值, 讀取一次
    let intervalSec = readIntervalSec(opt, reader)

    //opt.kp, 嚴格讀取(給了而無效即拋; 只檢測一次, 檢測之值即使用之值)
    let kpOpt = readKp(reader, rule)
    if (kpOpt !== null) {
        return kpOpt //直接採用(標籤與值皆原樣, 數字字串已轉為數值)
    }

    //relabel, 根數為本: 根數不變、標籤依根數×每根秒數換算
    if (intervalSec !== null) {
        return relabel(kp, intervalSec)
    }

    //identity, 未給opt.intervalSec: 原樣回傳(新物件, 參數物件亦複製, 避免呼叫端改動結果時牽動內建週期表)
    let r = {}
    eachPeriod(kp, (v, period) => {
        setPeriod(r, period, isPlainObject(v) ? { ...v } : v)
    })
    return r
}


/**
 * 依每根K線之時長取得各calc之實際週期表(根數為本)
 *
 * 各calc之內建週期表(kp)之值為根數(或內含根數欄位之參數物件)，界定的是線型(幾根)；標籤以每根4hr寫定，其時間跨度 = 根數 × 4hr('4hr'=1根、'12hr'=3根、'1day'=6根、'30day'=180根)
 * 給opt.intervalSec(每根秒數)：各期之值原樣保留，任何每根時長下根數不變、不剔除任何期；期別標籤改為「根數 × 每根秒數」之時間跨度(標籤規則見spanLabelOf)，例：每根1day時'4hr'(1根)為'1day'、'12hr'(3根)為'3day'、'1day'(6根)為'6day'；多參數之表(如{ tenkan, kijun, senkouB })以標籤所代表之根數同比例換算標籤；單根型態之表(僅一期且根數為1)於每根1day時為'1day'
 * opt.intervalSec未給時視為每根4hr(14400)：各期原樣回傳(新物件)；給14400時標籤亦逐一重現內建表之標籤，與未給之輸出完全相同
 * opt.kp給予時直接採用該表(標籤與值皆原樣，根數之數字字串轉為數值；同時給opt.intervalSec亦不換算標籤)，優先於opt.intervalSec之換算；自訂週期表之標籤由呼叫端自負其義，不保證等於根數×每根時長(periodInfo不適用)
 * opt內之其他鍵(含已移除之舊選項barsPerDay)視為未知鍵，忽略
 * 週期表(kp與opt.kp)之期別 = 自有且可列舉之字串鍵(Object.keys之次序)，鍵名不作特別解讀：'__proto__'(以計算屬性名建立者為自有鍵)、'constructor'、'toString'、'hasOwnProperty'、'length'皆為一般期別標籤；Symbol鍵、不可列舉鍵與繼承鍵不屬期別；表本身須為一般物件(以lodash之isPlainObject判定；類別實例、陣列、Map、原型上另有鍵之物件等非一般物件，opt.kp與kp皆拋錯)；回傳表之各期一律為其自有屬性(鍵序依一般物件之規則，整數形之鍵名在前)
 *
 * 輸入檢核：kp為必須參數，無效時throw；opt.intervalSec給了而無效時throw(見readIntervalSec，錯誤之每根秒數會使標籤即鍵名靜默錯置，故不改用預設，且先於其他處理)；opt給了而非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)亦throw `invalid opt: must be a readable object`(跨套件規格V4：讀K3例外之鍵者拒非一般物件之opt)；opt.kp為K3之例外(週期表是呼叫端指定之口徑，錯誤之值若改用內建表，期別、根數與標籤整張靜默換掉)：給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本calc用不用〕、讀取拋錯)即throw，不改用內建表
 * 呼叫端自有其他opt鍵要讀時(有宣告選項之calc)，須先建同一個opt之getOptReader讀取器並傳入第3參數rd：opt之每個鍵(含debug與funLog)單次呼叫只取一次(跨套件規格V11)；未傳時自建
 * 根數為本時(給opt.intervalSec，含14400)kp之標籤須為4hr之整數倍之標準標籤(各calc之內建表皆是)，否則throw；未給opt.intervalSec時不檢核標籤、原樣回傳(訊息皆不含傳入之值)
 *
 * @function
 * @param {Object} kp 輸入內建週期表物件，鍵為週期標籤(以每根4hr寫定)，值為根數或參數物件，須為非空物件，無效時throw
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，只讀其自有屬性，每鍵只取一次；undefined與null視為未給，其餘非一般物件throw
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，4hr為14400、1hr為3600、15m為900、1day為86400，給予時根數不變、標籤依根數×每根秒數換算，預設14400(與內建表相同)，給了而無效時throw
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件(根數類欄位須為正整數)，給予時標籤與值皆原樣採用，未給(undefined、null)採內建週期表，給了而無效即throw `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @param {Function} [rd] 輸入同一個opt之getOptReader讀取器，供呼叫端共用(opt之debug與funLog於建讀取器時讀取一次，其後之鍵每個只取一次)，須由同一個opt建立(讀取之鍵即來自建讀取器之物件)；未給或非讀取器者自建
 * @returns {Object} 回傳週期表物件(新物件，鍵序與輸入一致)
 * @example
 *
 * let kp = { '12hr': 3, '1day': 6, '7day': 42 }
 *
 * console.log(resolvePeriods(kp))
 * // => { '12hr': 3, '1day': 6, '7day': 42 }
 *
 * console.log(resolvePeriods(kp, { intervalSec: 86400 }))
 * // => { '3day': 3, '6day': 6, '42day': 42 }
 *
 * console.log(resolvePeriods(kp, { intervalSec: 3600 }))
 * // => { '3hr': 3, '6hr': 6, '42hr': 42 }
 *
 * console.log(resolvePeriods({ '4day': { tenkan: 4, kijun: 12, senkouB: 24 } }, { intervalSec: 86400 }))
 * // => { '24day': { tenkan: 4, kijun: 12, senkouB: 24 } }
 *
 * console.log(resolvePeriods({ '4hr': 1 }, { intervalSec: 86400 }))
 * // => { '1day': 1 }
 *
 * console.log(resolvePeriods(kp, { kp: { '3day': 18 } }))
 * // => { '3day': 18 }
 *
 */
let resolvePeriods = (kp, opt = {}, rd = null) => resolvePeriodsBy(kp, opt, rd, null)


export { INTERVAL_SEC_BASE, INTERVAL_SEC_MAX, SCALE_KEYS, spanLabelOf, spanSecOf, chkIntervalSec, readIntervalSec, eachPeriod, KP_RULE_ANY, KP_RULE_INT, KP_RULE_INT2, KP_RULE_LEN_MULT, readKp, resolvePeriodsBy }
export default resolvePeriods
