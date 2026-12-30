# 狀態:較早之歷輪紀錄

本檔由 `state_rounds_20261222.md` 於 2026-12-30 續拆(只搬移、未改寫),2026-11-28(第 694 項)至 2026-12-02(第 795 項),依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 最近一次驗證(2026-11-28,第 694 項修正輪:`keysIn`、`params`、`keyIn` 為 K3 之例外,對 HEAD 與第 694 項之工作樹)

- 範圍:主控 2026-11-28 裁示並登記於 dspec〈決定資料口徑之 opt 比照〉:`dataConvert` 之 `opt.keysIn`(含無效元素)、`dataCalibrate` 之 `opt.params`、`opt.keyIn` 給了而無效即 reject(R-OPT-03 ④、R-OPT-07、R-OPT-08);同一輪亦裁示 acorn 之 AST 掃描維持、V19 之新增描述詞收錄、`resolvePeriods` 之 `invalid kp[<標籤>]` 保留.下節〈第 694 項〉之行為改變表已改為現行處置.
- 全套 `npm test`(`--parallel`)一次:**1115 通過、0 失敗、0 略過**(HEAD 1051 + `unit-errMsg` 30 + `unit-optIo` 34);eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN;L0e 掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.
- HEAD 之既有測試檔(1051 案,未改)對現行 `src`:1030 通過、21 失敗——21 案即訊息字面改變之已知差異(各 calc 之訊息斷言 18、`pickValue` 2、`dataCalibrate` 之 pair 與 opt 檢核 1),已改寫為逐字斷言;其餘原樣通過.
- 修前紅:本輪最終測試對第 694 項之 `src`(鏡像根):312 案中 14 紅(例外鍵之 9 案〔含函數型 `opt` 2 案〕、`unit-dataCalibrate` 1、`unit-dataConvert` D8 之 keysIn 2、`unit-intervalSec` S9 之 keysIn 1、`unit-errMsg` 之樣板運算式釘住 1〔`dataConvert` 元素索引樣板多 1 站〕),298 綠.
- 變異(手動植入於鏡像根;錨點須恰中 1 次;無摘要者判未判定):33 項(含「整檔改回第 694 項之依 K3 改用預設版」2 項、`keysIn` 15、`params` 8、`keyIn` 與 `readKey` 8)**全數殺死**.
- 等價對拍(L3;暫存腳本,未入庫):HEAD、第 694 項版、現行三方,合法輸入(含未給之寫法)`dataConvert` 36 案(輸出樹雜湊與回傳列)、`dataCalibrate` 90 案(含 `calcFn` 呼叫序列)逐位相同;無效輸入之三方處置即行為改變表之依據.工具自驗(多寫一檔、少寫一檔、改一個數字、`calcFn` 多收一鍵、舊對舊負對照)通過.
- 還原:第 694 項移除之 3 案(`unit-dataConvert` D8 之 keysIn 2 案、`unit-intervalSec` S9 之 keysIn 1 案)原文還原(兩檔與 HEAD 相同).
- 下游:w-trade-strategy(HEAD 63c0770)之呼叫傳字串之 `keyIn`、非空之 `params`,`keysIn` 經其 `validateDef` 將 `[]` 正規化為 `['none']` 後傳入,正常定義不受影響;其不檢 `keysIn` 元素之種類,使用端定義若寫 `keysIn: ['']`,本版起由 `dataConvert` reject(原靜默改用 `['none']`).

## 最近一次驗證(2026-11-28,第 694 項:固定訊息、`calcMacd` 除錯輸出移除、`dataConvert`/`dataCalibrate` 之 opt 以 `getOptReader` 宣告,對 HEAD)

- 全套 `npm test`(`--parallel`)一次:**1107 通過、0 失敗、0 略過**(HEAD 為 1051;+56 = `unit-errMsg` 30 + `unit-optIo` 29 − 3〔`unit-dataConvert` D8 之 keysIn 2 案、`unit-intervalSec` S9 之 keysIn 1 案,改由 `unit-optIo` 涵蓋〕);另 `--no-parallel` 一次:1107 通過.
- HEAD 之既有測試檔(1051 案,未改)對新 `src`:1027 通過、24 失敗,24 案即下列行為改變表之已知差異:各 calc 之訊息斷言 18(`calcAtr` 3、`calcAdx` 3、`calcSupertrend` 3、`calcVortex` 3、`calcBbpb`、`calcDonchian`、`calcKdj`、`calcIchimoku`、`calcKeltner`、`calcRsi` 各 1)、`pickValue` 2、`dataCalibrate` 之 pair 與 opt 檢核 1、`dataConvert` D8 之 keysIn 2、`unit-intervalSec` S9 之 keysIn 1;該 24 案已改寫並註明(訊息改為逐字斷言;keysIn、params、keyIn 之 reject 案改由 `unit-optIo` 依 K3 斷言).其餘 1027 案原樣通過.
- 修前紅:新測試(`unit-errMsg`、`unit-optIo`)對 HEAD 之 `src`(鏡像根,只複製檔案):59 案中 48 紅、11 綠(綠者為守門:合法資料不受影響、掃描器自測 3、`new Error` 之實參種類與 `throw` 之對象〔HEAD 亦合規〕、`keysIn` 合法與未給、`denyOutput` 只收布林、`funAddKeysIn` 合法、合法輸入之輸出不變).
- 變異(手動植入於鏡像根〔只複製檔案〕;錨點須恰中 1 次〔依檔內換行 CRLF/LF 轉換〕;語法錯誤判未判定;無摘要者判未判定):**210 項,殺死 205、存活 5、未判定 0**.逐站 3 型 × 55 站 = 165:①回顯值 55 全殺;②索引錯位(`i` → `i + 1` 等)55 全殺;③欄名錯置 54 殺、1 存活(`calcKeltner` 之 `i < len` 迴圈內 `Close` 檢核——不可達之防禦檢查,以 n 1~60 × 各索引 × 9 種無效值 × 3 欄共 48,222 次 reject 實證不經此站,等價);另手選 45 項(`pickValue` 3、`calcMacd` 2、`dataCalibrate` pairs 4 與 opt 24、`dataConvert` opt 12)殺死 41、存活 4(`threshold`、`thresholdAbs`、`nSweep` 不經 `Number()`:數字字串由比較與迴圈之隱式轉型得同值,74 案對拍差異 0;`denyOutput` 之 `=== true` 改為真值判斷:`rd` 只回布林或預設 `false`,不可區分;皆等價,保留 `Number()` 為 K4 之明示).初跑存活之「`nSweep` 預設輪數改取 `optMethodInit` 之鍵數」為測試缺口,補 3 個斷言後轉紅.以改前之測試檔(HEAD 之 test)重跑同批變異:回顯值型 55 項處理 50 項(逾時中止)全數存活;手選 44 項殺死 6(基準有 24 案紅,殺死判準為失敗數大於基準)、存活 38,即新測試補到之洞.
- 等價對拍(L3;暫存腳本,未入庫):HEAD 之 `src` 複本對現行 `src`:A. 27 calc × 9 序列(含震盪、定值、單調、近 0、3 根、1 根、空陣列)× 合法選項(逐鍵逐值與組合共 74 組)共 **14,337 案輸出逐位相同**(序列化區分 `NaN`、`±Infinity`、`-0`、`undefined`、鍵序,錯誤以訊息比對);B. 27 calc × 8 欄 × 7 個索引 × 7 種無效值共 **10,976 案**:兩版 reject 與否一致,不 reject 者(8,498)輸出逐位相同,reject 者(2,478)中舊訊息為回顯形狀者(1,946)新訊息之欄名與索引等於植入位置,舊訊息本非回顯形狀者(532:特徵族等)新舊逐字相同;差異 0;C. `dataConvert` × `keysIn`(13 種)× `denyOutput`(9 種)× `funAddKeysIn`(7 種)共 **819 案**:輸出樹(檔名清單與各檔內容之雜湊)、回傳列、console 輸出,差異 0(另 252 案為預期差異:`keysIn` 含無效元素,舊 reject 固定訊息、新同未給);D. `dataCalibrate` × 8 鍵逐鍵單因子(含 `calcFn` 收到之呼叫序列)共 **140 案**,差異 0(另 64 案為預期差異:`params` 12、`keyIn` 10、`optMethodRef` 4、`mags` 14、`threshold` 8、`thresholdAbs` 8、`nSweep` 8,新版皆同未給;`nSweep: Infinity` 於舊版為無窮迴圈,未入對拍).工具自驗(以包裝後之新版跑精簡子集):改一個數字、多一欄、訊息改字、索引錯一、多 reject、輸出夾多寫一檔、少寫一檔、改一個字元、`calcFn` 收到之 `optMethod` 多一鍵,8 型 9 項皆判為不同;舊對舊(A)14,337 案差異 0.
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.
- 下游盤點(只查不改):w-trade-strategy(`git grep` HEAD 63c0770)之 `src`、`test`、`toolg` 內無任何比對舊訊息字面(`invalid h[`、`invalid c[`、`invalid cPrev[`、`invalid opt.params[`、`invalid opt.keyIn[`、`invalid pair.…`、`invalid value[`、`invalid opt.keysIn[` 等)之處;僅 `dist/w-trade-strategy.umd.js` 與 `docs/dist/…` 內有舊字面,為打包進去之本套件舊版原始碼,非比對.其呼叫:`dataConvert` 之 `opt` 為 `{ funAddKeysIn: <函式或 null>, keysIn: <非空字串陣列>, denyOutput: true | 未給 }`、`dataCalibrate` 之 `opt` 為 `{ keyIn: <字串>, params: Object.keys(optMethodInit), optMethodRef: <物件>, funLog: <函式或 null> }`,皆為合法值,輸出不變、無新增警告;其 `buildParams` 以 `rs[i].periods` 等為回傳列,未受影響.
- 行為改變表(站點或入口 × 舊處置 × 新處置 × 規格條目):

| 站點或入口 | 舊處置 | 新處置 | 規格條目 |
|---|---|---|---|
| 16 個 calc 逐根欄位檢核之訊息(55 站;`isNumber` 不過者) | `invalid h[<值>]`、`invalid l[<值>]`、`invalid c[<值>]`、`invalid cPrev[<值>]`、`invalid hPrev[<值>]`、`invalid lPrev[<值>]`、`invalid o[<值>]`、`invalid vol[<值>]`、`invalid tb[<值>]`、`invalid qv[<值>]`、`invalid nt[<值>]`、`invalid c0[<值>]`、`invalid c1[<值>]`、`invalid v[<值>]`(方括號內為輸入值;值為符號時拋 `TypeError`、為 `toString` 拋錯之物件時外洩其訊息) | `invalid arr[i].<欄名>: must be a number`(`i` 為持有無效值之根,欄名 ∈ `Open`、`High`、`Low`、`Close`、`Volumn`、`TakerBuyBaseAssetVolume`、`QuoteAssetVolume`、`NumberOfTrades`);被檢核之根與欄位、拒絕之時點不變 | V19、V20、R-MSG-01 |
| `pickValue` 量級防呆(絕對值超過 1e15) | `invalid value[<值>]` | `invalid arr[i][key]: must be a number with an absolute value of at most 1e15`(`i` 為原陣列索引) | V19、V20、R-MSG-02 |
| `dataCalibrate` 之 pairs 元素無效 | `invalid pair.keyOutSrc[<值>]`、`invalid pair.keyOutRef[<值>]` | `invalid pairs[i].keyOutSrc: must be a non-empty string`、`invalid pairs[i].keyOutRef: must be a non-empty string` | V19、V20、R-MSG-02 |
| `calcMacd` 之 `invalid data` 前之除錯輸出 | `console.log` 傾印 `vs`、`i`、`f`、`s` | 無輸出(訊息 `invalid data` 不變) | V20、R-MSG-03 |
| `dataConvert` 之 `opt.keysIn` 給了而非非空陣列(`'Close'`、`5`、`{}`、`[]` 等) | 靜默視為未給,改用 `['none']` | reject `invalid opt.keysIn: must be a non-empty array of non-empty strings`,先於任何計算與寫檔 | K3 之例外、R-OPT-07 |
| `dataConvert` 之 `opt.keysIn` 含非非空字串之元素 | 長度 ≥ 2 或元素非空值者 reject `invalid opt.keysIn[i]: …`;長度 1 而元素為空值(`['']`、`[null]`)者靜默視為未給 | 一律 reject `invalid opt.keysIn[i]: must be a non-empty string` | K3 之例外、R-OPT-07 |
| `dataConvert` 之 `opt.denyOutput` 非布林(`1`、`'true'`、物件等) | 只 `=== true` 禁寫出,其餘寫出 | 同(寫出),`opt.debug` 為 `true` 時多一則警告;預設值由 `null` 改為 `false`(行為相同) | K3、K5、R-OPT-07 |
| `dataConvert` 之 `opt.funAddKeysIn` 非函式 | 視為不轉換 | 同,`opt.debug` 為 `true` 時多一則警告 | K3、R-OPT-07 |
| `dataCalibrate` 之 `opt.params` 給了而無效(非陣列、空陣列、含非空字串以外之元素) | reject `invalid opt.params[<值>]`(含輸入值) | reject `invalid opt.params: must be a non-empty array of non-empty strings` | K3 之例外、V19、V20、R-OPT-08 |
| `dataCalibrate` 之 `opt.keyIn` 給了而無效(非非空字串) | reject `invalid opt.keyIn[<值>]`(含輸入值) | reject `invalid opt.keyIn: must be a non-empty string` | K3 之例外、V19、V20、R-OPT-08 |
| `dataCalibrate` 之 `opt.params`、`opt.keyIn` 為 `null` | reject `invalid opt.params[null]`、`invalid opt.keyIn[null]` | 視為未給,取預設 | V5、R-OPT-08 |
| `dataCalibrate` 之 `opt.optMethodRef` 非物件(字串、數字、`null`、陣列等) | 原樣傳入參考側 calcFn(`null` 時 `Object.keys` 拋 `TypeError` 而 reject) | 視為未給(`{}`) | K3、R-OPT-08 |
| `dataCalibrate` 之 `opt.mags` 含數字字串 | 以字串傳入 calcFn 為候選之值(`-m` 為數值) | 轉為數值後使用 | K4、R-OPT-08 |
| `dataCalibrate` 之 `opt.mags`、`threshold`、`thresholdAbs`、`nSweep` 為非預期之值(非陣列、含非數值元素、`NaN`、`'abc'`、布林、非整數或負數之 `nSweep` 等) | 流入搜尋、比較與迴圈(`nSweep: Infinity` 為無窮迴圈;負數、`NaN`、`'x'` 為 0 輪;`1.5` 為 1 輪) | 視為未給,改用預設(`nSweep` 為 0 者仍為不搜尋) | K3、R-OPT-08 |
| `dataConvert`、`dataCalibrate` 之依 K3 之 opt 鍵(`funAddKeysIn`、`denyOutput`、`optMethodRef`、`mags` 等)之存取器拋錯 | reject 拋出者之訊息 | 視為未給,不 reject、不警告 | V11、R-OPT-07、R-OPT-08 |
| `keysIn`、`params`、`keyIn` 之鍵或元素讀取拋錯、`opt` 為已撤銷之 Proxy | reject 拋出者之訊息或 `TypeError` | reject 該鍵之固定訊息(`opt` 已撤銷者:`dataConvert` 為 keysIn 之訊息、`dataCalibrate` 為 params 之訊息) | K3 之例外、V11、R-OPT-04、R-OPT-07、R-OPT-08 |

## 最近一次驗證(2026-11-30,第 753 項:`dataConvert` 寫檔失敗不靜默,對版本 1.0.75 之 HEAD)

- 相依:`wsemi` 由 1.9.87 升至 1.9.88(只此一項;`package.json` 之下限同升;`package-lock.json` 之根版本隨 `npm i` 同步為 1.0.75).
- 全套 `npm test`(`--parallel`)一次:**1143 通過、0 失敗、1 略過**(略過者為 `unit-dataConvertWrite` 之符號連結案:本機無建立檔案符號連結之權限;該行為依 rename 語意載於 JSDoc 與 README,**本機未實測**).新增 `unit-dataConvertWrite` 29 案;單獨連跑 20 次皆 28 通過、1 略過.改動之既有測試:無.
- 修前紅:新測試對改前之 `src`(鏡像根):22 紅、6 綠(綠者為行為保持之守門案:正常路徑逐位元組、舊檔取代、建夾、硬連結、`denyOutput`、`fdSelfData` 非字串)、1 略過.
- 變異 21 項(植入於鏡像根;錨點須恰中 1 次;無摘要者判未判定):新測試殺死 21、存活 0、未判定 0;含拿掉 `chkFsResult`、改回直接寫目標、啟用 `fallbackOverwrite`、`retries: 0`、吞錯、訊息帶原錯誤、遺失 `code`、轉 JSON 不包 `try`、拿掉或後移 NUL 檢查、失敗後續寫最後才拋.改前之測試檔(`unit-dataConvert`、`unit-optIo`、`unit-intervalSec`)只殺死 2 項(輸出格式).
- 等價對拍(L3;暫存腳本,未入庫):改前對改後,同一輸出路徑,雜湊整個輸出樹(清單與各檔內容)、回傳列、拒絕訊息與 `console` 輸出:202 案(27 個 calc × 7 種資料,另 13 案:雙 `keysIn`、既有舊檔、多層與不存在之夾、日線、`funAddKeysIn`、`denyOutput`、非有限值、`byPeriod`、無效輸入、各型 `time`),新版寫出 5,657 檔、48.4 MB,**差異 0**;工具以多寫一檔、少寫一檔、改一個數字三種變異自驗皆判為不同.
- 耗時(合成資料 68 檔、7.9 MB,交錯各 7 次中位數):改前 166 毫秒、改後 191 毫秒(1.15 倍).
- 工具:eslint(`.eslintrc.js`)對改動之 `src`、`test` 檔與 `g.mjs` 0 問題;JSDoc(輸出至暫存夾)無 ERROR/WARN;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN;rollup 建置至暫存夾成功,以產物實跑寫檔與寫入失敗皆如源碼(`dist/` 未動).

## 最近一次驗證(2026-11-30,第 753 項收尾輪:組成檔名之段與完整路徑)

- 主控裁定:組成檔名之各段以 `isFileName` 拒收(R-IO-04);整組輸出維持每檔各自原子(R-IO-01),README 載明.
- 全套 `npm test`(`--parallel`)一次:**1166 通過、0 失敗、1 略過**(略過者同上節之符號連結案).`unit-dataConvertWrite` 由 29 案改為 52 案(刪 1:檔名段含 NUL 於寫檔時失敗者,改由 W8 之入口拒收涵蓋;增 24);`unit-errMsg` 之樣板運算式清單 `dataConvert.mjs` 增 4 站(位置索引 `i`、`j`).其後僅改測試字串之引號(lint),另重跑受影響檔.
- 修前紅:本輪最終之 `unit-dataConvertWrite` 對本輪改前(第 753 項前一輪完成時)之 `src`:33 通過、18 紅、1 略過;新增 24 案中 18 紅、6 綠(綠者為行為保持:合法名稱、不處理之 deal、原訊息、數值 period、`fdSelfData` 各寫法、無 `getBuiltinModule`).
- 變異:前一輪 21 項重跑全數轉紅;本輪 30 項全數轉紅(含拿掉 `isFileName`、平台判斷反轉、各站拿掉檢核、重讀已檢核之值、拿掉或改錯 `isPathInside`);「`isPathInside` 不給 `opt.path`」於 Node 24 原無可觀察差異而存活,補模擬無 `process.getBuiltinModule` 之案後轉紅.改前之測試只殺死本輪 30 項中之 1 項.
- 等價對拍(L3):202 案(同上節矩陣)對 HEAD 與對前一輪完成版各一次,皆 **差異 0**(5,657 檔);工具以三種變異自驗皆判為不同.
- 下游盤點(只限自有套件;唯讀):自有套件中呼叫 `dataConvert` 者之內建定義 39 筆與其計算函數於 7 種每根秒數下之 69 種期別標籤(檢查 2,047 段),以 Windows 規則 **0 段被拒**;使用端自訂之定義未查.
- 探測:`isPathInside` 對 195 種(輸出夾寫法 × 合法檔名,含相對、磁碟根、UNC、`\\?\`)皆判在內,上層、同層他夾、夾本身、他磁碟、未 resolve 之相對基準皆判不在內.
- 工具:eslint 0 問題;JSDoc(輸出至暫存夾)無 ERROR/WARN;L0e 掃描 44 檔必修 0、待判讀 0;private-guard CLEAN;rollup 建置至暫存夾成功,產物於 CJS 與無 `process` 之沙箱實跑(合法名稱可寫、不可作檔名之段拒收)(`dist/` 未動).

## 最近一次驗證(2026-12-01,第 789 項:改用 wsemi 1.9.91 之新函數,對版本 1.0.78 之 HEAD)

- 相依:`wsemi` 由 1.9.90 升至 1.9.91(只此一項;`package.json` 之下限同升,npm 另補檔尾換行).其他自有套件(w-statistic 1.0.91、w-optimization 1.0.88、w-package-tools 1.1.33)版本不變、共用頂層 wsemi;其所用之 wsemi 函數 1.9.90→1.9.91 無程式改動.本套件實際用到之 wsemi 封閉集 75 檔中有程式改動者:`getOptReader`、`fsWriteTextAtomic`(含 Core、`_fsSafe`、`_fsLink`;另新增內部檔 3 個).
- 改動:整數類選項 8 站改 `rd.int`(R-OPT-09:`calcDown`/`calcMomz` 之 `volLen`、`calcFlow` 之 `scaleWin`/`scaleMin`、`calcVolx` 之 `longMult`/`vrLag`/`vovLen`、`dataCalibrate` 之 `nSweep`),移除 5 個成為孤兒之 `iseint` 匯入;JSDoc、README 依 1.9.91 之讀法與原子寫入(目標為資料夾或連結即拒、無 `err.code`)改寫.
- 全套 `npm test`(`--parallel`)與 `--no-parallel` 各一次:**1170 通過、0 失敗、1 略過**(略過者同前:檔案符號連結案,本機無權限;改由新增之目錄連結案在本機驗證拒收).`unit-dataConvertWrite` 單獨連跑 5 次皆 52 通過、1 略過.
- 升版後未改碼(HEAD 之 src 與測試配 1.9.91):1110 通過、56 失敗——讀取拋錯於 debug 時改為警告(K3 全套之 (h) 與敵意輸入等 37 案)、站點盤點之 Proxy 只記 `get`(16 案)、讀取次數(2 案)、目標為資料夾之 `err.code`(1 案);皆為 1.9.91 之已知變更,已改斷言並註明.
- 修前紅(鏡像根,改動之 8 個測試檔 337 案):配 wsemi 1.9.90 與改前 src:42 紅(讀取拋錯於 debug 時之警告 37〔`unit-calcOpt` O1~O3 24、特徵族 4、`unit-optIo` 之 K3 全套與敵意輸入 8、`unit-resolvePeriods` 1〕、V4 之一般物件 2、寫出目標 2〔目錄連結、資料夾之 `err.code`〕、`nSweep` 警告之預設值描述 1);配 1.9.91 與改前 src:4 紅(`nSweep`、`scaleMin` 警告之預設值描述).反向:改前之測試檔配現行 src:56 紅(同上,rd.int 未增差異).
- 變異 16 項(植入於鏡像根;錨點須恰中 1 次;無摘要者判未判定):殺死 15、存活 1(S14:`nSweep` 0 改 `-0`,等價——L3 中 `-0` 與 `'-0'` 之 dataCalibrate 結果與 0 相同).S12(`nSweep` 加上限 5)初跑存活,為既有測試缺口,補「`nSweep` 7 為 7 輪」後轉紅;S9(`calcMomz` 之預設 31)於完整執行時測試子行程因本機記憶體配給失敗(`Committing semi space failed`)而崩潰,以 `--bail` 判定殺死(第 2 案即紅).
- 等價對拍(L3;暫存腳本,未入庫):讀取層 14 站 × 76 值 × debug 2 × 讀取拋錯 2 共 4,256 案,回傳值差異僅 `nSweep` 之 `-0`/`'-0'` 由 `-0` 改為 0(8 案),警告則數與 `info` 差異 0,警告文字差異僅 `nSweep`、`scaleMin` 之預設值描述;calc 層(HEAD 之 src 對現行 src)8 站 × 44 值共 352 案差異 0;`dataCalibrate` 之 `nSweep` 44 值 × 2 種 `optMethodInit`(含進度輸出)88 案差異 0.工具以 3 項變異(`scaleMin` 之 `<=` 改 `<`、`calcVolx` 之下限 2 改 3、多參數之預設輪數 2 改 3)自驗皆判為不同(首輪語料缺界值與進度輸出而漏判 2 項,補後判出).
- 工具:eslint(`.eslintrc.js`)對改動之 12 檔 0 問題;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN;使用端引用之可解析性 50 個 specifier 全數可匯入.
- 下游(唯讀):w-trade-strategy(HEAD f1a0168)對本套件之呼叫皆傳一般物件字面值,無字面比對本輪改變之警告文字或 `err.code`.

## 最近一次驗證(2026-12-02,第 795 項:K3 例外鍵改 `rd.strict`、`dataConvert` 改 `chkPath(segment)`,對版本 1.0.82 之 HEAD)

- 相依:`wsemi` 1.9.93(已為最新,`npm view wsemi version`;`package.json` 之下限 ^1.9.93 已足),無安裝與升版.
- 範圍(主控定):決定資料口徑者為 K3 例外,給了而無效即拒,現以自寫碼拒收者改 `rd.strict` 統一(R-OPT-10);`dataConvert` 之組成檔名之段改 `chkPath(v, name, { segment: true })`(R-IO-04,收嚴).
- 全套 `npm test`(`--parallel`)一次:**1187 通過、0 失敗、1 略過**(HEAD 為 1170 通過、1 略過;+17 = `unit-optStrict` 14 + `unit-errMsg` 1 + `unit-resolvePeriods` 2;略過者同前:檔案符號連結案,本機無權限);另 `--parallel` 連跑 4 次、`--no-parallel` 1 次,皆 1187 通過、1 略過.eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)0 個 ERROR/WARN;L0e 掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.另一配置(發布包解開之目錄)未再跑:本輪 src 無路徑或內建模組相依之新增,留待主控最末輪全套.
- 修前紅:本輪最終測試配改前之 `src`(鏡像根,只複製檔案):**58 紅**(`unit-calcOpt` O5 26、`unit-optStrict` P1 6、`unit-dataConvertWrite` W8/W9 13、`unit-resolvePeriods` 4、`unit-optIo` 6、`unit-errMsg` 3〔E5 變數實參釘住、樣板運算式清單、chkPath 來源核對〕),其餘為行為保持之守門案(`unit-optStrict` 之 P2 2 案、P3 5 案、`calcOrig` 1 案於改前亦綠;P3 之「每鍵只讀一次」之鑑別力由變異 M01、M02、M08 證明:不共用讀取器即轉紅).已改寫之既有案 = 上列之舊斷言(非一般物件之 `opt` 視為未給/可讀、已撤銷之 Proxy 之訊息、`get` 陷阱、`WIN` 分支、`isFileName` 訊息),皆對應下列行為改變表.
- 變異(手動植入於鏡像根〔`tmp/` 下,只複製檔案〕;錨點須恰中 1 次,否則判失敗;無摘要者判未判定;`--bail`):36 項,**殺死 35、存活 1、未判定 0**.含:`resolvePeriods`/`calcDirChange` 不共用讀取器(每鍵讀兩次)、`readIntervalSec` 忽略傳入之讀取器、`rd.strict` 改寬鬆讀取(`readIntervalSec`、`keysIn`、`params`、`keyIn` 各 1)、`okIntervalSec` 之倍數與上限放寬、回傳不轉數值、`keysIn`/`params` 空陣列放行與不取快照、`SEGMENT_OPT` 不套 segment、`chkSegment` 不拋或不傳選項、六個位置之檔名檢核各移除、`period` 之數值與 bigint 不字串化、各位置訊息之索引或名稱錯置、`keysIn` 元素先檢非空字串之移除、`dataCalibrate` 不檢 `optMethodInit`/`optMethodRef`、`dataConvert` 不檢各 method 之 `optMethod`、`keysIn` 預設值改錯.存活 1 項為等價:M06(`okIntervalSec` 下限 `min: 60` 改 `min: 1`)——`Number(v) % 60 === 0` 與 `min: 1` 合起來之集合同 `min: 60`(正整數且為 60 之倍數),36,034 個輸入(−3000..3000 之整數與其字串、前後空白、`+`、`.0`、`e0` 寫法、非有限、`null`、物件、bigint 等)對拍差異 0.
- 等價對拍(L3;暫存腳本,未入庫):改前之 `src` 對現行 `src`,**13,225 案**非預期差異 0:27 個 calc × 8 組序列(4 組 400/200 根之震盪、定值、單調上升與下降,3 根、1 根、空陣列、一組由收盤價造之序列)× 54 組合法之 `opt`(`undefined`、`null`、`{}`、原型為 `null`、`intervalSec` 之有效與無效值〔含數字字串、0、負、非整數、NaN、布林、陣列、物件、bigint〕、`kp`、`debug`/`funLog`、已移除之 `barsPerDay`、各 calc 之選項鍵、存取器合法與拋錯);`resolvePeriods`、`periodInfo`、`readIntervalSec`;`dataConvert` 13 組 methods × 19 組 `opt` × 3 組序列(整個輸出樹之檔名與每檔 sha256、回傳列、`console` 輸出);`dataCalibrate` 4 組 `optMethodInit` × 16 組 `opt`(含 `calcFn` 呼叫序列).序列化區分 `NaN`、`±Infinity`、`-0`、`undefined`、bigint、鍵序.預期差異(行為改變表):182 案非一般物件之 `opt`(26 個 calc × 7 種)改為 reject `invalid opt: must be a readable object`;39 案 `keysIn: ['a/b']` 之訊息由 `must be a valid file name` 改為 chkPath 之說明.工具自驗:負對照(改前對改前)差異 0;變異「多寫一檔」「少寫一檔」「改一個數字」「訊息改字」「`intervalSec` 放寬(61 通過)」「`keysIn` 預設改變」皆判為不同.
- 下游盤查(只查不改;Grep 自有套件之 `src/`、`test/`、`toolg/`,排除 `node_modules`、`dist`):依賴本套件者只 w-trade-strategy(HEAD 4dd4610;`package.json` 依賴 `^1.0.82`).①其 `src/cfg.mjs`、`src/params/buildParams.mjs` 自 `w-data-trade/src/resolvePeriods.mjs` 匯入 `chkIntervalSec`、`INTERVAL_SEC_MAX`、`INTERVAL_SEC_BASE`(皆未改、仍匯出);測試匯入 `periodInfo`、`spanLabelOf`(未改).②其呼叫 `dataConvert` 之 `opt` 為 `{ funAddKeysIn, keysIn, denyOutput }`、`dataCalibrate` 之 `opt` 為 `{ keyIn, params, optMethodRef, funLog }`(皆一般物件字面值);`optMethod` 以 `{ ...optMethod }`/`omit(...)` 展開(一般物件)或 `null`,不受非一般物件之 `opt` 拒收影響.③其內建定義之檔名段:`keyOut` 105 個、`method` 30 個、`cointpe`/`keyKind` 4 個(`index`、`price`、`ohlc`、`vbs`)、`keysIn` 8 個、期別標籤 137 個(7 種以上每根秒數 × 11 種根數之 `day`/`hr`/`m` 與 `4pct`、`6pct`、`8pct`、`10pct`、`none`)共 285 段,以 `chkPath(segment)` 之嚴格規則 **0 段被拒**(使用端另自訂之定義未查).④其 `src`、`test`、`toolg` 內無任何比對本輪改變之訊息字面(`invalid opt: must be a readable object`、`must be a valid file name`、`must be a single file or folder name`、`invalid opt.keysIn`、`invalid opt.params`、`invalid opt.keyIn`);其 `invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000` 為自身 `chkIntervalSec` 檢核之訊息(釘於 `test/unit-buildParams.test.mjs`,文字未變).其自有之 `src/util/chkPath.mjs`(`chkPathStr`、`pathOptOf`)為其本身之路徑檢測,與 wsemi 之 `chkPath` 無關.
- 工具:使用端引用之可解析性不適用(無安裝、無依賴樹變動).
- 行為改變表(站點或入口 × 舊處置 × 新處置 × 規格條目):

| 站點或入口 | 舊處置 | 新處置 | 規格條目 |
|---|---|---|---|
| 讀 K3 例外鍵之函數(26 個 calc、`resolvePeriods`、`periodInfo`、`dataConvert` 之 `opt` 與各 `optMethod`、`dataCalibrate` 之 `opt`、`optMethodInit`、`opt.optMethodRef`)之 `opt` 為函數、類別實例、原型非 `Object.prototype` 與 `null` 者、`Map`、`Date` | 讀其屬性(函數之自有屬性、繼承鍵、類別實例之欄位皆讀) | reject/throw `invalid opt: must be a readable object`(先於任何計算與寫檔) | V4 丙、K3 例外、R-OPT-10 |
| 同上,`opt` 為數字、字串、布林、bigint、symbol、陣列 | 視為未給(取預設) | 同上(reject/throw) | 同上 |
| 同上,`opt` 為已撤銷之 Proxy 或 `getPrototypeOf` 陷阱拋錯之 Proxy | reject 該鍵之固定訊息(`invalid opt.intervalSec: …`、`invalid opt.keysIn: …`、`invalid opt.params: …`)或 `TypeError` | reject `invalid opt: must be a readable object` | 同上、R-OPT-04 |
| 四鍵之讀法(繼承鍵、`get` 陷阱) | 以屬性存取讀(含繼承鍵;Proxy 之 `get` 陷阱被呼叫) | 只讀一般物件之自有屬性(`Object.getOwnPropertyDescriptor`;存取器以 `opt` 為 `this` 呼叫一次;Proxy 只經 `getOwnPropertyDescriptor` 陷阱,`get` 陷阱不被呼叫) | V4、V11、R-OPT-10 |
| `resolvePeriods`、`calcDirChange` 內 `opt` 之 `debug` 之讀取次數 | `resolvePeriods` 1 次(kp 之讀取器)、`calcDirChange` 1 次 | 仍 1 次(`readIntervalSec(opt, rd)` 共用同一讀取器;不另建而使其讀兩次) | V11、R-OPT-10 |
| `dataConvert` 之 `cointpe`、`keyKind`、`opt.keysIn[i]`、`methods[i].method`、`deal.keyOut`、`methods[i].result[j].period` 之尾端為點或空白者(`x.`、`a `、`...`) | Windows 與其他平台皆接受 | 皆拒(chkPath 之說明字串) | R-IO-04、chkPath(segment) |
| 同上,Windows 保留裝置名(`CON`、`PRN`、`AUX`、`NUL`、`COM0~9`、`LPT0~9`、`CONIN$`、`CONOUT$`,含副檔名與上標數字,大小寫不分) | 皆接受(`isFileName` 未開 `win32Strict`;原已知限制) | 皆拒 | 同上 |
| 同上,冒號、`< > " \| ? *`、控制字元 | Windows 拒、Linux 與 macOS 接受(依 `process.platform`) | 各平台皆拒(固定套 Windows 規則) | 同上 |
| 同上,不可作檔名時之訊息 | `invalid <名稱>: must be a valid file name` | `invalid <名稱>: must be a single file or folder name (no path separators, not '.' or '..', no control characters or <>:"\|?*, no trailing dot or space, not a Windows reserved device name)`;含 NUL 為 `must not contain a NUL character`;`period` 非字串(且非有限數、bigint)或空字串為 `must be a non-empty string`;`cointpe`、`keyKind`、`keysIn` 元素、`method`、`keyOut` 非非空字串者訊息不變(先於檔名檢核) | V19、R-IO-04 |
| `period` 為有限數或 bigint | 接受(以其字串為檔名) | 仍接受(先轉字串再以 chkPath 檢核,檔名不變) | R-IO-04 |
