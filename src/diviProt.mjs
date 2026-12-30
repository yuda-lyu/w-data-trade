import isenum from 'wsemi/src/isenum.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'


//numOf, 有效數字轉為數值(數字字串不是缺值); 缺值(null、undefined、空字串與其他不能轉為有限數者)回傳null
//  先判typeof為number且有限者(各calc於逐根迴圈內之呼叫皆為此情形), 維持熱路徑之成本
let numOf = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
        return v
    }
    return isenum(v) ? Number(v) : null
}


/**
 * 計算u/d，並保護分母避免趨近0時比值爆炸
 *
 * 分母絕對值小於0.00001時以±0.00001計算(保留正負號，0視為正)；opt.plusDenominator先加於分母(分母不小於0者加、小於0者減，使其離開0)再行判定
 * u與d之數字字串轉為數值後計算；任一為缺值，即undefined、null、空字串與其他非有效數字者〔以wsemi之isenum判定，含NaN、±Infinity、布林與BigInt〕，回傳null，不當成0計算；商溢位而不是有限數值者(如1e308÷0.00001)亦回傳null
 * 回傳值續做加減乘除前須先判定是否為null(null於運算中會當成0)
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-diviProt.test.mjs Github}
 * @function
 * @param {Number|String} u 輸入分子，數值或數字字串
 * @param {Number|String} d 輸入分母，數值或數字字串
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Number|String} [opt.plusDenominator=0] 輸入使分母離開0之偏移量，須為有效數字(數字字串轉為數值使用)，預設0，非預期之輸入視為未給而改用預設
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.plusDenominator出現非預期輸入時輸出警告布林值，須恰為true才生效，預設false
 * @param {Function} [opt.funLog] 輸入警告出口函數，以(msg, { fn, reason, key })呼叫，未給則用console.warn，預設未給
 * @returns {Number|null} 回傳比值，u或d為缺值者、商不是有限數值者回傳null
 * @example
 *
 * console.log(diviProt(1, 4))
 * // => 0.25
 *
 * console.log(diviProt('1', '4'))
 * // => 0.25
 *
 * console.log(diviProt(1, 0, { plusDenominator: 0.5 }))
 * // => 2
 *
 * console.log(diviProt(null, 4))
 * // => null
 *
 */
let diviProt = (u, d, opt) => {

    //plusDenominator, 經getOptReader讀取(給了即檢測, 非預期之輸入視為未給而改用預設0, opt.debug為true時警告); 檢測通過之數字字串轉為數值後使用
    //  未給opt時(各calc於逐根迴圈內之呼叫)不建立讀取函數, 維持熱路徑之成本
    let plusDenominator = 0
    if (opt !== undefined) {
        let rd = getOptReader('w-data-trade diviProt', opt)
        plusDenominator = Number(rd('plusDenominator', 0, (v) => isenum(v), 'a valid number', '0'))
    }

    //u, d, 數字字串轉為數值(否則分母加偏移量會成為字串相接); 任一為缺值即無從計算, 回傳null(直接運算會把null與空字串當成0)
    u = numOf(u)
    d = numOf(d)
    if (u === null || d === null) {
        return null
    }

    //先 push 分母離開 0 (對 d=0 預設用正方向)
    if (plusDenominator !== 0) {
        if (d >= 0) {
            d = d + plusDenominator
        }
        else {
            d = d - plusDenominator
        }
    }

    //floor 保護: |d| < 0.00001 時 clamp 至 ±0.00001 (保留 sign)
    if (Math.abs(d) < 0.00001) {
        d = d < 0 ? -0.00001 : 0.00001
    }

    //r, 商溢位(分子極大)者不是有限數值, 回傳null
    let r = u / d
    return Number.isFinite(r) ? r : null
}


export default diviProt
