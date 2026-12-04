import assert from 'assert'
import rollingCorr from 'w-statistic/src/rollingCorr.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import calcLinFit from '../src/calcLinFit.mjs'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc, genFlat, genUp, genDown, ohlcFromCloses, valuesOf, pickPeriod, assertRrsShape, assertTimeAlign, assertNear } from './unit-setup.mjs'
import { KP, mkBars, mkGeo, mkRand, win, labelOf, assertFiniteRrs, assertCausal, assertIntervalSec } from './unit-setupFeat.mjs'


//規格來源: src/calcLinFit.mjs 之 JSDoc(各期對數收盤之最小平方直線配適之決定係數 rsq; 計算委由 w-statistic 之 rollingCorr)
//  L1 記號: lc = ln(key 欄位), 視窗 W(i, len) = 第 i−len+1 ~ i 根(含當根共 len 根), 視窗內第 k 根之 x = k(k = 0 … len−1)、y = lc; 只用當根(含)以前之資料
//  L2 輸出欄(第 i 根; 期別根數 len): rsq = [Σ(x−mean(x))(y−mean(y))]² / [Σ(x−mean(x))² × Σ(y−mean(y))²] = x 與 y 之皮爾森相關係數之平方, 範圍 [0, 1]; 視窗內 y 全相同(相關無定義)⇒ 0
//  L3 s0 = len − 1: 第一筆對應輸入索引 len − 1, 逐根對齊至最後一根; 筆數 n < len ⇒ 該期 vs 為 []
//  L4 選項只有 opt.intervalSec、opt.kp、opt.debug、opt.funLog(無其他選項); 輸入檢核: key 須為非空字串、key 欄位須為正之有限數(任一根無效即整批 reject, 訊息不含輸入值); 輸出皆為有限數值
//  L5 len 須為至少 2 之整數(直線至少需 2 點): opt.kp 之值為 1 或為參數物件 ⇒ reject
//  L6 包裝: rsq = rollingCorr(x = 各根之序號 0 … n−1, y = lc, { window: len })² ; 與其平方之差異只在視窗內 y 全相同(rollingCorr 為 NaN)時為 0


let msgArr = 'invalid arr: must have a positive finite value of key in every element'
let msgKey = 'invalid key: must be a non-empty string'
let msgKp = 'invalid opt.kp: must be an object of integers >= 2'
let msgIv = 'invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000'
let COLS = ['rsq']

//refLinFit, 暴力計算(參考解): 依 L1、L2 逐窗以陣列切片與正規方程式計算(不用 w-statistic、不用 src 之任何函數; 以視窗首根為基準相減)
let refLinFit = (cs, len) => {
    let lc = cs.map((c) => Math.log(c))
    let out = []
    for (let i = len - 1; i < lc.length; i++) {
        let y = win(lc, i, len)
        let y0 = y[0]
        let sx = 0
        let sy = 0
        let sxy = 0
        let sxx = 0
        let syy = 0
        y.forEach((v, x) => {
            let yy = v - y0
            sx += x
            sy += yy
            sxy += x * yy
            sxx += x * x
            syy += yy * yy
        })
        let cxy = len * sxy - sx * sy
        let cxx = len * sxx - sx * sx
        let cyy = len * syy - sy * sy
        let flat = y.every((v) => v === y0)
        out.push({
            i,
            rsq: flat ? 0 : Math.max(0, Math.min(1, (cxy * cxy) / (cxx * cyy))),
        })
    }
    return out
}

//toBig, 雙精度之精確整數表示(值 × 2^1074; 次正規數與正規數皆精確)
let dv = new DataView(new ArrayBuffer(8))
let toBig = (x) => {
    dv.setFloat64(0, x)
    let hi = dv.getUint32(0)
    let lo = dv.getUint32(4)
    let sign = hi >>> 31 ? -1n : 1n
    let e = (hi >>> 20) & 0x7ff
    let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo)
    if (e === 0) {
        return sign * m
    }
    m |= 1n << 52n
    return sign * (m << BigInt(e - 1))
}

//exactR2, 以 BigInt 有理數精確計算 R²(輸入之雙精度值視為精確, 參考解), 回傳最接近之雙精度(精度約 1e-40 以下)
let exactR2 = (ys) => {
    let N = BigInt(ys.length)
    let sx = 0n
    let sxx = 0n
    let sy = 0n
    let sxy = 0n
    let syy = 0n
    ys.map(toBig).forEach((v, k) => {
        let K = BigInt(k)
        sx += K
        sxx += K * K
        sy += v
        sxy += K * v
        syy += v * v
    })
    let nSxy = N * sxy - sx * sy
    let nSxx = N * sxx - sx * sx
    let nSyy = N * syy - sy * sy
    if (nSyy === 0n) {
        return 0
    }
    return Number((nSxy * nSxy * 10n ** 40n) / (nSxx * nSyy)) / 1e40
}

//assertSameAsRef, 某期之 vs 與暴力計算逐根相同
let assertSameAsRef = (vs, arr, ref, msg, tol = 1e-11) => {
    assert.strictEqual(vs.length, ref.length, `${msg} 筆數`)
    vs.forEach((v, k) => {
        let e = ref[k]
        assert.strictEqual(v.time, arr[e.i].time, `${msg} 第 ${k} 筆 time`)
        COLS.forEach((c) => {
            assertNear(v[c], e[c], tol, `${msg} 第 ${k} 筆(根 ${e.i}) ${c}`)
        })
    })
}


describe('calcLinFit', function() {

    let arr = mkBars(700, 3)
    let cs = valuesOf(arr, 'Close')

    it('L2 回傳結構: 內建週期表之 period 與 len(同 calcCvd; 7day 為 42 根)、各筆之欄為 time、rsq(無他欄)', async function() {
        let rrs = await calcLinFit(arr, 'Close')
        assertRrsShape(rrs, KP)
        assertFiniteRrs(rrs, COLS, '內建表')
        assert.deepStrictEqual(rrs.map((r) => Object.keys(r)), rrs.map(() => ['period', 'len', 'vs']))
        assert.strictEqual(pickPeriod(rrs, '7day').len, 42)
        //聚合匯出
        assert.strictEqual(wdt.calcLinFit, calcLinFit)
    })

    it('L3 各期自 s0 = len − 1 起算並逐根對齊; n = len − 1 ⇒ []、n = len ⇒ 恰 1 筆(內建表各期與 opt.kp 自訂之期)', async function() {
        let rrs = await calcLinFit(arr, 'Close')
        for (let [period, len] of Object.entries(KP)) {
            assertTimeAlign(pickPeriod(rrs, period).vs, arr, len - 1)
            let r0 = pickPeriod(await calcLinFit(arr.slice(0, len - 1), 'Close'), period)
            assert.deepStrictEqual(r0.vs, [], `${period} n = len − 1`)
            let r1 = pickPeriod(await calcLinFit(arr.slice(0, len), 'Close'), period)
            assert.strictEqual(r1.vs.length, 1, `${period} n = len`)
            assert.strictEqual(r1.vs[0].time, arr[len - 1].time, `${period} n = len 之 time`)
        }
        for (let len of [2, 7, 100]) {
            let opt = { kp: { x: len } }
            assert.deepStrictEqual((await calcLinFit(arr.slice(0, len - 1), 'Close', opt))[0].vs, [], `kp ${len} n = len − 1`)
            let r1 = (await calcLinFit(arr.slice(0, len), 'Close', opt))[0]
            assert.deepStrictEqual(r1.vs.map((v) => v.time), [arr[len - 1].time], `kp ${len} n = len`)
        }
    })

    it('L2 與暴力計算逐根相同(全部 9 期; 隨機、震盪、單調上升、單調下降四組資料)', async function() {
        let sets = { 隨機: arr, 震盪: genOhlc(500), 上升: genUp(400), 下降: genDown(400) }
        for (let [nm, a] of Object.entries(sets)) {
            let rrs = await calcLinFit(a, 'Close')
            let cc = valuesOf(a, 'Close')
            for (let [period, len] of Object.entries(KP)) {
                let ref = refLinFit(cc, len)
                assert.ok(ref.length > 0, `${nm} ${period} 須有輸出`)
                assertSameAsRef(pickPeriod(rrs, period).vs, a, ref, `${nm} ${period}`)
            }
        }
    })

    it('L2 與精確有理數(BigInt)之決定係數相同: 隨機資料與近定值資料(各視窗之對數價格變動僅約 1e-7、位準約 4.6, 未去平均之算法於此失準), 誤差不大於 1e-12', async function() {
        let rnd = mkRand(20261204)
        //近定值: 收盤 = 100 × (1 + 幅度 × 亂數), 幅度 1e-7(對數價格之變動約 1e-7, 位準約 4.6)
        let near = []
        for (let i = 0; i < 400; i++) {
            near.push(100 * (1 + 1e-7 * rnd()))
        }
        let sets = { 隨機: cs, 近定值: near }
        let nChk = 0
        for (let [nm, c] of Object.entries(sets)) {
            let a = ohlcFromCloses(c)
            let lc = c.map((v) => Math.log(v))
            let rrs = await calcLinFit(a, 'Close')
            for (let [period, len] of Object.entries(KP)) {
                let vs = pickPeriod(rrs, period).vs
                for (let k = 0; k < vs.length; k += 7) {
                    let i = len - 1 + k
                    let ex = exactR2(lc.slice(i - len + 1, i + 1))
                    assert.ok(Math.abs(vs[k].rsq - ex) <= 1e-12, `${nm} ${period} 根 ${i}: 實得 ${vs[k].rsq}, 精確值 ${ex}`)
                    nChk++
                }
            }
        }
        assert.ok(nChk > 600, `核對之窗數 ${nChk}`)
        //自測: 精確值對手算例(三點 [0, 0.1, 0.3] 之 R² = 27/28)
        assert.ok(Math.abs(exactR2([0, 0.1, 0.3]) - 27 / 28) < 1e-15)
        assert.strictEqual(exactR2([5, 5, 5, 5]), 0)
    })

    it('L2 手算例: 對數收盤 0、0.1、0.3、0.2 之 len = 3 ⇒ 第 2、3 根手算(rsq = 27/28、rsq = 1/4)', async function() {
        //窗 [0, 0.1, 0.3]: mean(x) = 1, mean(y) = 2/15, Σ(x−mean(x))(y−mean(y)) = 0.3, Σ(x−mean(x))² = 2, Σ(y−mean(y))² = 7/150 ⇒ rsq = 0.09 / (2 × 7/150) = 27/28
        //窗 [0.1, 0.3, 0.2]: mean(y) = 0.2, Σ(x−mean(x))(y−mean(y)) = 0.1, Σ(y−mean(y))² = 0.01 + 0 + 0.01 = 0.02 ⇒ rsq = 0.01 / (2 × 0.02) = 0.25
        let lc = [0, 0.1, 0.3, 0.2]
        let a = ohlcFromCloses(lc.map((x) => Math.exp(x)))
        let r = (await calcLinFit(a, 'Close', { kp: { x: 3 } }))[0]
        assert.deepStrictEqual(r.vs.map((v) => v.time), [a[2].time, a[3].time])
        assertNear(r.vs[0].rsq, 27 / 28, 1e-12, '第 0 筆 rsq')
        assertNear(r.vs[1].rsq, 0.25, 1e-12, '第 1 筆 rsq')
    })

    it('L2 手算例: 完全直線(收盤逐根乘同一公比)⇒ rsq 為 1(上漲、下跌、全部 9 期); 兩點(len = 2)之 rsq 恆為 1; 先降後升之對稱 U 形 ⇒ rsq 為 0', async function() {
        for (let g of [1.01, 0.99, 1.0003, 0.9997, 1.05, 0.5]) {
            let a = mkGeo(300, g)
            let rrs = await calcLinFit(a, 'Close')
            assert.ok(rrs.every((rr) => rr.vs.length > 0), `公比 ${g} 各期須有輸出`)
            rrs.forEach((rr) => {
                rr.vs.forEach((v, k) => {
                    assertNear(v.rsq, 1, 1e-9, `公比 ${g} ${rr.period} 第 ${k} 筆 rsq`)
                    assert.ok(v.rsq <= 1, `公比 ${g} ${rr.period} 第 ${k} 筆 rsq 不大於 1`)
                })
            })
        }
        let a2 = mkBars(100, 5)
        let r2 = (await calcLinFit(a2, 'Close', { kp: { x: 2 } }))[0]
        assert.strictEqual(r2.vs.length, 99)
        r2.vs.forEach((v, k) => {
            assertNear(v.rsq, 1, 1e-12, `len 2 第 ${k} 筆 rsq`)
        })
        //U 形: lc = [0, −0.1, 0] ⇒ Σ(x−mean(x))(y−mean(y)) = 0
        let a3 = ohlcFromCloses([1, Math.exp(-0.1), 1])
        let r3 = (await calcLinFit(a3, 'Close', { kp: { x: 3 } }))[0]
        assert.strictEqual(r3.vs.length, 1)
        assertNear(r3.vs[0].rsq, 0, 1e-12, 'U 形 rsq')
    })

    it('L2 退化: 視窗內收盤全相同 ⇒ rsq 為 0(全程定值之全部期別; 前段隨機後段定值者, 完全落在定值段之窗恰為 0、跨段之窗同暴力計算且非 0)', async function() {
        let rrs = await calcLinFit(genFlat(300), 'Close')
        let nOut = 0
        rrs.forEach((r) => {
            r.vs.forEach((v) => {
                assert.ok(Object.is(v.rsq, 0), `${r.period}`)
                nOut++
            })
        })
        assert.ok(nOut > 1000, `輸出筆數 ${nOut}`)
        //前 60 根隨機漫步、其後 60 根收盤全相同
        let c0 = valuesOf(mkBars(60, 11), 'Close')
        let cc = [...c0, ...new Array(60).fill(c0[59])]
        let a = ohlcFromCloses(cc, { wick: 0 })
        let rr = await calcLinFit(a, 'Close')
        let nFlat = 0
        let nMix = 0
        for (let [period, len] of Object.entries(KP)) {
            let vs = pickPeriod(rr, period).vs
            vs.forEach((v, k) => {
                let i = len - 1 + k
                if (i - len + 1 >= 59) {
                    //視窗之各根皆在定值段(第 59 根起收盤同為 c0[59])
                    assert.ok(Object.is(v.rsq, 0), `${period} 根 ${i}(定值段)`)
                    nFlat++
                }
                else if (i >= 60) {
                    //跨段之窗: 非定值, rsq 不為 0(鑑別: 退化值 0 非他處之結果)
                    assert.ok(v.rsq > 0, `${period} 根 ${i}(跨段)`)
                    nMix++
                }
            })
            assertSameAsRef(vs, a, refLinFit(cc, len), `前隨機後定值 ${period}`)
        }
        assert.ok(nFlat > 100 && nMix > 100, `定值段 ${nFlat}、跨段 ${nMix}`)
    })

    it('L2 退化: 近定值之窗(其中一根僅差 1e-3 ~ 1e-12 量級)⇒ rsq 恆為 0.6(len = 4, y = [0, 0, 0, δ]; 精確解與 δ 之大小無關, 位準 4.6 之上去平均後不失準)', async function() {
        for (let delta of [1e-3, 1e-6, 1e-9, 1e-12]) {
            let c = [100, 100, 100, 100 * Math.exp(delta)]
            let d = Math.log(c[3]) - Math.log(c[0])
            assert.ok(d > 0, `δ ${delta} 須使最後一根之對數收盤高於前三根`)
            let a = ohlcFromCloses(c)
            let r = (await calcLinFit(a, 'Close', { kp: { x: 4 } }))[0]
            assert.strictEqual(r.vs.length, 1)
            assertNear(r.vs[0].rsq, 0.6, 1e-9, `δ ${delta} rsq`)
        }
    })

    it('L2 rsq 之不變性: 收盤乘同一正數(位準改變)⇒ 不變; 收盤取倒數(對數價格變號)⇒ 不變; 視窗時間反轉 ⇒ 不變', async function() {
        let rrs = await calcLinFit(arr, 'Close')
        let flip = async(f) => {
            let a = arr.map((v) => ({ ...v, Close: f(v.Close) }))
            return calcLinFit(a, 'Close')
        }
        let cases = { '乘 1e-8': (v) => v * 1e-8, '乘 7': (v) => v * 7, '乘 1e8': (v) => v * 1e8, '倒數': (v) => 1 / v }
        for (let [nm, f] of Object.entries(cases)) {
            let r2 = await flip(f)
            rrs.forEach((rr, j) => {
                rr.vs.forEach((v, k) => {
                    assertNear(r2[j].vs[k].rsq, v.rsq, 1e-9, `${nm} ${rr.period} 第 ${k} 筆 rsq`)
                })
            })
        }
        //時間反轉: 恰 len 根時只有一筆, 其反轉序列之一筆 rsq 同(逐期)
        for (let [period, len] of Object.entries(KP)) {
            let seg = arr.slice(100, 100 + len)
            let fwd = pickPeriod(await calcLinFit(seg, 'Close'), period).vs[0]
            let rev = seg.map((v, i) => ({ ...v, time: seg[i].time, Close: seg[len - 1 - i].Close }))
            let bwd = pickPeriod(await calcLinFit(rev, 'Close'), period).vs[0]
            assertNear(bwd.rsq, fwd.rsq, 1e-9, `${period} 反轉 rsq`)
        }
    })

    it('L2 各欄之性質與鑑別: rsq 於 [0, 1]、取值多樣; 單調上升或下降之序列 rsq 接近 1; 隨機漫步之 rsq 明顯低於趨勢序列', async function() {
        let rrs = await calcLinFit(arr, 'Close')
        rrs.forEach((r) => {
            let rs = valuesOf(r.vs, 'rsq')
            assert.ok(rs.every((x) => x >= 0 && x <= 1), `${r.period} rsq 範圍`)
            assert.ok(new Set(rs).size > r.vs.length * 0.9, `${r.period} rsq 取值多樣(不同值 ${new Set(rs).size} / ${r.vs.length})`)
            assert.ok(Math.min(...rs) < 0.05 && Math.max(...rs) > 0.9, `${r.period} 隨機資料之 rsq 涵蓋低值與高值`)
        })
        let up = await calcLinFit(genUp(400), 'Close')
        let dn = await calcLinFit(genDown(400), 'Close')
        up.forEach((r) => {
            assert.ok(r.vs.every((v) => v.rsq > 0.98), `上升 ${r.period}`)
        })
        dn.forEach((r) => {
            assert.ok(r.vs.every((v) => v.rsq > 0.99), `下降 ${r.period}`)
        })
        //鑑別: 7day(42 根)之平均 rsq, 隨機漫步遠低於單調上升
        let mean = (x) => x.reduce((a, b) => a + b, 0) / x.length
        let mRand = mean(valuesOf(pickPeriod(rrs, '7day').vs, 'rsq'))
        let mUp = mean(valuesOf(pickPeriod(up, '7day').vs, 'rsq'))
        assert.ok(mUp > 0.99 && mRand < 0.6, `7day 平均 rsq: 上升 ${mUp}、隨機 ${mRand}`)
    })

    it('L6 包裝 w-statistic 之 rollingCorr: rsq = rollingCorr(各根之序號, ln(收), { window: len })² 逐值全等(全部 9 期); NaN(視窗內 y 全相同)者為 0 且只有此一類', async function() {
        let c0 = valuesOf(mkBars(80, 11), 'Close')
        let sets = { 隨機: cs, 前隨機後定值: [...c0, ...new Array(80).fill(c0[79])], 近定值: cs.map((v, i) => 100 * (1 + 1e-7 * ((i * 7919) % 101) / 101)) }
        for (let [nm, c] of Object.entries(sets)) {
            let a = ohlcFromCloses(c)
            let lc = c.map((v) => Math.log(v))
            let xs = lc.map((v, i) => i)
            let rrs = await calcLinFit(a, 'Close')
            let nNaN = 0
            for (let [period, len] of Object.entries(KP)) {
                let cr = rollingCorr(xs, lc, { window: len })
                let vs = pickPeriod(rrs, period).vs
                vs.forEach((v, k) => {
                    let i = len - 1 + k
                    let r = cr[i]
                    if (Number.isNaN(r)) {
                        //rollingCorr 無定義 ⇔ 視窗內 lc 全相同(x 為序號必不全同, lc 皆為有限數)
                        assert.ok(win(lc, i, len).every((u) => u === lc[i]), `${nm} ${period} 根 ${i}: NaN 須為全同視窗`)
                        assert.ok(Object.is(v.rsq, 0), `${nm} ${period} 根 ${i}: NaN ⇒ 0`)
                        nNaN++
                    }
                    else {
                        assert.ok(!win(lc, i, len).every((u) => u === lc[i]), `${nm} ${period} 根 ${i}: 全同視窗須為 NaN`)
                        assert.strictEqual(v.rsq, r * r, `${nm} ${period} 根 ${i}`)
                    }
                })
            }
            if (nm === '前隨機後定值') {
                assert.ok(nNaN > 100, `全同視窗數 ${nNaN}(鑑別: 此組須含全同視窗)`)
            }
        }
    })

    it('L6 opt 之其他鍵不傳入 rollingCorr(opt.window、opt.debug 等不影響窗長與結果)', async function() {
        let base = await calcLinFit(arr, 'Close')
        for (let opt of [{ window: 5 }, { window: '7' }, { debug: true, window: 3 }, { window: 1000 }, { x: [1, 2, 3] }]) {
            assert.deepStrictEqual(await calcLinFit(arr, 'Close', opt), base, `opt ${JSON.stringify(opt)}`)
        }
    })

    it('L1 只用當根以前之資料: 第 t 根之後依根而異地改動, 其前之輸出逐值不變而其後有變; 以第 t 根截斷之輸出同完整序列之前段', async function() {
        await assertCausal((a) => calcLinFit(a, 'Close'), arr, 400, [380, 450, 600], '預設')
        let a2 = mkBars(300, 9)
        await assertCausal((a) => calcLinFit(a, 'Close', { kp: { x: 4, y: 12 } }), a2, 100, [60, 130], '小參數')
    })

    it('L3/L5 opt.kp: 原樣採用(標籤與值、數字字串轉數值)、結果同暴力計算; 非預期之輸入視為未給; 值小於 2 或為參數物件 ⇒ reject', async function() {
        let rrs = await calcLinFit(arr, 'Close', { kp: { a: 4, b: '7', c: 2 }, intervalSec: 86400 })
        assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 4], ['b', 7], ['c', 2]])
        rrs.forEach((r) => {
            assertSameAsRef(r.vs, arr, refLinFit(cs, r.len), `kp ${r.period}`)
        })
        let base = await calcLinFit(arr, 'Close')
        for (let kp of [{}, { a: 0 }, { a: -4 }, { a: 1.5 }, { a: 'abc' }, { a: 5, b: 0 }, 'x', 4, [4], null]) {
            assert.deepStrictEqual(await calcLinFit(arr, 'Close', { kp }), base, `kp ${JSON.stringify(kp)}`)
        }
        for (let kp of [{ a: 1 }, { a: 5, b: 1 }, { a: '1' }, { a: { len: 5 } }, { a: 5, b: { mult: 2 } }]) {
            await assert.rejects(calcLinFit(arr, 'Close', { kp }), (e) => e.message === msgKp, `kp ${JSON.stringify(kp)}`)
        }
    })

    it('L4 opt.intervalSec = 86400: 期別標籤為 3day … 180day, 根數與各值同預設(含 3600、數字字串、14400); 日線之 7 根以 opt.kp 自訂; 無效 ⇒ reject(先於 opt.kp 與資料之檢核)', async function() {
        await assertIntervalSec((a, o) => (o === undefined ? calcLinFit(a, 'Close') : calcLinFit(a, 'Close', o)), arr, 'calcLinFit')
        for (let v of [0, -60, 59, 90, 1.5, 31536060, 'abc', '', NaN, Infinity, true, [], {}]) {
            await assert.rejects(calcLinFit(arr, 'Close', { intervalSec: v }), (e) => e.message === msgIv, `intervalSec ${String(v)}`)
            await assert.rejects(calcLinFit(arr, 'Close', { intervalSec: v, kp: { a: 5 } }), (e) => e.message === msgIv, `intervalSec ${String(v)} 與有效之 opt.kp`)
        }
        let bad = ohlcFromCloses([100, -1, 3])
        await assert.rejects(calcLinFit(bad, 'Close', { intervalSec: 'abc' }), (e) => e.message === msgIv)
        //日線 7 根(標籤 '7day'): 與暴力計算相同
        let r7 = (await calcLinFit(arr, 'Close', { intervalSec: 86400, kp: { '7day': 7 } }))[0]
        assert.deepStrictEqual([r7.period, r7.len], ['7day', 7])
        assertSameAsRef(r7.vs, arr, refLinFit(cs, 7), '日線 7 根')
    })

    it('L4 輸入檢核: key 欄位須為正之有限數(視窗內或視窗外任一根無效皆整批 reject, 不輸出 NaN 亦不略過該窗, 訊息不含輸入值); key 缺欄位 ⇒ reject; [] 為無資料; 非陣列之 arr(null、undefined、{}、字串)reject(先於 key)', async function() {
        for (let bad of [0, -5, NaN, Infinity, -Infinity, '100', null, undefined, true, {}]) {
            //第 0 根、第 10 根(len = 3 ~ 42 之窗皆含或其前後之窗含)與最後一根各一案
            for (let k of [0, 10, 59]) {
                let a = mkBars(60, 2)
                a[k] = { ...a[k], Close: bad }
                await assert.rejects(calcLinFit(a, 'Close'), (e) => e.message === msgArr, `Close ${String(bad)} 於第 ${k} 根`)
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], Close: -987654.321 }
        await assert.rejects(calcLinFit(a1, 'Close'), (e) => e.message === msgArr && !e.message.includes('987654'))
        //key 為非空字串而無該欄位 ⇒ 逐根檢核不過
        await assert.rejects(calcLinFit(mkBars(60, 2), 'Nope'), (e) => e.message === msgArr, `key Nope`)
        //key 非非空字串: 必須參數 ⇒ msgKey(先於 opt.intervalSec 與資料之檢核, 無資料之輸入亦拒)
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        for (let k of [undefined, null, '', 5, true, {}, [], ['Close'], Symbol('s'), () => 'Close', Object('Close'), rv.proxy]) {
            await assert.rejects(calcLinFit(mkBars(60, 2), k), (e) => e.message === msgKey, `key ${labelOf(k)}`)
            await assert.rejects(calcLinFit(mkBars(60, 2), k, { intervalSec: 'abc' }), (e) => e.message === msgKey, `key ${labelOf(k)} 先於 intervalSec`)
            await assert.rejects(calcLinFit([], k), (e) => e.message === msgKey, `key ${labelOf(k)} 無資料`)
            await assert.rejects(calcLinFit(null, k), (e) => e.message === 'invalid arr: must be an array', `arr 之檢核先於 key ${labelOf(k)}`)
        }
        //元素非物件
        await assert.rejects(calcLinFit([null, ...mkBars(60, 2)], 'Close'), (e) => e.message === msgArr)
        let rrs0 = await calcLinFit([], 'Close')
        assert.deepStrictEqual(rrs0.map((r) => [r.period, r.len, r.vs.length]), Object.entries(KP).map(([p, l]) => [p, l, 0]))
        for (let a of [null, undefined, {}, 'abc']) {
            await assert.rejects(calcLinFit(a, 'Close'), (e) => e.message === 'invalid arr: must be an array')
        }
    })

    it('L4 key 決定所讀欄位(讀 Open 之結果同對 Open 序列之暴力計算, 且異於讀 Close); 純函式: 重複呼叫結果一致且不改動輸入', async function() {
        let snap = JSON.stringify(arr)
        let rc = await calcLinFit(arr, 'Close')
        let ro = await calcLinFit(arr, 'Open')
        assert.notDeepStrictEqual(ro, rc)
        let opens = valuesOf(arr, 'Open')
        assertSameAsRef(pickPeriod(ro, '2day').vs, arr, refLinFit(opens, 12), 'Open 2day')
        assert.deepStrictEqual(await calcLinFit(arr, 'Close'), rc)
        assert.strictEqual(JSON.stringify(arr), snap)
    })

    it('L3 暖機根數(README 載明): 內建表之 30day 期(len 180)需 180 根、12hr 期(len 3)需 3 根方有第一筆', async function() {
        let a = mkBars(400, 31)
        for (let [period, need] of [['30day', 180], ['12hr', 3]]) {
            assert.deepStrictEqual(pickPeriod(await calcLinFit(a.slice(0, need - 1), 'Close'), period).vs, [], `${period} n = ${need - 1}`)
            assert.strictEqual(pickPeriod(await calcLinFit(a.slice(0, need), 'Close'), period).vs.length, 1, `${period} n = ${need}`)
        }
    })

    it('L4 opt 各型: undefined、null、{}、Object.create(null) 取預設(opt.intervalSec 之 null、undefined 亦同); 非一般物件 ⇒ reject, 後於 key 之檢核、先於資料之檢核', async function() {
        let base = await calcLinFit(arr, 'Close')
        assert.deepStrictEqual(await calcLinFit(arr, 'Close', undefined), base)
        for (let opt of [null, {}, Object.create(null), { intervalSec: null }, { intervalSec: undefined }, { kp: undefined }]) {
            assert.deepStrictEqual(await calcLinFit(arr, 'Close', opt), base)
        }
        class Foo {}
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        let bads = [['陣列', []], ['數字', 5], ['字串', 'x'], ['布林', false], ['函數', () => {}], ['Map', new Map()], ['類別實例', new Foo()], ['已撤銷之 Proxy', rv.proxy]]
        let msgOpt = 'invalid opt: must be a readable object'
        let bad = ohlcFromCloses([100, -1, 3])
        for (let [nm, opt] of bads) {
            await assert.rejects(calcLinFit(arr, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm}`)
            await assert.rejects(calcLinFit(bad, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm} 先於資料`)
            await assert.rejects(calcLinFit(arr, '', opt), (e) => e.message === msgKey, `opt ${nm} 後於 key`)
        }
    })

    it('L3/L5 期別之邊界: 超過筆數之大根數 ⇒ vs 為 []; 超出安全整數之根數、根數欄無效之參數物件屬非預期之輸入 ⇒ 視為未給(同 resolvePeriods)', async function() {
        let a = mkBars(60, 2)
        for (let len of [61, 1000000, Number.MAX_SAFE_INTEGER]) {
            let rrs = await calcLinFit(a, 'Close', { kp: { x: len } })
            assert.deepStrictEqual(rrs, [{ period: 'x', len, vs: [] }], `len ${len}`)
        }
        let base = await calcLinFit(a, 'Close')
        //整張表先判是否非預期(任一值非正整數即整張視為未給), 通過後才檢各值至少為 2: 故值 1 與 0 並列者不 reject 而用內建表
        for (let kp of [{ x: 2 ** 60 }, { x: Infinity }, { x: { len: 0 } }, { x: { len: -1 } }, { x: 1, y: 0 }, { x: 5, y: 0 }]) {
            assert.deepStrictEqual(await calcLinFit(a, 'Close', { kp }), base)
        }
    })

    it('L3 opt.debug 與 opt.funLog 經週期表之讀取生效: 非預期之 opt.kp 警告一次(固定詞彙、不含標籤與值)、仍用內建表; funLog 拋錯不影響結果', async function() {
        getOptReader.resetWarned() //警告每行程同一鍵只發一次(wsemi), 先清除
        let a = mkBars(60, 2)
        let base = await calcLinFit(a, 'Close')
        let logs = []
        let funLog = (msg, meta) => {
            logs.push({ msg, meta })
        }
        for (let k = 0; k < 2; k++) {
            assert.deepStrictEqual(await calcLinFit(a, 'Close', { kp: { secretLabel: 0 }, debug: true, funLog }), base)
        }
        assert.strictEqual(logs.length, 1)
        assert.deepStrictEqual(logs[0].meta, { fn: 'w-data-trade resolvePeriods', reason: 'invalid', key: 'kp' })
        assert.ok(logs[0].msg.startsWith('[w-data-trade resolvePeriods] invalid opt.kp: '))
        assert.ok(!logs[0].msg.includes('secretLabel'))
        getOptReader.resetWarned()
        let n = 0
        let funThrow = () => {
            n++
            throw new Error('from funLog')
        }
        assert.deepStrictEqual(await calcLinFit(a, 'Close', { kp: { secretLabel: 0 }, debug: true, funLog: funThrow }), base)
        assert.strictEqual(n, 1)
        getOptReader.resetWarned()
    })

    it('L4 非陣列值(數字、布林、空字串、函數、非空字串、Map、物件)一律 reject(排程第 880 項; 原 size 為 0 者回空結果), 同既有 calcMomz', async function() {
        for (let [nm, a] of [['0', 0], ['5', 5], ['true', true], ['NaN', NaN], ['空字串', ''], ['函數', (x) => x], ['非空字串', 'abc'], ['Map', new Map([[1, 2]])], ['物件', { a: 1 }]]) {
            await assert.rejects(calcLinFit(a, 'Close'), (e) => e.message === 'invalid arr: must be an array', nm)
            await assert.rejects(wdt.calcMomz(a, 'Close'), (e) => e.message === 'invalid arr: must be an array', `${nm}: calcMomz 同拒`)
        }
    })

    it('L2 極端量級(收盤自次正規數至 1e300 混雜)⇒ rsq 為 [0, 1] 之有限數且與精確有理數相同', async function() {
        let c = [5e-324, 1e-300, 1, 1e300, 1.7e308, 100, 101, 1e-320, 2e-320, 3e-320, 1e300, 1.0000000001e300, 1.0000000003e300]
        let lc = c.map((v) => Math.log(v))
        let a = ohlcFromCloses(c, { wick: 0 })
        assert.deepStrictEqual(valuesOf(a, 'Close'), c) //前提: 產生器不改動收盤
        let nChk = 0
        for (let len of [2, 3, 4, 7]) {
            let r = (await calcLinFit(a, 'Close', { kp: { x: len } }))[0]
            assert.strictEqual(r.vs.length, c.length - len + 1)
            r.vs.forEach((v, k) => {
                let ex = exactR2(lc.slice(k, k + len))
                assert.ok(v.rsq >= 0 && v.rsq <= 1, `len ${len} 第 ${k} 筆範圍`)
                assert.ok(Math.abs(v.rsq - ex) <= 1e-12, `len ${len} 第 ${k} 筆: 實得 ${v.rsq}, 精確值 ${ex}`)
                nChk++
            })
        }
        assert.strictEqual(nChk, 4 * c.length - (2 + 3 + 4 + 7) + 4)
    })

    it('L2 全同之判定以 y = ln(收) 為準: 收盤相異而對數收盤相同之視窗 ⇒ rsq 為 0(定義值, 非 NaN)', async function() {
        let p = 100
        let q = 100 + 1.4210854715202004e-14 //較 100 大 1 個浮點間距
        assert.ok(p !== q && Math.log(p) === Math.log(q), '前提: 收盤相異而對數收盤相同')
        let r = (await calcLinFit(ohlcFromCloses([p, q, p, q], { wick: 0 }), 'Close', { kp: { x: 4 } }))[0]
        assert.strictEqual(r.vs.length, 1)
        assert.ok(Object.is(r.vs[0].rsq, 0))
    })

    it('L4 輸出皆為有限數值(隨機、震盪、單調上升、單調下降、定值、等比)', async function() {
        let sets = { 隨機: mkBars(500, 17), 震盪: genOhlc(500), 上升: genUp(500), 下降: genDown(500), 定值: genFlat(500), 等比: mkGeo(500, 1.003) }
        for (let [nm, a] of Object.entries(sets)) {
            let rrs = await calcLinFit(a, 'Close')
            assertFiniteRrs(rrs, COLS, nm)
            assert.ok(rrs.every((r) => r.vs.length > 0), `${nm} 各期須有輸出`)
            rrs.forEach((r) => {
                r.vs.forEach((v) => {
                    assert.ok(v.rsq >= 0 && v.rsq <= 1, `${nm} ${r.period} rsq ${v.rsq}`)
                })
            })
        }
    })

})
