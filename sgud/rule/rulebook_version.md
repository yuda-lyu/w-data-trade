# 規則帳本:各函數之輸出版本

本檔為 `rulebook.md` 之分冊(索引見該檔),晚於 1.0.115 新增.

## 15. 各函數之輸出版本(R-VER-01)

**定位**:使用端儲存計算結果時一併記下所用函數之輸出版本,讀取時不同者重新計算.故「結果有沒有改變」須由本套件逐函數標明,不能只看套件版號.

| 條號 | 規則 | 盤點與站點 | 測試 |
|---|---|---|---|
| R-VER-01 | **每個公開函數於 `src/outputVersions.mjs` 有一個正整數之輸出版本,結果改變時加 1,值只增不減**(何時加、改 `src` 後之步驟、升級 Node 後之處置見下).鍵即聚合匯出之全部函數,沒有不列者;物件凍結,並列入聚合匯出之 `outputVersions`.各函數以固定資料與選項所得結果之雜湊,連同當時之輸出版本與 Node 版本記於 `test/data/outputSnap.json`,只由 `test/tools/genOutputSnap.mjs` 寫入,不手改;守門測試逐函數逐格重算比對.固定資料與選項即 `test/tools/cmpOutputs.mjs` 之格(`cmpOnly` 者除外:`dataConvert` 呼叫內建 calc 之格,其結果隨 calc 而變,只供新舊對拍);既有各格之資料、選項與格名不改,要另測者另加一格 | `Grep "^    \w+: \d+,$" src/outputVersions.mjs`(38 行,即 38 個函數);`Grep "^  .version.: " test/data/outputSnap.json`(38 行) | `unit-outputVersions` 〈S1〉～〈S6〉 |

### 何時加 1

以同一輸入、同一選項比較新舊兩版之結果:

| 改變 | 處置 |
|---|---|
| 原本得出結果,而新版之結果不同(含多欄或少欄、鍵序、`-0` 與 `0`) | 加 1 |
| 原本得出結果,而新版改為拒絕 | 加 1 |
| 原本拒絕,而新版改為得出結果 | 不加 |
| 只改訊息文字、效能或文件 | 不加 |
| 新增選項,而未給該選項者結果不變 | 不加 |
| 只有另一個函數改變,而本函數以固定輸入所得之結果不變 | 不加 |

### 改 `src` 後之步驟

1. 執行 `node test/tools/genOutputSnap.mjs`.沒有改變者不寫檔;只有新增之格,或由拒絕改為得出結果者,直接寫入.
2. 列出 `REJECT`(離開碼 1,不寫檔)者:刻意改變之函數於 `src/outputVersions.mjs` 加 1 後再執行;非刻意者還原 `src` 之改動.
3. 固定之格涵蓋不到所作之改變(改了結果而工具未列出)者:照樣加 1,並於 `cmpOutputs.mjs` 之格增加能顯出該改變之一格.
4. 新增公開函數者:於 `outputVersions.mjs` 加一鍵(值為 1);指標函數自動取得各格,其他函數須於 `cmpOutputs.mjs` 加格(未給選項、每一種輸出鍵、含缺值之資料).
5. 紀錄檔以 200 KB、守門測試以 30 秒為度;超過者減資料筆數,不減函數.

### 升級 Node 後守門測試轉紅

`Math` 函數之末位可能隨 Node 版本而異.依序確認後才以 `--same-output` 改寫紀錄(輸出版本不變):

1. 取改前之 `src` 至套件根下之暫存夾,以新 Node 執行 `node test/tools/genOutputSnap.mjs --src=<改前 src>`:列出之函數與格與現行 `src` 者相同,代表差異來自 Node.
2. `node test/tools/cmpOutputs.mjs <改前 src> src` 為 0 處不同.
3. `node test/tools/genOutputSnap.mjs --same-output`.紀錄之 Node 版本與現行相同者一律拒絕.
