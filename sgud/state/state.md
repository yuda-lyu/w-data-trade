# 現況(w-data-trade)

> 當前已開發功能之最新狀態;只記現況,不寫過程(過程見 `sgud/exp/experience.md`).規則見 `sgud/rule/rulebook.md`.
> 基準版本:1.0.115(`package.json`;晚於 1.0.115 者為 R-VER-01 之輸出版本、R-NUM-02 之兩個寬度變化欄、R-NUM-03 之 `calcObv` 捷徑、R-MIS-03 之折疊改用 wsemi `foldFileName`,其餘皆含於發布版).功能之納入版本(版號為界;各輪之行為改變表與驗證紀錄見 `state_rounds_<日期>.md` 各檔,日期為所含末段之日期):#180(週期表改根數為本、移除 `opt.barsPerDay`、`dataConvert` 入口檢核、`calcAts` 首筆;對照基準 1.0.49)、#209(`calcDirChange`,含於 1.0.66)、#227(特徵族,含於 1.0.67)、#228(`dataConvert` 之 `byPeriod` 與回傳列統計,晚於 1.0.67;統計只取有限數值,晚於 1.0.68,破壞性)、第 688、694 項(選項與訊息統一,破壞性)、第 753 項(寫檔失敗不靜默,晚於 1.0.75,破壞性)、第 789 項(`wsemi` 1.9.91,晚於 1.0.78)、第 795 項(K3 例外鍵 `rd.strict`、V19 訊息,晚於 1.0.82,破壞性)、`calcLinFit`(#279,晚於 1.0.85)、`calcDirChangeAdp`(#299)與第 880 項(`arr` 須為陣列,破壞性)(晚於 1.0.87)、`calcBreakAge`(#300)與第 899 項(helper 陣列參數收嚴,破壞性)(晚於 1.0.88)、`opt.rangeSrc`(#303)與 `calcRangeCover`(#304)(晚於 1.0.91)、`opt.weight`(#308)與第 934 項(晚於 1.0.92)、`opt.normBase`(#382,晚於 1.0.108)、dt1456(`opt.kp` 嚴格化、K 線欄位有限數、`optMethod` 快照,晚於 1.0.109)、各 calc 之週期表形狀、`mult` 與四個 calc 之 K 線欄位(R-PER-28、R-MSG-01,晚於 1.0.110)、缺值、輸出鍵、輸出檔名、`keysIn` 拼錯、計算函數之回傳形狀與候選失敗(R-MIS-01～R-MIS-10,晚於 1.0.111,破壞性)、K 線欄位之值域、元素須為物件、非有限輸出為 `null`、視窗和不含滾動之殘差、`calcAdx` 與 `calcKlr` 之根數門檻、校正之搜尋起點、檔名折疊改小寫(晚於 1.0.114,破壞性)、`outputVersions` 與 `BBwidthChangeMod`、`dcWidthChangeMod` 之非有限值為 `null`(晚於 1.0.115).

## 功能

| 檔 | 內容 |
|---|---|
| `state_calc.md` | 各指標之函數(特徵族、方向改變法、線性迴歸、突破、區間涵蓋等) |
| `state_common.md` | 週期表、選項與輸入檢核、固定訊息、`dataConvert`、`dataCalibrate`、共用 helper |

- 較早之歷輪紀錄 1 段(td1895)已移至 `sgud/state/state_rounds_20261231.md`(只搬移、未改寫).

- 較早之歷輪紀錄 3 段已移至 `sgud/state/state_rounds_20261205.md`(只搬移、未改寫;需要某輪之細節時以代號或日期 Grep 該檔,不必整份讀入).

- 較早之歷輪紀錄 27 段(另有 dt1477 移出之改寫前原文與已解待辦)在 `sgud/state/` 之 `state_rounds_20261128.md`、`state_rounds_20261202.md`、`state_rounds_20261204.md`、`state_rounds_20261222.md`(2026-12-30 依日期拆為四檔,末檔含至 2026-12-26;只搬移、未改寫;需要某輪之細節時以代號或日期 Grep 該夾,不必整份讀入).

## 最近一次驗證(ov2062,2027-01-01;晚於 1.0.115)

- 範圍:外審第六批(R-NUM-02 之兩個寬度變化欄、R-NUM-03 之 `calcObv` 捷徑、三個函數之 JSDoc)、各函數之輸出版本與其守門(R-VER-01)、檔名折疊改用 wsemi `foldFileName`(R-MIS-03).
- 全套 58 檔 2,273 案通過、0 失敗、1 略過(檔案符號連結,本機無建立權限);新增 49 案.
- 改前之 `src` 配新斷言 2 案轉紅;`calcBbpb`、`calcDonchian`、`calcObv` 各改回舊寫法皆轉紅;改一個數字、`-0` 變 `0`、鍵序各植入一次,守門測試皆轉紅.
- 改動行之機械變異 167 項殺 162,存活 5 項皆等價(兩項為每列都清理非有限值,三項為 `calcObv` 門檻之倍數與界線,界上兩種算法同號).
- 新舊對拍 1,596 格:除聚合匯出多 `outputVersions` 一格外,其餘相同;檔名折疊以 1,173,238 個輸入比對,字串皆相同.
- 耗時:3 萬根收盤不變時 `calcObv` 自訂 1,000 根 34.3 → 7.9 ms;守門測試單獨執行約 14 秒,輸出紀錄 77,839 位元組.

## 已知缺口與待辦
- 晚於 1.0.114 之限制:①`calcObv` 之 `OBVnorm`、`OBVslope` 以累積 OBV 為分母,累積值依資料起點而異且可接近 0,數值不宜跨不同起點比較(指標之定義,不改);②滾動和之連續量(`atsRatio`、`vwapDist`、`VIplus` 等)自不同起點之差為末位量級,未改為逐窗重加(R-NUM-03);`calcAtr`、`calcEma`、`calcRsi`、`calcAdx` 等遞推平滑者依起點而異;③`calcMfi` 逐窗重加,耗時隨 `len` 增加(5,000 根、10 期〔3～360 根〕約為原來之 2.1 倍,仍在 10 毫秒內);④自有固定訊息之 9 個 calc 對元素不是物件、非有限數沿用其訊息,只有上限之訊息與他者相同;⑤檔名折疊對 NTFS 視為不同名之少數字元(如 `ß` 與 `ẞ`)多拒絕(R-MIS-03).
- 晚於 1.0.111(R-MIS)之限制:①缺值之處置依函數而異(多數逐根計算與 `caEma` 整批拒、`calcMa`／`calcEma`／`calcVec` 略過該列、`calcOrig` 保留為 `null`、`diviProt` 回 `null`);要略過缺值再交 `caEma` 者先以 `pickValue` 取值;②`keyOut` 之檢核於各期皆至多 1 列時不判定(正確之鍵也可能不在第 0 列),此時拼錯者仍寫出 `null`、`n` 為 0(`dataCalibrate` 於各期合計達 100 列時仍判定);③`keysIn` 拼錯只於 `kp` 內直接為 `calcOrig`、`calcMa`、`calcEma`、`calcVec` 者判定,自訂函式(含包裝者)不判;④一次呼叫中途 reject 者,較早之 calc 已寫出之檔保留,修正後以相同檔名重跑者即覆寫,改了名稱者之舊檔須自行刪除;⑤`dataCalibrate` 之參考側無從評分而起點亦計算失敗者,因最終對照無從計算而仍 reject;⑥`methods[i].method` 是否在 `kp` 仍以含繼承者判定,`toString` 等 12 個名稱通過該檢核,至該次計算時才因回傳形狀不符(或呼叫失敗之原生錯誤)而拒,不會靜默成功,惟訊息不指出 `method`,且較早之 calc 已寫出之檔保留;⑦衍生值不是有限數時(極大值溢位;`calcBbpb`、`calcDonchian` 之 `opt.powMid` 使中線減 `opt.subMid` 之次方溢位),經 `diviProt` 之輸出欄為 `null`(原為 `NaN`、`±Infinity` 或 0);晚於 1.0.114 起全部 calc 之輸出皆然(R-NUM-02).
- `calcLinFit`(線性迴歸之配適)限制與待辦:①無效值(非正或非有限之收盤)依既有 calc 慣例整批 reject,不略過含無效值之窗;若使用端要「逐窗略過、無值」之語意須另案(R-LIN-03);②每根 4hr 之 42 根與每根 1day 之 7 根(自訂)之 `rsq` 經使用端之研究確認(供參考之實例,驗證之情境見 R-LIN-06;換標的或真值之定義須重驗);不輸出斜率;③日線之 7 根不在內建表(內建表之根數為 3、4、5、6、12、24、42、90、180),須以 `opt.kp: { '7day': 7 }` 自訂(R-LIN-04);④20,000 根全 9 期約 1 秒(R-LIN-04),本輪接受;w-statistic 之滾動相關改進後不改本套件即受惠(`dist` 於下次建置時);⑥各 calc 共通之既有行為:K 線元素之取值器拋錯時,reject 帶其原訊息(主控裁定維持)
- `calcDirChangeAdp`(自適應門檻方向改變法)限制與待辦:①路徑相依(狀態自序列之首起算,起點不同之序列最初數段之翻轉可能不同;R-ADP-03)②只有 `dirRun` 一欄,`dirState`、`dirAge`、門檻等須另案(未經檢定)③經確認者為每根 1day 之 14 根、倍數 1,不在內建表(內建為每根 4hr 之 84 根,未經檢定),須以 `opt.kp` 自訂(R-ADP-04)④`opt.kp` 給了而無效即 reject(K3 之例外,R-ADP-04、R-PER-08)⑤檢核 `Low <= Close <= High`(Gitea #299 之主控裁示);本函數不讀 Open⑥新增之 V19 詞彙 `invalid opt.kp: must be an object of { len, mult } with a positive integer len and a positive number mult` 供主控併入詞彙表;與提出端對成品之逐位對拍資料(真實日線,不在本庫)是否有違反 `Low <= Close <= High` 者未能在本庫核對⑦其他窗、倍數與週期之檢定屬使用端之研究,不在本套件.
- `calcBreakAge`(距上次收盤突破前段區間之根數)限制與待辦:①嚴格不等:收盤恰等於前段最高或最低不算突破,逐根高低收皆相同之序列(定值)永不突破而 `vs` 為 `[]`(R-BRK-03)②上破與下破不分,方向別、突破幅度等未經檢定,須另案③經確認者為日線之 len 7、cap 60(不在內建表,須以 `opt.kp` 自訂)與每根 4hr 之 len 42、cap 360(內建);其他窗、上限、週期未經逐一檢定(R-BRK-09)④`opt.kp` 給了而無效即 reject(K3 之例外,R-BRK-04、R-PER-08)⑤檢核同 `calcDirChangeAdp`(正之有限數、`Low <= Close <= High`);突破之判定本身只需比較、不需價格為正,要求為正係依本庫 OHLC 輸入之慣例(R-BRK-06;待主控確認是否放寬為「有限數」)⑥兩個成品對非有限值之處理互異,本函數整批 reject、不重現(R-BRK-03)⑦新增 V19 詞彙 `invalid opt.kp: must be an object of { len, cap } with a positive integer len and a positive integer cap` 供主控併入詞彙表⑧`calcDonchian` 與本函數之視窗之對照由測試釘住(〈B1 窗同 calcDonchian…〉);是否於 `calcDonchian` 另增欄,不在本案(一案一方法).⑥上限於驗證之資料上未生效(兩個經確認之設定於驗證之各段皆無值達上限,上限之值本身未經檢定;裁示 11)⑦K 線元素之取值器拋錯或值為已撤銷之 Proxy 時 reject 帶原訊息(各 calc 共通,主控裁定維持)⑨`opt.rangeSrc` 為 `'close'` 之證據只含日線 len 7、cap 60,其他週期(含每根 4 小時)、窗與上限未檢定(R-BRK-10)
- `calcRangeCover`(前段高低區間涵蓋當根收盤之比例)限制與待辦:①含等於:收盤恰等於某根之 `Low` 或 `High` 仍涵蓋;`'close'` 之突破(`calcBreakAge`)不推得 `coverFrac` 為 0 ②經確認者為每根 4hr 之 len 42(內建)與日線之 len 14(須以 `opt.kp` 自訂),其他 len 未檢定(R-RCV-09)③O(n × len),要改排名樹須另案 ④K 線元素之取值器拋錯時 reject 帶原訊息(各 calc 共通,主控裁定維持)
- `calcRangeCover` 之 `opt.weight`(#308)限制:①`'range'` 之權重 `ln(High ÷ Low)` 於價格量級遠大於振幅時量化(相對誤差可達 1e-4 量級);為與使用端逐位相同而保留②`'volume'` 只有日線 len 28 經確認,增量與以振幅為權重者無從分辨;`'range'` 未確認③權重和為 0 之根退回等權而不另標示,呼叫端須自行以前段各根之權重判定④K 線元素之取值器拋錯時 reject 帶原訊息(含 `Volumn`;各 calc 共通);元素取值器於讀取中改寫輸入陣列者,加權版之計算長度與檢核長度不一致(與等權版及其他 calc 之既有寫法同型,不處理)
- 晚於 1.0.110(dt1477)之限制:①未讀之格不檢(各 calc 之掃描範圍與次序見其 JSDoc);`calcMa`／`calcEma`／`calcVec`／`calcMacd` 經 `pickValue` 略過非數值;`calcOrig` 不拒(缺值之 `param` 為 `null`,晚於 1.0.111);②`mult` 只須為有限且大於 0,極大之有限值仍可能使軌道溢位(與 `calcDirChangeAdp` 同一判準),晚於 1.0.114 起受影響之輸出欄為 `null` 而非 `±Infinity`;③`new Number(2)` 之 `mult` 不收(改前 `calcKeltner`、`calcSupertrend` 收);④`optMethod` 快照(1.0.110 起)使每次 `dataConvert` 傳給 calc 之 opt 為新物件,以物件身分為快取鍵之使用端會失去命中(直接下游套件已改以自有鍵識別).
- 第 789 項:`dataConvert` 之寫出目標為檔案符號連結之案(拒收)本機無建立權限而略過;同一行為以目錄連結案於本機驗證.

- 第 753 項之限制:①一次呼叫之整組輸出非原子(主控裁定維持):中途失敗時已寫出之檔為新內容、其餘維持舊內容或仍不存在;`period` 不可作檔名者於該次 calc 回傳後才發現,先前 calc 已寫出之檔保留;②超過約 230 字元之輸出檔名寫不出(`fsWriteTextAtomic` 之暫存檔名約長 25 字元;改前可寫);③他程式以不分享刪除之方式開著目標檔時 reject(改前可就地覆寫);④(第 795 項已解:檔名段改 `chkPath(segment)`,Windows 保留裝置名與尾端點或空白皆拒,各平台同結果)檔名長度不檢(由寫檔時回報).

- `opt.normBase`(Gitea #382)限制:①`'meanAbs'` 之分母取自視窗(`calcMa`、`calcVec`)或指數平均(`calcEma`、`caEma`),不含有效性檢定,只做換分母;哪種欄位適用哪一值見 README;②`calcMacd`、`calcKeltner` 等經 `caEma` 之函數不收此選項;③分母不含次正規值之處理(只出現於次正規範圍之輸入,可忽略).
- `docs/`、`dist/` 由發布流程產製,不在本次變更內.
- `dataConvert`(Gitea #228)限制:①回傳列多五欄,對回傳列做整列深度比對之使用端須調整(下游 w-trade-strategy `buildParams` 已有 `nmScope`/`nmStat`);③有限但近 `Number.MAX_VALUE` 之值使 `quantile7` 之 `b − a` 或 w-statistic 之平方和、和溢位為 `Infinity`(未處理;實務之正規化值遠小於此);⑤回傳列之 `min`、`max` 於 n 為 0 時由 `undefined` 改為 `null`,依 `=== undefined` 判斷之使用端須調整.
- 特徵族(Gitea #227)限制:②`calcVolx` 拒高低未涵蓋開收之 K 線,既有 calc(`calcAtr`、`calcCandle` 等)只檢型別而不檢一致性,僅新增者收嚴,不改既有 calc(R-FEA-05);③`calcMomz`、`calcDown` 之 `key` 非字串即拒(訊息 `invalid key: …`),既有 calc 之 `key`/`arr` 檢核寫法各異(`calcMa` 系經 `pickValue`),不在本案統一.
- `calcDirChange`:`opt.kp` 只收正整數百分比(小數門檻須另寫檢核);`opt.kp` 給了而無效即拒(R-DIR-03).
- 限制(已載於 README 與規則):`dataConvert` 輸出檔名不含 K 線週期(同一標籤於不同週期為不同根數,須分資料夾);`dataCalibrate` 須以 `opt.params` 排除 `intervalSec`;根數為本下長期別之暖機根數同 4hr(日線約一年,見經驗第 15 條);`dataConvert` 之各 method 一致性只比對所給之 `optMethod.intervalSec`(不讀 `arrOhlc`、`interval`;不讀選項之 `calcOrig` 亦須給同值).
- (第 880 項起,非陣列之 `arr` 各 calc 皆於入口先拒;以下所述之先後限於空陣列與 `key` 無效)`calcMa`、`calcEma`、`calcVec` 先轉換輸入資料(`pickValue`)再取週期表,故空陣列或 `key` 無效時先以其訊息拒絕,不先報 `opt.intervalSec` 無效(其餘 calc 先報);已載於 README 與 R-PER-16.
- 〈另見〉2(#180):`dataConvert` 之 `interval` 參數只檢核、未使用(`dataConvert.mjs` 之 `isestr(interval)`),也不與 `intervalSec` 核對;輸出檔名不含 K 線週期.不在 #180 範圍,未改.
- 第 688 項之待辦:①既有 calc 之 OHLC 一致性檢核(`calcVolx` 之 R-FEA-05 推及)只評估、未實作(評估見 `sgud/exp/experience.md` 第 57 條與 `state_rounds_20261222.md`).
- 第 694 項之限制與裁示:①(已裁示並實作,2026-11-28 修正輪)`dataConvert` 之 `opt.keysIn`(含無效元素)、`dataCalibrate` 之 `opt.params`、`opt.keyIn` 登記為 K3 之例外,給了而無效即 reject;依「給了而無效即拒絕」,相對發布版一併改為 reject 者含 `keysIn` 給了而非非空陣列(`'Close'`、`[]` 等)與長度 1 之空值元素(`['']`、`[null]`),此二類於發布版靜默改用 `['none']`;②(已裁示保留)`resolvePeriods` 之 `invalid kp[<標籤>]: …`(2 站)之 `<標籤>` 為 `kp` 物件之鍵名(V20 原則①之位置定位),直接呼叫 `resolvePeriods` 且自訂表之鍵含敏感字串者仍會被回顯,低風險;`sgud/` 之 rulebook、state、experience 超過 30KB,拆檔另立排程;③`dataCalibrate` 之 `opt.funLog` 兼作進度輸出與 `opt.debug` 之警告出口,其拋錯(進度輸出)由呼叫端自負而中止搜尋(與第 694 項前相同),警告出口之拋錯一律忽略;⑤對拍工具(`l3`、`mut`、`equiv`)為暫存,未入庫.
