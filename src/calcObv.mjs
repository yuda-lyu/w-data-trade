import isNumber from 'lodash-es/isNumber.js'
import size from 'lodash-es/size.js'
import resolvePeriods, { eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import isFiniteNum from './isFiniteNum.mjs'


/**
 * 計算各週期之能量潮OBV(On Balance Volume)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，資料筆數n小於len+1時，該期vs為空陣列
 * 累積OBV：Close較前一根上升時obv累加該根Volumn，下降時obv累減該根Volumn，持平則obv不變，obv[0]=0
 * OBVnorm=(obv-視窗len根obv之算術平均OBV_MA)/|OBV_MA|，OBV_MA=0時給0
 * OBVslope=(obv-len根前之obv)/(len*|len根前之obv|)，len根前之obv為0時分母改為len
 * OBVdiv為obv與len根前之obv取正負號比較，與Close之len根漲跌方向相同給1，相反給-1，任一方向為0則給0
 * 各期第1筆對應輸入之第len根，其後逐根對齊至最後一根
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcObv.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Close、Volumn等欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，目前未實際使用(內部固定採用Close、Volumn)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外未讀取其他鍵值(保留參數)
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數或參數物件，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數且非根數欄有效之參數物件、參數物件之len、tenkan、kijun、senkouB任一給了而非正整數〔不分本指標用不用〕)即reject `invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,OBVnorm,OBVslope,OBVdiv}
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

    let caObv = (arr, len, opt = {}) => {

        //check
        if (!isNumber(len)) {
            throw new Error(`len is not a number`)
        }

        //n
        let n = size(arr)

        //check
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        let kClose = 'Close'
        let kVolumn = 'Volumn'

        //計算累積OBV序列
        let obvs = new Array(n).fill(0)
        obvs[0] = 0
        for (let i = 1; i < n; i++) {

            let c = arr[i][kClose]
            let cPrev = arr[i - 1][kClose]
            let vol = arr[i][kVolumn]

            //check
            if (!isFiniteNum(c)) {
                throw new Error(`invalid arr[${i}].Close: must be a finite number`)
            }
            if (!isFiniteNum(cPrev)) {
                throw new Error(`invalid arr[${i - 1}].Close: must be a finite number`)
            }
            if (!isFiniteNum(vol)) {
                throw new Error(`invalid arr[${i}].Volumn: must be a finite number`)
            }

            //OBV累積
            if (c > cPrev) {
                obvs[i] = obvs[i - 1] + vol
            }
            else if (c < cPrev) {
                obvs[i] = obvs[i - 1] - vol
            }
            else {
                obvs[i] = obvs[i - 1]
            }

        }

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
            let obvDir = Math.sign(obvs[i] - obvPast)
            let priceDir = Math.sign(arr[i][kClose] - arr[i - len][kClose])
            let OBVdiv = 0
            if (obvDir !== 0 && priceDir !== 0) {
                OBVdiv = obvDir === priceDir ? 1 : -1
            }

            //push
            rs.push({
                time: arr[i][kTime],
                OBVnorm,
                OBVslope,
                OBVdiv,
            })

        }
        // console.log('rs', rs)

        return rs
    }

    let caObvs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriods(KP, opt)

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caObv
            let rs = caObv(arr, len, opt)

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
