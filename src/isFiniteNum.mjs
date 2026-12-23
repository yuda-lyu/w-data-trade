import isNumber from 'lodash-es/isNumber.js'


//isFiniteNum, K線欄位之值之判定(各calc之內部helper): 數值型(同lodash之isNumber, 含Number包裝物件)且有限; 熱迴圈內逐根使用, 不配置物件
//Number.isFinite先行: 原始型有限數(絕大多數)一個內建呼叫即過; 其餘(含Number包裝物件)才走isNumber
let isFiniteNum = (v) => Number.isFinite(v) || (isNumber(v) && isFinite(v))


export default isFiniteNum
