import each from 'lodash-es/each.js'
import get from 'lodash-es/get.js'
import isString from 'lodash-es/isString.js'
import isNumber from 'lodash-es/isNumber.js'
import filter from 'lodash-es/filter.js'
import isearr from 'wsemi/src/isearr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isnum from 'wsemi/src/isnum.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import cdbl from 'wsemi/src/cdbl.mjs'
import chkArr from './chkArr.mjs'


/**
 * 由K線陣列取出指定欄位之數值序列(各calc轉換輸入資料所用之helper)
 *
 * 逐根取time(須為字串，可為空字串)與key欄之值(須為有效數字，數字字串轉為數值)，沒有time、time非字串或值非有效數字之根略過；有效值之絕對值超過1e15即throw(含Infinity、-Infinity、'1e400'等量值無限者，資料損壞須出聲)
 * 數字字串依wsemi之isenum判定：十進位與科學記號寫法(含前後空白，如' 20 ')收，十六進位('0x10')、二進位('0b11')、八進位('0o7')與下溢為0之寫法('1e-400')視為無效值而略過；NaN、非字串非數值者略過
 * 必須參數給錯值即throw，依此次序檢核、先檢arr再檢key，訊息依跨套件規格V19(固定詞彙、不含輸入值)：`invalid arr: must be an array`(arr不是陣列)、`invalid arr: must be a non-empty array`(arr是陣列但為空，含只有一個無效元素之陣列如[null])、`invalid key: must be a non-empty string`、`invalid arr[i][key]: must be a number with an absolute value of at most 1e15`(i為原陣列索引)
 *
 * @function
 * @param {Array} arr 輸入K線陣列，須為非空陣列；不是陣列者throw `invalid arr: must be an array`，空陣列(含只有一個無效元素之陣列，如[null]、[''])throw `invalid arr: must be a non-empty array`
 * @param {String} key 輸入取值之欄位名稱，須為非空字串，否則throw `invalid key: must be a non-empty string`
 * @returns {Array} 回傳{time,value}之陣列
 * @example
 *
 * console.log(pickValue([{ time: 't1', Close: 10 }, { time: 't2', Close: '20' }, { time: 't3', Close: 'x' }, { time: 5, Close: 1 }], 'Close'))
 * // => [ { time: 't1', value: 10 }, { time: 't2', value: 20 } ]
 *
 */
let pickValue = (arr, key) => {

    //check
    //  必須參數給錯值即拒(先檢arr再檢key), 訊息依跨套件規格V19(`invalid <名稱>: must <種類>`, 固定詞彙、不含輸入值); 非陣列之判準同各calc(chkArr: Array.isArray)
    chkArr(arr, 'arr')
    if (!isearr(arr)) {
        throw new Error('invalid arr: must be a non-empty array')
    }
    if (!isestr(key)) {
        throw new Error('invalid key: must be a non-empty string')
    }

    //close
    let rs = []
    each(arr, (v, i) => {

        //time
        let time = get(v, 'time')

        //check, 沒有time者與time型別不符者同樣略過
        if (!isString(time)) {
            return true //跳出換下一個
        }

        //value
        let value = get(v, key, '')

        //check
        if (!isnum(value)) {
            return true //跳出換下一個
        }
        //十六進位、二進位、八進位與下溢之數字字串非有效數字(isenum不收而Number()得有限值), 略過; ±Infinity(含'Infinity'、'1e400')照舊落到量級檢查而拋出
        if (!isenum(value) && Number.isFinite(Number(value))) {
            return true //跳出換下一個
        }
        value = cdbl(value)

        //check
        if (Math.abs(value) > 1e15) {
            throw new Error(`invalid arr[${i}][key]: must be a number with an absolute value of at most 1e15`)
        }

        //push
        rs.push({
            time,
            value,
        })

    })

    //filter
    let frs = filter(rs, (v) => {
        return isNumber(v.value)
    })

    return frs
}


export default pickValue
