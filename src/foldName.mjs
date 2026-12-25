import map from 'lodash-es/map.js'


//foldName, 檔名之大小寫折疊(dataConvert判定輸出檔名是否重複之內部helper): 逐字元(UTF-16單元)轉大寫, 轉後長度不為1者(如'ß'轉為'SS')保留原字元
//  Windows之檔名比對為逐字元轉大寫; 整串轉小寫者依位置而異('Σ'於字尾轉為'ς'、其餘位置轉為'σ'), 會把同一檔名之兩種寫法判為不同
let foldName = (s) => {
    return map(s.split(''), (c) => {
        let u = c.toUpperCase()
        return u.length === 1 ? u : c
    }).join('')
}


export default foldName
