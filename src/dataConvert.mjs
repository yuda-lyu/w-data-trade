import path from 'path'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import filter from 'lodash-es/filter.js'
import flatten from 'lodash-es/flatten.js'
import some from 'lodash-es/some.js'
import uniq from 'lodash-es/uniq.js'
import isEqual from 'lodash-es/isEqual.js'
import min from 'lodash-es/min.js'
import max from 'lodash-es/max.js'
import isestr from 'wsemi/src/isestr.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import chkArr from './chkArr.mjs'
import isobj from 'wsemi/src/isobj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import arrFilterByENum from 'wsemi/src/arrFilterByENum.mjs'
import fsWriteTextAtomic from 'wsemi/src/fsWriteTextAtomic.mjs'
import chkFsResult from 'wsemi/src/chkFsResult.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import isPathInside from 'wsemi/src/isPathInside.mjs'
import foldFileName from 'wsemi/src/foldFileName.mjs'
import arrAverage from 'w-statistic/src/arrAverage.mjs'
import arrStd from 'w-statistic/src/arrStd.mjs'
import { INTERVAL_SEC_BASE, readIntervalSec } from './resolvePeriods.mjs'
import snapOpt from './snapOpt.mjs'
import hasField from './hasField.mjs'
import hasOutKey from './hasOutKey.mjs'
import isPeriodResults from './isPeriodResults.mjs'
import calcOrig from './calcOrig.mjs'
import { KEY_CALCS, calcLabels } from './builtinCalcs.mjs'


//MSG_BY_PERIOD, nm.byPeriod無效時之固定訊息(不含輸入值)
const MSG_BY_PERIOD = 'invalid deal.nm.byPeriod: must be an object of { avg, std } with a finite avg and a finite std > 0'

//MSG_NM_AVG、MSG_NM_STD, nm.avg與nm.std無效時之固定訊息(不含輸入值)
const MSG_NM_AVG = 'invalid deal.nm.avg: must be a finite number'
const MSG_NM_STD = 'invalid deal.nm.std: must be a finite number greater than 0'

//MSG_TIME_JSON、MSG_FD_SELF_DATA_WRITE, 寫出序列檔失敗時之固定訊息(不含路徑、輸入值與原錯誤之訊息): 序列(其中之time來自輸入)無法轉成JSON, 或time轉JSON時會被略去; 建立資料夾、寫暫存檔或改名取代失敗(系統錯誤碼設於err.code)
const MSG_TIME_JSON = 'invalid time: must be serializable as JSON'
const MSG_FD_SELF_DATA_WRITE = 'invalid fdSelfData: must allow writing files'

//SEGMENT_OPT, 組成輸出檔名之段之檢核選項(wsemi之chkPath之segment: 單一檔名, 固定套Windows之嚴格規則而不依執行環境, 同一值於各平台之結果相同)
const SEGMENT_OPT = Object.freeze({ segment: true })

//MSG_OUTPUT_OUTSIDE, 組好之輸出檔完整路徑不在fdSelfData內時之固定訊息(不含路徑)
const MSG_OUTPUT_OUTSIDE = 'invalid output file: must be inside fdSelfData'


//chkPart, 以wsemi之chkPath檢核路徑類之值, 無效即拋固定訊息(chkPath之說明字串: `invalid <name>: must …`, 格式依跨套件規格V19, 不含輸入值; name帶位置與索引); opt為chkPath之選項(未給為整段路徑: 非空字串且不含NUL; segment為單一檔名)
let chkPart = (v, name, opt) => {
    let msg = chkPath(v, name, opt)
    if (msg !== '') {
        throw new Error(msg)
    }
}


//chkSegment, 組成輸出檔名之一段(cointpe、keyKind、keysIn元素、method、keyOut、period)不可作為檔名時拋固定訊息(見chkPart)
let chkSegment = (v, name) => chkPart(v, name, SEGMENT_OPT)


//snapNmNum, 讀取並檢核nm.avg或nm.std(只讀取一次, 讀取拋錯視為無效; 檢測之值即使用之值):
//  undefined與null視為未給, 回傳{ ok: true, v: def }; 須為typeof為number之有限數值(不收數字字串與BigInt), min給了者須大於min; 無效回傳{ ok: false, v: def }
let snapNmNum = (nm, key, def, min) => {
    try {
        let v = nm[key]
        if (v === undefined || v === null) {
            return { ok: true, v: def }
        }
        if (typeof v !== 'number' || !Number.isFinite(v)) {
            return { ok: false, v: def }
        }
        if (min !== null && !(v > min)) {
            return { ok: false, v: def }
        }
        return { ok: true, v }
    }
    catch (err) {
        return { ok: false, v: def }
    }
}


//snapByPeriod, 讀取並檢核deal.nm.byPeriod(各鍵與各值只讀取一次, 讀取拋錯視為無效; 檢測之值即使用之值):
//  null與undefined視為未給, 回傳{ ok: true, snap: null }; 須為一般物件(可為空物件), 各值須為物件且avg為有限數值、std為有限數值且大於0(只收數值，不收數字字串與BigInt);
//  有效時snap為Map(自有且可列舉之期別標籤 => { avg, std }, 為檢核當下讀得之值), 其後正規化只用此快照, 不再讀取呼叫端之物件; 無效回傳{ ok: false, snap: null }
let snapByPeriod = (nm) => {
    try {
        let byPeriod = get(nm, 'byPeriod')
        if (byPeriod === null || byPeriod === undefined) {
            return { ok: true, snap: null }
        }
        if (!isobj(byPeriod)) {
            return { ok: false, snap: null }
        }
        let snap = new Map()
        for (let k of Object.keys(byPeriod)) {
            let v = byPeriod[k]
            if (!isobj(v)) {
                return { ok: false, snap: null }
            }
            let avg = v.avg
            let std = v.std
            if (typeof avg !== 'number' || !Number.isFinite(avg)) {
                return { ok: false, snap: null }
            }
            if (typeof std !== 'number' || !Number.isFinite(std) || std <= 0) {
                return { ok: false, snap: null }
            }
            snap.set(k, { avg, std })
        }
        return { ok: true, snap }
    }
    catch (err) {
        return { ok: false, snap: null }
    }
}


//sameOpt, 傳給calc之兩份optMethod是否深層相等(未給者為{}); 比對時讀取拋錯者無從得知, 視為否
let sameOpt = (omA = {}, omB = {}) => {
    try {
        return isEqual(omA, omB)
    }
    catch (err) {
        return false
    }
}


//hasKeyIn, 任一列是否有keyIn該欄(見hasField), 判法同各calc之取值: calcOrig取列之鍵, 其餘以lodash之get取值(可為'a.b'之巢狀路徑)
let hasKeyIn = (arr, keyIn, f) => {
    return some(arr, (v) => hasField(v, keyIn, f !== calcOrig))
}


//quantile7, 已排序陣列(長度至少1, 皆為有限數值)之第7型分位數: h = (n - 1) * q，x[floor(h)] + (h - floor(h)) * (x[floor(h) + 1] - x[floor(h)])，h為整數時即x[h]
let quantile7 = (xs, q) => {
    let h = (xs.length - 1) * q
    let i = Math.floor(h)
    let f = h - i
    if (f === 0) {
        return xs[i]
    }
    return xs[i] + f * (xs[i + 1] - xs[i])
}


//statOf, 一組數值序列之統計{n,avg,std,min,max,median,q25,q75}(各期與攤平之全期皆用本函數): 只取有限數值(wsemi之arrFilterByENum; NaN、±Infinity與非數值皆不計入，與w-statistic之arrAverage、arrStd取用之母體相同)，n為有限值之個數；n為0時其餘欄皆為null
//  avg與std用w-statistic之arrAverage與arrStd，min與max用lodash(取原順序中之極值，平手取先出現者，與回傳列既有之min、max相同)，分位數為第7型(排序後之有限值，相鄰兩值皆有限，無須特例)
let statOf = (ps) => {
    let vs = arrFilterByENum(ps)
    let n = vs.length
    if (n === 0) {
        return { n, avg: null, std: null, min: null, max: null, median: null, q25: null, q75: null }
    }
    let xs = Float64Array.from(vs).sort()
    return { n, avg: arrAverage(vs), std: arrStd(vs), min: min(vs), max: max(vs), median: quantile7(xs, 0.5), q25: quantile7(xs, 0.25), q75: quantile7(xs, 0.75) }
}


//rowToJson, 序列之一列({ time, param })轉為JSON; time有給(不為undefined)而轉JSON時會被略去者(Symbol、函數、toJSON回傳undefined等)拋錯: 寫出之列會沒有time而看似成功. param恆為數值或null而不會被略去, 故以param起首者即沒有time
let rowToJson = (v) => {
    let c = JSON.stringify(v)
    if (v.time !== undefined && c.startsWith('{"param":')) {
        throw new Error(MSG_TIME_JSON)
    }
    return c
}


//writeSeries, 寫出一期之序列檔(下游讀取之結果檔): 內容同JSON.stringify(vs)(逐列轉換, 見rowToJson); 先寫同資料夾之暫存檔再改名取代目標檔(wsemi之fsWriteTextAtomic), 失敗時目標檔維持原內容(或仍不存在)且不留暫存檔
//  轉JSON拋錯或寫入失敗(回傳{ error }, 由chkFsResult檢查)即拋固定訊息, 不吞錯; 改名之重試用盡亦回{ error }、目標維持原內容(wsemi 1.9.91起無退回直接覆寫之選項); 目標為資料夾、連結或其他特殊項目者於寫暫存檔前即被拒(wsemi 1.9.128起code為EISDIR或EINVAL)
let writeSeries = (fp, vs) => {
    let c = ''
    try {
        c = `[${map(vs, (v) => rowToJson(v)).join(',')}]`
    }
    catch (err) {
        throw new Error(MSG_TIME_JSON) //訊息固定(不含拋出之訊息)
    }
    chkFsResult(fsWriteTextAtomic(fp, c), MSG_FD_SELF_DATA_WRITE)
}


/**
 * 依methods內各method呼叫kp對應之calc函式產生指標序列，再依各deal之nm(avg,std)做z-score正規化，並輸出各method/keyIn/keyOut組合之統計量
 *
 * 若opt.funAddKeysIn為函式，會先逐筆對arrOhlc呼叫該函式(可回傳Promise)以轉換/擴增輸入資料
 * 對keysIn(輸入計算所用數值欄位名稱)與methods(指標方法設定)做雙層迴圈，各methods[i]需含method(對應kp之鍵)、deals(輸出設定陣列)、optMethod(傳入calc函式之opt，可選，預設{})
 * 呼叫kp[method](arr,keyIn,optMethod)取得rrs(各期{period,len,vs}結果)後，對每個deal依其keyOut取值並以(值-avg)/std正規化(數字字串轉為數值；缺值，即沒有該鍵、null、空字串與其他非有效數字者〔以wsemi之isenum判定，含NaN、±Infinity、布林、BigInt、十六進位寫法之字串與包裝物件〕，不當成0計算，該列照常輸出而param為null，亦不計入統計)，若deal.keyIn有指定則僅處理keyIn相符者，其餘略過(deal.keyIn於本次呼叫只讀一次，同一deal物件重複出現者亦同，是否處理與比對皆用讀得之值)
 * deal.nm.byPeriod(選配，null與undefined視為未給)為物件，鍵為期別標籤(即各期之period)、值為{avg,std}(period為數值型者以其字串查找，如period為1者對應鍵'1')：某期別於byPeriod有自己之鍵(自有且可列舉者，與檢核所走訪之鍵相同)者用其avg與std正規化，否則用nm.avg與nm.std；byPeriod之各鍵與各值於檢核時只讀取一次(讀取拋錯視為無效)，其後正規化用檢核時讀得之值；未給byPeriod時行為與既有相同
 * 各calc之回傳須為各期物件{period,len,vs}之陣列(vs為陣列；period與len不得缺漏，即不為undefined與null，period之內容另見下之檔名段，len不限型別、原樣交回於periods；空陣列與vs為空陣列之期皆有效，如資料筆數不足者；各期之period、len、vs於回傳後各只讀一次)，否則於寫出該次calc之任何檔前reject `invalid methods[i].result: must be an array of { period, len, vs } objects`(i為methods之索引；opt.denyOutput為true時亦檢核；先前之calc已寫出之檔保留)
 * deal.keyOut須為計算結果列之鍵：該次calc回傳之各期全部列皆沒有該鍵者，於寫出該次calc之任何檔前reject `invalid methods[i].deals[j].keyOut: must be a key of the rows returned by the method`(i、j為索引，不含輸入值；opt.denyOutput為true時亦檢核；先前之calc已寫出之檔保留)。只有部分列沒有該鍵者為缺值，不拒(如calcEma各期之第0列無value、diff、ratio)；各期皆至多1列者(資料筆數不足)無從判定，不拒。列之鍵含自有鍵與類別實例之存取器，不含只由Object.prototype繼承者(如'toString'、'constructor')
 * 除非opt.denyOutput為true，否則會將各期正規化後之序列以檔名`${cointpe}_${keyKind}_${keyIn}_${keyOut}_${method}_${period}.json`寫入fdSelfData資料夾(不存在時建立)
 * 組成檔名之各段(cointpe、keyKind、keysIn之元素、各methods[i].method、會處理之deal之keyOut、各期之period)須可作為檔名之一段(wsemi之chkPath之segment，固定套Windows之嚴格規則而不依執行環境，同一值於各平台之結果相同)：非空字串、不含NUL字元、不含'/'與反斜線、不為'.'與'..'、不含控制字元(0x00~0x1F)與`< > : " | ? *`(冒號含磁碟機代號，如'D:')、尾端非點或空白、不為Windows保留裝置名(CON、PRN、AUX、NUL、COM0~COM9、LPT0~LPT9等，大小寫不分，含加副檔名者如'nul.txt')(空白、中文、'..'起首之一般名稱可用，如'..a'與'a b')；period須為非空字串或有限數(含bigint，以其字串檢核)。period以外各段於任何計算(含opt.funAddKeysIn與calc)與寫檔前檢核；period於該次calc回傳後、寫出其任何檔前檢核(先前之calc已寫出之檔保留)；opt.denyOutput為true時亦檢核。不合即reject chkPath之說明字串(格式`invalid <名稱>: must …`，名稱依位置為`cointpe`、`keyKind`、`opt.keysIn[i]`、`methods[i].method`、`deal.keyOut`、`methods[i].result[j].period`，i、j為索引；非字串或空字串為`must be a non-empty string`，含NUL為`must not contain a NUL character`，其餘為`must be a single file or folder name (no path separators, not '.' or '..', no control characters or <>:"|?*, no trailing dot or space, not a Windows reserved device name)`；訊息不含輸入值)。method、deals、keyOut與period各以檢核時讀得之值使用。寫每檔前另以wsemi之isPathInside確認組好之完整路徑位於fdSelfData內，否則reject `invalid output file: must be inside fdSelfData`
 * 輸出檔名(含期別)不得重複(不分大小寫，固定依Windows之規則：逐字元轉小寫後比對，轉後長度改變者保留原字元：'Σ'與'σ'、'ᾳ'與'ᾼ'視為相同，'ς'與'σ'不同；Windows視為不同之少數字元如'ß'與'ẞ'亦視為相同而拒絕)，否則後寫者會蓋掉先寫者，重複者reject `invalid methods[i].deals[j]: must have a unique output file name (case-insensitive)`(i、j為後出現者之索引)。期別以外各段相同者(如同一method列兩次，或同一deals內兩個deal之keyOut相同)，計算前確知期別亦重複者於任何計算與寫檔前即拒：兩者為kp內之同一函式、optMethod深層相等(未給視為{}；不分鍵之次序)且keyIn相同，或兩者皆為本套件之calc函式且期別標籤有交集；其餘(如期別由其他選項或keyIn決定之自訂函式)於該次calc回傳後、寫出其任何檔前以實際之檔名判定(先前已寫出之檔保留，不被蓋掉)，期別不重複者可用。同一次calc之結果內有兩期之標籤相同(不分大小寫，數值與其字串視為相同)者亦以同一訊息拒絕。要以不同之optMethod或nm各輸出一份者，於kp內以不同名稱登記同一函式即可。opt.denyOutput為true時不寫檔，故不檢核；keysIn之元素重複者不拒：calc函式須為同一輸入得同一輸出者，兩次寫入之內容相同
 * keysIn之元素拼錯者：kp內之函式為本套件之calcOrig、calcMa、calcEma或calcVec(讀取keyIn該欄，整欄皆無值時不拒絕)，且有會處理該元素之deal，而該元素不是任何一列(轉換後，見opt.funAddKeysIn)之鍵(判法同上，不含只由Object.prototype繼承者)者，於該次計算前reject `invalid opt.keysIn[i]: must be a key of the rows`(i為opt.keysIn之索引；opt.denyOutput為true時亦檢核；calcMa、calcEma、calcVec可用'a.b'之巢狀路徑)。其餘calc函式與自訂函式不判定
 * 須待計算才得知之檢核(期別標籤、keyOut、輸出檔名、keysIn之元素)以單次calc為單位，於寫出該次calc之任何檔前進行，不等全部calc算完才寫檔：中途reject時，較早之calc已寫出之檔保留，修正後以相同名稱重跑者即覆寫；修正時改了組成檔名之名稱(如kp之method名、keyIn、keyOut)或期別標籤者，以舊名稱寫出之檔不會被覆寫，須自行刪除
 * 各檔先寫同資料夾之暫存檔(檔名以`.tmp`結尾)再改名取代目標檔(wsemi之fsWriteTextAtomic)，故同名之既有檔維持原內容或換成完整之新內容，不會出現寫到一半之檔(行程於改名前被強制終止，或失敗後暫存檔本身刪不掉時，可能殘留該暫存檔)；既有之目標須為一般檔或不存在，為資料夾、連結(符號連結、目錄連結〔junction〕)或其他特殊項目時不寫(連結與其指向之物皆不改)，即以下列寫入失敗之訊息reject(err.code為EISDIR或EINVAL)
 * 暫存檔名比目標檔名多約25個字元，故檔名超過約230個字元者寫不出(檔案系統之檔名上限約255)
 * 每檔各自原子，同一次呼叫寫出之整組檔非原子：任一檔寫入失敗即reject(Error)，不再寫出後續各檔、不再呼叫後續之calc(本次呼叫已寫出之檔保留新內容，其餘維持原內容或仍不存在)：建立資料夾、寫暫存檔或改名失敗，以及目標為資料夾、連結或其他特殊項目，為`invalid fdSelfData: must allow writing files`(錯誤碼如EPERM、EBUSY、ENOSPC、ENOTDIR、ENOENT設於err.code；目標為資料夾者為EISDIR，為連結或其他特殊項目者為EINVAL)，序列(其中之time)無法轉成JSON，或time為轉JSON時會被略去之值(Symbol、函數、toJSON回傳undefined者等)為`invalid time: must be serializable as JSON`(time為undefined或列沒有time者不拒，寫出之該列沒有time)；訊息皆不含路徑、輸入值與原錯誤之訊息
 * 須待計算才得知者(見上)以外之全部檢核先於任何計算(含opt.funAddKeysIn與calc)與寫檔：opt.keysIn(有給時，見opt.keysIn；給了而無效即reject `invalid opt.keysIn: must be a non-empty array of non-empty strings`或`invalid opt.keysIn[i]: must be a non-empty string`)、methods各元素(須為物件，method須為字串且存在於kp，deals須為非空陣列，各deal之keyOut須為字串、nm須為物件、nm.avg與nm.std有給時須為有限數值且std大於0(只收typeof為number者，不收數字字串與BigInt；未給或null為avg 0、std 1)、nm.byPeriod有給時須為一般物件(可為空物件)且各值為物件、avg為有限數值、std為有限數值且大於0(同樣只收數值，不收數字字串)，deal.keyIn有指定而不在keysIn內之deal不會被處理故不檢核)、各methods[i].optMethod之intervalSec(每根秒數，見resolvePeriods)，以及period以外組成檔名之段(見上)；任一無效即reject且不寫出任何檔
 * 檢核失敗之訊息皆為固定詞彙(只含位置與期望之種類，不含輸入值)，亦不以console輸出輸入：`invalid methods[i]: must be a non-empty object`、`invalid methods[i].method: must be a non-empty string`、`invalid methods[i].method: must be a key of kp`、`invalid methods[i].deals: must be a non-empty array`、`invalid deal.keyOut: must be a non-empty string`、`invalid deal.nm: must be a non-empty object`、`invalid deal.nm.avg: must be a finite number`、`invalid deal.nm.std: must be a finite number greater than 0`、`invalid deal.nm.byPeriod: must be an object of { avg, std } with a finite avg and a finite std > 0`；nm.avg、nm.std、nm.byPeriod與其各鍵於檢核時只讀取一次(讀取拋錯視為無效)，其後正規化只用檢核時讀得之值
 * 同一次呼叫內各method之optMethod.intervalSec須相同(未給視為14400，數字字串與數值視為同值)，否則reject `invalid methods[i].optMethod.intervalSec: must be the same in every method`(i為第一個與先前不一致者之索引)，以免不同每根時長之序列靜默寫進同一資料夾；各method之optMethod.intervalSec皆未給時行為與既有相同
 * 各method之optMethod(一般物件者)於入口取一份快照傳給calc：每個鍵於本次呼叫只讀使用端物件一次(入口讀得之值即calc使用之值，跨套件規格V11)。快照與原物件同原型、含其全部自有鍵(本套件不認得之鍵亦保留)，存取器於首次被讀到值時呼叫一次並留存該值(拋錯者照原樣傳出、不留存)，對既有鍵之寫入照舊寫回原物件、刪除鍵只作用於快照；calc收到者不是原物件本身，故calc於其上新增原物件沒有之鍵不會出現在原物件上，同一個物件重複給多個method者共用同一份快照
 * 最終計算全期攤平後序列(各期以其自己之常數正規化後)之avg、std、min、max，另增n、median、q25、q75與periods(依各期次序之陣列，各元素{period,len,n,avg,std,min,max,median,q25,q75}為該期正規化後序列之統計)，彙整為單筆結果；nm為{avg:0,std:1}且未給byPeriod時，periods即為各期原值之統計
 * 回傳列與periods之全部統計(n、avg、std、min、max、median、q25、q75)只取有限數值：NaN、±Infinity與非數值皆不計入(例如nm.std極小使正規化後溢位為±Infinity者亦不計入)，n為有限值之個數，avg與std用w-statistic之arrAverage與arrStd(取用之母體相同)，min與max為有限值中之極值，median、q25、q75為第7型分位數(排序後h=(n-1)*q，x[floor(h)]+(h-floor(h))*(x[floor(h)+1]-x[floor(h)])，n為1時即該值)；n為0者(無有限值)其餘統計欄皆為null，回傳列之min與max亦然；正規化後非有限之值與缺值於寫出之檔皆為null，該列保留
 * 必須參數(name、symbol、interval、cointpe、keyKind、methods、arrOhlc、kp、fdSelfData)給錯值即reject，先於任何計算(含opt.funAddKeysIn與calc)與寫檔(含opt.denyOutput為true時)，依此次序檢核、報第一個無效者；訊息依跨套件規格V19(`invalid <名稱>: must <種類>`，固定詞彙、不含輸入值，不以console輸出)：`invalid name: must be a non-empty string`、`invalid symbol: must be a non-empty string`、`invalid interval: must be a non-empty string`、`invalid cointpe: must be a non-empty string`、`invalid keyKind: must be a non-empty string`(cointpe與keyKind另見上之檔名段規則)、`invalid methods: must be a non-empty array`、`invalid arrOhlc: must be a non-empty array`(此二者為陣列但為空; 不是陣列者為`invalid methods: must be an array`、`invalid arrOhlc: must be an array`)、`invalid kp: must be a non-empty object`、`invalid fdSelfData: must be a non-empty string`與`invalid fdSelfData: must not contain a NUL character`(fdSelfData以wsemi之chkPath判定，判準為非空字串且不含NUL字元)
 *
 * @function
 * @param {String} name 輸入名稱字串，須為非空字串，否則reject `invalid name: must be a non-empty string`(只檢核、不使用)
 * @param {String} symbol 輸入交易對代碼字串，例如'BTCUSDT'，須為非空字串，否則reject `invalid symbol: must be a non-empty string`(只檢核、不使用)
 * @param {String} interval 輸入K線週期字串，例如'4hr'，須為非空字串，否則reject `invalid interval: must be a non-empty string`(只檢核、不使用，也不與opt.intervalSec核對)
 * @param {String} cointpe 輸入幣別類型字串，用於組合輸出檔名，例如'price'；須為非空字串且可作為檔名之一段(見上)
 * @param {String} keyKind 輸入資料種類字串，用於組合輸出檔名，例如'ohlc'；須為非空字串且可作為檔名之一段(見上)
 * @param {Array} methods 輸入指標方法設定陣列，須為非空陣列(不是陣列者reject `invalid methods: must be an array`，空陣列reject `invalid methods: must be a non-empty array`)，各元素為{method,deals,optMethod}，method需存在於kp，deals為{keyIn,keyOut,nm:{avg,std,byPeriod}}之陣列(byPeriod為選配，見上)，optMethod為傳入calc函式之opt(可選，預設{}；須為一般物件，undefined與null視為未給而傳入{}，其餘非一般物件於任何計算與寫檔前reject `invalid opt: must be a readable object`，同calc；其intervalSec之檢核見下)
 * @param {Array} arrOhlc 輸入K線陣列，須為非空陣列；不是陣列者reject `invalid arrOhlc: must be an array`，空陣列reject `invalid arrOhlc: must be a non-empty array`
 * @param {Object} kp 輸入method名稱對應calc函式之映射物件，函式簽章為(arr,keyIn,optMethod)=>rrs，須為非空物件，否則reject `invalid kp: must be a non-empty object`
 * @param {String} fdSelfData 輸入輸出json檔案所在資料夾路徑字串，須為非空字串(否則reject `invalid fdSelfData: must be a non-empty string`)且不含NUL字元(否則reject `invalid fdSelfData: must not contain a NUL character`)，皆先於任何計算與寫檔(含opt.denyOutput為true時)；相對路徑於呼叫之初以當下之工作目錄解析一次，其後工作目錄改變者仍寫入同一夾
 * @param {Object} [opt={}] 輸入設定物件，預設{}；每鍵只讀一次。funAddKeysIn與denyOutput經wsemi之getOptReader宣告(跨套件規格K3、V11)：給了即檢測，非預期之輸入(型別不符)視為未給而改用預設、不reject，opt.debug恰為true時每個鍵每個行程警告一次(固定詞彙、不含傳入之值，出口為opt.funLog或console.warn，funLog以(msg, { fn, reason, key })呼叫，fn為'w-data-trade dataConvert')；鍵之讀取拋錯視為未給(opt.debug恰為true時以同一文字警告，reason為'unreadable')；opt須為一般物件(原型為Object.prototype或null)，只讀其自有屬性：keysIn決定計算之欄位，屬K3之例外，經rd.strict嚴格讀取(跨套件規格V4)，故opt給了而非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)或不可讀即reject `invalid opt: must be a readable object`(undefined與null視為未給)，keysIn給了而無效亦reject(見opt.keysIn)，皆先於任何計算與寫檔
 * @param {Function} [opt.funAddKeysIn] 輸入用於逐筆轉換/擴增arrOhlc之函式，可回傳Promise(等待其結果，拒絕者照原樣由本函數之Promise傳出)，非函式視為未給，預設不轉換
 * @param {Array} [opt.keysIn=['none']] 輸入計算所用數值欄位名稱字串陣列，預設['none']；未給(undefined、null)取預設，給了須為非空陣列且元素皆為非空字串，否則reject、不改用預設且不寫出任何檔：非陣列、空陣列、鍵或元素之讀取拋錯為`invalid opt.keysIn: must be a non-empty array of non-empty strings`，元素非非空字串為`invalid opt.keysIn[i]: must be a non-empty string`，元素不可作為檔名之一段為chkPath之說明字串(如`invalid opt.keysIn[i]: must be a single file or folder name (…)`，見上；i為元素之索引；訊息皆不含輸入值)；元素不是任何一列之鍵者於計算時檢核(`invalid opt.keysIn[i]: must be a key of the rows`，見上)
 * @param {Boolean} [opt.denyOutput=false] 輸入是否禁止寫出json檔案布林值，只收true與false(不收1、0、'true'等，視為未給)，為true時不寫檔，預設false(不禁止)
 * @returns {Promise} 回傳Promise，resolve為各method/keyIn/keyOut組合之統計結果陣列，各元素為{method,keyIn,keyOut,avg,std,min,max,n,median,q25,q75,periods}
 * @example
 *
 * import calcMa from './calcMa.mjs'
 *
 * let arr = []
 * for (let i = 0; i < 200; i++) {
 *     arr.push({
 *         time: new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19),
 *         Close: 100 + Math.sin(i * 0.7) * 5 + Math.cos(i * 0.31) * 3,
 *     })
 * }
 *
 * let kp = { ma: calcMa }
 *
 * let methods = [
 *     {
 *         method: 'ma',
 *         deals: [
 *             { keyOut: 'param', nm: { avg: 0, std: 1 } },
 *         ],
 *         optMethod: {},
 *     },
 * ]
 *
 * dataConvert('demo', 'BTCUSDT', '4hr', 'price', 'ohlc', methods, arr, kp, './tmp/unused', { denyOutput: true, keysIn: ['Close'] })
 *     .then((rs) => {
 *         console.log(rs)
 *         // => [
 *         //   {
 *         //     method: 'ma',
 *         //     keyIn: 'Close',
 *         //     keyOut: 'param',
 *         //     avg: 99.968791151179,
 *         //     std: 1.3207330769565093,
 *         //     min: 95.38244060380985,
 *         //     max: 104.64005705802747,
 *         //     n: 852,
 *         //     median: 99.98218642034857,
 *         //     q25: 99.60840606727731,
 *         //     q75: 100.35553691748575,
 *         //     periods: [ [Object], [Object], [Object], [Object], [Object], [Object] ]
 *         //   }
 *         // ]
 *         console.log(rs[0].periods.map((v) => `${v.period}:${v.len}:${v.n}`).join(' '))
 *         // => 1day:6:195 2day:12:189 4day:24:177 7day:42:159 15day:90:111 30day:180:21
 *     })
 *
 */
let dataConvert = async (name, symbol, interval, cointpe, keyKind, methods, arrOhlc, kp, fdSelfData, opt = {}) => {

    //check
    //  必須參數給錯值即拒, 訊息依跨套件規格V19(`invalid <名稱>: must <種類>`, 不含輸入值)
    if (!isestr(name)) {
        throw new Error(`invalid name: must be a non-empty string`)
    }
    if (!isestr(symbol)) {
        throw new Error(`invalid symbol: must be a non-empty string`)
    }
    if (!isestr(interval)) {
        throw new Error(`invalid interval: must be a non-empty string`)
    }
    chkSegment(cointpe, 'cointpe') //組成輸出檔名之段(各平台皆依Windows之嚴格規則; 非字串或空字串為must be a non-empty string), 先於任何計算與寫檔(含denyOutput)
    chkSegment(keyKind, 'keyKind')
    chkArr(methods, 'methods') //非陣列之判準同各calc(chkArr: Array.isArray), 訊息`invalid methods: must be an array`; 空陣列之訊息見下
    if (!isearr(methods)) {
        throw new Error(`invalid methods: must be a non-empty array`)
    }
    chkArr(arrOhlc, 'arrOhlc')
    if (!isearr(arrOhlc)) {
        throw new Error(`invalid arrOhlc: must be a non-empty array`)
    }
    if (!iseobj(kp)) {
        throw new Error(`invalid kp: must be a non-empty object`)
    }
    chkPart(fdSelfData, 'fdSelfData') //寫出之目標夾給了而無效即拒(跨套件規格〈寫入或刪除目標之路徑 opt 比照〉): 須為非空字串且不含NUL字元(chkPath之二分), 先於任何計算與寫檔

    //fd, 寫出之目標夾之絕對路徑: 於呼叫之初解析一次, 其後皆用此值(相對路徑者, 執行期間工作目錄改變時整組檔仍寫入同一夾)
    let fd = path.resolve(fdSelfData)

    //opt, funAddKeysIn與denyOutput經getOptReader讀取(每鍵只讀一次; 給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告; 跨套件規格K3、V11); keysIn屬K3之例外, 見下
    let rd = getOptReader('w-data-trade dataConvert', opt)
    let funAddKeysIn = rd('funAddKeysIn', null, isfun, 'a function', 'no conversion')
    let denyOutput = rd('denyOutput', false, (v) => typeof v === 'boolean', 'a boolean', 'false')

    //keysIn, 決定計算之欄位, 屬跨套件規格K3之例外(決定資料口徑之opt), 以rd.strict嚴格讀取(跨套件規格V4): 未給(undefined、null)取預設['none']; 給了而無效即拒, 不改用預設(改用預設會得到看似成功之空輸出)
    //  opt給了而非一般物件(陣列、函數、類別實例、已撤銷之Proxy等)即拒`invalid opt: must be a readable object`; 鍵或元素之讀取拋錯(存取器、陷阱、已撤銷之陣列Proxy)視為給了而無效, 訊息固定(不含拋出之訊息)
    //  鍵只讀一次、元素於檢測時取快照, 其後只用快照(檢測之值即使用之值; isearr對長度1之陣列會另讀v[0], 故不用); 元素之檢核另帶索引(位置定位), 見下
    let keysIn = ['none']
    let keysInSnap = null
    rd.strict('keysIn', null, (v) => {
        if (!isarr(v)) {
            return false
        }
        let c = Array.from(v)
        if (c.length === 0) {
            return false
        }
        keysInSnap = c
        return true
    }, 'a non-empty array of non-empty strings')

    //check, 全部檢核先於任何計算(opt.funAddKeysIn與calc)與寫檔: 任一無效即拒, 輸出夾不留任何檔
    //  訊息與先前於逐method迴圈內檢核時相同; deal.keyIn有指定而不在keysIn內之deal不會被處理, 故不檢核(與先前相同)
    //  各訊息為固定詞彙, 只含位置與期望之種類, 不含輸入值, 亦不以console輸出輸入(跨套件規格V19、V20與〈診斷輸出與遮罩〉)
    if (keysInSnap !== null) {
        each(keysInSnap, (keyIn, i) => {
            if (!isestr(keyIn)) {
                throw new Error(`invalid opt.keysIn[${i}]: must be a non-empty string`)
            }
            chkSegment(keyIn, `opt.keysIn[${i}]`)
        })
        keysIn = keysInSnap
    }
    let intervalSecFirst = null
    let keyIns = new Map() //deal => keyIn(檢核時讀得之原值; 每個deal物件只讀取一次)
    let snaps = new Map() //deal => { keyOut, avg, std, byPeriod }(檢核時讀得且已檢核之值; 每個deal物件只讀取一次)
    let plans = [] //依methods次序之{ method, deals, om }, 皆為檢核時讀得者(deals為會處理之deal之{ keyIn, keyOut, avg, std, byPeriod, j }, j為其於原deals之索引); 計算與寫檔只用此清單(檢測之值即使用之值: method、keyIn與keyOut組成輸出檔名或決定是否處理)
    let omSnaps = new Map() //optMethod物件 => 快照(snapOpt: 同一物件於本次呼叫只建一份, 各鍵只讀使用端物件一次)
    each(methods, (m, i) => {

        //check
        if (!iseobj(m)) {
            throw new Error(`invalid methods[${i}]: must be a non-empty object`)
        }

        //method
        let method = get(m, 'method')

        //check
        if (!isestr(method)) {
            throw new Error(`invalid methods[${i}].method: must be a non-empty string`)
        }

        //check
        if (!haskey(kp, method)) {
            throw new Error(`invalid methods[${i}].method: must be a key of kp`)
        }

        //check, method組成輸出檔名之段
        chkSegment(method, `methods[${i}].method`)

        //deals
        let deals = get(m, 'deals')

        //check
        if (!isearr(deals)) {
            throw new Error(`invalid methods[${i}].deals: must be a non-empty array`)
        }

        //check, 各deal
        let picked = [] //本method會處理之deal
        each(deals, (deal, j) => {

            //_keyIn, 同一deal物件只讀取一次
            if (!keyIns.has(deal)) {
                keyIns.set(deal, get(deal, 'keyIn'))
            }
            let _keyIn = keyIns.get(deal)

            //check, 有指定keyIn且不在keysIn內者不會被處理
            if (isestr(_keyIn) && !keysIn.includes(_keyIn)) {
                return
            }

            //keyOut, 同一deal物件只讀取一次
            let keyOut = snaps.has(deal) ? snaps.get(deal).keyOut : get(deal, 'keyOut')

            //check
            if (!isestr(keyOut)) {
                throw new Error(`invalid deal.keyOut: must be a non-empty string`)
            }

            //check, keyOut組成輸出檔名之段
            chkSegment(keyOut, 'deal.keyOut')

            //nm
            let nm = get(deal, 'nm')

            //check
            if (!iseobj(nm)) {
                throw new Error(`invalid deal.nm: must be a non-empty object`)
            }

            //avg、std、byPeriod, 給了即檢核(訊息固定, 不含輸入值), 並取快照供其後正規化使用(檢測之值即使用之值)
            //  avg與std為選配(undefined與null視為未給, 取avg 0、std 1), 給了須為有限數值, std須大於0(只收typeof為number者, 不收數字字串與BigInt); byPeriod見snapByPeriod
            if (!snaps.has(deal)) { //同一deal物件重複出現(例如多個method共用同一deals陣列)時, 沿用已檢核之快照, 不重讀
                let a = snapNmNum(nm, 'avg', 0, null)
                if (!a.ok) {
                    throw new Error(MSG_NM_AVG)
                }
                let s = snapNmNum(nm, 'std', 1, 0)
                if (!s.ok) {
                    throw new Error(MSG_NM_STD)
                }
                let { ok, snap } = snapByPeriod(nm)
                if (!ok) {
                    throw new Error(MSG_BY_PERIOD)
                }
                snaps.set(deal, { keyOut, avg: a.v, std: s.v, byPeriod: snap })
            }

            //picked
            picked.push({ keyIn: _keyIn, ...snaps.get(deal), j })

        })

        //om, optMethod只讀一次, 一般物件取快照(其後之檢核與計算皆用快照, 同一鍵不再讀使用端物件); null與未給相同(其後皆為undefined)
        let om = snapOpt(get(m, 'optMethod'), omSnaps)
        if (om === null) {
            om = undefined
        }

        //check, optMethod.intervalSec(每根秒數): 給了而無效即拒(訊息同calc); 各method須同一每根秒數(未給視為14400, 檢測之值即使用之值), 否則不同每根時長之序列會寫進同一資料夾
        let intervalSec = readIntervalSec(om)
        if (intervalSec === null) {
            intervalSec = INTERVAL_SEC_BASE
        }
        if (intervalSecFirst === null) {
            intervalSecFirst = intervalSec
        }
        else if (intervalSecFirst !== intervalSec) {
            throw new Error(`invalid methods[${i}].optMethod.intervalSec: must be the same in every method`)
        }

        //plans
        plans.push({ method, deals: picked, om })

    })

    //outName, 輸出檔名(不含期別段與副檔名)
    let outName = (keyIn, keyOut, method) => `${cointpe}_${keyKind}_${keyIn}_${keyOut}_${method}`

    //isDeal, 某deal是否處理某keyIn(有指定deal.keyIn者須相符)
    let isDeal = (deal, keyIn) => !isestr(deal.keyIn) || deal.keyIn === keyIn

    //labelsOf, 某method之各期別標籤(經foldFileName折疊大小寫, 每個method至多取一次); 無從得知者為null(見calcLabels)
    let labels = new Map()
    let labelsOf = async (plan) => {
        if (!labels.has(plan)) {
            let ps = await calcLabels(kp[plan.method], plan.om)
            labels.set(plan, ps === null ? null : map(ps, (p) => foldFileName(p)))
        }
        return labels.get(plan)
    }

    //isSurelyDup, 期別以外各段相同之兩個輸出(各為{ keyIn, plan }, plan為plans之元素), 是否於計算前即確知有期別亦相同者: 同一函式、optMethod深層相等且keyIn相同(傳給函式者全同); 或皆為內建calc而期別標籤有交集(內建calc之標籤與keyIn無關)
    //  其餘無從得知(自訂函式之期別可由任何選項或keyIn決定), 視為否, 待計算後以實際檔名判定
    let isSurelyDup = async (a, b) => {
        if (kp[a.plan.method] === kp[b.plan.method] && a.keyIn === b.keyIn && sameOpt(a.plan.om, b.plan.om)) {
            return true
        }
        let la = await labelsOf(a.plan)
        let lb = await labelsOf(b.plan)
        return la !== null && lb !== null && some(la, (k) => lb.includes(k))
    }

    //check, 輸出檔名重複(後寫者會蓋掉先寫者)且可於計算前確知者; 不分大小寫(各平台皆依Windows), 不寫檔者不檢核; keysIn之元素重複者不拒(同一輸入得同一輸出之calc函式, 兩次寫入內容相同)
    if (denyOutput !== true) {
        let outs = new Map() //折疊大小寫之檔名(不含期別) => 先前寫出該名者(各為{ keyIn, plan })
        for (let keyIn of uniq(keysIn)) {
            for (let [i, plan] of plans.entries()) {
                for (let deal of filter(plan.deals, (deal) => isDeal(deal, keyIn))) {
                    let key = foldFileName(outName(keyIn, deal.keyOut, plan.method))
                    let cur = { keyIn, plan }
                    let prevs = outs.get(key) || []
                    for (let prev of prevs) { //須與先前之每一個比對, 不可只比最近一個
                        if (await isSurelyDup(prev, cur)) {
                            throw new Error(`invalid methods[${i}].deals[${deal.j}]: must have a unique output file name (case-insensitive)`)
                        }
                    }
                    outs.set(key, [...prevs, cur])
                }
            }
        }
    }

    //arr
    let arr = arrOhlc

    //funAddKeysIn
    if (isfun(funAddKeysIn)) {
        let ts = []
        await pmSeries(arr, async (v) => {
            let t = await funAddKeysIn(v)
            ts.push(t)
        })
        arr = ts
        // console.log('arr', arr)
    }

    //nor: 正規化 rrs 各期之 keyOut 為 param 序列, 每期呼叫 funPeriod(可選, 不傳=純轉換不落地), 回傳攤平之全期 param
    //  periodTags: 檢核時讀得之各期標籤(Map, 期物件 => { period, name }), byPeriod以name(字串)查找, 不再讀取v.period
    //  byPeriod(可選, null=未給): 檢核時取得之快照(Map, 期別 => { avg, std }), 某期別有自己之鍵者用其avg與std, 否則用_avg與_std
    let nor = (rrs, periodTags, keyOut, _avg, _std, funPeriod, byPeriod = null) => {

        // //強制數據為未修正狀態
        // _avg = 0
        // _std = 1

        let pss = []
        each(rrs, (v) => {
            // console.log('v.vs', v.vs)

            //avgP, stdP
            let avgP = _avg
            let stdP = _std
            let { name } = periodTags.get(v)
            if (byPeriod !== null && byPeriod.has(name)) {
                let own = byPeriod.get(name)
                avgP = own.avg
                stdP = own.std
            }

            //corr
            let vs = map(v.vs, (m) => {

                //param, 缺值(非有效數字)為null而保留該列: null與空字串直接運算會當成0
                let x = m[keyOut]
                let param = isenum(x) ? (Number(x) - avgP) / stdP : null

                let v = {
                    time: m.time,
                    param,
                }
                return v
            })

            //ps and push
            let ps = map(vs, 'param')
            pss.push(ps)

            //funPeriod
            if (isfun(funPeriod)) {
                funPeriod(v, vs, ps)
            }

        })

        //pss
        pss = flatten(pss)
        // console.log('pss', pss)

        return pss
    }

    //rs
    let rs = []
    let outFiles = new Map() //已定案之輸出檔名(含期別, 折疊大小寫) => 其來源([keyIn, i, j], i與j為methods與deals之索引; keysIn之元素重複者為同一來源)
    await pmSeries(keysIn, async (keyIn, ik) => {

        //method, deals, 各檢核已於上方先行完成(先於任何計算與寫檔), 取自檢核時建立之plans(i為methods之索引)
        await pmSeries(plans, async ({ method, deals, om }, i) => {

            //optMethod: 由 opt 內 method 區塊指定 (例: opt_index_ohlc_klr 加 plusClose=0.5)
            //讓不同 cointpe + 指標可以有客製 opt (price 端可不傳, 每次呼叫給新的 {} 預設); 給了者傳入口取得之快照
            let optMethod = om === undefined ? {} : om

            //dealsIn, 本method會處理本keyIn之deal
            let dealsIn = filter(deals, (deal) => isDeal(deal, keyIn))

            //check, keyIn須為任一列之鍵: 只判讀取該欄而不因整欄皆無值而拒絕之內建calc(拼錯者會寫出空序列或整欄null之檔; 含denyOutput); 沒有deal處理本keyIn者結果不被使用, 不判
            if (dealsIn.length > 0 && KEY_CALCS.has(kp[method]) && !hasKeyIn(arr, keyIn, kp[method])) {
                throw new Error(`invalid opt.keysIn[${ik}]: must be a key of the rows`)
            }

            //rrs, 各期之period、len、vs各只讀一次, 其後之檢核、寫檔與回傳皆用讀得之值(不是陣列或元素不是物件者原樣, 由下列之檢核拒絕)
            let rrs = await kp[method](arr, keyIn, optMethod)
            if (isarr(rrs)) {
                rrs = map(rrs, (v) => isobj(v) ? { period: v.period, len: v.len, vs: v.vs } : v)
            }
            // console.log('rrs', rrs)

            //check, calc之回傳須為各期物件之陣列(含denyOutput): 其餘(如漏寫return之undefined)逕行走訪會得到0列, 與資料筆數不足者無從分辨
            if (!isPeriodResults(rrs)) {
                throw new Error(`invalid methods[${i}].result: must be an array of { period, len, vs } objects`)
            }

            //check, 各期之period組成輸出檔名之段: 本次calc結果之任何檔寫出之前全部檢核(含denyOutput)
            //  period為非空字串或有限數(含bigint); periodTags存其原值(period, 供回傳)與其字串(name, 檔名、撞名檢核、byPeriod之查找皆用此值)
            let periodTags = new Map()
            let j = 0
            each(rrs, (v) => {
                let period = get(v, 'period')
                let name = (typeof period === 'number' && Number.isFinite(period)) || typeof period === 'bigint' ? String(period) : period
                chkSegment(name, `methods[${i}].result[${j}].period`)
                periodTags.set(v, { period, name })
                j++
            })

            //check, 本次calc之任何檔寫出之前: keyOut須為結果列之鍵(拼錯者會寫出整欄null之檔; 含denyOutput), 實際之輸出檔名(含期別)不得與先前不同來源者重複, 亦不得於本次結果內重複(兩期之標籤只差大小寫, 或為1與'1')
            each(dealsIn, (deal) => {
                if (!hasOutKey(rrs, deal.keyOut)) {
                    throw new Error(`invalid methods[${i}].deals[${deal.j}].keyOut: must be a key of the rows returned by the method`)
                }
            })
            if (denyOutput !== true) {
                each(dealsIn, (deal) => {
                    let id = JSON.stringify([keyIn, i, deal.j])
                    let own = new Set() //本deal於本次結果內已出現之檔名
                    each(rrs, (v) => {
                        let key = foldFileName(`${outName(keyIn, deal.keyOut, method)}_${periodTags.get(v).name}`)
                        if (own.has(key) || (outFiles.has(key) && outFiles.get(key) !== id)) {
                            throw new Error(`invalid methods[${i}].deals[${deal.j}]: must have a unique output file name (case-insensitive)`)
                        }
                        own.add(key)
                        outFiles.set(key, id)
                    })
                })
            }

            //keyOut、avg、std、byPeriod(只含會處理本keyIn之deal), 各檢核已於上方先行完成(先於任何計算與寫檔), 此處只用檢核時取得之快照(不再讀取呼叫端之物件); 未給avg與std為0與1, 未給byPeriod(null與undefined)為null
            await pmSeries(dealsIn, async({ keyOut, avg, std, byPeriod }) => {

                //funOut
                let funOut = (v, vs, ps) => {

                    //fn
                    let fn = `${outName(keyIn, keyOut, method)}_${periodTags.get(v).name}.json`

                    //fp
                    let fp = path.resolve(fd, fn)

                    //check, 組好之完整路徑須位於輸出夾內(各段已檢核, 此為對組好之路徑再確認); 基準須為絕對路徑, 相對寫法之基準會使其內之路徑亦判為不在其內
                    if (!isPathInside(fd, fp, { path })) {
                        throw new Error(MSG_OUTPUT_OUTSIDE)
                    }

                    //writeSeries, 失敗即拋出, 本呼叫reject且不再計算與寫出後續各檔
                    writeSeries(fp, vs)

                }
                if (denyOutput === true) {
                    funOut = () => {}
                }

                //funPeriod, 各期正規化後之統計(periods)先於寫出該期
                let periods = []
                let funPeriod = (v, vs, ps) => {
                    periods.push({ period: periodTags.get(v).period, len: v.len, ...statOf(ps) })
                    funOut(v, vs, ps)
                }

                //pss
                let pss = nor(rrs, periodTags, keyOut, avg, std, funPeriod, byPeriod)

                //r
                let r = {}
                if (true) {

                    //all, 全期攤平後之統計(只取有限數值, 與各期之統計同口徑)
                    let all = statOf(pss)
                    //console.log('keyIn', keyIn, 'method', method, 'keyOut', keyOut)
                    //console.log('avg:', all.avg, ',')
                    //console.log('std:', all.std, ',')
                    //console.log('min:', all.min, ',')
                    //console.log('max:', all.max, ',')
                    //console.log(' ')

                    //save
                    r = {
                        method,
                        keyIn,
                        keyOut,
                        avg: all.avg,
                        std: all.std,
                        min: all.min,
                        max: all.max,
                        n: all.n,
                        median: all.median,
                        q25: all.q25,
                        q75: all.q75,
                        periods,
                    }

                }

                //push
                rs.push(r)

            })

        })

    })

    return rs
}


export default dataConvert
