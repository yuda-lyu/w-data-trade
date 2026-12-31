import assert from 'assert/strict'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import wdt from '../src/WDataTrade.mjs'
import outputVersions from '../src/outputVersions.mjs'
import { MUTS } from './tools/cmpOutputs.mjs'
import { calcCases, diffCases, planSnap, readSnap } from './tools/genOutputSnap.mjs'


//規格來源: src/outputVersions.mjs之檔頭(何時加1)與test/tools/genOutputSnap.mjs之檔頭(紀錄之產製), 規則帳本之輸出版本一條
//  S1 鍵之全集: 聚合匯出之全部函數(沒有不列者), 聚合匯出另含outputVersions本身
//  S2 值皆為正整數; 物件已凍結
//  S3 守門: 逐函數逐格重算, 結果與輸出版本皆須與紀錄(test/data/outputSnap.json)相同
//  S4 紀錄之涵蓋: 每函數有預設選項之格與含缺值之格
//  S5 鑑別力: 於src之複本植入一項改變者, 該函數之格與紀錄不同; 只改訊息者相同
//  S6 工具之各分支: 於暫存夾內之src複本與紀錄複本執行, 不改寫版控內之檔


let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let fpTool = path.join(root, 'test', 'tools', 'genOutputSnap.mjs')
let fpSnap = path.join(root, 'test', 'data', 'outputSnap.json')
let names = Object.keys(outputVersions)
let snap = readSnap()


//mkFd, 建立本檔專用之暫存夾; rmFd, 刪除
let mkFd = () => {
    fs.mkdirSync(path.join(root, 'test', '_tmp'), { recursive: true })
    return fs.mkdtempSync(path.join(root, 'test', '_tmp', 'outputVersions-'))
}
let rmFd = (fd) => fs.rmSync(fd, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })


//mkSrc, 複製src至fd/<name>, 並以edits([檔名, 原文, 新文], 原文於該檔須恰出現一次)改寫
let mkSrc = (fd, name, edits) => {
    let fdSrc = path.join(fd, name)
    fs.cpSync(path.join(root, 'src'), fdSrc, { recursive: true })
    for (let [file, find, rep] of edits) {
        let fp = path.join(fdSrc, file)
        let code = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n')
        assert.equal(code.split(find).length, 2, `${file}: 原文須恰出現一次`)
        fs.writeFileSync(fp, code.replace(find, () => rep))
    }
    return fdSrc
}


//runTool, 以子行程執行工具, 傳回{ code, out }
let runTool = (args) => new Promise((resolve, reject) => {
    let p = spawn(process.execPath, [fpTool, ...args], { cwd: root, windowsHide: true })
    let out = ''
    p.stdout.on('data', (v) => {
        out += v
    })
    p.stderr.on('data', (v) => {
        out += v
    })
    p.on('error', reject)
    p.on('close', (code) => resolve({ code, out }))
})


describe('outputVersions(各函數之輸出版本)', function() {
    let cur = null

    before(async function() {
        cur = await calcCases('src')
    })

    it('S1 鍵即聚合匯出之全部函數; 聚合匯出含outputVersions, 其餘皆為函數', function() {
        assert.equal(wdt.outputVersions, outputVersions)
        let others = Object.keys(wdt).filter((k) => k !== 'outputVersions')
        assert.deepEqual([...names].sort(), [...others].sort())
        assert.deepEqual(others.filter((k) => typeof wdt[k] !== 'function'), [])
        assert.equal(names.length, 38)
    })

    it('S2 值皆為正整數; 為凍結之一般物件', function() {
        assert.deepEqual(names.filter((k) => !(Number.isSafeInteger(outputVersions[k]) && outputVersions[k] >= 1)), [])
        assert.equal(Object.getPrototypeOf(outputVersions), Object.prototype)
        assert.ok(Object.isFrozen(outputVersions))
        assert.throws(() => {
            outputVersions.calcRsi = 99
        }, TypeError)
    })

    it('S3 紀錄所列之函數即outputVersions之全部鍵', function() {
        assert.deepEqual(Object.keys(snap).sort(), [...names].sort(), '紀錄與outputVersions之函數不一致: 執行node test/tools/genOutputSnap.mjs')
    })

    for (let name of names) {
        it(`S3 ${name}: 各格重算之結果與輸出版本皆與紀錄相同`, function() {
            let old = snap[name] || { version: 0, node: '', cases: {} }
            let d = diffCases(old.cases, cur.cases[name])
            let need = [...d.changed, ...d.removed]
            let list = (ks) => `${ks.slice(0, 5).join('; ')}${ks.length > 5 ? `; 等 ${ks.length} 格` : ''}`
            assert.equal(need.length, 0, `${name}: ${need.length} 格之結果與紀錄不同(${list(need)}). 刻意改變者: 於src/outputVersions.mjs將${name}之值加1, 再執行node test/tools/genOutputSnap.mjs; 非刻意者: 還原src之改動; 紀錄之Node為${old.node}而現為${process.version}, 剛升級Node者: 依test/tools/genOutputSnap.mjs檔頭〈升級Node後〉處置`)
            let more = [...d.solved, ...d.added]
            assert.equal(more.length, 0, `${name}: ${more.length} 格未入紀錄或由拒絕改為得出結果(${list(more)}), 不須增加輸出版本: 執行node test/tools/genOutputSnap.mjs`)
            assert.equal(outputVersions[name], old.version, `${name}: 輸出版本與紀錄不同: 執行node test/tools/genOutputSnap.mjs`)
        })
    }

    it('S4 每函數皆有未給選項之格與含缺值之格; 指標函數另有自訂週期表之格, 且得出結果之格多於拒絕之格', function() {
        //缺值: calc、caEma、dataConvert、dataCalibrate為hole起首之格; pickValue之資料列即含缺值; 其餘以null或未給之引數
        let isHole = (name, k) => /^hole/.test(k) || name === 'pickValue' || (name === 'diviProt' && k === 'grid') || k === 'null' || k.startsWith('null|')
        for (let name of names) {
            let ks = Object.keys(snap[name].cases)
            assert.ok(ks.some((k) => isHole(name, k)), `${name}: 含缺值之格`)
            if (/^calc/.test(name)) {
                assert.ok(ks.includes('price500|default') && ks.includes('price500|kp'), `${name}: 未給選項與自訂週期表之格`)
                assert.ok(ks.filter((k) => snap[name].cases[k] !== 'rejected').length > ks.length / 2, `${name}: 得出結果之格`)
            }
        }
    })

    it('S4 紀錄檔不大於200 KB', function() {
        assert.ok(fs.statSync(fpSnap).size <= 200 * 1024, `${fs.statSync(fpSnap).size} 位元組`)
    })

    it('S5 逐項植入改變: 結果改變者(寫檔之多寡、一個數字之末位、-0變0、鍵序)該函數之格與紀錄不同; 只改訊息者相同', async function() {
        let fd = mkFd()
        try {
            for (let [i, mut] of MUTS.entries()) {
                let name = mut.file.replace('.mjs', '')
                let { cases } = await calcCases(mkSrc(fd, `m${i}`, [[mut.file, mut.find, mut.rep]]), [name])
                let d = diffCases(snap[name].cases, cases[name])
                assert.equal(d.changed.length > 0, mut.id !== '訊息', `${mut.id}(${name}): ${d.changed.length} 格不同`)
                assert.deepEqual([...d.removed, ...d.added, ...d.solved], [], mut.id)
            }
        }
        finally {
            rmFd(fd)
        }
    })

    it('S6 工具: 改係數而未加版本者拒寫並列出函數與格名, 加了者只改該函數之紀錄, 新增格者直接寫入, 版控內之紀錄檔不變', async function() {
        let fd = mkFd()
        let before = fs.readFileSync(fpSnap)
        try {
            let coef = ['calcAtr.mjs', 'let atrPrev = sumTr / len', 'let atrPrev = sumTr / len * 1.000001']
            let fdA = mkSrc(fd, 'a', [coef])
            let fdB = mkSrc(fd, 'b', [coef, ['outputVersions.mjs', '    calcAtr: 1,', '    calcAtr: 2,']])
            //紀錄複本: a、b為現行紀錄; c缺calcRsi之一格與calcOrig整個函數
            let less = structuredClone(snap)
            delete less.calcRsi.cases['price500|default']
            delete less.calcOrig
            let fps = Object.fromEntries([['a', snap], ['b', snap], ['c', less]].map(([k, v]) => {
                let fp = path.join(fd, `${k}.json`)
                fs.writeFileSync(fp, JSON.stringify(v))
                return [k, fp]
            }))
            let [a, b, c] = await Promise.all([
                runTool([`--src=${fdA}`, `--snap=${fps.a}`]),
                runTool([`--src=${fdB}`, `--snap=${fps.b}`]),
                runTool([`--snap=${fps.c}`]),
            ])

            //未加: 離開碼1, 列出函數與格名, 不寫檔; 未改之函數不列
            assert.equal(a.code, 1, a.out)
            assert.match(a.out, /^REJECT\tcalcAtr\t/m)
            assert.match(a.out, /^\tprice500\|default$/m)
            assert.equal((a.out.match(/^REJECT\t/gm) || []).length, 1, a.out)
            assert.ok(JSON.stringify(snap) === fs.readFileSync(fps.a, 'utf8'), '拒寫時不改寫紀錄檔')

            //加了: 只改該函數之紀錄
            assert.equal(b.code, 0, b.out)
            let sb = readSnap(fps.b)
            assert.deepEqual(names.filter((k) => JSON.stringify(sb[k]) !== JSON.stringify(snap[k])), ['calcAtr'])
            assert.equal(sb.calcAtr.version, 2)
            assert.notEqual(sb.calcAtr.cases['price500|default'], snap.calcAtr.cases['price500|default'])

            //新增格與新增函數: 直接寫入, 補回後與現行紀錄之各格相同
            assert.equal(c.code, 0, c.out)
            assert.match(c.out, /^WRITE\tcalcRsi\t/m)
            assert.match(c.out, /^WRITE\tcalcOrig\t/m)
            assert.equal((c.out.match(/^WRITE\t/gm) || []).length, 2, c.out)
            let sc = readSnap(fps.c)
            assert.deepEqual(sc.calcRsi.cases, snap.calcRsi.cases)
            assert.deepEqual(sc.calcOrig.cases, snap.calcOrig.cases)
        }
        finally {
            rmFd(fd)
        }
        assert.ok(before.equals(fs.readFileSync(fpSnap)), '版控內之紀錄檔不變')
    })

    it('S6 工具: 無效之引數拒絕(離開碼2), 不寫檔', async function() {
        let fd = mkFd()
        try {
            let fp = path.join(fd, 'none.json')
            for (let bad of ['--sameoutput', '--same-output=1', '--src', '--snap=', 'src']) {
                let r = await runTool([`--snap=${fp}`, bad])
                assert.equal(r.code, 2, `${bad}: ${r.out}`)
                assert.ok(r.out.includes(`無效之引數: ${bad}`), r.out)
                assert.ok(!fs.existsSync(fp))
            }
        }
        finally {
            rmFd(fd)
        }
    })

    it('S6 處置之判定: 版本低於紀錄、格被移除、由拒絕改為得出結果、由得出結果改為拒絕、函數移除、--same-output之條件', function() {
        let old = { f: { version: 2, node: 'v1', cases: { p: 'h1', q: 'rejected' } }, g: { version: 1, node: 'v1', cases: { p: 'h1' } } }
        let plan = (version, cases, opt) => planSnap(old, { versions: { f: version, g: 1 }, cases: { f: cases, g: { p: 'h1' } } }, { node: 'v2', ...opt })
        let rejected = (r) => r.rejects.map((v) => [v.name, v.keys])

        //沒有改變: 沿用原紀錄(Node版本亦不改)
        let r = plan(2, { p: 'h1', q: 'rejected' })
        assert.deepEqual([r.snap, r.writes, r.rejects], [old, [], []])

        //結果改變、由得出結果改為拒絕、格被移除: 版本未增加者拒寫
        assert.deepEqual(rejected(plan(2, { p: 'h2', q: 'rejected' })), [['f', ['p']]])
        assert.deepEqual(rejected(plan(2, { p: 'rejected', q: 'rejected' })), [['f', ['p']]])
        assert.deepEqual(rejected(plan(2, { q: 'rejected' })), [['f', ['p']]])

        //由拒絕改為得出結果、新增格: 不要求版本增加
        r = plan(2, { p: 'h1', q: 'h3', s: 'h4' })
        assert.deepEqual([r.rejects, r.writes.map((v) => v.name), r.snap.f], [[], ['f'], { version: 2, node: 'v2', cases: { p: 'h1', q: 'h3', s: 'h4' } }])
        assert.equal(r.snap.g, old.g)

        //版本高於紀錄者寫入(格未變者亦同), 低於紀錄者拒寫
        r = plan(3, { p: 'h2' })
        assert.deepEqual([r.rejects, r.snap.f], [[], { version: 3, node: 'v2', cases: { p: 'h2' } }])
        assert.equal(plan(3, { p: 'h1', q: 'rejected' }).snap.f.version, 3)
        assert.deepEqual(rejected(plan(1, { p: 'h1', q: 'rejected' })), [['f', []]])

        //--same-output: Node版本與紀錄不同者改寫而版本不變; 相同者與移除格者仍拒
        r = plan(2, { p: 'h2', q: 'rejected' }, { sameOutput: true })
        assert.deepEqual([r.rejects, r.snap.f], [[], { version: 2, node: 'v2', cases: { p: 'h2', q: 'rejected' } }])
        assert.deepEqual(rejected(plan(2, { p: 'h2', q: 'rejected' }, { sameOutput: true, node: 'v1' })), [['f', ['p']]])
        assert.deepEqual(rejected(plan(2, { q: 'rejected' }, { sameOutput: true })), [['f', ['p']]])

        //已非公開函數者移除其紀錄
        r = planSnap(old, { versions: { g: 1 }, cases: { g: { p: 'h1' } } }, { node: 'v2' })
        assert.deepEqual([Object.keys(r.snap), r.writes.map((v) => v.name)], [['g'], ['f']])
    })

})
