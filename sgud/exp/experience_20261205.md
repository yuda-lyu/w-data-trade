# 累積經驗(較早之章節)

本檔由 `experience.md` 於 2026-12-30 抽出(只搬移,標題與內容不變),索引見該檔.內文之「本檔」「上節」等為抽出前之說法.

## 自適應門檻方向改變法 `calcDirChangeAdp`(2026-12-04)

91. **逐位重現他方經確認之版本:運算次序不可「改良」**:成品(使用端之估計器)為文件定義 + 一份實作;要逐位相同須保持:窗內之和每根自窗首依序重加(不改滾動和)、`mult * sumR / len`(先乘後除,不改 `mult * (sumR / len)`)、翻轉以乘法式 `Close <= ext * (1 - th)` 與 `Close >= ext * (1 + th)`(不改為比值或對數差)、`Math.abs(Math.log(Close / tp)) / Math.log(1 + th)`(不改 `log1p`、不改兩個對數之差)。本庫既有之 `calcDirChange` 為對數對稱、固定 θ、起始同時追蹤最高最低,三點皆與成品不同,**不為「與 `calcDirChange` 一致」而改**(改後為另一個未經確認之估計器,與成品不逐位相同);三點寫入 JSDoc、README、R-ADP-03。逐位以兩層釘住:①測試內之獨立參考解(另一種寫法,容差 1e-9)對 294 格,抓定義錯誤;②成品變體之 sha256 快照(`c`、`rangeWin` 兩個常數換成各組之值,其餘逐字不變),抓運算次序之改動(換成 `log1p` 或比值式翻轉,快照即紅);快照之資料由只用四則運算之產生器產生,不依引擎之 `Math.exp` 等超越函數,快照不得以現行程式碼重產.
92. **成品之退化輸出與本庫之有限數慣例**:成品於門檻為 0(窗內各根高低相等)時 `dirRun` 為 `Infinity` 或 `NaN`(分母 `ln(1 + 0)` 為 0),且對非有限之振幅和略過該根(不更新狀態);本庫慣例為輸出有限、逐根對齊(`vs` 無缺口),故:狀態機照式更新(th 為 0 時任何未創新高之根即翻轉)、輸出於分母不大於 0 時為 0(比照 R-FEA-01「分母 0 ⇒ 定值」)、非有限之振幅和以 th 為 Infinity 處理(不翻轉、輸出 0,不略過);`Close / tp` 溢位或下溢才改用兩個對數之差(其餘維持成品之式,以逐位相同).**分母之守門以算出之 `ln(1 + th)` 為準,不以 th 為準**:th 為 1e-18 量級而 `1 + th` 為 1 時分母為 0 但 th 大於 0(測試以前提斷言釘住)。提出端對設計段之日線資料之對拍未遇門檻為 0 之窗,故退化情形只由合成資料測。
93. **週期表之值為參數物件時,`opt.kp` 值為正整數之處置**:`resolvePeriods` 之 `chkKp` 視正整數與參數物件皆有效,故值為整數而本函數需 `{ len, mult }` 者,須由 calc 自行拒(同 `calcKeltner`、`calcSupertrend`,其訊息為 `len is not a number`;本函數用 V19 固定訊息 `invalid opt.kp: must be an object of { len, mult } with …`);`mult` 不在 `SCALE_KEYS`,`chkKp` 不檢,**calc 須自檢**(`isenum` 且大於 0,數字字串轉數值);`len` 之無效(0、負、非整數)則由 `chkKp` 視為整張表非預期而改用內建表(K3),兩種處置並存,與 `calcKeltner` 之 `mult` 無檢核(只有 `mult is not a number`)相比較為嚴.`unit-kpLabels` 之 `PARAM` 須增本函數,其 K4 前提之訊息正規式(` is not a number$`)須依 calc 區分.
94. **換行之核對須逐位元組計**:以 `grep -c $'\r'` 計 CR 於本機 Git Bash 之引號展開下使樣式為空,每個檔皆回「全行」而誤判全庫為 CRLF;改以 node 逐位元組計 CRLF 與 LF(本庫:`src` 多為 CRLF〔`dataCalibrate.mjs`、`dataConvert.mjs` 為 LF〕、`test` 多為 LF〔工作樹中 `unit-calcPeriods`、`unit-errMsg`、`unit-intervalSec`、`unit-optIo`、`unit-resolvePeriods` 為 CRLF;新測試檔依多數用 LF,Gitea #299 裁示〕、`README.md` 與 `sgud/` 為 CRLF、`package.json`、`g.mjs` 為 LF).`.editorconfig` 為 `end_of_line = crlf`,與既有 `test` 之實況不符,新測試檔之換行由套件主責依其慣例定.
95. **變異測試之等價變異**:`mult: Number(cfg.mult)` 改為不轉換者輸出不變(乘法時字串自動轉為數值),`!isPlainObject(cfg)` 移除者輸出與訊息皆不變(整數之 `cfg.len` 為 `undefined`,仍被 `Number.isInteger` 拒),皆為等價;K4(檢測之值即使用之值)於此只能以原始碼掃描或型別斷言釘住,輸出測不到.

## 各 calc 之 `arr` 收嚴與套用他方 patch(排程第 880、893 項;2026-12-04)

96. **「非陣列回空結果」是偶然行為,收嚴判準取 `Array.isArray`**:改前各 calc 以 lodash `size` 取根數再與 `len` 比,故 `null`、`{}`、數字、短字串等都「根數不足」回空,不是設計之無資料語意.判準用語言原生 `Array.isArray`(dspec §3.6 A1):wsemi `isarr` 以 `toString` 標籤判定,偽造 `Symbol.toStringTag` 之物件會通過;`isearr` 把 `['']`、`[null]` 當空陣列.檢查放公開入口第一敘述(早於 `pickValue`、`key`、`opt`),否則 `calcMomz` 類於 `arr` 無效時先報 `key`.`[]` 之處置不動(跨 calc 不一致:`calcMa`/`calcEma`/`calcVec` 拒,其餘回空).
97. **改「無效值」之處置前先盤執行期全集,而非讀碼推論**:以腳本對聚合匯出之全部 calc × 各型輸入實跑,得改前之分布(同一型值在不同 calc 有「回空、拒、內部 TypeError」三種),改後再跑一次比對.既有測試有 12 案釘住舊行為(特徵族四個、`calcLinFit`、`calcDirChange`、`pickValue` 家族),皆須逐案改寫.
98. **套用他方 patch 後,其附帶之 sgud 敘述須以本庫實況核對**:patch 之經驗稱「`test` 全為 LF」,本庫工作樹實有 5 個 CRLF 檔;其收嚴範圍、訊息、K3 例外是否已登記亦依主控裁示改寫,不照稿.

## 距上次收盤突破前段區間之根數 `calcBreakAge`(2026-12-04)

99. **新增一個聚合匯出之 calc 須同步之寫死計數(清單)**:`unit-argsArr`(`CALCS` 數 2 處)、`unit-calcOpt`(`CALCS` 數、無宣告選項者之清單與個數)、`unit-optStrict`(`CALCS` 數與其標題、註解共 4 處)、`unit-kpLabels`(`CALCS` 數;參數物件類者須增 `PARAM`,K4 前提之訊息正規式依 calc 區分)、`unit-errMsg`(掃描檔數)、`unit-contract`(`ks`)、`unit-intervalSec`(`LENS`);漏改者全套首跑才紅(本案首跑 6 紅,皆為上列之計數).帳本之盤點數(`resolvePeriods\(KP, opt\)` 站數、`opt.intervalSec=14400` 檔數、`eachPeriod\(kp,` 站數、`chkArr` 站與檔數、`@param {Array} arr` 行數、R-MSG-04 之掃描檔數、R-OPT-05 之站點全集)**以實際 Grep 之結果改,不以加一推算**:本案以 Grep 核對時發現 `eachPeriod\(kp,` 之舊值 35 於 1.0.88 已落後實況(36)一個,為前案漏改,併改為現值 37.
100. **區間突破之落點:新函數而非 `calcDonchian` 之新欄**:①`calcDonchian` 預設視窗含當根,收盤不可能突破含自身之高低,須 `opt.excludeCurrent: true` 才有意義,新欄將使預設輸出恆為無值;②「距上次突破」為逐根之狀態(最近一次突破之根),`calcDonchian` 為無狀態之視窗統計;③週期表之值須含上限 `cap`(`calcDonchian` 之值為整數根數),加欄須混用兩種值型;④新增欄改變 `calcDonchian` 既有輸出之鍵,違反「不改既有函數之行為」;⑤其 `dcPctB` 於視窗內高低全相同時定為 0.5,無法表示突破.窗之定義與 `calcDonchian` 於 `opt.excludeCurrent` 為 `true` 者相同,以測試釘住(以其 `dcPctB` 大於 1 或小於 0 推得之齡逐位相同).
101. **兩個成品對非有限值之處理互異,輸入檢核須先於比較**:日線成品之 `h > hi` 對非數為假而略過、窗內全為非數時 `hi` 為 −Infinity 使任何收盤皆「突破」、High 為 Infinity 時改由下緣判定;4 小時線成品之單調佇列以 `!(前 > 當)` 淘汰,非數之 High 使其前之有限值全被清出(窗內有非數且其前有較高之 High 時,其後之最大值偏低而誤判突破),窗之最大非有限時該根不判突破.三案以兩成品實測互異(`probe` 腳本不入庫).本函數沿用本庫 OHLC 之慣例(正之有限數、`Low <= Close <= High`,整批 reject),於有效輸入下兩成品逐位相同,非有限值之行為不重現;須於 JSDoc、README、帳本載明此差異.
102. **使「上限」生效之測試資料:凍結段**:隨機漫步之資料於 len 7、cap 60 與 len 42、cap 360 從未達到上限(快照首版 `nCap` 為 0,等於未鑑別 `cap` 之路徑);須造長時間不嚴格突破之段(與前一根逐值相同之 K 線,永不突破),使齡達 cap 後持續封頂.造資料後先以參考解數「達上限之筆數」大於 0 再採信(本案以〈資料集之鑑別力〉案釘住);另一案(`mkStretch` 首版)因其後之根全在區間內而根本無突破、`vs` 為空,亦以同一前提抓到.
103. **只比較不算術之測試設計**:相鄰浮點數(1 ulp)以 `Float64Array` 與 `BigUint64Array` 共用同一塊記憶體、對位元型態加減 1 取得;基準值取 5e-324(非正規數)、1e-9、100、1e12、1e15、1e300,同一組相對位置之高低收皆須得同一判定(收盤等於前段最高或最低 ⇒ 不突破,差 1 ulp ⇒ 突破).容差型之錯誤實作(相對容差 1e-12、絕對容差 1e-9)皆被〈B1 對抗④窗之邊界〉與〈B4 對抗①大偏移而小變異〉殺死;其對量級之要求不同:相對容差於任何量級之 1 ulp 案皆被殺,絕對容差只被 1 ulp 小於容差之量級(基準值小於約 8.4e6,即 2 的 23 次方)殺死,故基準值須含小量級(1e-9)與一般量級(100),只用 1e12 以上者殺不死絕對容差.
104. **單調佇列之等價變異**:同值之淘汰(`<=` 改 `<`、`>=` 改 `>`)只改佇列內是否多留一個同值之舊根,窗內最大或最小之值不變,為等價變異(輸出逐位相同),不是測試之缺口;其餘佇列之變異(淘汰方向相反、隊首永不出窗、漏收部分根)皆被殺死.

## 匯出 helper 之陣列參數(第 899 項)與外審之收穫(2026-12-04)

105. **wsemi `isarr`/`isearr` 以 `toString` 標籤判陣列**:`{ [Symbol.toStringTag]: 'Array', length: 3, ... }` 會通過,`pickValue` 回 `[]`、`dataCalibrate` 拋原生 `TypeError`。資料陣列參數之判準一律 `Array.isArray`(`chkArr`);`isearr` 只用於其後之「非空」檢核。
106. **「差 1 ulp」之測試值須以相鄰浮點數構造並回驗**:`105 * (1 + Number.EPSILON)` 於 [64, 128) 之上半段是差 2 ulp,容許 1 ulp 違反之實作因此通過(外審抓出);用 `Float64Array`/`BigUint64Array` 之 `nextUp`,並斷言 `nextDown(x) === 基準`。反向:變異寫 `(1 + Number.EPSILON / 2)` 恰等於 1,是等價變異而非鑑別失敗,須改寫為加法 `x + x * Number.EPSILON / 2`。
107. **同步函數之「拋 vs 回 rejected promise」**:以 `await fn()` 收集錯誤之輔助函數分不出兩者;同步 helper 用 `assert.throws`。
108. **文件敘述之陷阱**:`opt.kp` 之 `len` 無效(0、負、非整數)是整張表非預期而改用內建表(`resolvePeriods` 之 `chkKp`),只有 `len` 缺漏與 `cap` 缺漏或無效才 reject——寫成「len 缺漏或無效即拒」即與行為不符;`tenkan` 等 `SCALE_KEYS` 由共用解析器檢查,不屬「其他鍵忽略」。

## 兩案同版合併:`calcBreakAge` 之 `opt.rangeSrc` 與 `calcRangeCover`(2026-12-05)

109. **兩份同基準之 patch 於共用檔衝突時,以 `git merge-file -p ours base theirs` 三方合併於暫存區**(base = 改前原檔,theirs = 乾淨原檔套第二份 patch 之結果),衝突段依兩案語意以腳本組裝,再逐行核對兩 patch 之增行皆在、刪行皆不在(例外逐一判讀);`git apply --3way` 會改動索引,不用.
110. **兩案各自正確,合併後之交叉敘述仍可能錯**:以「他函數之行為」表述本函數性質者(「`calcBreakAge` 之 `breakAge` 為 0 者 `coverFrac` 必為 0」),在另一案給他函數加了選項(`'close'` 來源,只高於前段各收盤)後即不成立.同版合併時,Grep 兩函數名互相出現之句子,逐句對照對方之新選項,並以反例測試釘住條件(`unit-calcRangeCover` 之 C1 末段).
111. **帳本之盤點指令寫入後從未實跑者會恆回 0 而舊值照抄**:未跳脫之 `(`、`?`(`Math.log(1 + th)`、`age > cap ? cap : age`)、改寫後已不存在之寫法、配到全部 calc 之寬樣式.合併改計數時以腳本解析帳本之 `Grep "…"` 指令逐條實跑(本輪一次更正 7 條),不要只改自己那一案之數字.
112. **共用解析器層之「每鍵只讀一次」不能代表各 calc**:`calcRangeCover` 只經 `resolvePeriods`,植入「呼叫兩次」時全套照綠,須在 calc 自己之測試檔以 Proxy 計次;另有宣告選項之 calc 皆另建 `getOptReader`,`opt.debug`、`opt.funLog` 實讀兩次(量法:以 `getOwnPropertyDescriptor`、`get` 兩陷阱計次).
113. **`npm install --offline` 之乾淨目錄安裝可能因快取缺某相依之 tarball 而 `ENOTCACHED`**(本輪為 `hash-wasm`):先以 `--prefer-offline` 於另一目錄安裝一次預熱快取,再對全新目錄 `--offline`.

## `calcRangeCover` 之權重與 `resolvePeriods` 收讀取器(2026-12-05,#308 併第 934 項)

114. **`v8.serialize` 不可作對拍之相等判定**:同一行程內同一份結果,第一次比對為不同、再序列化一次又逐位相同(V8 內部數值表示之差),首版對拍因而回報 10 處假差異。對拍之雜湊改用自寫之規格化字串序列化(型別帶標記,保留鍵序、`-0`、`NaN`、`undefined`、陣列洞),並以「-0 對 0」「鍵序對調」自驗。
115. **共用讀取器之副作用:警告去重由「全行程一次」變「每函數一次」**:wsemi `getOptReader` 之去重鍵含標籤,calc 以自己之讀取器傳入後,`opt.kp` 警告按函數各一次;敘述「每個鍵每個行程一次」之 README、帳本須一併改,並以同一案內重複呼叫兩函數之案釘住。
116. **公開函數加選用參數須考慮「原本被忽略之多餘引數」**:`resolvePeriods(kp, opt, x)` 於加參數前忽略 `x`,加後若不檢查即 `TypeError`;以「有 `strict` 方法之函數才沿用」守住(外審抓出)。
117. **變異須對應所擔心之性質,不是隨手改法**:欲驗「溢位重算之累加次序」,反向累加之變異在該夾具上恰得相同位元而存活,改為「換用 2 之冪為單位」(外審所指之另一種正確性寫法)才轉紅;存活時先查變異與夾具是否可區分。
