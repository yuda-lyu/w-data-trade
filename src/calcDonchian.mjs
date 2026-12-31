import size from 'lodash-es/size.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finRow from './finRow.mjs'


/**
 * 計算各週期之唐奇安通道DC(Donchian Channel)
 *
 * 各週期len為該期涵蓋之K線根數(根數為本，任何每根時長下不變；期別標籤為根數×每根時長，每根4hr時'1day'即6根)，資料筆數不足該期len時，該期vs為空陣列
 * opt.excludeCurrent=false(預設)時，視窗為[i-len+1,i]含當前根，第1筆對應輸入之第len根(index len-1)；
 * 為true時視窗為[i-len,i-1]不含當前根，第1筆對應輸入之第len+1根(index len)
 * 其後皆逐根對齊至最後一根
 * dcWidthMod之分子或分母不是有限數值(如(mid-opt.subMid)為0而opt.powMid小於0)時為null，dcWidthChangeMod於當筆或前一筆之dcWidthMod為null時，或兩者之差不是有限數值時為null，首筆仍為0
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcDonchian.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'(僅供介面一致性，本函式實際計算取用High/Low/Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於下列選項出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcDonchian')，未給則用console.warn，預設未給
 * @param {Boolean} [opt.excludeCurrent=false] 輸入視窗是否排除當前根之布林值，預設false，預設含當前根；只收true與false(不收1、0、'true'、'y'等)，非預期之輸入視為未給而改用預設
 * @param {Number|String} [opt.subMid=0] 輸入計算dcWidthMod前，mid去中心化之扣除量，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設0，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @param {Number|String} [opt.plusMid=0] 輸入mid去中心化後之平移量，避免mid趨近0時比值爆炸，有效數字，預設0，非預期之輸入同opt.subMid
 * @param {Number|String} [opt.powMid=1] 輸入mid絕對值之次方數(保留原符號)，有效數字，預設1，非預期之輸入同opt.subMid
 * @param {Number|String} [opt.plusBandWidth=0] 輸入bandWidth之偏移量，用於穩定dcWidthMod分子，有效數字，預設0，非預期之輸入同opt.subMid
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,dcPctB,dcWidth,dcWidthChange,dcWidthMod,dcWidthChangeMod}；opt.excludeCurrent為true而通道極窄使商溢位者dcPctB為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Open: 101, High: 101.5, Low: 100.5, Close: 101 },
 *     { time: '2020-01-01T04:00:00', Open: 101, High: 105.17, Low: 99.28, Close: 103.45 },
 *     { time: '2020-01-01T08:00:00', Open: 103.45, High: 108.74, Low: 101.35, Close: 106.64 },
 * ]
 *
 * calcDonchian(arr, 'Close')
 *     .then((rs) => {
 *         let r = rs.find((v) => v.period === '12hr')
 *         console.log(r.vs)
 *         // => [
 *         //   {
 *         //     time: '2020-01-01T08:00:00',
 *         //     dcPctB: 0.7780126849894297,
 *         //     dcWidth: 0.09095279300067297,
 *         //     dcWidthChange: 0,
 *         //     dcWidthMod: 0.09095279300067297,
 *         //     dcWidthChangeMod: 0
 *         //   }
 *         // ]
 *     })
 *
 */
let calcDonchian = (() => {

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

    //o, 由caDonchians經getOptReader讀取一次之選項(excludeCurrent為布林, 其餘為數值, 見其處):
    //  excludeCurrent, 視窗是否排除當前根
    //    false: 視窗含當前根 (適合做 pctB 位置判斷, 對齊 BBpctB 行為)
    //    true:  視窗不含當前根 (適合做突破信號, 不會永遠成立; 對齊 d14 methodVolumeBreakout 用法)
    //  subMid: 先扣 mid 之均值 (去中心化), 預設 0 不扣
    //    目的: 原始 mid 偏負 (mean≈-3.4e-4, 69% 負/31% 正), 先扣均值讓正負樣本接近平衡 (47/53)
    //    之後 pow 變換 + plusMid 平移效果更可控
    //  plusMid: 平移 mid (扣均值後) 遠離 0, 對 mid≈0 之大宗樣本生效
    //    原 dcWidth = bandWidth / mid, index OHLC 之 mid 可 ≈0 或負 → ratio 爆
    //    命名 plusMid (非 plusClose) 因 mid 是 H/L 之 mid, 跟 close 不同來源
    //  powMid: 對 mid 之絕對值次方, 保留原符號之非線性變換
    //    powMid<1 對小值有擴大效果 (例: |x|=0.0001 開根號變 0.01)
    //    powMid=1 退化成線性
    //    powMid>1 對大值有擴大效果, 小值被壓更小
    //  plusBandWidth: 偏移 bandWidth (=upper-lower, ≥0) 為穩定 dcWidth 分子
    //    目的: 連動改善 dcWidthChangeMod (差分後分布過度擠 0 的問題)
    //    bandWidth 本身 ≥0, 故只加不減
    let caDonchian = (arr, len, o) => {

        let { excludeCurrent, subMid, plusMid, powMid, plusBandWidth } = o

        //n
        let n = size(arr)

        //check
        if (n < len) {
            return []
        }

        let kTime = 'time'
        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //iStart: 第一個能算出值的 index
        //含當前根: 需 [0, len-1] 共 len 根 → iStart = len-1
        //不含當前根: 需 [0, len-1] 為視窗, 當前根 = len → iStart = len
        let iStart = excludeCurrent ? len : len - 1

        //rs
        let rs = []
        let widthPrev = null
        let widthModPrev = null

        //hs, ls: 已讀取並檢核之High、Low; 各根於進入視窗時讀一次、檢一次(視窗起點自0起且逐根前移, 首個不合之根與欄位同逐窗檢核), 視窗掃描即用所檢之值
        let hs = []
        let ls = []

        for (let i = iStart; i < n; i++) {

            //視窗範圍 [winStart, winEnd] inclusive
            let winEnd
            let winStart
            if (excludeCurrent) {
                winEnd = i - 1
                winStart = i - len
            }
            else {
                winEnd = i
                winStart = i - len + 1
            }

            //讀取並檢核新進入視窗之根
            for (let j = hs.length; j <= winEnd; j++) {
                chkBar(arr, j)
                let h = arr[j][kHigh]
                let l = arr[j][kLow]

                //check
                chkField(h, j, '.High')
                chkField(l, j, '.Low')

                hs.push(h)
                ls.push(l)
            }

            //掃 max(High) / min(Low)
            let upper = -Infinity
            let lower = Infinity
            for (let j = winStart; j <= winEnd; j++) {
                let h = hs[j]
                let l = ls[j]

                if (h > upper) {
                    upper = h
                }
                if (l < lower) {
                    lower = l
                }
            }

            //c
            chkBar(arr, i) //視窗不含當根時, 當根尚未經上列之檢核
            let c = arr[i][kClose]

            //check
            chkField(c, i, '.Close')

            //mid, bandWidth
            let mid = (upper + lower) / 2
            let bandWidth = upper - lower

            //dcPctB = (Close - Lower) / (Upper - Lower), 0~1 (excludeCurrent=true 時可能 <0 或 >1)
            let dcPctB = bandWidth !== 0 ? (c - lower) / bandWidth : 0.5

            //dcWidth = (Upper - Lower) / Mid, 通道寬度 ratio (類比 BBwidth)
            let dcWidth = mid !== 0 ? bandWidth / mid : 0

            //dcWidthChange = dcWidth - dcWidth_prev
            let dcWidthChange = widthPrev !== null ? dcWidth - widthPrev : 0

            //dcWidthMod = (bandWidth+plusBandWidth) / (mid+plusMid), 對 index OHLC 之爆炸修正
            //  plusMid/plusBandWidth=0 時退化成原版 dcWidth (price 預設用法)
            //  plusBandWidth 在分子, plusMid 在分母, 兩者分別調控中心位置與分母穩定度
            let mids = mid - subMid
            let midsp = Math.sign(mids) * Math.abs(mids) ** powMid
            let midspp = midsp + plusMid
            let bandWidthp = bandWidth + plusBandWidth
            let dcWidthMod = diviProt(bandWidthp, midspp)

            //dcWidthChangeMod = dcWidthMod - dcWidthMod_prev (用 Mod ratio 之差分, 同源穩定)
            //  首筆回0; 當筆或前一筆之dcWidthMod為null(分子或分母不是有限數值)者無從相減, 為null(null於相減時會當成0)
            let dcWidthChangeMod = 0
            if (widthPrev !== null) {
                dcWidthChangeMod = dcWidthMod !== null && widthModPrev !== null ? dcWidthMod - widthModPrev : null
            }

            //r
            let r = {
                time: arr[i][kTime],
                dcPctB,
                dcWidth,
                dcWidthChange,
                dcWidthMod,
                dcWidthChangeMod,
            }

            //check, 視窗不含當根而通道極窄時dcPctB可溢位, 兩筆極大之dcWidthMod相減亦可溢位, 為null(dcWidthChangeMod為null者於加總時當成0, 不影響判斷)
            if (!Number.isFinite(dcPctB + dcWidthChangeMod)) {
                finRow(r)
            }

            //push
            rs.push(r)

            widthPrev = dcWidth
            widthModPrev = dcWidthMod

        }
        // console.log('rs', rs)

        return rs
    }

    let caDonchians = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcDonchian', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE_INT)

        //o, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用, 布林只收true與false
        let isNum = (v) => isenum(v)
        let o = {
            excludeCurrent: rd('excludeCurrent', false, (v) => typeof v === 'boolean', 'a boolean', 'false'),
            subMid: Number(rd('subMid', 0, isNum, 'a valid number', '0')),
            plusMid: Number(rd('plusMid', 0, isNum, 'a valid number', '0')),
            powMid: Number(rd('powMid', 1, isNum, 'a valid number', '1')),
            plusBandWidth: Number(rd('plusBandWidth', 0, isNum, 'a valid number', '0')),
        }

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caDonchian
            let rs = caDonchian(arr, len, o)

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

    let calcDonchian = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   {"time":"2020-01-01T04:00:00","Open":7173.75,"High":7208.41,"Low":7165.1,"Close":7195.23,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caDonchians
        let rs = caDonchians(arr, opt)

        return rs
    }

    return calcDonchian
})()


export default calcDonchian
