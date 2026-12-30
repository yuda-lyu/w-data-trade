import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之ADX(Average Directional Index，動向指標，含+DI/-DI/DIcross)
 *
 * 自輸入索引1起算+DM、-DM與TR(True Range)，經兩層Wilder's平滑後得+DI、-DI、DX與ADX
 * 第二層平滑之ADX種子對應輸入索引2*len-1起算，其後逐根遞推；資料筆數n小於2*len時該期vs回空陣列(恰2*len根者輸出1筆)
 * 第一筆ADXslope因無前值可比故為0
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcAdx.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取High/Low/Close欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,ADX,plusDI,minusDI,DIcross,ADXslope}；High、Low、Close互相矛盾(如Close遠在High與Low之外)而分母極小使商溢位者，各該欄為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 100, High: 101, Low: 99, Close: 100 },
 *     { time: '2020-01-01T04:00:00', Open: 100, High: 103, Low: 99, Close: 102 },
 *     { time: '2020-01-01T08:00:00', Open: 102, High: 103, Low: 100, Close: 101 },
 *     { time: '2020-01-01T12:00:00', Open: 101, High: 106, Low: 100, Close: 105 },
 *     { time: '2020-01-01T16:00:00', Open: 105, High: 106, Low: 102, Close: 103 },
 *     { time: '2020-01-01T20:00:00', Open: 103, High: 108, Low: 102, Close: 107 },
 *     { time: '2020-01-02T00:00:00', Open: 107, High: 108, Low: 105, Close: 106 },
 * ]
 *
 * calcAdx(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T20:00:00', ADX: 100, plusDI: 29.23076923076923, minusDI: 0, DIcross: 29.23076923076923, ADXslope: 0 },
 *         //     { time: '2020-01-02T00:00:00', ADX: 100, plusDI: 22.287390029325515, minusDI: 0, DIcross: 22.287390029325515, ADXslope: 0 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcAdx = (() => {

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

    //caBars, 逐根檢核並計算各根之+DM、-DM、TR(與週期無關, 由各期共用)
    let caBars = (arr) => {

        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //n
        let n = size(arr)

        //計算每根的+DM, -DM, TR(從i=1開始)
        let pdms = new Array(n).fill(0) // +DM
        let ndms = new Array(n).fill(0) // -DM
        let trs = new Array(n).fill(0) // TR
        chkBar(arr, 0) //第0根只作前一根使用, 不經下列迴圈之檢核
        for (let i = 1; i < n; i++) {

            chkBar(arr, i)
            let h = arr[i][kHigh]
            let l = arr[i][kLow]
            let cPrev = arr[i - 1][kClose]
            let hPrev = arr[i - 1][kHigh]
            let lPrev = arr[i - 1][kLow]

            //check
            chkField(h, i, '.High')
            chkField(l, i, '.Low')
            chkField(cPrev, i - 1, '.Close')
            chkField(hPrev, i - 1, '.High')
            chkField(lPrev, i - 1, '.Low')

            //+DM / -DM
            let upMove = h - hPrev
            let downMove = lPrev - l
            if (upMove > downMove && upMove > 0) {
                pdms[i] = upMove
            }
            if (downMove > upMove && downMove > 0) {
                ndms[i] = downMove
            }

            //TR
            let tr1 = Math.abs(h - l)
            let tr2 = Math.abs(h - cPrev)
            let tr3 = Math.abs(l - cPrev)
            trs[i] = Math.max(tr1, tr2, tr3)

        }

        return { pdms, ndms, trs }
    }

    let caAdx = (arr, len, getBars) => {

        //n
        let n = size(arr)

        //check, 需2*len根: 第一個DX在索引len(前len根之TR、DM自索引1起), ADX之種子再取len個DX, 故第一筆在索引2*len-1
        if (n < 2 * len) {
            return []
        }

        let kTime = 'time'

        //pdms, ndms, trs, 各根之+DM、-DM、TR
        let { pdms, ndms, trs } = getBars()

        //第一次Wilder's平滑: 種子用SMA(1至len)
        let sumPdm = 0
        let sumNdm = 0
        let sumTr = 0
        for (let i = 1; i <= len; i++) {
            sumPdm += pdms[i]
            sumNdm += ndms[i]
            sumTr += trs[i]
        }
        let smoothPdm = sumPdm / len
        let smoothNdm = sumNdm / len
        let smoothTr = sumTr / len

        //計算+DI, -DI, DX序列(從index=len開始)
        let dxVals = []
        let diData = [] // 暫存{plusDI, minusDI}用於輸出

        //index=len的第一筆
        {
            let plusDI = smoothTr !== 0 ? 100 * smoothPdm / smoothTr : 0
            let minusDI = smoothTr !== 0 ? 100 * smoothNdm / smoothTr : 0
            let diSum = plusDI + minusDI
            let DX = diSum !== 0 ? 100 * Math.abs(plusDI - minusDI) / diSum : 0
            dxVals.push(DX)
            diData.push({ idx: len, plusDI, minusDI })
        }

        //index=len+1至n-1, 持續Wilder's平滑
        for (let i = len + 1; i < n; i++) {
            smoothPdm = (smoothPdm * (len - 1) + pdms[i]) / len
            smoothNdm = (smoothNdm * (len - 1) + ndms[i]) / len
            smoothTr = (smoothTr * (len - 1) + trs[i]) / len

            let plusDI = smoothTr !== 0 ? 100 * smoothPdm / smoothTr : 0
            let minusDI = smoothTr !== 0 ? 100 * smoothNdm / smoothTr : 0
            let diSum = plusDI + minusDI
            let DX = diSum !== 0 ? 100 * Math.abs(plusDI - minusDI) / diSum : 0
            dxVals.push(DX)
            diData.push({ idx: i, plusDI, minusDI })
        }

        //第二次Wilder's平滑: ADX = smooth(DX, len)
        //種子: SMA of first len DX values
        let sumDx = 0
        for (let j = 0; j < len; j++) {
            sumDx += dxVals[j]
        }
        let adxPrev = sumDx / len

        //rs
        let rs = []

        //第一筆ADX(對應diData[len-1]); 不是有限數值者(高低收互相矛盾之資料, 分母可極小)輸出為null
        //dxVals[0]對應arr index=len, dxVals[len-1]對應arr index=2*len-1
        //ADX種子用dxVals[0..len-1]的SMA, 對應arr index = 2*len-1
        {
            let d = diData[len - 1]
            let ADX = adxPrev
            rs.push({
                time: arr[d.idx][kTime],
                ADX: finOrNull(ADX),
                plusDI: finOrNull(d.plusDI),
                minusDI: finOrNull(d.minusDI),
                DIcross: finOrNull(d.plusDI - d.minusDI),
                ADXslope: 0, //第一筆無前值
            })
        }

        //後續ADX
        for (let j = len; j < dxVals.length; j++) {
            let adx = (adxPrev * (len - 1) + dxVals[j]) / len
            let d = diData[j]
            rs.push({
                time: arr[d.idx][kTime],
                ADX: finOrNull(adx),
                plusDI: finOrNull(d.plusDI),
                minusDI: finOrNull(d.minusDI),
                DIcross: finOrNull(d.plusDI - d.minusDI),
                ADXslope: finOrNull(adx - adxPrev),
            })
            adxPrev = adx
        }
        // console.log('rs', rs)

        return rs
    }

    let caAdxs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //getBars, 第一個筆數足夠之期別始計算, 只計算一次
        let getBars = once(() => caBars(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caAdx
            let rs = caAdx(arr, len, getBars)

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

    let calcAdx = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caAdxs
        let rs = caAdxs(arr, opt)

        return rs
    }

    return calcAdx
})()


export default calcAdx
