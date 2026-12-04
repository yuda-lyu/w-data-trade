//chkArr, 各calc之第1參數arr(K線陣列)與匯出helper之陣列參數之檢測(跨套件規格〈輸入參數之檢測機制〉K2「一般參數必給」、§3.6 A1; 排程第880項、第899項): 該參數為必須參數, 須通過Array.isArray, 否則throw固定訊息`invalid <名稱>: must be an array`(V19、V20: 不含傳入之值、不呼叫其任何方法)
//name為訊息之參數名(只收呼叫端之字串字面值; 各calc不傳, 即arr; helper傳該參數之名: caEma之vs、pickValue之arr、dataConvert之methods與arrOhlc、dataCalibrate之arrSrc、arrRef與pairs)
//未給(undefined)、null、數字、字串、布林、物件(含{}與類陣列物件)、函數、Map、Set、TypedArray、已撤銷之Proxy一律無效; 空陣列[]為陣列, 其處置依各calc(多數為各期vs空陣列, calcMa、calcEma、calcVec經pickValue拒絕)
//各calc為async函數, 於入口(讀key、opt之前, 依參數順序由左至右)呼叫, throw即reject; 同步之caEma與pickValue直接throw, async之dataConvert與dataCalibrate即reject; 本檔為內部helper, 不入聚合匯出
let chkArr = (arr, name = 'arr') => {

    //b
    let b = false
    try {
        b = Array.isArray(arr) //已撤銷之陣列Proxy於此拋TypeError, 視為非陣列
    }
    catch (err) {}

    //check
    if (!b) {
        throw new Error(`invalid ${name}: must be an array`)
    }

}


export default chkArr
