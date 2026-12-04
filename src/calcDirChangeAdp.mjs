import isNumber from 'lodash-es/isNumber.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import isenum from 'wsemi/src/isenum.mjs'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'


/**
 * 計算各期別之自適應門檻方向改變法(Adaptive-threshold Directional Change)於各根之現段過衝比dirRun
 *
 * 只用High、Low、Close，逐根且只看到當根(含)以前之資料(因果)。記號：視窗W(k,len)為第k-len+1至k根(含當根共len根)，各期之len為根數、mult為門檻倍數
 * 逐根之振幅比rr(j)=(High(j)-Low(j))/Close(j)；第k根(k至少為len-1)之門檻th(k)=mult×[rr於W(k,len)之平均]，即近len根「高低差占收盤之比」之平均之mult倍，門檻逐根變動
 * 狀態自第len-1根(第一根有完整視窗者)起算，其前之len-1根只供計算門檻、不作狀態之起點：假設為上漲(m=+1)、極值ext為該根之Close，該根無輸出；其後每根(第k根)：
 *   上漲中：Close>ext時ext改記為Close；否則Close<=ext×(1-th(k))即翻轉為下跌(m=-1)，轉折點tp為翻轉前之ext，ext改記為該根之Close
 *   下跌中：Close<ext時ext改記為Close；否則Close>=ext×(1+th(k))即翻轉為上漲(m=+1)，轉折點tp為翻轉前之ext，ext改記為該根之Close
 * 欄位dirRun(第k根，自第一次翻轉之根起)=|ln(Close(k)/tp)|÷ln(1+th(k))：自最近一次翻轉之轉折點tp至當根收盤之對數幅度(現段之過衝)占當根門檻之對數ln(1+th(k))之比，不帶正負號(取絕對值)，分母用當根之門檻(非翻轉當時之門檻)；第一次翻轉前無值(該期vs自第一次翻轉之根起)
 * 與calcDirChange之差異(本函數依使用端經確認之版本逐位重現，下列三點為有意之差異而非缺陷，不改為與calcDirChange一致)：
 *   (1)門檻逐根變動(依近期高低振幅)，且各根分別以當根之門檻判定翻轉與計算分母，非固定百分比、非以固定之θ=ln(1+pct/100)為分母
 *   (2)翻轉以乘法判定Close<=ext×(1-th)與Close>=ext×(1+th)，於對數下上下不對稱：下跌翻轉所需之對數幅度為-ln(1-th)(大於ln(1+th))，故下跌翻轉當根之dirRun大於1，上漲翻轉當根之dirRun恰不小於1(同門檻時)；calcDirChange以對數差與固定θ對稱判定
 *   (3)起始假設為上漲並以第一根有完整視窗之收盤為極值，不如calcDirChange同時追蹤至今之最高與最低；故為路徑相依：狀態自序列之首起算，起點不同之序列，最初數段之翻轉可能不同(其後是否收斂不保證)
 *   另：dirRun為不帶正負號之絕對值(calcDirChange之dirRun為順方向、恆正)，兩者同名而定義不同，不可互換
 * 退化情形(各欄於資料有效時皆為有限數值，不輸出NaN或Infinity)：
 *   th(k)使ln(1+th(k))不大於0(視窗內各根高低相等而th為0，或th小到1+th於浮點下等於1)：分母為0，dirRun回0(定義值)；翻轉之判定仍照式(th為0時上漲中任何未創新高之根即翻轉)；th極小但使分母大於0時，dirRun之值可很大(分母趨近0)
 *   th(k)大於等於1：Close<=ext×(1-th)不可能成立，上漲中不再翻轉(下跌中之Close>=ext×(1+th)照常)；th(k)溢位為Infinity：不翻轉、dirRun回0
 *   Close/tp溢位或下溢(兩者相差逾雙精度範圍，如1e-300與1e300)：改以兩個對數之差計(其餘情形為Math.log(Close/tp)，與成品逐位相同)
 * 各期第一筆為第一次翻轉之根(輸入索引至少為len)，其後逐根對齊至最後一根；資料筆數n不大於len(第len-1根只作起始)或未曾翻轉者，該期vs回空陣列
 * 計算為逐根直接加總窗內之rr(不用滾動和，以與成品逐位相同)，不委由外部套件(定義為本函數特有之狀態機，非統計原語；查核見規則帳本R-ADP-07、R-ADP-08)
 *
 * 證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   使用端之研究以加密貨幣(USDT計價現貨K線)之數十個標的，每根1day(台北時間日界)，經設計段、時間上不重疊之確認段(含未參與設計之標的)與更早之前段共三段之檢定，確認dirRun較低者較常處於「14日尺度之無趨勢」之狀態(dirRun為趨勢存在與否之線索，方向為越低越可能無趨勢)，所用參數為len=14、mult=1(日線之14根，須以opt.kp: { '14day': { len: 14, mult: 1 } }自訂，不在內建表)
 *   真值之標註為w-trade-trend之trendSegments(對日線對數收盤，尺度為14日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬14日尺度之無趨勢」(trendStates為0)；dirRun先換成同標的、前180日之滾動位階再判定
 *   評估之方法：扣除簡單基準(-|ln(收盤÷14日均收盤)|)之分層AUC增量、對參照指標之增量、循環位移與合成資料之對照，三段皆通過
 *   對參數之依賴(方向性之描述)：門檻倍數mult須使狀態機之段長短於目標之尺度(14日)；mult約0.5至1有效，mult為2時區隔消失；len與其他倍數、其他期別未經檢定
 *   已知限制：路徑相依(見上，狀態自序列之首起算，起點不同之序列最初數段之翻轉可能不同)；第一次翻轉前無值(不輸出)
 *   換標的或換真值時須重驗之項目：標的之類型與流動性；K線週期(本函數之內建表為每根4hr之84根，未經檢定，經確認者只有日線14根)；資料期間；真值之標註方法與參數(趨勢之尺度、q、minSlope、minR2)與目標之定義；位階之處理(滾動窗長、是否分相位)；簡單基準之選擇；對參照指標之增量；mult與len之選擇；序列起點對最初數段之影響
 *   本套件只提供計算，不保證於其他資料或用途仍成立，亦不宣稱為有效之因子或預測量
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcDirChangeAdp.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`，含未給、null、{}、數字、字串等；空陣列為無資料，各期vs為空陣列)，各元素需含time、High、Low、Close欄位(time原樣帶至輸出、不檢核)，High、Low、Close皆須為正之有限數(數字字串不收)且Low<=Close<=High，否則reject(任一根無效即整批reject，含最後一次翻轉之後者；訊息不含輸入值)
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用High、Low、Close)，不檢核
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數與倍數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時84根之期為'84day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為{ len, mult }參數物件(len為至少1之整數根數，數字字串轉為數值；mult為門檻倍數，須為有限且大於0之數值或數字字串，數字字串轉為數值，不可缺)，給予時不換算，預設採內建週期表{ '14day': { len: 84, mult: 1 } }，非預期之輸入(非物件、空物件、任一值非正整數且非根數欄有效之參數物件)視為未給；值為正整數(無mult)、或參數物件之len缺漏、mult缺漏或無效者reject(給了而不適用於本指標之週期表若改用內建表，期別與標籤將與呼叫端所要不同，故不依非預期視為未給)；整張表先判是否非預期，通過後才檢各值
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.kp出現非預期輸入(視為未給、改用預設)時輸出警告布林值，預設false；警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫，未給則用console.warn，預設未給
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,dirRun}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', High: 105, Low: 95, Close: 100 },
 *     { time: '2020-01-02T00:00:00', High: 115.5, Low: 104.5, Close: 110 },
 *     { time: '2020-01-03T00:00:00', High: 126, Low: 114, Close: 120 },
 *     { time: '2020-01-04T00:00:00', High: 105, Low: 95, Close: 100 },
 *     { time: '2020-01-05T00:00:00', High: 94.5, Low: 85.5, Close: 90 },
 *     { time: '2020-01-06T00:00:00', High: 105, Low: 95, Close: 100 },
 * ]
 *
 * calcDirChangeAdp(arr, 'Close', { kp: { '2day': { len: 2, mult: 1 } } })
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '2day',
 *         //   len: 2,
 *         //   vs: [
 *         //     { time: '2020-01-04T00:00:00', dirRun: 1.9129284738342431 },
 *         //     { time: '2020-01-05T00:00:00', dirRun: 3.0183771874358234 },
 *         //     { time: '2020-01-06T00:00:00', dirRun: 1.1054487136015807 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcDirChangeAdp = (() => {

    let KP = { //內建週期表(值為{ len, mult }: len為根數, mult為門檻倍數; 標籤以每根4hr寫定: '14day'=84根), 實際週期表由resolvePeriods依opt.intervalSec(根數與倍數不變、標籤換算)或opt.kp決定
        '14day': { len: 84, mult: 1 },
    }

    //caDirChangeAdp, rr為各根之振幅比(High-Low)/Close, cl為各根之Close(皆已檢核), 傳回該期之vs
    let caDirChangeAdp = (arr, rr, cl, len, mult) => {

        //n
        let n = size(arr)

        let kTime = 'time'

        //rs
        let rs = []

        //狀態: m為方向(0為尚未起始, +1為上漲, -1為下跌), ext為至今(自上次翻轉起)之極值, tp為最近一次翻轉之轉折點, last為最近一次翻轉之根(-1為尚未翻轉)
        let m = 0
        let ext = NaN
        let tp = NaN
        let last = -1

        //自第len-1根(第一根有完整視窗者)起算; n不大於len-1時不進迴圈
        for (let k = len - 1; k < n; k++) {

            //sumR, 窗W(k,len)內rr之和(逐根自窗首加至當根, 不用滾動和)
            let sumR = 0
            for (let j = k - len + 1; j <= k; j++) {
                sumR += rr[j]
            }

            //th, 當根之門檻
            let th = mult * sumR / len

            //c
            let c = cl[k]

            if (m === 0) {

                //起始: 假設為上漲, 以此根之Close為極值
                m = 1
                ext = c

            }
            else if (m === 1) {

                //上漲: 創新高時更新ext, 否則自ext回落達門檻即翻轉為下跌(轉折點為翻轉前之ext)
                if (c > ext) {
                    ext = c
                }
                else if (c <= ext * (1 - th)) {
                    m = -1
                    tp = ext
                    ext = c
                    last = k
                }

            }
            else {

                //下跌: 創新低時更新ext, 否則自ext反彈達門檻即翻轉為上漲(轉折點為翻轉前之ext)
                if (c < ext) {
                    ext = c
                }
                else if (c >= ext * (1 + th)) {
                    m = 1
                    tp = ext
                    ext = c
                    last = k
                }

            }

            //第一次翻轉前無值
            if (last < 0) {
                continue
            }

            //d, 當根門檻之對數(分母); 不大於0(th為0或小到1+th等於1)時dirRun為0(定義值)
            let d = Math.log(1 + th)

            //lr, 自轉折點至當根收盤之對數幅度(Close/tp溢位或下溢而非有限時改以兩個對數之差)
            let lr = Math.abs(Math.log(c / tp))
            if (!Number.isFinite(lr)) {
                lr = Math.abs(Math.log(c) - Math.log(tp))
            }

            rs.push({
                time: arr[k][kTime],
                dirRun: d > 0 ? lr / d : 0,
            })

        }
        // console.log('rs', rs)

        return rs
    }

    let caDirChangeAdps = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數與倍數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用; opt.intervalSec無效即拋)
        let kp = resolvePeriods(KP, opt)

        //check, 各期之值須為{ len, mult }參數物件, len為整數(resolvePeriods之chkKp已保證各值為正整數或一般物件、給了之len為至少1之整數並將數字字串轉為數值, 故正整數之值與缺len者之len為undefined, 於此擋下), mult為有限且大於0之數值或數字字串(轉為數值使用); opt.kp之值為正整數或參數物件不適用者於此拒絕
        let cfgs = []
        eachPeriod(kp, (cfg, period) => {
            if (!Number.isInteger(cfg.len) || !isenum(cfg.mult) || !(Number(cfg.mult) > 0)) {
                throw new Error(`invalid opt.kp: must be an object of { len, mult } with a positive integer len and a positive number mult`)
            }
            cfgs.push({ period, len: cfg.len, mult: Number(cfg.mult) })
        })

        //n
        let n = size(arr)

        //rr與cl, 逐根檢核(任一根無效即拒)後取振幅比與Close
        let rr = new Array(n)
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

            //check, 高低須涵蓋收盤(含Low <= High; 振幅比不得為負、門檻為負則狀態機無定義, 收盤落在高低之外為自相矛盾之K線)
            if (!(l <= c && c <= h)) {
                throw new Error(`invalid arr: must have Low <= Close <= High in every element`)
            }

            rr[i] = (h - l) / c
            cl[i] = c
        }

        //rrs
        let rrs = []
        for (let cfg of cfgs) {

            //caDirChangeAdp
            let rs = caDirChangeAdp(arr, rr, cl, cfg.len, cfg.mult)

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

    let calcDirChangeAdp = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caDirChangeAdps
        let rs = caDirChangeAdps(arr, opt)

        return rs
    }

    return calcDirChangeAdp
})()


export default calcDirChangeAdp
