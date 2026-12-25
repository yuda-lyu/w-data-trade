import get from 'lodash-es/get.js'
import some from 'lodash-es/some.js'
import every from 'lodash-es/every.js'
import size from 'lodash-es/size.js'
import sumBy from 'lodash-es/sumBy.js'
import hasField from './hasField.mjs'


//hasOutKey, 計算結果(各期{period,len,vs}之陣列)之列是否有key該鍵(dataConvert之keyOut、dataCalibrate之pairs之內部helper; 供分辨「輸出鍵拼錯」與「該鍵之值缺漏」)
//  任一期之任一列有該鍵(見hasField)即為有: 只有部分列沒有者不是拼錯(如calcEma各期之第0列無value、diff、ratio), 該列之值視為缺值
//  各期皆至多1列者(資料筆數不足)無從判定, 視為有: 第1列本來就可能沒有部分之鍵(如上之calcEma), 不可把正確之鍵當成拼錯
//  nEnough(選配): 各期攤平後之總列數達此數者一律判定(dataCalibrate以全期之值評分, 總列數已足以評分者不是資料筆數不足); 未給者只依各期之列數
let hasOutKey = (rrs, key, nEnough = Infinity) => {
    let few = every(rrs, (v) => size(get(v, 'vs')) <= 1) && sumBy(rrs, (v) => size(get(v, 'vs'))) < nEnough
    return few || some(rrs, (v) => some(get(v, 'vs'), (m) => hasField(m, key)))
}


export default hasOutKey
