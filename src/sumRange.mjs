//sumRange, 陣列vs於索引a至b(含)之和(各calc之內部helper, 不入聚合匯出): 一律由a逐一加至b
//結果只取決於視窗內之值, 與序列自哪一根開始無關; 滾動和(加新值、減舊值)則留有捨入之殘差, 視窗內全為0時仍可能不為0
let sumRange = (vs, a, b) => {
    let s = 0
    for (let i = a; i <= b; i++) {
        s += vs[i]
    }
    return s
}


export default sumRange
