import isNumber from 'lodash-es/isNumber.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'


/**
 * 計算各期別之前段各根之高低區間涵蓋當根收盤之比例coverFrac(Range Cover Fraction，0至1)
 *
 * 只用High、Low、Close，逐根且只看到當根(含)以前之資料(因果)。記號：各期之len為前段區間之根數
 * 欄位coverFrac(第k根，k至少為len)=N(k)÷len，N(k)為前段區間(當根之前len根，即第k-len至k-1根，不含當根)之中，滿足Low[j]<=Close[k]且Close[k]<=High[j]之根j之個數(以收盤落在該根之高低區間內，含等於上下緣，為涵蓋)，即當根收盤於前段各根之高低區間內「停留」之時間比例；0表示前段無任何一根之高低區間含當根收盤，1表示每一根皆含
 * 各期第一筆對應輸入索引len(其前之根無完整之前段len根)，其後逐根對齊至最後一根(自此起每根皆有值，不會中斷)；資料筆數n不大於len時該期vs回空陣列
 * 與calcDonchian、calcBreakAge之界線：三者之視窗(前段區間)可相同，但量不同：calcDonchian量當根收盤於前段最高與最低之間之位置(dcPctB等)，calcBreakAge量距上次收盤突破前段極值之根數(預設以前段之最高High與最低Low為界，opt.rangeSrc為'close'時改用最高與最低Close)，兩者皆只用兩個極值；本函數量當根收盤「被前段各根之高低區間涵蓋之時間」，逐根各自判定，與各根高低區間之相對疏密有關(例：收盤雖在前段最高與最低之間，若落在各根高低區間之間隙，涵蓋之根數仍可為0)；當根收盤嚴格高於前段最高High或低於最低Low(即calcBreakAge於opt.rangeSrc為'hl'時之breakAge為0)者必為0，反之不成立；於'close'時breakAge為0不推得本函數為0(收盤高於前段各收盤仍可落在前段某根之影線內)
 * 輸出為0至1之數，為整數÷len(精確之整數比，除法只在最後一步，無累計誤差)；檢核通過之輸入下不輸出NaN或Infinity
 * 計算只比較價格(Low、Close、High之大小)與計數，不做價格之算術，故與價格之量級及相鄰兩值之相對差無關；各期之時間為O(n×len)、空間為O(n)，不委由外部套件(無對應之成熟函數，查核見規則帳本R-RCV-07、R-RCV-08)
 *
 * 證據之等級(供參考之實例，非對任何標的皆成立；換標的、週期、期間或真值之標註方法與參數，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重驗)：
 *   使用端之研究以多個加密貨幣標的之K線，經三段時間上不重疊之期間(設計段、確認段與更早之前段)之檢定，三段皆確認coverFrac較高者較常處於「7日尺度之無趨勢」之狀態(coverFrac為趨勢存在與否之線索，方向為比例越高越可能無趨勢)，兩個設定皆經確認：(1)每根4小時之len=42(內建表之'7day'，前段為7日)；(2)日線(台北時間日界)之len=14(前段為14日，須以opt.kp: { '14day': 14 }自訂，不在內建表)
 *   真值之標註為w-trade-trend之trendSegments(對日線之對數收盤作分段直線標註，尺度為7日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬7日尺度之無趨勢」(trendStates為0)；4小時線以其所屬之日對位
 *   對參數之依賴：只於上列兩個設定經確認，其他len(窗)未經逐一檢定，窗與目標之尺度之比之影響未有結論，使用方須自行檢定
 *   已知限制：方向性(比例越高越可能無趨勢)只於上列真值之定義下經確認；比例為離散值(整數÷len)，len小時階層少
 *   換標的或換真值時須重驗之項目：標的之類型與流動性；K線週期(內建表為每根4小時之42根，日線之14根須以opt.kp自訂)；資料期間；真值之標註方法與參數(趨勢之尺度、q、minSlope、minR2)與目標；分數之後處理(如位階之滾動窗長、是否分相位)；簡單基準之選擇；len之選擇(窗與目標尺度之比)
 *   本套件只提供計算，不保證於其他資料或用途仍成立，亦不宣稱為有效之因子或預測量
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcRangeCover.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`，含未給、null、{}、數字、字串等；空陣列為無資料，各期vs為空陣列)，各元素需含time、High、Low、Close欄位(time原樣帶至輸出、不檢核)，High、Low、Close皆須為正之有限數(數字字串不收)且Low<=Close<=High，否則reject(任一根無效即整批reject；訊息不含輸入值)
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用High、Low、Close)，不檢核
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時42根之期為'42day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為前段區間之根數(至少為1之整數，數字字串轉為數值)，給予時不換算，預設採內建週期表{ '7day': 42 }，非預期之輸入(非物件、空物件、任一值非正整數且非根數欄有效之參數物件)視為未給；值為參數物件(如{ len: 14 })者reject(給了而不適用於本指標之週期表若改用內建表，期別與標籤將與呼叫端所要不同，故不依非預期視為未給)；整張表先判是否非預期，通過後才檢各值
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.kp出現非預期輸入(視為未給、改用預設)時輸出警告布林值，預設false；警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫，未給則用console.warn，預設未給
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
 */
let calcRangeCover = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '7day'=42根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '7day': 42,
    }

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

    let caRangeCovers = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用; opt.intervalSec無效即拋)
        let kp = resolvePeriods(KP, opt)

        //check, 各期之值須為正整數(根數; opt.kp之值為參數物件者於此拒絕)
        eachPeriod(kp, (len) => {
            if (!(Number.isInteger(len) && len >= 1)) {
                throw new Error(`invalid opt.kp: must be an object of positive integers`)
            }
        })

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

            hi[i] = h
            lo[i] = l
            cl[i] = c
        }

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caRangeCover
            let rs = caRangeCover(arr, hi, lo, cl, len)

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
