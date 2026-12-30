# 狀態:較早之歷輪紀錄

本檔由 `sgud/state/state.md` 抽出(只搬移、未改寫),依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 最近一次驗證(dt1450,2026-12-22;`opt.normBase` 併 `rd.strictEnum`／`rd.enum`;對版本 1.0.108)

- 範圍:四函數增 `opt.normBase`;`calcBreakAge`、`calcRangeCover`、`calcRsi` 之列舉讀取改用 wsemi 現成函數(改前改後 588 案對拍差異 0).
- 全套 `npm test` 1594 通過、1 略過;改前 `src` 配新測試紅 36 案;eslint、JSDoc、readme-lint 通過.
- 未做:未派外審(任務書未列外審段);`dist` 於發布時重建.

## 自 `state.md` 移出之原文(dt1477,2026-12-22:dt1456 之驗證段、已解待辦與改寫前之版本段及限制段)

> 基準版本:1.0.68(`package.json`);Gitea #228(`dataConvert` 之 `deal.nm.byPeriod` 與回傳列統計)為 1.0.67 之後之變更(已入 HEAD,版本 1.0.68),其統計口徑再於 1.0.68 之後(主控 2026-11-28 改定:w-statistic 1.0.84 之 `arrAverage`、`arrStd` 不計 `±Infinity` 後之下游一致化)改為只取有限數值,為尚未提交、尚未發布之破壞性變更(驗證紀錄見下);Gitea #227(特徵族 `calcMomz`、`calcVolx`、`calcDown`、`calcFlow`)已含於 1.0.67(其驗證紀錄見下,當時之基準為 1.0.66);Gitea #209(方向改變法 `calcDirChange`、`periodInfo` 認 `${N}pct`)已含於 1.0.66;Gitea #180(週期表改為根數為本、移除 `opt.barsPerDay`、`dataConvert` 入口檢核、`calcAts` 首筆)之驗證紀錄見下(其對照基準為當時之 1.0.49).排程第 688 項(選項與輸入檢核之統一:既有 calc 之選項以 `getOptReader` 宣告、`readIntervalSec`、`dataConvert` 之固定訊息與 `nm.avg`/`nm.std` 檢核)為 HEAD 之後尚未提交、尚未發布之變更(含破壞性變更,行為改變表見下〈最近一次驗證(第 688 項)〉)已入 HEAD(4308512).排程第 694 項(固定訊息:各 calc 逐根欄位檢核、`pickValue`、`dataCalibrate` 之 pairs 不回顯輸入值;`calcMacd` 除錯輸出移除;`dataConvert`/`dataCalibrate` 之 opt 以 `getOptReader` 宣告)為 HEAD 之後尚未提交、尚未發布之變更(含破壞性變更,行為改變表見下〈最近一次驗證(第 694 項)〉).排程第 753 項(`dataConvert` 寫檔失敗不靜默、暫存檔改名、`fdSelfData` 含 NUL 拒收、組成檔名之段與完整路徑之檢核;`wsemi` 下限 1.9.88)為版本 1.0.75 之 HEAD 之後尚未提交、尚未發布之變更(含破壞性變更,見下〈最近一次驗證(第 753 項)〉兩節).排程第 789 項(`wsemi` 下限 1.9.91;整數類選項改 `rd.int`;隨 1.9.91 之讀法與原子寫入之行為改變)為版本 1.0.78 之 HEAD 之後尚未提交、尚未發布之變更(見下〈最近一次驗證(第 789 項)〉).排程第 795 項(K3 例外鍵 `opt.intervalSec`、`dataConvert` 之 `opt.keysIn`、`dataCalibrate` 之 `opt.params`/`opt.keyIn` 改以 `rd.strict` 讀取,`dataConvert` 之組成檔名之段改以 `chkPath(segment)` 檢核)為版本 1.0.82 之 HEAD 之後尚未提交、尚未發布之變更(含破壞性變更,行為改變表見下〈最近一次驗證(第 795 項)〉);其最末輪另將 `dataConvert` 必須參數之舊格式訊息統一為 V19、`fdSelfData` 改經 `chkPath`(行為改變表見下〈最近一次驗證(第 795 項最末輪)〉),最末輪之二再將 `dataCalibrate` 與 `pickValue` 必須參數之舊格式訊息統一為 V19(行為改變表見下〈最近一次驗證(第 795 項最末輪之二)〉).`calcLinFit`(線性迴歸之配適之決定係數,使用端需求;`rsq`,計算委由 w-statistic 之 `rollingCorr`)為版本 1.0.85 之後尚未提交、尚未發布之新增,不改既有 calc 與其餘匯出之輸出(驗證紀錄見下〈最近一次驗證(2026-12-04,`calcLinFit`)〉).`calcDirChangeAdp`(自適應門檻方向改變法之現段過衝比 `dirRun`;依使用端經確認之版本逐位重現;Gitea #299)與排程第 880 項(各 calc 之 `arr` 為必須參數且須為陣列;破壞性變更)為版本 1.0.87 之後尚未提交、尚未發布之變更;新增之函數不改既有 calc 之輸出,第 880 項只改非陣列之 `arr` 之處置(驗證紀錄見下〈最近一次驗證(2026-12-04,`calcDirChangeAdp` 併第 880 項)〉).`calcBreakAge`(距上次收盤突破前段區間之根數 `breakAge`;依使用端經確認之兩個版本逐位重現;Gitea #300)為版本 1.0.88 之後尚未提交、尚未發布之新增,不改既有 calc 與其餘匯出之輸出(驗證紀錄見下〈最近一次驗證(2026-12-04,`calcBreakAge`)〉).排程第 899 項(匯出 helper 之陣列參數收嚴,非陣列一律 `invalid <參數名>: must be an array`;破壞性變更)併本次新增(見下〈最近一次驗證(…#300…併排程第 899 項)〉)。`calcBreakAge` 之 `opt.rangeSrc`(Gitea #303)與新增之 `calcRangeCover`(Gitea #304)為版本 1.0.91 之後尚未提交、尚未發布之變更(驗證紀錄見下〈最近一次驗證(2026-12-05,#303 併 #304)〉).`calcRangeCover` 之 `opt.weight`(Gitea #308)併第 934 項(`resolvePeriods` 收呼叫端之讀取器,有宣告選項之 calc 之 `opt.debug`、`opt.funLog` 單次呼叫只讀一次、`opt.kp` 警告標籤改為各 calc;證據段與參照指標之文字口徑)為版本 1.0.92 之後尚未提交、尚未發布之變更(驗證紀錄見下〈最近一次驗證(2026-12-05,#308 併第 934 項)〉).

## 最近一次驗證(dt1456、dt1456r,2026-12-22;`opt.kp` 嚴格化、K 線欄位有限數、`pickValue`/`caEma` 之值、`optMethod` 快照、`calcMacd` 逐根取值〔Gitea #389〕;對版本 1.0.109,尚未提交、尚未發布)

- 範圍:全部 calc 之 `opt.kp` 給了而無效即拒(K3);K 線欄位之 `NaN`、`±Infinity` 拒收;`pickValue` 不讀 0x/0b 字串;`caEma` 之 `len` 須為正整數;`dataConvert`/`dataCalibrate` 以 `src/snapOpt.mjs` 快照 `optMethod`;四個函數之證據敘述補但書;`calcMacd` 改以索引取元素(R-PERF-01),相依 `wsemi` 1.9.122.
- Node 26.15.1:全套 `npm test` 1778 通過、1 略過;改前 `src` 配本輪五個測試檔紅 123 案;改動行 mutcheck 652 變異,628 殺、24 證為等價;有效輸入逐位相同(`calcMacd` 改前改後 553/553);eslint、JSDoc、readme-lint、private-guard 通過.
- 耗時:`calcMacd` 1 萬根級快約 9～12 倍;`calcKeltner` 中位數慢約 1 成(有限性判定之成本),其餘在量測雜訊內.
- 未做:未派外審(任務書未列外審段);`dist` 於發布時重建.
- `calcLinFit`(線性迴歸之配適)限制與待辦:①無效值(非正或非有限之收盤)依既有 calc 慣例整批 reject,不略過含無效值之窗;若使用端要「逐窗略過、無值」之語意須另案(R-LIN-03);②每根 4hr 之 42 根與每根 1day 之 7 根(自訂)之 `rsq` 經使用端之研究確認(供參考之實例,驗證之情境見 R-LIN-06;換標的或真值之定義須重驗);不輸出斜率;③日線之 7 根不在內建表(內建表之根數為 3、4、5、6、12、24、42、90、180),須以 `opt.kp: { '7day': 7 }` 自訂(R-LIN-04);④20,000 根全 9 期約 1 秒(R-LIN-04),本輪接受;w-statistic 之滾動相關改進後不改本套件即受惠(`dist` 於下次建置時);⑤(已解,第 880 項,R-ARR-01)`arr` 之非陣列值一律拒;⑥各 calc 共通之既有行為:K 線元素之取值器拋錯時,reject 帶其原訊息(主控裁定維持)
- `calcBreakAge`(距上次收盤突破前段區間之根數)限制與待辦:①嚴格不等:收盤恰等於前段最高或最低不算突破,逐根高低收皆相同之序列(定值)永不突破而 `vs` 為 `[]`(R-BRK-03)②上破與下破不分,方向別、突破幅度等未經檢定,須另案③經確認者為日線之 len 7、cap 60(不在內建表,須以 `opt.kp` 自訂)與每根 4hr 之 len 42、cap 360(內建);其他窗、上限、週期未經逐一檢定(R-BRK-09)④`opt.kp` 給了而無效即 reject(K3 之例外,R-BRK-04、R-PER-08)⑤檢核同 `calcDirChangeAdp`(正之有限數、`Low <= Close <= High`);突破之判定本身只需比較、不需價格為正,要求為正係依本庫 OHLC 輸入之慣例(R-BRK-06;待主控確認是否放寬為「有限數」)⑥兩個成品對非有限值之處理互異,本函數整批 reject、不重現(R-BRK-03)⑦新增 V19 詞彙 `invalid opt.kp: must be an object of { len, cap } with a positive integer len and a positive integer cap` 供主控併入詞彙表⑧`calcDonchian` 與本函數之視窗之對照由測試釘住(〈B1 窗同 calcDonchian…〉);是否於 `calcDonchian` 另增欄,不在本案(一案一方法).⑥上限於驗證之資料上未生效(兩個經確認之設定於驗證之各段皆無值達上限,上限之值本身未經檢定;裁示 11)⑦K 線元素之取值器拋錯或值為已撤銷之 Proxy 時 reject 帶原訊息(各 calc 共通,主控裁定維持)⑨`opt.rangeSrc` 為 `'close'` 之證據只含日線 len 7、cap 60,其他週期(含每根 4 小時)、窗與上限未檢定(R-BRK-10)⑩(已解,第 934 項,R-OPT-11)有宣告選項之 calc 之 `opt.debug`、`opt.funLog` 讀兩次。
- `calcRangeCover` 之 `opt.weight`(#308)限制:①`'range'` 之權重 `ln(High ÷ Low)` 於價格量級遠大於振幅時量化(相對誤差可達 1e-4 量級);為與使用端逐位相同而保留②`'volume'` 只有日線 len 28 經確認,增量與以振幅為權重者無從分辨;`'range'` 未確認③權重和為 0 之根退回等權而不另標示,呼叫端須自行以前段各根之權重判定④K 線元素之取值器拋錯時 reject 帶原訊息(含 `Volumn`;各 calc 共通);元素取值器於讀取中改寫輸入陣列者,加權版之計算長度與檢核長度不一致(與等權版及其他 calc 之既有寫法同型,不處理)⑤`dist` 於發布時重建前,套件根入口(UMD)尚無 `opt.weight`;使用 `src` 匯出者已有
- 晚於 1.0.109(dt1456)之限制:①未讀之格不檢:`calcAtr` 末根之 `Close`、`calcCandle` 首根之 `Open`/`Close`、`calcIchimoku` 之部分 `High`/`Low`、`calcKlr` 全欄,給字串或缺漏仍照舊(`NaN`、`±Infinity` 已拒);`calcMa`／`calcEma`／`calcVec`／`calcMacd` 經 `pickValue` 略過非數值;`calcOrig` 不檢;②`calcKeltner`、`calcSupertrend` 之 `opt.kp` 內 `mult` 為 `NaN`、`±Infinity` 仍通過而輸出非有限值(待裁示);③`dataConvert` 之 `deal.keyIn` 仍讀兩次;④快照使每次 `dataConvert` 傳給 calc 之 opt 為新物件:以物件身分為快取鍵之使用端會失去命中(下游待處置)
- 第 795 項最末輪之二:(已解)同類之舊格式訊息之統一(`dataConvert`〔R-PER-26〕、`dataCalibrate` 與 `pickValue`〔R-MSG-05〕)已完成;src 內不再有無 `: must …` 之 `invalid <名稱>`(除 `calcMacd` 之 `invalid data`,內部不變式).
- 第 795 項:(已解)第 789 項之需裁示兩項——K3 例外鍵改 `rd.strict`(R-OPT-10)與 `dataConvert` 之組成檔名之段改 `chkPath(segment)`(R-IO-04)皆已於本項實作;兩者之行為改變載於 README〈Breaking changes〉.
- 第 795 項之限制(已解於最末輪):`dataConvert` 之 `fdSelfData` 改經 `chkPath`、`cointpe`/`keyKind`/`name`/`symbol`/`interval`/`methods`/`arrOhlc`/`kp` 之舊格式訊息改 V19(見上節與 R-PER-26).
- `opt.normBase`(Gitea #382)限制:①`'meanAbs'` 之分母取自視窗(`calcMa`、`calcVec`)或指數平均(`calcEma`、`caEma`),不含有效性檢定,只做換分母;哪種欄位適用哪一值見 README;②`calcMacd`、`calcKeltner` 等經 `caEma` 之函數不收此選項;③分母不含次正規值之處理(只出現於次正規範圍之輸入,可忽略);④`dist` 於發布時重建.
- `dataConvert`(Gitea #228)待辦與限制:①回傳列多五欄,對回傳列做整列深度比對之使用端須調整(下游 w-trade-strategy `buildParams` 之 `nmScope`/`nmStat` 另案,須本案發布後);②(已解,第 688 項,R-PER-25)`nm.avg`、`nm.std` 現有檢核(原只有 `byPeriod` 之值有檢核);③(已解)w-statistic 1.0.84 起 `arrAverage`/`arrStd` 不計 `±Infinity`,本庫統計已統一為只取有限數值(見上),原回饋已由該版解決;仍有之限制:有限但近 `Number.MAX_VALUE` 之值使 `quantile7` 之 `b − a` 或 w-statistic 之平方和、和溢位為 `Infinity`(未處理;實務之正規化值遠小於此);④(已解,第 688 項,R-PER-22)既有檢核失敗之 `console.log` 輸入已移除、訊息改固定詞彙;⑤回傳列之 `min`、`max` 於 n 為 0 時由 `undefined` 改為 `null`,依 `=== undefined` 判斷之使用端須調整.
- 特徵族(Gitea #227)待裁示/限制:①(已解)`opt.kp` 之拒絕為跨套件規格已登記之 K3 例外(全部 calc 一致,R-FEA-02);②`calcVolx` 拒高低未涵蓋開收之 K 線,既有 calc(`calcAtr`、`calcCandle` 等)只檢型別而不檢一致性,僅新增者收嚴,不改既有 calc(R-FEA-05);③`calcMomz`、`calcDown` 之 `key` 非字串即拒(訊息 `invalid key: …`),既有 calc 之 `key`/`arr` 檢核寫法各異(`calcMa` 系經 `pickValue`),不在本案統一;④(已解,第 688 項)`opt` 為已撤銷之 Proxy 時 `resolvePeriods` 原讀取拋 TypeError 而 reject:現 `opt.debug`、`opt.funLog` 與各寬鬆選項視為未給,`opt.intervalSec` 之讀取拋錯(含 `opt` 不可讀)reject 固定訊息(R-OPT-03、R-OPT-04);⑤(已解,第 688 項)既有 calc 之 opt 檢測已統一以 `getOptReader` 宣告(R-OPT-01~R-OPT-02),`resolvePeriods` 自寫之 `warnInvalid`、`resetWarned` 已移除.
- 〈另見〉3(#180):(已解,第 694 項,R-MSG-03)既有之除錯輸出 `calcMacd`(資料無效分支前 4 行 `console.log`)已移除;`dataConvert` 各拒絕分支內之 `console.log` 已於第 688 項移除;src 現無 `console` 之使用(AST 掃描釘住).
- 第 688 項之待辦與需裁示:①既有 calc 之 OHLC 一致性檢核(`calcVolx` 之 R-FEA-05 推及)只評估、未實作(評估見 `sgud/exp/experience.md` 第 57 條與下列驗證節);②(已解,第 694 項,R-MSG-01、R-MSG-02)既有 calc 與 `dataCalibrate` 內回顯輸入值之訊息已改為固定詞彙;③(已解,第 694 項,R-OPT-07、R-OPT-08)`dataConvert` 之 `opt.keysIn`、`opt.denyOutput`、`opt.funAddKeysIn` 與 `dataCalibrate` 之 `opt.*` 已以 `getOptReader` 宣告;④`opt.kp` 之值內之參數物件欄位(`mult` 等,非根數類)仍由各 calc 自行檢核(`mult is not a number`),不經 `getOptReader`.
- 第 694 項之限制與裁示:①(已裁示並實作,2026-11-28 修正輪)`dataConvert` 之 `opt.keysIn`(含無效元素)、`dataCalibrate` 之 `opt.params`、`opt.keyIn` 登記為 K3 之例外,給了而無效即 reject;依「給了而無效即拒絕」,相對發布版一併改為 reject 者含 `keysIn` 給了而非非空陣列(`'Close'`、`[]` 等)與長度 1 之空值元素(`['']`、`[null]`),此二類於發布版靜默改用 `['none']`;②(已裁示保留)`resolvePeriods` 之 `invalid kp[<標籤>]: …`(2 站)之 `<標籤>` 為 `kp` 物件之鍵名(V20 原則①之位置定位),直接呼叫 `resolvePeriods` 且自訂表之鍵含敏感字串者仍會被回顯,低風險;`sgud/` 之 rulebook、state、experience 超過 30KB,拆檔另立排程;③`dataCalibrate` 之 `opt.funLog` 兼作進度輸出與 `opt.debug` 之警告出口,其拋錯(進度輸出)由呼叫端自負而中止搜尋(與第 694 項前相同),警告出口之拋錯一律忽略;④(已解,晚於 1.0.109)逐根欄位檢核改為有限數,`NaN`、`±Infinity` 一併拒;⑤對拍工具(`l3`、`mut`、`equiv`)為暫存,未入庫.

## 最近一次驗證(dt1477,2026-12-22;週期表形狀與 `mult` 之檢核、四個 calc 殘餘 K 線欄位、`deal.keyIn` 讀一次;對版本 1.0.110)

- 範圍:`calcOrig` 以外之 calc 皆以 kp 規則宣告所收之值形狀(固定訊息);Keltner/Supertrend 之 `mult` 同 `calcDirChangeAdp`;`calcAtr` 末根 `Close`、`calcCandle` 首根、`calcIchimoku` 之 `High`／`Low`、`calcKlr` 全欄只收有限數值;`deal.keyIn` 只讀一次.
- `npm test` 1860 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;新案以改前 `src/`(1.0.110)跑 119 案紅;mutcheck 161/184 殺、存活 23 皆等價(傳給 `resolvePeriodsBy` 之 `opt`／`null`／`KP_RULE_ANY` 改 `undefined`)、逾時 0.
- 有效輸入逐位相同(31 個 calc × 17 組資料 × 2 鍵 × 16 組 opt 共 16,864 案 0 差異,`dataConvert` 寫出檔逐位相同);四個 calc 6 萬根耗時在量測雜訊內;eslint、JSDoc、readme-lint、private-guard 通過.
- 未做:未派外審(任務書未列外審段);`dist` 於發布時重建.

## 最近一次驗證(2026-12-25;缺值、輸出鍵、輸出檔名與候選失敗;對版本 1.0.111)

- 範圍:`dataConvert`、`calcOrig`、`dataCalibrate`、`pickValue` 四檔與新增之內部 helper `src/hasOutKey.mjs`(R-MIS-01～R-MIS-05);`caEma` 未改(見〈已知缺口與待辦〉).
- 受影響之 27 個測試檔逐檔執行:1,436 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;新增或改寫之案以改前之 `src` 跑 42 案紅(`unit-dataConvert` 24、`unit-dataCalibrate` 11、`unit-calcOrig` 2、`unit-pickValue` 2、`unit-errMsg` 2、`unit-finiteFields` 1);逐項改回之變異 27 項全部轉紅.
- 有效輸入逐位相同(改前對改後,4,387 案含 19,162 個寫出之檔,0 差異;同一份碼自比亦 0 差異):31 個 calc、`pickValue`、`caEma`、`dataConvert`、`dataCalibrate`;資料為套件之合成 K 線、隨機 K 線 5 組、真實 1 小時 K 線 1,074 根、短序列(1、5、6 根)與空陣列;工具先以多一檔、少一檔、改一個數字驗過.
- eslint、README 與 JSDoc 之檢查、去識別檢查、換行檢查通過.
- 未做:全套測試(只跑受影響之測試檔)、`dist` 重建.

## 最近一次驗證(2026-12-25;缺值、輸出鍵、輸出檔名、`keysIn` 拼錯與候選失敗之補修;對版本 1.0.111)

- 範圍:`caEma`、`diviProt`、`calcBbpb`、`calcDonchian`、`dataConvert`、`dataCalibrate` 與新增之內部模組 `src/builtinCalcs.mjs`(R-MIS-01、R-MIS-03、R-MIS-04 之補修與 R-MIS-06～R-MIS-08);前一輪(R-MIS-01～R-MIS-05)之驗證段已移至下述輪次檔.
- 受影響之 36 個測試檔逐檔執行:1,658 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;新增或改寫之案以本輪改前之 `src` 跑 54 案紅(`unit-caEma` 17、`unit-diviProt` 16、`unit-dataConvert` 13、`unit-dataCalibrate` 4、`unit-calcBbpb`、`unit-calcDonchian`、`unit-normBase`、`unit-errMsg` 各 1);逐項改回之變異 56 項全部轉紅.
- 有效輸入逐位相同(發布版 1.0.111 對改後,4,387 案含 19,162 個寫出之檔,0 差異;資料組同前一輪;另隨機組合 `dataConvert` 之設定 304 組、18,235 個檔,0 差異);工具先以同一份碼自比、多一檔、少一檔、改一個數字驗過.
- 直接下游套件以複本接改後之 `src` 跑其參數建立之測試檔:全部通過(工作樹 92 案、已入庫版本 88 案).
- eslint、README 與 JSDoc 之檢查、去識別檢查、換行檢查通過.
- 未做:全套測試(只跑受影響之測試檔)、`dist` 重建.

## 最近一次驗證(2026-12-25;撞名判定之 `keyIn`、參考側無從評分、`keysIn` 之訊息;對版本 1.0.111)

- 範圍:`dataConvert`(R-MIS-03 之計算前判定加「`keyIn` 相同」、R-MIS-07 之訊息)、`dataCalibrate`(R-MIS-04 之參考側例外與訊息)與文件;前一輪(R-MIS-01～R-MIS-08 之補修)之驗證段已移至下述輪次檔.
- 受影響之 15 個測試檔逐檔執行:889 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;新增或改寫之案以本輪改前之 `src` 跑 26 案紅(`unit-dataConvert` 11、`unit-dataCalibrate` 15);`dataConvert`、`dataCalibrate` 之變異 60 項全部轉紅.
- 自訂函式之期別由 `keyIn` 決定者隨機 400 組(以實際檔名為參考):誤拒 0(本輪改前 18)、漏拒 0,可用之 288 組與發布版 1.0.111 逐位相同.
- 有效輸入逐位相同(發布版 1.0.111 對改後,4,387 案含 19,162 個寫出之檔,0 差異;資料組同前一輪);工具先以同碼自比、多一檔、少一檔、改一個數字驗過.
- eslint、README 與 JSDoc 之檢查、去識別檢查、換行檢查通過.
- 未做:全套測試(只跑受影響之測試檔)、直接下游套件之測試、`dist` 重建.

## 最近一次驗證(ex1618a,2026-12-26;對版本 1.0.111 之後之未發布工作)

- 範圍:`dataConvert` 之期別標籤、計算函式之回傳形狀與檔名折疊(R-MIS-03、09、10),`dataCalibrate` 之輸出鍵例外與標準差溢位(R-MIS-02、04、09).
- 全套 54 檔 2,020 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;以改前之 `src` 跑新增與改寫之案 19 案紅,逐項改回皆轉紅;改動行之機械變異 151 項,150 項轉紅、1 項等價.
- 有效輸入對改前逐位相同:轉檔 110 案、759 檔,校正 24 案,0 差異;工具另確認判得出本輪之行為差異(數字標籤、非陣列回傳、希臘字母檔名).
- eslint、JSDoc、去識別檢查通過.
- 未做:直接下游套件之測試(只讀碼確認不受影響)、`dist` 重建.

## 最近一次驗證(TX55～TX64,2026-12-26;對版本 1.0.111 之後之未發布工作)

- 範圍:計算函數回傳缺 `period`、`len` 者拒(R-MIS-09),`optMethod` 為 `null`(R-PER-12),`time` 會被 JSON 略去者拒(R-IO-02),`fdSelfData` 解析一次(R-IO-03),`funLog`、`funAddKeysIn` 之 Promise(R-OPT-07、R-OPT-08),搜尋寫入自有鍵(R-MIS-04),校正兩側只採可列舉之鍵(R-OPT-08),鍵之有無改由新增之內部模組 `src/hasField.mjs` 判定(R-MIS-02、R-MIS-07).
- 全套 54 檔 2072 通過、1 pending(無建立檔案符號連結之權限者略過之既有案)、0 失敗;新增與改寫之案以本輪改前之 `src` 跑 42 案紅;逐項改回 28 項,27 項轉紅、1 項等價(起點已建立自有鍵後,以賦值寫入同一鍵結果相同).
- 有效輸入對本輪改前逐位相同:轉檔 755 格(內建 calc 31 個與自訂函式,寫出 5,461 檔)、校正 543 格,0 差異;工具以多一檔、少一檔、改一個數字、分數加 1e-15 四種改動確認皆判得出.
- 直接下游套件之自訂計算函數以讀碼盤查:全部回傳 `period`、`len`、`vs`,沒有會因本輪而被拒者.
- eslint、README 之檢查、去識別檢查、換行檢查通過.
- 未做:直接下游套件之測試、`dist` 重建.
