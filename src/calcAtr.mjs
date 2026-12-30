import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之ATR(Average True Range，真實區間均值)
 *
 * TR(i)=max(|High-Low|,|High-前一筆Close|,|Low-前一筆Close|)，自輸入索引1起算
 * ATR種子取索引1至len之TR簡單平均，其後以Wilder's平滑法(ATR=(ATR前一筆*(len-1)+TR)/len)遞推，第一筆對應輸入索引len，資料筆數n小於len+1時該期vs回空陣列
 * atrRatio於close為0時回0；atrRatioMod以diviProt保護分母(close+opt.plusClose)避免除以趨近0之值；atrChange第一筆無前值故為0；trRank為當根TR於前len根中嚴格小於之比例
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcAtr.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、null、undefined、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`，i為該根之索引)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核(第0根之High、Low不讀；資料筆數小於len+1之期不讀任何欄位)。掃描次序(每期依週期表之次序)：先自第1根起逐根依High(第i根)、Low(第i根)、Close(第i-1根)之次序，全部通過後才檢核末根之Close
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取High/Low/Close欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.plusClose出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcAtr')，未給則用console.warn，預設未給
 * @param {Number|String} [opt.plusClose=0] 輸入偏移close以穩定atrRatioMod分母之數值，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設0，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,atr,atrRatio,atrRatioMod,atrChange,trRank}；商溢位者(Close極小之atrRatio、前一筆ATR極小之atrChange、分子極大之atrRatioMod)為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 100, High: 101, Low: 99, Close: 100 },
 *     { time: '2020-01-01T04:00:00', Open: 100, High: 103, Low: 99, Close: 102 },
 *     { time: '2020-01-01T08:00:00', Open: 102, High: 103, Low: 100, Close: 101 },
 *     { time: '2020-01-01T12:00:00', Open: 101, High: 106, Low: 100, Close: 105 },
 *     { time: '2020-01-01T16:00:00', Open: 105, High: 106, Low: 102, Close: 103 },
 * ]
 *
 * calcAtr(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T12:00:00', atr: 4.333333333333333, atrRatio: 0.04126984126984127, atrRatioMod: 0.04126984126984127, atrChange: 0, trRank: 0.6666666666666666 },
 *         //     { time: '2020-01-01T16:00:00', atr: 4.222222222222222, atrRatio: 0.040992448759439054, atrRatioMod: 0.040992448759439054, atrChange: -0.025641025641025553, trRank: 0.3333333333333333 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcAtr = (() => {

    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '12hr': 3,
        '16hr': 4,
        '20hr': 5,
        '1day': 6, // 1 day = 6 * 4 hours
        '2day': 12, // 2 days = 12 * 4 hours
        '4day': 24, // 4 days = 24 * 4 hours
        '7day': 42, // 7 days = 42 * 4 hours
    }

    //plusClose: 偏移 close 為穩定分母 (cp = c + plusClose), 用於 atrRatioMod (由caAtrs經getOptReader讀取一次, 見其處)
    //  原 atrRatio = atr / close, index OHLC 之 close 可 ≈0 → ratio 爆
    //  atrRatioMod = atr / (c + plusClose), 用 diviProt 額外保護 |分母| < 0.00001 之邊界
    //  atr 本身 ≥0 不需偏移
    //caTrs, 逐根檢核並計算各根之TR(索引1起; 與週期無關, 由各期共用)
    let caTrs = (arr) => {

        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //n
        let n = size(arr)

        //計算每根K棒的True Range(從i=1開始, 因需要前一根Close)
        let trs = new Array(n).fill(0)
        chkBar(arr, 0) //第0根只作前一根使用, 不經下列迴圈之檢核
        for (let i = 1; i < n; i++) {

            chkBar(arr, i)
            let h = arr[i][kHigh]
            let l = arr[i][kLow]
            let cPrev = arr[i - 1][kClose]

            //check
            chkField(h, i, '.High')
            chkField(l, i, '.Low')
            chkField(cPrev, i - 1, '.Close')

            //TR = max(H-L, |H-Cprev|, |L-Cprev|)
            let tr1 = Math.abs(h - l)
            let tr2 = Math.abs(h - cPrev)
            let tr3 = Math.abs(l - cPrev)
            let tr = Math.max(tr1, tr2, tr3)
            trs[i] = tr

        }

        //check, 末根之Close未經上列之cPrev檢核
        chkField(arr[n - 1][kClose], n - 1, '.Close')

        return trs
    }

    let caAtr = (arr, len, plusClose, getTrs) => {

        //n
        let n = size(arr)

        //check
        if (n < len + 1) {
            return []
        }

        let kTime = 'time'
        let kClose = 'Close'

        //trs, 各根之TR
        let trs = getTrs()

        //種子ATR: 用前len根TR的SMA
        let sumTr = 0
        for (let i = 1; i <= len; i++) {
            sumTr += trs[i]
        }
        let atrPrev = sumTr / len

        //rs
        let rs = []

        //第一筆ATR(index=len)
        {
            let close = arr[len][kClose]
            let atr = atrPrev
            let atrRatio = close !== 0 ? atr / close : 0
            let atrRatioMod = diviProt(atr, close + plusClose)

            //trRank: 當前TR在過去len期中的百分位
            let currentTr = trs[len]
            let countLess = 0
            for (let j = 1; j <= len; j++) {
                if (trs[j] < currentTr) countLess++
            }
            let trRank = countLess / len

            //push
            rs.push({
                time: arr[len][kTime],
                atr,
                atrRatio: finOrNull(atrRatio), //Close極小而商溢位者為null
                atrRatioMod,
                atrChange: 0, //第一筆無前值可比
                trRank,
            })
        }

        //後續ATR, 使用Wilder's smoothing: ATR = (ATR_prev * (n-1) + TR) / n
        for (let i = len + 1; i < n; i++) {

            let close = arr[i][kClose]
            let atr = (atrPrev * (len - 1) + trs[i]) / len
            let atrRatio = close !== 0 ? atr / close : 0
            let atrRatioMod = diviProt(atr, close + plusClose)
            let atrChange = atrPrev !== 0 ? (atr - atrPrev) / atrPrev : 0

            //trRank: 當前TR在過去len期中的百分位
            let currentTr = trs[i]
            let countLess = 0
            for (let j = i - len + 1; j <= i; j++) {
                if (trs[j] < currentTr) countLess++
            }
            let trRank = countLess / len

            //push
            rs.push({
                time: arr[i][kTime],
                atr,
                atrRatio: finOrNull(atrRatio),
                atrRatioMod,
                atrChange: finOrNull(atrChange),
                trRank,
            })

            atrPrev = atr

        }
        // console.log('rs', rs)

        return rs
    }

    let caAtrs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcAtr', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE_INT)

        //plusClose, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
        let plusClose = Number(rd('plusClose', 0, (v) => isenum(v), 'a valid number', '0'))

        //getTrs, 第一個筆數足夠之期別始計算, 只計算一次
        let getTrs = once(() => caTrs(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caAtr
            let rs = caAtr(arr, len, plusClose, getTrs)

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

    let calcAtr = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,"Volumn":4657.972543,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,"Volumn":2091.720176,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caAtrs
        let rs = caAtrs(arr, opt)

        return rs
    }

    return calcAtr
})()


export default calcAtr
