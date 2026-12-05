import isNumber from 'lodash-es/isNumber.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'


/**
 * 計算各期別之前段各根之高低區間涵蓋當根收盤之比例coverFrac(Range Cover Fraction，0至1)
 *
 * 預設只用High、Low、Close(opt.weight為'volume'時另讀Volumn)，逐根且只看到當根(含)以前之資料(因果)。記號：各期之len為前段區間之根數
 * 欄位coverFrac(第k根，k至少為len)=N(k)÷len，N(k)為前段區間(當根之前len根，即第k-len至k-1根，不含當根)之中，滿足Low[j]<=Close[k]且Close[k]<=High[j]之根j之個數(以收盤落在該根之高低區間內，含等於上下緣，為涵蓋)，即當根收盤於前段各根之高低區間內「停留」之時間比例；0表示前段無任何一根之高低區間含當根收盤，1表示每一根皆含
 * 權重(opt.weight，各期共用同一種)：'time'(預設)為上列之定義，每根之權重皆為1；'volume'以各根之成交量Volumn為權重；'range'以各根之日內振幅ln(High÷Low)為權重(High等於Low之零寬K線，權重為0)；此二者之coverFrac(第k根)=前段區間中滿足上列涵蓋條件之各根之權重之和÷前段區間各根之權重之和(分子與分母各自自第k-len根起依序逐根累加，只於最後作一次除法)，仍為0至1之數。涵蓋之判定本身不因權重而變(仍為上列之比較)，權重只改變各根被計入之份量，故當根收盤嚴格高於前段最高High或低於最低Low者，三種權重下皆必為0
 * 權重之和為0(前段區間各根之權重全為0：'volume'時前段各根之Volumn皆為0，'range'時前段各根皆為零寬之K線)時比例無定義，該根退回等權(取與'time'相同之涵蓋根數÷len)，不輸出NaN、不中斷vs(同本套件calcDown、calcFlow於分母不大於0時回固定值之慣例，惟此處無適當之固定值，故取等權；呼叫端若需區分，須自行判定該根之前段區間之權重和是否為0)。權重之和溢位(各根權重皆極大而其和超過數值上限)時，以前段區間之最大權重為單位重算各權重再取比例，結果仍為0至1之有限數，與未溢位時之定義相同
 * 各期第一筆對應輸入索引len(其前之根無完整之前段len根)，其後逐根對齊至最後一根(自此起每根皆有值，不會中斷)；資料筆數n不大於len時該期vs回空陣列
 * 與calcDonchian、calcBreakAge之界線：三者之視窗(前段區間)可相同，但量不同：calcDonchian量當根收盤於前段最高與最低之間之位置(dcPctB等)，calcBreakAge量距上次收盤突破前段極值之根數(預設以前段之最高High與最低Low為界，opt.rangeSrc為'close'時改用最高與最低Close)，兩者皆只用兩個極值；本函數量當根收盤「被前段各根之高低區間涵蓋之時間」，逐根各自判定，與各根高低區間之相對疏密有關(例：收盤雖在前段最高與最低之間，若落在各根高低區間之間隙，涵蓋之根數仍可為0)；當根收盤嚴格高於前段最高High或低於最低Low(即calcBreakAge於opt.rangeSrc為'hl'時之breakAge為0)者必為0，反之不成立；於'close'時breakAge為0不推得本函數為0(收盤高於前段各收盤仍可落在前段某根之影線內)
 * 輸出為0至1之數，'time'時為整數÷len(精確之整數比，除法只在最後一步，無累計誤差)，'volume'與'range'時為權重和之比(權重為一般之浮點數，逐根累加有浮點之捨入，但分子之各項為分母各項之子集，累加後分子不大於分母，故仍為0至1)；檢核通過之輸入下不輸出NaN或Infinity
 * 涵蓋之判定只比較價格(Low、Close、High之大小)，不做價格之算術，故與價格之量級及相鄰兩值之相對差無關('time'時整個計算只有比較與計數；'volume'之權重為各根之量、'range'之權重含High÷Low之比值與對數，其浮點之捨入見opt.weight)；各期之時間為O(n×len)、空間為O(n)，不委由外部套件(無對應之成熟函數，查核見規則帳本R-RCV-07、R-RCV-08、R-RCV-10)
 *
 * 證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   使用端之研究以數十個加密貨幣標的之K線，經三段時間上不重疊之期間(設計段、確認段〔含未參與設計之標的〕與更早之前段)之檢定，三段皆確認coverFrac較高者較常處於「7日尺度之無趨勢」之狀態(coverFrac為趨勢存在與否之線索，方向為比例越高越可能無趨勢)，兩個設定皆經確認：(1)每根4小時之len=42(內建表之'7day'，前段為7日)；(2)日線(台北時間日界)之len=14(前段為14日，須以opt.kp: { '14day': 14 }自訂，不在內建表)；兩個設定且各對參照指標另有增量(參照指標：既有指標〔本套件各計算函數之各欄、兩個方向〕中，於設計段對同一目標區隔最強者)
 *   真值之標註為w-trade-trend之trendSegments(對日線之對數收盤作分段直線標註，尺度為7日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬7日尺度之無趨勢」(trendStates為0)；4小時線以其所屬之日對位
 *   對參數之依賴：只於上列兩個設定經確認，其他len(窗)未經逐一檢定，窗與目標之尺度之比之影響未有結論，使用方須自行檢定
 *   已知限制：方向性(比例越高越可能無趨勢)只於上列真值之定義下經確認；比例為離散值(整數÷len)，len小時階層少
 *   換標的或換真值時須重驗之項目：標的之類型與流動性；K線週期(內建表為每根4小時之42根，日線之14根須以opt.kp自訂)；資料期間；真值之標註方法與參數(趨勢之尺度、q、minSlope、minR2)與目標；分數之後處理(如位階之滾動窗長、是否分相位)；簡單基準之選擇；len之選擇(窗與目標尺度之比)
 *   本套件只提供計算，不保證於其他資料或用途仍成立，亦不宣稱為有效之因子或預測量
 *
 * 權重(opt.weight)之證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   'time'：同上列之證據(兩個設定)
 *   'volume'：使用端之研究以數十個加密貨幣標的之日線(台北時間日界)，前段為28日(len=28，須以opt.kp: { '28day': 28 }自訂，不在內建表)、opt.weight為'volume'，經三段時間上不重疊之期間之檢定，於所述情境經三段確認coverFrac較高者較常處於「14日尺度之無趨勢」之狀態(方向為比例越高越可能無趨勢)；真值之標註為w-trade-trend之trendSegments(對日線之對數收盤作分段直線標註，尺度為14日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬14日尺度之無趨勢」(trendStates為0)；只確認此一組設定，其他len、其他週期(含每根4小時)、其他目標之尺度未經檢定，不得由'time'之敘述類推
 *   研究上之拆解(限制)：'volume'相對'time'之增量，與以日內振幅為權重('range')者之增量無從分辨，故不宜把'volume'之表現歸於成交量之價位分布(如價格於被大量成交之價位停留)，其機制未定；使用方須以'range'作對照，分辨增量是否只來自各根之振幅
 *   'range'：未經確認，只作對照之用(用以與'volume'比較)，不宣稱為有效之量
 *   換標的或換真值時，另須重驗：權重之選擇('volume'與'range'之對照)；量之口徑(同一標的之量之單位、是否含大額或異常之單根)；零量之窗之比例(退回等權之根數)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcRangeCover.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`，含未給、null、{}、數字、字串等；空陣列為無資料，各期vs為空陣列)，各元素需含time、High、Low、Close欄位(time原樣帶至輸出、不檢核)，High、Low、Close皆須為正之有限數(數字字串不收)且Low<=Close<=High，否則reject(任一根無效即整批reject；訊息不含輸入值)；opt.weight為'volume'時另須含Volumn欄位，須為不小於0之有限數(數字字串不收)，否則reject `invalid arr: must have a finite Volumn >= 0 in every element`(其餘權重不讀Volumn，無Volumn之K線照算)
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用High、Low、Close)，不檢核
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵與opt.weight外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時42根之期為'42day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為前段區間之根數(至少為1之整數，數字字串轉為數值)，給予時不換算，預設採內建週期表{ '7day': 42 }，非預期之輸入(非物件、空物件、任一值非正整數且非根數欄有效之參數物件)視為未給；值為參數物件(如{ len: 14 })者reject(給了而不適用於本指標之週期表若改用內建表，期別與標籤將與呼叫端所要不同，故不依非預期視為未給)；整張表先判是否非預期，通過後才檢各值
 * @param {String} [opt.weight='time'] 輸入前段區間各根之權重字串，須恰為'time'(每根權重1，即涵蓋之根數÷len)、'volume'(以各根之Volumn為權重)或'range'(以各根之ln(High÷Low)為權重)，區分大小寫、只收原始字串(包裝物件不收)，各期共用同一種，undefined與null視為未給(取預設'time')；給了而無效者reject `invalid opt.weight: must be one of 'time', 'volume', 'range'`(訊息不含傳入之值；決定本指標之量之定義，屬跨套件規格K3之例外，不改用預設)；預設'time'(與未有此選項之版本逐位相同)；'volume'與'range'下前段各根之權重和為0者退回等權(見上列)；'range'之權重取Math.log(High÷Low)(High÷Low溢位之極端情形改取ln(High)-ln(Low))，價格之量級遠大於日內振幅時(如價格1e12而High與Low只差個位數)High÷Low之捨入使權重量化(相對誤差可達1e-4之量級)，涵蓋之判定則仍為精確之比較
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.kp出現非預期輸入(視為未給、改用預設)時輸出警告布林值，預設false；警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcRangeCover'，含opt.kp之警告)，未給則用console.warn，預設未給
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,coverFrac}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', High: 10, Low: 8, Close: 9 },
 *     { time: '2020-01-02T00:00:00', High: 11, Low: 9, Close: 10 },
 *     { time: '2020-01-03T00:00:00', High: 10.5, Low: 8.5, Close: 10 },
 *     { time: '2020-01-04T00:00:00', High: 12, Low: 10, Close: 11.5 },
 *     { time: '2020-01-05T00:00:00', High: 12, Low: 10.5, Close: 11 },
 *     { time: '2020-01-06T00:00:00', High: 11.5, Low: 10.2, Close: 10.3 },
 *     { time: '2020-01-07T00:00:00', High: 10.6, Low: 10, Close: 10.5 },
 * ]
 *
 * calcRangeCover(arr, 'Close', { kp: { '2day': 2 } })
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '2day',
 *         //   len: 2,
 *         //   vs: [
 *         //     { time: '2020-01-03T00:00:00', coverFrac: 1 },
 *         //     { time: '2020-01-04T00:00:00', coverFrac: 0 },
 *         //     { time: '2020-01-05T00:00:00', coverFrac: 0.5 },
 *         //     { time: '2020-01-06T00:00:00', coverFrac: 0.5 },
 *         //     { time: '2020-01-07T00:00:00', coverFrac: 1 }
 *         //   ]
 *         // }
 *     })
 *
 * @example
 *
 * //opt.weight: 'time'(預設，每根權重1)、'volume'(以各根之Volumn為權重)、'range'(以各根之ln(High÷Low)為權重)；前三根之區間為[5, 10]、[4, 16]、[9, 144]，當根收盤7，前二根涵蓋
 * let bars = [
 *     { time: 'a', High: 10, Low: 5, Close: 7, Volumn: 1 },
 *     { time: 'b', High: 16, Low: 4, Close: 6, Volumn: 2 },
 *     { time: 'c', High: 144, Low: 9, Close: 100, Volumn: 5 },
 *     { time: 'd', High: 8, Low: 6, Close: 7, Volumn: 9 },
 * ]
 *
 * calcRangeCover(bars, 'Close', { kp: { '3day': 3 }, weight: 'volume' })
 *     .then((rs) => {
 *         console.log(rs[0].vs)
 *         // => [ { time: 'd', coverFrac: 0.375 } ]  (量：(1+2)÷(1+2+5)；'time'為2÷3，'range'為(ln2+ln4)÷(ln2+ln4+ln16)即3÷7)
 *     })
 *
 */
let calcRangeCover = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '7day'=42根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '7day': 42,
    }

    //WEIGHT_DEF, opt.weight之預設('time': 每根權重1, 即涵蓋之根數÷len; 另'volume': 權重為Volumn, 'range': 權重為ln(High÷Low))
    const WEIGHT_DEF = 'time'

    //caRangeCover, hi為各根之High, lo為各根之Low, cl為各根之Close(皆已檢核), 傳回該期之vs
    let caRangeCover = (arr, hi, lo, cl, len) => {

        //n
        let n = size(arr)

        let kTime = 'time'

        //rs
        let rs = []

        //自第len根起有完整之前段區間(窗滿len根); 筆數不足(n不大於len)時不進迴圈而回空陣列
        for (let i = len; i < n; i++) {

            //c, 當根收盤
            let c = cl[i]

            //cnt, 前段區間[i-len, i-1]內高低區間涵蓋當根收盤之根數(含等於上下緣)
            let cnt = 0
            for (let j = i - len; j < i; j++) {
                if (lo[j] <= c && c <= hi[j]) {
                    cnt++
                }
            }

            rs.push({
                time: arr[i][kTime],
                coverFrac: cnt / len,
            })

        }
        // console.log('rs', rs)

        return rs
    }

    //rangeW, 'range'之權重ln(High÷Low): 比值為有限數時取Math.log(h / l)(High、Low已檢核為正之有限數且Low不大於High, 故比值不小於1、權重不小於0); 比值溢位(High ÷ Low超過數值上限, 如High極大或Low極小)改取Math.log(h) - Math.log(l), 仍為有限數
    let rangeW = (h, l) => {
        let q = h / l
        return Number.isFinite(q) ? Math.log(q) : Math.log(h) - Math.log(l)
    }

    //caRangeCoverW, 加權版(opt.weight為'volume'或'range'), wt為各根之權重(不小於0之有限數, 已檢核), 傳回該期之vs
    let caRangeCoverW = (arr, hi, lo, cl, wt, len) => {

        //n
        let n = size(arr)

        let kTime = 'time'

        //rs
        let rs = []

        for (let i = len; i < n; i++) {

            //c, 當根收盤
            let c = cl[i]

            //num與den, 前段區間[i-len, i-1]內涵蓋當根收盤之各根之權重和與全部各根之權重和(自第i-len根起依序逐根累加, 不用滾動之和); cnt, 涵蓋之根數(權重和為0時退回等權用)
            let num = 0
            let den = 0
            let cnt = 0
            for (let j = i - len; j < i; j++) {
                den += wt[j]
                if (lo[j] <= c && c <= hi[j]) {
                    num += wt[j]
                    cnt++
                }
            }

            //v
            let v = 0
            if (den === 0) {

                //權重和為0(前段各根之權重全為0): 比例無定義, 退回等權(同'time')
                v = cnt / len

            }
            else if (den === Infinity) {

                //權重和溢位(各根之權重皆極大): 以前段區間之最大權重為單位重算(各權重不大於1, 其和不大於len, 不溢位), 比例之定義不變
                let mx = 0
                for (let j = i - len; j < i; j++) {
                    mx = Math.max(mx, wt[j])
                }
                num = 0
                den = 0
                for (let j = i - len; j < i; j++) {
                    den += wt[j] / mx
                    if (lo[j] <= c && c <= hi[j]) {
                        num += wt[j] / mx
                    }
                }
                v = num / den

            }
            else {
                v = num / den
            }

            rs.push({
                time: arr[i][kTime],
                coverFrac: v,
            })

        }

        return rs
    }

    let caRangeCovers = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用; opt.intervalSec無效即拋)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次; opt.kp之警告標籤亦為本函數)
        let rd = getOptReader('w-data-trade calcRangeCover', opt)
        let kp = resolvePeriods(KP, opt, rd)

        //check, 各期之值須為正整數(根數; opt.kp之值為參數物件者於此拒絕)
        eachPeriod(kp, (len) => {
            if (!(Number.isInteger(len) && len >= 1)) {
                throw new Error(`invalid opt.kp: must be an object of positive integers`)
            }
        })

        //weight, 前段區間各根之權重('time'每根1、'volume'為Volumn、'range'為ln(High÷Low); K3之例外, 決定本指標之量之定義: 給了而非此三者即拋, 不改用預設, 訊息不含傳入之值; rd.strict嚴格讀取, opt只取一次; 先於資料之檢核)
        let weight = rd.strict('weight', WEIGHT_DEF, (v) => v === 'time' || v === 'volume' || v === 'range', `one of 'time', 'volume', 'range'`)

        //n
        let n = size(arr)

        //hi, lo與cl, 逐根檢核(任一根無效即拒)後取High、Low與Close; wt, 各根之權重('time'不用)
        let hi = new Array(n)
        let lo = new Array(n)
        let cl = new Array(n)
        let wt = weight === 'time' ? null : new Array(n)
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

            //check, 'volume'之權重為Volumn: 須為不小於0之有限數(同calcDown; 同一根先檢High、Low、Close與次序, 後檢Volumn)
            if (weight === 'volume') {
                let v = get(arr[i], 'Volumn')
                if (!isNumber(v) || !Number.isFinite(v) || !(v >= 0)) {
                    throw new Error(`invalid arr: must have a finite Volumn >= 0 in every element`)
                }
                wt[i] = v
            }
            else if (weight === 'range') {
                wt[i] = rangeW(h, l)
            }

            hi[i] = h
            lo[i] = l
            cl[i] = c
        }

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caRangeCover(等權)或caRangeCoverW(加權)
            let rs = wt === null ? caRangeCover(arr, hi, lo, cl, len) : caRangeCoverW(arr, hi, lo, cl, wt, len)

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

    let calcRangeCover = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caRangeCovers
        let rs = caRangeCovers(arr, opt)

        return rs
    }

    return calcRangeCover
})()


export default calcRangeCover
