//outputVersions, 各公開函數之輸出版本; 鍵為聚合匯出(WDataTrade.mjs)之全部函數, 沒有不列者
//何時加1(以同一輸入、同一選項比較新舊兩版之結果; 值只增不減, 不隨套件版號歸零):
//  原本得出結果, 而新版之結果不同(含多欄或少欄、鍵序、-0與0)  -> 加1
//  原本得出結果, 而新版改為拒絕  -> 加1
//  原本拒絕, 而新版改為得出結果  -> 不加
//  只改訊息文字、效能或文件  -> 不加
//  新增選項, 而未給該選項者結果不變  -> 不加
//  只有另一個函數改變, 而本函數以固定輸入所得之結果不變  -> 不加
//改src後之步驟: 執行node test/tools/genOutputSnap.mjs; 列出之函數為刻意改變者於此加1後再執行一次, 非刻意者還原src之改動


/**
 * 各公開函數之輸出版本
 *
 * 鍵為本套件聚合匯出之函數名，值為正整數；同一輸入與選項之計算結果改變(含欄位增減、鍵序、-0與0之別，以及由得出結果改為拒絕)時，該函數之值加1，值只增不減
 * 只改錯誤訊息、效能或文件，新增選項而未給者結果不變，以及原本拒絕之輸入改為得出結果者，值不變
 * 用途：儲存計算結果時一併記下所用函數之值，讀取時與現值不同者即須重新計算；沒有紀錄者視為不明，亦須重新計算
 * dataConvert之值不含kp內各計算函數之改變，須另記所用之各計算函數之值
 * 物件已凍結，不可改寫
 *
 * Unit Test: {@link https://github.com/yuda-lyu/w-data-trade/blob/master/test/unit-outputVersions.test.mjs Github}
 * @constant
 * @type {Object}
 * @example
 *
 * console.log(outputVersions.calcRsi)
 * // => 1
 *
 * console.log(Object.isFrozen(outputVersions))
 * // => true
 *
 * //儲存時記下所用函數之輸出版本, 讀取時不同者(含沒有紀錄者)重新計算
 * let saved = { versions: { calcRsi: outputVersions.calcRsi }, data: [] }
 * let isUsable = (names) => names.every((k) => saved.versions[k] === outputVersions[k])
 * console.log(isUsable(['calcRsi']), isUsable(['calcRsi', 'calcMacd']))
 * // => true false
 *
 */
let outputVersions = Object.freeze({
    dataConvert: 1,
    dataCalibrate: 1,
    pickValue: 1,
    diviProt: 1,
    resolvePeriods: 1,
    periodInfo: 1,
    caEma: 1,
    calcAdx: 1,
    calcAtr: 1,
    calcAts: 1,
    calcBbpb: 1,
    calcBreakAge: 1,
    calcCandle: 1,
    calcCvd: 1,
    calcDirChange: 1,
    calcDirChangeAdp: 1,
    calcDonchian: 1,
    calcDown: 1,
    calcEma: 1,
    calcFlow: 1,
    calcIchimoku: 1,
    calcKdj: 1,
    calcKeltner: 1,
    calcKlr: 1,
    calcLinFit: 1,
    calcMa: 1,
    calcMacd: 1,
    calcMfi: 1,
    calcMomz: 1,
    calcObv: 1,
    calcOrig: 1,
    calcRangeCover: 1,
    calcRsi: 1,
    calcSupertrend: 1,
    calcVec: 1,
    calcVolx: 1,
    calcVortex: 1,
    calcVwap: 1,
})


export default outputVersions
