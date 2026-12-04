import assert from 'assert'
import crypto from 'crypto'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import calcDirChangeAdp from '../src/calcDirChangeAdp.mjs'
import periodInfo from '../src/periodInfo.mjs'
import { spanLabelOf } from '../src/resolvePeriods.mjs'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc, genFlat, genUp, genDown, ohlcFromCloses, valuesOf, assertNear } from './unit-setup.mjs'
import { mkBars, mkRand, labelOf, assertFiniteRrs, assertCausal } from './unit-setupFeat.mjs'


//規格來源: src/calcDirChangeAdp.mjs 之 JSDoc(自適應門檻方向改變法; 依使用端經確認之版本逐位重現)
//  A1 記號: rr(j) = (High(j) − Low(j)) / Close(j); 視窗 W(k, len) = 第 k−len+1 ~ k 根(含當根); 門檻 th(k) = mult × [rr 於 W(k, len) 之平均]
//  A2 狀態機: 自第 len−1 根起算, 起始假設上漲(m = +1)、ext = 該根 Close, 該根無輸出; 上漲中 Close > ext 則更新 ext, 否則 Close <= ext×(1−th(k)) 翻轉為下跌; 下跌中 Close < ext 則更新 ext, 否則 Close >= ext×(1+th(k)) 翻轉為上漲; 翻轉時轉折點 tp = 翻轉前之 ext、ext = 該根 Close
//  A3 輸出 dirRun(第 k 根, 自第一次翻轉之根起) = |ln(Close(k) / tp)| ÷ ln(1 + th(k)); 不帶正負號; 分母用當根之門檻; 第一次翻轉前無值
//  A4 退化: ln(1 + th) 不大於 0 ⇒ dirRun 為 0; th >= 1 ⇒ 上漲中不再翻轉; Close/tp 溢位或下溢 ⇒ 以兩個對數之差計; 各欄皆為有限數值
//  A5 週期表 { len, mult }: 內建 { '14day': { len: 84, mult: 1 } }; opt.intervalSec 根數與倍數不變、標籤換算; opt.kp 直接採用(值須為 { len, mult })
//  A6 輸入: arr 須為陣列(否則 reject `invalid arr: must be an array`, 排程第 880 項之全庫判準; 空陣列為無資料); High、Low、Close 須為正之有限數且 Low <= Close <= High, 任一根無效即整批 reject; 無其他選項


let msgArr = 'invalid arr: must have a positive finite High, Low and Close in every element'
let msgOrd = 'invalid arr: must have Low <= Close <= High in every element'
let msgNotArr = 'invalid arr: must be an array'
let msgKp = 'invalid opt.kp: must be an object of { len, mult } with a positive integer len and a positive number mult'
let msgIv = 'invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000'
let msgOpt = 'invalid opt: must be a readable object'

//P14, 日線之 14 根、倍數 1(使用端經確認之設定; 不在內建表)
let P14 = { kp: { '14day': { len: 14, mult: 1 } } }

//kpOf, 單一期別之 opt.kp
let kpOf = (len, mult) => ({ kp: { x: { len, mult } } })

//mkB, 由 [High, Low, Close] 組 K 線(time 為序號字串)
let mkB = (rows) => rows.map(([h, l, c], i) => ({ time: `t${String(i).padStart(4, '0')}`, High: h, Low: l, Close: c }))

//refAdp, 參考解(依 A1 ~ A3 之定義式逐步算; 與被測實作之寫法不同: 平均以 slice 與 reduce 取、倍數後乘、翻轉以 Close/ext 之比與 1∓th 比較、對數差以兩個對數相減、分母以 Math.log(1 + th)); 傳回 [{ i, v, flip, up }]: flip 為該根是否為翻轉之根、up 為該根處理後之方向
let refAdp = (arr, len, mult) => {
    let ratio = arr.map((b) => (b.High - b.Low) / b.Close)
    let out = []
    let up = null //null: 尚未起始
    let ext = null
    let tp = null
    for (let k = len - 1; k < arr.length; k++) {
        let w = ratio.slice(k - len + 1, k + 1)
        let th = mult * (w.reduce((a, x) => a + x, 0) / w.length)
        let c = arr[k].Close
        let flip = false
        if (up === null) {
            up = true
            ext = c
        }
        else if (up) {
            if (c > ext) {
                ext = c
            }
            else if (c / ext <= 1 - th) {
                up = false
                tp = ext
                ext = c
                flip = true
            }
        }
        else if (c < ext) {
            ext = c
        }
        else if (c / ext >= 1 + th) {
            up = true
            tp = ext
            ext = c
            flip = true
        }
        if (tp !== null) {
            let d = Math.log(1 + th)
            out.push({ i: k, v: d > 0 ? Math.abs(Math.log(c) - Math.log(tp)) / d : 0, flip, up })
        }
    }
    return out
}

//assertSameAsRef, 某期之 vs 與參考解逐根相同(time 對齊、筆數相同、值相對差不大於 tol)
let assertSameAsRef = (vs, arr, ref, msg, tol = 1e-9) => {
    assert.strictEqual(vs.length, ref.length, `${msg} 筆數`)
    vs.forEach((v, k) => {
        assert.strictEqual(v.time, arr[ref[k].i].time, `${msg} 第 ${k} 筆 time`)
        assertNear(v.dirRun, ref[k].v, tol, `${msg} 第 ${k} 筆(根 ${ref[k].i}) dirRun`)
    })
}

//snapBars, 快照用之確定性資料(只用四則運算與亂數, 不用超越函數; 與產生快照之腳本相同)
let snapBars = (n, seed, vol = 0.02) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        let z = rnd() + rnd() + rnd() + rnd() - 2
        let burst = rnd() < 0.04 ? (rnd() - 0.6) * 5 : 0
        let cl = c * (1 + (z + burst) * vol)
        let hi = Math.max(c, cl) * (1 + rnd() * vol * 0.8)
        let lo = Math.min(c, cl) * (1 - rnd() * vol * 0.8)
        arr.push({ time: `t${i}`, High: hi, Low: lo, Close: cl })
        c = cl
    }
    return arr
}

//SNAPS, 逐位對拍快照: 以使用端經確認之成品(其兩個常數 c、rangeWin 改為各組之 mult、len, 其餘逐字不變)於 snapBars 所產之輸出, 取各根之值(第一次翻轉前以 n 表示、其餘為 String(值))以逗號串接之 sha256; 快照不得以現行程式碼重產
let SNAPS = [
    { len: 14, mult: 1, n: 1500, seed: 1, vol: 0.02, nVal: 1483, first: 17, sha: '08154f4f3c65603fbbc25d252603c174063f1e9a6195b4111e36242ad0a68468', head: [1.0486559296149696, 0.8242320605717919, 0.6762437393040698] },
    { len: 14, mult: 0.5, n: 1500, seed: 1, vol: 0.02, nVal: 1485, first: 15, sha: '98ee7a4f371c93e0a2258ba94bc49ecd6bec3c3e0bfc5047eea55edcda71576c', head: [1.0753675015015884, 0.1360752349379677, 2.0806107535839375] },
    { len: 84, mult: 1, n: 3000, seed: 2, vol: 0.02, nVal: 2911, first: 89, sha: '55c191754f9246b9422b1968ae983ff1ef14836892adc47a056fa9ea110dad92', head: [1.1776914662102143, 1.8993670729533858, 1.6090801861169444] },
    { len: 5, mult: 2, n: 1500, seed: 3, vol: 0.03, nVal: 1455, first: 45, sha: '50d25fad8323d5f5c051094b00668d8bff2abf5928983f54379656ab28b24d7d', head: [1.1564648668284554, 0.9535733553457499, 1.1498087784557947] },
    { len: 1, mult: 1, n: 1200, seed: 4, vol: 0.02, nVal: 1196, first: 4, sha: '07831b9d7d11fb464d2fb3610a0d87c609a0354c8bb99b46cf4463bdd2f7ccf9', head: [1.22212865872144, 0.9523303200890135, 1.4266674953731753] },
    { len: 30, mult: 1.5, n: 2000, seed: 5, vol: 0.01, nVal: 1937, first: 63, sha: 'ae59389de04e9841f32d9189d1a980efd66ea523d619baae733f0f24048f45ad', head: [1.1739304888149973, 0.8376470877595388, 0.7128618057590288] },
]


describe('calcDirChangeAdp', function() {

    let arr = mkBars(700, 3)

    it('A5 回傳結構: 內建週期表只有 14day(84 根、倍數 1)、各期之鍵為 period、len、vs, 各筆之欄為 time、dirRun(無他欄); 聚合匯出', async function() {
        let rrs = await calcDirChangeAdp(arr, 'Close')
        assert.strictEqual(rrs.length, 1)
        assert.deepStrictEqual(Object.keys(rrs[0]), ['period', 'len', 'vs'])
        assert.strictEqual(rrs[0].period, '14day')
        assert.strictEqual(rrs[0].len, 84)
        assert.ok(rrs[0].vs.length > 100, `輸出筆數 ${rrs[0].vs.length}`)
        assertFiniteRrs(rrs, ['dirRun'], '內建表')
        assertSameAsRef(rrs[0].vs, arr, refAdp(arr, 84, 1), '內建表之值同窗 84、倍數 1 之參考解')
        assert.deepStrictEqual(rrs[0].vs, (await calcDirChangeAdp(arr, 'Close', kpOf(84, 1)))[0].vs)
        assert.strictEqual(wdt.calcDirChangeAdp, calcDirChangeAdp)
        assert.strictEqual(typeof calcDirChangeAdp(arr, 'Close').then, 'function')
        assert.deepStrictEqual(periodInfo('14day'), { period: '14day', bars: 84, spanSec: 84 * 14400 })
    })

    it('A2 手算例: len 2、倍數 1、各根振幅比皆為 0.1(門檻 0.1)之 6 根 ⇒ 第 3、4、5 根各一筆(下跌翻轉、續創新低、上漲翻轉)', async function() {
        //第 1 根(索引 1)為第一根有完整視窗者: m = +1、ext = 110; 第 2 根 120 創新高 ext = 120; 第 3 根 100 <= 120 × 0.9 ⇒ 翻轉為下跌(tp = 120、ext = 100)
        //第 4 根 90 創新低 ext = 90; 第 5 根 100 >= 90 × 1.1 ⇒ 翻轉為上漲(tp = 90、ext = 100)
        let a = mkB([[105, 95, 100], [115.5, 104.5, 110], [126, 114, 120], [105, 95, 100], [94.5, 85.5, 90], [105, 95, 100]])
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(2, 1)))[0]
        assert.deepStrictEqual(r.vs.map((v) => v.time), ['t0003', 't0004', 't0005'])
        assertNear(r.vs[0].dirRun, Math.log(1.2) / Math.log(1.1), 1e-12, '第 3 根(翻轉當根, tp = 120)')
        assertNear(r.vs[1].dirRun, Math.log(4 / 3) / Math.log(1.1), 1e-12, '第 4 根(續創新低, tp = 120)')
        assertNear(r.vs[2].dirRun, Math.log(100 / 90) / Math.log(1.1), 1e-12, '第 5 根(翻轉為上漲, tp = 90)')
    })

    it('A2/A3 手算例(二進位可精確表示之邊界): 門檻 0.5 恰等於邊界 ⇒ 含等號即翻轉; 下跌翻轉當根 dirRun = ln2/ln1.5(大於 1), 上漲翻轉當根恰為 1(對數上下不對稱)', async function() {
        //各根高低差皆為收盤之一半(振幅比 0.5 ⇒ th = 0.5, 二進位可精確表示); 第 0 根 Close 8(len 1 ⇒ 起始); 第 1 根 4 = 8 × (1 − 0.5) ⇒ 翻轉為下跌; 第 2 根 6 = 4 × (1 + 0.5) ⇒ 翻轉為上漲
        let a = mkB([[10, 6, 8], [5, 3, 4], [7.5, 4.5, 6]])
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(1, 1)))[0]
        assert.deepStrictEqual(r.vs.map((v) => v.time), ['t0001', 't0002'])
        assertNear(r.vs[0].dirRun, Math.log(2) / Math.log(1.5), 1e-14, '下跌翻轉')
        assert.ok(r.vs[0].dirRun > 1)
        assert.ok(Object.is(r.vs[1].dirRun, 1), `上漲翻轉當根應恰為 1: ${r.vs[1].dirRun}`)
        //差一點未達邊界: 不翻轉(高低差仍為收盤之一半 ⇒ th 仍為 0.5)
        let b1 = mkB([[10, 6, 8], [5.00000005, 3, 4.0000001]])
        assert.deepStrictEqual((await calcDirChangeAdp(b1, 'Close', kpOf(1, 1)))[0].vs, [], '下跌差一點未達 ⇒ 無翻轉')
        let b2 = mkB([[10, 6, 8], [5, 3, 4], [7.49999995, 4.5, 5.9999999]])
        let r2 = (await calcDirChangeAdp(b2, 'Close', kpOf(1, 1)))[0]
        assert.deepStrictEqual(r2.vs.map((v) => v.time), ['t0001', 't0002'])
        assertNear(r2.vs[1].dirRun, Math.log(8 / 5.9999999) / Math.log(1.5), 1e-12, '上漲差一點未達 ⇒ 仍為下跌段, tp = 8')
    })

    it('A2 起始: 第 len−1 根起算(其前之根只供門檻)、假設上漲、該根無輸出; n = len 時只有起始 ⇒ []; n = len+1 且第 len 根達門檻 ⇒ 恰 1 筆(輸入索引 len)', async function() {
        for (let len of [1, 2, 5, 14, 84]) {
            //前 len 根 Close 全為 100、振幅比 0.2(門檻 0.2); 第 len 根 Close 50 <= 100 × 0.8 ⇒ 翻轉
            let rows = []
            for (let i = 0; i < len; i++) {
                rows.push([110, 90, 100])
            }
            let r0 = (await calcDirChangeAdp(mkB(rows), 'Close', kpOf(len, 1)))[0]
            assert.deepStrictEqual(r0.vs, [], `len ${len} n = len`)
            let r1 = (await calcDirChangeAdp(mkB(rows.slice(0, len - 1)), 'Close', kpOf(len, 1)))[0]
            assert.deepStrictEqual(r1.vs, [], `len ${len} n = len − 1`)
            let r2 = (await calcDirChangeAdp(mkB([...rows, [55, 45, 50]]), 'Close', kpOf(len, 1)))[0]
            assert.strictEqual(r2.vs.length, 1, `len ${len} n = len + 1`)
            assert.strictEqual(r2.vs[0].time, `t${String(len).padStart(4, '0')}`)
            //門檻 = mean(rr) = (len − 1 根為 0.2, 當根 0.2) = 0.2
            assertNear(r2.vs[0].dirRun, Math.log(100 / 50) / Math.log(1.2), 1e-12, `len ${len}`)
        }
    })

    it('A2 起始根不含其前之根: 第一個有完整視窗之根才是起點(其前之極端收盤不入 ext)', async function() {
        //len 3: 索引 0、1 之 Close 為 1000(極大), 索引 2 為 100 ⇒ 起點 ext = 100(非 1000); 索引 3 為 70 <= 100 × 0.8 ⇒ 翻轉, tp = 100
        let a = mkB([[1100, 900, 1000], [1100, 900, 1000], [110, 90, 100], [77, 63, 70]])
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(3, 1)))[0]
        //門檻 th(3) = mean(rr(1)、rr(2)、rr(3)) = (0.2 + 0.2 + 0.2) / 3 = 0.2
        assert.strictEqual(r.vs.length, 1)
        assertNear(r.vs[0].dirRun, Math.log(100 / 70) / Math.log(1.2), 1e-12)
    })

    it('A2 門檻逐根變動且分母用當根之門檻(非翻轉當時之門檻): 翻轉後振幅變大 ⇒ 同一 tp 之 dirRun 之分母隨之變', async function() {
        //len 1: 各根之門檻 = 當根之振幅比; 第 0 根起始 ext = 100; 第 1 根(振幅比 0.2)Close 70 <= 80 ⇒ 翻轉(tp = 100); 第 2 根(振幅比 0.4)Close 69 < 70 ⇒ ext = 69, dirRun = ln(100/69)/ln(1.4)
        let a = mkB([[110, 90, 100], [77, 63, 70], [82.8, 55.2, 69]])
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(1, 1)))[0]
        assert.strictEqual(r.vs.length, 2)
        assertNear(r.vs[0].dirRun, Math.log(100 / 70) / Math.log(1.2), 1e-12, '翻轉當根')
        assertNear(r.vs[1].dirRun, Math.log(100 / 69) / Math.log(1.4), 1e-12, '其後一根以當根門檻 0.4 計')
    })

    it('A2/A3 與參考解逐根相同: 多組資料(隨機、波動大小各異、震盪、單調上升與下降、含常數段)× 窗 × 倍數 之格點; 各格之翻轉皆被覆蓋', async function() {
        let rnd = mkRand(20261204)
        let flatMix = []
        for (let i = 0; i < 300; i++) {
            //含平盤段與跳動段
            let c = i % 90 < 30 ? 100 : 100 * (1 + 0.03 * (rnd() - 0.5))
            flatMix.push(c)
        }
        let sets = {
            隨機: arr,
            高波動: mkBars(500, 8, { vol: 0.03 }),
            低波動: mkBars(500, 9, { vol: 0.002 }),
            震盪: genOhlc(500),
            上升: genUp(300, { wick: 0.3 }),
            下降: genDown(300, { wick: 0.3 }),
            含常數段: ohlcFromCloses(flatMix, { wick: 0.2 }),
        }
        let nCombos = 0
        let nVals = 0
        for (let [nm, a] of Object.entries(sets)) {
            for (let len of [1, 2, 3, 5, 14, 30, 84]) {
                for (let mult of [0.25, 0.5, 1, 1.5, 2, 5]) {
                    let r = (await calcDirChangeAdp(a, 'Close', kpOf(len, mult)))[0]
                    let ref = refAdp(a, len, mult)
                    assertSameAsRef(r.vs, a, ref, `${nm} len ${len} mult ${mult}`)
                    nCombos++
                    nVals += r.vs.length
                }
            }
        }
        assert.strictEqual(nCombos, 7 * 7 * 6)
        assert.ok(nVals > 20000, `比對之值數 ${nVals}`)
        //鑑別: 隨機資料於 len 14、mult 1 之翻轉次數須多(值不全相同)
        let r14 = (await calcDirChangeAdp(arr, 'Close', P14))[0]
        assert.ok(new Set(valuesOf(r14.vs, 'dirRun')).size > r14.vs.length * 0.9)
    })

    it('A3 各欄之性質: dirRun 不帶正負號(恆 >= 0)、翻轉當根下跌者大於 1、上漲者不小於 1(同門檻之對數不對稱); 倍數愈大第一次翻轉愈晚(輸出筆數不增)', async function() {
        let a = mkBars(1500, 11, { vol: 0.02 })
        for (let [len, mult] of [[14, 1], [84, 1], [5, 0.5]]) {
            let r = (await calcDirChangeAdp(a, 'Close', kpOf(len, mult)))[0]
            let ref = refAdp(a, len, mult)
            assertSameAsRef(r.vs, a, ref, `len ${len} mult ${mult}`)
            assert.ok(r.vs.every((v) => v.dirRun >= 0), `len ${len} 恆 >= 0`)
            let nDown = 0
            let nUp = 0
            ref.forEach((e, k) => {
                if (!e.flip) {
                    return
                }
                if (e.up) {
                    assert.ok(r.vs[k].dirRun >= 1 - 1e-12, `len ${len} 根 ${e.i} 上漲翻轉 dirRun ${r.vs[k].dirRun}`)
                    nUp++
                }
                else {
                    assert.ok(r.vs[k].dirRun > 1, `len ${len} 根 ${e.i} 下跌翻轉 dirRun ${r.vs[k].dirRun}`)
                    nDown++
                }
            })
            assert.ok(nUp > 10 && nDown > 10, `len ${len} 翻轉次數 上漲 ${nUp}、下跌 ${nDown}`)
        }
        //第一次翻轉之前狀態與倍數無關(上漲、ext 為至今最高), 倍數愈大門檻愈嚴 ⇒ 第一次翻轉不提前 ⇒ 輸出筆數不增
        let ns = []
        for (let mult of [0.25, 0.5, 1, 2, 4, 8, 16]) {
            ns.push((await calcDirChangeAdp(a, 'Close', kpOf(14, mult)))[0].vs.length)
        }
        for (let i = 1; i < ns.length; i++) {
            assert.ok(ns[i] <= ns[i - 1], `倍數增大時輸出筆數不增: ${ns.join(',')}`)
        }
        assert.ok(ns[0] > ns[ns.length - 1], `鑑別: ${ns.join(',')}`)
    })

    it('A2 逐位對拍快照: 與使用端經確認之成品(c、rangeWin 各組之變體)於確定性合成資料所產之輸出逐位相同(6 組, 共約 1 萬筆)', async function() {
        let nAll = 0
        for (let s of SNAPS) {
            let a = snapBars(s.n, s.seed, s.vol)
            let r = (await calcDirChangeAdp(a, 'Close', kpOf(s.len, s.mult)))[0]
            let m = new Map(r.vs.map((v) => [v.time, v.dirRun]))
            let str = a.map((b) => (m.has(b.time) ? String(m.get(b.time)) : 'n')).join(',')
            assert.strictEqual(r.vs.length, s.nVal, `len ${s.len} mult ${s.mult} 筆數`)
            assert.strictEqual(r.vs[0].time, a[s.first].time, `len ${s.len} mult ${s.mult} 第一筆`)
            s.head.forEach((v, i) => {
                assert.ok(Object.is(r.vs[i].dirRun, v), `len ${s.len} mult ${s.mult} 前 ${i + 1} 筆: ${r.vs[i].dirRun} 與 ${v}`)
            })
            assert.strictEqual(crypto.createHash('sha256').update(str).digest('hex'), s.sha, `len ${s.len} mult ${s.mult} sha256`)
            nAll += r.vs.length
        }
        assert.ok(nAll > 10000, `比對之值數 ${nAll}`)
    })

    it('A3 路徑相依(已載於 JSDoc): 狀態自序列之首起算, 起點不同之序列之輸出可不同(有翻轉 vs 無翻轉之例)', async function() {
        //len 1、振幅比 0.2: 自首根起: ext 100 → 70 達 80 ⇒ 翻轉為下跌 → 60 續創新低 → 90 >= 60 × 1.2 ⇒ 翻轉為上漲
        let a = mkB([[110, 90, 100], [77, 63, 70], [66, 54, 60], [99, 81, 90]])
        let full = (await calcDirChangeAdp(a, 'Close', kpOf(1, 1)))[0].vs
        assert.deepStrictEqual(full.map((v) => v.time), ['t0001', 't0002', 't0003'])
        assertNear(full[0].dirRun, Math.log(100 / 70) / Math.log(1.2), 1e-12)
        assertNear(full[1].dirRun, Math.log(100 / 60) / Math.log(1.2), 1e-12)
        assertNear(full[2].dirRun, Math.log(90 / 60) / Math.log(1.2), 1e-12)
        //自第 1 根起: 起始 ext = 70、假設上漲; 60 > 70 × 0.8 = 56 不翻轉; 90 創新高 ⇒ 全程無翻轉
        let part = (await calcDirChangeAdp(a.slice(1), 'Close', kpOf(1, 1)))[0].vs
        assert.deepStrictEqual(part, [])
    })

    it('A4 退化: 視窗內高低全相同(門檻為 0)⇒ dirRun 為 0(定義值); 上漲中任何未創新高之根即翻轉, 輸出自第 len 根起每根一筆; 全程定值之全部窗長', async function() {
        for (let len of [1, 2, 14, 84]) {
            let a = genFlat(len + 50)
            let r = (await calcDirChangeAdp(a, 'Close', kpOf(len, 1)))[0]
            assert.strictEqual(r.vs.length, 50, `len ${len}`)
            assert.strictEqual(r.vs[0].time, a[len].time, `len ${len} 第一筆`)
            r.vs.forEach((v, i) => {
                assert.ok(Object.is(v.dirRun, 0), `len ${len} 第 ${i} 筆: ${v.dirRun}`)
            })
        }
        //部分窗全同: 門檻只在窗內全無振幅時為 0; 其後有振幅之根, 窗內仍含 0 振幅者門檻 > 0 但較小
        let rows = []
        for (let i = 0; i < 30; i++) {
            rows.push([100, 100, 100])
        }
        for (let i = 0; i < 30; i++) {
            let c = 100 * (1 + 0.01 * (i % 7 - 3))
            rows.push([c * 1.01, c * 0.99, c])
        }
        let b = mkB(rows)
        for (let len of [1, 3, 14]) {
            let r = (await calcDirChangeAdp(b, 'Close', kpOf(len, 1)))[0]
            assertSameAsRef(r.vs, b, refAdp(b, len, 1), `部分全同 len ${len}`)
            assert.ok(r.vs.every((v) => Number.isFinite(v.dirRun)))
            assert.ok(r.vs.slice(0, 5).every((v) => v.dirRun === 0), `len ${len} 全同窗之值為 0`)
            assert.ok(r.vs.some((v) => v.dirRun > 0), `len ${len} 鑑別: 有振幅處非 0`)
        }
    })

    it('A4 退化: th 小到 1 + th 於浮點下等於 1(分母 ln(1 + th) 為 0)⇒ dirRun 為 0, 不輸出 Infinity 或 NaN; th 略大使分母大於 0 者照算且為有限大值', async function() {
        //窗 84 根中只有 1 根之高低差為 1 個浮點間距(其餘高低相同): th = mult × (2.2e-16 / 100 / 84)
        let rows = []
        for (let i = 0; i < 200; i++) {
            let c = 100 + (i % 2 === 0 ? 0 : 0.5)
            rows.push([c, c, c])
        }
        rows[100] = [100 + 1.4210854715202004e-14, 100, 100]
        let b = mkB(rows)
        let tiny = (await calcDirChangeAdp(b, 'Close', kpOf(84, 1)))[0]
        assert.ok(tiny.vs.length > 100)
        assert.ok(tiny.vs.every((v) => Object.is(v.dirRun, 0)), '分母為 0 者皆為 0')
        let th = 1.4210854715202004e-14 / 100 / 84
        assert.ok(Math.log(1 + th) === 0 && th > 0, `前提: th = ${th} 使 ln(1 + th) = 0`)
        //倍數放大(1e6)使 th 約 1.7e-12, 分母大於 0: 值為有限大值(與參考解相同)
        let big = (await calcDirChangeAdp(b, 'Close', kpOf(84, 1e6)))[0]
        assertSameAsRef(big.vs, b, refAdp(b, 84, 1e6), '倍數 1e6')
        assert.ok(big.vs.some((v) => v.dirRun > 1e9), '分母趨近 0 時值很大')
        assert.ok(big.vs.every((v) => Number.isFinite(v.dirRun)))
    })

    it('A4 退化: 極小振幅(振幅比 1e-12 ~ 1e-8)而價格大幅變動 ⇒ 值大而有限, 同參考解', async function() {
        let rnd = mkRand(77)
        for (let rr of [1e-12, 1e-10, 1e-8]) {
            let rows = []
            let c = 100
            for (let i = 0; i < 300; i++) {
                c *= 1 + 0.02 * (rnd() - 0.5)
                rows.push([c * (1 + rr / 2), c * (1 - rr / 2), c])
            }
            let b = mkB(rows)
            let r = (await calcDirChangeAdp(b, 'Close', kpOf(14, 1)))[0]
            assertSameAsRef(r.vs, b, refAdp(b, 14, 1), `振幅比 ${rr}`)
            assert.ok(r.vs.every((v) => Number.isFinite(v.dirRun)), `振幅比 ${rr} 有限`)
            assert.ok(r.vs.length > 200, `振幅比 ${rr} 筆數 ${r.vs.length}`)
        }
    })

    it('A4 退化: th >= 1 時上漲中 Close <= ext × (1 − th) 不可能成立 ⇒ 不翻轉(價格崩跌亦然); th 回到 1 以下後照常翻轉', async function() {
        //len 2: 前兩根振幅比皆為 2(高 = 3 倍收盤, 低 = 收盤 → (3c − c)/c = 2); 第 2 根起窗內之根為索引 1、2
        let rows = [[300, 100, 100], [300, 100, 100], [300, 100, 100], [30, 10, 10], [1, 0.5, 0.9]]
        let a = mkB(rows)
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(2, 1)))[0]
        //索引 1 起始(ext 100); 索引 2: th = 2 ⇒ 100 <= 100 × (1 − 2) 不成立; 索引 3: th = (2 + 2) / 2 = 2 ⇒ 10 <= 100 × (−1) 不成立; 索引 4: rr = (1 − 0.5)/0.9 = 0.555.., th = (2 + 0.5556)/2 = 1.2778 ⇒ 不成立
        assert.deepStrictEqual(r.vs, [], '崩跌 90% 仍無翻轉')
        let rows2 = [...rows, [1, 0.9, 0.95], [1, 0.9, 0.95], [0.6, 0.5, 0.5]]
        let b = mkB(rows2)
        let r2 = (await calcDirChangeAdp(b, 'Close', kpOf(2, 1)))[0]
        assertSameAsRef(r2.vs, b, refAdp(b, 2, 1), 'th 回到 1 以下')
        //索引 5: th = (0.5556 + 0.1053) / 2 = 0.33 < 1, Close 0.95 <= 100 × (1 − 0.33) ⇒ 翻轉為下跌(tp = 100)
        assert.ok(r2.vs.length > 0 && r2.vs[0].time === 't0005', `th 回到 1 以下後之翻轉: ${JSON.stringify(r2.vs)}`)
        assertNear(r2.vs[0].dirRun, Math.log(100 / 0.95) / Math.log(1 + (0.5 / 0.9 + 0.1 / 0.95) / 2), 1e-12)
    })

    it('A4 退化: th 溢位為 Infinity(振幅比和溢位)⇒ 不翻轉、dirRun 為 0(非 NaN), 其後恢復正常', async function() {
        //先造出一個下跌翻轉(len 1, 門檻 0.2), 其後一根之高低差/收盤溢位(1.7e308 / 1e-300), 再接正常根
        let rows = [[110, 90, 100], [77, 63, 70], [1.7e308, 1e-300, 1e-300], [1.7e308, 1e-300, 1e-300], [66, 54, 60], [99, 81, 90]]
        let b = mkB(rows)
        let r = (await calcDirChangeAdp(b, 'Close', kpOf(1, 1)))[0]
        assert.strictEqual(r.vs[0].time, 't0001')
        //索引 2: th = Infinity: Close 1e-300 < ext 70 ⇒ ext = 1e-300(下跌中創新低), dirRun = |ln(1e-300/100)| / Infinity = 0; 索引 3 同(Close 不低於 ext: 1e-300 < 1e-300 否, 1e-300 >= 1e-300 × (1 + Infinity) 否 ⇒ 不翻轉)
        assert.ok(Object.is(r.vs[1].dirRun, 0), `索引 2: ${r.vs[1].dirRun}`)
        assert.ok(Object.is(r.vs[2].dirRun, 0), `索引 3: ${r.vs[2].dirRun}`)
        //索引 4: th = 0.2, Close 60 >= 1e-300 × 1.2 ⇒ 翻轉為上漲(tp = 1e-300), dirRun = |ln(60/1e-300)| / ln(1.2)
        assertNear(r.vs[3].dirRun, (Math.log(60) - Math.log(1e-300)) / Math.log(1.2), 1e-9, '索引 4')
        assert.ok(r.vs.every((v) => Number.isFinite(v.dirRun)))
    })

    it('A4 退化: Close/tp 溢位或下溢(相差逾雙精度範圍)⇒ 改以兩個對數之差計, 仍為有限值', async function() {
        //len 1, 振幅比 0.2: 索引 0 起始 ext = 1e-300; 索引 1 Close 1e300 > ext ⇒ ext = 1e300; 索引 2 Close 1e-300 <= 1e300 × 0.8 ⇒ 翻轉(tp = 1e300): Close/tp = 1e-600 下溢為 0
        let a = mkB([[1.1e-300, 0.9e-300, 1e-300], [1.1e300, 0.9e300, 1e300], [1.1e-300, 0.9e-300, 1e-300]])
        let r = (await calcDirChangeAdp(a, 'Close', kpOf(1, 1)))[0]
        assert.strictEqual(r.vs.length, 1)
        assert.ok(1e-300 / 1e300 === 0, '前提: 比值下溢')
        assertNear(r.vs[0].dirRun, (2 * 300 * Math.LN10) / Math.log(1.2), 1e-9, '下溢')
        //上溢: 先下跌翻轉再大幅反彈 Close/tp 超出 1.8e308: tp = 1e-300、Close = 1e300
        let b = mkB([[1.1e300, 0.9e300, 1e300], [1.1e-300, 0.9e-300, 1e-300], [1.1e300, 0.9e300, 1e300]])
        let r2 = (await calcDirChangeAdp(b, 'Close', kpOf(1, 1)))[0]
        assert.strictEqual(r2.vs.length, 2)
        assert.ok(1e300 / 1e-300 === Infinity, '前提: 比值上溢')
        assertNear(r2.vs[1].dirRun, (2 * 300 * Math.LN10) / Math.log(1.2), 1e-9, '上溢')
        assert.ok(Number.isFinite(r2.vs[0].dirRun))
    })

    it('A1/A3 只用當根(含)以前之資料: 第 t 根之後依根而異地改動, 其前之輸出逐值不變而其後有變; 以第 t 根截斷之輸出同完整序列之前段', async function() {
        await assertCausal((a) => calcDirChangeAdp(a, 'Close', P14), arr, 400, [100, 380, 450, 600], '14 根')
        await assertCausal((a) => calcDirChangeAdp(a, 'Close'), arr, 400, [380, 450, 600], '內建 84 根')
        let a2 = mkBars(300, 9)
        await assertCausal((a) => calcDirChangeAdp(a, 'Close', { kp: { x: { len: 3, mult: 2 }, y: { len: 1, mult: 0.5 } } }), a2, 100, [60, 130], '小參數兩期')
    })

    it('A3 輸出皆為有限數值(隨機、震盪、單調上升、單調下降、定值、含常數段)× 窗 × 倍數, 各筆之欄為 time、dirRun', async function() {
        let sets = { 隨機: mkBars(500, 17), 震盪: genOhlc(500), 上升: genUp(500), 下降: genDown(500), 定值: genFlat(500) }
        for (let [nm, a] of Object.entries(sets)) {
            for (let [len, mult] of [[1, 1], [14, 1], [14, 0.5], [84, 1], [84, 3]]) {
                let rrs = await calcDirChangeAdp(a, 'Close', kpOf(len, mult))
                assertFiniteRrs(rrs, ['dirRun'], `${nm} len ${len} mult ${mult}`)
                if (nm === '上升') {
                    //單調上升(無影線 ⇒ 門檻為 0, 每根皆創新高): 上漲中不翻轉 ⇒ 無輸出
                    assert.deepStrictEqual(rrs[0].vs, [], `${nm} len ${len} mult ${mult}`)
                }
                else {
                    assert.ok(rrs[0].vs.length > 0, `${nm} len ${len} mult ${mult} 須有輸出`)
                }
            }
        }
    })

    it('A6 輸入檢核: High、Low、Close 須為正之有限數(任一根無效整批 reject, 不略過該根亦不輸出 NaN; 訊息不含輸入值)', async function() {
        for (let fld of ['High', 'Low', 'Close']) {
            for (let bad of [0, -5, NaN, Infinity, -Infinity, '100', null, undefined, true, {}, [], 10n]) {
                //第 0 根、中間、最後一根各一案(最後一根位於最後一次翻轉之後)
                for (let k of [0, 30, 59]) {
                    let a = mkBars(60, 2)
                    a[k] = { ...a[k], [fld]: bad }
                    await assert.rejects(calcDirChangeAdp(a, 'Close', P14), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根`)
                    await assert.rejects(calcDirChangeAdp(a, 'Close'), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根(內建表)`)
                }
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: -987654.321 }
        await assert.rejects(calcDirChangeAdp(a1, 'Close'), (e) => e.message === msgArr && !e.message.includes('987654'))
        //缺欄位、元素非物件
        for (let fld of ['High', 'Low', 'Close']) {
            let a = mkBars(60, 2).map((v) => {
                let w = { ...v }
                delete w[fld]
                return w
            })
            await assert.rejects(calcDirChangeAdp(a, 'Close'), (e) => e.message === msgArr, `缺 ${fld}`)
        }
        await assert.rejects(calcDirChangeAdp([null, ...mkBars(60, 2)], 'Close'), (e) => e.message === msgArr)
        await assert.rejects(calcDirChangeAdp([...mkBars(60, 2), 5], 'Close'), (e) => e.message === msgArr)
    })

    it('A6 高低須涵蓋收盤(Low <= Close <= High): 違反者(Low 大於 High、Close 高於 High、Close 低於 Low, 含差 1 ulp)整批 reject(訊息固定、不含值), 任一根(首、中、末)皆然; 恰在邊界(Close = High、Close = Low、High = Low = Close)可; 欄位檢核先於次序檢核(同一根), 較前之根先判', async function() {
        //[High, Low, Close]
        let bads = [
            [100, 100.0000001, 100], //Low > High
            [100, 101, 100.5], //Low > High(Close 在兩者之間亦拒)
            [105, 98, 106], //Close > High
            [105, 98, 97], //Close < Low
            [105, 98, 105 * (1 + Number.EPSILON)], //Close 高於 High 僅 1 ulp
            [105, 98 * (1 + Number.EPSILON), 98], //Close 低於 Low 僅 1 ulp
        ]
        assert.ok(bads[4][2] > 105 && bads[5][1] > 98, '1 ulp 之構造')
        for (let k of [0, 30, 59]) {
            for (let [h, l, c] of bads) {
                let a = mkBars(60, 2)
                a[k] = { ...a[k], High: h, Low: l, Close: c }
                await assert.rejects(calcDirChangeAdp(a, 'Close', P14), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根`)
                await assert.rejects(calcDirChangeAdp(a, 'Close'), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根(內建表)`)
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: 987654.321, Low: 100, Close: 1000000 }
        await assert.rejects(calcDirChangeAdp(a1, 'Close'), (e) => e.message === msgOrd && !e.message.includes('987654') && !e.message.includes('1000000'))
        //恰在邊界者可: Close = High、Close = Low
        for (let [h, l, c] of [[105, 98, 105], [105, 98, 98], [100, 100, 100]]) {
            let a = mkBars(60, 2)
            a[10] = { ...a[10], High: h, Low: l, Close: c }
            assertSameAsRef((await calcDirChangeAdp(a, 'Close', P14))[0].vs, a, refAdp(a, 14, 1), `邊界 [${h}, ${l}, ${c}]`)
        }
        let eq = mkBars(60, 2).map((v) => ({ ...v, High: v.Close, Low: v.Close }))
        let req = (await calcDirChangeAdp(eq, 'Close', P14))[0]
        assert.ok(req.vs.length > 20 && req.vs.length === refAdp(eq, 14, 1).length, `高低相等 ⇒ 門檻 0: 筆數 ${req.vs.length}`)
        assert.ok(req.vs.every((v) => Object.is(v.dirRun, 0)))
        //同一根: 欄位無效之訊息先於次序
        let a2 = mkBars(60, 2)
        a2[10] = { ...a2[10], High: 100, Low: 101, Close: NaN }
        await assert.rejects(calcDirChangeAdp(a2, 'Close'), (e) => e.message === msgArr)
        //不同根: 較前之根先判(第 10 根次序不符、第 20 根欄位無效 ⇒ 次序之訊息; 反之 ⇒ 欄位之訊息)
        let a3 = mkBars(60, 2)
        a3[10] = { ...a3[10], High: 100, Low: 101 }
        a3[20] = { ...a3[20], Close: NaN }
        await assert.rejects(calcDirChangeAdp(a3, 'Close'), (e) => e.message === msgOrd)
        let a4 = mkBars(60, 2)
        a4[10] = { ...a4[10], Close: NaN }
        a4[20] = { ...a4[20], High: 100, Low: 101 }
        await assert.rejects(calcDirChangeAdp(a4, 'Close'), (e) => e.message === msgArr)
    })

    it('A6 無資料與非陣列: [] ⇒ 回期別而 vs 為空; 非陣列值(未給、null、{}、數字、布林、字串、函數、Map、類陣列物件)⇒ reject `invalid arr: must be an array`(排程第 880 項); key 不使用、不檢核', async function() {
        assert.deepStrictEqual(await calcDirChangeAdp([], 'Close'), [{ period: '14day', len: 84, vs: [] }])
        for (let a of [null, undefined, {}, 0, 5, true, NaN, '', (x) => x, 'abc', new Map([[1, 2]]), { a: 1 }, { length: 0 }]) {
            await assert.rejects(calcDirChangeAdp(a, 'Close'), (e) => e.message === msgNotArr, labelOf(a))
        }
        let base = await calcDirChangeAdp(arr, 'Close', P14)
        for (let k of [undefined, null, '', 5, true, {}, [], 'Nope', 'Open', Symbol('s')]) {
            assert.deepStrictEqual(await calcDirChangeAdp(arr, k, P14), base, `key ${labelOf(k)}`)
        }
    })

    it('A6 只讀 High、Low、Close: 無 Open、Volumn 等欄者照算; time 原樣帶出(不檢核, 缺者為 undefined); 純函式: 重複呼叫一致且不改動輸入', async function() {
        let slim = arr.map((v) => ({ time: v.time, High: v.High, Low: v.Low, Close: v.Close }))
        assert.deepStrictEqual(await calcDirChangeAdp(slim, 'Close', P14), await calcDirChangeAdp(arr, 'Close', P14))
        let noTime = slim.map((v, i) => ({ High: v.High, Low: v.Low, Close: v.Close, time: i % 3 === 0 ? { x: i } : undefined }))
        let rt = (await calcDirChangeAdp(noTime, 'Close', P14))[0]
        assert.ok(rt.vs.length > 100)
        let a = (await calcDirChangeAdp(slim, 'Close', P14))[0]
        rt.vs.forEach((v, i) => {
            assert.strictEqual(v.dirRun, a.vs[i].dirRun)
            assert.strictEqual(v.time, noTime[arr.findIndex((b) => b.time === a.vs[i].time)].time)
        })
        let snap = JSON.stringify(arr)
        let r1 = await calcDirChangeAdp(arr, 'Close')
        assert.deepStrictEqual(await calcDirChangeAdp(arr, 'Close'), r1)
        assert.strictEqual(JSON.stringify(arr), snap)
    })

    it('A5 opt.intervalSec: 期別標籤 = 根數 × 每根秒數(84 根), 根數、倍數與各值不變; periodInfo 回對應根數; 無效 ⇒ reject(先於 opt.kp 與資料之檢核)', async function() {
        let base = (await calcDirChangeAdp(arr, 'Close'))[0]
        let labels = {}
        for (let iv of [60, 900, 3600, 14400, '14400', 43200, 86400, 604800, 31536000]) {
            let r = (await calcDirChangeAdp(arr, 'Close', { intervalSec: iv }))[0]
            let sec = Number(iv)
            labels[sec] = r.period
            assert.strictEqual(r.period, spanLabelOf(84 * sec), `intervalSec ${iv} 標籤`)
            assert.strictEqual(r.len, 84)
            assert.deepStrictEqual(r.vs, base.vs, `intervalSec ${iv} vs`)
            assert.deepStrictEqual(periodInfo(r.period, { intervalSec: sec }), { period: r.period, bars: 84, spanSec: 84 * sec })
        }
        assert.deepStrictEqual(labels[14400], '14day')
        assert.deepStrictEqual(labels[86400], '84day')
        assert.deepStrictEqual(labels[3600], '84hr')
        assert.deepStrictEqual(labels[900], '21hr')
        //opt.kp 給了時不換算(標籤與根數、倍數原樣)
        let rk = await calcDirChangeAdp(arr, 'Close', { intervalSec: 86400, kp: { '14day': { len: 14, mult: 1 } } })
        assert.deepStrictEqual(rk, await calcDirChangeAdp(arr, 'Close', P14))
        //無效: 先於 opt.kp 與資料
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        for (let v of [0, -60, 59, 90, 1.5, 31536060, 'abc', '', NaN, Infinity, true, [], {}]) {
            await assert.rejects(calcDirChangeAdp(arr, 'Close', { intervalSec: v }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)}`)
            await assert.rejects(calcDirChangeAdp(bad, 'Close', { intervalSec: v, kp: { a: 5 } }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)} 先於 kp 與資料`)
        }
    })

    it('A5 opt.kp: 標籤、根數與倍數原樣採用(數字字串轉數值, 他鍵忽略)、各期獨立, 結果同參考解; 多期之鍵序同輸入', async function() {
        let rrs = await calcDirChangeAdp(arr, 'Close', { kp: { a: { len: 5, mult: 0.5 }, b: { len: '14', mult: '1' }, c: { len: 30, mult: ' 2 ', other: 'x' }, d: { len: 1, mult: 1e-3 } } })
        assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 5], ['b', 14], ['c', 30], ['d', 1]])
        assertSameAsRef(rrs[0].vs, arr, refAdp(arr, 5, 0.5), 'a')
        assertSameAsRef(rrs[1].vs, arr, refAdp(arr, 14, 1), 'b')
        assertSameAsRef(rrs[2].vs, arr, refAdp(arr, 30, 2), 'c')
        assertSameAsRef(rrs[3].vs, arr, refAdp(arr, 1, 1e-3), 'd')
        //數字字串與數值同值
        assert.deepStrictEqual(rrs[1].vs, (await calcDirChangeAdp(arr, 'Close', kpOf(14, 1)))[0].vs)
        assert.deepStrictEqual(rrs[2].vs, (await calcDirChangeAdp(arr, 'Close', kpOf(30, 2)))[0].vs)
        //相異之倍數相異之輸出(並列不錯置)
        let r2 = await calcDirChangeAdp(arr, 'Close', { kp: { lo: { len: 14, mult: 0.5 }, hi: { len: 14, mult: 2 } } })
        assert.notDeepStrictEqual(r2[0].vs, r2[1].vs)
        assert.deepStrictEqual(r2[0].vs, (await calcDirChangeAdp(arr, 'Close', kpOf(14, 0.5)))[0].vs)
        assert.deepStrictEqual(r2[1].vs, (await calcDirChangeAdp(arr, 'Close', kpOf(14, 2)))[0].vs)
        //len 大於筆數 ⇒ vs 為 []; len 為 1 可
        assert.deepStrictEqual((await calcDirChangeAdp(arr.slice(0, 30), 'Close', kpOf(31, 1)))[0].vs, [])
        assert.ok((await calcDirChangeAdp(arr, 'Close', kpOf(1, 1)))[0].vs.length > 600)
    })

    it('A5 opt.kp 之值不適用於本指標 ⇒ reject(K3 之例外: 週期表是呼叫端指定之口徑): 正整數(無倍數)、缺 len、缺 mult、mult 無效(0、負、非有限、非數字字串、布林、物件等)', async function() {
        for (let kp of [{ a: 5 }, { a: '5' }, { a: { len: 5 } }, { a: { mult: 1 } }, { a: {} }, { a: { len: 5, mult: undefined } }, { a: { len: 5, mult: null } }, { a: 5, b: { len: 5, mult: 1 } }, { a: { len: 5, mult: 1 }, b: 3 }]) {
            await assert.rejects(calcDirChangeAdp(arr, 'Close', { kp }), (e) => e.message === msgKp, `kp ${JSON.stringify(kp)}`)
        }
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        for (let mult of [0, -1, -1e-9, '0', '-1', NaN, Infinity, -Infinity, 'abc', '', ' ', 'Infinity', '1e999', '0x10', '1,5', '-', 'NP', true, false, [], [1], {}, 10n, Object(1), Symbol('s'), () => 1, rv.proxy]) {
            await assert.rejects(calcDirChangeAdp(arr, 'Close', kpOf(14, mult)), (e) => e.message === msgKp, `mult ${labelOf(mult)}`)
            //並列有效期別時亦拒(整張表先檢)
            await assert.rejects(calcDirChangeAdp(arr, 'Close', { kp: { ok: { len: 5, mult: 1 }, x: { len: 14, mult } } }), (e) => e.message === msgKp, `並列 mult ${labelOf(mult)}`)
        }
        //先於資料之檢核
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        await assert.rejects(calcDirChangeAdp(bad, 'Close', { kp: { a: { len: 5 } } }), (e) => e.message === msgKp)
        //合格之邊界值
        for (let mult of [1e-300, 5e-324, 1e300, 1e308, '1e-5', ' 3 ', '+2', '.5', '5.']) {
            let r = await calcDirChangeAdp(arr, 'Close', kpOf(14, mult))
            assert.ok(r[0].vs.every((v) => Number.isFinite(v.dirRun)), `mult ${labelOf(mult)} 有限`)
        }
    })

    it('A5 opt.kp 非預期之輸入視為未給(同其他 calc 之週期表): 非物件、空物件、len 為 0、負、非整數、非數字字串者, 整張表改用內建表, 不 reject; opt.debug 恰為 true 時警告一次(固定詞彙、不含值)', async function() {
        let base = await calcDirChangeAdp(arr, 'Close')
        for (let kp of [{}, 'x', 4, [4], null, undefined, true, { a: 0 }, { a: -4 }, { a: 1.5 }, { a: 'abc' }, { a: { len: 0, mult: 1 } }, { a: { len: -5, mult: 1 } }, { a: { len: 1.5, mult: 1 } }, { a: { len: 'abc', mult: 1 } }, { a: { len: 5, mult: 1 }, b: 0 }, { a: { len: 5, mult: 1 }, b: { len: 0, mult: 1 } }]) {
            assert.deepStrictEqual(await calcDirChangeAdp(arr, 'Close', { kp }), base, `kp ${JSON.stringify(kp)}`)
        }
        getOptReader.resetWarned()
        let logs = []
        let funLog = (msg, meta) => {
            logs.push({ msg, meta })
        }
        for (let k = 0; k < 2; k++) {
            assert.deepStrictEqual(await calcDirChangeAdp(arr, 'Close', { kp: { secretLabel: { len: 0, mult: 1 } }, debug: true, funLog }), base)
        }
        assert.strictEqual(logs.length, 1)
        assert.deepStrictEqual(logs[0].meta, { fn: 'w-data-trade resolvePeriods', reason: 'invalid', key: 'kp' })
        assert.ok(!logs[0].msg.includes('secretLabel'))
        getOptReader.resetWarned()
    })

    it('A6 opt 各型: undefined、null、{}、Object.create(null) 取預設; 無其他選項(mult、c、len、rangeWin、window 等鍵不影響); 非一般物件 ⇒ reject, 先於資料之檢核', async function() {
        let base = await calcDirChangeAdp(arr, 'Close')
        assert.deepStrictEqual(await calcDirChangeAdp(arr, 'Close', undefined), base)
        for (let opt of [null, {}, Object.create(null), { intervalSec: null }, { intervalSec: undefined }, { kp: undefined }, { mult: 5 }, { c: 3, rangeWin: 3 }, { len: 5, window: 2, debug: 'x' }, { threshold: 0.5, th: 9 }]) {
            assert.deepStrictEqual(await calcDirChangeAdp(arr, 'Close', opt), base, `opt ${labelOf(opt)}`)
        }
        class Foo {}
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        let bads = [['陣列', []], ['數字', 5], ['字串', 'x'], ['布林', false], ['函數', () => {}], ['Map', new Map()], ['類別實例', new Foo()], ['已撤銷之 Proxy', rv.proxy]]
        let bad = mkB([[1, 2, -3]])
        for (let [nm, opt] of bads) {
            await assert.rejects(calcDirChangeAdp(arr, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm}`)
            await assert.rejects(calcDirChangeAdp(bad, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm} 先於資料`)
        }
    })

    it('A5 期別表之特殊鍵名: __proto__、constructor、length 等作期別標籤照常(同一般鍵名之輸出, period 即鍵名)', async function() {
        let ref = (await calcDirChangeAdp(arr, 'Close', kpOf(14, 1)))[0]
        for (let key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length']) {
            let kp = Object.create(Object.prototype)
            Object.defineProperty(kp, key, { value: { len: 14, mult: 1 }, enumerable: true, writable: true, configurable: true })
            let rs = await calcDirChangeAdp(arr, 'Close', { kp })
            assert.strictEqual(rs.length, 1, key)
            assert.strictEqual(rs[0].period, key)
            assert.deepStrictEqual({ ...rs[0], period: 'x' }, ref, key)
        }
    })

    it('與 calcDirChange 之差異(JSDoc 所載之三點, 以鑑別性案例釘住): 門檻逐根隨振幅變動(非固定百分比); 起始假設上漲而不追蹤至今之最低(只漲不跌者 calcDirChange 確認為漲、本函數無翻轉); dirRun 同名而定義不同', async function() {
        //降價序列: calcDirChange 之起始追蹤最高與最低, 第 1 根相對首根跌達門檻即確認為跌; 本函數起始假設上漲, 同一根跌達門檻亦翻轉為下跌, 振幅比恰為固定門檻時 dirRun 同值
        let a = mkB([[110, 90, 100], [77, 63, 70], [66, 54, 60]])
        let adp = (await calcDirChangeAdp(a, 'Close', kpOf(1, 1)))[0].vs
        let dc = (await wdt.calcDirChange(a, 'Close', { kp: { '20pct': 20 } }))[0].vs
        assert.strictEqual(adp.length, 2)
        assert.strictEqual(dc.length, 2)
        //本函數: 翻轉當根 = ln(100/70)/ln(1.2); calcDirChange: dirRun = (pivot − lc)/θ = ln(100/70)/ln(1.2) 同值(固定門檻 20% 且本例振幅比恰為 0.2)
        assertNear(adp[0].dirRun, dc[0].dirRun, 1e-12, '同門檻時兩者同值(對數)')
        //振幅比改為 0.4 而價格路徑不變: 本函數之門檻變為 0.4(分母 ln1.4、翻轉條件 Close <= 100 × 0.6 不成立 ⇒ 無翻轉); calcDirChange 仍固定 20%
        let b = mkB([[140, 60, 100], [98, 42, 70], [84, 36, 60]])
        assert.deepStrictEqual((await calcDirChangeAdp(b, 'Close', kpOf(1, 1)))[0].vs, [])
        assert.strictEqual((await wdt.calcDirChange(b, 'Close', { kp: { '20pct': 20 } }))[0].vs.length, 2)
        //只漲不跌: calcDirChange 於第 1 根即確認為漲(漲達 20% 以上); 本函數起始假設上漲、無下跌翻轉 ⇒ 無輸出(第一次翻轉前無值)
        let c = mkB([[110, 90, 100], [143, 117, 130], [185.9, 152.1, 169]])
        assert.strictEqual((await wdt.calcDirChange(c, 'Close', { kp: { '20pct': 20 } }))[0].vs.length, 2)
        assert.deepStrictEqual((await calcDirChangeAdp(c, 'Close', kpOf(1, 1)))[0].vs, [])
    })

})
