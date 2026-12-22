import size from 'lodash-es/size.js'
import meanBy from 'lodash-es/meanBy.js'
import iseint from 'wsemi/src/iseint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import chkArr from './chkArr.mjs'
import NORM_BASES from './normBases.mjs'


/**
 * 計算指數移動平均EMA(Exponential Moving Average)序列
 *
 * 平滑係數alpha=2/(len+1)；種子ema0為輸入前len筆value之簡單算術平均，對應輸出第0筆，其time為vs[len-1].time
 * 第0筆物件僅有{time,param}(無value/diff/ratio，為既有現象)；第1筆起(對應輸入索引len起)物件為{time,value,diff,ratio,param}，diff為ema減現值，ratio為diff除以現值(現值為0時給0)
 * opt.norm為true時param改為偏離比例，其分母由opt.normBase決定；diff與ratio不受opt.normBase影響(ratio恆為diff除以現值)
 * vs為必須參數且須為陣列(否則throw `invalid vs: must be an array`，含未給、null、{}、數字、字串、類陣列物件與TypedArray等，先於len與opt之檢核)；輸入vs筆數不足len(含空陣列)時回傳空陣列；len不是正整數(數值或數字字串)時throw `invalid len: must be a positive integer`
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-caEma.test.mjs Github}
 * @function
 * @param {Array} vs 輸入數值序列(必須參數，須為陣列，否則throw `invalid vs: must be an array`；空陣列為無資料，回傳空陣列)，各元素為{time,value}
 * @param {Number|String} len 輸入計算所用之期數(K線根數)，須為正整數(數值或數字字串，數字字串轉為數值使用)，否則throw `invalid len: must be a positive integer`(含0、負數、非整數、Infinity、NaN、包裝物件)
 * @param {Object} [opt={}] 輸入設定物件，預設{}；須為一般物件(原型為Object.prototype或null)，undefined與null視為未給，其餘非一般物件(陣列、函數、數字、字串、布林、類別實例、已撤銷之Proxy等)throw `invalid opt: must be a readable object`(因本函數讀取嚴格鍵opt.normBase)
 * @param {Boolean} [opt.norm=false] 輸入是否將param改為(EMA-現值)/現值布林值，預設false；只收true與false(不收1、0、'true'、'y'等)，非預期之輸入視為未給而改用預設，opt.debug恰為true時警告一次(固定詞彙、不含傳入之值，出口為opt.funLog或console.warn)
 * @param {String} [opt.normBase='value'] 輸入opt.norm為true時偏離比例之分母字串，須恰為'value'(現值，現值為0時給0；只適用於恆正之欄位)或'meanAbs'(絕對值之EMA，種子與平滑係數同本函數之EMA，不小於0，為0時給0；供會變號或可接近0之欄位使用，例如買量減賣量之差及其占比)，區分大小寫、只收原始字串，undefined與null視為未給(取預設'value')；給了而無效者throw `invalid opt.normBase: must be one of 'value', 'meanAbs'`(訊息不含傳入之值)；不論opt.norm之值一律檢核，opt.norm不為true時不影響輸出
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.norm出現非預期輸入時輸出警告布林值，須恰為true才生效，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫，未給則用console.warn，預設未給
 * @returns {Array} 回傳各筆結果陣列，第0筆為{time,param}，其後各筆為{time,value,diff,ratio,param}
 * @example
 *
 * let vs = [
 *     { time: '2020-01-01T00:00:00', value: 1 },
 *     { time: '2020-01-01T04:00:00', value: 2 },
 *     { time: '2020-01-01T08:00:00', value: 3 },
 *     { time: '2020-01-01T12:00:00', value: 4 },
 * ]
 *
 * let rs = caEma(vs, 2)
 * console.log(rs)
 * // => [
 * //   { time: '2020-01-01T04:00:00', param: 1.5 },
 * //   { time: '2020-01-01T08:00:00', value: 2.5, diff: -0.5, ratio: -0.16666666666666666, param: 2.5 },
 * //   { time: '2020-01-01T12:00:00', value: 3.5, diff: -0.5, ratio: -0.125, param: 3.5 }
 * // ]
 *
 */
let caEma = (vs, len, opt = {}) => {

    //check, vs為必須參數: 須為陣列(先於len與opt)
    chkArr(vs, 'vs')

    //check, len須為正整數(數值或數字字串, 轉為數值使用; 檢測之值即使用之值)
    if (!iseint(len, { min: 1 })) {
        throw new Error(`invalid len: must be a positive integer`)
    }
    len = Number(len)

    //norm, 經getOptReader讀取(給了即檢測, 非預期之輸入視為未給而改用預設, opt.debug為true時警告); 布林只收true與false
    let rd = getOptReader('w-data-trade caEma', opt)
    let norm = rd('norm', false, (v) => typeof v === 'boolean', 'a boolean', 'false')

    //normBase, 偏離比例之分母('value'為現值, 'meanAbs'為絕對值之EMA; K3之例外, 決定偏離比例之分母之定義: 給了而非此二者即拋, 不改用預設, 訊息不含傳入之值), 不論norm之值一律檢核; 本鍵為嚴格鍵, 故opt非一般物件者拒
    let normBase = rd.strictEnum('normBase', NORM_BASES[0], NORM_BASES)
    let useMeanAbs = norm && normBase === 'meanAbs'

    //n
    let n = size(vs)

    //check
    if (n < len) {
        return []
    }

    //smoothing factor
    let alpha = 2 / (len + 1)

    //rs
    let rs = []

    //ema0
    let ema0 = meanBy(vs.slice(0, len), 'value')

    //mabsPrev, 絕對值之EMA(種子為前len筆絕對值之平均, 遞迴同ema; 不小於0, 為0即其前各筆全為0); 分母只判恰為0(不以大於0判定): 元素非數時照常傳出NaN, 不吞成0
    let mabsPrev = useMeanAbs ? meanBy(vs.slice(0, len), (v) => Math.abs(v.value)) : 0

    //先算出第一筆 EMA（用前 len 筆做簡單平均）
    if (true) {

        //diffEma
        let diffEma = ema0 - vs[len - 1].value //ema-現在

        //ratioDiffEma
        let ratioDiffEma = 0
        if (vs[len - 1].value !== 0) {
            ratioDiffEma = diffEma / vs[len - 1].value
        }

        //param
        let param = ema0
        if (norm) {
            param = ratioDiffEma
        }
        if (useMeanAbs) {
            param = mabsPrev === 0 ? 0 : diffEma / mabsPrev
        }

        //r
        let r = {
            time: vs[len - 1].time,
            param,
        }

        //push
        rs.push(r)

    }

    //從第 len 筆之後開始套用 EMA 公式
    let emaPrev = ema0
    for (let i = len; i < n; i++) {

        //ema
        let ema = vs[i].value * alpha + emaPrev * (1 - alpha)

        //diffEma
        let diffEma = ema - vs[i].value //ema-現在

        //ratioDiffEma
        let ratioDiffEma = 0
        if (vs[i].value !== 0) {
            ratioDiffEma = diffEma / vs[i].value
        }

        //r
        let r = {
            time: vs[i].time,
            value: ema,
            diff: diffEma,
            ratio: ratioDiffEma,
        }

        //param
        let param = r.value
        if (norm) {
            param = r.ratio
        }
        if (useMeanAbs) {
            mabsPrev = Math.abs(vs[i].value) * alpha + mabsPrev * (1 - alpha)
            param = mabsPrev === 0 ? 0 : diffEma / mabsPrev
        }

        //push
        rs.push({
            ...r,
            param,
        })

        //update
        emaPrev = ema

    }

    return rs
}


export default caEma
