//throwBar, 元素不是物件時之固定訊息(不含傳入之值)
let throwBar = (i) => {
    throw new Error(`invalid arr[${i}]: must be an object`)
}


//chkBar, K線陣列之第i個元素之檢測(逐根讀取之各calc之內部helper, 不入聚合匯出): 須為物件(含函數), 否則(null、陣列之空洞、數字、字串等)throw固定訊息
//  於讀取該根之欄位之前呼叫, 只檢計算讀得到之根; 欄位之值另由chkField檢測
let chkBar = (arr, i) => {
    let v = arr[i]
    if (v === null || (typeof v !== 'object' && typeof v !== 'function')) {
        throwBar(i)
    }
}


export default chkBar
