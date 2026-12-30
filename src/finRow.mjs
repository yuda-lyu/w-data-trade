//finRow, 就地將一列輸出r中不是有限數值(±Infinity、NaN)之欄位改為null(各calc之內部helper, 不入聚合匯出); time為原樣帶出之值, 不處理
//  用於單一期別而逐根多欄之熱迴圈: 呼叫端先以 !Number.isFinite(各欄之和) 判斷再呼叫(任一欄不是有限數值者, 和必不是有限數值), 每列只判斷一次; 結果同逐欄finOrNull
let finRow = (r) => {
    for (let k of Object.keys(r)) {
        if (k !== 'time' && typeof r[k] === 'number' && !Number.isFinite(r[k])) {
            r[k] = null
        }
    }
}


export default finRow
