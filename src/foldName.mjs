//foldName, 檔名之大小寫折疊(dataConvert判定輸出檔名是否重複之內部helper): 逐字元轉小寫, 轉後長度改變者(如'İ')保留原字元
//  Windows之檔名比對為逐字元而不分大小寫; 與NTFS實際建檔比對, 逐字元轉小寫沒有漏判(NTFS視為同一檔名者折疊後必相同), 轉大寫則漏判27對(如'ᾳ'與'ᾼ', 前者轉大寫為兩個字元)
//  NTFS視為不同而折疊後相同者(如'ß'與'ẞ')多拒絕而不致覆寫; 不可整串轉小寫('Σ'於字尾轉為'ς'、其餘位置轉為'σ', 結果依位置而異)
let foldName = (s) => {
    return Array.from(s, (c) => {
        let u = c.toLowerCase()
        return u.length === c.length ? u : c
    }).join('')
}


export default foldName
