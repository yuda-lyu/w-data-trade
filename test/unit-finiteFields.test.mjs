import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: K線欄位之值須為有限數(isNumber且有限); NaN、Infinity、-Infinity不得傳入遞迴與累加而使輸出靜默成NaN／Infinity
//站點全集: 聚合匯出之每個calc, 其讀取之欄位於執行期以原始資料之屬性存取記錄盤點(非手抄清單); 每個calc × 欄位 × 三值 × 首中末根逐格有案
//判準(逐格): 原始資料上該列該欄曾被讀取者須reject; 未曾讀取者(如僅作前一根之首根High)輸出須與原始資料逐位相同
//例外(另有既定行為者): calcEma、calcMa、calcVec經pickValue取值(NaN略過該根; ±Infinity依量級上限拋錯), calcMacd之NaN為invalid data, calcOrig為原值複製不檢核


let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k)).sort()
let PICK = ['calcEma', 'calcMa', 'calcVec']
//逐根之訊息形式 `invalid arr[i].<欄位>: must be a finite number` 之calc(其餘新代calc為各自之「positive finite …」訊息)
let PER_ROW = ['calcAdx', 'calcAtr', 'calcAts', 'calcBbpb', 'calcCandle', 'calcCvd', 'calcDonchian', 'calcIchimoku', 'calcKdj', 'calcKeltner', 'calcKlr', 'calcMfi', 'calcObv', 'calcRsi', 'calcSupertrend', 'calcVortex', 'calcVwap']

let N = 420
let BASE = genOhlc(N)
let POS = [['首根', 0], ['中段', Math.floor(N / 2)], ['末根', N - 1]]
let BAD = [NaN, Infinity, -Infinity]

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

let inject = (pos, f, v) => BASE.map((o, i) => (i === pos ? { ...o, [f]: v } : o))

let msgOf = async (fn) => {
    try {
        await fn()
    }
    catch (e) {
        return e.message
    }
    return null
}


describe('K線欄位之NaN、±Infinity: 全部calc × 讀取之欄位 × 三值 × 首中末根', function() {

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
                        let at = `${calc} ${f}=${String(v)} ${pn}`
                        let arr = inject(pos, f, v)
                        if (calc === 'calcOrig') {
                            let rs = await wdt[calc](arr, 'Close', {})
                            //calcOrig原樣複製輸入值為param(其JSDoc), 不做合法性篩選
                            assert.ok(Object.is(rs[0].vs[pos].param, v), at)
                            continue
                        }
                        let msg = await msgOf(async () => wdt[calc](arr, 'Close', {}))
                        if (!reads.has(`${pos}:${f}`)) {
                            assert.strictEqual(msg, null, `${at} 未讀取之值不應拒: ${msg}`)
                            assert.strictEqual(JSON.stringify(await wdt[calc](arr, 'Close', {})), base, at)
                            continue
                        }
                        if (PICK.includes(calc)) {
                            if (Number.isNaN(v)) {
                                assert.strictEqual(msg, null, at)
                                assert.strictEqual(hasNonFinite(await wdt[calc](arr, 'Close', {})), false, at)
                            }
                            else {
                                assert.strictEqual(msg, `invalid arr[${pos}][key]: must be a number with an absolute value of at most 1e15`, at)
                                nRej++
                            }
                            continue
                        }
                        if (calc === 'calcMacd') {
                            assert.strictEqual(msg, Number.isNaN(v) ? 'invalid data' : `invalid arr[${pos}][key]: must be a number with an absolute value of at most 1e15`, at)
                            nRej++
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
                let arr = genOhlc(4).map((o, i) => (i === 3 ? { ...o, Close: v } : o))
                await assert.rejects(async () => wdt[calc](arr, 'Close', { kp: kps[calc] }), { message: 'invalid arr[3].Close: must be a finite number' }, `${calc} ${v}`)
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

    //現行行為(改前即然, 本輪只拒NaN、±Infinity): 下列欄位之字串不檢, 列入待主控裁示
    it('現行行為: calcKlr之Open為數字字串照舊不拒', async function() {
        let msg = await msgOf(async () => wdt.calcKlr(inject(3, 'Open', '5'), 'Close', {}))
        assert.strictEqual(msg, null)
    })

})
