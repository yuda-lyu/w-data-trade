# 狀態:較早之歷輪紀錄

本檔由 `sgud/state/state.md` 抽出(只搬移、未改寫),依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 最近一次驗證(2026-12-04,#300 `calcBreakAge` 之套用併排程第 899 項(匯出 helper 之陣列參數);對版本 1.0.88)

- 範圍:套用使用端之 patch(上節)後,依主控裁示補:①JSDoc、README、R-BRK-09 寫明「上限於驗證之資料上未生效」;②帳本與狀態之 `Gitea #待補` 改 `#300`;③patch 內之過時數字(`[]` 回空之 calc 數)更正;④第 899 項:匯出 helper 之陣列參數(`caEma` 之 `vs`、`pickValue` 之 `arr`、`dataConvert` 之 `methods`、`arrOhlc`、`dataCalibrate` 之 `arrSrc`、`arrRef`、`pairs`)之非陣列一律 `invalid <參數名>: must be an array`(`chkArr` 增第 2 引數,R-ARR-04),空陣列不變,README 增〈Breaking changes: the array arguments of the helpers〉;⑤外審(sol)之文件與測試發現之修正。
- 全套 `npm test`:1451 通過、0 失敗、1 略過(1.0.88 為 1395/0/1;套 patch 後 1436/0/1;第 899 項 +15:`unit-argsArr` 13、`unit-errMsg` 2)。
- 第 899 項之修前紅:新測試配改前之 `src`(6 個受影響之測試檔)150 通過、21 紅,皆為本項之行為。
- 變異 35 項(鏡像根;每項跑全套;未改基準先全綠):`calcBreakAge` 20、第 899 項 15,全數轉紅;其中「高低檢核容許 1 ulp」之變異於審查前之測試版本存活(原以 `x × (1 + Number.EPSILON)` 構造之違反實為 2 ulp),改用相鄰浮點數後轉紅。
- 前後對拍(起點之 `src` 對最終 `src`,陣列輸入):29 個既有 calc × 10 組資料 × 3 個 key × 9 種 opt,另 helper 之合法輸入與 `dataConvert` 之整個輸出樹,8115 案 0 差異;工具以多寫一檔、少寫一檔、改一個數字三種變異自驗皆判出。`calcBreakAge` 另以獨立參考解隨機對拍 20,000 案(201,385 值,差異 0)、單調變換與上下鏡射不變量 3,600 次、`cap` 與未封頂之關係 2,000 次、與 `calcDonchian` 視窗之突破數對照。
- 工具:eslint 0 問題;JSDoc(暫存夾)無 ERROR/WARN;`eol-check` mixed=0;`private-guard` CLEAN;`npm pack` 後乾淨目錄 `--offline` 安裝,聚合匯出 37 項(calc 30)含 `calcBreakAge`,以解析守門證明全部模組取自乾淨目錄。

## 最近一次驗證(2026-12-05,#303 併 #304;`calcBreakAge` 之 `opt.rangeSrc` 與 `calcRangeCover`;對版本 1.0.91)

- 範圍:套用使用端之兩個 patch(先 #303 後 #304;`README.md`、`rulebook.md`、`unit-calcOpt` 衝突以 `git merge-file` 三方合併,依兩案語意組裝),依主控裁示補 JSDoc／README／R-BRK-10 之措辭與上限敘述、`Gitea #303`／`#304` 編號;盤點數於合併後重算並逐條實跑(另更正本輪以前即失效之盤點指令:R-PER-10、R-PER-16、R-DIR-03、R-ADP-02、R-ADP-03、R-BRK-02、R-FEA-03);外審(sol)之發現修正:`'close'` 下 `breakAge` 為 0 不推得 `coverFrac` 為 0 之敘述、日線版本之起算、`'hl'` 證據標明來源、嚴格讀取站點之敘述、兩個測試缺口(期別值內之 `rangeSrc` 鍵忽略、無輸出筆數之次序檢核);另補 `calcRangeCover` 每鍵只讀一次之案。`package.json` 不動。
- 全套 `npm test`(`--parallel`):**1505 通過、0 失敗、1 略過**(改前 1.0.91 為 1451／0／1;+54 = #303 之 `unit-calcBreakAge` 13、#304 之新檔 26 與共用測試 14、本輪新增 1)。
- 修前紅(最終測試):只還原 `src/calcBreakAge.mjs` 為 1.0.91,`unit-calcBreakAge`+`unit-calcOpt` 179 通過、11 紅;`src/calcRangeCover.mjs` 換為 `export default undefined`,相關 8 檔 570 通過、56 紅。
- 變異 40 項(鏡像根;未改基準先全綠;錨點須恰中 1 次;不含兩次修前紅):#303 之 16 項、#304 之 24 項(含主責自植之只換一側界、讀兩次、窗含當根、分母用 n 等,及外審缺口各 1 項),最終版全數轉紅;其中 `opt.kp` 讀兩次於補案前存活。
- 對拍:`calcBreakAge` 預設路徑(未給／`'hl'`)改前對現行 281 案(含拒絕 106)0 差異,工具以「改一值」「`close`」兩種自驗;其餘 29 個既有 calc 之原始碼未動;兩函數之快照(8+8+10 組)另以主責獨立寫之參考解重算逐組相符。
- 工具:eslint 0 問題;JSDoc(暫存夾)無 ERROR/WARN,`@example` 與 README 範例實跑相符;`eol-check` mixed=0;`private-guard` CLEAN;`npm pack` 後乾淨目錄 `--offline` 安裝(快取缺 `hash-wasm` 之 tarball,先以 `--prefer-offline` 於另一目錄預熱),聚合匯出 38 項(calc 31)含 `calcRangeCover`、`calcBreakAge` 接受 `opt.rangeSrc`,以解析守門證明全部模組取自乾淨目錄;另於複本建置 `dist`(UMD)驗兩函數與 `src` 輸出相同。

## 最近一次驗證(2026-12-05,#308 併第 934 項;對版本 1.0.92)

- 範圍:套用使用端 patch(`calcRangeCover_weight.patch`;`sgud/feedback` 一塊因工作樹另有技能改名而依語意併入);`resolvePeriods` 收呼叫端之讀取器、18 個 calc 改齊;證據段與參照指標之文字口徑;外審(sol)之發現修正:`resolvePeriods` 第 3 參數非讀取器者視為未給、溢位重算之逐位斷言、`'time'`/`'range'` 不讀 `Volumn` 之計次斷言、警告去重以函數 × 鍵計之案、文件之溢位條件與盤點指令。`package.json` 不動,`dist` 不重建。
- 全套 `npm test`(`--parallel --jobs 4`):**1555 通過、1 略過、0 失敗**,連跑 5 次皆同;`npm pack` 解開、相依取自乾淨目錄之配置下亦 1555／1／0。
- 修前紅:只還原 `src/calcRangeCover.mjs`,`unit-calcRangeCover`+`unit-calcOpt` 226 案中 18 紅;提出端版本(改前樹套 patch)之 192 案中 16 紅(與提出端所報相同)。
- 變異 23 項(鏡像根;未改基準 321 全綠;錨點須恰中 1 次):提出端建議之 9 項、自行植入之 6 項、V11 之 5 項、外審修正之 3 項,全數轉紅。
- 對拍(改前 `src` 對現行 `src`):31 個 calc × 6 組資料 × 149 種 `opt` = 27,714 次,輸出與拒絕訊息 0 差異,警告除 `fn` 與訊息前綴外 0 差異(`calcRangeCover` 帶非 `'time'` 之 `weight` 者另列;工具以「volume 須不同」「改一數字」「-0、NaN、鍵序」自驗)。
- 工具:eslint 0 問題;JSDoc(暫存夾)無 ERROR/WARN;自有套件使用界線掃描必修 0、待判讀 0;`npm pack` 後乾淨目錄 `--offline` 安裝,聚合匯出之 `calcRangeCover` 接受 `opt.weight`、全部模組取自乾淨目錄。
