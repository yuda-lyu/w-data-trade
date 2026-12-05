import isNumber from 'lodash-es/isNumber.js'
import get from 'lodash-es/get.js'
import size from 'lodash-es/size.js'
import isestr from 'wsemi/src/isestr.mjs'
import rollingCorr from 'w-statistic/src/rollingCorr.mjs'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'


/**
 * 計算各週期對數收盤之最小平方直線配適之決定係數
 *
 * 只用當根(含)以前之資料，逐根因果：lc=ln(key欄位)，視窗W(i,len)為第i-len+1至i根(含當根共len根)，視窗內第k根(k=0至len-1)之x=k、y=lc，期別之根數為len，欄位(第i根)：
 * rsq=決定係數R²=[Σ(x-mean(x))(y-mean(y))]²÷[Σ(x-mean(x))²×Σ(y-mean(y))²]，即y對x之最小平方直線之決定係數(含截距之一元直線回歸，等於x與y之皮爾森相關係數之平方)，範圍[0,1]，越接近1表示視窗內之對數價格越貼近一條直線，越接近0表示越不呈直線；視窗內y全相同(相關無定義)時回0
 * 計算委由w-statistic之rollingCorr(x為各根之序號0至n-1、y為lc、視窗len，每個視窗各減去首值並以2之冪縮放後經simple-statistics之sampleCorrelation計算，不用滾動和)，本函數只做輸入檢測、期別表、輸出形狀與全同視窗之處置，與rollingCorr之平方之差異只在視窗內y全相同時(rollingCorr為NaN)回0
 * 各期第一筆對應輸入索引len-1，其後逐根對齊至最後一根，資料筆數n小於len時該期vs回空陣列
 * len須為至少2之整數(內建週期表皆符合；opt.kp之值不符時reject)，rsq於資料充足時為有限數值(不輸出NaN或Infinity)
 * 證據之等級(供參考之實例，不是對任何標的皆成立之結論)：使用端之研究以加密貨幣(USDT計價現貨K線)之數十個標的，經設計段、時間上不重疊之確認段(含未參與設計之標的)與更早之前段共三段之檢定，確認rsq較低者較常處於「無趨勢」之狀態(rsq為趨勢存在與否之線索，方向為越低越可能無趨勢)，情境有二：(1)每根4hr、len為42根(期別'7day')；(2)每根1day、7根(以opt.kp: { '7day': 7 }自訂)
 * 兩個情境之真值之標註皆為w-trade-trend之trendSegments(對日線收盤(台北日界)之對數分段，尺度為7日，q為1、minSlope為ln(1.0005)、minR2為0.5)，目標為「當下屬7日尺度之無趨勢」(trendStates為0)；rsq先換成同標的、同日內相位、前180日之滾動位階再判定；兩個情境之區隔力於三段皆另勝過calcMomz之er欄(效率比)：情境(1)對期別'7day'之er(同為42根，與rsq同窗長)，rsq對er以近180日(含當根)之滾動線性迴歸之殘差，殘差較低者仍較常處於無趨勢；情境(2)對6日之er，在er之位階之同一層內及對其滾動迴歸之殘差，rsq較低者皆仍較常處於無趨勢
 * 其他期別之rsq未經檢定；標的(市場、資產類別、流動性)、週期、資料期間，或真值之標註方法與參數不同時，結果可能不同甚至相反，使用方須以自己之資料與真值之定義重新檢驗；本套件只提供計算，不保證於其他資料或用途仍成立
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcLinFit.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time與key指定之欄位(time原樣帶至輸出、不檢核，缺者為undefined)，key欄位須為正之有限數，否則reject(任一根無效即整批reject；訊息不含輸入值)；空陣列為無資料，各期vs為空陣列
 * @param {String} key 輸入計算所用數值欄位名稱字串，如'Close'，須為非空字串，否則reject
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為至少為2之整數根數，給予時不換算，預設採內建週期表，非預期之輸入(非物件、空物件、任一值非正整數)視為未給；值為正整數但小於2或為參數物件者reject(給了而不適用於本指標之週期表若改用內建表，期別與標籤將與呼叫端所要不同，故不依非預期視為未給)；整張表先判是否非預期(任一值非正整數且非根數欄有效之參數物件即整張視為未給)，通過後才檢各值是否至少為2
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.kp出現非預期輸入(視為未給、改用預設)時輸出警告布林值，預設false；警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫，未給則用console.warn，預設未給
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,rsq}
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 100 },
 *     { time: '2020-01-01T04:00:00', Close: 101 },
 *     { time: '2020-01-01T08:00:00', Close: 103 },
 *     { time: '2020-01-01T12:00:00', Close: 102 },
 *     { time: '2020-01-01T16:00:00', Close: 106 },
 *     { time: '2020-01-01T20:00:00', Close: 105 },
 * ]
 *
 * calcLinFit(arr, 'Close', { kp: { '12hr': 3 } })
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T08:00:00', rsq: 0.9656358578493749 },
 *         //     { time: '2020-01-01T12:00:00', rsq: 0.2524550049909791 },
 *         //     { time: '2020-01-01T16:00:00', rsq: 0.5153604282613703 },
 *         //     { time: '2020-01-01T20:00:00', rsq: 0.5230422077691944 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcLinFit = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6,
        '2day': 12,
        '4day': 24,
        '7day': 42,
        '15day': 90,
        '30day': 180,
    }

    //caLinFit, xs為各根之序號(0至n-1), lc為各根之對數收盤(皆已檢核為有限數)
    let caLinFit = (arr, xs, lc, len) => {

        //n
        let n = size(arr)

        //check, 筆數不足
        if (n < len) {
            return []
        }

        let kTime = 'time'

        //cs, 近len根(含當根)之x與lc之皮爾森相關(w-statistic之rollingCorr, 位置對齊: 前len-1根為NaN)
        //  x為序號故視窗內必不全同, lc已為有限數, 故NaN只出現於視窗內lc全相同(相關無定義)
        let cs = rollingCorr(xs, lc, { window: len })

        //rs, 自索引len-1起逐根對齊至最後一根; R²=相關係數之平方(rollingCorr已夾於[-1,1]); 視窗內lc全相同(NaN)以定義值0回覆
        let rs = []
        for (let i = len - 1; i < n; i++) {
            let c = cs[i]
            rs.push({
                time: arr[i][kTime],
                rsq: Number.isFinite(c) ? c * c : 0,
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caLinFits = (arr, key, opt = {}) => {

        //check, key為必須參數(先於opt)
        if (!isestr(key)) {
            throw new Error(`invalid key: must be a non-empty string`)
        }

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用; opt.intervalSec無效即拋)
        let kp = resolvePeriods(KP, opt)

        //check, 各期之值須為至少2之整數(直線至少需2點; opt.kp之值為參數物件或小於2者於此拒絕)
        eachPeriod(kp, (len) => {
            if (!(Number.isInteger(len) && len >= 2)) {
                throw new Error(`invalid opt.kp: must be an object of integers >= 2`)
            }
        })

        //n
        let n = size(arr)

        //lc, 逐根檢核(任一根無效即拒)
        let lc = new Array(n)
        for (let i = 0; i < n; i++) {
            let v = get(arr[i], key)
            if (!isNumber(v) || !Number.isFinite(v) || !(v > 0)) {
                throw new Error(`invalid arr: must have a positive finite value of key in every element`)
            }
            lc[i] = Math.log(v)
        }

        //xs, 各根之序號(各期共用)
        let xs = new Array(n)
        for (let i = 0; i < n; i++) {
            xs[i] = i
        }

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caLinFit
            let rs = caLinFit(arr, xs, lc, len)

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

    let calcLinFit = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caLinFits
        let rs = caLinFits(arr, key, opt)

        return rs
    }

    return calcLinFit
})()


export default calcLinFit
