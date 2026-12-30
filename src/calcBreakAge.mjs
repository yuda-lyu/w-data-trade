import isNumber from 'lodash-es/isNumber.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import iseint from 'wsemi/src/iseint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import { resolvePeriodsBy, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkField from './chkField.mjs'


/**
 * 計算各期別之距上次收盤突破前段區間之根數breakAge(Break Age，不帶正負號，含上限)
 *
 * 只用High、Low、Close，逐根且只看到當根(含)以前之資料(因果)。記號：各期之len為前段區間之根數、cap為根數之上限，皆以根數計
 * 前段區間為當根之前len根(第k-len至k-1根，不含當根)，其最高High記為up(k)、最低Low記為dn(k)，即calcDonchian於opt.excludeCurrent為true時之視窗；第k根(k至少為len)判定為突破：Close(k)>up(k)或Close(k)<dn(k)，嚴格不等(等於不算突破)，上破與下破不分
 * 欄位breakAge(第k根)=min(k-j, cap)：j為不大於k之最近一根突破根(當根突破則j=k，值為0)，k-j為距上次突破之根數，超過cap者取cap；不帶正負號(上破與下破同)
 * 區間之來源(opt.rangeSrc)：'hl'(預設)為上列定義，up(k)取前段之最高High、dn(k)取前段之最低Low；'close'則up(k)取前段之最高Close、dn(k)取前段之最低Close(仍為當根之前len根、不含當根，當根之Close嚴格大於up(k)或嚴格小於dn(k)為突破，其餘如各期之len與cap、time、第一次突破前無值、輸入檢核皆同)。前段之收盤皆落在其高低之內，故'close'之區間含於'hl'之區間：'hl'之突破必為'close'之突破，反之不然(前段有長影線之處，'hl'之區間較寬、較難突破)，二者之breakAge為不同之量；給了而不是'hl'或'close'者reject(不改用預設，否則突破之定義靜默改變)
 * 各期第一筆為第一次突破之根(輸入索引至少為len，值為0)，其前無值(該期vs自第一次突破之根起)，其後逐根對齊至最後一根(自此起每根皆有值，不會再中斷)；資料筆數n不大於len或未曾突破者，該期vs回空陣列
 * 與calcDonchian之關係：視窗同calcDonchian之opt.excludeCurrent為true，但calcDonchian不輸出突破判定與其新近程度(其dcPctB於視窗內高低全相同、寬度為0時定為0.5，無法表示突破)，且為單點之視窗統計、無「上次突破」之狀態，故另立本函數，不改calcDonchian之任何輸出
 * 輸出皆為0至cap之整數；檢核通過之輸入下不輸出NaN或Infinity
 * 成品之對照：本函數依使用端經確認之版本逐位重現(日線成品之窗為7根、cap為60，4小時線成品之窗為42根、cap為360)。兩個成品對非有限值之處理互異(日線成品以比較略過非數，窗內全為非數時視為突破，High為Infinity時另判下緣；4小時線成品之單調佇列遇非數時清空其前之值，窗之最大或最小為非有限時該根不判突破)，本函數則對High、Low、Close要求為正之有限數並於不符時整批reject，故不重現其非有限值之行為，二者於有效輸入下逐位相同；opt.rangeSrc為'close'者另依使用端經確認之日線成品(以前7根之最高與最低收盤為界，cap為60)逐位重現，該成品只讀Close，窗內或當根有非有限收盤之根不判突破而無值、其後仍沿用最近一次有效突破，本函數則同上整批reject，亦不重現，於有效輸入下逐位相同
 * 計算以單調佇列取滑動窗之最大High與最小Low(opt.rangeSrc為'close'時為最大Close與最小Close；逐根只作比較、不作算術，故與價格之量級無關，亦不受浮點捨入影響)，各期之時間與空間皆為O(n)，不委由外部套件(查核見規則帳本R-BRK-07、R-BRK-08)
 *
 * 區間之來源為'hl'(預設)之證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   使用端之研究以加密貨幣(USDT計價現貨K線)之數十個標的，經設計段、時間上不重疊之確認段(含未參與設計之標的)與更早之前段共三段之檢定，確認breakAge較大者較常處於「7日尺度之無趨勢」之狀態(breakAge為趨勢存在與否之線索，方向為根數越多越可能無趨勢)，兩個週期皆經確認：(1)日線(台北時間日界)之len=7、cap=60(須以opt.kp: { '7day': { len: 7, cap: 60 } }自訂，不在內建表)；(2)每根4小時之len=42、cap=360(內建表之'7day'；兩者皆為7日與60日之等時長)
 *   真值之標註為w-trade-trend之trendSegments(對日線對數收盤，尺度為7日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬7日尺度之無趨勢」(trendStates為0)；4小時線以其所屬之日對位；breakAge先換成同標的、前180日之滾動位階再判定
 *   評估之方法：扣除簡單基準(-|ln(收盤÷7日均收盤)|)之分層AUC增量、對參照指標之增量、循環位移與合成資料之對照，三段皆通過
 *   解讀之但書：目標由事後真值而來(分段之真值用到當根前後之走勢，條件取自當根以前之價格，兩者共用同一段走勢)，本指標只能用來推估「當下多半會被事後標為何種狀態」，不是對其後走勢之推估；在毫無方向結構之價格(每根報酬之正負號隨機翻轉後整條重算)上，同樣出現區隔與對簡單基準之增量；當初之對照為循環位移與同結構之合成分數，未以整條重算為對照，不足以稱「市場有此特性」
 *   對參數之依賴(方向性之描述)：前段區間之窗(len)等於目標之尺度(7日)時區隔最強，窗為尺度之約一半或兩倍時減弱；上限(cap)不小於尺度時保留突破後停留之久暫，上限過小(如1)則退化為當根是否突破；其他窗、其他上限未經逐一檢定
 *   上限於驗證之資料上未生效：兩個經確認之設定(上限60、360)於驗證之各段資料上皆無任何值達到上限，經確認者實際上等於未封頂之齡，上限之值本身未經檢定；上限只在更長之無突破段(如停滯、流動性低之標的)才生效
 *   已知限制：增量集中於收盤接近同尺度均線之根；未曾突破前無值；路徑相依程度低(每根之窗只看其前len根，每根之值只取決於當根與其前cap+len根之資料與「是否曾有突破」：更早之資料只決定長期無突破時之值為cap或無值；起點較晚之序列只是較晚才有值，有值之處與完整序列逐位相同)
 *   換標的或換真值時須重驗之項目：標的之類型與流動性；K線週期(內建表為每根4小時之42根、cap 360，日線之7根、cap 60須以opt.kp自訂)；資料期間；真值之標註方法與參數(趨勢之尺度、q、minSlope、minR2)與目標；位階之處理(滾動窗長、是否分相位)；簡單基準之選擇；對參照指標之增量；len與cap之選擇(窗與目標尺度之比、上限與尺度之比)；增量是否仍集中於收盤接近均線之根
 *   本套件只提供計算，不保證於其他資料或用途仍成立，亦不宣稱為有效之因子或預測量
 *
 * 區間之來源為'close'之證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   驗證之情境：使用端之研究以加密貨幣(USDT計價現貨K線)之數十個標的，經三段時間上不重疊之期間(確認段含未參與設計之標的)之檢定，確認日線(台北時間日界)之len=7、cap=60(須以opt.kp: { '7day': { len: 7, cap: 60 } }自訂，不在內建表)、opt.rangeSrc為'close'時，breakAge較大者較常處於「7日尺度之無趨勢」之狀態(breakAge為趨勢存在與否之線索，方向為根數越多越可能無趨勢)，證據之等級為三段確認；且對參照指標另有增量(參照指標：既有指標〔本套件各計算函數之各欄、兩個方向〕中，於設計段對同一目標區隔最強者)
 *   真值之標註：w-trade-trend之trendSegments(以對數收盤之分段直線標註，尺度為7日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬7日尺度之無趨勢」(trendStates為0)
 *   解讀之但書：目標由事後真值而來(分段之真值用到當根前後之走勢，條件取自當根以前之價格，兩者共用同一段走勢)，本指標只能用來推估「當下多半會被事後標為何種狀態」，不是對其後走勢之推估；在毫無方向結構之價格(每根報酬之正負號隨機翻轉後整條重算)上，同樣出現區隔與對簡單基準之增量；當初之對照為循環位移與同結構之合成分數，未以整條重算為對照，不足以稱「市場有此特性」
 *   上限於驗證之資料上未生效：經確認之設定(上限60)於驗證之各段資料上皆無任何值達到上限，經確認者實際上等於未封頂之齡，上限之值本身未經檢定；上限只在更長之無突破段(如停滯、流動性低之標的)才生效
 *   一般化之觀察：收盤區間之版本與高低區間之版本為不同之量(二者之相關低)，各於所述情境經三段確認，可並用(以不同之opt.rangeSrc分別呼叫、各取其欄)；一者之確認不代表另一者亦然，亦不互相取代
 *   範圍之限制：只確認日線之len=7、cap=60一組設定；其他週期(含每根4小時)、其他窗與上限於'close'未經逐一檢定，對參數之依賴與已知限制不得由'hl'之敘述類推；換標的或換真值時須重驗之項目同上
 *   本套件只提供計算，不保證於其他資料或用途仍成立，亦不宣稱為有效之因子或預測量
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcBreakAge.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`，含未給、null、{}、數字、字串等；空陣列為無資料，各期vs為空陣列)，各元素需含time、High、Low、Close欄位(time原樣帶至輸出、不檢核)，High、Low、Close皆須為正之有限數(數字字串不收)且Low<=Close<=High，否則reject(任一根無效即整批reject，含最後一次突破之後者；訊息不含輸入值)；High大於1e100者reject `invalid arr[i].High: must be a number with an absolute value of at most 1e100`(High不小於Low與Close，故只檢High)
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用High、Low、Close)，不檢核
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵與opt.rangeSrc外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數與上限不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時42根之期為'42day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為{ len, cap }參數物件(len為至少1之整數根數，數字字串轉為數值；cap為根數之上限，須為至少1之整數(數值或數字字串)，數字字串轉為數值，不可缺，可小於len)，給予時不換算，預設採內建週期表{ '7day': { len: 42, cap: 360 } }，未給(undefined、null)採內建週期表，給了而無效(非物件、空物件、值為正整數(無cap)、參數物件之len缺漏、cap缺漏或無效、任一根數欄給了而無效)即reject `invalid opt.kp: must be an object of { len, cap } with a positive integer len and a positive integer cap`
 * @param {String} [opt.rangeSrc='hl']輸入前段區間之來源字串，須恰為'hl'(取前段之最高High與最低Low)或'close'(取前段之最高Close與最低Close)，區分大小寫、只收原始字串(包裝物件不收)，各期共用同一來源，undefined與null視為未給(取預設'hl')；給了而無效者reject `invalid opt.rangeSrc: must be one of 'hl', 'close'`(訊息不含傳入之值；決定突破之定義，屬跨套件規格K3之例外，不改用預設)，預設'hl'(與未有此選項之版本逐位相同)
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,breakAge}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', High: 10, Low: 8, Close: 9 },
 *     { time: '2020-01-02T00:00:00', High: 10, Low: 8, Close: 9 },
 *     { time: '2020-01-03T00:00:00', High: 12, Low: 9, Close: 11.5 },
 *     { time: '2020-01-04T00:00:00', High: 12.5, Low: 11, Close: 12 },
 *     { time: '2020-01-05T00:00:00', High: 12, Low: 10.5, Close: 11 },
 *     { time: '2020-01-06T00:00:00', High: 11.5, Low: 10, Close: 10.2 },
 *     { time: '2020-01-07T00:00:00', High: 10.5, Low: 10, Close: 10.1 },
 *     { time: '2020-01-08T00:00:00', High: 10.5, Low: 10, Close: 10.2 },
 *     { time: '2020-01-09T00:00:00', High: 10.5, Low: 10, Close: 10.3 },
 * ]
 *
 * calcBreakAge(arr, 'Close', { kp: { '2day': { len: 2, cap: 2 } } })
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '2day',
 *         //   len: 2,
 *         //   vs: [
 *         //     { time: '2020-01-03T00:00:00', breakAge: 0 },
 *         //     { time: '2020-01-04T00:00:00', breakAge: 1 },
 *         //     { time: '2020-01-05T00:00:00', breakAge: 2 },
 *         //     { time: '2020-01-06T00:00:00', breakAge: 0 },
 *         //     { time: '2020-01-07T00:00:00', breakAge: 1 },
 *         //     { time: '2020-01-08T00:00:00', breakAge: 2 },
 *         //     { time: '2020-01-09T00:00:00', breakAge: 2 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcBreakAge = (() => {

    let KP = { //內建週期表(值為{ len, cap }: len為前段區間之根數, cap為根數之上限; 標籤以每根4hr寫定: '7day'=42根), 實際週期表由resolvePeriods依opt.intervalSec(根數與上限不變、標籤換算)或opt.kp決定
        '7day': { len: 42, cap: 360 },
    }

    //KP_RULE, opt.kp之訊息與值之限制: 各期須為{ len, cap }參數物件; len為整數(chkKp已保證給了之len為至少1之整數並將數字字串轉為數值, 故正整數之值與缺len者之len為undefined), cap為至少1之整數(數值或數字字串)
    let KP_RULE = { desc: 'an object of { len, cap } with a positive integer len and a positive integer cap', ok: (cfg) => Number.isInteger(cfg.len) && iseint(cfg.cap, { min: 1 }) }

    //RANGE_SRC_DEF, opt.rangeSrc之預設('hl': 前段區間取High之最大與Low之最小; 另一允許值為'close': 取Close之最大與最小)
    const RANGE_SRC_DEF = 'hl'

    //caBreakAge, hi為前段區間上界之來源序列(各根之High, opt.rangeSrc為'close'時為各根之Close), lo為下界之來源序列(各根之Low, 'close'時為各根之Close), cl為各根之Close(皆已檢核), 傳回該期之vs
    let caBreakAge = (arr, hi, lo, cl, len, cap) => {

        //n
        let n = size(arr)

        let kTime = 'time'

        //rs
        let rs = []

        //qh與ql, 滑動窗之單調佇列(存根之索引): qh自隊首起hi嚴格遞減(隊首為窗內hi之最大, 預設即最大High), ql自隊首起lo嚴格遞增(隊首為窗內lo之最小, 預設即最小Low); ph與pl為隊首之位置(出窗時只前移隊首、不shift)
        let qh = []
        let ql = []
        let ph = 0
        let pl = 0

        //last, 最近一次突破之根(-1為尚未突破)
        let last = -1

        for (let i = 0; i < n; i++) {

            //視窗為當根之前len根[i-len, i-1](不含當根), 隊首早於視窗者出窗(視窗恆含第i-1根, 故佇列不會被取空)
            while (qh[ph] < i - len) {
                ph++
            }
            while (ql[pl] < i - len) {
                pl++
            }

            //自第len根起有完整之前段區間(視窗滿len根)
            if (i >= len) {

                //突破: 收盤嚴格高於窗內hi之最大(預設即最大High, 'close'時為最大Close)或嚴格低於窗內lo之最小(預設即最小Low, 'close'時為最小Close)(等於不算)
                let c = cl[i]
                if (c > hi[qh[ph]] || c < lo[ql[pl]]) {
                    last = i
                }

                //第一次突破前無值
                if (last >= 0) {
                    let age = i - last
                    rs.push({
                        time: arr[i][kTime],
                        breakAge: age > cap ? cap : age,
                    })
                }

            }

            //當根入佇列(自隊尾移除不大於(High)或不小於(Low)當根者, 其不會再成為窗內之極值)
            while (qh.length > ph && hi[qh[qh.length - 1]] <= hi[i]) {
                qh.pop()
            }
            qh.push(i)
            while (ql.length > pl && lo[ql[ql.length - 1]] >= lo[i]) {
                ql.pop()
            }
            ql.push(i)

        }
        // console.log('rs', rs)

        return rs
    }

    let caBreakAges = (arr, opt = {}) => {

        //kp, 週期表(opt.intervalSec根數與上限不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用, 給了而無效或值不適用本指標即拋; opt.intervalSec無效即拋)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個)
        let rd = getOptReader('w-data-trade calcBreakAge', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE)

        //cfgs
        let cfgs = []
        eachPeriod(kp, (cfg, period) => {
            cfgs.push({ period, len: cfg.len, cap: Number(cfg.cap) })
        })

        //rangeSrc, 前段區間之來源(K3之例外, 決定突破之定義: 給了而非'hl'與'close'即拋, 不改用預設, 訊息不含傳入之值; rd.strictEnum嚴格讀取, opt只取一次; 先於資料之檢核)
        let rangeSrc = rd.strictEnum('rangeSrc', RANGE_SRC_DEF, ['hl', 'close'])

        //n
        let n = size(arr)

        //hi, lo與cl, 逐根檢核(任一根無效即拒)後取High、Low與Close
        let hi = new Array(n)
        let lo = new Array(n)
        let cl = new Array(n)
        for (let i = 0; i < n; i++) {
            let h = get(arr[i], 'High')
            let l = get(arr[i], 'Low')
            let c = get(arr[i], 'Close')
            for (let v of [h, l, c]) {
                if (!isNumber(v) || !Number.isFinite(v) || !(v > 0)) {
                    throw new Error(`invalid arr: must have a positive finite High, Low and Close in every element`)
                }
            }

            //check, 高低須涵蓋收盤(含Low <= High; 收盤落在高低之外為自相矛盾之K線)
            if (!(l <= c && c <= h)) {
                throw new Error(`invalid arr: must have Low <= Close <= High in every element`)
            }
            chkField(h, i, '.High') //絕對值之上限(Low、Close不大於High, 故只檢High)

            hi[i] = h
            lo[i] = l
            cl[i] = c
        }

        //up與dn, 前段區間之來源: 'hl'取High之最大與Low之最小(預設), 'close'取Close之最大與最小(以Close代入hi與lo, 窗與比較其餘不變)
        let up = rangeSrc === 'close' ? cl : hi
        let dn = rangeSrc === 'close' ? cl : lo

        //rrs
        let rrs = []
        for (let cfg of cfgs) {

            //caBreakAge
            let rs = caBreakAge(arr, up, dn, cl, cfg.len, cfg.cap)

            //push
            rrs.push({
                period: cfg.period,
                len: cfg.len,
                vs: rs,
            })
            // console.log('rrs', rrs)

        }

        return rrs
    }

    let calcBreakAge = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caBreakAges
        let rs = caBreakAges(arr, opt)

        return rs
    }

    return calcBreakAge
})()


export default calcBreakAge
