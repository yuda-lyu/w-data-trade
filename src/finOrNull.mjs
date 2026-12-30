//finOrNull, 輸出欄位之值不是有限數值(±Infinity、NaN)時改為null(各calc之內部helper, 不入聚合匯出): 用於分母可極小而商溢位, 或由溢位之值再行運算之欄位
//null於運算中會當成0, 故只用於輸出或運算之最後一步; 遞推之狀態保留原值
let finOrNull = (v) => (Number.isFinite(v) ? v : null)


export default finOrNull
