import every from 'lodash-es/every.js'
import hasIn from 'lodash-es/hasIn.js'
import toPath from 'lodash-es/toPath.js'


//hasOne, 列(任何型別)是否有key該鍵(不拆路徑)
//  名稱與Object.prototype之成員相同者(toString、constructor、__proto__等), 任何物件皆可由繼承得到, 不能據以判定為欄位: 須為列之自有鍵, 或由其原型(類別)以存取器或非函數之值提供(類別之constructor與方法不是欄位)
let hasOne = (row, key) => {
    if (row === null || row === undefined || !(key in Object(row))) {
        return false
    }
    if (!(key in Object.prototype)) {
        return true
    }
    let own = Object(row)
    for (let o = own; o !== null && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
        let d = Object.getOwnPropertyDescriptor(o, key)
        if (d !== undefined) {
            return o === own || d.get !== undefined || typeof d.value !== 'function'
        }
    }
    return false
}


//hasField, 列是否有key該欄(dataConvert之keyOut與keysIn、dataCalibrate之keyOutSrc與keyOutRef共用之內部helper; 供分辨「欄名拼錯」與「該欄之值缺漏」)
//  自有鍵與由類別提供者(如存取器)皆算有, 只由Object.prototype繼承者不算(見hasOne); 無從判定者(Proxy陷阱或存取器拋錯)視為沒有
//  isPath(選配): 為true時同lodash之get取值, 列沒有整串為鍵者可為'a.b'之巢狀路徑, 每一段皆須為該層之欄
let hasField = (row, key, isPath = false) => {
    try {
        if (hasOne(row, key)) {
            return true
        }
        if (isPath !== true) {
            return false
        }
        let o = row
        return hasIn(row, key) && every(toPath(key), (k) => {
            if (!hasOne(o, k)) {
                return false
            }
            o = o[k]
            return true
        })
    }
    catch (err) {
        return false
    }
}


export default hasField
