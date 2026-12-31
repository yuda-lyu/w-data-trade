import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { capture, genCells, loadSrc, ser } from './cmpOutputs.mjs'


//genOutputSnap, 產製輸出紀錄test/data/outputSnap.json: 各公開函數以固定資料與選項(cmpOutputs.mjs之格)計算所得結果之雜湊, 連同當時之輸出版本(src/outputVersions.mjs)與Node版本
//用法(工作目錄不拘; 改src後執行):
//  node test/tools/genOutputSnap.mjs [--src=<src夾>] [--snap=<紀錄檔>] [--same-output]
//    --src、--snap  改用他處之src(須在套件根之下)與紀錄檔, 供測試使用
//    --same-output  見下〈升級Node後〉; 平時不用
//  離開碼: 0為紀錄已是最新或已改寫, 1為有函數之結果改變而輸出版本未增加(列出函數與格名, 不寫檔), 2為旗標無效(不寫檔)
//各函數之處置:
//  既有格之結果改變(含由得出結果改為拒絕, 以及既有格被移除或改名)而輸出版本未高於紀錄 -> 拒寫; 任一函數拒寫即整檔不寫
//  輸出版本高於紀錄 -> 改寫該函數之紀錄; 低於紀錄 -> 拒寫(值只增不減)
//  只有新增之格, 或既有格由拒絕改為得出結果 -> 直接寫入, 不要求版本增加
//  紀錄內而outputVersions已無之函數 -> 移除其紀錄
//結果只含計算結果: 回傳值(dataConvert另含寫出之檔案), 不含console之輸出與錯誤訊息; 拒絕者記為rejected
//升級Node後守門測試(test/unit-outputVersions.test.mjs)轉紅時, 依序確認後才用--same-output(只改寫紀錄, 不增加輸出版本):
//  1. 取改前之src(例: git show或git archive取前一版至套件根下之暫存夾), 以新Node執行本工具加--src=<改前src>; 列出之函數與格須與現行src者相同, 代表差異來自Node而非src
//  2. 執行node test/tools/cmpOutputs.mjs <改前src> src, 須為0處不同(離開碼0)
//  3. 執行node test/tools/genOutputSnap.mjs --same-output
//  紀錄之Node版本與現行相同者, --same-output一律拒絕(差異不可能來自Node)


let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
let fdTmp = path.join(root, 'test', '_tmp')
let fpSnapDef = path.join(root, 'test', 'data', 'outputSnap.json')


//REJECTED, 拒絕(拋錯或reject)之格所記之值
const REJECTED = 'rejected'


//splitId, 由cmpOutputs之格名得{ name: 函數名, key: 該函數內之格名 }
let splitId = (id) => {
    let ss = id.split('|')
    let n = ss[0] === 'calc' ? 2 : 1
    return { name: ss[n - 1], key: ss.slice(n).join('|') }
}


//calcCases, 以一份src計算全部格, 傳回{ versions, cases: { <函數名>: { <格名>: <雜湊> } } }; names有給者只算所列函數
let calcCases = async (fdSrc, names = null) => {
    let m = await loadSrc(fdSrc)
    let versions = m.outputVersions
    let cases = {}
    fs.mkdirSync(fdTmp, { recursive: true })
    let fdOut = fs.mkdtempSync(path.join(fdTmp, 'outputSnap-'))
    try {
        for (let cell of genCells(Object.keys(m), false)) {
            let { name, key } = splitId(cell.id)
            if (cell.cmpOnly || (names && !names.includes(name))) {
                continue
            }
            let r = await capture(() => cell.run(m, fs.mkdtempSync(path.join(fdOut, 'o'))))
            if (!r.err && cell.pick) {
                r = cell.pick(r.val)
            }
            cases[name] = cases[name] || {}
            cases[name][key] = r.err ? REJECTED : crypto.createHash('sha256').update(ser(r.val)).digest('hex').slice(0, 16)
        }
    }
    finally {
        fs.rmSync(fdOut, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
    return { versions, cases }
}


//diffCases, 一函數之紀錄(未有紀錄者為undefined)與現算之格相比, 傳回各類格名: changed為結果改變, removed為紀錄有而現無, solved為由拒絕改為得出結果, added為新增
let diffCases = (old = {}, cur = {}) => {
    let r = { changed: [], removed: [], solved: [], added: [] }
    for (let k of Object.keys(old)) {
        if (!Object.hasOwn(cur, k)) {
            r.removed.push(k)
        }
        else if (old[k] !== cur[k]) {
            r[old[k] === REJECTED ? 'solved' : 'changed'].push(k)
        }
    }
    r.added = Object.keys(cur).filter((k) => !Object.hasOwn(old, k))
    return r
}


//planSnap, 由紀錄與現算之結果決定新紀錄: { snap: 新紀錄, writes: [{ name, why }], rejects: [{ name, why, keys }] }
let planSnap = (snapOld, { versions, cases }, { sameOutput = false, node = process.version } = {}) => {
    let snap = {}
    let writes = []
    let rejects = []
    for (let name of Object.keys(versions)) {
        let version = versions[name]
        let old = snapOld[name]
        let cur = { version, node, cases: cases[name] || {} }
        if (!old) {
            snap[name] = cur
            writes.push({ name, why: '新增函數' })
            continue
        }
        let d = diffCases(old.cases, cur.cases)
        let keys = [...d.changed, ...d.removed]
        if (version < old.version) {
            rejects.push({ name, why: `輸出版本 ${version} 低於紀錄之 ${old.version}, 值只增不減`, keys: [] })
            continue
        }
        if (version > old.version) {
            snap[name] = cur
            writes.push({ name, why: `輸出版本 ${old.version} -> ${version}${keys.length === 0 ? ', 惟既有各格之結果皆未變(請確認是否應增加一格以涵蓋該改變)' : `, ${keys.length} 格改變`}` })
            continue
        }
        if (keys.length > 0 && !(sameOutput && d.removed.length === 0 && old.node !== node)) {
            let why = `輸出版本仍為 ${version}, 而 ${d.changed.length} 格之結果改變、${d.removed.length} 格不復存在`
            if (sameOutput) {
                why += d.removed.length > 0 ? '; --same-output不適用於移除之格' : `; 紀錄之Node版本即為 ${node}, 不適用--same-output`
            }
            rejects.push({ name, why, keys })
            continue
        }
        if (keys.length + d.solved.length + d.added.length === 0) {
            snap[name] = old
            continue
        }
        snap[name] = cur
        writes.push({ name, why: keys.length > 0 ? `Node ${old.node} -> ${node}, ${keys.length} 格改寫` : `新增 ${d.added.length} 格, 由拒絕改為得出結果 ${d.solved.length} 格` })
    }
    for (let name of Object.keys(snapOld)) {
        if (!Object.hasOwn(versions, name)) {
            writes.push({ name, why: '已非公開函數, 移除其紀錄' })
        }
    }
    return { snap, writes, rejects }
}


//readSnap, 讀取紀錄檔; 不存在者為空紀錄, 內容毀損者拋錯(不當成空紀錄而覆寫)
let readSnap = (fp = fpSnapDef) => (fs.existsSync(fp) ? JSON.parse(fs.readFileSync(fp, 'utf8')) : {})


//main, 命令列
let main = async () => {
    let opt = { src: path.join(root, 'src'), snap: fpSnapDef, sameOutput: false }
    for (let a of process.argv.slice(2)) {
        let [, k, v] = a.match(/^--(src|snap)=(.+)$/) || []
        if (k) {
            opt[k] = path.resolve(v)
        }
        else if (a === '--same-output') {
            opt.sameOutput = true
        }
        else {
            console.log(`無效之引數: ${a}\n用法: node test/tools/genOutputSnap.mjs [--src=<src夾>] [--snap=<紀錄檔>] [--same-output]`)
            process.exitCode = 2
            return
        }
    }
    let { snap, writes, rejects } = planSnap(readSnap(opt.snap), await calcCases(opt.src), { sameOutput: opt.sameOutput })
    if (rejects.length > 0) {
        for (let v of rejects) {
            console.log(`REJECT\t${v.name}\t${v.why}`)
            v.keys.forEach((k) => console.log(`\t${k}`))
        }
        console.log(`SNAP rejected=${rejects.length} written=0\n刻意改變者: 於src/outputVersions.mjs將該函數之值加1後再執行; 非刻意者: 還原src之改動; 剛升級Node者: 見本檔檔頭〈升級Node後〉`)
        process.exitCode = 1
        return
    }
    writes.forEach((v) => console.log(`WRITE\t${v.name}\t${v.why}`))
    if (writes.length > 0) {
        fs.mkdirSync(path.dirname(opt.snap), { recursive: true })
        fs.writeFileSync(opt.snap, `${JSON.stringify(snap, null, 1)}\n`)
    }
    let ns = Object.values(snap).map((v) => Object.keys(v.cases).length)
    console.log(`SNAP functions=${ns.length} cases=${ns.reduce((a, b) => a + b, 0)} written=${writes.length}`)
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await main()
}


export { calcCases, diffCases, planSnap, readSnap, REJECTED }
