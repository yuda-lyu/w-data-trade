# 狀態:較早之歷輪紀錄

本檔由 `sgud/state/state.md` 抽出(只搬移、未改寫),依原順序;現況以 `state.md` 與規則帳本為準,各段內「待辦」「未提交」等字樣為該輪當時之狀態.

## 最近一次驗證(2026-11-18,Gitea #180 修正輪,對工作樹起始之 1.0.49)

- 全套 `npx mocha --no-parallel "test/*.test.mjs"` 與 `npm test`(`--parallel`):630 通過、0 失敗(1.0.49 為 723;移除 `barsPerDay` 之換算測試後淨減).
- 修前紅:新測試(`unit-intervalSec`、`unit-resolvePeriods`、`unit-calcPeriods`、`unit-calcAts`)於 1.0.49 之 `src` 下 182 案中 129 案紅、53 案綠(綠者為守門案:`opt.kp` 原樣採用 21 案、必須參數檢核、14400 與未給相同、`calcAts` len = 2、`dataConvert` 正常寫檔對照等).
- 變異 64 項全數轉紅:提案 32 項中與 `barsPerDay` 無關者 27 項(標籤規則 7、`intervalSec` 檢核 6、`opt.kp`/複製/鍵序 4、`periodInfo` 5、`dataConvert` 3、`dataCalibrate` 2)、恆等 2;主控裁定:`barsPerDay` 移除 6、`intervalSec` 無效即拋 7、V19 訊息 4、`calcAts` len = 1 共 4、V17 入口檢核 14(其中 1 項於補「同 method 多個 deal 之順序」測試後轉紅).
- 等價對拍(工作樹起始之 `src` 複本 = HEAD 內容,對現行 `src`;合成資料):22 calc × 10 組序列 × 13 種 opt 共 2860 組逐位相同(含 625 組兩版皆 reject 且訊息相同;另 9 組為 `calcAts` len = 1 之預期差異:舊 NaN、新 0,其餘欄位相同);`intervalSec` 14400 與 `'14400'` 5702 組與舊版未給相同;`intervalSec` 60/900/3600/43200/86400/604800 共 17106 組 `len`、`vs` 與舊版未給逐筆相同、只有 `period` 不同(73926 個期別標籤改變且符合規則);`barsPerDay`(24/1/6/0.01/'abc'/0)17106 組與未給相同;`dataConvert` 52 組(106 檔)與 `dataCalibrate` 5 組與舊版相同(另 2 組為預期差異:第 2 個 method 無效,舊版已寫前面 method 之檔、新版不寫,拒絕訊息相同).去註解後之程式碼比對:22 個 calc 檔僅 `calcAts` 不同,21 個 KP 表內容 0 差異.
- 工具:`eslint`(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;自有套件使用界線掃描(L0e)必修 0、待判讀 0.
- 等價對拍(工作樹起始之 `src` 複本對現行 `src`;合成資料):22 calc × 10 組序列 × 13 種 opt 共 2860 組逐位相同(含 625 組兩版皆 reject 且訊息相同;另 9 組為 `calcAts` len = 1 之預期差異:舊 NaN、新 0,其餘欄位相同);`intervalSec` 14400 與 `'14400'` 5702 組與舊版未給相同;`intervalSec` 60/900/3600/43200/86400/604800 共 17106 組 `len`、`vs` 與舊版未給逐筆相同、只有 `period` 不同(73926 期標籤變動且符合規則);`barsPerDay`(24/1/6/0.01/'abc'/0)17106 組與未給相同;`dataConvert` 52 組(106 檔)與 `dataCalibrate` 5 組與舊版相同(另 2 組為預期差異:第 2 個 method 無效,舊版已寫前面 method 之檔、新版不寫,拒絕訊息相同).
- 工具:`eslint`(`.eslintrc.js`)0 問題(改動之 14 檔);自有套件使用界線掃描(L0e)必修 0、待判讀 0.
- 真實交易所資料之實證(日線標籤、鍵數、暖機)為提出端實測,本輪無該資料,未重現(以合成資料之 sha256 與逐位對拍代之).
- 下游:曾傳入 `barsPerDay` 之呼叫端須改傳 `intervalSec`(傳入 `barsPerDay` 現視為未知鍵而忽略,輸出同未給);由主控另派.

## 最近一次驗證(2026-11-24,Gitea #209:方向改變法 `calcDirChange` 與 `periodInfo` 認 `${N}pct`,對 1.0.57)

- 全套 `npm test`(`--parallel`):656 通過、0 失敗、0 略過,連跑 5 次皆同(1.0.57 為 630;新增 `unit-calcDirChange` 16 案、`unit-contract` 之 `calcDirChange` 6 案、`unit-intervalSec` 之 `Npct` 4 案).`npm pack` 發布包解開之目錄(自建 `node_modules`、不建目錄連結、掛模組解析守門):656 通過、0 失敗,連跑 3 次.含 `unit-calcDirChange` 與 `unit-intervalSec` 二檔之 `--parallel` 連跑 20 次皆 95 通過.
- 修前紅:(a) 1.0.57 之 `src` 配新測試:`unit-calcDirChange` 因模組不存在整檔不載入;`unit-contract` 139 案中 7 案紅(皆為 `calcDirChange` 之案)、132 案綠;`unit-intervalSec` 2 案紅(`Npct` 之回傳與接受集合;另 2 案為守門案,於 1.0.57 亦綠:拒絕寫法、無效 `intervalSec` 先拋).(b) 最終 `src` 但 `periodInfo` 還原為 1.0.57:3 案紅(`unit-calcDirChange` 1、`unit-intervalSec` 2).
- 變異(本套件無變異工具,手動植入於鏡像根,跑 `unit-calcDirChange`、`unit-contract`、`unit-intervalSec`、`unit-calcPeriods`、`unit-resolvePeriods`;錨點須恰中 1 次,否則判失敗;無摘要者判未判定):58 項,紅 54、存活 4,存活者皆為等價變異(起始兩條件之檢查次序互換、`lc > ext` 改 `>=`、換向判定不用 `else`、`Close` 不檢 `isNumber`).含:四處門檻之等號(起始漲、起始跌、漲中換跌、跌中換漲)、轉折點之取法、換向時 `ext` 不改記、創新高不更新、`dirRetrace`/`dirRun` 正負號、`dirAge` 起算與不歸 0、偷看下一根(2 種非因果)、線性門檻、`Close` 檢核 3 種、`opt.intervalSec` 檢核 2 種、改經 `resolvePeriods(KP, opt)`、確認前亦輸出、`len` 與 `pct` 之值、`opt.kp` 之物件值不拒;`periodInfo` 16 項(不認 pct、認 0pct 或前導零、認小數、大小寫不分、無起首或結尾錨、`spanSec`/`bars` 非 0、判斷先於 `opt.intervalSec` 檢核、只認多位數、容許尾端空白或換行、以尾綴判定、多行旗標、可無數字、認正負號、限制位數)全紅.「跌中換漲之等號」於初跑存活(草案之等號案只覆蓋三處),補 `[up, 1, up]` 一案後轉紅.
- 既有輸出之逐位比對(1.0.57 之 `src` 對最終 `src`,合成資料各欄逐筆相異,雜湊整個輸出樹):54,097 鍵——22 個 calc(聚合匯出與直接匯入兩路)× 8 組序列(含溢價指數型、3 根、1 根、空陣列、含無效 `Close`、`null`)× 2 個 `key` × 各種 opt(含無效 `intervalSec`、`opt.kp`、`opt.debug`、各 calc 之既有 opt 鍵與 12 種值)共 15,552 鍵,另 `resolvePeriods` 2,644、`periodInfo` 格狀 19,903(每鍵跨 25 種 opt)、`spanSecOf` 13,287、`spanLabelOf` 738、`chkIntervalSec` 23、`pickValue` 36、`diviProt` 1,040、`caEma` 300、`dataConvert` 538(回傳與整個輸出夾之檔名清單與每檔內容 269 組)、`dataCalibrate` 3、聚合匯出與行程 `cwd` 樹等 33:53,793 鍵逐位相同,304 鍵為預期之差異(檔案清單與聚合匯出之鍵恰多 `calcDirChange`;`periodInfo` 對 302 個 `^[1-9][0-9]*pct$` 之標籤由拋錯改為回 0 根 0 秒),非預期 0.工具以 8 項變異自驗(多寫一檔、少寫一檔、改一個數字、`cwd` 多寫、`-0`、拒絕訊息、警告文字、物件鍵序)皆判為不同,基準跑兩次逐位相同.
- `periodInfo` 接受集合(n 0～300 × 單位 day、hr、m、pct、PCT、Pct、pcts、p、%、無 × 前綴 無、0、00、+、-、空白):1.0.57 收 363 格(皆時間跨度標籤)、新版收 663 格(+300 個 `Npct`,即 n 1～300、無前綴),其餘 17,760 格不變(363 格原本即收、17,397 格仍拒);另 33 個雜項輸入(`none` 之變形、空白、全形、非字串、既有標籤、`1000000pct`、40 位數之 `Npct` 等)中只有該 2 個 `Npct` 改為收,其餘不變.1.0.57 已收者之回傳與已拒者之訊息逐位相同.
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;自有套件使用界線掃描(L0e)掃描 40 檔必修 0、待判讀 0;private-guard CLEAN;`@example` 實跑之值與 JSDoc、README 相同.
- 獨立複審(sonnet,唯讀):因果性 7,500 次截斷比對 0 差異;與獨立撰寫之參考實作(6 組隨機漫步 × 4 門檻、3,000 組格點、邊界構造)0 差異;`periodInfo` 55 種標籤 × 27 種 opt 差異僅 75 組(皆 `Npct` × 有效 `intervalSec`);缺陷 5 項皆為文件類(狀態檔未更新、`RE_PCT` 行數、「先出現之極值已確認」之理由敘述、非陣列 `arr` 之敘述、`opt.debug` 警告文字),已修.

## 最近一次驗證(2026-11-28,Gitea #227:特徵族 `calcMomz`、`calcVolx`、`calcDown`、`calcFlow`,對 1.0.66)

- 全套 `npm test`(`--parallel`)連跑 5 次、`--no-parallel` 1 次:皆 755 通過、0 失敗、0 略過(1.0.66 為 656;新增 99 = 四個新測試檔 71〔`unit-calcMomz` 18、`unit-calcVolx` 21、`unit-calcDown` 18、`unit-calcFlow` 14;提案草案為 60,另加 11〕+ `unit-contract` 24 + `unit-intervalSec` 4).發布包(`npm pack`)解開之目錄(自建 `node_modules`、不建目錄連結):755 通過、0 失敗、0 略過(`npm install` 自建 `node_modules`、不建目錄連結;本輪未掛模組解析守門,解開目錄位於本庫 `./tmp/` 之下)。
- 既有 656 案原樣通過(R-PER-02):HEAD 之 31 個測試檔(未改)配新 `src`,`--parallel`:656 通過、0 失敗、0 略過.
- 提案草案之 60 案配最終 `src`:53 通過、7 案紅,7 案皆為本案有意改變之行為(無效選項 reject 改為改用預設 4 案、`key` 訊息 2 案、OHLC 不一致之 K 線 1 案).
- 修前紅(最終測試配草案 `src`):223 通過、11 案紅——σ 之下限 4(`calcMomz` 2、`calcDown` 2)、K3 選項 4(四個 calc 各 1)、`key` 檢核 2、OHLC 一致性 1;其餘為守門與行為保持案(暖機根數、`jumpShare` 不截斷、手算例等,於草案 `src` 亦綠).
- 變異 94 項(本套件無變異工具,手動植入於鏡像根,每項跑該 calc 之測試檔與 `unit-contract`;錨點須恰中 1 次;無摘要者判未判定):殺死 90、存活 4、未判定 0.含提案〈驗證建議〉5 之四項(`calcFlow` 之 `scaleMin` 預設改回固定 30、`calcDown` 之 σ 改為不含當根、`calcVolx` 之 tr 改為只取當根高低差、`calcMomz` 之 σ 改為樣本標準差)皆殺死;σ 下限之放大(1e-8)、縮小(1e-14)、移除,OHLC 檢核之 5 種局部放寬或移除,`jumpShare` 截斷,偷看下一根(4 處),`scaleMin` 跨鍵檢核之移除與放寬,K3 邊界(`min` 放寬 5 處、`eps`/`crashK` 接受 0),警告 tag 與描述之錯置,`key` 檢核之移除與次序,暖機與 s0 各項.存活 4 項皆為等價:①`MZ-S4`(`sd >= SIG_ZERO`)——僅 σ 恰等於 1e-12 時不同,隨機 300 萬窗 0 次、1e-12 非 2^-50 之整數倍(r 為 lc 之差,不可能恰為 ±1e-12);②`DN-S16`(`crashK` 不轉數值)——僅用於 `-crashK`,隱式轉型同值;③`DN-S17`(`downVol` 分子含平盤量)——植入處位於 `r < 0` 分支內,`r === 0` 不可達(變異設計之誤,不可達碼);④`VX-S14`(`chop` 不防 tr 之和為 0)——高低涵蓋開收之 K 線(已強制)高低差 > 0 則 tr 之和必 > 0,4,000 組隨機合法序列(平盤同價位、平盤跳空、一般)× 3 期對拍 0 差異.
- 工具:eslint(`.eslintrc.js`)對改動之 12 個 `src`/`test` 檔 0 問題(草案之測試檔原有 29 項,已修);JSDoc(`npx jsdoc -c .jsdoc`,輸出至暫存夾)無 ERROR/WARN,四個 calc 之 `@example` 實跑之值與 JSDoc 相符;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.
- 效能(合成資料、全部 9 期):2,971 根各 5~22 毫秒、20,000 根各 30~170 毫秒.

## 最近一次驗證(2026-11-28,Gitea #228:`dataConvert` 之 `deal.nm.byPeriod` 與回傳列統計,對 1.0.67)

- 全套 `npm test`(`--parallel`):842 通過、0 失敗、0 略過(1.0.67 為 755;新增 87 = `unit-dataConvert` 之 D1 7、D2 8、D3 54、D4 10、D5 3、D6 5;提案草案為 76,另加 11).既有 755 案原樣通過,唯一改動之既有測試為 `unit-calcPeriods` 之一處斷言(改為去除各期之 `period` 後比對並另斷言標籤;改前之該測試檔對新 `src` 為 1 案紅,即預期之差異).
- 修前紅:最終測試對 1.0.67 之 `dataConvert`:10 通過、77 紅(通過者為守門案:對拍快照 4、前提斷言、`byPeriod` 未給或空物件同未給、輸入不被改寫、`denyOutput`、`deal.nm` 非物件之訊息優先、有效邊界值〔舊碼忽略 `byPeriod`〕);對提案草案之 `src`(86 案時):80 通過、6 紅,皆為本輪補強之處:`nm.byPeriod` 本身為存取器且拋錯時 reject 之訊息洩漏拋出之原訊息(固定訊息之缺陷)、`±Infinity` 相鄰兩值之分位數為 NaN、檢測之值即使用之值四案(存取器第 2 次讀取回傳他值、`nm.byPeriod` 存取器、`Proxy` 計次、檢核後被改動).
- 對拍(L3;暫存腳本,未入庫):原版(1.0.67 之 `dataConvert`)對新版,123 案(`src` 下 27 個 `calc*` × 4hr 與日線、邊緣 calc 與 10 種 `nm`〔含 `byPeriod` 為 `null`、`undefined`〕、草案 4 案 + 3 個擴充、破壞輸入 32 案),雜湊整個輸出樹(3,409 個檔)、既有七欄(保留 `undefined`、`NaN`、`±Infinity`、`-0`)、502 列、拒絕訊息(29 案被拒)與 25 行 `console` 輸出:差異 0;新版回傳列之欄位名稱次序 502 列皆為既有七欄之後接 `n,median,q25,q75,periods`;基準對基準、新版對新版皆 0 差異.工具以 12 項變異自驗(多寫一檔、少寫一檔、改一個數字、少一行 `console.log`、欄位次序、訊息字面、`null` 之 `byPeriod` 亦拒、`denyOutput` 失效、空序列之 `min`、正規化改為乘倒數、`nm.avg` 預設、檢核後移)皆判為不同(首輪「欄位次序」判為相同,補比各列之 `Object.keys` 後修正,見經驗 47).
- 變異(手動植入於鏡像根〔只複製檔案〕,跑 `unit-dataConvert`、`unit-calcPeriods`、`unit-intervalSec`、`unit-calcDirChange`;錨點須恰中 1 次;無摘要者判未判定):47 項,殺死 45、存活 2、未判定 0.含提案〈驗證建議〉6 之五項(有鍵之期別仍用共用之 `avg`、仍用共用之 `std`、排序拿掉、`std` 為 0 放行、`null` 之 `byPeriod` 亦檢核)與「第 75 百分位取成第 25」,皆殺死;自選 41 項:分位數 12(`q25`/`median` 取錯、`floor` 改 `round`、`h` 用 n、`f === 0` 捷徑移除、`Infinity` 專用處理移除與只取 a 或 b、內插只取下界與權重反向)、統計 12(NaN 與非數值計入、n 為 0 不早退、`avg` 以排序陣列計、`max`/`min` 取次、`len` 為 0、回傳列 `n`/`q75`/次序/`periods`、空序列分位數為 0)、檢核與快照 17(`avg`/`std` 無限放行、各值或容器不檢物件、讀取拋錯視為未給、走訪含不可列舉或繼承之鍵、快照改為使用時再讀、同一 deal 重讀、不使用快照、`avg` 與 `std` 對調、訊息字面、檢核結果不拒絕、`keyIn` 不在 `keysIn` 內仍檢核、鍵名小寫、以 `len` 查快照).存活 2 項皆為等價:①`Q5`(`Infinity` 之判定只看較小端 a):排序後 a ≤ b,a 有限而 b 非有限即 b = +Infinity,`a + f × (b − a)` 亦為 +Infinity,於長度 2～6、值取自 {−Infinity, −1, 0, 2.5, Infinity}、q ∈ {0.25, 0.5, 0.75} 之 58,575 組窮舉對拍差異 0;②`C3`(`avg` 不檢 `typeof`):`Number.isFinite` 不轉型,對 26 種值(數字字串、BigInt、`null`、物件、包裝物件等)與 `typeof === 'number' && Number.isFinite` 之結果全同,窮舉差異 0(保留 `typeof` 為明示「不收數字字串與 BigInt」之意圖).
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN,`@example` 實跑之值與 JSDoc 相同;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN(建議檔刪除後).
- 效能(本機實測,20,000 根 × 4 個 method〔`calcMa`、`calcVec`、`calcRsi`、`calcMacd`〕、`denyOutput`、交錯各 7 次之中位數):原版 915 毫秒、新版 1,060 毫秒(約 1.16 倍);提出方所報 1.95 倍(其 method 組合不同)未重現,不加略過統計之選項(主控已定).

## 最近一次驗證(2026-11-28,`dataConvert` 統計口徑統一為只取有限數值,對 1.0.68 之 HEAD)

- 全套 `npm test`(`--parallel`)一次:845 通過、0 失敗、0 略過(HEAD 為 842;`unit-dataConvert` 由 87 案改為 90 案).改動之既有測試僅 `unit-dataConvert` D4 內:語意改寫 3 案(n 為 0 之期、空序列、BigInt)、改標題 1 案(NaN)、刪 2 案(`Infinity` 計入 n、`±Infinity` 相鄰兩值之分位數;併入新案)、新增 5 案(含 `±Infinity` 與 `NaN` 之期等於去除非有限值後之統計、各種排列、正規化不變、`0` 與 `-0` 之平手、n 與 avg/std 同母體),另 `brute` 改為只取有限數值;其餘既有測試原樣通過.
- 修前紅:新測試(`unit-dataConvert`)對 HEAD 之 `src`:83 通過、7 紅(皆為本輪改寫之處:n 為 0 之期〔含全為非有限〕、含 `±Infinity` 與 `NaN` 之期等於去除非有限值後之統計、各種排列、正規化不變〔檔內容守門部分為綠,統計部分紅〕、空序列之 `min`/`max` 為 `null`、n 與 avg/std 同母體、BigInt 之回傳列 `min`/`max`);守門案(`0` 與 `-0` 之平手)於 HEAD 亦綠.反向:HEAD 之測試檔(改前)對新 `src`:84 通過、3 紅,3 案皆為語意改變之舊斷言(`Infinity` 計入 n、`±Infinity` 相鄰兩值之分位數、空序列之 `min`/`max` 為 `undefined`).
- 變異(手動植入於鏡像根〔只複製檔案〕,跑 `unit-dataConvert`、`unit-calcPeriods`、`unit-intervalSec`、`unit-calcDirChange`;錨點須恰中 1 次;無摘要者判未判定):31 項,殺死 28、存活 3、未判定 0.含派工指定之「`n` 改回計入 `Infinity`」(V02)、「分位數不濾」(V03);另:母體只排 `NaN`、只排 `+Infinity`、只排 `-Infinity`、BigInt 計入,`min`/`max` 不濾(週期與回傳列各自)、改取排序後之首末(`0` 與 `-0` 之平手)、n 為 0 之早退與 `undefined` 之 `min`/`max`、排序拿掉、內插差反向、`f === 0` 捷徑移除,回傳列之 `n`/`median`/`q25`/`q75`/`avg` 取錯、回傳列母體只排 `NaN`,正規化改為非有限值寫成 `0`、`periods` 改取回傳列,`avg` 取中位數、`std` 取 `null`、`q75`、`median` 之位置.存活 3 項皆為等價:V25(`arrAverage(ps)` 取代 `arrAverage(vs)`)、V26(`arrStd(ps)` 取代 `arrStd(vs)`)——w-statistic 自行以同一函數過濾;V27(`quantile7` 恢復 `±Infinity` 特例)——排序後之有限值相鄰兩值不觸發;三者以 30,000 組隨機(各期 0~9 值,含 `NaN`、`±Infinity`、`0`、`-0`、近 `Number.MAX_VALUE` 與 `5e-324` 之值,4 種 `nm`)經 `dataConvert` 對拍原碼,回傳列整體以 `Object.is` 語意比對差異 0(其中含 n 為 0 之期 7,590 組、回傳列有值 29,025 組).
- 對拍:有限資料下回傳列之 `avg`、`std`、`min`、`max` 逐位相同(20,000 根 × 4 個 method 與 HEAD 對拍,`Object.is`);測試內之 D1 快照 4 案(sha256)仍綠.
- 效能(本機實測,20,000 根 × 4 個 method〔`calcMa`、`calcVec`、`calcRsi`、`calcMacd`〕、`denyOutput`、交錯各 7 次之中位數):HEAD 1,009 毫秒、新版 1,030 毫秒(約 1.02 倍).
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN,`@example` 實跑之值與 JSDoc 相同;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.
- 極端值(未處理,見下):有限但近 `Number.MAX_VALUE` 之值,`b − a` 溢位時分位數為 `Infinity`(例 `[-1.7e308, 1.7e308]` 之中位數),w-statistic 之 `avg`、`std` 於約 1e154 以上之平方、近上限之和亦溢位為 `Infinity`.

## 最近一次驗證(2026-11-28,第 688 項:選項與輸入檢核之統一,對 HEAD)

- 全套 `npm test`(`--parallel`)一次:**1051 通過、0 失敗、0 略過**(HEAD 為 845;+206 = `unit-calcOpt` 138、`unit-dataConvert` D7/D8 +59 並刪 1 案、`unit-resolvePeriods` +9、`unit-intervalSec` +1).
- HEAD 之既有測試檔(845 案,未改)對新 `src`:830 通過、15 失敗,15 案即下列行為改變表之已知差異(S9 之 9 案訊息、D3 優先順序之訊息 1、D4 之 BigInt 1、`unit-intervalSec` S6 之警告鍵名 1、`unit-calcDirChange` S8 與 `unit-resolvePeriods` 〈opt.debug 警告〉之 `funLog` 參數各 1、`unit-resolvePeriods` 之具名匯出清單 1);該 15 案已改寫並註明(改前之 `unit-calcDirChange`、`unit-resolvePeriods` 因匯入已移除之 `resetWarned` 而整檔不載入,於鏡像補轉呼叫之 `resetWarned` 後計得此數).其餘 830 案原樣通過.
- 修前紅:新測試對 HEAD 之 `src`——`unit-calcOpt` 138 案中 92 紅、46 綠(綠者為守門案:站點盤點 29 案〔舊碼亦只讀宣告之鍵,盤點之鑑別力由變異 D04~D06 證明〕、部分站點之合法值生效與邊界值、`calcOrig` 不讀 `opt` 等);改動之 4 檔(`unit-dataConvert`、`unit-resolvePeriods`、`unit-intervalSec`、`unit-calcDirChange`)285 案中 79 紅.
- 變異(手動植入於鏡像根〔只複製檔案〕;錨點須恰中 1 次〔依檔內換行 CRLF/LF 轉換錨點〕,否則判失敗;無摘要者判未判定):47 項,**殺死 47、存活 0、未判定 0**.分類:改用預設改回拒絕 8(`calcAtr` 之 `plusClose`、`calcBbpb` 之 `k`、`calcDonchian` 之 `excludeCurrent`、`calcRsi` 之 `seed`、`calcMfi` 之 `eps`、`resolvePeriods` 之 `opt.kp`、`caEma` 之 `norm`、`diviProt` 之 `plusDenominator`)、拒絕改回改用預設 7(`readIntervalSec` 無效與讀取拋錯、`calcDirChange` 之物件值、`nm.avg`、`nm.std`、`dataCalibrate` 之檢核、`periodInfo`)、訊息回顯輸入或 `console` 輸出 7(`dataConvert` 4 處、`calcAtr` 之警告描述、`chkIntervalSec` 之訊息、`method` 不在 `kp` 之傾印)、其他 25(K4 轉換移除、型別放寬〔`typeof` 為 number、布林放寬 3 種、`eps` 範圍放寬與邊界、列舉放寬 2 種〕、預設值錯置、鍵名錯字、未宣告之讀取、漏讀、警告 tag、`opt.kp` 重複檢測與不轉換、展開整份 `opt`、`nm` 不用快照、`std` 下界、收數字字串、`null` 視為給了、檢核次序、預設值錯置、單一入口之 tag).以改前之測試檔(HEAD 之 845 案,於鏡像補 `resetWarned`)重跑同一批變異:殺死 13、存活 34(判準:失敗數大於同測試清單於未變異之基準 15),即新測試補到之洞.
- 等價對拍(L3;暫存腳本,未入庫):HEAD 之 `src` 複本對現行 `src`,27 calc × 7 序列(含震盪、定值、單調上升與下降、近 0 之指數型、3 根、空陣列)× 各 calc 之合法選項值(逐鍵逐值、與 `intervalSec` 併用、全部鍵併用各 2 組)與共通 opt(`intervalSec`、有效與非預期之 `kp`、`debug`、已移除之 `barsPerDay`、未知鍵、無效之 `intervalSec`)共 4,389 案,序列化區分 `NaN`、`±Infinity`、`-0`、`undefined`、鍵序,錯誤以訊息比對:輸出差異 0(其中 725 案兩版皆 reject 且訊息逐字相同);雜湊相同;工具自驗(改一個數字、少一案、多一案、`-0` 與 `0`、`NaN` 與 `null`)皆判為不同.`dataConvert` 之合法輸入由 `unit-dataConvert` 之 D1 快照(sha256,HEAD 之輸出)與 D7 之「7 組合法值與以往算式逐位相同」釘住.
- 工具:eslint(`.eslintrc.js`)對 `src/*.mjs`、`test/*.mjs`、`g.mjs` 0 問題;JSDoc(`npx jsdoc -c .jsdoc -d <暫存夾>`)無 ERROR/WARN;自有套件使用界線掃描(L0e)掃描 44 檔必修 0、待判讀 0;private-guard CLEAN.
- OHLC 一致性推及既有 calc 之評估(只評估、未實作;探測腳本為暫存):合成 260 根中 37 根不一致(Low > Open、High < Close、High < Low 各一型)時,22 個既有 calc 中 12 個之輸出隨之改變(`calcAdx`、`calcAtr`、`calcCandle`、`calcDonchian`、`calcIchimoku`、`calcKdj`、`calcKeltner`、`calcKlr`、`calcMfi`、`calcSupertrend`、`calcVortex`、`calcVwap`;皆為有限值,無 `NaN`、`Infinity`),違反其欄位定義域者只有 `calcCandle` 三個比例(97 筆越出 [0, 1])與 `calcDonchian` 之 `dcPctB`(27 筆越出 [0, 1]);`calcKdj`(K、D 因平滑仍在 [0, 100])、`calcAtr`、`calcAdx`、`calcVortex`、`calcSupertrend`、`calcKeltner`(以 `abs`/`max`/`min` 取用)仍為良定義之值.結論與選項見回報之需裁示;影響:推及即使既有使用端遇 1 根壞資料時整批 reject(目前為有限但可疑之值).
- 行為改變表(選項或入口 × 舊處置 × 新處置 × 規格條目):

| 選項或入口 | 舊處置 | 新處置 | 規格條目 |
|---|---|---|---|
| 數值類選項(`plusClose`〔`calcAtr`、`calcIchimoku`、`calcKlr`、`calcSupertrend`〕、`plusMiddle`、`subMid`、`plusMid`、`plusBandWidth`、`plusCloudMid`、`plusTenkans`、`k`、`powMid`、`diviProt` 之 `plusDenominator`)給了非預期之值(`NaN`、`±Infinity`、布林、物件、陣列、BigInt、非數字字串) | 原樣進算術(`NaN`、`Infinity` 外洩;布林、`null` 當 0 或 1;字串串接) | 視為未給、改用預設,`opt.debug` 恰為 `true` 時警告一次(固定詞彙、不含傳入之值) | K3、R-OPT-01、R-OPT-02 |
| 同上,給了數字字串(`'5'`、`' 5 '`、`'1e1'`) | 字串進算術(串接而錯,或依運算子強制轉型而不一致) | 轉為數值後使用(K4、K7) | K4、K7、R-OPT-02 |
| 同上,給了 `null` | `null` 進算術(如 `powMid: null` 為指數 0) | 視為未給(取預設,如 `powMid` 為 1) | V5、R-OPT-01 |
| `eps`(`calcMfi`、`calcRsi`)給了負數或上列非預期之值 | 原樣比較(`<= eps`) | 須為不小於 0 之有效數字;非預期改用預設 1e-12 | R-OPT-02 |
| `norm`(`calcMa`、`calcEma`、`calcVec`、`caEma`)、`excludeCurrent`(`calcDonchian`)給了非布林之 truthy 值(`1`、`'true'`、`'y'`、物件) | 當 `true` | 非預期、改用預設 `false`(只收 `true`、`false`;K5);falsy 之非布林(`0`、`''`、`NaN`)結果同舊、多一則 debug 警告 | K3、K5、R-OPT-02 |
| `seed`(`calcRsi`)給了非 `'sma'`、`'first'` 之值 | 當 `'sma'` | 結果同舊、多一則 debug 警告 | K3、R-OPT-02 |
| `opt.kp` 之 debug 警告 | `funLog` 第 2 參數 `{ fn: 'resolvePeriods', reason: 'invalid', key: 'opt.kp' }`、`resolvePeriods.mjs` 匯出 `resetWarned` | 第 2 參數 `{ fn: 'w-data-trade resolvePeriods', reason: 'invalid', key: 'kp' }`(警告文字不變);去重表歸 wsemi,不再匯出 `resetWarned`;新增匯出 `readIntervalSec` | R-PER-10、R-PER-11 |
| `opt.kp`、`opt.debug`、`opt.funLog`(或各選項)為讀取即拋錯之存取器,或 `opt.kp` 之值內存取器拋錯 | reject 拋出者之原訊息 | 視為未給(改用內建表、預設),不 reject | V11、R-OPT-04 |
| `opt.intervalSec` 讀取拋錯、或 `opt` 為已撤銷之 Proxy | reject 拋出者之訊息或 `TypeError` | reject 固定訊息 `invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000` | R-PER-16、R-OPT-04 |
| `calcDirChange` 之 `opt` 內他鍵之存取器拋錯(原 `{ ...opt, … }` 展開) | 外洩拋出者之訊息 | 不展開、不受影響 | V11、R-OPT-04 |
| `dataConvert` 檢核失敗(7 處)之 `console.log` | 傾印 `methods`、`m`、`kp`、`deals`、`deal` | 不輸出 | V20、R-PER-22 |
| `dataConvert` 檢核失敗之訊息(7 種) | `invalid keyIn[…]`、`invalid m[…]`、`invalid m.method[…]`、`invalid m.method[…] in kp`、`invalid m.deals[…]`、`invalid deal.keyOut[…]`、`invalid deal.nm[…]`(方括號內為輸入值) | 固定詞彙:`invalid opt.keysIn[i]: must be a non-empty string`、`invalid methods[i]: must be a non-empty object`、`invalid methods[i].method: must be a non-empty string`、`invalid methods[i].method: must be a key of kp`、`invalid methods[i].deals: must be a non-empty array`、`invalid deal.keyOut: must be a non-empty string`、`invalid deal.nm: must be a non-empty object` | V19、V20、R-PER-22 |
| `deal.nm.avg`、`deal.nm.std` 為數字字串、BigInt、布林、物件、`NaN`、`±Infinity`,或 `std` 為 0 或負 | 無檢核:數字字串依強制轉型運作;`std` 為 0 得 `±Infinity`/`NaN`、為負反號;其餘得 `NaN` | reject `invalid deal.nm.avg: must be a finite number` 或 `invalid deal.nm.std: must be a finite number greater than 0`,先於任何計算與寫檔 | K4、V11、V17、V19、R-PER-25 |
| `deal.nm.avg`、`deal.nm.std` 為 `null` | `avg` 為 `null` 時同 0;`std` 為 `null` 時除以 0 | 視為未給(avg 0、std 1;與 `nm.byPeriod` 之 `null` 同) | R-PER-25 |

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
