import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: K線欄位之值須為有限數(isNumber且有限); NaN、Infinity、-Infinity、null、undefined、數字字串與缺欄一律不得進入運算(不靜默成NaN／Infinity、亦不發生字串相加)
//站點全集: 聚合匯出之每個calc, 其讀取之欄位於執行期以原始資料之屬性存取記錄盤點(非手抄清單); 每個calc × 欄位 × 七值 × 首中末根逐格有案
//判準(逐格): 原始資料上該列該欄曾被讀取者須reject; 未曾讀取者(如僅作前一根之首根High)輸出須與原始資料逐位相同
//刻意不套(各有既定行為者): calcEma、calcMa、calcVec經pickValue取值(非數值〔NaN、null、undefined、缺欄〕略過該根, 數字字串照收, ±Infinity依量級上限拋錯), calcMacd經pickValue取值(略過之根使序列出現缺值而報invalid data, 數字字串照收, ±Infinity同上), calcOrig不拒: 有效數字(含數字字串)原樣複製, 缺值之param為null(R-MIS-01)


let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k)).sort()
let PICK = ['calcEma', 'calcMa', 'calcVec']
//逐根之訊息形式 `invalid arr[i].<欄位>: must be a finite number` 之calc(其餘新代calc為各自之「positive finite …」訊息)
let PER_ROW = ['calcAdx', 'calcAtr', 'calcAts', 'calcBbpb', 'calcCandle', 'calcCvd', 'calcDonchian', 'calcIchimoku', 'calcKdj', 'calcKeltner', 'calcKlr', 'calcMfi', 'calcObv', 'calcRsi', 'calcSupertrend', 'calcVortex', 'calcVwap']

let N = 420
let BASE = genOhlc(N)
let POS = [['首根', 0], ['中段', Math.floor(N / 2)], ['末根', N - 1]]
let MISSING = Symbol('missing') //缺欄
let BAD = [NaN, Infinity, -Infinity, null, undefined, '5', MISSING]
let nameOf = (v) => (v === MISSING ? '缺欄' : typeof v === 'string' ? `'${v}'` : String(v))

let hasNonFinite = (rs) => rs.some((r) => r.vs.some((v) => Object.values(v).some((x) => typeof x === 'number' && !Number.isFinite(x))))

//recordReads, 以原始(有效)資料跑一次calc並記錄每列各欄是否被讀取
let recordReads = async (calc) => {
    let reads = new Set()
    let fields = new Set()
    let arr = BASE.map((o, i) => new Proxy({ ...o }, {
        get(t, p) {
            if (typeof p === 'string' && p !== 'time' && p !== 'then') {
                reads.add(`${i}:${p}`)
                fields.add(p)
            }
            return t[p]
        },
    }))
    await wdt[calc](arr, 'Close', {})
    return { reads, fields: [...fields].sort() }
}

let inject = (pos, f, v) => BASE.map((o, i) => {
    if (i !== pos) {
        return o
    }
    let r = { ...o, [f]: v }
    if (v === MISSING) {
        delete r[f]
    }
    return r
})

let msgOf = async (fn) => {
    try {
        await fn()
    }
    catch (e) {
        return e.message
    }
    return null
}


describe('K線欄位之非有限數值: 全部calc × 讀取之欄位 × 七值 × 首中末根', function() {

    it('站點全集: 聚合匯出之calc共31個', function() {
        assert.strictEqual(CALCS.length, 31)
    })

    CALCS.forEach((calc) => {

        it(`${calc}: 逐格`, async function() {
            this.timeout(120000)
            let { reads, fields } = await recordReads(calc)
            assert.ok(fields.length > 0, `${calc} 未讀取任何欄位`)
            let base = JSON.stringify(await wdt[calc](BASE, 'Close', {}))
            let nRej = 0
            for (let f of fields) {
                for (let v of BAD) {
                    for (let [pn, pos] of POS) {
                        let at = `${calc} ${f}=${nameOf(v)} ${pn}`
                        let arr = inject(pos, f, v)
                        if (calc === 'calcOrig') {
                            let rs = await wdt[calc](arr, 'Close', {})
                            //calcOrig之param(其JSDoc): 有效數字(此處只有'5')原樣複製, 其餘皆為缺值而為null; 他列不受影響
                            assert.strictEqual(rs[0].vs[pos].param, v === '5' ? '5' : null, at)
                            assert.strictEqual(rs[0].vs.length, N, at)
                            assert.strictEqual(rs[0].vs.filter((m) => m.param === null).length, v === '5' ? 0 : 1, at)
                            continue
                        }
                        let msg = await msgOf(async () => wdt[calc](arr, 'Close', {}))
                        if (!reads.has(`${pos}:${f}`)) {
                            assert.strictEqual(msg, null, `${at} 未讀取之值不應拒: ${msg}`)
                            assert.strictEqual(JSON.stringify(await wdt[calc](arr, 'Close', {})), base, at)
                            continue
                        }
                        let overLimit = v === Infinity || v === -Infinity //pickValue之量級上限
                        let skipped = !overLimit && v !== '5' //pickValue略過(NaN、null、undefined、缺欄), '5'照收
                        if (PICK.includes(calc)) {
                            if (overLimit) {
                                assert.strictEqual(msg, `invalid arr[${pos}][key]: must be a number with an absolute value of at most 1e15`, at)
                                nRej++
                            }
                            else {
                                assert.strictEqual(msg, null, at)
                                assert.strictEqual(hasNonFinite(await wdt[calc](arr, 'Close', {})), false, at)
                            }
                            continue
                        }
                        if (calc === 'calcMacd') {
                            if (overLimit) {
                                assert.strictEqual(msg, `invalid arr[${pos}][key]: must be a number with an absolute value of at most 1e15`, at)
                                nRej++
                            }
                            else if (skipped) {
                                assert.strictEqual(msg, 'invalid data', at)
                                nRej++
                            }
                            else {
                                assert.strictEqual(msg, null, at)
                            }
                            continue
                        }
                        assert.ok(msg !== null, `${at} 應reject(否則非有限值傳入輸出)`)
                        if (PER_ROW.includes(calc)) {
                            assert.strictEqual(msg, `invalid arr[${pos}].${f}: must be a finite number`, at)
                        }
                        else {
                            assert.ok(/finite/.test(msg), `${at}: ${msg}`)
                        }
                        nRej++
                    }
                }
            }
            if (calc !== 'calcOrig') {
                assert.ok(nRej > 0, `${calc} 無任何reject格`)
            }
        })

    })

    //以下為改前即成立(Number包裝物件有限時照收, 字串照拒), 釘住不變
    it('有限之Number包裝物件照收, 輸出與原始型數值逐位相同', async function() {
        this.timeout(120000)
        for (let calc of PER_ROW) {
            let { fields } = await recordReads(calc)
            let boxed = BASE.map((o) => {
                let r = { ...o }
                fields.forEach((f) => {
                    r[f] = new Number(o[f]) // eslint-disable-line no-new-wrappers
                })
                return r
            })
            assert.strictEqual(JSON.stringify(await wdt[calc](boxed, 'Close', {})), JSON.stringify(await wdt[calc](BASE, 'Close', {})), calc)
        }
    })

    it('非有限之Number包裝物件亦拒', async function() {
        await assert.rejects(async () => wdt.calcRsi(inject(3, 'Close', new Number(Infinity)), 'Close', {}), { message: 'invalid arr[3].Close: must be a finite number' }) // eslint-disable-line no-new-wrappers
        await assert.rejects(async () => wdt.calcKlr(inject(3, 'Open', new Number(NaN)), 'Close', {}), { message: 'invalid arr[3].Open: must be a finite number' }) // eslint-disable-line no-new-wrappers
    })

    it('字串與缺漏於逐根檢核之calc照舊拒(訊息詞彙同非有限)', async function() {
        let at = Math.floor(N / 2)
        await assert.rejects(async () => wdt.calcDonchian(inject(at, 'High', 'abc'), 'Close', {}), { message: `invalid arr[${at}].High: must be a finite number` })
        await assert.rejects(async () => wdt.calcDonchian(inject(at, 'Low', undefined), 'Close', {}), { message: `invalid arr[${at}].Low: must be a finite number` })
        await assert.rejects(async () => wdt.calcRsi(inject(at, 'Close', '5'), 'Close', {}), { message: `invalid arr[${at}].Close: must be a finite number` })
    })

    //列數恰為len+1時, 末列之Close只經「現值」一處檢核(不經前一根之檢核)
    it('列數恰為len+1: 末列Close非有限亦拒(calcAtr、calcKeltner)', async function() {
        let kps = { calcAtr: { x: 3 }, calcKeltner: { x: { len: 3, mult: 1.5 } } }
        for (let calc of Object.keys(kps)) {
            for (let v of BAD) {
                let arr = genOhlc(4)
                if (v === MISSING) {
                    delete arr[3].Close
                }
                else {
                    arr[3] = { ...arr[3], Close: v }
                }
                await assert.rejects(async () => wdt[calc](arr, 'Close', { kp: kps[calc] }), { message: 'invalid arr[3].Close: must be a finite number' }, `${calc} ${nameOf(v)}`)
            }
        }
    })

    it('多處非有限時, 首個不合者依逐根掃描次序回報(calcKeltner、calcVwap)', async function() {
        let mk = (edits) => genOhlc(60).map((o, i) => ({ ...o, ...edits[i] }))
        let kp = { x: { len: 3, mult: 1.5 } }
        await assert.rejects(async () => wdt.calcKeltner(mk({ 0: { Close: NaN }, 5: { High: NaN } }), 'Close', { kp }), { message: 'invalid arr[0].Close: must be a finite number' })
        await assert.rejects(async () => wdt.calcVwap(mk({ 3: { High: NaN }, 5: { Close: NaN } }), 'Close', { kp: { x: 3 } }), { message: 'invalid arr[3].High: must be a finite number' })
        await assert.rejects(async () => wdt.calcVwap(mk({ 3: { Low: NaN }, 5: { Close: NaN } }), 'Close', { kp: { x: 3 } }), { message: 'invalid arr[3].Low: must be a finite number' })
        await assert.rejects(async () => wdt.calcVwap(mk({ 2: { Close: NaN }, 5: { High: NaN } }), 'Close', { kp: { x: 3 } }), { message: 'invalid arr[2].Close: must be a finite number' })
    })

    it('calcDonchian: 首個不合之根與欄位按視窗掃描次序回報(High先於Low, 列小者先)', async function() {
        let arr = BASE.map((o, i) => {
            if (i === 5) {
                return { ...o, Low: NaN }
            }
            if (i === 9) {
                return { ...o, High: NaN }
            }
            return o
        })
        await assert.rejects(async () => wdt.calcDonchian(arr, 'Close', {}), { message: 'invalid arr[5].Low: must be a finite number' })
    })

    it('calcKlr、calcCandle(首根)、calcIchimoku、calcAtr(末根): 原本照收之字串、null、缺欄亦拒(訊息含欄名與該根索引)', async function() {
        let at = Math.floor(N / 2)
        await assert.rejects(async () => wdt.calcKlr(inject(3, 'Open', '5'), 'Close', {}), { message: 'invalid arr[3].Open: must be a finite number' })
        await assert.rejects(async () => wdt.calcKlr(inject(at, 'High', null), 'Close', {}), { message: `invalid arr[${at}].High: must be a finite number` })
        await assert.rejects(async () => wdt.calcKlr(inject(at, 'Low', MISSING), 'Close', {}), { message: `invalid arr[${at}].Low: must be a finite number` })
        await assert.rejects(async () => wdt.calcKlr(inject(N - 1, 'Close', undefined), 'Close', {}), { message: `invalid arr[${N - 1}].Close: must be a finite number` })
        await assert.rejects(async () => wdt.calcCandle(inject(0, 'Open', MISSING), 'Close', {}), { message: 'invalid arr[0].Open: must be a finite number' })
        await assert.rejects(async () => wdt.calcCandle(inject(0, 'Close', '5'), 'Close', {}), { message: 'invalid arr[0].Close: must be a finite number' })
        await assert.rejects(async () => wdt.calcIchimoku(inject(at, 'High', '5'), 'Close', {}), { message: `invalid arr[${at}].High: must be a finite number` })
        await assert.rejects(async () => wdt.calcIchimoku(inject(0, 'Low', null), 'Close', {}), { message: 'invalid arr[0].Low: must be a finite number' })
        await assert.rejects(async () => wdt.calcAtr(inject(N - 1, 'Close', '5'), 'Close', {}), { message: `invalid arr[${N - 1}].Close: must be a finite number` })
        await assert.rejects(async () => wdt.calcAtr(inject(N - 1, 'Close', MISSING), 'Close', {}), { message: `invalid arr[${N - 1}].Close: must be a finite number` })
    })

})


//掃描次序: 多處不合時, 先回報者由各calc之掃描次序決定(寫於各calc之JSDoc)
describe('K線欄位之掃描次序: 首個不合者', function() {

    let mk = (n, edits) => genOhlc(n).map((o, i) => ({ ...o, ...edits[i] }))
    let msg = (i, f) => ({ message: `invalid arr[${i}].${f}: must be a finite number` })

    it('calcAtr: 逐根(i起自1)依High(i)、Low(i)、Close(i-1), 全部通過後才檢末根Close', async function() {
        let run = async (edits) => wdt.calcAtr(mk(8, edits), 'Close', { kp: { x: 3 } })
        await assert.rejects(run({ 2: { High: NaN, Low: NaN }, 1: { Close: NaN } }), msg(2, 'High'))
        await assert.rejects(run({ 2: { Low: NaN }, 1: { Close: NaN } }), msg(2, 'Low'))
        await assert.rejects(run({ 1: { Close: NaN }, 3: { High: NaN } }), msg(1, 'Close'))
        await assert.rejects(run({ 7: { Close: NaN }, 6: { High: NaN } }), msg(6, 'High'))
        await assert.rejects(run({ 7: { Close: NaN } }), msg(7, 'Close'))
        await assert.rejects(run({ 3: { Close: NaN }, 7: { Close: NaN } }), msg(3, 'Close'))
    })

    it('calcCandle: 第0根依Open、High、Low、Close, 其後自第1根起逐根依同一次序', async function() {
        let run = async (edits) => wdt.calcCandle(mk(4, edits), 'Close', {})
        await assert.rejects(run({ 0: { Open: NaN, High: NaN } }), msg(0, 'Open'))
        await assert.rejects(run({ 0: { High: NaN, Low: NaN } }), msg(0, 'High'))
        await assert.rejects(run({ 0: { Low: NaN, Close: NaN } }), msg(0, 'Low'))
        await assert.rejects(run({ 0: { Close: NaN }, 1: { Open: NaN } }), msg(0, 'Close'))
        await assert.rejects(run({ 2: { High: NaN }, 3: { Open: NaN } }), msg(2, 'High'))
        await assert.rejects(run({ 2: { Open: NaN, High: NaN } }), msg(2, 'Open'))
    })

    it('calcIchimoku: 全部根之High、Low(逐根High先Low)通過後才檢輸出根之Close', async function() {
        let kp = { x: { tenkan: 2, kijun: 3, senkouB: 4 } }
        let run = async (edits) => wdt.calcIchimoku(mk(12, edits), 'Close', { kp })
        //startIdx = max(2*3-1, 3+4-1) = 6
        await assert.rejects(run({ 6: { Close: NaN }, 9: { High: NaN } }), msg(9, 'High'))
        await assert.rejects(run({ 6: { Close: NaN }, 9: { Low: NaN } }), msg(9, 'Low'))
        await assert.rejects(run({ 4: { High: NaN, Low: NaN } }), msg(4, 'High'))
        await assert.rejects(run({ 2: { Low: NaN }, 4: { High: NaN } }), msg(2, 'Low'))
        await assert.rejects(run({ 8: { Close: NaN }, 10: { Close: NaN } }), msg(8, 'Close'))
        //startIdx之前之Close不讀
        let rs = await run({ 5: { Close: NaN } })
        assert.strictEqual(rs[0].vs.length, 6)
    })

    it('calcKlr: 自第0根起逐根依Open、High、Low、Close', async function() {
        let run = async (edits) => wdt.calcKlr(mk(4, edits), 'Close', {})
        await assert.rejects(run({ 0: { Open: NaN, High: NaN } }), msg(0, 'Open'))
        await assert.rejects(run({ 0: { High: NaN, Low: NaN } }), msg(0, 'High'))
        await assert.rejects(run({ 0: { Low: NaN, Close: NaN } }), msg(0, 'Low'))
        await assert.rejects(run({ 0: { Close: NaN }, 1: { Open: NaN } }), msg(0, 'Close'))
    })

})
