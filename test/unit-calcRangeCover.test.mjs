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
        assert.deepStrictEqual(logs[0].meta, { fn: 'w-data-trade resolvePeriods', reason: 'invalid', key: 'kp' })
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
