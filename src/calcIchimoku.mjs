import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import diviProt from './diviProt.mjs'
import { resolvePeriodsBy, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'


/**
 * 計算各週期之一目均衡表Ichimoku Cloud(Ichimoku Kinko Hyo)
 *
 * 三層lookback依經典9:26:52比例縮放，各期(period)對應之kp設定為{tenkan,kijun,senkouB}三參數配對(單位皆為根數，任何每根時長下不變)，
 * period標籤為senkouB(最長lookback)根數×每根時長(每根4hr時即下表之天數)，僅保留4day~30day四期(短於4day時tenkan會<4而失去意義)：
 *   '4day':  { tenkan: 4,  kijun: 12, senkouB: 24 }
 *   '7day':  { tenkan: 7,  kijun: 21, senkouB: 42 }
 *   '15day': { tenkan: 16, kijun: 45, senkouB: 90 }
 *   '30day': { tenkan: 31, kijun: 90, senkouB: 180 }
 * Tenkan=(視窗內最高High+最低Low)/2(視窗為最近tenkan根)，Kijun同理(視窗為最近kijun根)
 * SenkouA[i]=(Tenkan[i-kijun]+Kijun[i-kijun])/2，SenkouB[i]=(i-kijun期回看senkouB根之最高High+最低Low)/2
 * cloudTop=max(SenkouA,SenkouB)，cloudBot=min(SenkouA,SenkouB)，cloudMid=(cloudTop+cloudBot)/2
 * 第1筆對應輸入索引startIdx=kijun+max(tenkan,kijun,senkouB)-1(SenkouA與SenkouB皆取自kijun根前，該處須已有tenkan、kijun、senkouB三個視窗之值)，資料筆數不足startIdx+1時，該期vs為空陣列
 * 不輸出Chikou(遲行線)，因其原版定義為Close[i+26]之look-ahead資料，回測不可用
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcIchimoku.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、High、Low、Close欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、null、undefined、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`，i為該根之索引)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，某期資料根數不足startIdx+1時該期不讀任何欄位。掃描次序(每期依週期表之次序)：先自第0根起逐根依High、Low之次序檢核全部根，全部通過後才依索引檢核輸出根(自startIdx起)之Close
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'(僅供介面一致性，本函式實際計算取用High/Low/Close)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為{ tenkan, kijun, senkouB }參數物件(三者皆為至少1之整數根數，數字字串轉為數值，不可缺)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、值為正整數、參數物件缺任一欄、任一根數欄給了而非正整數)即reject `invalid opt.kp: must be an object of { tenkan, kijun, senkouB } with positive integers`
 * @param {Boolean} [opt.debug=false] 輸入是否於下列數值選項出現非預期輸入(視為未給、改用預設)時輸出警告布林值，須恰為true才生效，警告為固定詞彙、不含傳入之值，同一個鍵每個行程只警告一次，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫(fn為'w-data-trade calcIchimoku')，未給則用console.warn，預設未給
 * @param {Number|String} [opt.plusClose=0] 輸入偏移Close之量，三個Mod欄之分母皆為Close+opt.plusClose，cloudDistMod之分子亦含之(cloudDistMod=((Close+opt.plusClose)-(cloudMid+opt.plusCloudMid))÷(Close+opt.plusClose))，須為有效數字(有限數值或數字字串，數字字串轉為數值使用)，預設0，非預期之輸入(含NaN、Infinity、非數字字串、布林、物件)視為未給而改用預設
 * @param {Number|String} [opt.plusCloudMid=0] 輸入偏移cloudMid之量，只加於cloudDistMod之分子(見opt.plusClose之式；與opt.plusClose同值時分子為Close-cloudMid)，有效數字，預設0，非預期之輸入同opt.plusClose
 * @param {Number|String} [opt.plusBandWidth=0] 輸入偏移cloudTop-cloudBot(bandWidth)之量，cloudThickMod=(bandWidth+opt.plusBandWidth)÷(Close+opt.plusClose)，有效數字，預設0，非預期之輸入同opt.plusClose
 * @param {Number|String} [opt.plusTenkans=0] 輸入偏移Tenkan之量，只加於Tenkan、不加於Kijun：tkDiffMod=(Tenkan+opt.plusTenkans-Kijun)÷(Close+opt.plusClose)，故其作用為平移分子(Tenkan等於Kijun時tkDiffMod為opt.plusTenkans÷(Close+opt.plusClose)而不為0)，有效數字，預設0，非預期之輸入同opt.plusClose
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,cloudDist,cloudThick,tkDiff,cloudDistMod,cloudThickMod,tkDiffMod}；Close極小而使商溢位者cloudDist、cloudThick、tkDiff為null，三個Mod欄之商溢位者亦為null
 * @example
 *
 * //最短之4day期需24根senkouB且再回看kijun根，故至少需36根K線，此處給40根
 * let arr = []
 * for (let i = 0; i < 40; i++) {
 *     let c = 100 + Math.sin(i * 0.7) * 5 + Math.cos(i * 0.31) * 3
 *     arr.push({
 *         time: new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19),
 *         High: c + 1,
 *         Low: c - 1,
 *         Close: c,
 *     })
 * }
 *
 * calcIchimoku(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs.map((v) => `${v.period}(len=${v.len}): ${v.vs.length} 筆`))
 *         // => [
 *         //   '4day(len=24): 5 筆',
 *         //   '7day(len=42): 0 筆',
 *         //   '15day(len=90): 0 筆',
 *         //   '30day(len=180): 0 筆'
 *         // ]
 *
 *         let p4day = rs.find((v) => v.period === '4day')
 *         console.log(p4day.vs[p4day.vs.length - 1])
 *         // => {
 *         //   time: '2020-01-07T12:00:00',
 *         //   cloudDist: 0.06339165670785038,
 *         //   cloudThick: 0.011928239637035617,
 *         //   tkDiff: 0.034558548904317685,
 *         //   cloudDistMod: 0.06339165670785038,
 *         //   cloudThickMod: 0.011928239637035617,
 *         //   tkDiffMod: 0.034558548904317685
 *         // }
 *     })
 *
 */
let calcIchimoku = (() => {

    //Ichimoku Cloud (一目均衡表)
    //
    //三層 lookback 嚴格按原版 Ichimoku 9 : 26 : 52 比例
    //period label = SenkouB (最長 lookback) 根數 × 每根時長 (內建表以每根4hr寫定: SenkouB = 標籤天數 × 6 根; 給 opt.intervalSec 時依 SenkouB × 每根秒數換算)
    //
    //Tenkan  = round(SenkouB × 9 / 52)   (短期動能線)
    //Kijun   = SenkouB / 2                (中期趨勢線)
    //SenkouB = 4hr標籤之天數 × 6 根      (最長 lookback, 雲頂/底候選之一)
    //
    //僅保留 SenkouB 24~180 根 (4hr標籤 4day~30day), 更短時 Tenkan 會 < 4 根失意義 (e.g. SenkouB 6 根對應 Tenkan=1)
    //
    //keyOut:
    //  cloudDist  = (Close - cloudMid) / Close   (Close 相對 cloud 中心偏離 %, 正=多/負=空)
    //  cloudThick = (cloudTop - cloudBot) / Close (雲厚 ratio, 支撐/壓力強度)
    //  tkDiff     = (Tenkan - Kijun) / Close      (TK 動能差 ratio)
    //
    //註: cloudDist 不用 (Close - cloudBot) / bandWidth (=「在雲內 0~1 位置」), 因 Kumo Twist
    //    瞬間 bandWidth ≈ 0 會讓比值極端化 (實測 raw std=134, min/max 達 ±10000+).
    //    改用 cloudMid 標準化的偏離 % 永遠穩定.
    //
    //Chikou (遲行線) 不存: 原版是 Close[i+26] 為 look-ahead, 回測不可用; [d13 處理為 chikou[i]=Close[i]] 失意義
    let KP = { //內建週期表(值為根數; 標籤以每根4hr寫定: '12hr'=3根、'1day'=6根), 實際週期表由resolvePeriods依opt.intervalSec(根數不變、標籤換算)或opt.kp決定
        '4day': { tenkan: 4, kijun: 12, senkouB: 24 },
        '7day': { tenkan: 7, kijun: 21, senkouB: 42 },
        '15day': { tenkan: 16, kijun: 45, senkouB: 90 },
        '30day': { tenkan: 31, kijun: 90, senkouB: 180 },
    }

    //KP_RULE, opt.kp之訊息與值之限制: 各期須為{ tenkan, kijun, senkouB }參數物件(chkKp已保證給了之三欄為至少1之整數並將數字字串轉為數值, 故缺欄者之值為undefined、正整數之值亦然)
    let KP_RULE = { desc: 'an object of { tenkan, kijun, senkouB } with positive integers', ok: (cfg) => Number.isInteger(cfg.tenkan) && Number.isInteger(cfg.kijun) && Number.isInteger(cfg.senkouB) }


    //hhll: 取得 arr[startIdx..endIdx] (inclusive) 之 (max High + min Low) / 2
    let hhll = (arr, startIdx, endIdx, kHigh, kLow) => {
        let hi = -Infinity
        let lo = Infinity
        for (let j = startIdx; j <= endIdx; j++) {
            let h = arr[j][kHigh]
            let l = arr[j][kLow]
            if (h > hi) {
                hi = h
            }
            if (l < lo) {
                lo = l
            }
        }
        return (hi + lo) / 2
    }


    //chkHLs, 逐根檢核全部根之High、Low須為有限數值(與週期無關, 由各期共用)
    let chkHLs = (arr) => {
        let kHigh = 'High'
        let kLow = 'Low'
        let n = size(arr)
        for (let j = 0; j < n; j++) {
            chkBar(arr, j)
            chkField(arr[j][kHigh], j, '.High')
            chkField(arr[j][kLow], j, '.Low')
        }
    }


    //o, 由caIchimokus經getOptReader讀取一次之選項(各為數值, 見其處):
    //  plusClose: 偏移 close 為穩定分母 (cp = c + plusClose)
    //  plusCloudMid: 偏移 cloudMid 為穩定 cloudDist 分子
    //    cloudDistMod = (cp - cloudMidp) / cp = ((c-cloudMid) + (plusClose-plusCloudMid)) / cp
    //    當 plusCloudMid = plusClose 時, 分子恢復原始 (c - cloudMid), 中心回到 0 而非 1
    //  plusBandWidth: 偏移 bandWidth 為穩定 cloudThick 分子 (bandWidth 本身 ≥0, 故只加不減)
    //  plusTenkans: 只加於 Tenkan, tkDiffMod = (Tenkan + plusTenkans - Kijun) / (Close + plusClose)
    //    作用為平移分子: 分子之正負以 Tenkan - Kijun 與 -plusTenkans 之大小決定, 與 tkDiff 之正負可不同
    let caIchimoku = (arr, tenkan, kijun, senkouB, o, chkOnce) => {

        let { plusClose, plusCloudMid, plusBandWidth, plusTenkans } = o

        //n
        let n = size(arr)

        //startIdx: 第一個能算出全部 4 線之 index(其後各根皆有值)
        //  Tenkan/Kijun 直接算: i 至少 tenkan-1、kijun-1
        //  SenkouA: 需 i-kijun 之 Tenkan/Kijun 都已存在 → i 至少 kijun + max(tenkan, kijun) - 1
        //  SenkouB: 需 i-kijun 期回看 senkouB 根 → i 至少 kijun + senkouB - 1
        let startIdx = kijun + Math.max(tenkan, kijun, senkouB) - 1
        if (n < startIdx + 1) {
            return []
        }

        let kTime = 'time'
        let kHigh = 'High'
        let kLow = 'Low'
        let kClose = 'Close'

        //check, 全部根之High、Low須為有限數值(先於滑動窗之取極值, 以免非數值或非有限值混入各線)
        chkOnce()

        //先 forward 算 Tenkan, Kijun 全序列
        let tenkans = new Array(n).fill(null)
        let kijuns = new Array(n).fill(null)
        for (let i = 0; i < n; i++) {
            if (i >= tenkan - 1) {
                tenkans[i] = hhll(arr, i - tenkan + 1, i, kHigh, kLow)
            }
            if (i >= kijun - 1) {
                kijuns[i] = hhll(arr, i - kijun + 1, i, kHigh, kLow)
            }
        }

        //再 forward 算 SenkouA, SenkouB (含 forward shift: 用 i-kijun 期前的值前置到當下 i)
        //SenkouA[i] = (Tenkan[i-kijun] + Kijun[i-kijun]) / 2
        //SenkouB[i] = hhll(High/Low, i-kijun-senkouB+1, i-kijun)
        let senkouAs = new Array(n).fill(null)
        let senkouBs = new Array(n).fill(null)
        for (let i = 0; i < n; i++) {
            let srcIdx = i - kijun
            if (srcIdx < 0) {
                continue
            }
            let t = tenkans[srcIdx]
            let k = kijuns[srcIdx]
            if (t !== null && k !== null) {
                senkouAs[i] = (t + k) / 2
            }
            if (srcIdx >= senkouB - 1) {
                senkouBs[i] = hhll(arr, srcIdx - senkouB + 1, srcIdx, kHigh, kLow)
            }
        }

        //rs
        let rs = []
        for (let i = startIdx; i < n; i++) {
            let t = tenkans[i]
            let k = kijuns[i]
            let sa = senkouAs[i]
            let sb = senkouBs[i]
            let c = arr[i][kClose]

            //check
            chkField(c, i, '.Close')

            //cloud 上下邊界
            let cloudTop = Math.max(sa, sb)
            let cloudBot = Math.min(sa, sb)
            let cloudMid = (cloudTop + cloudBot) / 2
            let bandWidth = cloudTop - cloudBot

            //cloudDist: Close 相對 cloudMid 偏離 % (正=多頭/負=空頭, 永遠穩定不爆炸)
            let cloudDist = c !== 0 ? (c - cloudMid) / c : 0

            //cloudThick: 雲厚相對 Close 之比例 (支撐/壓力強度)
            let cloudThick = c !== 0 ? bandWidth / c : 0

            //tkDiff: Tenkan vs Kijun 動能差 (TK Cross 連續版)
            let tkDiff = c !== 0 ? (t - k) / c : 0

            //*Mod = 對 close 加 plusClose 為穩定分母, 對 index OHLC (close 可 ≈0 或負) 修正除法爆炸
            //  plusClose=0 時退化成原版 (price 預設用法)
            //  plusClose>0 時把 close 偏移正方向, 解決 close ≈ 0 之 outlier
            //  diviProt 額外保護: |分母| < 0.00001 時 floor 至 ±0.00001 (保留 sign)
            let cp = c + plusClose
            let cloudMidp = cloudMid + plusCloudMid
            let bandWidthp = bandWidth + plusBandWidth
            let tenkansp = t + plusTenkans
            let cloudDistMod = diviProt(cp - cloudMidp, cp)
            let cloudThickMod = diviProt(bandWidthp, cp)
            let tkDiffMod = diviProt(tenkansp - k, cp)

            rs.push({
                time: arr[i][kTime],
                cloudDist: finOrNull(cloudDist), //Close極小而商溢位者為null, 下二欄同
                cloudThick: finOrNull(cloudThick),
                tkDiff: finOrNull(tkDiff),
                cloudDistMod,
                cloudThickMod,
                tkDiffMod,
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caIchimokus = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        //rd, opt之讀取器(opt之每個鍵單次呼叫只取一次: resolvePeriods之opt.intervalSec、opt.kp與本函數之選項共用同一個, opt.debug與opt.funLog只讀一次)
        let rd = getOptReader('w-data-trade calcIchimoku', opt)
        let kp = resolvePeriodsBy(KP, opt, rd, KP_RULE)

        //o, opt各鍵經getOptReader讀取一次(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
        let isNum = (v) => isenum(v)
        let o = {
            plusClose: Number(rd('plusClose', 0, isNum, 'a valid number', '0')),
            plusCloudMid: Number(rd('plusCloudMid', 0, isNum, 'a valid number', '0')),
            plusBandWidth: Number(rd('plusBandWidth', 0, isNum, 'a valid number', '0')),
            plusTenkans: Number(rd('plusTenkans', 0, isNum, 'a valid number', '0')),
        }

        //chkOnce, 第一個筆數足夠之期別始檢核, 只檢核一次
        let chkOnce = once(() => chkHLs(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (cfg, period) => {

            //caIchimoku
            let rs = caIchimoku(arr, cfg.tenkan, cfg.kijun, cfg.senkouB, o, chkOnce)

            //push (用 senkouB 當 period 的代表 length, 對應最長 lookback)
            rrs.push({
                period,
                len: cfg.senkouB,
                vs: rs,
            })
            // console.log('rrs', rrs)

        })

        return rrs
    }

    let calcIchimoku = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,"High":7225.62,"Low":7145.01,"Close":7173.32,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caIchimokus
        let rs = caIchimokus(arr, opt)

        return rs
    }

    return calcIchimoku
})()


export default calcIchimoku
