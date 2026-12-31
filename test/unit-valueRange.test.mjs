import assert from 'assert/strict'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'
import { OPTS, KPS, genArr } from './tools/cmpOutputs.mjs'


//規格來源: README〈Value range of bar fields〉與各calc之JSDoc(@param arr、@returns)
//  X1 逐根讀取之K線欄位之絕對值大於1e100者一律reject固定訊息, 恰為1e100者照收; 經pickValue取值者(calcMa、calcEma、calcVec、calcMacd)之界限為1e15
//  X2 界限內之任何值(含極小、極大混雜與負值)與任何有效之選項值(含極大、極小), 各calc之輸出一律為有限數值或null, 不得為NaN或±Infinity; 不能計算者以固定訊息reject
//  X3 逐根讀取之calc: 讀得到之根不是物件(空洞、null、數字、字串、布林)者reject `invalid arr[i]: must be an object`; 讀不到之根不檢; 經pickValue取值者照舊略過該元素; 自有固定訊息之calc照舊以其訊息reject
//  各calc讀取之欄位與根以存取記錄盤點, 不手抄


let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k)).sort()
let PICK = ['calcEma', 'calcMa', 'calcMacd', 'calcVec']
//自有固定訊息(`invalid arr: must have …`)之calc
let OWN = ['calcBreakAge', 'calcDirChange', 'calcDirChangeAdp', 'calcDown', 'calcFlow', 'calcLinFit', 'calcMomz', 'calcRangeCover', 'calcVolx']
let PER_ROW = CALCS.filter((k) => !PICK.includes(k) && !OWN.includes(k))

let LIM = 1e100
let LIM_NEXT = 1.0000000000000002e100 //LIM之下一個浮點數
let KP_SMALL = { a: 1, b: 2, c: 3, e: 9 }
let optsOf = (name) => [{}, ...(OPTS[name] || [])].map((o) => ({ kp: KPS[name] || KP_SMALL, ...o }))
let msgLim = (i, at, lim = '1e100') => `invalid arr[${i}]${at}: must be a number with an absolute value of at most ${lim}`

let rng = (seed) => {
    let st = seed >>> 0
    return () => {
        st = (Math.imul(st, 1664525) + 1013904223) >>> 0
        return st / 4294967296
    }
}

//call, 回傳{ rrs }或{ msg }
let call = async (name, arr, opt) => {
    try {
        return { rrs: await wdt[name](arr, 'Close', opt) }
    }
    catch (err) {
        return { msg: err.message }
    }
}

//readsOf, 以有效資料跑一次, 記錄讀取之`根:欄`
let readsOf = async (name, base, opt) => {
    let reads = new Set()
    let arr = base.map((o, i) => new Proxy({ ...o }, {
        get(t, p) {
            if (typeof p === 'string' && p !== 'time' && p !== 'then') {
                reads.add(`${i}:${p}`)
            }
            return t[p]
        },
    }))
    await wdt[name](arr, 'Close', opt)
    return reads
}

//eachValue, 逐一走訪輸出之數值欄
let eachValue = (rrs, fn) => {
    for (let r of rrs) {
        for (let [i, v] of r.vs.entries()) {
            for (let k of Object.keys(v)) {
                if (k !== 'time') {
                    fn(v[k], k, i, r.period)
                }
            }
        }
    }
}


describe('K線欄位之值域: 全部calc', function() {

    it('站點全集: calc共31個, 逐根檢核18、經pickValue 4、自有訊息9', function() {
        assert.deepEqual([CALCS.length, PER_ROW.length, PICK.length, OWN.length], [31, 18, 4, 9])
    })

    describe('X1 界限', function() {

        let N = 400
        let base = genOhlc(N)

        for (let name of PER_ROW) {
            it(`${name}: 讀取之每一欄於首、中、末根大於界限(正負、下一個浮點數、最大值)皆拒, 訊息含該根索引與欄名`, async function() {
                let reads = await readsOf(name, base, {})
                let fields = [...new Set([...reads].map((s) => s.split(':')[1]))]
                let nCase = 0
                for (let f of fields) {
                    let ks = [...reads].filter((s) => s.endsWith(`:${f}`)).map((s) => Number(s.split(':')[0])).sort((a, b) => a - b)
                    for (let k of new Set([ks[0], ks[Math.floor(ks.length / 2)], ks[ks.length - 1]])) {
                        for (let v of [LIM_NEXT, -LIM_NEXT, Number.MAX_VALUE]) {
                            let arr = base.map((o, i) => (i === k ? { ...o, [f]: v } : o))
                            let at = name === 'calcOrig' ? '[key]' : `.${f}`
                            assert.equal((await call(name, arr, {})).msg, msgLim(k, at), `${f}[${k}] = ${v}`)
                            nCase++
                        }
                    }
                }
                assert.ok(nCase >= 9 * fields.length || name === 'calcIchimoku', `案數 ${nCase}`)
            })
        }

        for (let name of PICK) {
            it(`${name}: 界限為1e15(pickValue), 恰為1e15者照收`, async function() {
                for (let v of [1000000000000000.1, -1000000000000000.1, 1e100]) {
                    let arr = base.map((o, i) => (i === 5 ? { ...o, Close: v } : o))
                    assert.equal((await call(name, arr, {})).msg, msgLim(5, '[key]', '1e15'), `${v}`)
                }
                let ok = base.map((o, i) => (i === 5 ? { ...o, Close: 1e15 } : o))
                assert.equal((await call(name, ok, {})).msg, undefined)
            })
        }

        //自有訊息之calc: 價格四欄(或量)同為大於界限之值, 不觸發其自有之次序檢查
        let ats = { calcBreakAge: '.High', calcDirChange: '.Close', calcDirChangeAdp: '.High', calcDown: '[key]', calcLinFit: '[key]', calcMomz: '[key]', calcRangeCover: '.High', calcVolx: '.High' }
        for (let [name, at] of Object.entries(ats)) {
            it(`${name}: 價格大於界限者拒`, async function() {
                for (let k of [0, 200, N - 1]) {
                    let arr = base.map((o, i) => (i === k ? { ...o, Open: LIM_NEXT, High: LIM_NEXT, Low: LIM_NEXT, Close: LIM_NEXT } : o))
                    assert.equal((await call(name, arr, {})).msg, msgLim(k, at), `第 ${k} 根`)
                }
            })
        }

        it('calcDown、calcFlow、calcRangeCover(weight為volume): 量大於界限者拒; calcRangeCover不讀量之權重者不檢量', async function() {
            let arr = base.map((o, i) => (i === 7 ? { ...o, Volumn: LIM_NEXT, TakerBuyBaseAssetVolume: 1 } : o))
            assert.equal((await call('calcDown', arr, {})).msg, msgLim(7, '.Volumn'))
            assert.equal((await call('calcFlow', arr, {})).msg, msgLim(7, '.Volumn'))
            assert.equal((await call('calcRangeCover', arr, { weight: 'volume' })).msg, msgLim(7, '.Volumn'))
            assert.deepEqual(await call('calcRangeCover', arr, { weight: 'range' }), await call('calcRangeCover', base, { weight: 'range' }))
        })

        it('恰為界限者照收: 全部欄位皆為1e100或-1e100(自有訊息者只取正值), 輸出為有限數值或null', async function() {
            for (let name of CALCS) {
                let m = PICK.includes(name) ? 1e15 : LIM
                for (let sign of OWN.includes(name) ? [1] : [1, -1]) {
                    let v = m * sign
                    let arr = genOhlc(60).map((o) => ({ time: o.time, Open: v, High: v, Low: v, Close: v, Volumn: m, QuoteAssetVolume: v, NumberOfTrades: m, TakerBuyBaseAssetVolume: m }))
                    for (let opt of optsOf(name)) {
                        let { rrs, msg } = await call(name, arr, opt)
                        assert.equal(msg, undefined, `${name} ${v}: 不應拒`)
                        eachValue(rrs, (x, k, i, p) => assert.ok(x === null || Number.isFinite(x), `${name} ${v} ${p} ${k}[${i}]: ${x}`))
                    }
                }
            }
        })

    })

    it('X1 Number包裝物件之界限同數值: 恰為1e100者照收且結果同該數值, 大於者拒', async function() {
        let arr = genOhlc(20)
        let at = (v) => arr.map((o, i) => (i === 5 ? { ...o, Close: v } : o))
        for (let v of [1e100, -1e100]) {
            let a = await call('calcObv', at(Object(v)), { kp: KP_SMALL })
            assert.equal(a.msg, undefined)
            assert.deepEqual(a, await call('calcObv', at(v), { kp: KP_SMALL }))
        }
        assert.equal((await call('calcObv', at(Object(LIM_NEXT)), { kp: KP_SMALL })).msg, msgLim(5, '.Close'))
    })

    describe('X2 界限內之極端值: 輸出一律為有限數值或null', function() {

        //gen, kind: ok為高低收次序與量之關係皆合理者, signed為各欄各自取值(含負值與0); 取值自池內之量級或其隨機倍數; 三分之一之案為前段極大而其後極小
        let gen = (n, seed, kind, pool) => {
            let r = rng(seed)
            let top = pool[0]
            let pick = () => {
                let v = pool[Math.floor(r() * pool.length)]
                return Math.min(top, r() < 0.3 ? v : v * (r() + 1e-3)) || 5e-324
            }
            let drop = seed % 3 === 0
            return Array.from({ length: n }, (_, i) => {
                let vs = [pick(), pick(), pick(), pick()]
                if (drop && i > 3) {
                    vs = vs.map(() => 1e-300 * r() || 5e-324)
                }
                if (kind === 'ok') {
                    vs.sort((x, y) => x - y)
                }
                else {
                    vs = vs.map((v) => (r() < 0.4 ? -v : r() < 0.1 ? 0 : v))
                }
                let swap = kind === 'ok' && r() < 0.5
                let vol = r() < 0.1 ? 0 : pick()
                return {
                    time: `t${i}`,
                    Open: swap ? vs[2] : vs[1],
                    High: vs[3],
                    Low: vs[0],
                    Close: swap ? vs[1] : vs[2],
                    Volumn: vol,
                    QuoteAssetVolume: pick(),
                    NumberOfTrades: r() < 0.1 ? 0 : pick(),
                    TakerBuyBaseAssetVolume: kind === 'ok' ? vol * r() : pick(),
                }
            })
        }
        let POOL = [1e100, 1e99, 1e50, 1, 3, 1e-5, 1e-50, 1e-100, 1e-300, 5e-324]
        let POOL_PICK = [1e15, 1e14, 1, 3, 1e-5, 1e-50, 1e-300, 5e-324]

        for (let name of CALCS) {
            it(`${name}: 隨機之極大與極小值混雜(合理與矛盾之K線)`, async function() {
                let nVal = 0
                for (let kind of ['ok', 'signed']) {
                    for (let seed = 1; seed <= 24; seed++) {
                        let arr = gen(70, seed * 7 + 1, kind, PICK.includes(name) ? POOL_PICK : POOL)
                        for (let opt of optsOf(name)) {
                            let { rrs, msg } = await call(name, arr, opt)
                            if (msg !== undefined) {
                                assert.ok(kind === 'signed' && OWN.includes(name) && /^invalid arr: must have /.test(msg), `${kind} seed ${seed}: ${msg}`)
                                continue
                            }
                            eachValue(rrs, (x, k, i, p) => {
                                nVal++
                                assert.ok(x === null || Number.isFinite(x), `${kind} seed ${seed} ${JSON.stringify(opt)} ${p} ${k}[${i}]: ${x}`)
                            })
                        }
                    }
                }
                assert.ok(nVal > 500, `比對之值 ${nVal}`)
            })
        }

        it('數值類選項與mult取極大、極小值(有效之K線)', async function() {
            let nums = {
                calcAtr: ['plusClose'],
                calcBbpb: ['k', 'subMid', 'plusMid', 'powMid', 'plusBandWidth'],
                calcDonchian: ['subMid', 'plusMid', 'powMid', 'plusBandWidth'],
                calcIchimoku: ['plusClose', 'plusCloudMid', 'plusBandWidth', 'plusTenkans'],
                calcKeltner: ['plusMiddle'],
                calcKlr: ['plusClose'],
                calcMfi: ['eps'],
                calcRsi: ['eps'],
                calcSupertrend: ['plusClose'],
                calcVolx: ['eps'],
            }
            let arr = genArr(60, 5, 'price')
            let nCall = 0
            let chk = async (name, opt, hasRow = true) => {
                let { rrs, msg } = await call(name, arr, opt)
                assert.equal(msg, undefined, `${name} ${JSON.stringify(opt)}`)
                assert.equal(rrs.some((r) => r.vs.length > 0), hasRow, `${name} ${JSON.stringify(opt)}: 有輸出`)
                eachValue(rrs, (x, k) => assert.ok(x === null || Number.isFinite(x), `${name} ${JSON.stringify(opt)} ${k}: ${x}`))
                nCall++
            }
            for (let v of [1.7e308, -1.7e308, 1e160, -1e160, 1e-300, 5e-324, -5e-324]) {
                for (let [name, ks] of Object.entries(nums)) {
                    for (let k of ks) {
                        await chk(name, { kp: name === 'calcVolx' ? { x: 5 } : KPS[name] || KP_SMALL, [k]: v })
                    }
                }
                if (v > 0) {
                    await chk('calcKeltner', { kp: { x: { len: 5, mult: v } } })
                    await chk('calcSupertrend', { kp: { x: { len: 5, mult: v } } })
                    await chk('calcDirChangeAdp', { kp: { x: { len: 5, mult: v } } }, v < 1) //門檻極大者從未翻轉, 該期vs為空
                }
            }
            assert.ok(nCall >= 7 * 20, `呼叫 ${nCall}`)
        })

        it('手算例: 商溢位之欄位為null而非±Infinity或NaN, 其餘欄位照常', async function() {
            let bar = (i, o, h, l, c, v = 1, more = {}) => ({ time: `t${i}`, Open: o, High: h, Low: l, Close: c, Volumn: v, QuoteAssetVolume: v, NumberOfTrades: 1, TakerBuyBaseAssetVolume: v / 2, ...more })
            let one = async (name, arr, opt) => (await wdt[name](arr, 'Close', opt))[0].vs
            //calcAtr: ATR ÷ Close, Close為1e-300
            let atr = await one('calcAtr', [bar(0, 1, 1e100, 1, 1), bar(1, 1, 1e100, 1e-300, 1e-300)], { kp: { x: 1 } })
            assert.equal(atr[0].atrRatio, null)
            assert.equal(atr[0].atr, 1e100)
            //calcAts: 前一根之每筆均量5e-324, 當根1 ⇒ atsChange溢位為null; atsRatio為1 ÷ 均值 = 2
            let ats = await one('calcAts', [bar(0, 1, 1, 1, 1, 1, { QuoteAssetVolume: 5e-324 }), bar(1, 1, 1, 1, 1, 1, { QuoteAssetVolume: 1 })], { kp: { x: 1 } })
            assert.deepEqual(ats.map((v) => [v.atsRatio, v.atsChange]), [[1, 0], [1, null]])
            //calcCandle: 前一根之範圍極小(1e-320), 當根實體2 ⇒ engulfStrength溢位為null, 同一列之其餘四欄與time照常(範圍4, 上影1, 下影1)
            let cd = await one('calcCandle', [bar(0, 1e-320, 1e-320, 0, 0), bar(1, 1, 4, 0, 3)], { kp: { x: 1 } })
            assert.deepEqual(cd, [{ time: 't1', bodyRatio: 0.5, upperWickRatio: 0.25, lowerWickRatio: 0.25, candleDir: 0.5, engulfStrength: null }])
            //calcObv: len根前之OBV為5e-324, 差為1 ⇒ OBVslope溢位為null
            let obv = await one('calcObv', [bar(0, 1, 1, 1, 1), bar(1, 1, 2, 1, 2, 5e-324), bar(2, 2, 3, 2, 3, 1)], { kp: { x: 1 } })
            assert.equal(obv[1].OBVslope, null)
            assert.equal(obv[1].OBVdiv, 1)
            //calcSupertrend: 距離 ÷ Close溢位
            let st = await one('calcSupertrend', [bar(0, 1, 1e100, 1, 1), bar(1, 1, 1e100, 1e-300, 1e-300), bar(2, 1, 1e100, 1e-300, 1e-300)], { kp: { x: { len: 1, mult: 1 } } })
            assert.ok(st.length > 0 && st.every((v) => v.stDistance === null), JSON.stringify(st))
            //calcVwap: 距離 ÷ Close溢位
            let vw = await one('calcVwap', [bar(0, 1, 1e100, 1, 1), bar(1, 1, 1e100, 1e-300, 1e-300)], { kp: { x: 1 } })
            assert.equal(vw[0].vwapDist, null)
            assert.ok(Number.isFinite(vw[0].vwapDistATR))
        })

        it('手算例: calcBbpb、calcDonchian之兩筆極大之寬度比值相減而溢位者, 該差分欄為null, 其餘欄位照常, 其後一筆以前一筆之比值(非null)照常相減', async function() {
            //中線即Close(len為1), 分母為Close-1.5, 分子為1.7e308(通道寬度為0): 比值依序為 -1.7e308、1.7e308、1.7e308、-1.7e308、-1.7e308÷1.25
            let q = 1.7e308
            let arr = [0.5, 2.5, 2.5, 0.5, 0.25].map((c, i) => ({ time: `t${i}`, High: c, Low: c, Close: c }))
            let mods = [-q, q, q, -q, -q / 1.25]
            let chgs = [0, null, 0, null, q - q / 1.25]
            let opt = { kp: { x: 1 }, subMid: 1.5, plusBandWidth: q }
            let b = (await wdt.calcBbpb(arr, 'Close', opt))[0].vs
            assert.deepEqual(b, arr.map((v, i) => ({ time: v.time, BBpctB: 0.5, BBwidth: 0, BBwidthChange: 0, BBwidthMod: mods[i], BBwidthChangeMod: chgs[i] })))
            let d = (await wdt.calcDonchian(arr, 'Close', opt))[0].vs
            assert.deepEqual(d, arr.map((v, i) => ({ time: v.time, dcPctB: 0.5, dcWidth: 0, dcWidthChange: 0, dcWidthMod: mods[i], dcWidthChangeMod: chgs[i] })))
            //視窗不含當根: 第2根之視窗為第1根(通道寬5e-324、中線0), dcPctB之商與差分皆溢位, 兩欄皆為null
            let bars = [[2, 2, 2], [5e-324, 0, 0], [1, 1, 1]].map(([h, l, c], i) => ({ time: `t${i}`, High: h, Low: l, Close: c }))
            let e = (await wdt.calcDonchian(bars, 'Close', { kp: { x: 1 }, excludeCurrent: true, subMid: 1, plusBandWidth: q }))[0].vs
            assert.deepEqual(e, [
                { time: 't1', dcPctB: 0.5, dcWidth: 0, dcWidthChange: 0, dcWidthMod: q, dcWidthChangeMod: 0 },
                { time: 't2', dcPctB: null, dcWidth: 0, dcWidthChange: 0, dcWidthMod: -q, dcWidthChangeMod: null },
            ])
        })

        it('calcFlow、calcDown: 量為界限值者不溢位(原以1e308之量得±Infinity或NaN), 大於界限者拒', async function() {
            let bars = (v) => Array.from({ length: 4 }, (_, i) => ({ time: `t${i}`, Close: 120 - 10 * i, Volumn: v, TakerBuyBaseAssetVolume: v }))
            for (let [name, opt] of [['calcFlow', { scaleWin: 1, scaleMin: 1, kp: { x: 1 } }], ['calcDown', { volLen: 2, kp: { x: 2 } }]]) {
                assert.equal((await call(name, bars(1e308), opt)).msg, msgLim(0, '.Volumn'), name)
                let { rrs } = await call(name, bars(1e100), opt)
                assert.ok(rrs[0].vs.length > 0, `${name}: 有輸出`)
                eachValue(rrs, (x, k) => assert.ok(Number.isFinite(x), `${name} ${k}: ${x}`))
            }
        })

    })

    describe('X3 K線元素不是物件', function() {

        let base = genOhlc(400)
        let BADS = [['null', null], ['undefined', undefined], ['數字', 5], ['字串', 'SENT-3b'], ['布林', true]]
        let withAt = (k, v) => base.map((o, i) => (i === k ? v : o))
        let withHole = (k) => {
            let arr = base.slice()
            delete arr[k]
            return arr
        }

        for (let name of PER_ROW) {
            it(`${name}: 讀得到之首、中、末根不是物件(含空洞) ⇒ 固定訊息(含該根索引, 不含輸入值)`, async function() {
                let reads = await readsOf(name, base, {})
                let ks = [...new Set([...reads].map((s) => Number(s.split(':')[0])))].sort((a, b) => a - b)
                assert.equal(ks.length, 400, '前提: 400根皆讀取')
                for (let k of [0, 1, 200, 399]) {
                    for (let [tag, v] of BADS) {
                        assert.equal((await call(name, withAt(k, v), {})).msg, `invalid arr[${k}]: must be an object`, `${tag} 第 ${k} 根`)
                    }
                    assert.equal((await call(name, withHole(k), {})).msg, `invalid arr[${k}]: must be an object`, `空洞 第 ${k} 根`)
                }
            })
        }

        it('資料不足而不讀取任何一根者不檢(照舊回空陣列)', async function() {
            for (let name of PER_ROW.filter((k) => !['calcOrig', 'calcKlr'].includes(k))) {
                let kp = name === 'calcIchimoku' ? { x: { tenkan: 9, kijun: 9, senkouB: 9 } } : ['calcKeltner', 'calcSupertrend'].includes(name) ? { x: { len: 9, mult: 1 } } : { x: 9 }
                let arr = name === 'calcCandle' ? [null] : [null, null]
                assert.deepEqual((await call(name, arr, { kp })).rrs?.map((r) => r.vs), [[]], name)
            }
        })

        it('經pickValue取值者略過不是物件之元素: 結果同先刪去該些元素者; calcMacd照舊因缺值而拒', async function() {
            let arr = base.slice()
            arr[3] = null
            arr[50] = 5
            arr[70] = 'x'
            delete arr[200]
            let kept = base.filter((v, i) => ![3, 50, 70, 200].includes(i))
            for (let name of ['calcEma', 'calcMa', 'calcVec']) {
                assert.deepEqual(await call(name, arr, {}), await call(name, kept, {}), name)
            }
            assert.equal((await call('calcMacd', arr, {})).msg, 'invalid data')
        })

        it('自有固定訊息之calc照舊以其訊息拒絕', async function() {
            for (let name of OWN) {
                for (let [tag, v] of BADS) {
                    assert.match((await call(name, withAt(200, v), {})).msg, /^invalid arr: must have /, `${name} ${tag}`)
                }
            }
        })

    })

})
