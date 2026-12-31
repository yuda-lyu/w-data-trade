import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之能量潮OBV(On Balance Volume)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，資料筆數n小於len+1時，該期vs為空陣列
 * 累積OBV：Close較前一根上升時obv累加該根Volumn，下降時obv累減該根Volumn，持平則obv不變，obv[0]=0
 * OBVnorm=(obv-視窗len根obv之算術平均OBV_MA)/|OBV_MA|，OBV_MA=0時給0
 * OBVslope=(obv-len根前之obv)/(len*|len根前之obv|)，len根前之obv為0時分母改為len
 * OBVdiv為obv減len根前之obv(即最近len根之帶號量之和)之正負號，與Close之len根漲跌方向相同給1，相反給-1，任一方向為0則給0；該差在累積之捨入誤差以內者，改以最近len根之帶號量重加判定，和在加總之捨入誤差以內者以0計，故OBVdiv只取決於最近len+1根之值，與資料自哪一根開始無關
 * OBVnorm、OBVslope之分母為累積量OBV(自輸入之第0根起累積)，其值依資料之起點而異，且可接近0而使比值極大：同一根於不同起點之輸入下，此二欄不同，不宜以固定門檻比較
 * 各期第1筆對應輸入索引len，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcObv.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Close、Volumn等欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用Close、Volumn)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外未讀取其他鍵值(保留參數)
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,OBVnorm,OBVslope,OBVdiv}；分母極小而使商溢位者OBVnorm、OBVslope為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 10, Volumn: 1 },
 *     { time: '2020-01-01T04:00:00', Close: 12, Volumn: 2 },
 *     { time: '2020-01-01T08:00:00', Close: 11, Volumn: 3 },
 *     { time: '2020-01-01T12:00:00', Close: 13, Volumn: 4 },
 * ]
 *
 * calcObv(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [ { time: '2020-01-01T12:00:00', OBVnorm: 1.2500000000000002, OBVslope: 1, OBVdiv: 1 } ]
 *         // }
 *     })
 *
 */
let calcObv = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6, // 1 day = 6 * 4 hours
        '2day': 12, // 2 days = 12 * 4 hours
        '4day': 24, // 4 days = 24 * 4 hours
        '7day': 42, // 7 days = 42 * 4 hours
        '15day': 90, // 15 days = 90 * 4 hours
        '30day': 180, // 30 days = 180 * 4 hours
    }

    //dirOfWindow, 帶號量svs於索引a至b(含)之和之方向: 和不大於加總之捨入誤差者為0(如0.1、0.2、-0.3之和為5.6e-17)
    let dirOfWindow = (svs, a, b) => {
        let s = 0
        let sAbs = 0
        for (let i = a; i <= b; i++) {
            s += svs[i]
            sAbs += Math.abs(svs[i])
        }
        return Math.abs(s) <= (b - a + 1) * Number.EPSILON * sAbs ? 0 : Math.sign(s)
    }

    //caBars, 逐根檢核並計算各根之累積OBV與判定方向所需之量(與週期無關, 由各期共用)
    let caBars = (arr) => {

        let kClose = 'Close'
        let kVolumn = 'Volumn'

        //n
        let n = size(arr)

        //計算累積OBV序列; svs為各根之帶號量(漲為正、跌為負、平為0), obvMaxs為至該根為止|OBV|之最大值
        let obvs = new Array(n).fill(0)
        let svs = new Array(n).fill(0)
        let obvMaxs = new Array(n).fill(0)
        obvs[0] = 0
        chkBar(arr, 0) //第0根只作前一根使用, 不經下列迴圈之檢核
        for (let i = 1; i < n; i++) {

            chkBar(arr, i)
            let c = arr[i][kClose]
            let cPrev = arr[i - 1][kClose]
            let vol = arr[i][kVolumn]

            //check
            chkField(c, i, '.Close')
            chkField(cPrev, i - 1, '.Close')
            chkField(vol, i, '.Volumn')

            //OBV累積
            if (c > cPrev) {
                obvs[i] = obvs[i - 1] + vol
                svs[i] = vol
            }
            else if (c < cPrev) {
                obvs[i] = obvs[i - 1] - vol
                svs[i] = -vol
            }
            else {
                obvs[i] = obvs[i - 1]
            }
            obvMaxs[i] = Math.max(obvMaxs[i - 1], Math.abs(obvs[i]))

        }

        return { obvs, svs, obvMaxs }
    }

    let caObv = (arr, len, getBars) => {

        //n
        let n = size(arr)

        //check
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        let kClose = 'Close'

        //obvs, svs, obvMaxs, 各根之累積OBV、帶號量、至該根為止|OBV|之最大值
        let { obvs, svs, obvMaxs } = getBars()

        //用running sum計算OBV的SMA(period)
        let sumObv = 0

        //rs
        let rs = []
        for (let i = 1; i < n; i++) {

            //加入running sum
            sumObv += obvs[i]

            //維護視窗大小, 扣掉超出視窗的最舊值
            let idxDrop = i - len
            if (idxDrop >= 1) {
                sumObv -= obvs[idxDrop]
            }

            //check, 視窗未滿len(需要從i=1開始累積len根)
            if (i < len) {
                continue
            }

            //OBV_MA = SMA(OBV, period)
            let obvMa = sumObv / len

            //OBVnorm = (OBV - OBV_MA) / OBV_MA
            let OBVnorm = obvMa !== 0 ? (obvs[i] - obvMa) / Math.abs(obvMa) : 0

            //OBVslope = (OBV - OBV[i-len]) / len, 正規化用abs(OBV[i-len])避免尺度問題
            let obvPast = obvs[i - len]
            let OBVslope = 0
            if (Math.abs(obvPast) > 0) {
                OBVslope = (obvs[i] - obvPast) / (len * Math.abs(obvPast))
            }
            else {
                OBVslope = (obvs[i] - obvPast) / len
            }

            //OBVdiv: OBV方向 vs 價格方向, 1=同向, -1=背離, 0=無方向
            //  兩累積值之差含累積之捨入誤差, 近0時取號不可靠(量互相抵銷者應為0); 此時改以視窗內之帶號量判定, 只取決於視窗內之值
            //  截至該根之|OBV|最大值為0者, 各根之帶號量皆為0, 方向即為0, 不掃視窗(否則收盤全程不變之資料每根皆須重掃)
            let obvNet = obvs[i] - obvPast
            let obvDir = 0
            if (obvMaxs[i] > 0) {
                obvDir = Math.abs(obvNet) <= 4 * len * len * Number.EPSILON * obvMaxs[i] ? dirOfWindow(svs, i - len + 1, i) : Math.sign(obvNet)
            }
            let priceDir = Math.sign(arr[i][kClose] - arr[i - len][kClose])
            let OBVdiv = 0
            if (obvDir !== 0 && priceDir !== 0) {
                OBVdiv = obvDir === priceDir ? 1 : -1
            }

            //push
            rs.push({
                time: arr[i][kTime],
                OBVnorm: finOrNull(OBVnorm),
                OBVslope: finOrNull(OBVslope), //len根前之OBV極小而商溢位者為null
                OBVdiv,
            })

        }
        // console.log('rs', rs)

        return rs
    }

    let caObvs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //getBars, 第一個筆數足夠之期別始計算, 只計算一次
        let getBars = once(() => caBars(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caObv
            let rs = caObv(arr, len, getBars)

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

    let calcObv = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,"Volumn":4657.972543,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,"Volumn":2091.720176,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caObvs
        let rs = caObvs(arr, opt)

        return rs
    }

    return calcObv
})()


export default calcObv
