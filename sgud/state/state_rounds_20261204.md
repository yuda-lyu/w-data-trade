# 狀態:較早之歷輪紀錄

本檔由 `state_rounds_20261222.md` 於 2026-12-30 續拆(只搬移、未改寫),2026-12-02(第 795 項最末輪)至 2026-12-04,依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 最近一次驗證(2026-12-02,第 795 項最末輪:`dataConvert` 必須參數之 V19 訊息與 `fdSelfData` 改 `chkPath`,對前一輪完成之工作樹)

- 範圍(主控裁定):`dataConvert.mjs` 之舊格式訊息(`invalid name`、`invalid symbol`、`invalid interval`、`invalid cointpe`、`invalid keyKind`、`invalid methods`、`invalid arrOhlc`、`invalid kp`、`invalid fdSelfData`)統一為 V19(`invalid <名稱>: must …`,不回顯值),`fdSelfData` 之判定改以 wsemi `chkPath(v, 'fdSelfData')` 為底(訊息依其二分),判準不放寬(R-PER-26、R-IO-03);其他已完成之處置、各參數之有效判準、有效輸入之輸出、匯出皆不變.相依:wsemi 1.9.93 不變(無安裝).
- 全套 `npm test`(`--parallel`):**1200 通過、0 失敗、1 略過**(前一輪 1187/0/1;+13 = 新檔 `unit-dataConvertArgs` 13 案;略過者同前:檔案符號連結案,本機無權限).改寫之既有案 2:`unit-dataConvertWrite` W6(`invalid fdSelfData` → `invalid fdSelfData: must be a non-empty string`)、`unit-errMsg` 〈E5 ALLOW_ID〉之來源核對(`chkSegment` 之內容改經 `chkPart`,正則與計數同步).eslint 0、JSDoc 0 警告、L0e 必修 0/待判讀 0、private-guard CLEAN.
- 修前紅:最終測試配改前之 `src`(鏡像根,`diff -rq` 驗相同):1187 通過、**13 紅**(`unit-dataConvertArgs` 11〔A1 三、A2 二、A3 三、A4 之非字串與判準語料各一、A5 一〕、`unit-errMsg` 1、`unit-dataConvertWrite` W6 1);通過者為守門案(A4 含 NUL 之案、A7 有效輸入照常寫出).
- 變異(手動植入於鏡像根;錨點須恰中 1 次;`--bail`;無摘要判未判定):23 項**全數殺死**(三個字串參數不檢核與訊息改回舊格式 6、`methods`/`arrOhlc`/`kp` 之空值放行與訊息描述錯 6、`fdSelfData` 不檢核/收嚴〔套檔名段規則〕/放寬〔不檢 NUL〕/名稱錯 4、`cointpe`/`keyKind` 不檢核 2、檢核順序互換 2、`chkSegment` 不帶 `segment` 1、`chkPart` 不拋 1、`chkPart` 不傳名稱 1).初跑 6 項因錨點命中 3 次(程式與 JSDoc 各有同字面)被腳本判「錨點失敗」,改以含 `throw new Error(` 之錨點後重跑全部.
- 等價對拍(L3;暫存腳本,未入庫):改前之 `src` 對現行 `src`,`dataConvert` 之 9 個必須參數各 × 13~34 種候選值(含有效值與各類無效值、已撤銷之 Proxy、含 NUL、各種路徑寫法)× `denyOutput` 開關,另有效呼叫 × 10 種 `opt` × 2 組 methods,共 414 案:**兩版皆放行 88 案**(回傳列、整個輸出樹之檔名與每檔 sha256、`console` 輸出逐位相同)、**兩版皆拒收 326 案**(訊息皆等於預期之舊→新對照、無副作用差異)、**放行與拒收類別不同 0**(即判準未放寬亦未收嚴);非預期差異 0.工具自驗:負對照(改前對改前,不套對照)差異 0;變異「多寫一檔」「少寫一檔」「改一個數字」「`fdSelfData` 放寬」「`fdSelfData` 收嚴」「訊息改字」「`methods` 空陣列放行」皆判為不同.
- 下游盤查(只查不改;Grep 自有套件之 `src/`、`test/`、`toolg/`,排除 `node_modules`、`dist`):依賴本套件者只 w-trade-strategy(HEAD 4dd4610).其 `src`、`test`、`toolg` 內**無任何比對上列舊訊息字面之處**;`test/unit-buildParams.test.mjs:766、767、772` 以 `/^invalid arr/` 前綴比對 calc 之訊息(`invalid arr[i].<欄>: …`),新舊 `invalid arrOhlc` 皆符合該前綴,不受影響;`src/cfg.mjs:126` 與 `test/unit-cfg.test.mjs:30、63、108` 之 `invalid interval[…]` 為其自身之訊息.其呼叫 `dataConvert` 之 9 個必須參數皆為有效值.其他自有套件內之同字面(如 w-trade-solve 之 `/invalid name/`、w-dwdata-binance 之 `invalid symbol`)為各自之函式,不依賴本套件.
- 行為改變表(入口 × 舊處置 × 新處置 × 規格條目):

| 入口 | 舊處置 | 新處置 | 規格條目 |
|---|---|---|---|
| `dataConvert` 之 `name`、`symbol`、`interval` 非非空字串 | reject `invalid name`、`invalid symbol`、`invalid interval` | reject `invalid <名稱>: must be a non-empty string` | V19、R-PER-26 |
| 同上,`cointpe`、`keyKind` 非字串或空字串 | reject `invalid cointpe`、`invalid keyKind` | reject `invalid <名稱>: must be a non-empty string`(含 NUL 為 `must not contain a NUL character`;字串之檔名段規則不變) | V19、R-PER-26、R-IO-04 |
| 同上,`methods`、`arrOhlc` 非非空陣列;`kp` 非非空物件 | reject `invalid methods`、`invalid arrOhlc`、`invalid kp` | reject `invalid methods: must be a non-empty array`、`invalid arrOhlc: must be a non-empty array`、`invalid kp: must be a non-empty object` | V19、R-PER-26 |
| 同上,`fdSelfData` 非字串或空字串 | reject `invalid fdSelfData`(`isestr` 判定) | reject `invalid fdSelfData: must be a non-empty string`(`chkPath` 判定;判準相同) | V19、§11、R-IO-03 |
| 同上,`fdSelfData` 含 NUL | reject `invalid fdSelfData: must not contain a NUL character` | 同(逐字不變) | R-IO-03 |
| 上列九個之檢核次序與時點 | name → symbol → interval → cointpe → keyKind → methods → arrOhlc → kp → fdSelfData,先於任何計算與寫檔 | 同 | V17 |

## 最近一次驗證(2026-12-02,第 795 項最末輪之二:`dataCalibrate` 與 `pickValue` 必須參數之 V19 訊息,對前一輪完成之工作樹)

- 範圍(主控裁定):`dataCalibrate` 之 `invalid calcFn`、`invalid arrSrc`、`invalid arrRef`、`invalid pairs`、`invalid optMethodInit`(5 條)與 `pickValue` 之 `invalid arr`、`invalid key`(2 條)統一為 V19(`invalid <名稱>: must …`,不回顯值;R-MSG-05);各參數之有效判準、有效輸入之輸出、匯出、`calcMacd` 之 `invalid data`(內部不變式)皆不變.相依:wsemi 1.9.93 不變(無安裝).
- 全套 `npm test`(`--parallel`):**1215 通過、0 失敗、1 略過**(前一輪 1200/0/1;+15 = 新檔 `unit-argsV19` 15 案;略過者同前:檔案符號連結案,本機無權限).改寫之既有案 3 檔:`unit-dataCalibrate` 〈輸入檢核〉(5 個正則 → 逐字)、`unit-pickValue`(4 案之正則 → 逐字)、`unit-calcEma`(2 個正則 → 逐字).eslint 0、JSDoc 0 警告、L0e 必修 0/待判讀 0、private-guard CLEAN.
- 修前紅:最終測試配改前之 `src`(鏡像根,`diff -rq` 驗相同):1197 通過、**18 紅**(`unit-argsV19` 12:`dataCalibrate` 五個參數 5、檢核順序 1、`pickValue` 2、四個 calc 4;`unit-pickValue` 4、`unit-dataCalibrate` 1、`unit-calcEma` 1);通過者為守門案(`dataCalibrate` 與 `pickValue` 有效輸入照常、`calcMacd` 之 `invalid data` 原始碼仍在).
- 變異(手動植入於鏡像根;錨點須恰中 1 次;`--bail`;無摘要判未判定):23 項**全數殺死**(`dataCalibrate` 五個檢核各移除 5、訊息改回舊格式或種類描述錯 5、空陣列與空物件放行 3、檢核次序互換 2;`pickValue` `arr`/`key` 不檢核 2、訊息 2、空值放行 2、次序互換 1;`calcMacd` 之 `invalid data` 被改 1〔守門:不得改變〕).
- 等價對拍(L3;暫存腳本,未入庫):改前之 `src` 對現行 `src`,**1,234 案**:`dataCalibrate` 之必須參數與 `pairs`、`optMethodInit`、`opt` 各種值(含已撤銷之 Proxy、類陣列物件、`Map`、`symbol`、`bigint`;對部分案疊加其後參數之無效值以驗檢核次序)及有效呼叫(結果與 `calcFn` 呼叫序列)、`pickValue` 之 21 種 `arr`(14 種無效值、有效之 K 線、混合有效與無效之根、絕對值恰 1e15 與超過 1e15 者等)× 19 種 `key` 共 399 案、`calcMa`/`calcEma`/`calcVec`/`calcMacd` 之 20 種 `arr` × 9 種 `key` 共 720 案(`dataCalibrate` 共 115 案):**兩版皆放行 257 案**(結果、`calcFn` 呼叫序列、`console` 輸出逐位相同)、**兩版皆拒收 977 案**(訊息皆等於預期之舊→新對照、無副作用差異)、**放行與拒收類別不同 0**(判準未放寬亦未收嚴);非預期差異 0.工具自驗:負對照(改前對改前,不套對照)差異 0;變異「改一個數字」「`pickValue` 值多加 1e-9」「多一則 `console` 輸出」「`arrSrc` 空陣列放行」「`pickValue` key 空字串放行」「訊息改字」「`optMethodInit` 空物件放行」皆判為不同.
- 下游盤查(只查不改;Grep 自有套件之 `src/`、`test/`、`toolg/`,排除 `node_modules`、`dist`):依賴本套件者只 w-trade-strategy(HEAD 4dd4610).其 `src`、`test`、`toolg` 對上列 7 條舊訊息之**字面比對 0 處**,亦無 `pickValue` 之引用;唯一相關者為 `test/unit-buildParams.test.mjs:766、767、772` 之 `/^invalid arr/` 前綴比對(其意為各 calc 之 `invalid arr: must have …`),新舊 `invalid arr` 皆符合該前綴,不受影響.
- 行為改變表(入口 × 舊處置 × 新處置 × 規格條目):

| 入口 | 舊處置 | 新處置 | 規格條目 |
|---|---|---|---|
| `dataCalibrate` 之 `calcFn` 非函式 | reject `invalid calcFn` | reject `invalid calcFn: must be a function` | V19、R-MSG-05 |
| 同上,`arrSrc`、`arrRef`、`pairs` 非非空陣列 | reject `invalid arrSrc`、`invalid arrRef`、`invalid pairs` | reject `invalid <名稱>: must be a non-empty array` | V19、R-MSG-05 |
| 同上,`optMethodInit` 非非空物件 | reject `invalid optMethodInit` | reject `invalid optMethodInit: must be a non-empty object` | V19、R-MSG-05 |
| `pickValue` 之 `arr` 非非空陣列;`key` 非非空字串(先檢 `arr`) | throw `invalid arr`、`invalid key` | throw `invalid arr: must be a non-empty array`、`invalid key: must be a non-empty string` | V19、R-MSG-05 |
| `calcMa`、`calcEma`、`calcVec`、`calcMacd` 經 `pickValue` 之 `arr` 或 `key` 無效 | 訊息同 `pickValue` 舊格式 | 訊息同 `pickValue` 新格式(`calcMacd` 之其他無效 `arr` 於內部以 `size` 判為無資料,仍不到 `pickValue`,不變) | V19、R-MSG-05 |
| 上列檢核之次序與時點 | calcFn → arrSrc → arrRef → pairs → optMethodInit,先於 `pairs` 元素與 `opt` 之檢核及任何計算 | 同 | V17 |
| `calcMacd` 之 `invalid data` | 不變 | 不變(內部不變式,第 694 項裁示保留) | — |

## 最近一次驗證(2026-12-04,`calcLinFit`:線性迴歸之配適之決定係數;Gitea #279、排程第 872 項;對版本 1.0.85)

- 範圍:新增 `src/calcLinFit.mjs`(各期對數收盤之最小平方直線之決定係數 `rsq`;計算委由 w-statistic 之 `rollingCorr`,規則 R-LIN-01～R-LIN-08)、聚合匯出、新測試檔 `unit-calcLinFit`、README 一節、規則帳本 §7 與盤點數之更新;既有 27 個 calc、`dataConvert`、`dataCalibrate`、`resolvePeriods`、`periodInfo` 之程式碼不動;`package.json` 不動(w-statistic 已為相依,`^1.0.97` 即含 `rollingCorr`).
- 全套 `npm test`(`--parallel`):**1250 通過、0 失敗、1 略過**(改前同環境 1215/0/1;+35 = `unit-calcLinFit` 25 + `unit-contract` 6〔1 個 calc × (4 情境 + 純函式 + 2 根)〕+ `unit-intervalSec` 1 + `unit-calcOpt` 3〔O4 站點全集 1、O5 非預期輸入 2〕;略過者同前:檔案符號連結案,本機無權限).改動之既有測試檔 5 個,皆只增列 `calcLinFit` 或改計數字面(`unit-contract` 清單、`unit-intervalSec` 之 `LENS`、`unit-calcOpt` 之總數與無宣告選項者清單、`unit-optStrict` 之 calc 總數 4 處、`unit-errMsg` 之掃描檔數 35 → 36).
- 修前紅(改前之 `src`):改過之既有測試檔紅 19 項(`unit-contract` 7、`unit-intervalSec` 9、`unit-calcOpt` 1、`unit-optStrict` 1、`unit-errMsg` 1);`unit-calcLinFit` 以 `export default undefined` 之佔位模組跑,25 案全紅.
- 變異 31 項(鏡像根;錨點須恰中 1 次;每項跑 `unit-calcLinFit`;原碼對照 25 全綠):殺死 31、存活 0、未判定 0.涵蓋:不平方、全同回 NaN 或 1、只計正相關、乘係數;x 之序號(平方、全 0);窗長 +1、−1、不傳;起算與筆數不足之判定;`time` 取錯根;偷看後一根;多一欄;不取對數、對數改以 10 為底;輸入檢核(`key`、`opt.kp` 下限與整段移除、`v > 0`、`isFinite`、`key` 與資料檢核之先後);不轉傳 `opt`;讀固定欄;`'7day'`、`'30day'` 之根數;全同改以收盤判定;聚合匯出遺漏.
- 數值對拍(參考解 = BigInt 有理數之精確 R²):6 種合成資料(位準 1e-7～1e9、近定值、量化、成段定值)× 全部 9 期與 len 2 之 27,852 窗,最大絕對差 1.8e-15,全部落在 [0, 1];測試內另有次正規數～1.7e308 混雜之案(差不大於 1e-12).提出端另以使用端之現成算法逐值對拍(差 1e-13 量級;其腳本與資料未入庫,本套件未重跑).
- 工具:eslint(本庫 `.eslintrc.js`)對改動之 8 個 `src`/`test` 檔 0 問題;JSDoc(輸出至暫存夾)無 ERROR/WARN,`@example` 之值以實跑核對;`Grep "resolvePeriods\(KP, opt\)" src` 26 站、`Grep "opt.intervalSec=14400" src` 29 檔、`Grep "getOptReader" src/calcLinFit.mjs` 0 站、`Grep "from 'simple-statistics\|from 'jstat\|ml-regression" src` 0 站、`Grep "w-statistic/src/rollingCorr" src` 1 站.
- dist 與發布包:`node toolg/gDistRollup.mjs` 建置成功(`rollingCorr` 打包在內);改前、改後 dist 之既有匯出於合成資料上 114 項輸出逐字相同(只多 `calcLinFit`),改後 dist 之 `calcLinFit` 與 `src` 逐值相同;`npm pack` 解開、自建 `node_modules`、掛模組解析守門,`main`(UMD)與 `src` 兩入口皆匯出 35 個、結果相同.驗後 `dist/` 已還原為改前之檔(由發布流程重建).
- 效能(合成資料、全部 9 期、5 次取最小;i7-12700、Node 24):2,971 根約 0.17 秒、20,000 根約 0.94 秒(`'7day'` 一期 0.11 秒、`'30day'` 0.37 秒);為包裝 `rollingCorr` 每窗複製與縮放之代價,本輪接受,不得在本套件自寫迴歸(R-LIN-04).

## 最近一次驗證(2026-12-04,第 872 項續:週期表之鍵名安全;與 `calcLinFit` 一併發布,對版本 1.0.85)

- 範圍:`resolvePeriods` 之週期表走訪改為單一入口 `eachPeriod`(只走訪自有可列舉字串鍵)、建表改定義自有屬性、空表以鍵數判定(R-PER-27);27 個 calc(`calcOrig` 除外)之 32 處走訪改用之;README 增行為修正節.修正之缺陷:`{ length: 2 }` 之類退回內建表、鍵名 `__proto__` 回 `[]`.
- 全套 `npm test`(`--parallel`):**1293 通過、0 失敗、1 略過**(上一輪 1250/0/1;+43 = `unit-kpLabels`);發布包解開、自建 `node_modules` 之目錄亦 1293/0/1,新測試檔連跑 10 次皆 43/0.改動之既有測試 1 處:`unit-resolvePeriods` 之具名匯出清單增列 `eachPeriod`.
- 一般鍵名之對拍(改前、改後;語料 = 既有全套測試實際傳入之 96 個 `opt.kp` 值與 43 個第 1 參數表〔插樁收集〕,× 28 個 calc × 2 組合成資料,另內建表與 `intervalSec`):5,766 組輸出逐字相同(含錯誤訊息);工具自驗:改前對改前 0 差,植入「鍵序反轉」「少一期」「值加 1」分別報 207、5492、2125 差.
- 修前紅:`unit-kpLabels` 對改前 `src` 43 案紅 39(通過之 4 案為行為不變之守門案:站點全集、值無效整表視為未給、繼承鍵、一般鍵名固定預期值).
- 變異 43 項全殺(32 個 calc 走訪點各改回 lodash `each`;`resolvePeriods` 內 11 項);`calcLinFit` 上一輪之 31 項重跑仍全殺.
- dist 與發布包:建置成功;既有匯出於合成資料上與改前 dist 逐字相同、27 個 calc 於改後 dist 認特殊鍵名;解開之發布包 `main` 與 `src` 皆匯出 35 個、結果相同(模組解析守門);驗後 `dist/` 還原.

## 最近一次驗證(2026-12-04,`calcLinFit` 證據之敘述之補充;文件案,對版本 1.0.86)

- 範圍:`src/calcLinFit.mjs` 之 JSDoc、README 之 Evidence 一條、規則帳本之 `calcLinFit` 列與 §7 與 R-LIN-06 之證據之敘述,補入每根 1day、7 根(`opt.kp: { '7day': 7 }`)之 `rsq` 亦經確認且區隔力勝過 `calcMomz` 之 `er`,並載明定位(供參考之實例)、驗證之情境(標的之類型與量級、三段期間之性質、真值之標註與參數、目標、位階之處理、比較之對象)與須重驗之提醒;程式碼不動.提出端回報(本套件未重驗其研究端程式):其 42 根效率比於數十個標的之 4 小時線資料上與 `calcMomz` 之 `er`(期別 `'7day'`)逐值相同(分母為 0 時前者無值、後者為 0),故情境①之比較對象寫為 `calcMomz` 之 `er`;情境②之 6 日效率比未見逐值核對之回報.
- 全套 `npm test`(`--parallel`):1293 通過、0 失敗、1 略過(同改前;略過者為既有之符號連結案).JSDoc(輸出至暫存夾,不改 `docs/`)無 ERROR/WARN;eslint(`src`、`test`、`toolg`)0;去識別掃描與私名守門皆無使用端之專案名、個別標的之名、本機路徑、內網位址與研究數字.未發布.

## 最近一次驗證(2026-12-04,`calcDirChangeAdp` 併第 880 項;Gitea #299;對版本 1.0.87)

- 範圍:提出端之 patch(`calcDirChangeAdp`,13 檔)套用後,依裁示改:高低次序收嚴為 `Low <= Close <= High`(訊息 `invalid arr: must have Low <= Close <= High in every element`)、新測試檔改 LF、帳本 §8 標題與 K3 例外之敘述;併第 880 項:新增 `src/chkArr.mjs`,29 個 calc 之公開入口呼叫(R-ARR-01),JSDoc、README 〈Breaking changes〉、帳本 §9 與受影響之條文(R-DIR-05、R-FEA-02、R-LIN-03、R-ADP-06、R-MSG-05、R-PER-16)同步.
- 全套 `npm test`(`--parallel`):**1395 通過、0 失敗、1 略過**(改前 1.0.87 為 1293/0/1;patch 套用後 1334;第 880 項 +61 = `unit-argsArr`).
- 修前紅:最終測試配 1.0.87 之 `src`(新模組以 `export default undefined` 佔位)118 紅(`unit-argsArr` 57、`unit-calcDirChangeAdp` 29、`unit-intervalSec` 9、`unit-contract` 7、`unit-argsV19` 4、其餘各 1～2),1271 通過、1 略過;最終測試配「patch 套用後、第 880 項與次序收嚴前」之 `src` 73 紅(`unit-argsArr` 59、`unit-argsV19` 4、`unit-calcDirChangeAdp` 2、`unit-calcLinFit` 2,`unit-calcDirChange`、`unit-calcDown`、`unit-calcMomz`、`unit-calcFlow`、`unit-calcVolx`、`unit-errMsg` 各 1),1322 通過、1 略過.
- 變異 40 項(鏡像根;錨點須恰中指定次數;每項跑全部測試;未改之基準 1395/0/1):殺死 40、存活 0.含 `chkArr` 14(判型改標籤、拿掉 try/catch、訊息、放行 `null`/數字、`console` 輸出、恆不拒、各 calc 拿掉或移位呼叫、空陣列亦拒)、次序收嚴 6、`calcDirChangeAdp` 之定義與檢核 20.
- L3 對拍(1.0.87 之 `src` 對最終 `src`):既有 28 個 calc × 12 組資料(含 `[]`、含無效根)× 3 個 key × 14 種 opt 與 `dataConvert`(寫出之檔與回傳列)共 14,113 案逐位相同(含 reject 訊息),差異 0;工具以 3 項變異自驗皆判為不同.
- 工具:eslint(`.eslintrc.js`)對 `src`、`test`、`g.mjs` 0 問題;JSDoc 無 ERROR/WARN,`@example` 實跑相符.
- 全套另連跑 5 次(`--parallel`)、`--no-parallel` 1 次、`npm pack` 解開之目錄 1 次,皆 1395/0/1;乾淨目錄 `--offline` 安裝後聚合匯出含 `calcDirChangeAdp`(29 個 calc).
- 外審:未取得(審查者之額度皆用盡);第 880 項與次序收嚴之改動僅經本輪自查.

### 前段(提出端之驗證紀錄,隨 patch 附入;其「Low <= High」之述已由本節取代)

- 範圍:新增 `src/calcDirChangeAdp.mjs`(規則 R-ADP-01～R-ADP-09)、聚合匯出、新測試檔 `unit-calcDirChangeAdp`(29 案)、README 一節、規則帳本 §8 與盤點數之更新、經驗第 91 ~ 95 條;既有 28 個 calc、`dataConvert`、`dataCalibrate`、`resolvePeriods`、`periodInfo` 之程式碼不動;`package.json` 不動(只用已有之 `lodash-es`、`wsemi`).
- 全套 `npm test`(`--parallel`):**1334 通過、0 失敗、1 略過**(改前同環境 1293/0/1;+41 = `unit-calcDirChangeAdp` 29 + `unit-contract` 6〔1 個 calc × (4 情境 + 純函式 + 2 根)〕+ `unit-intervalSec` 1 + `unit-calcOpt` 3〔O4 站點全集 1、O5 非預期輸入 2〕+ `unit-kpLabels` 2〔K4 之參數物件類 1、特殊鍵名 1〕).略過者同前:檔案符號連結案,本機無權限.改動之既有測試檔 7 個,皆只增列 `calcDirChangeAdp` 或改計數字面:`unit-contract` 之清單、`unit-intervalSec` 之 `LENS` 與 `LABELS`(各每根秒數增 84 根之標籤)、`unit-calcOpt` 之總數與無宣告選項者清單、`unit-optStrict` 之 calc 總數 4 處、`unit-errMsg` 之掃描檔數 36 → 37、`unit-kpLabels` 之 `PARAM` 與站點全集 27 → 28 及 K4 前提之訊息正規式(依 calc 區分).
- 修前紅(最終測試配改前之 `src`,新模組以 `export default undefined` 佔位):全套 52 紅(`unit-calcDirChangeAdp` 29、`unit-contract` 7、`unit-intervalSec` 9、`unit-calcOpt` 3、`unit-kpLabels` 2、`unit-optStrict` 2);`unit-errMsg` 之掃描檔數 37 於無新檔之 `src`(36 個)紅 1.
- 變異 41 項(鏡像根;錨點須恰中 1 次;每項跑 `unit-calcDirChangeAdp`、`unit-contract`、`unit-intervalSec`、`unit-kpLabels`;原碼對照 335 全綠):殺死 40、存活 1、未判定 0.涵蓋:窗平均之分母與倍數、窗和之起點(少算、多算)、翻轉判定之等號(下跌、上漲各一)與符號方向與加減式、翻轉時 `ext` 不改記與轉折點取當根(各兩個方向)、創新高與創新低不更新、起始方向、起算根、第一次翻轉前輸出、絕對值、分母改 th 與 `log1p` 與只用當根振幅比、分母為 0 之守門、比值溢位之守門、高低次序檢核、欄位檢核之放寬(0、非有限)、倍數檢核之放寬與 `isenum` 移除與缺漏放寬、len 缺漏與收嚴、`time` 錯位、偷看下一根、忽略 `opt`、內建表之窗長與倍數、期別標籤、回傳之 len、振幅比之分母.存活者:M36(倍數不轉為數值:輸出不變之等價變異,乘法時字串自動轉型).首輪(40 項)存活 5 項:內建倍數(補「內建表之值同窗 84、倍數 1 之參考解」一案後轉紅)、`len` 下限之冗餘檢核與 `isPlainObject` 之冗餘檢核(皆為 `resolvePeriods` 之 `chkKp` 已保證者,移除冗餘後不再列變異)、倍數不轉數值(等價:乘法時字串自動轉型)與一變異設計之誤(等價).
- 與參考解對拍:測試內獨立參考解(另一種寫法)7 組資料 × 窗 7 種 × 倍數 6 種 = 294 格、逾 2 萬筆,相對差不大於 1e-9;退化與接近奇異之對抗案例逐類實測(R-ADP-08).與成品之逐位對拍為提出端之驗證(腳本與資料不入庫);本庫以成品變體之 sha256 快照(6 組、約 1 萬筆,逐位)釘住.
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN,`@example` 之值以實跑核對;`Grep "resolvePeriods\(KP, opt\)" src` 27 站、`Grep "opt.intervalSec=14400" src` 30 檔、`Grep "getOptReader" src/calcDirChangeAdp.mjs` 0 站、`Grep "from 'simple-statistics\|from 'jstat\|ml-regression" src` 0 站.
- 效能(合成資料、期別 84 根、中位數;本機、Node 24;依機器而異):2,971 根約 1 毫秒、20,000 根約 7 毫秒(窗 14 約 4 毫秒);逐根直接加總窗內 rr,代價與窗長成正比.
- 去識別:新增之 JSDoc、README、帳本與狀態無使用端之專案名、個別標的之名、本機路徑、內網位址與研究之數字與日期.

## 最近一次驗證(2026-12-04,`calcBreakAge`;對版本 1.0.88)

- 範圍:新增 `src/calcBreakAge.mjs`(規則 R-BRK-01～R-BRK-09)、聚合匯出、新測試檔 `unit-calcBreakAge`(27 案)、README 一節、規則帳本 §10 與盤點數之更新(索引、R-PER-01/13/27、R-FEA-10/11、R-OPT-04/05/10、R-MSG-04、R-ARR-01～03)、經驗第 99 ~ 104 條;共用測試之計數同步(`unit-argsArr`、`unit-calcOpt`、`unit-contract`、`unit-errMsg`、`unit-intervalSec`、`unit-kpLabels`、`unit-optStrict`);既有 29 個 calc、`dataConvert`、`dataCalibrate`、`resolvePeriods`、`periodInfo` 之程式碼不動;`package.json` 不動(只用已有之 `lodash-es`、`wsemi`).
- 全套 `npm test`(`--parallel`):**1436 通過、0 失敗、1 略過**(改前 1.0.88 為 1395/0/1;+41 = `unit-calcBreakAge` 27 + `unit-contract` 6〔1 個 calc × (4 情境 + 純函式 + 2 根)〕+ `unit-calcOpt` 3 + `unit-argsArr` 2 + `unit-kpLabels` 2 + `unit-intervalSec` 1).
- 修前紅(最終測試配改前之 `src`,新模組以 `export default undefined` 佔位):全套 47 紅(`unit-calcBreakAge` 26〔另 1 案為資料集之前提,不呼叫被測函數〕、`unit-intervalSec` 9、`unit-contract` 7、`unit-kpLabels` 2、`unit-argsArr` 1、`unit-calcOpt` 1、`unit-optStrict` 1),1383 通過、1 略過;另 6 案因測試迴圈取自聚合匯出,於改前不存在.
- 變異 45 項(鏡像根;錨點須恰中 1 次;每項跑 `unit-calcBreakAge`、`unit-contract`、`unit-intervalSec`、`unit-kpLabels`、`unit-argsArr`、`unit-errMsg`、`unit-calcOpt`、`unit-optStrict`;原碼對照 597 全綠):殺死 43、存活 2(皆為預期之等價變異:單調佇列之同值淘汰 `<=`→`<`、`>=`→`>`,經驗第 104 條).涵蓋:嚴格不等(上緣、下緣)、窗之起訖(最高與最低各自多含一根、少含一根、含當根)、起算根(提前、延後)、`cap`(`min` 改 `max`、封頂值加 1)、`j` 之更新(齡以 1 起算、取前一根、只記第一次突破)、無值之條件、上下兩側只留一側、佇列(淘汰方向、隊首不出窗、漏收部分根)、因果(偷看下一根、前一根收盤、`time` 取前一根)、容差(相對 1e-12、絕對 1e-9)、`opt.kp` 與輸入之檢核(`cap`、`len`、正數、有限、高低涵蓋收盤)、內建表之三值、`chkArr`.
- 與參考解對拍:測試內獨立參考解(依定義式、窗以 `slice` 與 `reduce` 取、自 t 往回找最近之突破根、不用滑動窗)9 組資料(隨機、低波動、震盪、單調上升與下降、整數格點〔收盤常恰等於前段最高或最低〕、高低收全同之漫步、凍結段、快照式)× len 7 種 × cap 6 種 = 378 格逐位置相同;對抗案例逐類實測(R-BRK-03、R-BRK-08).與成品之逐位對拍為提出端之驗證(腳本與資料不入庫);本庫以兩個成品之變體之 sha256 快照(8 組、16,310 筆,逐位)釘住.
- 工具:eslint(`.eslintrc.js`)對 `src`、`test`、`g.mjs` 0 問題;JSDoc(`jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN,`@example` 之值以測試案(〈B1 手算例(JSDoc 之例)〉)逐值核對;`Grep "resolvePeriods\(KP, opt\)" src` 28 站、`Grep "opt.intervalSec=14400" src` 31 檔、`Grep "eachPeriod\(kp," src` 37 站、`Grep "getOptReader" src/calcBreakAge.mjs` 0 站、`Grep "Math\." src/calcBreakAge.mjs` 0 站、`Grep "from 'simple-statistics\|from 'jstat\|ml-regression" src` 0 站.
- 效能(合成資料、len 42、中位數;本機、Node 24;依機器而異):2,971 根約 1 毫秒、20,000 根約 4 毫秒、200,000 根約 36 毫秒;len 5000 於 20,000 根約 3 毫秒(單調佇列,與 len 無關).
- 去識別:新增之 JSDoc、README、帳本與狀態無使用端之專案名、個別標的之名、本機路徑、內網位址與研究之數字與日期.
