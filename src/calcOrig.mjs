import map from 'lodash-es/map.js'
import isenum from 'wsemi/src/isenum.mjs'
import chkArr from './chkArr.mjs'
import chkBar from './chkBar.mjs'
import chkField from './chkField.mjs'


/**
 * 計算各週期之原始數值Orig(Original Value，逐筆直接複製輸入數值，不做任何運算)
 *
 * 僅逐筆對應輸入，不做視窗/累積運算，亦不篩選；資料筆數與輸入相同。有效數字(以wsemi之isenum判定：有限之數值與十進位數字字串)原樣輸出，數字字串不轉換；缺值(缺key欄位、null、空字串、NaN、±Infinity與其他非有效數字者)之param為null，該筆仍保留
 * 固定回傳單一區塊，period為'none'，len為0
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-calcOrig.test.mjs Github}
 * @function
 * @param {Array} arr 輸入K線陣列(必須參數，須為陣列，否則reject `invalid arr: must be an array`)，各元素需含time與計算所用之數值欄位；元素須為物件(null、陣列之空洞、數字、字串等reject `invalid arr[i]: must be an object`)，key欄位為有效數字者其絕對值須不大於1e100(數字字串以其數值判定)，否則reject `invalid arr[i][key]: must be a number with an absolute value of at most 1e100`(訊息之[key]為固定字樣，不含key之內容)
 * @param {String} key 輸入計算所用數值欄位名稱字串，例如'Close'
 * @returns {Promise} 回傳Promise，resolve為單一結果陣列，元素為{period,len,vs}，period固定為'none'，len固定為0，vs內各元素為{time,param}，缺值之param為null
 * @example
 *
 * let arr = [
 *     { time: '2020-01-01T00:00:00', Close: 7173.32 },
 *     { time: '2020-01-01T04:00:00', Close: 7195.23 },
 *     { time: '2020-01-01T08:00:00', Close: 7225.01 },
 * ]
 *
 * calcOrig(arr, 'Close')
 *     .then((rs) => {
 *         console.log(rs[0])
 *         // => {
 *         //   period: 'none',
 *         //   len: 0,
 *         //   vs: [
 *         //     { time: '2020-01-01T00:00:00', param: 7173.32 },
 *         //     { time: '2020-01-01T04:00:00', param: 7195.23 },
 *         //     { time: '2020-01-01T08:00:00', param: 7225.01 }
 *         //   ]
 *         // }
 *     })
 *
 */
let calcOrig = (() => {

    let calcOrig = async(arr, key) => {

        //check, arr為必須參數: 須為陣列(先於key與opt)
        chkArr(arr)

        //rs
        let rs = map(arr, (v, i) => {
            chkBar(arr, i)
            let param = v[key]
            if (!(typeof param === 'number' && Math.abs(param) <= 1e100)) { //上限內之數值不必再檢測
                if (isenum(param)) {
                    chkField(Number(param), i, '[key]') //絕對值之上限; 數字字串以其數值判定, 原樣帶出
                }
                else {
                    param = null //缺值為null, 不可留給後續運算當成0
                }
            }
            return {
                time: v['time'],
                param, //統一參數名param, 提取Close做為param
            }
        })

        //rrs
        let rrs = [
            {
                period: 'none',
                len: 0,
                vs: rs,
            }
        ]

        return rrs
    }

    return calcOrig
})()


export default calcOrig
