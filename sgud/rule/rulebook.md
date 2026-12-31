# 規則帳本(w-data-trade)

> **藍圖**:以規則為單位記程式碼須長成什麼樣,附盤點指令、站點全集與對應測試.現況見 `sgud/state/state.md`,累積經驗見 `sgud/exp/experience.md`.
> 本套件僅有 unit 測試(`test/unit-*.test.mjs`),全跑約 3 秒;無 e2e,故無〈改動範圍 → e2e 檔〉對照表.

## 索引

| 類 | 條號 | 節 |
|---|---|---|
| 週期表(根數為本 `opt.intervalSec`、`opt.kp`;已移除 `opt.barsPerDay`)、`dataConvert`/`dataCalibrate` 之入口檢核、`calcAts` 之首筆、`dataConvert` 之依期別常數 `nm.byPeriod` 與回傳統計(Gitea #228)、`dataConvert` 必須參數之 V19 訊息(第 795 項最末輪,R-PER-26) | R-PER-01～R-PER-26 | §1 |
| 方向改變法 `calcDirChange`(門檻表、因果之定義、四個輸出、檢核) | R-DIR-01～R-DIR-06 | §2 |
| 特徵族 `calcMomz`、`calcVolx`、`calcDown`、`calcFlow`(Gitea #227;opt 以 `getOptReader` 宣告、σ 之下限、OHLC 一致性、`opt.kp` 範圍、暖機) | R-FEA-01～R-FEA-11 | §3 |
| 選項與輸入檢核之統一(第 688 項):既有 calc 與 helper 之選項以 `getOptReader` 宣告(站點全集:calc 內 33 站〔既有 24 + 特徵族 9〕、helper 2 站;另嚴格讀取 5 站〔`calcBreakAge` 之 `rangeSrc`、`calcRangeCover` 之 `weight`、`calcMa`／`calcEma`／`calcVec` 之 `normBase`,R-BRK-10、R-RCV-10、R-OPT-12;`caEma` 之 `normBase` 為 helper 站〕)、K3 之例外、`opt.intervalSec` 讀取之單一入口、敵意輸入、`dataConvert` 之 `nm.avg`/`nm.std`(R-PER-25)與固定訊息(R-PER-22);第 694 項:`dataConvert` 之 `opt.keysIn`/`denyOutput`/`funAddKeysIn` 與 `dataCalibrate` 之 `opt.*` 以 `getOptReader` 宣告(R-OPT-07、R-OPT-08);第 789 項:wsemi 1.9.91 之讀法(一般物件之自有屬性、讀取拋錯於 debug 時警告)與整數類改 `rd.int`(R-OPT-09);第 795 項:K3 例外鍵(`opt.intervalSec`、`keysIn`、`params`、`keyIn`)改 `rd.strict` 讀取、`opt` 非一般物件即拒(R-OPT-10);偏離比例之分母 `opt.normBase`(R-OPT-12) | R-OPT-01～R-OPT-12 | §4 |
| 固定訊息(第 694 項):逐根欄位檢核之訊息(27 個 calc 74 站,單一實作 `chkField`)、逐根讀取之元素須為物件(18 個 calc 28 站,`chkBar`,R-MSG-06)、`pickValue`、`dataCalibrate` 之 pairs 不回顯輸入值(V19、V20);`calcMacd` 之除錯輸出移除;原始碼掃描之守門(站點全集與盤點指令);`dataCalibrate` 與 `pickValue` 必須參數之 V19 訊息(第 795 項最末輪之二,R-MSG-05) | R-MSG-01～R-MSG-06 | §5 |
| 寫檔與寫出目標(排程第 753 項):`dataConvert` 序列檔以暫存檔改名寫出、寫入失敗不靜默、寫出目標 `fdSelfData` 之檢核、組成檔名之段(第 795 項起 `chkPath(segment)`)與完整路徑之確認(站點全集與盤點指令) | R-IO-01～R-IO-04 | §6 |
| 線性迴歸之配適 `calcLinFit`(使用端需求):對數收盤之最小平方直線之決定係數 `rsq`(只此一欄);計算委由 w-statistic 之 `rollingCorr`(包裝,不自寫)、內建週期表同 `calcCvd`、全同視窗為 0、逐根檢核任一根無效即整批 reject、`opt.kp` 至少為 2、證據之等級(供參考之實例:每根 4hr 之 42 根與每根 1day 之 7 根之 `rsq` 經確認,情境見 R-LIN-06;換標的或真值之定義須重驗);同類函數之現有落點查核與外部套件提供與否之查核(R-LIN-07、R-LIN-08) | R-LIN-01～R-LIN-08 | §7 |
| 自適應門檻方向改變法 `calcDirChangeAdp`(使用端需求):逐根變動之門檻(近 len 根高低振幅比之平均之 mult 倍)、起始假設上漲、乘法式翻轉判定、現段過衝比 `dirRun`(只此一欄);依使用端經確認之版本逐位重現,與 `calcDirChange` 有三點有意之差異(R-ADP-03);週期表之值為 `{ len, mult }`(內建 `'14day'` 84 根倍數 1;經確認者為每根 1day 之 14 根倍數 1,以 `opt.kp` 自訂)、`opt.kp` 值不適用即拒(K3 之例外)、退化情形皆輸出有限數值、證據之等級(供參考之實例;換標的、週期、期間或真值之定義須重驗)、同類函數與外部套件之查核(R-ADP-07、R-ADP-08) | R-ADP-01～R-ADP-09 | §8 |
| 各 calc 之第 1 參數 `arr` 為必須參數且須為陣列(排程第 880 項):非陣列值一律 reject `invalid arr: must be an array`、先於 `key` 與 `opt`;空陣列之處置不變;站點全集 31 個 calc 與盤點指令;匯出 helper 之陣列參數同一判準與訊息(排程第 899 項,R-ARR-04) | R-ARR-01～R-ARR-04 | §9 |
| 距上次收盤突破前段區間之根數 `calcBreakAge`(使用端需求):前段區間 = 當根之前 len 根(不含當根)、收盤嚴格高於其最高 High 或低於其最低 Low 為突破(`opt.rangeSrc` 為 `'close'` 時區間改取最高 Close 與最低 Close,R-BRK-10)、輸出距上次突破之根數 `breakAge`(含上限 cap,只此一欄);依使用端經確認之兩個版本逐位重現(日線之 7 根、上限 60;4 小時線之 42 根、上限 360);週期表之值為 `{ len, cap }`(內建 `'7day'` 42 根、上限 360;日線之 7 根、上限 60 以 `opt.kp` 自訂)、`opt.kp` 值不適用即拒(K3 之例外)、輸入檢核同 `calcDirChangeAdp`(正之有限數、`Low <= Close <= High`)、證據之等級(供參考之實例;換標的、週期、期間或真值之定義須重驗)、同類函數與外部套件之查核(R-BRK-07、R-BRK-08) | R-BRK-01～R-BRK-10 | §10 |
| 前段各根之高低區間涵蓋當根收盤之比例 `calcRangeCover`(使用端需求):前段區間 = 當根之前 len 根(不含當根)、各根 `Low <= Close(k) <= High`(含等於)者為涵蓋、輸出涵蓋根數 ÷ len 之 `coverFrac`(0 ~ 1,只此一欄);依使用端經確認之兩個版本逐位重現(4 小時線之 42 根;日線之 14 根);週期表之值為根數(內建 `'7day'` 42 根;日線之 14 根以 `opt.kp` 自訂,值為參數物件或其他無效值即拒〔K3 之例外,R-PER-08〕)、輸入檢核同 `calcBreakAge`(正之有限數、`Low <= Close <= High`)、證據之等級(供參考之實例;換標的、週期、期間或真值之定義須重驗)、同類函數與外部套件之查核(R-RCV-07、R-RCV-08);權重選項 `opt.weight`(`'time'` 預設、`'volume'` 以 Volumn 為權重、`'range'` 以 ln(High ÷ Low) 為權重;權重和為 0 者退回等權;給了而無效即拒〔K3 之例外〕;預設逐位不變,R-RCV-10) | R-RCV-01～R-RCV-10 | §11 |
| 逐根迴圈之取值:`src` 內 lodash `get` 之路徑不得執行時組出字串(Gitea #389) | R-PERF-01 | §12 |
| 缺值、輸出鍵、輸出檔名與候選失敗:缺值不當成 0(站點全集;含 `caEma` 拒絕、`diviProt` 回 `null`)、`keyOut` 須為結果列之鍵、輸出檔名不得重複、校正之候選失敗不得默默變成不採納、`pickValue` 略過沒有 `time` 之列、`diviProt` 之 `null` 不得再參與運算、`keysIn` 拼錯、檢核以單次 calc 為單位 | R-MIS-01～R-MIS-10 | §13 |
| 數值範圍與視窗和:逐根欄位之絕對值不大於 1e100、輸出為有限數或 `null`、視窗和只取決於視窗內之值、各期共用逐根量、首筆與根數之門檻 | R-NUM-01～R-NUM-05 | §14 |
| 各函數之輸出版本 `outputVersions`:何時加 1、改 `src` 後之步驟、輸出紀錄與守門測試、升級 Node 後之處置 | R-VER-01 | §15 |

## 分冊索引

2026-12-26 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔;〈索引〉所寫之「本檔」指拆分前之 `rulebook.md`,所在之檔以本表為準.新增規則時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 總說明、依類之〈索引〉、分冊索引 | 〈索引〉 |
| `rulebook_period.md` | 週期表(根數為本)、`dataConvert`／`dataCalibrate` 之入口檢核;R-PER-01～R-PER-26〔2026-12-30續拆:本檔現留 R-PER-01～R-PER-21、R-PER-27、R-PER-28;其餘見下列〕 | §1 週期表 |
| `rulebook_period_convert.md` | `dataConvert` 之檢核先於計算、依期別之正規化常數、回傳列之統計、`nm.avg`／`nm.std`、必須參數之訊息 | R-PER-22～R-PER-26(原 §1) |
| `rulebook_dirchange.md` | `calcDirChange`(R-DIR)、自適應門檻 `calcDirChangeAdp`(R-ADP) | §2 方向改變法 calcDirChange、§8 自適應門檻方向改變法 calcDirChangeAdp |
| `rulebook_feature.md` | `calcMomz`、`calcVolx`、`calcDown`、`calcFlow`(R-FEA)、`calcLinFit`(R-LIN) | §3 特徵族 calcMomz、calcVolx、calcDown、cal、§7 線性迴歸之配適 calcLinFit〔2026-12-30續拆:本檔現留 §3(R-FEA);§7 見下列〕 |
| `rulebook_linfit.md` | `calcLinFit`(R-LIN) | §7 線性迴歸之配適 calcLinFit |
| `rulebook_option.md` | 選項與輸入檢核之統一(R-OPT) | §4 選項與輸入檢核之統一(R-OPT-01～R-OPT-12) |
| `rulebook_message.md` | 固定訊息(R-MSG:逐根欄位檢核、`pickValue`、`dataCalibrate` 不回顯輸入值、原始碼掃描之守門、必須參數之訊息)、各 calc 之第 1 參數 `arr` 與匯出 helper 之陣列參數檢核(R-ARR) | §5 固定訊息(R-MSG-01～R-MSG-06)、§9 各 calc 之 arr 與匯出 helper 之陣列參數檢核(R-ARR-01～R-ARR-04) |
| `rulebook_breakage.md` | `calcBreakAge`(R-BRK) | §10 距上次收盤突破前段區間之根數 calcBreakAge |
| `rulebook_rangecover.md` | `calcRangeCover`(R-RCV) | §11 前段各根之高低區間涵蓋當根收盤之比例 calcRangeCover〔2026-12-30續拆:本檔現留 R-RCV-01～R-RCV-09;R-RCV-10 見下列〕 |
| `rulebook_rangecover_weight.md` | `calcRangeCover` 之權重 `opt.weight` | R-RCV-10(原 §11) |
| `rulebook_io.md` | 寫檔與寫出目標(R-IO)、逐根迴圈之取值(R-PERF)、缺值與輸出鍵(R-MIS) | §6 寫檔與寫出目標、§12 逐根迴圈之取值、§13 缺值、輸出鍵、輸出檔名與候選失敗 |
| `rulebook_numeric.md` | 數值範圍與視窗和(R-NUM) | §14 數值範圍、非有限輸出與視窗和(R-NUM-01～R-NUM-05) |
| `rulebook_version.md` | 各函數之輸出版本 `outputVersions`、輸出紀錄與守門測試(R-VER) | §15 各函數之輸出版本(R-VER-01) |
