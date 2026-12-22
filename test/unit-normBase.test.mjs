import assert from 'assert'
import crypto from 'crypto'
import calcMa from '../src/calcMa.mjs'
import calcEma from '../src/calcEma.mjs'
import calcVec from '../src/calcVec.mjs'
import caEma from '../src/caEma.mjs'
import { assertNear, assertNearAll } from './unit-setup.mjs'


//規格來源: 使用端需求(Gitea #382)與規則帳本 R-OPT-12; calcMa、calcEma、calcVec、caEma 之 opt.normBase
//  只於 opt.norm 為 true 時作用; 'value'(預設)之分母為現值, 'meanAbs' 之分母為絕對值之平均:
//    calcMa: 同一視窗 len 根; calcVec: 第 i-len ~ i 根共 len+1 根; caEma、calcEma: 絕對值之 EMA(種子與平滑係數同 EMA)
//  分母為 0 時輸出 0; 不論 opt.norm 之值一律檢測; 給了而非此二者即拒(訊息不含傳入之值)


let MSG = `invalid opt.normBase: must be one of 'value', 'meanAbs'`
let MSG_OPT = 'invalid opt: must be a readable object'

//toArr, 數值轉 K 線陣列(欄位名 net: 會變號之欄位)
let toArr = (xs) => xs.map((x, i) => ({ time: new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19), net: x }))

//toVs, 數值轉 caEma 之輸入
let toVs = (xs) => xs.map((value, i) => ({ time: `t${i}`, value }))

//genNet, 以固定種子之整數線性同餘亂數產生會變號之序列(僅用乘加除, 各平台逐位相同)
let genNet = (n, seed = 7) => {
    let s = seed
    let rnd = () => {
        s = (s * 48271) % 2147483647
        return s / 2147483647
    }
    let xs = []
    for (let i = 0; i < n; i++) {
        xs.push((rnd() - rnd()) * (100 + 50 * rnd()))
    }
    return xs
}

//digest, 輸出之摘要值(保留 -0 與 0 之別)
let digest = (v) => crypto.createHash('sha256').update(JSON.stringify(v, (k, x) => (Object.is(x, -0) ? '-0' : x))).digest('hex')

//BASE_DIGEST, 1.0.108 之 src(本選項加入前)對 genNet(250)(第 10、57 根置 0)之輸出摘要; 鍵為 函數|norm
let BASE_DIGEST = {
    'calcMa|true': 'de7f3089b7928520ddde91b301763d441c40d2418d61627d37f42bfc37429e15',
    'calcEma|true': 'bef44adc382a0a652e4085b842f66be64ad47ecb5818b14256dd35d2c1af9ca5',
    'calcVec|true': 'da8bf3bf2a3d0bea093c91b62dadf1062235173ff388c623f9ef020449eec383',
    'caEma|true': '5192537ee12bf4194584d54c18c913af51d2a2b58e2b2bd18163eb6ae72adc83',
    'calcMa|false': '0f5e74bbcc5ad65bbf97d2556ba3e05a8acba944fbda52fa8576c1fe0fa16277',
    'calcEma|false': '642ab9fc6514b998c193a603902af2d5dccde691e77f0c9cac2b3f8587a8bacf',
    'calcVec|false': 'ae875e429fb4a396d6f54d6851571063676134a7169affd8933be406d7658111',
    'caEma|false': 'ba80ec9d562a090372ad70cfacba2e86fa03819c540fbaf809fc08fcf88a5eb2',
}

//參考實作: 直接依定義(不沿用 src 之寫法)
let mean = (vs) => vs.reduce((a, b) => a + b, 0) / vs.length
let abs = (vs) => vs.map((v) => Math.abs(v))
let over = (d, m) => (m === 0 ? 0 : d / m)
let ref = {
    calcMa: (xs, len) => {
        let rs = []
        for (let i = len - 1; i < xs.length; i++) {
            let w = xs.slice(i - len + 1, i + 1)
            rs.push(over(mean(w) - xs[i], mean(abs(w))))
        }
        return rs
    },
    calcVec: (xs, len) => {
        let rs = []
        for (let i = len; i < xs.length; i++) {
            rs.push(over(xs[i] - xs[i - len], mean(abs(xs.slice(i - len, i + 1)))))
        }
        return rs
    },
    calcEma: (xs, len) => {
        let a = 2 / (len + 1)
        let e = mean(xs.slice(0, len))
        let m = mean(abs(xs.slice(0, len)))
        let rs = [over(e - xs[len - 1], m)]
        for (let i = len; i < xs.length; i++) {
            e = xs[i] * a + e * (1 - a)
            m = Math.abs(xs[i]) * a + m * (1 - a)
            rs.push(over(e - xs[i], m))
        }
        return rs
    },
}

let CALCS = { calcMa, calcEma, calcVec }
let paramsOf = (r) => r.vs.map((v) => v.param)

//run4, 四個函數之統一呼叫: 回傳 [ {label, params, len} ]; caEma 以固定 len 呼叫
let LEN_CA = 5
let NAMES = ['calcMa', 'calcEma', 'calcVec', 'caEma']
let run4 = async(name, xs, opt) => {
    if (name === 'caEma') {
        return [{ label: 'caEma', len: LEN_CA, params: caEma(toVs(xs), LEN_CA, opt).map((v) => v.param) }]
    }
    let rrs = await CALCS[name](toArr(xs), 'net', opt)
    return rrs.map((r) => ({ label: `${name} ${r.period}`, len: r.len, params: paramsOf(r) }))
}

//raw4, 四個函數之原始回傳(逐位比對用)
let raw4 = async(name, xs, opt) => (name === 'caEma' ? caEma(toVs(xs), LEN_CA, opt) : CALCS[name](toArr(xs), 'net', opt))

//reject4, 四個函數之失敗通道: calc 為 reject, caEma 為同步拋錯
let reject4 = async(name, xs, opt, msg, tag) => {
    if (name === 'caEma') {
        assert.throws(() => caEma(toVs(xs), LEN_CA, opt), (err) => err.message === msg, tag)
        return
    }
    await assert.rejects(CALCS[name](toArr(xs), 'net', opt), (err) => err.message === msg, tag)
}


describe('unit-normBase: 偏離比例之分母(opt.normBase)', function() {

    for (let name of NAMES) {

        it(`${name}: 未給、undefined、null 與 'value' 之輸出與 1.0.108 逐位相同(norm 為 true 與 false); 'meanAbs' 於 norm 非 true 時不影響輸出`, async function() {
            let xs = genNet(250)
            xs[10] = 0
            xs[57] = 0
            for (let norm of [true, false]) {
                for (let extra of [{}, { normBase: undefined }, { normBase: null }, { normBase: 'value' }]) {
                    assert.strictEqual(digest(await raw4(name, xs, { norm, ...extra })), BASE_DIGEST[`${name}|${norm}`], `norm ${norm}, ${JSON.stringify(extra)}`)
                }
            }
            //norm 非 true: false、未給、非布林(視為未給)
            for (let opt of [{ norm: false, normBase: 'meanAbs' }, { normBase: 'meanAbs' }, { norm: 'true', normBase: 'meanAbs' }, { norm: 1, normBase: 'meanAbs' }]) {
                assert.strictEqual(digest(await raw4(name, xs, opt)), BASE_DIGEST[`${name}|false`], JSON.stringify(opt))
            }
            assert.notStrictEqual(digest(await raw4(name, xs, { norm: true, normBase: 'meanAbs' })), BASE_DIGEST[`${name}|true`], '前提: 兩種分母之輸出不同')
        })

        it(`${name}: 整列反號時 'meanAbs' 之輸出反號('value' 之輸出不變, 分不出正負)`, async function() {
            let xs = genNet(120)
            let neg = xs.map((v) => -v)
            let a = await run4(name, xs, { norm: true, normBase: 'meanAbs' })
            let b = await run4(name, neg, { norm: true, normBase: 'meanAbs' })
            a.forEach((r, i) => {
                assert.deepStrictEqual(b[i].params, r.params.map((v) => -v), r.label)
            })
            assert.ok(a[0].params.some((v) => Math.abs(v) > 0.1), '前提: 輸出非全為 0')
            let va = await run4(name, xs, { norm: true })
            let vb = await run4(name, neg, { norm: true })
            va.forEach((r, i) => {
                assert.deepStrictEqual(vb[i].params, r.params, `value ${r.label}`)
            })
        })

        it(`${name}: 整列乘以正數時 'meanAbs' 之輸出相同(與欄位之單位無關)`, async function() {
            let xs = genNet(150)
            let base = await run4(name, xs, { norm: true, normBase: 'meanAbs' })
            //乘以 2 之冪: 浮點乘法無捨入, 逐位相同
            let p2 = await run4(name, xs.map((v) => v * 1024), { norm: true, normBase: 'meanAbs' })
            base.forEach((r, i) => {
                assert.deepStrictEqual(p2[i].params, r.params, `*1024 ${r.label}`)
            })
            //乘以 1000: 非 2 之冪, 各項乘積各自捨入, 經加總與相除之相對誤差約為項數×2^-53, 故以 1e-9 容差比對(遠大於該誤差)
            let k = await run4(name, xs.map((v) => v * 1000), { norm: true, normBase: 'meanAbs' })
            base.forEach((r, i) => {
                assert.strictEqual(k[i].params.length, r.params.length, r.label)
                r.params.forEach((v, j) => assertNear(k[i].params[j], v, 1e-9, `*1000 ${r.label}`))
            })
        })

        it(`${name}: 視窗內全為 0 時輸出 0; 只有現值為 0 時 'meanAbs' 仍輸出偏離('value' 則為 0)`, async function() {
            let opt = { norm: true, normBase: 'meanAbs', kp: { w: 2 } }
            let zeros = await run4(name, [0, 0, 0, 0, 0, 0, 0], opt)
            assert.ok(zeros[0].params.length > 0)
            assert.ok(zeros[0].params.every((v) => v === 0), `${zeros[0].params}`)
            //末根為 0, 視窗內有非 0 值(末根 0 之前為 7、6, EMA 之偏離不致接近 0)
            let xs = [5, -2, 4, 3, 7, 6, 0]
            let last = async(o) => (await run4(name, xs, o))[0].params.slice(-1)[0]
            assert.strictEqual(await last({ norm: true, kp: { w: 2 } }), 0)
            assert.ok(Math.abs(await last(opt)) > 0.1)
        })

        it(`${name}: 'meanAbs' 之輸出有界(恰達上界之序列: 全 0 後接一個非 0 值)`, async function() {
            let len = 6
            let kp = { w: len }
            let opt = { norm: true, normBase: 'meanAbs', kp }
            //上界: calcMa、calcEma、caEma 為 len-1; calcVec 為 len+1(分母多一根、分子為兩根之差)
            let useLen = name === 'caEma' ? LEN_CA : len
            let bound = name === 'calcVec' ? useLen + 1 : useLen - 1
            let adv = name === 'calcVec' ? [-1, 0, 0, 0, 0, 0, 1] : [...new Array(useLen - 1).fill(0), -1]
            let got = (await run4(name, adv, opt))[0].params
            assert.strictEqual(got.length, 1)
            assertNear(Math.abs(got[0]), bound, 1e-12, '恰達上界')
            let rnd = await run4(name, genNet(400, 11), { norm: true, normBase: 'meanAbs' })
            rnd.forEach((r) => {
                let b = name === 'calcVec' ? r.len + 1 : Math.max(1, r.len - 1)
                assert.ok(r.params.every((v) => Number.isFinite(v) && Math.abs(v) <= b + 1e-9), `${r.label} 超出 ${b}`)
            })
        })

        it(`${name}: 改動某根以後之資料, 其前之輸出不變('meanAbs')`, async function() {
            let xs = genNet(100)
            let ys = xs.map((v, i) => (i >= 60 ? v * (1.3 + i / 50) + i : v))
            let a = await raw4(name, xs, { norm: true, normBase: 'meanAbs' })
            let b = await raw4(name, ys, { norm: true, normBase: 'meanAbs' })
            let t = name === 'caEma' ? (r) => Number(r.time.slice(1)) < 60 : (r) => r.time < toArr(xs)[60].time
            let groups = name === 'caEma' ? [[a, b]] : a.map((r, i) => [r.vs, b[i].vs])
            groups.forEach(([ra, rb]) => {
                let before = ra.filter(t)
                assert.deepStrictEqual(rb.filter(t), before)
                if (ra.length > 0 && before.length > 0) {
                    assert.notDeepStrictEqual(rb, ra, '其後須改變')
                }
            })
        })

        it(`${name}: 給了而非 'value'、'meanAbs' 即以固定訊息失敗(不含傳入之值), 不論 opt.norm 之值`, async function() {
            let xs = genNet(20)
            // eslint-disable-next-line no-new-wrappers
            let bads = ['abs', '', 'VALUE', 'MeanAbs', 'meanabs', 'SENTINEL-9f2', 1, 0, true, false, {}, [], ['meanAbs'], NaN, new String('meanAbs')]
            for (let norm of [true, false, undefined]) {
                for (let [i, bad] of bads.entries()) {
                    await reject4(name, xs, { norm, normBase: bad }, MSG, `norm ${norm}, bads[${i}]`)
                }
                let thrower = { norm }
                Object.defineProperty(thrower, 'normBase', {
                    enumerable: true,
                    get() {
                        throw new Error('SENTINEL-boom')
                    },
                })
                await reject4(name, xs, thrower, MSG, `norm ${norm}, 存取器拋錯`)
            }
        })

        it(`${name}: 單次呼叫內 opt.normBase 只讀 1 次, 讀得之值即使用之值`, async function() {
            let xs = genNet(40)
            let n = 0
            let opt = { norm: true }
            Object.defineProperty(opt, 'normBase', {
                enumerable: true,
                get() {
                    n++
                    return n === 1 ? 'meanAbs' : 'value'
                },
            })
            let got = await raw4(name, xs, opt)
            assert.strictEqual(n, 1)
            assert.deepStrictEqual(got, await raw4(name, xs, { norm: true, normBase: 'meanAbs' }))
        })

    }

    it('內建各期別逐點等於依定義之暴力計算(含起點非第 0 根之各列)', async function() {
        let xs = genNet(220)
        for (let name of ['calcMa', 'calcEma', 'calcVec']) {
            let rrs = await CALCS[name](toArr(xs), 'net', { norm: true, normBase: 'meanAbs' })
            let nv = 0
            for (let r of rrs) {
                let exps = ref[name](xs, r.len)
                assert.strictEqual(r.vs.length, exps.length, `${name} ${r.period} 筆數`)
                assertNearAll(r.vs, 'param', exps, 1e-9, `${name} ${r.period}`)
                nv += exps.length
            }
            assert.ok(nv > 500, '前提: 有足夠之比對筆數')
        }
    })

    it('視窗之兩端: 只改第 k 根, 受影響之輸出恰為視窗含該根者(calcMa 為 [k, k+len-1]; calcVec 為 [k, k+len])', async function() {
        let len = 3
        let k = 20
        let xs = genNet(40)
        let ys = xs.map((v, i) => (i === k ? v + 1000 : v))
        let times = toArr(xs).map((v) => v.time)
        let changed = async(name) => {
            let a = (await CALCS[name](toArr(xs), 'net', { norm: true, normBase: 'meanAbs', kp: { w: len } }))[0].vs
            let b = (await CALCS[name](toArr(ys), 'net', { norm: true, normBase: 'meanAbs', kp: { w: len } }))[0].vs
            return a.filter((v, i) => v.param !== b[i].param).map((v) => times.indexOf(v.time))
        }
        assert.deepStrictEqual(await changed('calcMa'), [k, k + 1, k + 2])
        assert.deepStrictEqual(await changed('calcVec'), [k, k + 1, k + 2, k + 3])
        //EMA 含其前全部各根之資訊: k 以後全部改變
        assert.deepStrictEqual(await changed('calcEma'), times.map((v, i) => i).slice(k))
    })

    it('手算例 x = [3, -1, 2, -4], len 2: \'value\' 與 \'meanAbs\' 之各期', async function() {
        let arr = toArr([3, -1, 2, -4])
        let o = { kp: { w: 2 }, norm: true }
        let m = { ...o, normBase: 'meanAbs' }
        //calcMa: MA = (3-1)/2=1, (-1+2)/2=0.5, (2-4)/2=-1; 現值 -1, 2, -4; 絕對值平均 = (3+1)/2=2, (1+2)/2=1.5, (2+4)/2=3
        assertNearAll((await calcMa(arr, 'net', o))[0].vs, 'param', [(1 - (-1)) / (-1), (0.5 - 2) / 2, (-1 - (-4)) / (-4)], 1e-12, 'ma value')
        assertNearAll((await calcMa(arr, 'net', m))[0].vs, 'param', [(1 - (-1)) / 2, (0.5 - 2) / 1.5, (-1 - (-4)) / 3], 1e-12, 'ma meanAbs')
        //calcVec: 差 = x2-x0 = -1, x3-x1 = -3; 現值 2, -4; 第 i-2~i 根共 3 根之絕對值平均 = (3+1+2)/3=2, (1+2+4)/3=7/3
        assertNearAll((await calcVec(arr, 'net', o))[0].vs, 'param', [-1 / 2, -3 / (-4)], 1e-12, 'vec value')
        assertNearAll((await calcVec(arr, 'net', m))[0].vs, 'param', [-1 / 2, -3 / (7 / 3)], 1e-12, 'vec meanAbs')
        //calcEma(alpha 2/3): EMA = 1, 2*(2/3)+1*(1/3)=5/3, -4*(2/3)+(5/3)*(1/3)=-19/9; 絕對值之 EMA = 2, 2*(2/3)+2*(1/3)=2, 4*(2/3)+2*(1/3)=10/3
        let emaDiff = [1 - (-1), 5 / 3 - 2, -19 / 9 - (-4)]
        assertNearAll((await calcEma(arr, 'net', o))[0].vs, 'param', [emaDiff[0] / (-1), emaDiff[1] / 2, emaDiff[2] / (-4)], 1e-12, 'ema value')
        assertNearAll((await calcEma(arr, 'net', m))[0].vs, 'param', [emaDiff[0] / 2, emaDiff[1] / 2, emaDiff[2] / (10 / 3)], 1e-12, 'ema meanAbs')
        //caEma 直接呼叫同 calcEma
        assertNearAll(caEma(toVs([3, -1, 2, -4]), 2, { norm: true, normBase: 'meanAbs' }), 'param', [emaDiff[0] / 2, emaDiff[1] / 2, emaDiff[2] / (10 / 3)], 1e-12, 'caEma meanAbs')
    })

    it('caEma: value、diff、ratio 三欄不受 opt.normBase 影響(ratio 恆為 diff 除以該根之輸入值), 首列只有 time 與 param', function() {
        let xs = genNet(30)
        let strip = (rs) => rs.map(({ param, ...o }) => o)
        let a = caEma(toVs(xs), 5, { norm: true })
        let b = caEma(toVs(xs), 5, { norm: true, normBase: 'meanAbs' })
        assert.deepStrictEqual(strip(b), strip(a))
        assert.deepStrictEqual(Object.keys(b[0]), ['time', 'param'])
        assert.deepStrictEqual(Object.keys(b[1]), ['time', 'value', 'diff', 'ratio', 'param'])
        b.slice(1).forEach((r, i) => assert.strictEqual(r.ratio, r.diff / xs[i + 5])) //第 1 列起對應輸入第 len=5 根起
    })

    it('caEma: 元素非數時 \'meanAbs\' 之 param 與 \'value\' 同為 NaN(不吞成 0)', function() {
        for (let xs of [[1, 2, 3, NaN, 5, 6], [NaN, 2, 3, 4, 5]]) {
            for (let normBase of ['value', 'meanAbs']) {
                let rs = caEma(toVs(xs), 3, { norm: true, normBase })
                let k = xs.findIndex((v) => Number.isNaN(v))
                rs.forEach((r, i) => {
                    if (i + 2 >= k) {
                        assert.ok(Number.isNaN(r.param), `${normBase}, xs[0]=${xs[0]}, 第 ${i} 列得 ${r.param}`)
                    }
                })
            }
        }
    })

    it('caEma 之 opt 非一般物件即拋 `invalid opt: must be a readable object`(讀嚴格鍵 normBase); undefined、null 取預設', function() {
        class K {}
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        let vs = toVs(genNet(20))
        for (let [i, o] of [5, 0, 'x', '', true, false, [], () => {}, new Map(), new Date(0), new K(), rv.proxy].entries()) {
            assert.throws(() => caEma(vs, 3, o), (err) => err.message === MSG_OPT, `第 ${i} 個`)
        }
        for (let o of [undefined, null, {}, Object.create(null)]) {
            assert.deepStrictEqual(caEma(vs, 3, o), caEma(vs, 3))
        }
    })

})
