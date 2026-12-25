import assert from 'assert'
import calcOrig from '../src/calcOrig.mjs'
import { genOhlc, genTimes, valuesOf, pickPeriod, assertRrsShape } from './unit-setup.mjs'


//規格來源: src/calcOrig.mjs
//  逐筆對應輸入, 不做視窗/累積運算, 不篩選(每列皆保留)
//  rs[i] = { time: arr[i].time, param: arr[i][key] }, 有效數字(含數字字串)原樣取出不轉型
//  缺值(沒有該鍵、null、空字串與其他非有效數字者, 以 wsemi 之 isenum 判定)之 param 為 null
//  rrs = [ { period: 'none', len: 0, vs: rs } ]  (固定單一區塊)
let kp = {
    none: 0,
}


describe('calcOrig', function() {

    it('回傳結構須符合單一 period=none, len=0', async function() {
        let arr = genOhlc(20)
        let rrs = await calcOrig(arr, 'Close')
        assertRrsShape(rrs, kp)
    })

    it('每筆皆逐一對應輸入 (time 與 param 皆原樣複製, 不篩選不轉換)', async function() {
        let arr = genOhlc(20)
        let rrs = await calcOrig(arr, 'Close')
        let vs = pickPeriod(rrs, 'none').vs
        let cs = valuesOf(arr, 'Close')
        assert.strictEqual(vs.length, arr.length)
        vs.forEach((v, i) => {
            assert.strictEqual(v.time, arr[i].time, `第 ${i} 筆 time`)
            assert.strictEqual(v.param, cs[i], `第 ${i} 筆 param`)
        })
    })

    it('手算例: close=[1,2,3] 逐筆原樣輸出', async function() {
        let ts = genTimes(3)
        let arr = [
            { time: ts[0], Close: 1 },
            { time: ts[1], Close: 2 },
            { time: ts[2], Close: 3 },
        ]
        let rrs = await calcOrig(arr, 'Close')
        let vs = pickPeriod(rrs, 'none').vs
        assert.deepStrictEqual(vs, [
            { time: ts[0], param: 1 },
            { time: ts[1], param: 2 },
            { time: ts[2], param: 3 },
        ])
    })

    it('可改用其他欄位 (key=Open)', async function() {
        let arr = genOhlc(10)
        let rrs = await calcOrig(arr, 'Open')
        let vs = pickPeriod(rrs, 'none').vs
        let os = valuesOf(arr, 'Open')
        vs.forEach((v, i) => {
            assert.strictEqual(v.param, os[i], `第 ${i} 筆`)
        })
    })

    it('缺 key 欄位與非數值: 該筆仍保留而 param 為 null', async function() {
        let ts = genTimes(3)
        let arr = [
            { time: ts[0], Close: 1 },
            { time: ts[1] }, // 缺 Close
            { time: ts[2], Close: 'not-a-number' },
        ]
        let rrs = await calcOrig(arr, 'Close')
        let vs = pickPeriod(rrs, 'none').vs
        assert.strictEqual(vs.length, 3, '不篩選, 筆數應與輸入相同')
        assert.strictEqual(vs[0].param, 1)
        assert.strictEqual(vs[1].param, null)
        assert.strictEqual(vs[2].param, null)
        assert.deepStrictEqual(vs.map((v) => v.time), ts, '各列之 time 照舊')
    })

    it('各種缺值(null、undefined、空字串、空白、文字、NaN、±Infinity、布林、十六進位寫法、下溢寫法、BigInt、陣列、包裝物件)之 param 皆為 null, 不當成 0 亦不原樣取出', async function() {
        let bads = [null, undefined, '', '  ', 'abc', NaN, Infinity, -Infinity, 'NaN', 'Infinity', true, false, '0x10', '1e-400', 10n, [5], {}, new Date(0), Object(5)]
        let ts = genTimes(bads.length)
        let vs = pickPeriod(await calcOrig(bads.map((v, i) => ({ time: ts[i], Close: v })), 'Close'), 'none').vs
        assert.strictEqual(vs.length, bads.length)
        vs.forEach((v, i) => {
            assert.deepStrictEqual(v, { time: ts[i], param: null }, `第 ${i} 筆 ${String(bads[i])}`)
        })
    })

    it('有效數字(含 0、-0、數字字串)原樣取出, 不轉型', async function() {
        let goods = [0, -0, 1e-9, -2.5, '0', '103', ' 103 ', '1.03e2', '-7.5']
        let ts = genTimes(goods.length)
        let vs = pickPeriod(await calcOrig(goods.map((v, i) => ({ time: ts[i], Close: v })), 'Close'), 'none').vs
        assert.deepStrictEqual(vs.map((v) => v.param), goods)
    })

    it('空輸入時回傳空陣列', async function() {
        let rrs = await calcOrig([], 'Close')
        assert.strictEqual(pickPeriod(rrs, 'none').vs.length, 0)
    })

})
