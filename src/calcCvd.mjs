import size from 'lodash-es/size.js'
import once from 'lodash-es/once.js'
import { resolvePeriodsBy, KP_RULE_INT, eachPeriod } from './resolvePeriods.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'
import finOrNull from './finOrNull.mjs'
import sumRange from './sumRange.mjs'


/**
 * 計算各週期之CVD(Cumulative Volume Delta，累積量能差)
 *
 * delta(i)=(2*TakerBuyBaseAssetVolume(i)-Volumn(i))/Volumn(i)，Volumn(i)小於等於0時delta回0
 * cvd為視窗[i-len+1,i]內delta加總後除以√len之歸一化累積值，自輸入索引len-1起可算
 * cvdSlope=(cvd(i)-cvd(i-3))/3，固定回看3根(根數，與內建表最短期同根數；每根4hr時為12hr)以呈現累積動能之變化速度
 * 各期第1筆對應輸入索引len+2(cvdSlope須回看3根)，資料筆數n小於len+3時該期vs回空陣列
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcCvd.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time、Volumn、TakerBuyBaseAssetVolume欄位；計算所讀之欄位值須為有限數值(NaN、±Infinity、數字字串、缺漏等皆reject `invalid arr[i].<欄位>: must be a finite number`)且絕對值不大於1e100(超過者reject `invalid arr[i].<欄位>: must be a number with an absolute value of at most 1e100`)，元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，不讀到之根不檢核
 * @param {String} key 輸入計算所用數值欄位名稱字串，本指標固定讀取Volumn/TakerBuyBaseAssetVolume欄位，key目前未被使用，僅為與其他指標介面一致而保留
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)reject `invalid opt: must be a readable object`，除下列週期換算相關鍵外本指標無其他可用設定鍵
 * @param {Number|String} [opt.intervalSec=14400] 輸入每根K線之秒數，60之正整數倍且至多31536000(數值或數字字串)，各期根數不變(根數為本)，期別標籤為根數×每根秒數之時間跨度(例：每根1day時3根之期為'3day')，預設14400(每根4hr，標籤與根數皆同內建表)，無效時reject
 * @param {Object} [opt.kp] 輸入直接採用之週期表物件，鍵為週期標籤，值為正整數根數(至少為1之整數，數字字串轉為數值)，給予時不換算，未給(undefined、null)採內建週期表，給了而無效(非一般物件、空物件、任一期之值非正整數，含參數物件如{ len: 14 })即reject `invalid opt.kp: must be an object of positive integers`
 * @returns {Promise} 回傳Promise，resolve為各期結果陣列，各元素為{period,len,vs}，vs內各元素為{time,cvd,cvdSlope}；TakerBuyBaseAssetVolume大於Volumn(互相矛盾)而使delta溢位者，視窗含該根之cvd與回看到之cvdSlope為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Volumn: 1000, TakerBuyBaseAssetVolume: 600 },
 *     { time: '2020-01-01T04:00:00', Volumn: 1200, TakerBuyBaseAssetVolume: 500 },
 *     { time: '2020-01-01T08:00:00', Volumn: 900, TakerBuyBaseAssetVolume: 400 },
 *     { time: '2020-01-01T12:00:00', Volumn: 1100, TakerBuyBaseAssetVolume: 700 },
 *     { time: '2020-01-01T16:00:00', Volumn: 1300, TakerBuyBaseAssetVolume: 800 },
 *     { time: '2020-01-01T20:00:00', Volumn: 1000, TakerBuyBaseAssetVolume: 450 },
 *     { time: '2020-01-02T00:00:00', Volumn: 1050, TakerBuyBaseAssetVolume: 600 },
 * ]
 *
 * calcCvd(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: '12hr',
 *         //   len: 3,
 *         //   vs: [
 *         //     { time: '2020-01-01T20:00:00', cvd: 0.23295881491077913, cvdSlope: 0.09262127861591667 },
 *         //     { time: '2020-01-02T00:00:00', cvd: 0.15797826047056798, cvdSlope: 0.053631390307006886 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcCvd = (() => {

    //Rolling CVD 各 period 對應 len (根數; 標籤以每根4hr寫定)
    //len = rolling 累積期數 (n 根; 每根4hr時為 n × 4hr)
    //cvd        = Σ deltaNorm[j], j ∈ [i-len+1, i]   (rolling 累積主動買賣淨壓)
    //cvdSlope   = (cvd[i] - cvd[i-slopeN]) / slopeN  (累積動能斜率)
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

    //slope 回看根數: 固定 3 根(根數為本, 每根4hr時為12hr), 與 cvd 形成 fast/slow 對比
    //cvd 反映「累積位置」, cvdSlope 反映「最近 3 根之變化速度」(每根4hr時為12hr), 兩者組合給 DE 完整訂單流動能視角
    let SLOPE_N = 3

    //caDeltas, 逐根檢核並計算各根之deltaNorm(與週期無關, 由各期共用)
    let caDeltas = (arr) => {

        let kVolumn = 'Volumn'
        let kTakerBuy = 'TakerBuyBaseAssetVolume'

        //n
        let n = size(arr)

        //計算各根 deltaNorm = (2*TakerBuy - Volume) / Volume; vol=0 時 delta=0 (d12 行為)
        //不沿用既有 vbs 的 dv 防呆 (vol=0 時塞 0.00001 會讓 delta 爆炸 outlier 拉大 std, 破壞 z-score)
        let deltas = new Array(n).fill(0)
        for (let i = 0; i < n; i++) {
            chkBar(arr, i)
            let vol = arr[i][kVolumn]
            let tb = arr[i][kTakerBuy]

            //check
            chkField(vol, i, '.Volumn')
            chkField(tb, i, '.TakerBuyBaseAssetVolume')

            if (vol > 0) {
                deltas[i] = (2 * tb - vol) / vol
            }
            //else: deltas[i] = 0 (vol=0 不貢獻, 避免 outlier)
        }

        return deltas
    }

    let caCvd = (arr, len, getDeltas) => {

        //n
        let n = size(arr)

        //check, 需 len + SLOPE_N 根: 前 len 根供初始 cvd 累加, 再 SLOPE_N 根供 slope 計算
        if (n < len + SLOPE_N) {
            return []
        }

        let kTime = 'time'

        //deltas, 各根之deltaNorm
        let deltas = getDeltas()

        //rolling sum 維護視窗 cvd, 並做 /√len 歸一化
        //
        //【為何 /√len】純 sum 的 std ∝ N^p (實測 p≈0.68, vdr 有自相關), 不同 period z-score 後子集 std 差 16 倍
        //  DE 搜門檻 ±1 在短 N 抓不到、長 N 太鬆.
        //  /√len 是「累積 sum」與「平均 average」的 sweet spot:
        //    - 保留累積精神 (不變 average, 否則跟既有 vdr_maNorm 重複)
        //    - 部分歸一化 (跨 period 子集 std 差距由 16 倍 → ~2 倍)
        //  cvd_norm = (Σ delta) / √len
        //
        //視窗 [i-len+1, i], 第一個 cvd 對應 index = len-1
        let cvds = new Array(n).fill(null)
        let sqrtLen = Math.sqrt(len)
        let sumDelta = 0
        for (let i = 0; i < len; i++) {
            sumDelta += deltas[i]
        }
        cvds[len - 1] = sumDelta / sqrtLen

        for (let i = len; i < n; i++) {
            //視窗滑動: 排掉 i-len, 加上 i
            sumDelta = sumDelta - deltas[i - len] + deltas[i]
            if (!Number.isFinite(sumDelta)) { //溢位後減去舊值不能復原, 改由視窗內重加
                sumDelta = sumRange(deltas, i - len + 1, i)
            }
            cvds[i] = sumDelta / sqrtLen
        }

        //計算 slope, 起始 index = len-1+SLOPE_N (cvd 已 ready 且有 slopeN 個歷史)
        let rs = []
        let startIdx = len - 1 + SLOPE_N
        for (let i = startIdx; i < n; i++) {
            let cvd = cvds[i]
            let cvdPrev = cvds[i - SLOPE_N]
            let cvdSlope = (cvd - cvdPrev) / SLOPE_N

            rs.push({
                time: arr[i][kTime],
                cvd: finOrNull(cvd), //主動買量超過總量且總量極小(互相矛盾之資料)而溢位者為null
                cvdSlope: finOrNull(cvdSlope),
            })
        }
        // console.log('rs', rs)

        return rs
    }

    let caCvds = (arr, opt = {}) => {

        //kp, 週期表(resolvePeriods: opt.intervalSec根數不變、標籤依根數×每根時長換算, 未給時同內建表; opt.kp直接採用)
        let kp = resolvePeriodsBy(KP, opt, null, KP_RULE_INT)

        //getDeltas, 第一個筆數足夠之期別始計算, 只計算一次
        let getDeltas = once(() => caDeltas(arr))

        //rrs
        let rrs = []
        eachPeriod(kp, (len, period) => {

            //caCvd
            let rs = caCvd(arr, len, getDeltas)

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

    let calcCvd = async(arr, key, opt = {}) => {
        // arr = [
        //   {"time":"2020-01-01T00:00:00","Open":7195,...,"Volumn":4657.972543,...,"TakerBuyBaseAssetVolume":2161.591103,...},
        //   ...
        // ]

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //caCvds
        let rs = caCvds(arr, opt)

        return rs
    }

    return calcCvd
})()


export default calcCvd
