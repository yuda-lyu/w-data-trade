import assert from 'assert'
import crypto from 'crypto'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import calcRangeCover from '../src/calcRangeCover.mjs'
import calcBreakAge from '../src/calcBreakAge.mjs'
import calcDonchian from '../src/calcDonchian.mjs'
import periodInfo from '../src/periodInfo.mjs'
import { spanLabelOf } from '../src/resolvePeriods.mjs'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc, genFlat, genUp, genDown } from './unit-setup.mjs'
import { mkBars, mkRand, labelOf, assertFiniteRrs, assertCausal } from './unit-setupFeat.mjs'


//規格來源: src/calcRangeCover.mjs 之 JSDoc(前段各根之高低區間涵蓋當根收盤之比例; 依使用端經確認之兩個版本逐位重現)
//  C1 定義: 前段區間為當根之前 len 根(第 k−len ~ k−1 根, 不含當根); N(k) 為其中滿足 Low[j] <= Close[k] <= High[j](含等於)之根數; coverFrac(k) = N(k) ÷ len
//  C2 輸出之範圍: vs 自輸入索引 len 起逐根連續至最後一根(n − len 筆); n 不大於 len 者為 []; 輸出為 0 ~ 1 之有限數且為(整數 ÷ len)
//  C3 退化與極端: 高低收全同(零寬區間)、全同之 K 線; 單根、筆數不足; len 為 1、len 等於與大於筆數
//  C4 比較之精確性: 只作比較與計數、不作價格之算術, 故與價格之量級及相鄰兩值之相對差(至 1 ulp)無關
//  C5 週期表(值為根數): 內建 { '7day': 42 }; opt.intervalSec 根數不變、標籤換算; opt.kp 直接採用(值為正整數根數; 為參數物件者 reject; 非預期之整張表視為未給)
//  C6 輸入: arr 須為陣列(否則 reject `invalid arr: must be an array`; 空陣列為無資料); High、Low、Close 須為正之有限數且 Low <= Close <= High, 任一根無效即整批 reject; 無其他選項
//  C7 因果: 只用當根與其前之資料


let msgArr = 'invalid arr: must have a positive finite High, Low and Close in every element'
let msgOrd = 'invalid arr: must have Low <= Close <= High in every element'
let msgNotArr = 'invalid arr: must be an array'
let msgKp = 'invalid opt.kp: must be an object of positive integers'
let msgIv = 'invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000'
let msgOpt = 'invalid opt: must be a readable object'

//P14, 日線之 len 14(經確認之設定; 不在內建表)
let P14 = { kp: { '14day': 14 } }

//kpOf, 單一期別之 opt.kp
let kpOf = (len) => ({ kp: { x: len } })

//mkB, 由 [High, Low, Close] 組 K 線(time 為序號字串)
let mkB = (rows) => rows.map(([h, l, c], i) => ({ time: `t${String(i).padStart(4, '0')}`, High: h, Low: l, Close: c }))

//f64 與 u64, 同一塊記憶體之兩種視圖, 供取相鄰浮點數(僅用於正數)
let f64 = new Float64Array(1)
let u64 = new BigUint64Array(f64.buffer)
let nextUp = (x) => {
    f64[0] = x
    u64[0] += 1n
    return f64[0]
}
let nextDown = (x) => {
    f64[0] = x
    u64[0] -= 1n
    return f64[0]
}
let upBy = (x, k) => {
    let y = x
    for (let i = 0; i < k; i++) {
        y = nextUp(y)
    }
    return y
}

//refCover, 參考解之一(依 C1 之定義式逐根計, 不與實作共用迴圈): 前 len 根以 slice 取出, 以 filter 計「涵蓋當根收盤」者; t 小於 len 者為 NaN
let refCover = (arr, len) => {
    return arr.map((b, t) => {
        if (t < len) {
            return NaN
        }
        let w = arr.slice(t - len, t)
        return w.filter((x) => x.Low <= b.Close && b.Close <= x.High).length / len
    })
}

//refCover2, 參考解之二(補集之寫法, 與定義式之邏輯不同): 涵蓋 = len − (High 低於收盤之根數) − (Low 高於收盤之根數); 兩類不相交(因 Low <= High), 故與定義式相等
let refCover2 = (arr, len) => {
    return arr.map((b, t) => {
        if (t < len) {
            return NaN
        }
        let w = arr.slice(t - len, t)
        let below = w.reduce((a, x) => a + (x.High < b.Close ? 1 : 0), 0)
        let above = w.reduce((a, x) => a + (x.Low > b.Close ? 1 : 0), 0)
        return (len - below - above) / len
    })
}

//assertSameAsRef, 某期之 vs 與參考解逐位置相同(NaN 之位置即 vs 無值之位置; vs 須自索引 len 起連續至最後一根, time 對位)
let assertSameAsRef = (vs, arr, ref, len, msg) => {
    let n = arr.length
    assert.strictEqual(ref.length, n)
    let idx = new Map(arr.map((b, i) => [b.time, i]))
    assert.strictEqual(idx.size, n, `${msg} 前提: 輸入之 time 相異`)
    let got = new Array(n).fill(NaN)
    vs.forEach((v, k) => {
        let i = idx.get(v.time)
        assert.ok(i !== undefined, `${msg} 第 ${k} 筆 time 不在輸入內`)
        assert.ok(Number.isNaN(got[i]), `${msg} 第 ${k} 筆 time 重複`)
        got[i] = v.coverFrac
    })
    for (let i = 0; i < n; i++) {
        assert.ok(Object.is(got[i], ref[i]), `${msg} 位置 ${i}: 實得 ${got[i]} 應為 ${ref[i]}`)
    }
    assert.strictEqual(vs.length, Math.max(0, n - len), `${msg} 筆數(自索引 len 起連續)`)
    vs.forEach((v, k) => {
        assert.strictEqual(v.time, arr[len + k].time, `${msg} 第 ${k} 筆 time 對位`)
    })
}

//vsOf, 單一期別(kpOf)之 vs
let vsOf = async(arr, len) => (await calcRangeCover(arr, 'Close', kpOf(len)))[0].vs

//valsOf, 某期 vs 之 coverFrac 序列
let valsOf = (vs) => vs.map((v) => v.coverFrac)

//snapBars, 快照用之確定性資料(只用四則運算、Math.floor、Math.max、Math.min 與整數線性同餘亂數, 不用超越函數; 與產生快照之腳本逐字相同): 隨機漫步, 分段切換低波動與高波動、向上與向下之漂移, 另有凍結段(與前一根逐值相同)
let snapBars = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    let left = 0
    let vol = 0.01
    let drift = 0
    let freeze = false
    for (let i = 0; i < n; i++) {
        if (left <= 0) {
            let r = rnd()
            freeze = r >= 0.85
            left = freeze ? 100 + Math.floor(rnd() * 700) : 20 + Math.floor(rnd() * 100)
            vol = r < 0.45 ? 0.002 : 0.02
            drift = r < 0.2 ? 0.004 : (r < 0.45 ? -0.004 : 0)
        }
        left--
        if (freeze && arr.length > 0) {
            //凍結段: 與前一根逐值相同
            let p = arr[arr.length - 1]
            arr.push({ time: `t${i}`, High: p.High, Low: p.Low, Close: p.Close })
            continue
        }
        let z = rnd() + rnd() + rnd() + rnd() - 2
        let cl = c * (1 + z * vol + drift)
        let hi = Math.max(c, cl) * (1 + rnd() * vol * 0.8)
        let lo = Math.min(c, cl) * (1 - rnd() * vol * 0.8)
        arr.push({ time: `t${i}`, High: hi, Low: lo, Close: cl })
        c = cl
    }
    return arr
}

//mkTied, 整數格點之資料: 高低收皆為整數且變動小, 故收盤常恰等於某根之 High 或 Low(鑑別含等於)
let mkTied = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        c = Math.max(5, Math.min(195, c + Math.floor(rnd() * 5) - 2))
        arr.push({ time: `t${i}`, High: c + Math.floor(rnd() * 3), Low: c - Math.floor(rnd() * 3), Close: c })
    }
    return arr
}

//mkLine, 高低收全同之整數隨機漫步(每根無影線, 區間之寬度為 0; 常重複前一根之值)
let mkLine = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        c += Math.floor(rnd() * 3) - 1
        arr.push({ time: `t${i}`, High: c, Low: c, Close: c })
    }
    return arr
}

//mkUlp, 以基準值之相鄰浮點數(1 ulp)為單位之隨機漫步: 價格 = base + k × ulp(base)(base 與其右側數個 ulp 同一個二進位區間, 乘加皆精確), 高低收之差皆為 ulp 之整數倍
let mkUlp = (n, seed, base) => {
    let u = nextUp(base) - base
    let rnd = mkRand(seed)
    let k = 0
    let arr = []
    for (let i = 0; i < n; i++) {
        k += Math.floor(rnd() * 5) - 2
        let ch = Math.floor(rnd() * 3)
        let cl = Math.floor(rnd() * 3)
        let c = base + k * u
        arr.push({ time: `t${i}`, High: base + (k + ch) * u, Low: base + (k - cl) * u, Close: c })
    }
    return arr
}

//mkFuzz, 隨機之 K 線(合 Low <= Close <= High, 整數格點使收盤常恰等於他根之 High 或 Low; 影線寬度含 0)
let mkFuzz = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 50
    for (let i = 0; i < n; i++) {
        c = Math.max(5, Math.min(97, c + Math.floor(rnd() * 7) - 3))
        arr.push({ time: `t${i}`, High: c + Math.floor(rnd() * 4), Low: c - Math.floor(rnd() * 4), Close: c })
    }
    return arr
}

//SNAPS, 逐位對拍快照: 以使用端經確認之兩個成品(4 小時線之窗 42 與日線之窗 14, 其窗之常數改為各組之值, 其餘逐字不變; 兩個成品於各組之輸出逐位相同)於各產生器所產之輸出(t 小於窗者為 NaN), 取各根之值(無值以 n、其餘為 String(值))以逗號串接之 sha256; 快照不得以現行程式碼重產
let SNAPS = [
    { gen: 'snap', len: 42, n: 3000, seed: 2, nVal: 2958, first: 42, nZero: 579, nOne: 1408, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'ec55d6f6c13cce208275e2943778935eb81ddc5d37cd2cb4d4c9815cbb017446' },
    { gen: 'snap', len: 14, n: 3000, seed: 2, nVal: 2986, first: 14, nZero: 670, nOne: 1492, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '25ba553892d9e7fe90181c4cb73478701853ca050979121155e4e48e639a20b9' },
    { gen: 'snap', len: 1, n: 1000, seed: 3, nVal: 999, first: 1, nZero: 464, nOne: 535, head: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'cdf22b9bd8519251b50542ff06b54eb35fda26d0b22db7fbac9231c5009eeb43' },
    { gen: 'snap', len: 3, n: 1200, seed: 4, nVal: 1197, first: 3, nZero: 118, nOne: 974, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '30e88f63022bf2d4a273670ea56e4774591c70a764e7e1b7d47e1c6d78d66eae' },
    { gen: 'snap', len: 84, n: 3000, seed: 6, nVal: 2916, first: 84, nZero: 426, nOne: 1823, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'bca844429010b3a11d085daf0656900078fdc2e3d22f7c4a7d94b2f8cd84f9e8' },
    { gen: 'tied', len: 7, n: 1500, seed: 4, nVal: 1493, first: 7, nZero: 139, nOne: 24, head: [0.42857142857142855, 0.5714285714285714, 0.2857142857142857, 0.2857142857142857, 0, 0.2857142857142857, 0.42857142857142855, 0.42857142857142855, 0.42857142857142855, 0.42857142857142855, 0.42857142857142855, 0.5714285714285714], sha: 'e6e06bad38656e6ed360dcca01a0148583cbf0edc65e15f7b7010a1a1f1bfce6' },
    { gen: 'tied', len: 2, n: 1500, seed: 9, nVal: 1498, first: 2, nZero: 336, nOne: 488, head: [0.5, 0, 0.5, 1, 0, 1, 1, 1, 0.5, 0, 1, 0.5], sha: 'b9ff2d15e89a27e8b36f7d9b9224cbb54e399f01dd6195a1006f6074e0fcdcbc' },
    { gen: 'tied', len: 42, n: 2500, seed: 10, nVal: 2458, first: 42, nZero: 89, nOne: 0, head: [0.19047619047619047, 0.21428571428571427, 0.21428571428571427, 0.2619047619047619, 0.2857142857142857, 0.30952380952380953, 0.23809523809523808, 0.09523809523809523, 0.023809523809523808, 0.023809523809523808, 0.023809523809523808, 0.09523809523809523], sha: '8662cfc0e67cb5580e528414c66854db9a589ae73b582527e84ad5c6fe845b98' },
    { gen: 'line', len: 5, n: 1500, seed: 8, nVal: 1495, first: 5, nZero: 470, nOne: 8, head: [0.4, 0, 0, 0.2, 0.2, 0.4, 0, 0.2, 0.4, 0.4, 0.6, 0.2], sha: '4b1eee9c8f65bc9d189c5dca6e903ec6b63835dea44a04ce2e60df7262842cba' },
    { gen: 'line', len: 1, n: 1500, seed: 12, nVal: 1499, first: 1, nZero: 1022, nOne: 477, head: [1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1], sha: '25ba37f4813f1bdd99f645dd26087c8b8ba83fdb0067578028fcf48496026836' },
]
let GENS = { snap: snapBars, tied: mkTied, line: mkLine }

//SETS, 資料集(見「資料集之鑑別力」)
let SETS = {
    隨機: mkBars(500, 3),
    低波動: mkBars(500, 11, { vol: 0.003 }),
    震盪: genOhlc(400),
    上升: genUp(200),
    下降: genDown(200),
    整數格點: mkTied(600, 5),
    單線: mkLine(500, 7),
    快照式: snapBars(900, 3),
}
let LENS = [1, 2, 3, 5, 7, 14, 42]


describe('calcRangeCover', function() {

    let arr = mkBars(700, 3)

    it('資料集之鑑別力(前提): 隨機、低波動、整數格點、快照式之值含 0、1 與中間值; 整數格點有收盤恰等於某根 High 與 Low 者(含等於之案); 上升與下降全為 0; 單線(零寬區間)有 0 與非 0', async function() {
        for (let nm of ['隨機', '低波動', '整數格點', '快照式']) {
            let v = valsOf(await vsOf(SETS[nm], 3))
            assert.ok(v.some((x) => x === 0) && v.some((x) => x === 1) && v.some((x) => x > 0 && x < 1), `${nm}: 須含 0、1 與中間值`)
        }
        for (let nm of ['上升', '下降']) {
            for (let len of [1, 7, 42]) {
                assert.ok(valsOf(await vsOf(SETS[nm], len)).every((x) => x === 0), `${nm} len ${len}`)
            }
        }
        let line = valsOf(await vsOf(SETS.單線, 3))
        assert.ok(line.some((x) => x === 0) && line.some((x) => x > 0))
        //整數格點: 收盤恰等於前段某根之 High 與恰等於某根之 Low
        let a = SETS.整數格點
        let eqHi = 0
        let eqLo = 0
        for (let t = 7; t < a.length; t++) {
            for (let j = t - 7; j < t; j++) {
                if (a[j].High === a[t].Close) {
                    eqHi++
                }
                if (a[j].Low === a[t].Close) {
                    eqLo++
                }
            }
        }
        assert.ok(eqHi > 100 && eqLo > 100, `恰等於 High ${eqHi}、恰等於 Low ${eqLo}`)
        //凍結段(逐值相同之 K 線)使快照式有大量 1
        assert.ok(valsOf(await vsOf(SETS.快照式, 7)).filter((x) => x === 1).length > 100)
    })

    it('C5 回傳結構: 內建週期表只有 7day(42 根)、各期之鍵為 period、len、vs, 各筆之欄為 time、coverFrac(無他欄); 內建值同參考解; 筆數 n − 42; 聚合匯出', async function() {
        let rrs = await calcRangeCover(arr, 'Close')
        assert.strictEqual(rrs.length, 1)
        assert.deepStrictEqual(Object.keys(rrs[0]), ['period', 'len', 'vs'])
        assert.strictEqual(rrs[0].period, '7day')
        assert.strictEqual(rrs[0].len, 42)
        assert.strictEqual(rrs[0].vs.length, 700 - 42)
        assertFiniteRrs(rrs, ['coverFrac'], '內建表')
        assertSameAsRef(rrs[0].vs, arr, refCover(arr, 42), 42, '內建表之值同窗 42 之參考解')
        assert.deepStrictEqual(rrs[0].vs, (await calcRangeCover(arr, 'Close', kpOf(42)))[0].vs)
        assert.strictEqual(wdt.calcRangeCover, calcRangeCover)
        assert.strictEqual(typeof calcRangeCover(arr, 'Close').then, 'function')
        assert.deepStrictEqual(periodInfo('7day'), { period: '7day', bars: 42, spanSec: 42 * 14400 })
    })

    it('C1 手算例(JSDoc 之例): 7 根、len 2 ⇒ 5 筆 1、0、0.5、0.5、1(第 7 根收盤 10.5 恰等於第 5 根之 Low 10.5 仍計入涵蓋; 第 4 根收盤 11.5 高於前二根之 High 而為 0)', async function() {
        let a = [
            { time: '2020-01-01T00:00:00', High: 10, Low: 8, Close: 9 },
            { time: '2020-01-02T00:00:00', High: 11, Low: 9, Close: 10 },
            { time: '2020-01-03T00:00:00', High: 10.5, Low: 8.5, Close: 10 },
            { time: '2020-01-04T00:00:00', High: 12, Low: 10, Close: 11.5 },
            { time: '2020-01-05T00:00:00', High: 12, Low: 10.5, Close: 11 },
            { time: '2020-01-06T00:00:00', High: 11.5, Low: 10.2, Close: 10.3 },
            { time: '2020-01-07T00:00:00', High: 10.6, Low: 10, Close: 10.5 },
        ]
        let rs = await calcRangeCover(a, 'Close', { kp: { '2day': 2 } })
        assert.deepStrictEqual(rs[0], {
            period: '2day',
            len: 2,
            vs: [
                { time: '2020-01-03T00:00:00', coverFrac: 1 },
                { time: '2020-01-04T00:00:00', coverFrac: 0 },
                { time: '2020-01-05T00:00:00', coverFrac: 0.5 },
                { time: '2020-01-06T00:00:00', coverFrac: 0.5 },
                { time: '2020-01-07T00:00:00', coverFrac: 1 },
            ],
        })
        //len 3: 第 4 根(0-based 3)窗 [0, 2]: 收盤 11.5, 三根之 High 為 10、11、10.5 皆低於 ⇒ 0; 第 5 根窗 [1, 3]: 收盤 11, 第 1 根 [9, 11] 含(等於 High)、第 2 根 [8.5, 10.5] 不含、第 3 根 [10, 12] 含 ⇒ 2/3
        assert.deepStrictEqual(valsOf(await vsOf(a, 3)), [0, 2 / 3, 2 / 3, 1])
    })

    it('C1 窗之邊界: 前段區間 = 當根之前 len 根([k−len, k−1]): 含第 k−len 根、不含第 k−len−1 根、不含當根、不含其後之根; 標記根(唯一涵蓋當根收盤者)置於各位置逐一對照', async function() {
        //基準根 [High 10, Low 9, Close 9.5] 不涵蓋 20; 當根(第 k 根)[High 21, Low 19, Close 20](其自身涵蓋 20, 但不在窗內); 標記根 [High 25, Low 15, Close 20] 涵蓋 20
        for (let len of [1, 2, 3, 5, 14]) {
            let n = len + 6
            for (let k = len; k < n - 2; k++) {
                let tk = `t${String(k).padStart(4, '0')}`
                let at = async(rows) => (await vsOf(mkB(rows), len)).find((v) => v.time === tk).coverFrac
                let mk = (j) => {
                    let rows = Array.from({ length: n }, () => [10, 9, 9.5])
                    rows[k] = [21, 19, 20]
                    if (j !== null) {
                        rows[j] = [25, 15, 20]
                    }
                    return rows
                }
                assert.strictEqual(await at(mk(null)), 0, `len ${len} k ${k}: 無標記根 ⇒ 0(當根自身不計)`)
                assert.strictEqual(await at(mk(k - len)), 1 / len, `len ${len} k ${k}: 標記根於第 k−len 根(窗之第一根)須計入`)
                assert.strictEqual(await at(mk(k - 1)), 1 / len, `len ${len} k ${k}: 標記根於第 k−1 根(窗之最後一根)須計入`)
                if (k - len - 1 >= 0) {
                    assert.strictEqual(await at(mk(k - len - 1)), 0, `len ${len} k ${k}: 標記根於第 k−len−1 根已出窗, 不得計入`)
                }
                assert.strictEqual(await at(mk(k + 1)), 0, `len ${len} k ${k}: 標記根於其後(未來), 不得計入`)
                //窗內每一根皆為標記根 ⇒ 1
                let all = mk(null)
                for (let j = k - len; j < k; j++) {
                    all[j] = [25, 15, 20]
                }
                assert.strictEqual(await at(all), 1, `len ${len} k ${k}: 窗內全為標記根 ⇒ 1`)
            }
        }
    })

    it('C2 起算: 第一筆為輸入索引 len(其前之根無完整之前段); n = len ⇒ []; n = len − 1 ⇒ []; n = len + 1 ⇒ 恰 1 筆(索引 len); 筆數 = n − len', async function() {
        for (let len of [1, 2, 5, 14, 42, 84]) {
            let rows = []
            for (let i = 0; i < len; i++) {
                rows.push([100, 90, 95])
            }
            assert.deepStrictEqual(await vsOf(mkB(rows), len), [], `len ${len} n = len ⇒ []`)
            assert.deepStrictEqual(await vsOf(mkB(rows.slice(0, Math.max(0, len - 1))), len), [], `len ${len} n = len − 1 ⇒ []`)
            let t = `t${String(len).padStart(4, '0')}`
            assert.deepStrictEqual(await vsOf(mkB([...rows, [150, 90, 150]]), len), [{ time: t, coverFrac: 0 }], `len ${len} n = len + 1 且不涵蓋`)
            assert.deepStrictEqual(await vsOf(mkB([...rows, [100, 90, 95]]), len), [{ time: t, coverFrac: 1 }], `len ${len} n = len + 1 且涵蓋`)
        }
        for (let [nm, a] of Object.entries(SETS)) {
            for (let len of [3, 14]) {
                let vs = await vsOf(a, len)
                assert.strictEqual(vs.length, a.length - len, `${nm} len ${len}`)
                assert.strictEqual(vs[0].time, a[len].time)
                assert.strictEqual(vs[vs.length - 1].time, a[a.length - 1].time)
            }
        }
    })

    it('C1/C2 與獨立參考解逐位置相同(兩種寫法: 定義式之 slice + filter、補集式之 len − 低於 − 高於): 8 組資料 × len 7 種 = 56 格', async function() {
        let nCells = 0
        let nVals = 0
        for (let [nm, a] of Object.entries(SETS)) {
            for (let len of LENS) {
                let vs = await vsOf(a, len)
                let r1 = refCover(a, len)
                let r2 = refCover2(a, len)
                assert.deepStrictEqual(r2.map((x) => (Number.isNaN(x) ? 'n' : x)), r1.map((x) => (Number.isNaN(x) ? 'n' : x)), `${nm} len ${len} 前提: 兩個參考解相同`)
                assertSameAsRef(vs, a, r1, len, `${nm} len ${len}`)
                nCells++
                nVals += vs.length
            }
        }
        assert.strictEqual(nCells, 56)
        assert.ok(nVals > 18000, `比對之筆數 ${nVals}`)
    })

    it('C1/C2 隨機之 K 線對拍(整數格點、影線寬度含 0): 600 案(n 0 ~ 119、len 1 ~ 30)與兩個參考解逐位置相同', async function() {
        let rnd = mkRand(2026)
        let nVals = 0
        let nLenGeN = 0
        for (let s = 0; s < 600; s++) {
            let n = Math.floor(rnd() * 120)
            let len = 1 + Math.floor(rnd() * 30)
            let a = mkFuzz(n, 1000 + s)
            let vs = await vsOf(a, len)
            let r1 = refCover(a, len)
            assertSameAsRef(vs, a, r1, len, `案 ${s} n ${n} len ${len}`)
            assert.deepStrictEqual(r1.map((x) => (Number.isNaN(x) ? 'n' : x)), refCover2(a, len).map((x) => (Number.isNaN(x) ? 'n' : x)), `案 ${s} 參考解之二`)
            nVals += vs.length
            if (len >= n) {
                nLenGeN++
            }
        }
        assert.ok(nVals > 20000, `比對之筆數 ${nVals}`)
        assert.ok(nLenGeN > 20, `len 不小於 n 之案 ${nLenGeN}`)
    })

    it('C4 對抗①大偏移而小變異: 價格 5e-324(非正規數)、1e-9、100、1e12、1e15、1e300 附近, 區間之邊界與收盤相差僅 1 ulp ⇒ 含等於者計入、差 1 ulp 者不計(比較只看大小、不受量級與相對差影響)', async function() {
        for (let base of [5e-324, 1e-9, 100, 1e12, 1e15, 1e300]) {
            let u = (k) => upBy(base, k)
            //前三根(len 3): 區間 [u0, u2]、[u1, u3]、[u2, u4]; 當根之收盤 c 之涵蓋根數
            let mk = (c) => mkB([
                [u(2), u(0), u(1)],
                [u(3), u(1), u(2)],
                [u(4), u(2), u(3)],
                [Math.max(c, u(4)), Math.min(c, u(0)), c],
            ])
            let at = async(c) => (await vsOf(mk(c), 3))[0].coverFrac
            assert.strictEqual(await at(u(5)), 0, `base ${base}: u5 高於全部之 High(最高 u4)1 ulp ⇒ 0`)
            assert.strictEqual(await at(u(4)), 1 / 3, `base ${base}: u4 恰等於第三根之 High ⇒ 僅其涵蓋`)
            assert.strictEqual(await at(u(3)), 2 / 3, `base ${base}: u3 ⇒ 第二、三根`)
            assert.strictEqual(await at(u(2)), 1, `base ${base}: u2 恰為第一根之 High 與第三根之 Low ⇒ 三根皆涵蓋`)
            assert.strictEqual(await at(u(1)), 2 / 3, `base ${base}: u1 ⇒ 第一、二根(恰等於第二根之 Low)`)
            assert.strictEqual(await at(u(0)), 1 / 3, `base ${base}: u0 恰等於第一根之 Low ⇒ 僅其涵蓋`)
            if (nextDown(base) > 0) {
                assert.strictEqual(await at(nextDown(base)), 0, `base ${base}: 低於全部之 Low 1 ulp ⇒ 0`)
            }
        }
        //大偏移 + 小變異之隨機漫步(價格 = base + k × 1 ulp): 與兩個參考解逐位置相同
        for (let base of [1e12, 1e-9, 100, 1e15]) {
            let a = mkUlp(400, 4, base)
            for (let len of [1, 3, 14]) {
                let vs = await vsOf(a, len)
                assertSameAsRef(vs, a, refCover(a, len), len, `ulp 漫步 base ${base} len ${len}`)
                let v = valsOf(vs)
                assert.ok(v.some((x) => x === 0) && v.some((x) => x > 0), `base ${base} len ${len} 前提: 有 0 與非 0`)
            }
        }
        //以 2 之冪等比縮放(精確)輸出不變
        let p = SETS.隨機
        let base = valsOf(await vsOf(p, 7))
        for (let s of [2 ** -40, 2 ** 40, 1]) {
            let q = p.map((b) => ({ ...b, High: b.High * s, Low: b.Low * s, Close: b.Close * s }))
            assert.deepStrictEqual(valsOf(await vsOf(q, 7)), base, `縮放 ${s}`)
        }
        //整數格點之資料以大常數鏡射(M − x, 精確): 區間之成員關係不變 ⇒ 輸出不變
        let g = SETS.整數格點
        let M = 1e6
        let mir = g.map((b) => ({ ...b, High: M - b.Low, Low: M - b.High, Close: M - b.Close }))
        for (let len of [2, 7, 14]) {
            assert.deepStrictEqual(valsOf(await vsOf(mir, len)), valsOf(await vsOf(g, len)), `鏡射 len ${len}`)
        }
    })

    it('C3 對抗②退化之輸入: 全同之 K 線(寬窄皆然)⇒ 全為 1; 零寬區間(High = Low = Close)之常數序列 ⇒ 全為 1; 相鄰兩段常數(零寬)⇒ 依段之長度; 高低收全同之隨機漫步; 單根、兩根、筆數不足、空陣列', async function() {
        //全同: genFlat(High = Low = Close = 100)、逐根相同之寬窄 K 線、零寬之 [100, 100, 100]、收盤在區間之上緣或下緣之全同 K 線
        for (let a of [genFlat(300), mkB(Array.from({ length: 300 }, () => [101, 99, 100])), mkB(Array.from({ length: 300 }, () => [100, 100, 100])), mkB(Array.from({ length: 300 }, () => [101, 99, 101])), mkB(Array.from({ length: 300 }, () => [101, 99, 99]))]) {
            for (let len of [1, 2, 7, 42, 299]) {
                let vs = await vsOf(a, len)
                assert.strictEqual(vs.length, 300 - len, `全同 len ${len}`)
                assert.ok(vs.every((v) => v.coverFrac === 1), `全同 len ${len}: 全為 1`)
            }
        }
        //兩段常數之零寬 K 線: 前 10 根為 100、其後 10 根為 200; len 4: 第 4 ~ 9 根(窗內全為 100)為 1; 第 10 根(窗內全為 100 而收盤 200)為 0; 第 11 ~ 13 根之窗含 1 ~ 3 根 200 ⇒ 1/4、2/4、3/4; 第 14 根起窗內全為 200 ⇒ 1
        let step = mkB([...Array.from({ length: 10 }, () => [100, 100, 100]), ...Array.from({ length: 10 }, () => [200, 200, 200])])
        assert.deepStrictEqual(valsOf(await vsOf(step, 4)), [1, 1, 1, 1, 1, 1, 0, 0.25, 0.5, 0.75, 1, 1, 1, 1, 1, 1])
        //高低收全同之隨機漫步(每根無影線): 與參考解逐位置相同, 且有 0 與非 0
        let line = SETS.單線
        for (let len of [1, 3, 14]) {
            let vs = await vsOf(line, len)
            assertSameAsRef(vs, line, refCover(line, len), len, `單線 len ${len}`)
            assert.ok(vs.length > 400 && vs.some((v) => v.coverFrac === 0) && vs.some((v) => v.coverFrac > 0), `單線 len ${len}`)
        }
        //單根、兩根、筆數不足、空陣列
        let one = mkB([[100, 90, 95]])
        for (let len of [1, 2, 42]) {
            assert.deepStrictEqual(await vsOf(one, len), [], `單根 len ${len}`)
            assert.deepStrictEqual(await vsOf(mkB([[100, 90, 95], [200, 90, 200]]), len), len === 1 ? [{ time: 't0001', coverFrac: 0 }] : [], `兩根 len ${len}`)
            assert.deepStrictEqual(await vsOf([], len), [], `空陣列 len ${len}`)
        }
    })

    it('C3 對抗③參數之極端: len 1(窗為前一根)、len = n − 1(恰 1 筆)、len = n 與 len > n(皆 [])、len 大於一般(2000、5999)、len 為安全整數之上限; 數字字串之 len 同數值', async function() {
        let a = SETS.快照式
        //len 1: 逐根手算(窗為前一根)
        let r1 = await vsOf(a, 1)
        let manual = []
        for (let i = 1; i < a.length; i++) {
            manual.push(a[i - 1].Low <= a[i].Close && a[i].Close <= a[i - 1].High ? 1 : 0)
        }
        assert.deepStrictEqual(valsOf(r1), manual, 'len 1 逐根手算(窗為前一根)')
        assertSameAsRef(r1, a, refCover(a, 1), 1, 'len 1')
        //len = n − 1: 恰 1 筆
        let r2 = await vsOf(a, a.length - 1)
        assert.strictEqual(r2.length, 1)
        assertSameAsRef(r2, a, refCover(a, a.length - 1), a.length - 1, 'len n − 1')
        assert.deepStrictEqual(await vsOf(a, a.length), [], 'len = n ⇒ []')
        assert.deepStrictEqual(await vsOf(a, a.length + 1), [], 'len = n + 1 ⇒ []')
        assert.deepStrictEqual(await vsOf(a, 99999), [], 'len > n ⇒ []')
        for (let len of [Number.MAX_SAFE_INTEGER, '9007199254740991']) {
            assert.deepStrictEqual(await vsOf(a, len), [], `len ${len} ⇒ []`)
            assert.strictEqual((await calcRangeCover(a, 'Close', kpOf(len)))[0].len, Number.MAX_SAFE_INTEGER)
        }
        //len 大於一般
        let big = snapBars(6000, 9)
        assertSameAsRef(await vsOf(big, 2000), big, refCover(big, 2000), 2000, 'len 2000')
        assertSameAsRef(await vsOf(big, 5999), big, refCover(big, 5999), 5999, 'len 5999(n − 1)')
        assert.deepStrictEqual(await vsOf(big, 6000), [], 'len = n ⇒ []')
        //數字字串之 len(轉為數值)
        for (let s of ['7', ' 7 ', '+7']) {
            let r = await calcRangeCover(a, 'Close', kpOf(s))
            assert.strictEqual(r[0].len, 7, `len ${JSON.stringify(s)}`)
            assert.deepStrictEqual(r[0].vs, await vsOf(a, 7), `len ${JSON.stringify(s)}`)
        }
    })

    it('C1 與 calcBreakAge、calcDonchian 之關係: 當根收盤突破前段極值(breakAge 為 0)者 coverFrac 必為 0, 反之不成立(收盤落在各根高低區間之間隙)', async function() {
        let nBrk = 0
        let nGap = 0
        for (let nm of ['隨機', '整數格點', '快照式', '震盪']) {
            let a = SETS[nm]
            for (let len of [2, 3, 7, 14]) {
                let cv = await vsOf(a, len)
                let ba = (await calcBreakAge(a, 'Close', { kp: { x: { len, cap: 1000 } } }))[0].vs
                let m = new Map(ba.map((v) => [v.time, v.breakAge]))
                cv.forEach((v) => {
                    let b = m.get(v.time)
                    if (b === 0) {
                        nBrk++
                        assert.strictEqual(v.coverFrac, 0, `${nm} len ${len} ${v.time}: 突破者 coverFrac 必為 0`)
                    }
                    else if (b !== undefined && v.coverFrac === 0) {
                        nGap++
                    }
                    if (v.coverFrac > 0 && b !== undefined) {
                        assert.ok(b > 0, `${nm} len ${len} ${v.time}: coverFrac 大於 0 者不得為突破`)
                    }
                })
            }
        }
        assert.ok(nBrk > 500, `突破之根數 ${nBrk}`)
        assert.ok(nGap > 0, `前提: 須有「不突破而 coverFrac 為 0」之案(間隙) ${nGap}`)
        //上述「突破 ⇒ 0」限 'hl'(前段之最高 High 與最低 Low); 'close' 之突破只高於前段各收盤, 仍可落在前段之影線內: 前根高低 [1, 10]、收 3, 當根收 4 ⇒ breakAge 0 而 coverFrac 1
        let wick = [{ time: 't0', High: 10, Low: 1, Close: 3 }, { time: 't1', High: 5, Low: 3, Close: 4 }]
        let wb = (await calcBreakAge(wick, 'Close', { kp: { x: { len: 1, cap: 10 } }, rangeSrc: 'close' }))[0].vs
        assert.deepStrictEqual(wb, [{ time: 't1', breakAge: 0 }])
        assert.deepStrictEqual(await vsOf(wick, 1), [{ time: 't1', coverFrac: 1 }])
        assert.deepStrictEqual((await calcBreakAge(wick, 'Close', { kp: { x: { len: 1, cap: 10 } } }))[0].vs, [], `'hl' 於此不突破`)
        //與 calcDonchian(opt.excludeCurrent 為 true)之同窗: coverFrac 大於 0 ⇒ 收盤位於前段最低與最高之間(dcPctB 於 0 ~ 1, 含端點)
        let a = SETS.隨機
        for (let len of [3, 7, 14]) {
            let dc = (await calcDonchian(a, 'Close', { excludeCurrent: true, kp: { x: len } }))[0].vs
            let cv = await vsOf(a, len)
            assert.strictEqual(dc.length, cv.length)
            dc.forEach((d, k) => {
                assert.strictEqual(d.time, cv[k].time)
                if (cv[k].coverFrac > 0) {
                    assert.ok(d.dcPctB >= 0 && d.dcPctB <= 1, `len ${len} ${d.time}: dcPctB ${d.dcPctB}`)
                }
                if (d.dcPctB > 1 || d.dcPctB < 0) {
                    assert.strictEqual(cv[k].coverFrac, 0, `len ${len} ${d.time}`)
                }
            })
        }
    })

    it('C1 路徑無關: 起點較晚之序列, 有值之處(索引不小於起點 + len)與完整序列逐位相同(每根之值只取決於當根與其前 len 根)', async function() {
        let a = SETS.快照式
        for (let len of [3, 14, 42]) {
            let full = await vsOf(a, len)
            let fullMap = new Map(full.map((v) => [v.time, v.coverFrac]))
            for (let s of [1, 5, 37, 200, 450]) {
                let vs = await vsOf(a.slice(s), len)
                assert.strictEqual(vs.length, a.length - s - len, `len ${len} 起點 ${s} 筆數`)
                vs.forEach((v) => {
                    assert.ok(Object.is(v.coverFrac, fullMap.get(v.time)), `len ${len} 起點 ${s} ${v.time}`)
                })
            }
        }
    })

    it('C1 逐位對拍快照: 與使用端經確認之兩個成品(4 小時線之窗 42 與日線之窗 14, 及其參數變體)於確定性合成資料所產之輸出逐位相同(10 組, 共 19,499 筆)', async function() {
        let tot = 0
        for (let s of SNAPS) {
            let a = GENS[s.gen](s.n, s.seed)
            let vs = await vsOf(a, s.len)
            let full = new Array(s.n).fill(NaN)
            vs.forEach((v) => {
                full[Number(v.time.slice(1))] = v.coverFrac
            })
            let tag = `${s.gen} len ${s.len}`
            assert.strictEqual(vs.length, s.nVal, `${tag} 筆數`)
            assert.strictEqual(Number(vs[0].time.slice(1)), s.first, `${tag} 第一筆之索引`)
            assert.deepStrictEqual(valsOf(vs).slice(0, 12), s.head, `${tag} 前 12 筆`)
            assert.strictEqual(vs.filter((v) => v.coverFrac === 0).length, s.nZero, `${tag} 值為 0 之筆數`)
            assert.strictEqual(vs.filter((v) => v.coverFrac === 1).length, s.nOne, `${tag} 值為 1 之筆數`)
            let sha = crypto.createHash('sha256').update(full.map((v) => (Number.isNaN(v) ? 'n' : String(v))).join(',')).digest('hex')
            assert.strictEqual(sha, s.sha, `${tag} sha256`)
            tot += vs.length
        }
        assert.strictEqual(tot, 19499, '快照筆數')
    })

    it('C7 只用當根(含)以前之資料: 第 t 根之後依根而異地改動, 其前之輸出逐值不變而其後有變; 以第 t 根截斷之輸出同完整序列之前段', async function() {
        await assertCausal((a) => calcRangeCover(a, 'Close', P14), arr, 300, [100, 280, 450, 600], 'len 14')
        await assertCausal((a) => calcRangeCover(a, 'Close'), arr, 400, [380, 450, 600], '內建 42 根')
        let a2 = mkBars(300, 9)
        await assertCausal((a) => calcRangeCover(a, 'Close', { kp: { x: 3, y: 1 } }), a2, 100, [60, 130], '小參數兩期')
    })

    it('C2 輸出皆為 0 ~ 1 之有限數且為(整數 ÷ len): 隨機、震盪、單調上升、單調下降、定值、整數格點 × len, 各筆之欄為 time、coverFrac', async function() {
        let sets = { 隨機: arr, 震盪: genOhlc(500), 上升: genUp(500), 下降: genDown(500), 定值: genFlat(500), 整數格點: SETS.整數格點 }
        for (let [nm, a] of Object.entries(sets)) {
            for (let len of [1, 7, 14, 42, 200]) {
                let rrs = await calcRangeCover(a, 'Close', kpOf(len))
                assertFiniteRrs(rrs, ['coverFrac'], `${nm} len ${len}`)
                for (let v of rrs[0].vs) {
                    assert.ok(v.coverFrac >= 0 && v.coverFrac <= 1, `${nm} len ${len}: ${v.coverFrac}`)
                    let cnt = Math.round(v.coverFrac * len)
                    assert.ok(cnt >= 0 && cnt <= len, `${nm} len ${len}: ${v.coverFrac}`)
                    assert.strictEqual(v.coverFrac, cnt / len, `${nm} len ${len}: ${v.coverFrac} 須為(整數 ÷ len)之精確值`)
                }
                if (nm === '定值') {
                    assert.ok(rrs[0].vs.every((v) => v.coverFrac === 1))
                }
            }
        }
    })

    it('C6 對抗④輸入檢核: High、Low、Close 須為正之有限數(任一根無效整批 reject, 不略過該根亦不輸出 NaN; 訊息不含輸入值)', async function() {
        for (let fld of ['High', 'Low', 'Close']) {
            for (let bad of [0, -5, NaN, Infinity, -Infinity, '100', null, undefined, true, {}, [], 10n]) {
                //第 0 根、中間、最後一根各一案
                for (let k of [0, 30, 59]) {
                    let a = mkBars(60, 2)
                    a[k] = { ...a[k], [fld]: bad }
                    await assert.rejects(calcRangeCover(a, 'Close', P14), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根`)
                    await assert.rejects(calcRangeCover(a, 'Close'), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根(內建表)`)
                }
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: -987654.321 }
        await assert.rejects(calcRangeCover(a1, 'Close'), (e) => e.message === msgArr && !e.message.includes('987654'))
        //缺欄位、元素非物件
        for (let fld of ['High', 'Low', 'Close']) {
            let a = mkBars(60, 2).map((v) => {
                let w = { ...v }
                delete w[fld]
                return w
            })
            await assert.rejects(calcRangeCover(a, 'Close'), (e) => e.message === msgArr, `缺 ${fld}`)
        }
        await assert.rejects(calcRangeCover([null, ...mkBars(60, 2)], 'Close'), (e) => e.message === msgArr)
        await assert.rejects(calcRangeCover([...mkBars(60, 2), 5], 'Close'), (e) => e.message === msgArr)
        //無效之根在 len 不足而本應無值之位置(索引小於 len)亦整批 reject(不因該根不參與輸出而略過)
        let a2 = mkBars(60, 2)
        a2[0] = { ...a2[0], Close: NaN }
        await assert.rejects(calcRangeCover(a2, 'Close', kpOf(42)), (e) => e.message === msgArr)
        let a3 = mkBars(20, 2)
        a3[5] = { ...a3[5], High: Infinity }
        await assert.rejects(calcRangeCover(a3, 'Close', kpOf(42)), (e) => e.message === msgArr, 'n 小於 len 時亦拒')
    })

    it('C6 對抗④高低須涵蓋收盤(Low <= Close <= High): 違反者(Low 大於 High、Close 高於 High、Close 低於 Low, 含差 1 ulp)整批 reject(訊息固定、不含值), 任一根(首、中、末)皆然; 恰在邊界(Close = High、Close = Low、High = Low = Close)可; 欄位檢核先於次序檢核(同一根), 較前之根先判', async function() {
        //[High, Low, Close]
        let bads = [
            [100, 100.0000001, 100], //Low > High
            [100, 101, 100.5], //Low > High(Close 在兩者之間亦拒)
            [105, 98, 106], //Close > High
            [105, 98, 97], //Close < Low
            [105, 98, nextUp(105)], //Close 高於 High 僅 1 ulp
            [105, nextUp(98), 98], //Close 低於 Low 僅 1 ulp
        ]
        assert.ok(bads[4][2] > 105 && nextDown(bads[4][2]) === 105 && bads[5][1] > 98 && nextDown(bads[5][1]) === 98, '1 ulp 之構造(恰差一個相鄰浮點數)')
        for (let k of [0, 30, 59]) {
            for (let [h, l, c] of bads) {
                let a = mkBars(60, 2)
                a[k] = { ...a[k], High: h, Low: l, Close: c }
                await assert.rejects(calcRangeCover(a, 'Close', P14), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根`)
                await assert.rejects(calcRangeCover(a, 'Close'), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根(內建表)`)
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: 987654.321, Low: 100, Close: 1000000 }
        await assert.rejects(calcRangeCover(a1, 'Close'), (e) => e.message === msgOrd && !e.message.includes('987654') && !e.message.includes('1000000'))
        //恰在邊界者可
        for (let [h, l, c] of [[105, 98, 105], [105, 98, 98], [100, 100, 100]]) {
            let a = mkBars(60, 2)
            a[10] = { ...a[10], High: h, Low: l, Close: c }
            assertSameAsRef(await vsOf(a, 7), a, refCover(a, 7), 7, `邊界 [${h}, ${l}, ${c}]`)
        }
        //同一根: 欄位無效之訊息先於次序
        let a2 = mkBars(60, 2)
        a2[10] = { ...a2[10], High: 100, Low: 101, Close: NaN }
        await assert.rejects(calcRangeCover(a2, 'Close'), (e) => e.message === msgArr)
        //不同根: 較前之根先判
        let a3 = mkBars(60, 2)
        a3[10] = { ...a3[10], High: 100, Low: 101 }
        a3[20] = { ...a3[20], Close: NaN }
        await assert.rejects(calcRangeCover(a3, 'Close'), (e) => e.message === msgOrd)
        let a4 = mkBars(60, 2)
        a4[10] = { ...a4[10], Close: NaN }
        a4[20] = { ...a4[20], High: 100, Low: 101 }
        await assert.rejects(calcRangeCover(a4, 'Close'), (e) => e.message === msgArr)
        //無任何輸出之筆數(n 不大於 len, 含 len = n、len > n 與單根)亦逐根檢核次序: 檢核不因該期 vs 為空而略過
        for (let n of [1, 3, 14]) {
            for (let [h, l, c] of bads) {
                let a = mkBars(n, 2)
                a[n - 1] = { ...a[n - 1], High: h, Low: l, Close: c }
                await assert.rejects(calcRangeCover(a, 'Close', P14), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] n ${n} 無輸出`)
            }
        }
    })

    it('C6 無資料與非陣列: [] ⇒ 回期別而 vs 為空; 非陣列值(未給、null、{}、數字、布林、字串、函數、Map、類陣列物件)⇒ reject `invalid arr: must be an array`; key 不使用、不檢核', async function() {
        assert.deepStrictEqual(await calcRangeCover([], 'Close'), [{ period: '7day', len: 42, vs: [] }])
        for (let a of [null, undefined, {}, 0, 5, true, NaN, '', (x) => x, 'abc', new Map([[1, 2]]), { a: 1 }, { length: 0 }]) {
            await assert.rejects(calcRangeCover(a, 'Close'), (e) => e.message === msgNotArr, labelOf(a))
        }
        let base = await calcRangeCover(arr, 'Close', P14)
        for (let k of [undefined, null, '', 5, true, {}, [], 'Nope', 'Open', Symbol('s')]) {
            assert.deepStrictEqual(await calcRangeCover(arr, k, P14), base, `key ${labelOf(k)}`)
        }
    })

    it('C6 只讀 High、Low、Close: 無 Open、Volumn 等欄者照算; time 原樣帶出(不檢核, 缺者為 undefined); 純函式: 重複呼叫一致且不改動輸入', async function() {
        let slim = arr.map((v) => ({ time: v.time, High: v.High, Low: v.Low, Close: v.Close }))
        assert.deepStrictEqual(await calcRangeCover(slim, 'Close', P14), await calcRangeCover(arr, 'Close', P14))
        let noTime = slim.map((v, i) => ({ High: v.High, Low: v.Low, Close: v.Close, time: i % 3 === 0 ? { x: i } : undefined }))
        let rt = (await calcRangeCover(noTime, 'Close', P14))[0]
        let a = (await calcRangeCover(slim, 'Close', P14))[0]
        assert.strictEqual(rt.vs.length, 700 - 14)
        rt.vs.forEach((v, i) => {
            assert.strictEqual(v.coverFrac, a.vs[i].coverFrac)
            assert.strictEqual(v.time, noTime[14 + i].time)
        })
        let snap = JSON.stringify(arr)
        let r1 = await calcRangeCover(arr, 'Close')
        assert.deepStrictEqual(await calcRangeCover(arr, 'Close'), r1)
        assert.strictEqual(JSON.stringify(arr), snap)
    })

    it('C5 time 對位: vs 第 k 筆之 time 即輸入第 len + k 根之 time(含 4 小時線之毫秒時刻字串、日線之日界字串、非遞增或重複之字串亦原樣帶出)', async function() {
        //4 小時線: 以 ISO 字串
        let t0 = Date.UTC(2020, 0, 1)
        let a = mkBars(120, 5).map((b, i) => ({ time: new Date(t0 + i * 14400000).toISOString(), High: b.High, Low: b.Low, Close: b.Close }))
        let r = (await calcRangeCover(a, 'Close'))[0]
        assert.strictEqual(r.vs.length, 120 - 42)
        r.vs.forEach((v, k) => {
            assert.strictEqual(v.time, a[42 + k].time)
        })
        assert.strictEqual(r.vs[0].time, '2020-01-08T00:00:00.000Z')
        //日線: 日界字串
        let d = mkBars(40, 6).map((b, i) => ({ time: `2020-03-${String(i + 1).padStart(2, '0')}T00:00:00`, High: b.High, Low: b.Low, Close: b.Close }))
        let rd = (await calcRangeCover(d, 'Close', P14))[0]
        assert.strictEqual(rd.period, '14day')
        assert.strictEqual(rd.len, 14)
        assert.strictEqual(rd.vs[0].time, '2020-03-15T00:00:00')
        assert.strictEqual(rd.vs.length, 26)
        //time 重複與非字串: 原樣帶出、不檢核
        let e = mkBars(10, 7).map((b, i) => ({ time: i % 2 === 0 ? 'dup' : i, High: b.High, Low: b.Low, Close: b.Close }))
        let re = (await calcRangeCover(e, 'Close', kpOf(3)))[0]
        assert.deepStrictEqual(re.vs.map((v) => v.time), e.slice(3).map((b) => b.time))
    })

    it('C5 opt.intervalSec: 期別標籤 = 根數 × 每根秒數(42 根), 根數與各值不變; periodInfo 回對應根數; 無效 ⇒ reject(先於 opt.kp 與資料之檢核)', async function() {
        let base = (await calcRangeCover(arr, 'Close'))[0]
        let labels = {}
        for (let iv of [60, 900, 3600, 14400, '14400', 43200, 86400, 604800, 31536000]) {
            let r = (await calcRangeCover(arr, 'Close', { intervalSec: iv }))[0]
            let sec = Number(iv)
            labels[sec] = r.period
            assert.strictEqual(r.period, spanLabelOf(42 * sec), `intervalSec ${iv} 標籤`)
            assert.strictEqual(r.len, 42)
            assert.deepStrictEqual(r.vs, base.vs, `intervalSec ${iv} vs`)
            assert.deepStrictEqual(periodInfo(r.period, { intervalSec: sec }), { period: r.period, bars: 42, spanSec: 42 * sec })
        }
        assert.deepStrictEqual(labels[14400], '7day')
        assert.deepStrictEqual(labels[86400], '42day')
        assert.deepStrictEqual(labels[3600], '42hr')
        assert.deepStrictEqual(labels[900], '630m')
        //opt.kp 給了時不換算(標籤與根數原樣)
        let rk = await calcRangeCover(arr, 'Close', { intervalSec: 86400, kp: { '14day': 14 } })
        assert.deepStrictEqual(rk, await calcRangeCover(arr, 'Close', P14))
        //無效: 先於 opt.kp 與資料
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        for (let v of [0, -60, 59, 90, 1.5, 31536060, 'abc', '', NaN, Infinity, true, [], {}]) {
            await assert.rejects(calcRangeCover(arr, 'Close', { intervalSec: v }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)}`)
            await assert.rejects(calcRangeCover(bad, 'Close', { intervalSec: v, kp: { a: 5 } }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)} 先於 kp 與資料`)
        }
    })

    it('C5 opt.kp: 標籤與根數原樣採用(數字字串轉數值)、各期獨立, 結果同參考解; 多期之鍵序同輸入; 日線之 14day', async function() {
        let rrs = await calcRangeCover(arr, 'Close', { kp: { a: 5, b: '14', c: ' 30 ', d: 1 } })
        assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 5], ['b', 14], ['c', 30], ['d', 1]])
        assertSameAsRef(rrs[0].vs, arr, refCover(arr, 5), 5, 'a')
        assertSameAsRef(rrs[1].vs, arr, refCover(arr, 14), 14, 'b')
        assertSameAsRef(rrs[2].vs, arr, refCover(arr, 30), 30, 'c')
        assertSameAsRef(rrs[3].vs, arr, refCover(arr, 1), 1, 'd')
        //數字字串與數值同值(輸出為數值)
        assert.deepStrictEqual(rrs[1].vs, await vsOf(arr, 14))
        assert.deepStrictEqual(rrs[2].vs, await vsOf(arr, 30))
        //相異之 len 之並列不錯置
        let r3 = await calcRangeCover(arr, 'Close', { kp: { s: 3, l: 30 } })
        assert.notDeepStrictEqual(r3[0].vs, r3[1].vs)
        assert.deepStrictEqual(r3[0].vs, await vsOf(arr, 3))
        assert.deepStrictEqual(r3[1].vs, await vsOf(arr, 30))
        //日線之設定: 期別 14day、len 14
        let rd = await calcRangeCover(arr, 'Close', P14)
        assert.deepStrictEqual(rd.map((r) => [r.period, r.len]), [['14day', 14]])
        assertSameAsRef(rd[0].vs, arr, refCover(arr, 14), 14, '14day')
        //len 大於筆數 ⇒ vs 為 []; len 為 1 可
        assert.deepStrictEqual(await vsOf(arr.slice(0, 30), 31), [])
        assert.strictEqual((await vsOf(arr, 1)).length, 699)
    })

    it('C5 opt.kp 之值不適用於本指標 ⇒ reject(K3 之例外: 週期表是呼叫端指定之口徑): 值為參數物件(含 { len }、{ len, cap }、{})', async function() {
        for (let kp of [{ a: { len: 5 } }, { a: { len: '5' } }, { a: { len: 5, cap: 5 } }, { a: {} }, { a: { mult: 1 } }, { a: 5, b: { len: 5 } }, { a: { len: 5 }, b: 3 }]) {
            await assert.rejects(calcRangeCover(arr, 'Close', { kp }), (e) => e.message === msgKp, `kp ${JSON.stringify(kp)}`)
        }
        //先於資料之檢核
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        await assert.rejects(calcRangeCover(bad, 'Close', { kp: { a: { len: 5 } } }), (e) => e.message === msgKp)
        //合格之邊界值
        for (let len of [1, 2, 60, 1e6, Number.MAX_SAFE_INTEGER, '1', ' 3 ', '+2', '9007199254740991']) {
            let r = await calcRangeCover(arr, 'Close', kpOf(len))
            assert.ok(Number.isInteger(r[0].len) && r[0].len >= 1, `len ${labelOf(len)}`)
        }
    })

    it('C3 對抗③opt.kp 之 len 非正整數(0、負、小數、非有限、非數字字串、布林等)⇒ 整張表視為未給而改用內建表(K3, 同 calcBreakAge 與其他 calc), 不 reject; opt.debug 恰為 true 時警告一次(固定詞彙、不含值)', async function() {
        let base = await calcRangeCover(arr, 'Close')
        for (let kp of [{}, 'x', 4, [4], null, undefined, true, { a: 0 }, { a: -4 }, { a: 1.5 }, { a: '1.5' }, { a: 'abc' }, { a: '' }, { a: NaN }, { a: Infinity }, { a: 2 ** 53 }, { a: true }, { a: null }, { a: [] }, { a: 5, b: 0 }, { a: 5, b: -1 }, { a: { len: 0 } }, { a: { len: 1.5 } }, { a: { len: -5, cap: 5 } }]) {
            assert.deepStrictEqual(await calcRangeCover(arr, 'Close', { kp }), base, `kp ${JSON.stringify(kp)}`)
        }
        getOptReader.resetWarned()
        let logs = []
        let funLog = (msg, meta) => {
            logs.push({ msg, meta })
        }
        for (let k = 0; k < 2; k++) {
            assert.deepStrictEqual(await calcRangeCover(arr, 'Close', { kp: { secretLabel: 0 }, debug: true, funLog }), base)
        }
        assert.strictEqual(logs.length, 1)
        assert.deepStrictEqual(logs[0].meta, { fn: 'w-data-trade calcRangeCover', reason: 'invalid', key: 'kp' }) //第 934 項: 本函數之讀取器傳給 resolvePeriods, 警告標籤為本函數
        assert.ok(logs[0].msg.startsWith('[w-data-trade calcRangeCover] invalid opt.kp: '), logs[0].msg)
        assert.ok(!logs[0].msg.includes('secretLabel'))
        getOptReader.resetWarned()
    })

    it('C6 opt 各型: undefined、null、{}、Object.create(null) 取預設; 無其他選項(len、cap、window、excludeCurrent 等鍵不影響); 非一般物件 ⇒ reject, 先於資料之檢核', async function() {
        let base = await calcRangeCover(arr, 'Close')
        assert.deepStrictEqual(await calcRangeCover(arr, 'Close', undefined), base)
        for (let opt of [null, {}, Object.create(null), { intervalSec: null }, { intervalSec: undefined }, { kp: undefined }, { cap: 5 }, { len: 3, window: 2, debug: 'x' }, { excludeCurrent: true, mult: 2 }, { threshold: 0.5 }]) {
            assert.deepStrictEqual(await calcRangeCover(arr, 'Close', opt), base, `opt ${labelOf(opt)}`)
        }
        class Foo {}
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        let bads = [['陣列', []], ['數字', 5], ['字串', 'x'], ['布林', false], ['函數', () => {}], ['Map', new Map()], ['類別實例', new Foo()], ['已撤銷之 Proxy', rv.proxy]]
        let bad = mkB([[1, 2, -3]])
        for (let [nm, opt] of bads) {
            await assert.rejects(calcRangeCover(arr, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm}`)
            await assert.rejects(calcRangeCover(bad, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm} 先於資料`)
        }
    })

    it('C6 opt 之每個鍵單次呼叫只讀一次(V11): kp、intervalSec、debug 皆經 resolvePeriods 之同一讀取器, 且讀得之值即使用之值', async function() {
        //countOpt: 以 get、getOwnPropertyDescriptor、has 三種陷阱計次(鍵 => 次數), 同 unit-optStrict 之 P3
        let reads = {}
        let inc = (k) => {
            reads[String(k)] = (reads[String(k)] || 0) + 1
        }
        let px = new Proxy({ kp: { '14day': 14 }, intervalSec: 86400, debug: false }, {
            get(t, k, r) {
                inc(k)
                return Reflect.get(t, k, r)
            },
            getOwnPropertyDescriptor(t, k) {
                inc(k)
                return Reflect.getOwnPropertyDescriptor(t, k)
            },
            has(t, k) {
                inc(k)
                return Reflect.has(t, k)
            },
        })
        let r = await calcRangeCover(arr, 'Close', px)
        assert.deepStrictEqual(r, await calcRangeCover(arr, 'Close', { kp: { '14day': 14 } }))
        for (let k of ['kp', 'intervalSec', 'debug']) {
            assert.strictEqual(reads[k], 1, `opt.${k} 只讀一次`)
        }
    })

    it('C5 期別表之特殊鍵名: __proto__、constructor、length 等作期別標籤照常(同一般鍵名之輸出, period 即鍵名)', async function() {
        let ref = (await calcRangeCover(arr, 'Close', kpOf(7)))[0]
        for (let key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length']) {
            let kp = Object.create(Object.prototype)
            Object.defineProperty(kp, key, { value: 7, enumerable: true, writable: true, configurable: true })
            let rs = await calcRangeCover(arr, 'Close', { kp })
            assert.strictEqual(rs.length, 1, key)
            assert.strictEqual(rs[0].period, key)
            assert.deepStrictEqual({ ...rs[0], period: 'x' }, ref, key)
        }
    })

})


//========================================================================================
//C8 opt.weight(權重: 'time'、'volume'、'range'; 規則帳本 R-RCV-10)
//規格來源: src/calcRangeCover.mjs 之 JSDoc 之權重段與 opt.weight
//  C8-1 定義: 'time'(預設)每根權重 1, 即 N(k) ÷ len; 'volume' 之權重為各根之 Volumn, 'range' 之權重為各根之 ln(High ÷ Low); coverFrac = 前段各根中涵蓋當根收盤者之權重和 ÷ 前段各根之權重和(自第 k − len 根起由左至右逐根累加, 只於最後作一次除法)
//  C8-2 權重和為 0(前段各根之權重全為 0)者退回等權(涵蓋根數 ÷ len), 不輸出 NaN、不中斷 vs; 權重和溢位者以前段之最大權重為單位重算; High ÷ Low 溢位者權重改取 ln(High) − ln(Low)
//  C8-3 預設不變: 不給、undefined、null、'time' 與未有此選項之版本逐位相同; 'time' 與 'range' 不讀 Volumn
//  C8-4 輸入檢核: 'volume' 時 Volumn 須為不小於 0 之有限數(數字字串不收), 任一根無效整批 reject; opt.weight 給了而非 'time'、'volume'、'range' ⇒ reject(K3 之例外, 不改用預設)
//  C8-5 因果; 與 opt.intervalSec、opt.kp、多期並用; opt.weight 單次呼叫只讀一次
//========================================================================================

let msgW = `invalid opt.weight: must be one of 'time', 'volume', 'range'`
let msgVol = 'invalid arr: must have a finite Volumn >= 0 in every element'

//mkVols, 逐根之量(約 8% 為 0, 其餘為 1/8 之整數倍; 與產生快照之腳本逐字相同)
let mkVols = (n, seed) => {
    let rnd = mkRand(seed)
    return Array.from({ length: n }, () => {
        let r = rnd()
        return r < 0.08 ? 0 : Math.floor(r * 2000) / 8
    })
}

//mkVolsInt, 逐根之量(0 ~ hi 之整數, 約 1/4 為 0)
let mkVolsInt = (n, seed, hi = 9) => {
    let rnd = mkRand(seed)
    return Array.from({ length: n }, () => (rnd() < 0.25 ? 0 : Math.floor(rnd() * (hi + 1))))
}

//withVol, 加 Volumn 欄
let withVol = (bars, vols) => bars.map((b, i) => ({ ...b, Volumn: vols[i] }))

//scaleV 與 scaleP, 量與價格各乘 2 之冪(浮點乘 2 之冪為精確, 不溢位亦不落入非正規數時)
let scaleV = (bars, f) => bars.map((b) => ({ ...b, Volumn: b.Volumn * f }))
let scaleP = (bars, f) => bars.map((b) => ({ ...b, High: b.High * f, Low: b.Low * f, Close: b.Close * f }))

//wtOf, 各根之權重(參考解用; 與規格之定義逐字相同: 'volume' 為 Volumn, 'range' 為 ln(High ÷ Low), High ÷ Low 溢位者為 ln(High) − ln(Low))
let wtOf = (arr, weight) => arr.map((b) => {
    if (weight === 'volume') {
        return b.Volumn
    }
    if (weight === 'range') {
        let q = b.High / b.Low
        return Number.isFinite(q) ? Math.log(q) : Math.log(b.High) - Math.log(b.Low)
    }
    return 1
})

//refW, 參考解之一(定義式; 依規格逐字寫: 前段各根之索引清單、涵蓋者以 filter 取、權重和以 reduce 由左至右累加; 權重和為 0 者退回涵蓋根數 ÷ len; 權重和不得溢位): t 小於 len 者為 NaN
let refW = (arr, len, weight) => {
    let w = wtOf(arr, weight)
    return arr.map((b, t) => {
        if (t < len) {
            return NaN
        }
        let idx = Array.from({ length: len }, (_, k) => t - len + k)
        let den = idx.reduce((a, j) => a + w[j], 0)
        let cov = idx.filter((j) => arr[j].Low <= b.Close && b.Close <= arr[j].High)
        let num = cov.reduce((a, j) => a + w[j], 0)
        assert.ok(Number.isFinite(den), '前提: 參考解之權重和不溢位')
        return den > 0 ? num / den : cov.length / len
    })
}

//refCompInt, 參考解之二(補集式, 僅用於權重為整數且和不超過 2^53 者, 此時各種累加次序之和皆精確): 涵蓋 = 全部 − 不涵蓋(High 低於收盤或 Low 高於收盤); 權重和為 0 者退回(len − 不涵蓋根數) ÷ len
let refCompInt = (arr, len, w) => {
    return arr.map((b, t) => {
        if (t < len) {
            return NaN
        }
        let den = 0
        let unc = 0
        let nUnc = 0
        for (let j = t - len; j < t; j++) {
            den += w[j]
            if (arr[j].High < b.Close || arr[j].Low > b.Close) {
                unc += w[j]
                nUnc++
            }
        }
        assert.ok(Number.isSafeInteger(den), '前提: 權重和為安全整數')
        return den > 0 ? (den - unc) / den : (len - nUnc) / len
    })
}

//refExact, 參考解之三(BigInt 之精確有理數; 權重為整數值之浮點數, 權重和可超過 2^53): 比例取 2^-80 之解析度後轉為浮點
let refExact = (arr, len, w) => {
    return arr.map((b, t) => {
        if (t < len) {
            return NaN
        }
        let den = 0n
        let num = 0n
        let cnt = 0
        for (let j = t - len; j < t; j++) {
            den += BigInt(w[j])
            if (arr[j].Low <= b.Close && b.Close <= arr[j].High) {
                num += BigInt(w[j])
                cnt++
            }
        }
        return den > 0n ? Number((num << 80n) / den) / 2 ** 80 : cnt / len
    })
}

//callW 與 vsW, 單一期別(kpOf)加權之結果與其 vs
let callW = (arr, len, weight, extra = {}) => calcRangeCover(arr, 'Close', { ...kpOf(len), weight, ...extra })
let vsW = async(arr, len, weight, extra = {}) => (await callW(arr, len, weight, extra))[0].vs

//SNAPW, 逐位對拍快照(權重 'volume'、'range'): 以研究之共用工具(價格之接受之加權版, 其權重和不為正者無值)於確定性合成資料(snapBars 與 mkTied 加 mkVols 之量; 只用四則運算、Math.floor、Math.max、Math.min 與整數線性同餘亂數, 'range' 另用 Math.log)所產之輸出, 取各根之值以逗號串接之 sha256; 各組之有值範圍內無權重和為 0 者(故與退回等權之處置無涉); 快照不得以現行程式碼重產
let SNAPW = [
    { weight: 'volume', gen: 'snap', len: 14, n: 3000, seed: 2, nVal: 2986, nZero: 678, nOne: 1492, head: [0, 0, 0, 0, 0, 0], sha: '973544edd7e235958679cdbb02ab7b3b07c88fed449d47029f9dc7ef31cba06b' },
    { weight: 'volume', gen: 'snap', len: 28, n: 3000, seed: 2, nVal: 2972, nZero: 621, nOne: 1450, head: [0, 0, 0, 0, 0, 0], sha: 'cc993cde3eaefc6ae99af9fe63dd6ca567e5748a2818373de02aada97d531e25' },
    { weight: 'volume', gen: 'snap', len: 42, n: 3000, seed: 6, nVal: 2958, nZero: 476, nOne: 1992, head: [0, 0, 0, 0, 0, 0], sha: '23f770075d78b3cbec367f8ce995cd4a24434332cd96c240fc169ed6d0dd1463' },
    { weight: 'volume', gen: 'snap', len: 84, n: 3000, seed: 6, nVal: 2916, nZero: 426, nOne: 1824, head: [0, 0, 0, 0, 0, 0], sha: 'fdddd239652653d8d7e1b5f9dced29e94924564dd67302c78c125cc1338c6249' },
    { weight: 'volume', gen: 'tied', len: 7, n: 1500, seed: 4, nVal: 1493, nZero: 155, nOne: 31, head: [0.6985307455106112, 0.836764705882353, 0.39129734085414986, 0.34235342353423537, 0, 0.3510771685854326], sha: '781ec9b99b6a5a8a0c4add24f6bae325f85e5d57b7dcd0cee1a0cb6ec781180a' },
    { weight: 'volume', gen: 'tied', len: 42, n: 2500, seed: 10, nVal: 2458, nZero: 94, nOne: 0, head: [0.16346458116721668, 0.23597217169879955, 0.17323396130931842, 0.22894998643393324, 0.23687103791901565, 0.2717373563084384], sha: '499d4ed7ee7deeb89cf8b888e77c59088101180d06c4b04cbabdc1f679c2f959' },
    { weight: 'range', gen: 'snap', len: 14, n: 3000, seed: 2, nVal: 2986, nZero: 670, nOne: 1492, head: [0, 0, 0, 0, 0, 0], sha: 'b7527d6afb26fbdeeb4a8493c8a5a9ec69b7a1aa99a97352c12d55358694df0a' },
    { weight: 'range', gen: 'snap', len: 28, n: 3000, seed: 2, nVal: 2972, nZero: 613, nOne: 1450, head: [0, 0, 0, 0, 0, 0], sha: '81f0bbe9cffaa55aa41dbc1ddd4593a66bf3506419ebd9e84a93dea37716d10c' },
    { weight: 'range', gen: 'snap', len: 42, n: 3000, seed: 6, nVal: 2958, nZero: 476, nOne: 1991, head: [0, 0, 0, 0, 0, 0], sha: 'dedd36ec866995008989843e7d1f49fb90fe82f3ced775bdba1c3ef287c2eeb4' },
    { weight: 'range', gen: 'snap', len: 84, n: 3000, seed: 6, nVal: 2916, nZero: 426, nOne: 1823, head: [0, 0, 0, 0, 0, 0], sha: '0e51ce292ffd46e606663c9e64f2b8452f941b4fc7322e0df79f2cc20d4ef5ba' },
    { weight: 'range', gen: 'tied', len: 7, n: 1500, seed: 4, nVal: 1493, nZero: 142, nOne: 46, head: [0.6319000557512893, 0.7969885943855214, 0.5970123613903489, 0.5806094093629874, 0, 0.496825961039238], sha: 'ba88ef129549011d973a8f793d2d8e1e7a332a20a68e5d7a7d2830e42fdff430' },
    { weight: 'range', gen: 'tied', len: 42, n: 2500, seed: 10, nVal: 2458, nZero: 90, nOne: 0, head: [0.2784229004921568, 0.3115281891276292, 0.3100639281119663, 0.30864989077060956, 0.34045199457347447, 0.3442214062832586], sha: '9d4a8040579e9cad0f0fa125bae4081d635d79855a596b6ca3d5bbf19c369f8b' },
]

//SETS_W, 加權之資料集(含 Volumn): 快照式(凍結段使 K 線重複)、整數格點(收盤常恰等於他根之 High 或 Low)、隨機(含量為浮點)、低波動、單線(High = Low = Close, 零寬)
let SETS_W = {
    快照式: withVol(snapBars(900, 3), mkVols(900, 5)),
    整數格點: withVol(mkTied(600, 5), mkVols(600, 6)),
    隨機: mkBars(500, 3),
    低波動: mkBars(500, 11, { vol: 0.003 }),
    單線: withVol(mkLine(500, 7), mkVols(500, 8)),
}

//HAND, 手算例(len 3): 前三根之區間 a [5, 10](High ÷ Low = 2)、b [4, 16](4)、c [9, 144](16), 當根(d)收盤 7 ⇒ a、b 涵蓋、c 不涵蓋; 量 1、2、5
let HAND = [
    { time: 'a', High: 10, Low: 5, Close: 7, Volumn: 1 },
    { time: 'b', High: 16, Low: 4, Close: 6, Volumn: 2 },
    { time: 'c', High: 144, Low: 9, Close: 100, Volumn: 5 },
    { time: 'd', High: 8, Low: 6, Close: 7, Volumn: 9 },
]


describe('calcRangeCover opt.weight', function() {

    let arr = mkBars(700, 3)

    it('C8 資料集之鑑別力(前提): 快照式、整數格點、隨機、低波動之三種權重兩兩相異之位置各逾 100 筆(len 14); 各資料集之三種權重皆有 0、1 與中間值; 單線之 range 權重全為 0', async function() {
        for (let nm of ['快照式', '整數格點', '隨機', '低波動']) {
            let a = SETS_W[nm]
            let [t, v, r] = await Promise.all(['time', 'volume', 'range'].map((w) => vsW(a, 14, w)))
            let diff = (x, y) => x.filter((e, i) => e.coverFrac !== y[i].coverFrac).length
            assert.ok(diff(t, v) > 100 && diff(t, r) > 100 && diff(v, r) > 100, `${nm}: time≠volume ${diff(t, v)}、time≠range ${diff(t, r)}、volume≠range ${diff(v, r)}`)
            for (let [w, vs] of [['time', t], ['volume', v], ['range', r]]) {
                let x = valsOf(vs)
                assert.ok(x.some((e) => e === 0) && x.some((e) => e > 0 && e < 1), `${nm} ${w}: 須含 0 與中間值`)
                if (nm === '快照式') {
                    assert.ok(x.some((e) => e === 1), `${nm} ${w}: 須含 1`)
                }
            }
        }
        assert.ok(wtOf(SETS_W.單線, 'range').every((x) => x === 0))
        assert.ok(wtOf(SETS_W.單線, 'volume').some((x) => x === 0) && wtOf(SETS_W.單線, 'volume').some((x) => x > 0))
    })

    it('C8-1 手算例(README 之例): len 3, 前三根之區間 [5, 10]、[4, 16]、[9, 144], 當根收盤 7(前二根涵蓋); time = 2/3, volume(量 1、2、5)= 3/8, range(ln2、ln4、ln16)= 3/7, 三者相異', async function() {
        let at = async(a, w) => (await callW(a, 3, w))[0].vs
        let [t, v, r] = await Promise.all(['time', 'volume', 'range'].map((w) => at(HAND, w)))
        for (let vs of [t, v, r]) {
            assert.strictEqual(vs.length, 1)
            assert.strictEqual(vs[0].time, 'd')
            assert.deepStrictEqual(Object.keys(vs[0]), ['time', 'coverFrac'])
        }
        assert.strictEqual(t[0].coverFrac, 2 / 3)
        assert.strictEqual(v[0].coverFrac, 3 / 8)
        assert.deepStrictEqual(v, [{ time: 'd', coverFrac: 0.375 }], 'JSDoc 與 README 之例')
        let [a2, a4, a16] = [Math.log(2), Math.log(4), Math.log(16)]
        assert.strictEqual(r[0].coverFrac, (a2 + a4) / (a2 + a4 + a16))
        assert.ok(Math.abs(r[0].coverFrac - 3 / 7) < 1e-15, `range: ${r[0].coverFrac}`)
        assert.strictEqual(new Set([t[0].coverFrac, v[0].coverFrac, r[0].coverFrac]).size, 3, '前提: 三者相異')
        //權重由量與振幅各自決定: 只改量(b 之量 2 改 20)⇒ volume 變(21/26)而 time、range 不變; 只改振幅(c 之區間改為 [100, 100.5], 仍不涵蓋)⇒ range 變而 volume 不變
        let a1 = HAND.map((b) => (b.time === 'b' ? { ...b, Volumn: 20 } : b))
        assert.strictEqual((await at(a1, 'volume'))[0].coverFrac, 21 / 26)
        assert.strictEqual((await at(a1, 'time'))[0].coverFrac, 2 / 3)
        assert.strictEqual((await at(a1, 'range'))[0].coverFrac, r[0].coverFrac)
        let a2b = HAND.map((b) => (b.time === 'c' ? { ...b, Low: 100, High: 100.5 } : b))
        assert.strictEqual((await at(a2b, 'volume'))[0].coverFrac, 3 / 8)
        assert.notStrictEqual((await at(a2b, 'range'))[0].coverFrac, r[0].coverFrac)
        //含等於(上下緣): 當根收盤恰等於 a 之 Low(5)⇒ a、b 涵蓋而 c 不涵蓋(同收盤 7); 收盤 9(恰等於 c 之 Low)與收盤 10(恰等於 a 之 High)⇒ 三根皆涵蓋 ⇒ 三種權重皆為 1; 收盤 16(恰等於 b 之 High)⇒ b、c 涵蓋而 a 不涵蓋: time = 2/3, volume = 7/8, range = (ln4 + ln16)/(ln2 + ln4 + ln16)
        let withClose = (c) => HAND.map((b) => (b.time === 'd' ? { ...b, Close: c, Low: c, High: c } : b))
        assert.strictEqual((await at(withClose(5), 'time'))[0].coverFrac, 2 / 3)
        assert.strictEqual((await at(withClose(5), 'volume'))[0].coverFrac, 3 / 8)
        assert.strictEqual((await at(withClose(5), 'range'))[0].coverFrac, r[0].coverFrac)
        for (let c of [9, 10]) {
            for (let w of ['time', 'volume', 'range']) {
                assert.strictEqual((await at(withClose(c), w))[0].coverFrac, 1, `收盤 ${c} ⇒ 三根皆涵蓋 ${w}`)
            }
        }
        assert.strictEqual((await at(withClose(16), 'time'))[0].coverFrac, 2 / 3)
        assert.strictEqual((await at(withClose(16), 'volume'))[0].coverFrac, 7 / 8)
        assert.strictEqual((await at(withClose(16), 'range'))[0].coverFrac, (a4 + a16) / (a2 + a4 + a16))
        assert.ok(Math.abs((await at(withClose(16), 'range'))[0].coverFrac - 6 / 7) < 1e-15)
    })

    it('C8-2 逐位對拍快照: 與研究之共用工具(價格之接受之加權版)於確定性合成資料所產之輸出逐位相同(volume 與 range 各 6 組, 共 31,566 筆)', async function() {
        let GENS_W = { snap: snapBars, tied: mkTied }
        let tot = 0
        for (let s of SNAPW) {
            let a = withVol(GENS_W[s.gen](s.n, s.seed), mkVols(s.n, s.seed + 100))
            let vs = await vsW(a, s.len, s.weight)
            let tag = `${s.weight} ${s.gen} len ${s.len}`
            assert.strictEqual(vs.length, s.nVal, `${tag} 筆數`)
            assert.strictEqual(Number(vs[0].time.slice(1)), s.len, `${tag} 第一筆之索引`)
            assert.deepStrictEqual(valsOf(vs).slice(0, 6), s.head, `${tag} 前 6 筆`)
            assert.strictEqual(vs.filter((v) => v.coverFrac === 0).length, s.nZero, `${tag} 值為 0 之筆數`)
            assert.strictEqual(vs.filter((v) => v.coverFrac === 1).length, s.nOne, `${tag} 值為 1 之筆數`)
            let sha = crypto.createHash('sha256').update(valsOf(vs).map((v) => String(v)).join(',')).digest('hex')
            assert.strictEqual(sha, s.sha, `${tag} sha256`)
            tot += vs.length
        }
        assert.strictEqual(tot, 31566, '快照筆數')
    })

    it('C8-3 與獨立參考解逐位置相同(定義式 slice 式之 filter + reduce): 5 組資料 × len 7 種 × 權重 2 種 = 70 格; 量為整數者另與補集式、BigInt 精確式相同', async function() {
        let nCells = 0
        let nVals = 0
        for (let [nm, a] of Object.entries(SETS_W)) {
            for (let len of LENS) {
                for (let w of ['volume', 'range']) {
                    let vs = await vsW(a, len, w)
                    assertSameAsRef(vs, a, refW(a, len, w), len, `${nm} len ${len} ${w}`)
                    nCells++
                    nVals += vs.length
                }
            }
        }
        assert.strictEqual(nCells, 70)
        assert.ok(nVals > 9000, `比對之筆數 ${nVals}`)
        //量為整數(0 ~ 9, 約 1/4 為 0): 三種寫法(定義式、補集式、BigInt 精確式)逐位相同
        let rnd = mkRand(77)
        for (let s = 0; s < 40; s++) {
            let n = 40 + Math.floor(rnd() * 80)
            let len = 1 + Math.floor(rnd() * 20)
            let vols = mkVolsInt(n, 500 + s)
            let a = withVol(mkFuzz(n, 900 + s), vols)
            let vs = await vsW(a, len, 'volume')
            assertSameAsRef(vs, a, refW(a, len, 'volume'), len, `整數量 案 ${s}`)
            assertSameAsRef(vs, a, refCompInt(a, len, vols), len, `整數量 案 ${s} 補集式`)
            assertSameAsRef(vs, a, refExact(a, len, vols), len, `整數量 案 ${s} 精確式`)
        }
    })

    it('C8-3 隨機之 K 線對拍(整數格點、影線寬度含 0、量含 0): 600 案(n 0 ~ 119、len 1 ~ 30)× 權重 2 種, 與定義式逐位置相同; range 另與 ln(High) − ln(Low) 之寫法在 1e-12 內相同', async function() {
        let rnd = mkRand(2027)
        let nVals = 0
        let nFallback = 0
        for (let s = 0; s < 600; s++) {
            let n = Math.floor(rnd() * 120)
            let len = 1 + Math.floor(rnd() * 30)
            let a = withVol(mkFuzz(n, 3000 + s), s % 2 === 0 ? mkVolsInt(n, 4000 + s, 5) : mkVols(n, 4000 + s))
            for (let w of ['volume', 'range']) {
                let vs = await vsW(a, len, w)
                let ref = refW(a, len, w)
                assertSameAsRef(vs, a, ref, len, `案 ${s} ${w} n ${n} len ${len}`)
                nVals += vs.length
                if (w === 'range') {
                    //另一種寫法之權重: ln(High) − ln(Low)(與 ln(High ÷ Low) 數學上相等, 浮點上差 1e-16 量級)
                    let wl = a.map((b) => Math.log(b.High) - Math.log(b.Low))
                    vs.forEach((v, k) => {
                        let t = len + k
                        let den = 0
                        let num = 0
                        for (let j = t - len; j < t; j++) {
                            den += wl[j]
                            if (a[j].Low <= a[t].Close && a[t].Close <= a[j].High) {
                                num += wl[j]
                            }
                        }
                        let want = den > 1e-9 ? num / den : null
                        if (want !== null) {
                            assert.ok(Math.abs(v.coverFrac - want) < 1e-12, `案 ${s} range 第 ${t} 根: ${v.coverFrac} 與 ${want}`)
                        }
                    })
                }
                if (w === 'volume') {
                    nFallback += vs.filter((v, k) => {
                        let t = len + k
                        let den = 0
                        for (let j = t - len; j < t; j++) {
                            den += a[j].Volumn
                        }
                        return den === 0
                    }).length
                }
            }
        }
        assert.ok(nVals > 40000, `比對之筆數 ${nVals}`)
        assert.ok(nFallback > 50, `前提: 含權重和為 0(退回等權)之位置 ${nFallback}`)
    })

    it('C8-4 預設不變(回歸): 不給、undefined、null、\'time\' 與未有此選項之版本逐位相同——以研究成品所產之 10 組快照(sha256)與獨立參考解釘住, 各種給法之整份輸出相同; \'time\' 與 \'range\' 不讀 Volumn(Volumn 無效或缺者照算)', async function() {
        let variants = [undefined, {}, { weight: undefined }, { weight: null }, { weight: 'time' }]
        //快照: 每組各種給法之 sha256 皆同(快照為研究成品逐位相同之輸出, 不以現行程式碼重產)
        for (let s of SNAPS) {
            let a = GENS[s.gen](s.n, s.seed)
            for (let o of variants) {
                let rrs = await calcRangeCover(a, 'Close', { ...kpOf(s.len), ...(o || {}) })
                let full = new Array(s.n).fill(NaN)
                rrs[0].vs.forEach((v) => {
                    full[Number(v.time.slice(1))] = v.coverFrac
                })
                let sha = crypto.createHash('sha256').update(full.map((v) => (Number.isNaN(v) ? 'n' : String(v))).join(',')).digest('hex')
                assert.strictEqual(sha, s.sha, `${s.gen} len ${s.len} opt ${labelOf(o)}`)
            }
        }
        //各種給法之整份輸出(含多期、內建表、日線 14 與 intervalSec)相同, 且與獨立參考解相同
        for (let [nm, a] of Object.entries(SETS)) {
            for (let base of [{}, P14, { kp: { a: 3, b: 7, c: 42 } }, { intervalSec: 86400 }]) {
                let want = await calcRangeCover(a, 'Close', base)
                for (let o of variants) {
                    assert.deepStrictEqual(await calcRangeCover(a, 'Close', { ...base, ...(o || {}) }), want, `${nm} ${labelOf(base)} ${labelOf(o)}`)
                }
                for (let r of want) {
                    assertSameAsRef(r.vs, a, refCover(a, r.len), r.len, `${nm} ${r.period} 參考解`)
                }
            }
        }
        //'time' 與 'range' 不讀 Volumn: 去掉、改成無效值, 結果不變; 'volume' 則 reject
        let a = SETS_W.隨機
        let bad = a.map((b, i) => ({ ...b, Volumn: [NaN, -1, '5', null, undefined, {}][i % 6] }))
        let noVol = a.map((b) => {
            let c = { ...b }
            delete c.Volumn
            return c
        })
        for (let w of ['time', 'range']) {
            let want = await vsW(a, 14, w)
            assert.deepStrictEqual(await vsW(bad, 14, w), want, `${w} 不讀 Volumn(無效值)`)
            assert.deepStrictEqual(await vsW(noVol, 14, w), want, `${w} 不讀 Volumn(缺欄)`)
        }
        await assert.rejects(callW(bad, 14, 'volume'), (e) => e.message === msgVol)
        await assert.rejects(callW(noVol, 14, 'volume'), (e) => e.message === msgVol)
        //「不讀」: 以存取器計次, 'time' 與 'range' 一次都不讀; 'volume' 每根恰讀一次(對照)
        let nRead = 0
        let counted = a.slice(0, 40).map((b) => {
            let c = { ...b }
            Object.defineProperty(c, 'Volumn', {
                enumerable: true,
                get() {
                    nRead++
                    return b.Volumn
                },
            })
            return c
        })
        for (let w of ['time', 'range']) {
            await vsW(counted, 14, w)
            assert.strictEqual(nRead, 0, `${w} 不讀 Volumn`)
        }
        await vsW(counted, 14, 'volume')
        assert.strictEqual(nRead, 40, 'volume 每根讀一次')
    })

    it('C8-5 性質: 前段無涵蓋者(time 為 0)必為 0、全涵蓋者(time 為 1)必為 1(三種權重); 輸出為 0 ~ 1 之有限數; 量全為同一正整數 ⇒ volume 與 time 逐位相同; 量乘 2 之冪、價格乘 2 之冪 ⇒ volume 與 range 逐位不變; len 1 ⇒ 三種權重逐位相同', async function() {
        let nZeroSeen = 0
        let nOneSeen = 0
        let nDiffSeen = 0
        for (let [nm, a] of Object.entries(SETS_W)) {
            for (let len of [1, 3, 7, 14, 42]) {
                let t = await vsW(a, len, 'time')
                for (let w of ['volume', 'range']) {
                    let vs = await vsW(a, len, w)
                    assertFiniteRrs([{ period: 'x', vs }], ['coverFrac'], `${nm} len ${len} ${w}`)
                    vs.forEach((v, k) => {
                        assert.ok(v.coverFrac >= 0 && v.coverFrac <= 1, `${nm} len ${len} ${w}: ${v.coverFrac}`)
                        if (v.coverFrac !== t[k].coverFrac) {
                            nDiffSeen++
                        }
                        if (t[k].coverFrac === 0) {
                            nZeroSeen++
                            assert.strictEqual(v.coverFrac, 0, `${nm} len ${len} ${w} 第 ${k} 筆: time 為 0`)
                        }
                        if (t[k].coverFrac === 1) {
                            nOneSeen++
                            assert.strictEqual(v.coverFrac, 1, `${nm} len ${len} ${w} 第 ${k} 筆: time 為 1`)
                        }
                    })
                    if (len === 1) {
                        assert.deepStrictEqual(vs, t, `${nm} len 1 ${w} 同 time(前一根之權重除以自身為 1 或 0, 權重為 0 者退回等權)`)
                    }
                }
            }
        }
        assert.ok(nZeroSeen > 500 && nOneSeen > 500, `前提: time 為 0 之位置 ${nZeroSeen}、為 1 之位置 ${nOneSeen}`)
        assert.ok(nDiffSeen > 2000, `前提: 加權之值異於 time 之位置 ${nDiffSeen}(未實作加權者此數為 0)`)
        //量全為同一正整數 ⇒ 分子分母皆為整數, 精確 ⇒ 同 time
        for (let c of [1, 3, 1000]) {
            for (let [nm, a] of Object.entries({ 快照式: SETS_W.快照式, 整數格點: SETS_W.整數格點, 隨機: SETS_W.隨機 })) {
                let ac = a.map((b) => ({ ...b, Volumn: c }))
                for (let len of [3, 14, 42]) {
                    assert.deepStrictEqual(await vsW(ac, len, 'volume'), await vsW(ac, len, 'time'), `${nm} 量全為 ${c} len ${len}`)
                }
            }
        }
        //量乘 2 之冪: volume 逐位不變(各累加之項與和皆精確縮放); 價格乘 2 之冪: volume 與 range 逐位不變(涵蓋之判定與 High ÷ Low 皆不變)
        for (let [nm, a] of Object.entries({ 快照式: SETS_W.快照式, 隨機: SETS_W.隨機 })) {
            let v0 = await vsW(a, 14, 'volume')
            let r0 = await vsW(a, 14, 'range')
            for (let k of [-40, 30, 200]) {
                assert.deepStrictEqual(await vsW(scaleV(a, 2 ** k), 14, 'volume'), v0, `${nm} 量乘 2^${k}`)
                assert.deepStrictEqual(await vsW(scaleV(a, 2 ** k), 14, 'range'), r0, `${nm} 量乘 2^${k}: range 不讀量`)
                assert.deepStrictEqual(await vsW(scaleP(a, 2 ** k), 14, 'volume'), v0, `${nm} 價格乘 2^${k}`)
                assert.deepStrictEqual(await vsW(scaleP(a, 2 ** k), 14, 'range'), r0, `${nm} 價格乘 2^${k}: range`)
            }
        }
    })

    it('C8-6 對抗①大偏移而小變異: 價格 100、1e12、1e15 附近之半單位格點 ⇒ volume 逐位相同且同參考解; 1e12 附近之 range 權重量化(相對誤差約 1e-4 量級, 與 ln(1 + (High − Low) ÷ Low) 比)而涵蓋之判定仍精確; 量 1e15 量級(和超過 2^53)與 BigInt 精確式在 1e-14 內; 量 1e-9 量級與乘 2 之冪逐位相同、與乘 1e24 者在 1e-12 內; 價格與量為非正規數(5e-324 之整數倍)⇒ 同整數之結果; 價格 1e290 附近', async function() {
        //半單位格點(base + 0.5 × 整數, 於 100、1e12、1e15 皆精確表示)
        let walk = (base, n = 500) => {
            let rnd = mkRand(9)
            let j = 0
            return Array.from({ length: n }, (_, i) => {
                j = Math.max(-40, Math.min(40, j + Math.floor(rnd() * 5) - 2))
                let ch = Math.floor(rnd() * 4)
                let cl = Math.floor(rnd() * 4)
                return { time: `t${i}`, High: base + 0.5 * (j + ch), Low: base + 0.5 * (j - cl), Close: base + 0.5 * j, Volumn: 1 + Math.floor(rnd() * 1000) / 8 }
            })
        }
        let vols = walk(100).map((b) => b.Volumn)
        for (let len of [3, 14]) {
            let v100 = await vsW(walk(100), len, 'volume')
            assert.ok(valsOf(v100).some((x) => x > 0 && x < 1) && valsOf(v100).some((x) => x === 0), `前提 len ${len}: 有 0 與中間值`)
            for (let base of [1e12, 1e15]) {
                let a = walk(base)
                assert.deepStrictEqual(a.map((b) => b.Volumn), vols, '前提: 量相同')
                let vs = await vsW(a, len, 'volume')
                assert.deepStrictEqual(vs, v100, `volume: ${base} 附近同 100 附近 len ${len}`)
                assertSameAsRef(vs, a, refW(a, len, 'volume'), len, `volume ${base} len ${len}`)
                //range: 涵蓋之判定同 100 附近(零之位置同、一之位置同); 權重量化 ⇒ 值有微小之差
                let rb = await vsW(a, len, 'range')
                let r100 = await vsW(walk(100), len, 'range')
                assertSameAsRef(rb, a, refW(a, len, 'range'), len, `range ${base} len ${len}`)
                assert.deepStrictEqual(rb.map((v) => v.coverFrac === 0), r100.map((v) => v.coverFrac === 0), `range ${base}: 為 0 之位置同`)
            }
        }
        //1e12 附近之 range 權重之量化: 相對誤差之上界(High ÷ Low 之捨入 ≤ 1.2e-16, 比值減 1 約為 0.5 / 1e12 以上)
        {
            let a = walk(1e12)
            let worst = 0
            for (let b of a) {
                let span = b.High - b.Low
                if (span > 0) {
                    let exact = Math.log1p(span / b.Low)
                    worst = Math.max(worst, Math.abs(Math.log(b.High / b.Low) - exact) / exact)
                }
            }
            assert.ok(worst > 1e-6 && worst < 3e-4, `前提: 權重之相對誤差 ${worst}(JSDoc 載明約 1e-4 量級)`)
            let vs = await vsW(a, 14, 'range')
            let ref = a.map((b, t) => {
                if (t < 14) {
                    return NaN
                }
                let den = 0
                let num = 0
                for (let j = t - 14; j < t; j++) {
                    let wj = Math.log1p((a[j].High - a[j].Low) / a[j].Low)
                    den += wj
                    if (a[j].Low <= b.Close && b.Close <= a[j].High) {
                        num += wj
                    }
                }
                return den > 0 ? num / den : NaN
            })
            let maxDiff = 0
            vs.forEach((v, k) => {
                if (!Number.isNaN(ref[14 + k])) {
                    maxDiff = Math.max(maxDiff, Math.abs(v.coverFrac - ref[14 + k]))
                }
            })
            assert.ok(maxDiff < 1e-3, `1e12 附近 range 與精確權重之差 ${maxDiff}`)
        }
        //量 1e15 量級(整數, 和超過 2^53): 與 BigInt 精確式在 1e-14 內; 輸出為 0 ~ 1
        {
            let rnd = mkRand(5)
            let big = withVol(mkFuzz(300, 21), Array.from({ length: 300 }, () => 1e15 + Math.floor(rnd() * 1e6)))
            for (let len of [14, 28]) {
                let vs = await vsW(big, len, 'volume')
                let ex = refExact(big, len, big.map((b) => b.Volumn))
                let maxd = 0
                vs.forEach((v, k) => {
                    maxd = Math.max(maxd, Math.abs(v.coverFrac - ex[len + k]))
                    assert.ok(v.coverFrac >= 0 && v.coverFrac <= 1)
                })
                assert.ok(maxd < 1e-14, `量 1e15 量級 len ${len}: 與精確式差 ${maxd}`)
                assert.ok(len * 1e15 > 2 ** 53, '前提: 權重和超過 2^53')
                assert.ok(valsOf(vs).some((x) => x > 0 && x < 1), '前提: 有中間值')
            }
        }
        //量 1e-9 量級: 乘 2 之冪逐位相同; 與乘 1e24(成 1e15 量級)者在 1e-12 內
        {
            let rnd = mkRand(6)
            let tiny = withVol(mkFuzz(300, 22), Array.from({ length: 300 }, () => 1e-9 * (1 + rnd())))
            let v0 = await vsW(tiny, 14, 'volume')
            assert.ok(valsOf(v0).some((x) => x > 0 && x < 1))
            assertSameAsRef(v0, tiny, refW(tiny, 14, 'volume'), 14, '量 1e-9 量級')
            for (let k of [30, 80]) {
                assert.deepStrictEqual(await vsW(scaleV(tiny, 2 ** k), 14, 'volume'), v0, `乘 2^${k}`)
            }
            let up = await vsW(scaleV(tiny, 1e24), 14, 'volume')
            up.forEach((v, k) => {
                assert.ok(Math.abs(v.coverFrac - v0[k].coverFrac) < 1e-12, `乘 1e24 第 ${k} 筆`)
            })
        }
        //非正規數: 價格與量皆為 5e-324 之整數倍 ⇒ 與整數價格與整數量之結果逐位相同(次正規數之運算為精確之整數運算)
        {
            let u = 5e-324
            let ints = withVol(mkFuzz(250, 23), mkVolsInt(250, 24, 9))
            let sub = ints.map((b) => ({ ...b, High: b.High * u, Low: b.Low * u, Close: b.Close * u, Volumn: b.Volumn * u }))
            assert.ok(sub.every((b) => b.Low > 0 && b.High > 0), '前提: 價格為正之非正規數')
            for (let w of ['volume', 'range']) {
                for (let len of [3, 14]) {
                    assert.deepStrictEqual(await vsW(sub, len, w), await vsW(ints, len, w), `非正規數 ${w} len ${len}`)
                }
            }
        }
        //價格 1e290 附近: 乘 2 之冪(2^900)逐位不變
        {
            let a = SETS_W.快照式
            for (let w of ['volume', 'range']) {
                assert.deepStrictEqual(await vsW(scaleP(a, 2 ** 900), 14, w), await vsW(a, 14, w), `價格乘 2^900 ${w}`)
            }
        }
    })

    it('C8-7 對抗②退化之輸入: 全同之 K 線(寬窄皆然, 量為 0 亦然)⇒ 三種權重皆為 1; 窗內量全為 0 ⇒ volume 退回等權(同 time)、不輸出 NaN、vs 不中斷; 窗內全為零寬之 K 線 ⇒ range 退回等權; 涵蓋之根之權重為 0 而不涵蓋者為正 ⇒ 0; 權重和溢位(量 1e308)⇒ 以最大權重為單位重算; High ÷ Low 溢位(Low 為 5e-324)⇒ 權重取 ln(High) − ln(Low)', async function() {
        //全同之 K 線
        for (let [h, l, c] of [[101, 99, 100], [100, 100, 100], [1e300, 1e299, 5e299], [5e-324, 5e-324, 5e-324]]) {
            for (let vol of [0, 7, 1e308]) {
                let a = mkB(Array.from({ length: 120 }, () => [h, l, c])).map((b) => ({ ...b, Volumn: vol }))
                for (let w of ['time', 'volume', 'range']) {
                    for (let len of [1, 5, 42]) {
                        let vs = await vsW(a, len, w)
                        assert.strictEqual(vs.length, 120 - len)
                        assert.ok(vs.every((v) => v.coverFrac === 1), `全同 [${h}, ${l}, ${c}] 量 ${vol} ${w} len ${len}`)
                    }
                }
            }
        }
        //窗內量全為 0: 中段 60 根量為 0
        {
            let base = withVol(SETS_W.整數格點.slice(0, 200), mkVols(200, 31))
            let a = base.map((b, i) => (i >= 80 && i < 140 ? { ...b, Volumn: 0 } : b))
            for (let len of [1, 5, 14]) {
                let vs = await vsW(a, len, 'volume')
                let t = await vsW(a, len, 'time')
                assertSameAsRef(vs, a, refW(a, len, 'volume'), len, `量全為 0 之段 len ${len}`)
                let nFb = 0
                vs.forEach((v, k) => {
                    let i = len + k
                    assert.ok(Number.isFinite(v.coverFrac), `第 ${i} 根為有限數`)
                    if (i - len >= 80 && i <= 139) {
                        //窗(前段 [i − len, i − 1])全在量為 0 之段內 ⇒ 退回等權
                        nFb++
                        assert.strictEqual(v.coverFrac, t[k].coverFrac, `第 ${i} 根: 窗內量全為 0 ⇒ 同 time`)
                    }
                })
                assert.ok(nFb > 20 || len === 14, `前提 len ${len}: 退回等權之位置 ${nFb}`)
                assert.strictEqual(vs.length, a.length - len, 'vs 不中斷')
            }
            //窗內量全為 0 之前一根起量為正: 該窗只有一根權重為正者, 涵蓋與否決定 1 或 0
            let b = mkB([[10, 8, 9], [11, 9, 10], [12, 10, 11], [10.5, 8.5, 9.5]]).map((x, i) => ({ ...x, Volumn: i === 2 ? 3 : 0 }))
            //當根(第 4 根)收盤 9.5: 第 1 根 [8, 10] 涵蓋(量 0)、第 2 根 [9, 11] 涵蓋(量 0)、第 3 根 [10, 12] 不涵蓋(量 3) ⇒ 0; time 為 2/3
            assert.strictEqual((await vsW(b, 3, 'volume'))[0].coverFrac, 0)
            assert.strictEqual((await vsW(b, 3, 'time'))[0].coverFrac, 2 / 3)
            //涵蓋者之量為正、不涵蓋者之量為 0 ⇒ 1
            let c = b.map((x, i) => ({ ...x, Volumn: i === 2 ? 0 : 5 }))
            assert.strictEqual((await vsW(c, 3, 'volume'))[0].coverFrac, 1)
        }
        //零寬 K 線(High = Low): range 之權重為 0
        {
            let a = withVol(mkLine(300, 41), mkVols(300, 42))
            for (let len of [1, 3, 14]) {
                let vs = await vsW(a, len, 'range')
                let t = await vsW(a, len, 'time')
                assert.deepStrictEqual(vs, t, `單線(全為零寬)len ${len}: range 窗內權重和皆為 0 ⇒ 同 time`)
                assertSameAsRef(vs, a, refW(a, len, 'range'), len, `單線 range len ${len}`)
            }
            //混合: 零寬者涵蓋(收盤恰等於其價位)而寬者不涵蓋 ⇒ 0(零寬者之權重為 0); 寬者涵蓋 ⇒ 該根權重之比
            let m = [
                { time: 'a', High: 10, Low: 10, Close: 10 },
                { time: 'b', High: 30, Low: 20, Close: 25 },
                { time: 'c', High: 12, Low: 10, Close: 10 },
            ]
            assert.strictEqual((await vsW(m, 2, 'range'))[0].coverFrac, 0, '收盤 10: 零寬 a 涵蓋(權重 0)、b 不涵蓋 ⇒ 0')
            assert.strictEqual((await vsW(m, 2, 'time'))[0].coverFrac, 0.5)
            let m2 = [{ ...m[0] }, { time: 'b', High: 30, Low: 5, Close: 25 }, { time: 'c', High: 12, Low: 10, Close: 10 }]
            assert.strictEqual((await vsW(m2, 2, 'range'))[0].coverFrac, 1, 'b 涵蓋(5 ≤ 10 ≤ 30)、a 涵蓋(權重 0)⇒ 全部之權重皆涵蓋 ⇒ 1')
        }
        //權重和溢位(量極大): 全同之量 ⇒ 同 time; 隨機之大量與 BigInt 精確式在 1e-14 內; 輸出為有限數
        {
            let a = mkFuzz(300, 51)
            let eq = withVol(a, Array.from({ length: 300 }, () => 1.7e308))
            for (let len of [2, 14]) {
                assert.deepStrictEqual(await vsW(eq, len, 'volume'), await vsW(a, len, 'time'), `量全為 1.7e308 len ${len}: 和溢位 ⇒ 同 time`)
            }
            let rnd = mkRand(52)
            let hugeVols = Array.from({ length: 300 }, () => Math.floor((1 + rnd()) * 2 ** 1022) * 1)
            let big = withVol(a, hugeVols)
            assert.ok(hugeVols.every((x) => Number.isFinite(x) && x > 4e307), '前提: 量皆為有限之大數')
            assert.ok(hugeVols[0] + hugeVols[1] + hugeVols[2] + hugeVols[3] === Infinity, '前提: 前段之和溢位')
            for (let len of [4, 14]) {
                let vs = await vsW(big, len, 'volume')
                let ex = refExact(big, len, hugeVols)
                let maxd = 0
                vs.forEach((v, k) => {
                    assert.ok(Number.isFinite(v.coverFrac) && v.coverFrac >= 0 && v.coverFrac <= 1, `第 ${len + k} 根: ${v.coverFrac}`)
                    maxd = Math.max(maxd, Math.abs(v.coverFrac - ex[len + k]))
                })
                assert.ok(maxd < 1e-14, `溢位之重算 len ${len}: 與精確式差 ${maxd}`)
                assert.ok(valsOf(vs).some((x) => x > 0 && x < 1), '前提: 有中間值')
            }
            //溢位與否之邊界: 量為 MAX_VALUE 之一半(兩根之和恰為 MAX_VALUE, 不溢位)與其下一個之兩倍
            let half = Number.MAX_VALUE / 2
            let b2 = withVol(mkB([[10, 8, 9], [11, 9, 10], [10.5, 8.5, 9.5]]), [half, half, 1])
            assert.strictEqual((await vsW(b2, 2, 'volume'))[0].coverFrac, 1, '兩根皆涵蓋(各 MAX/2, 和為 MAX 不溢位)')
            let b3 = withVol(mkB([[10, 8, 9], [11, 9, 10], [10.5, 8.5, 9.5]]), [Number.MAX_VALUE, Number.MAX_VALUE, 1])
            assert.strictEqual((await vsW(b3, 2, 'volume'))[0].coverFrac, 1, '兩根皆涵蓋(和溢位, 重算)')
            //一根涵蓋(a: [8, 10] 含 9.5)、一根不涵蓋(b: [20, 30]), 量皆為 MAX_VALUE ⇒ 和溢位、重算後為 1 ÷ 2
            let b4 = withVol(mkB([[10, 8, 9], [30, 20, 25], [10.5, 8.5, 9.5]]), [Number.MAX_VALUE, Number.MAX_VALUE, 1])
            assert.strictEqual((await vsW(b4, 2, 'volume'))[0].coverFrac, 0.5, '一根涵蓋、一根不涵蓋(和溢位, 重算)')
            //重算之累加次序同未溢位者(各權重除以最大者後由左至右逐根累加): 量 3B、B、B(B = 2^1022, 和溢位), 僅第一根涵蓋 ⇒ 1 ÷ (1 + 1/3 + 1/3) = 0.6000000000000001, 非精確比值 0.6
            let B = 2 ** 1022
            let b5 = withVol(mkB([[10, 5, 7], [30, 20, 25], [30, 20, 25], [8, 6, 7]]), [3 * B, B, B, 1])
            assert.ok(Number.isFinite(3 * B) && 3 * B + B + B === Infinity && 1 / (1 + 1 / 3 + 1 / 3) !== 3 / 5, '前提: 和溢位而各量有限, 兩種算法之結果可分')
            assert.strictEqual((await vsW(b5, 3, 'volume'))[0].coverFrac, 1 / (1 + 1 / 3 + 1 / 3), '溢位重算之逐根累加')
        }
        //High ÷ Low 溢位: Low 為 5e-324、High 為 1.7e308
        {
            let a = [
                { time: 'a', High: 1.7e308, Low: 5e-324, Close: 1 },
                { time: 'b', High: 1.7e308, Low: 5e-324, Close: 2 },
                { time: 'c', High: 10, Low: 1, Close: 5 },
                { time: 'd', High: 3, Low: 1, Close: 2 },
            ]
            assert.ok(!Number.isFinite(1.7e308 / 5e-324), '前提: High ÷ Low 溢位')
            let vs = await vsW(a, 3, 'range')
            assert.strictEqual(vs.length, 1)
            assert.ok(Number.isFinite(vs[0].coverFrac) && vs[0].coverFrac >= 0 && vs[0].coverFrac <= 1)
            assertSameAsRef(vs, a, refW(a, 3, 'range'), 3, 'High ÷ Low 溢位')
            assert.strictEqual(vs[0].coverFrac, 1, '三根皆涵蓋收盤 2 ⇒ 1')
            //c 改為 [3, 10](不涵蓋收盤 2): 溢位之兩根之權重各為 ln(High) − ln(Low)
            let a3 = a.map((b) => (b.time === 'c' ? { ...b, Low: 3 } : b))
            let w1 = Math.log(1.7e308) - Math.log(5e-324)
            assert.ok(Number.isFinite(w1) && w1 > 1000)
            let vs3 = await vsW(a3, 3, 'range')
            assert.strictEqual(vs3[0].coverFrac, (w1 + w1) / (w1 + w1 + Math.log(10 / 3)))
            assert.ok(vs3[0].coverFrac > 0.99 && vs3[0].coverFrac < 1)
        }
    })

    it('C8-8 對抗③參數之極端: len 1(三種權重同 time)、len = n − 1(恰 1 筆)、len = n 與大於 n ⇒ []、len 2000 與 n − 1(1999 附近)、len 為安全整數之上限 ⇒ []; 數字字串之 len; 空陣列、單根、兩根; 全部量為 0 之 len 1', async function() {
        let a = SETS_W.快照式
        for (let w of ['volume', 'range']) {
            //len 1: 前一根之權重除以自身為 1(權重為 0 者退回等權) ⇒ 同 time
            assert.deepStrictEqual(await vsW(a, 1, w), await vsW(a, 1, 'time'), `len 1 ${w}`)
            assert.ok((await vsW(a, 1, w)).some((v) => v.coverFrac === 0) && (await vsW(a, 1, w)).some((v) => v.coverFrac === 1))
            //len = n − 1: 恰 1 筆; len = n 與大於 n: []
            let n = a.length
            let v1 = await vsW(a, n - 1, w)
            assert.strictEqual(v1.length, 1)
            assertSameAsRef(v1, a, refW(a, n - 1, w), n - 1, `len n − 1 ${w}`)
            assert.deepStrictEqual(await vsW(a, n, w), [])
            assert.deepStrictEqual(await vsW(a, n + 1, w), [])
            assert.deepStrictEqual(await vsW(a, Number.MAX_SAFE_INTEGER, w), [])
            //數字字串之 len
            assert.deepStrictEqual(await vsW(a, '14', w), await vsW(a, 14, w), `len '14' ${w}`)
            //len 2000 與 n − 1
            let big = withVol(snapBars(2300, 9), mkVols(2300, 10))
            assertSameAsRef(await vsW(big, 2000, w), big, refW(big, 2000, w), 2000, `len 2000 ${w}`)
            assertSameAsRef(await vsW(big, 2299, w), big, refW(big, 2299, w), 2299, `len 2299(n − 1) ${w}`)
            //空陣列、單根、兩根
            for (let len of [1, 2, 42]) {
                assert.deepStrictEqual(await vsW([], len, w), [], `空陣列 ${w} len ${len}`)
                assert.deepStrictEqual(await vsW(withVol(mkB([[100, 90, 95]]), [3]), len, w), [], `單根 ${w} len ${len}`)
                assert.deepStrictEqual(await vsW(withVol(mkB([[100, 90, 95], [200, 90, 200]]), [3, 4]), len, w).then((x) => x.length), len === 1 ? 1 : 0, `兩根 ${w} len ${len}`)
            }
        }
        //len 1 且量全為 0: 退回等權(同 time)
        let z = a.map((b) => ({ ...b, Volumn: 0 }))
        assert.deepStrictEqual(await vsW(z, 1, 'volume'), await vsW(a, 1, 'time'))
        assert.deepStrictEqual(await vsW(z, 14, 'volume'), await vsW(a, 14, 'time'), '全部量為 0 ⇒ 全部退回等權')
        //空陣列之回傳結構
        assert.deepStrictEqual(await calcRangeCover([], 'Close', { weight: 'volume' }), [{ period: '7day', len: 42, vs: [] }])
    })

    it('C8-9 對抗④選項之無效值: opt.weight 給了而不是 \'time\'、\'volume\'、\'range\'(大小寫、空白、其他字串、原型鏈之名稱、非字串、包裝物件)⇒ reject 固定訊息(不含傳入之值、不改用預設、debug 為 true 亦不警告); undefined 與 null 為未給; 存取器拋錯亦 reject(不洩漏); 次序: arr 之型別、opt 本身、opt.intervalSec、opt.kp 先於 opt.weight, opt.weight 先於各根之檢核', async function() {
        let bads = ['TIME', 'Time', 'VOLUME', 'Volume', 'RANGE', 'Range', 'tim', 'times', 'vol', 'volumn', 'volumes', 'amp', 'amplitude', 'equal', 'uniform', 'close', 'hl', ' time', 'time ', ' volume', 'volume ', 'range ', 'time\n', '', ' ', 'time,volume', 'volume|range', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'length', 0, 1, -1, NaN, Infinity, true, false, [], ['volume'], ['time'], {}, { weight: 'volume' }, Object('volume'), Object('time'), Object('range'), 10n, Symbol('volume'), () => 'volume']
        assert.strictEqual(bads.length, 51, '無效值之種數(規則帳本 R-RCV-10 載 51 種)')
        let base = await calcRangeCover(arr, 'Close', P14)
        let logs = []
        for (let v of bads) {
            await assert.rejects(calcRangeCover(arr, 'Close', { ...P14, weight: v }), (e) => e.message === msgW, `weight ${labelOf(v)}`)
            await assert.rejects(calcRangeCover(arr, 'Close', { ...P14, weight: v, debug: true, funLog: (m) => logs.push(m) }), (e) => e.message === msgW, `weight ${labelOf(v)} debug`)
        }
        assert.deepStrictEqual(logs, [], 'debug 為 true 時 reject 亦不警告')
        //訊息不含傳入之值
        await assert.rejects(calcRangeCover(arr, 'Close', { weight: 'SENTINEL-w42' }), (e) => e.message === msgW && !e.message.includes('SENTINEL'))
        //未給: undefined 與 null
        for (let v of [undefined, null]) {
            assert.deepStrictEqual(await calcRangeCover(arr, 'Close', { ...P14, weight: v }), base, `weight ${labelOf(v)} 視為未給`)
        }
        //合格: time 同預設, volume 與 range 不同(鑑別前提)
        assert.deepStrictEqual(await calcRangeCover(arr, 'Close', { ...P14, weight: 'time' }), base)
        assert.notDeepStrictEqual(await calcRangeCover(arr, 'Close', { ...P14, weight: 'volume' }), base, '前提: volume 於此資料不同')
        assert.notDeepStrictEqual(await calcRangeCover(arr, 'Close', { ...P14, weight: 'range' }), base, '前提: range 於此資料不同')
        //次序
        let badData = mkBars(60, 2)
        badData[20] = { ...badData[20], Close: NaN }
        await assert.rejects(calcRangeCover(badData, 'Close', { weight: 'x' }), (e) => e.message === msgW, 'weight 無效先於資料')
        await assert.rejects(calcRangeCover(badData, 'Close', { weight: 'volume' }), (e) => e.message === msgArr, 'weight 有效時資料之訊息照舊')
        await assert.rejects(calcRangeCover(null, 'Close', { weight: 'x' }), (e) => e.message === msgNotArr)
        await assert.rejects(calcRangeCover(arr, 'Close', { weight: 'x', intervalSec: 'abc' }), (e) => e.message === msgIv)
        await assert.rejects(calcRangeCover(arr, 'Close', { weight: 'x', kp: { a: { len: 5 } } }), (e) => e.message === msgKp)
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        for (let o of [[], 5, 'x', () => {}, new Map(), rv.proxy, Object.create({ weight: 'volume' })]) {
            await assert.rejects(calcRangeCover(arr, 'Close', o), (e) => e.message === msgOpt, `opt ${labelOf(o)}`)
        }
        //存取器拋錯: reject 固定訊息(不洩漏拋出之訊息)
        let o = { ...P14 }
        Object.defineProperty(o, 'weight', {
            enumerable: true,
            get() {
                throw new Error('SECRET-boom')
            },
        })
        await assert.rejects(calcRangeCover(arr, 'Close', o), (e) => e.message === msgW && !e.message.includes('SECRET'))
        //無原型之一般物件與凍結之 opt 可用, 不改寫呼叫端之 opt
        let rc = await calcRangeCover(arr, 'Close', { ...P14, weight: 'volume' })
        assert.deepStrictEqual(await calcRangeCover(arr, 'Close', Object.assign(Object.create(null), { ...P14, weight: 'volume' })), rc)
        let frozen = Object.freeze({ ...P14, weight: 'volume' })
        assert.deepStrictEqual(await calcRangeCover(arr, 'Close', frozen), rc)
        assert.strictEqual(JSON.stringify(frozen), JSON.stringify({ ...P14, weight: 'volume' }))
        //期別表之值內之 weight 鍵忽略(值為參數物件者本就 reject)
        await assert.rejects(calcRangeCover(arr, 'Close', { kp: { x: { len: 7, weight: 'volume' } } }), (e) => e.message === msgKp)
    })

    it('C8-10 輸入檢核(Volumn): weight 為 \'volume\' 時 Volumn 須為不小於 0 之有限數(數字字串、null、缺、NaN、±Infinity、負、物件、布林、包裝物件、BigInt 皆 reject), 任一根(首、中、末、索引小於 len 者、n 不大於 len 者)無效整批 reject、訊息固定不含值; 0 與 −0 可; 同一根先檢 High、Low、Close 與次序後檢 Volumn, 不同根較前者先判', async function() {
        let a0 = SETS_W.隨機.slice(0, 60)
        for (let bad of [-1, -1e-300, NaN, Infinity, -Infinity, '5', '', null, undefined, true, false, {}, [], [5], 10n, Object(5)]) {
            for (let k of [0, 5, 30, 59]) {
                let a = a0.map((b) => ({ ...b }))
                a[k] = { ...a[k], Volumn: bad }
                await assert.rejects(callW(a, 14, 'volume'), (e) => e.message === msgVol, `Volumn ${labelOf(bad)} 於第 ${k} 根`)
                await assert.rejects(callW(a, 5, 'volume'), (e) => e.message === msgVol, `Volumn ${labelOf(bad)} 於第 ${k} 根(len 5)`)
            }
        }
        //缺欄
        let nov = a0.map((b) => ({ ...b }))
        delete nov[7].Volumn
        await assert.rejects(callW(nov, 14, 'volume'), (e) => e.message === msgVol)
        //n 不大於 len 與索引小於 len 之根亦檢核
        await assert.rejects(callW(a0.slice(0, 10).map((b, i) => (i === 3 ? { ...b, Volumn: -1 } : b)), 14, 'volume'), (e) => e.message === msgVol, 'n 小於 len')
        await assert.rejects(callW(a0.map((b, i) => (i === 2 ? { ...b, Volumn: NaN } : b)), 14, 'volume'), (e) => e.message === msgVol, '索引小於 len')
        //空陣列為無資料
        assert.deepStrictEqual(await vsW([], 14, 'volume'), [])
        //0 與 −0 可: 量全為 −0 同全為 0
        let z0 = a0.map((b) => ({ ...b, Volumn: 0 }))
        let zn = a0.map((b) => ({ ...b, Volumn: -0 }))
        assert.deepStrictEqual(await vsW(zn, 14, 'volume'), await vsW(z0, 14, 'volume'))
        assert.deepStrictEqual(await vsW(zn, 14, 'volume'), await vsW(a0, 14, 'time'))
        //訊息不含傳入之值
        await assert.rejects(callW(a0.map((b, i) => (i === 3 ? { ...b, Volumn: 'SENTINEL-vol' } : b)), 14, 'volume'), (e) => e.message === msgVol && !e.message.includes('SENTINEL'))
        //同一根之次序: 欄位(High、Low、Close)先於次序先於 Volumn
        let mk3 = (patch0, patch1) => {
            let a = a0.map((b) => ({ ...b }))
            a[3] = { ...a[3], ...patch0 }
            a[6] = { ...a[6], ...patch1 }
            return a
        }
        await assert.rejects(callW(mk3({ Close: NaN, Volumn: -1 }, {}), 14, 'volume'), (e) => e.message === msgArr, '同一根: Close 無效先於 Volumn')
        await assert.rejects(callW(mk3({ High: 1, Low: 0.5, Close: 2, Volumn: -1 }, {}), 14, 'volume'), (e) => e.message === msgOrd, '同一根: 次序違反先於 Volumn')
        await assert.rejects(callW(mk3({ Volumn: -1 }, { Close: NaN }), 14, 'volume'), (e) => e.message === msgVol, '較前之根之 Volumn 先於較後之根之價格')
        await assert.rejects(callW(mk3({ Close: NaN }, { Volumn: -1 }), 14, 'volume'), (e) => e.message === msgArr, '較前之根之價格先於較後之根之 Volumn')
        //weight 為 time 或 range 時 Volumn 無效不拒(見 C8-4); 價格無效仍拒
        for (let w of ['time', 'range']) {
            await assert.rejects(callW(mk3({ Close: NaN }, {}), 14, w), (e) => e.message === msgArr, `${w} 價格無效仍拒`)
        }
    })

    it('C8-11 與 opt.intervalSec、opt.kp、多期並用: 標籤、len 與輸出之欄不因權重而變; 各期共用同一權重且各期獨立(同單期呼叫); 期別值為參數物件者照舊 reject', async function() {
        let a = SETS_W.快照式
        for (let w of ['time', 'volume', 'range']) {
            //intervalSec: 根數不變、標籤換算
            let rk = (await calcRangeCover(a, 'Close', { intervalSec: 86400, weight: w }))[0]
            assert.strictEqual(rk.period, '42day')
            assert.strictEqual(rk.len, 42)
            assert.deepStrictEqual(rk.vs, (await calcRangeCover(a, 'Close', { weight: w }))[0].vs)
            assert.deepStrictEqual(Object.keys(rk), ['period', 'len', 'vs'])
            assert.deepStrictEqual(Object.keys(rk.vs[0]), ['time', 'coverFrac'])
            //多期
            let kp = { a: 3, b: '14', c: 28, d: 1 }
            let rrs = await calcRangeCover(a, 'Close', { kp, weight: w })
            assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 3], ['b', 14], ['c', 28], ['d', 1]])
            for (let [i, len] of [[0, 3], [1, 14], [2, 28], [3, 1]]) {
                assert.deepStrictEqual(rrs[i].vs, await vsW(a, len, w), `${w} 期 ${i} 同單期呼叫`)
                assertSameAsRef(rrs[i].vs, a, refW(a, len, w), len, `${w} 期 ${i}`)
            }
        }
        //日線 14 與 28(經確認之設定: 日線 28 日之 volume)
        let r28 = await calcRangeCover(a, 'Close', { kp: { '28day': 28 }, weight: 'volume' })
        assert.deepStrictEqual(r28.map((r) => [r.period, r.len]), [['28day', 28]])
        assertSameAsRef(r28[0].vs, a, refW(a, 28, 'volume'), 28, '28day volume')
        //4 小時線之毫秒時刻字串、非遞增之 time 原樣帶出
        let odd = SETS_W.隨機.slice(0, 80).map((b, i) => ({ ...b, time: i % 2 ? `2020-01-0${(i % 9) + 1}T00:00:00` : '1577836800000' }))
        let vo = await vsW(odd, 14, 'volume')
        assert.deepStrictEqual(vo.map((v) => v.time), odd.slice(14).map((b) => b.time))
        //期別值為參數物件者(含 weight 鍵)照舊 reject; 非預期之 opt.kp 照舊視為未給
        await assert.rejects(calcRangeCover(a, 'Close', { kp: { x: { len: 7 } }, weight: 'volume' }), (e) => e.message === msgKp)
        assert.deepStrictEqual(await calcRangeCover(a, 'Close', { kp: { x: 0 }, weight: 'volume' }), await calcRangeCover(a, 'Close', { weight: 'volume' }))
        //opt.debug 為 true 時 opt.kp 之警告照舊(固定詞彙、不含值), weight 之 reject 不警告
        getOptReader.resetWarned()
        let logs = []
        await calcRangeCover(a, 'Close', { kp: { x: 0 }, weight: 'volume', debug: true, funLog: (m) => logs.push(m) })
        assert.strictEqual(logs.length, 1)
        assert.ok(logs[0].includes('opt.kp'))
        getOptReader.resetWarned()
    })

    it('C8-12 因果(volume 與 range): 只用當根(含)以前之資料(含量), 第 t 根之後依根而異地改動, 其前之輸出逐值不變而其後有變; 以第 t 根截斷之輸出同完整序列之前段', async function() {
        for (let w of ['volume', 'range']) {
            assert.notDeepStrictEqual(await calcRangeCover(arr, 'Close', { ...P14, weight: w }), await calcRangeCover(arr, 'Close', P14), `前提: ${w} 之輸出異於 time(未實作加權者相同)`)
            await assertCausal((a) => calcRangeCover(a, 'Close', { ...P14, weight: w }), arr, 300, [100, 280, 450, 600], `${w} len 14`)
            await assertCausal((a) => calcRangeCover(a, 'Close', { weight: w }), arr, 400, [380, 450, 600], `${w} 內建 42 根`)
        }
    })

    it('C8-13 opt 之每個鍵單次呼叫只讀一次(V11): weight、kp、intervalSec、debug 各讀 1 次(經 getOwnPropertyDescriptor); 讀得之值即使用之值(第 934 項: resolvePeriods 沿用本函數之讀取器)', async function() {
        let reads = []
        let px = new Proxy({ kp: { '14day': 14 }, weight: 'volume', intervalSec: 86400 }, {
            get(t, k, r) {
                reads.push(String(k))
                return Reflect.get(t, k, r)
            },
            getOwnPropertyDescriptor(t, k) {
                reads.push(String(k))
                return Reflect.getOwnPropertyDescriptor(t, k)
            },
            has(t, k) {
                reads.push(String(k))
                return Reflect.has(t, k)
            },
        })
        let r = await calcRangeCover(arr, 'Close', px)
        assert.deepStrictEqual(r, await calcRangeCover(arr, 'Close', { kp: { '14day': 14 }, weight: 'volume' }))
        for (let k of ['weight', 'kp', 'intervalSec', 'debug']) {
            assert.strictEqual(reads.filter((x) => x === k).length, 1, `opt.${k} 只讀一次`)
        }
        //只讀宣告之鍵(opt.weight 為新增之宣告鍵)
        let allowed = new Set(['kp', 'intervalSec', 'debug', 'funLog', 'weight'])
        assert.deepStrictEqual([...new Set(reads)].filter((k) => !allowed.has(k)), [])
    })

})
