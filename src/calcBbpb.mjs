import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finRow from './finRow.mjs'


/**
 * 計算各週期之BBpctB(布林通道%B)與BBwidth(布林通道寬度)
 *
 * Middle=SMA(Close,len)，Sigma為母體標準差(視窗內各根Close全部相同者恰為0，與其前之資料無關)，Upper/Lower=Middle±opt.k*Sigma(opt.k預設2)
 * BBpctB=(Close-Lower)/(Upper-Lower)，通道寬度為0時回0.5；BBwidth=(Upper-Lower)/Middle，Middle為0時回0；BBwidthChange為與前一筆BBwidth之差，首筆回0
 * BBwidthMod、BBwidthChangeMod為以diviProt保護分母之修正版本，分母為(Middle-opt.subMid)取opt.powMid次方後加opt.plusMid，分子為通道寬度加opt.plusBandWidth，供分母易趨近0之情境(如以指數OHLC計算)使用；分子或分母不是有限數值(如(Middle-opt.subMid)為0而opt.powMid小於0)時BBwidthMod為null，BBwidthChangeMod於當筆或前一筆之BBwidthMod為null時，或兩者之差不是有限數值時為null，首筆仍為0
 * 第一筆對應輸入索引len-1，資料筆數n小於len時該期vs回空陣列
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcBbpb.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time與計算所用之數值欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於下列數值選項出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcBbpb')，未給則用console.warn，預設未給
 * @param {Number|String} [opt.k=2] 輸入布林帶標準差倍數，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設2，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @param {Number|String} [opt.subMid=0] 輸入自middle扣除之數值(去中心化)，有效數字，預設0，非預期之輸入同opt.k
 * @param {Number|String} [opt.plusMid=0] 輸入平移(去中心化後之)mid以遠離0之數值，有效數字，預設0，非預期之輸入同opt.k
 * @param {Number|String} [opt.powMid=1] 輸入對mid絕對值取冪次之次方數，保留原符號，有效數字，預設1，非預期之輸入同opt.k
 * @param {Number|String} [opt.plusBandWidth=0] 輸入偏移bandWidth以穩定BBwidthMod分子之數值，有效數字，預設0，非預期之輸入同opt.k
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,BBpctB,BBwidth,BBwidthChange,BBwidthMod,BBwidthChangeMod}；Middle極小而使商溢位者，BBwidth與BBwidthChange為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 100 },
 *     { time: '2020-01-01T04:00:00', Close: 102 },
 *     { time: '2020-01-01T08:00:00', Close: 101 },
 *     { time: '2020-01-01T12:00:00', Close: 105 },
 * ]
 *
 * calcBbpb(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T08:00:00', BBpctB: 0.5, BBwidth: 0.03233649825454878, BBwidthChange: 0, BBwidthMod: 0.03233649825454878, BBwidthChangeMod: 0 },
 *         //     { time: '2020-01-01T12:00:00', BBpctB: 0.8432032364918327, BBwidth: 0.06622103264405994, BBwidthChange: 0.03388453438951116, BBwidthMod: 0.06622103264405994, BBwidthChangeMod: 0.03388453438951116 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcBbpb = (() => {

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

    //o, 由caBbpbs經getOptReader讀取一次之選項(各為數值, 見其處):
    //  k: 布林帶倍數(預設2倍標準差)
    //  subMid: 先扣 middle 之均值 (去中心化), 預設 0 不扣
    //    原 BBwidth = bandWidth / middle, index OHLC 之 middle=SMA(close) 可 ≈0 或負 (99.5% |mid|<0.001)
    //    公式: mids = middle - subMid
    //          midsp = sign(mids) * |mids|^powMid + plusMid
    //          BBwidthMod = (bandWidth + plusBandWidth) / midsp
    //    此處變數名沿用 Donchian 之 plusMid 系列 (因兩指標分母均為 ohlc 衍生中線, 語意同)
    //  plusMid: 平移 mid (扣均值後) 遠離 0
    //  powMid: 對 mid 之絕對值次方, 保留原符號 (powMid=0.5 為 sqrt)
    //  plusBandWidth: 偏移 bandWidth (=upper-lower, ≥0) 為穩定 BBwidth 分子, 連動微調差分分布
    //caBars, 逐根檢核並取各根之Close與至該根為止Close連續相同之根數(與週期無關, 由各期共用)
    let caBars = (arr) => {

        let kClose = 'Close'

        //n
        let n = size(arr)

        let closes = new Array(n).fill(0)
        let nSames = new Array(n).fill(0) //含該根
        for (let i = 0; i < n; i++) {
            chkBar(arr, i)
            let c = arr[i][kClose]
            chkField(c, i, '.Close')
            closes[i] = c
            nSames[i] = i > 0 && c - closes[i - 1] === 0 ? nSames[i - 1] + 1 : 1
        }

        return { closes, nSames }
    }

    let caBbpb = (arr, len, o, getBars) => {

        let { k, subMid, plusMid, powMid, plusBandWidth } = o

        //n
        let n = size(arr)

        //check
        if (n < len) {
            return []
        }

        let kTime = 'time'

        //closes, nSames, 各根之Close與至該根為止Close連續相同之根數
        let { closes, nSames } = getBars()

        //用running sum維持視窗內的sum與sumSq
        let sumClose = 0
        let sumCloseSq = 0

        //rs
        let rs = []
        let bwPrev = null
        let bwModPrev = null
        for (let i = 0; i < n; i++) {

            let c = closes[i]

            //加入running sum
            sumClose += c
            sumCloseSq += c * c

            //維護視窗大小, 扣掉超出視窗的最舊值
            let idxDrop = i - len
            if (idxDrop >= 0) {
                let cDrop = closes[idxDrop]
                sumClose -= cDrop
                sumCloseSq -= cDrop * cDrop
            }

            //check, 視窗未滿len
            if (i < len - 1) {
                continue
            }

            //Middle Band = SMA(Close, period)
            let middle = sumClose / len

            //StdDev = sqrt(E[X^2] - (E[X])^2)
            let variance = (sumCloseSq / len) - (middle * middle)
            if (variance < 0 || nSames[i] >= len) variance = 0 //避免浮點誤差; 視窗內Close全部相同者標準差為0(滾動和之殘差使其不為0, 其值隨資料之起點而異)
            let sigma = Math.sqrt(variance)

            //Upper / Lower Band
            let upper = middle + k * sigma
            let lower = middle - k * sigma

            //BBpctB = (Close - Lower) / (Upper - Lower)
            let bandWidth = upper - lower
            let BBpctB = bandWidth !== 0 ? (c - lower) / bandWidth : 0.5

            //BBwidth = (Upper - Lower) / Middle
            let BBwidth = middle !== 0 ? bandWidth / middle : 0

            //BBwidthChange = BW - BW_prev
            let BBwidthChange = bwPrev !== null ? BBwidth - bwPrev : 0

            //BBwidthMod = (bandWidth+plusBandWidth) / midsp, 對 index OHLC 之爆炸修正
            //  subMid/plusMid/powMid/plusBandWidth=0 時退化成原版 BBwidth (price 預設用法)
            let mids = middle - subMid
            let midsp = Math.sign(mids) * Math.abs(mids) ** powMid
            let midspp = midsp + plusMid
            let bandWidthp = bandWidth + plusBandWidth
            let BBwidthMod = diviProt(bandWidthp, midspp)

            //BBwidthChangeMod = BBwidthMod - BBwidthMod_prev (用 Mod ratio 之差分, 同源穩定)
            //  首筆回0; 當筆或前一筆之BBwidthMod為null(分子或分母不是有限數值)者無從相減, 為null(null於相減時會當成0)
            let BBwidthChangeMod = 0
            if (bwPrev !== null) {
                BBwidthChangeMod = BBwidthMod !== null && bwModPrev !== null ? BBwidthMod - bwModPrev : null
            }

            //r
            let r = {
                time: arr[i][kTime],
                BBpctB,
                BBwidth,
                BBwidthChange,
                BBwidthMod,
                BBwidthChangeMod,
            }

            //check, 中線極小而商溢位者, 及兩筆極大之BBwidthMod相減而溢位者為null(BBwidthChangeMod為null者於加總時當成0, 不影響判斷)
            if (!Number.isFinite(BBpctB + BBwidth + BBwidthChange + BBwidthChangeMod)) {
                finRow(r)
            }

            //push
            rs.push(r)

            bwPrev = BBwidth
            bwModPrev = BBwidthMod

        }
        // console.log('rs', rs)

        return rs
    }

    let caBbpbs = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcBbpb', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE_INT)

        //o, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
        let isNum = (v) => isenum(v)
        let o = {
            k: Number(rd('k', 2, isNum, 'a valid number', '2')),
            subMid: Number(rd('subMid', 0, isNum, 'a valid number', '0')),
            plusMid: Number(rd('plusMid', 0, isNum, 'a valid number', '0')),
            powMid: Number(rd('powMid', 1, isNum, 'a valid number', '1')),
            plusBandWidth: Number(rd('plusBandWidth', 0, isNum, 'a valid number', '0')),
        }

        //getBars, 第一個筆數足夠之期別始計算, 只計算一次
        let getBars = once(() => caBars(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caBbpb
            let rs = caBbpb(arr, len, o, getBars)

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

    let calcBbpb = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caBbpbs
        let rs = caBbpbs(arr, opt)

        return rs
    }

    return calcBbpb
})()


export default calcBbpb
