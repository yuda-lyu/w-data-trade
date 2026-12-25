import every from 'lodash-es/every.js'
import get from 'lodash-es/get.js'
import isNil from 'lodash-es/isNil.js'
import isarr from 'wsemi/src/isarr.mjs'
import isobj from 'wsemi/src/isobj.mjs'


//isPeriodResults, calc函式之回傳是否為各期物件{period,len,vs}之陣列(dataConvert與dataCalibrate共用之內部helper)
//  空陣列(沒有任何期)與vs為空陣列之期(資料筆數不足)皆為有效; 其餘(undefined、單一物件、元素不是物件、vs不是陣列)若逕行走訪, 會得到0列而與資料筆數不足者無從分辨
//  period與len須有給(undefined與null視為缺漏), 其內容不由此判定: period另由dataConvert以檔名段檢核, len不限型別(原樣交回)
let isPeriodResults = (rrs) => {
    return isarr(rrs) && every(rrs, (v) => isobj(v) && !isNil(get(v, 'period')) && !isNil(get(v, 'len')) && isarr(get(v, 'vs')))
}


export default isPeriodResults
