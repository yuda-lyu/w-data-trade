import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import resolvePeriods from '../src/resolvePeriods.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: src/resolvePeriods.mjs 之 JSDoc(週期表之期別)
//  K1 週期表(kp 與 opt.kp)之期別 = 自有且可列舉之字串鍵(Object.keys 之次序), 鍵名不作特別解讀: '__proto__'、'constructor'、'toString'、'hasOwnProperty'、'length' 皆為一般期別標籤
//  K2 Symbol 鍵、不可列舉鍵、繼承鍵不屬期別; 表本身須為一般物件(lodash isPlainObject; 原型上另有鍵之物件非一般物件: opt.kp 與 kp 皆拋錯)
//  K3 回傳表之各期一律為其自有屬性
//  K4 經 resolvePeriods 之各 calc 同一行為: 特殊鍵名之期別, 其輸出與同值之一般鍵名者相同(只差 period); 值之檢核亦同
//  K5 一般鍵名之結果與改前相同(鍵序、數字字串轉數值、完整錯誤訊息之固定預期值)


let SPECIAL = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length']

//own, 以定義自有屬性建表(物件字面值之 '__proto__': 設原型而不建鍵)
let own = (pairs, proto = Object.prototype) => {
    let t = Object.create(proto)
    pairs.forEach(([k, v]) => {
        Object.defineProperty(t, k, { value: v, enumerable: true, writable: true, configurable: true })
    })
    return t
}

let entries = (r) => Object.keys(r).map((k) => [k, r[k]])

let BASE = { '12hr': 3, '7day': 42 }

//MSG_KP, opt.kp 給了而無效之固定訊息(K3 之例外)
let MSG_KP = 'invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers'


describe('週期表之鍵名(resolvePeriods)', function() {

    it('K1/K3 opt.kp: 各特殊鍵名(單獨或與一般鍵並列、數值或數字字串)原樣採用為自有屬性, 鍵序同輸入', function() {
        for (let key of SPECIAL) {
            let r = resolvePeriods(BASE, { kp: own([[key, 4]]) })
            assert.strictEqual(Object.getPrototypeOf(r), Object.prototype, `${key} 原型`)
            assert.ok(Object.prototype.hasOwnProperty.call(r, key), `${key} 自有`)
            assert.deepStrictEqual(entries(r), [[key, 4]], key)
            let r2 = resolvePeriods(BASE, { kp: own([['a', 3], [key, '5'], ['b', 6]]) })
            assert.deepStrictEqual(entries(r2), [['a', 3], [key, 5], ['b', 6]], `${key} 並列`)
        }
        let all = SPECIAL.map((k, i) => [k, i + 3])
        assert.deepStrictEqual(entries(resolvePeriods(BASE, { kp: own(all) })), all)
        assert.deepStrictEqual(entries(resolvePeriods(BASE, { kp: own(all, null) })), all, 'Object.create(null) 之表')
    })

    it('K1/K3 opt.kp 之值為參數物件: 特殊鍵名照常正規化; 參數物件本身有特殊鍵名亦保留', function() {
        let kp = own([['__proto__', { len: '5' }], ['length', { len: 6, mult: 2 }], ['x', own([['__proto__', 1], ['len', 4]])]])
        let r = resolvePeriods(BASE, { kp })
        assert.deepStrictEqual(Object.keys(r), ['__proto__', 'length', 'x'])
        assert.deepStrictEqual(Object.getOwnPropertyDescriptor(r, '__proto__').value, { len: 5 })
        assert.deepStrictEqual(r.length, { len: 6, mult: 2 })
        assert.deepStrictEqual(Object.keys(r.x), ['__proto__', 'len'])
        assert.notStrictEqual(r.length, kp.length) //新物件
    })

    it('K1 第 1 參數之表(直接呼叫): 特殊鍵名原樣回傳(自有屬性、新物件); 根數為本之換算時非標準標籤之鍵名逐一指名拋錯', function() {
        let t = own(SPECIAL.map((k, i) => [k, i + 1]))
        let r = resolvePeriods(t)
        assert.deepStrictEqual(entries(r), entries(t))
        assert.notStrictEqual(r, t)
        for (let key of SPECIAL) {
            assert.throws(() => resolvePeriods(own([[key, 3]]), { intervalSec: 86400 }), (e) => e.message === `invalid kp[${key}]: must be labeled with a time span that is a multiple of 4hr`, key)
            assert.throws(() => resolvePeriods(own([[key, 0]])), (e) => e.message === `invalid kp[${key}]: must be a positive integer or an object`, `${key} 值無效`)
        }
    })

    it('K1 鍵名之值無效 ⇒ 整張 opt.kp 拒絕(同一般鍵名)', function() {
        for (let key of SPECIAL) {
            assert.throws(() => resolvePeriods(BASE, { kp: own([['a', 3], [key, 0]]) }), { message: MSG_KP }, key)
            assert.throws(() => resolvePeriods(BASE, { kp: own([[key, 'x']]) }), { message: MSG_KP }, key)
        }
    })

    it('K2 Symbol 鍵與不可列舉鍵不屬期別(只有此類鍵者視為空表)', function() {
        let sym = Symbol('s')
        let t = { [sym]: 3, a: 4 }
        let r = resolvePeriods(BASE, { kp: t })
        assert.deepStrictEqual(entries(r), [['a', 4]])
        assert.strictEqual(Object.getOwnPropertySymbols(r).length, 0)
        assert.throws(() => resolvePeriods(BASE, { kp: { [sym]: 3 } }), { message: MSG_KP })
        assert.throws(() => resolvePeriods({ [sym]: 3 }), (e) => e.message === 'invalid kp: must be a non-empty object')

        let h = { a: 4 }
        Object.defineProperty(h, 'hidden', { value: 3, enumerable: false })
        Object.defineProperty(h, 'length', { value: 2, enumerable: false })
        assert.deepStrictEqual(entries(resolvePeriods(BASE, { kp: h })), [['a', 4]])
        let hz = { a: 4 }
        Object.defineProperty(hz, 'length', { value: 0, enumerable: false }) //不可列舉之 length 為 0 者仍非空表
        assert.deepStrictEqual(entries(resolvePeriods(BASE, { kp: hz })), [['a', 4]])
        assert.deepStrictEqual(entries(resolvePeriods(hz)), [['a', 4]])
        let h0 = {}
        Object.defineProperty(h0, 'hidden', { value: 3, enumerable: false })
        assert.throws(() => resolvePeriods(BASE, { kp: h0 }), { message: MSG_KP })
    })

    it('K5 一般鍵名(改前之固定預期值): 整數形鍵名在前、其餘依插入序, 數字字串轉數值, 各期值相異不錯置; 換算分支與錯誤訊息逐字', function() {
        let r = resolvePeriods(BASE, { kp: { b: 5, 2: 4, a: '7', 1: 3 } })
        assert.deepStrictEqual(entries(r), [['1', 3], ['2', 4], ['b', 5], ['a', 7]])
        assert.deepStrictEqual(entries(resolvePeriods({ '1day': 6, '12hr': 3 })), [['1day', 6], ['12hr', 3]])
        assert.deepStrictEqual(entries(resolvePeriods({ '1day': 6, '12hr': 3 }, { intervalSec: 86400 })), [['6day', 6], ['3day', 3]])
        assert.throws(() => resolvePeriods({ a: 3, b: 0 }), (e) => e.message === 'invalid kp[b]: must be a positive integer or an object')
        assert.throws(() => resolvePeriods({ '12hr': 3, 'x': 4 }, { intervalSec: 86400 }), (e) => e.message === 'invalid kp[x]: must be labeled with a time span that is a multiple of 4hr')
        assert.throws(() => resolvePeriods({}), (e) => e.message === 'invalid kp: must be a non-empty object')
    })

    it('K2 繼承鍵: 原型上另有鍵之表非一般物件(opt.kp 與第 1 參數皆拋錯), 不取原型上之鍵', function() {
        for (let proto of [{ x: 3 }, { length: 2 }]) {
            let t = Object.create(proto)
            t.a = 4
            assert.throws(() => resolvePeriods(BASE, { kp: t }), { message: MSG_KP })
            assert.throws(() => resolvePeriods(t), (e) => e.message === 'invalid kp: must be a non-empty object')
        }
    })

})


//CALC_V, 各 calc 用於鍵名測試之期別值(根數或參數物件; calcDirChange 為門檻百分比)
let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k) && k !== 'calcOrig').sort()
let PARAM = {
    calcIchimoku: (n) => ({ tenkan: 3, kijun: 5, senkouB: n }),
    calcBreakAge: (n) => ({ len: n, cap: 50 }),
    calcDirChangeAdp: (n) => ({ len: n, mult: 1 }),
    calcKeltner: (n) => ({ len: n, mult: 2 }),
    calcSupertrend: (n) => ({ len: n, mult: 2 }),
}
//valueOf, 第 i 個期別之值(各期相異, 使並列時之錯置可辨)
let valueOf = (c, i = 0) => (PARAM[c] ? PARAM[c](5 + i) : 5 + i)

//PRECHECK, 於走訪週期表前先逐期檢核值之 calc: [calc, 不適用之值, 固定訊息]
let PRECHECK = [
    ['calcDown', { len: 3 }, 'invalid opt.kp: must be an object of positive integers'],
    ['calcFlow', { len: 3 }, 'invalid opt.kp: must be an object of positive integers'],
    ['calcLinFit', 1, 'invalid opt.kp: must be an object of integers >= 2'],
    ['calcMomz', 1, 'invalid opt.kp: must be an object of integers >= 2'],
    ['calcRangeCover', { len: 3 }, 'invalid opt.kp: must be an object of positive integers'],
    ['calcVolx', 1, 'invalid opt.kp: must be an object of integers >= 2'],
]


describe('週期表之鍵名: 各 calc(經 resolvePeriods)', function() {

    let arr = genOhlc(400)

    it('站點全集: 讀週期表之 calc 為 calcOrig 以外之全部(30 個)', function() {
        assert.strictEqual(CALCS.length, 30)
    })

    for (let c of Object.keys(PARAM)) {

        it(`K4 ${c}: 參數物件類收到數值型期別值時, 特殊鍵名與一般鍵名同一拒絕訊息`, async function() {
            let msg = null
            //前提: 既有行為(數值型期別值不適用於參數物件類); calcDirChangeAdp 與 calcBreakAge 為固定訊息(V19), 其餘為 `len is not a number` 一類
            let reMsg = / is not a number$/
            if (c === 'calcDirChangeAdp') {
                reMsg = /^invalid opt\.kp: must be an object of \{ len, mult \}/
            }
            else if (c === 'calcBreakAge') {
                reMsg = /^invalid opt\.kp: must be an object of \{ len, cap \}/
            }
            await assert.rejects(wdt[c](arr, 'Close', { kp: { ref: 5 } }), (e) => {
                msg = e.message
                return reMsg.test(msg)
            })
            for (let key of SPECIAL) {
                await assert.rejects(wdt[c](arr, 'Close', { kp: own([[key, 5]]) }), (e) => e.message === msg, key)
            }
        })

    }

    for (let [c, bad, msg] of PRECHECK) {

        it(`K4 ${c}: 前置檢核涵蓋特殊鍵名之期別(不適用之值與有效期別並列 ⇒ 同一固定訊息)`, async function() {
            for (let key of [...SPECIAL, 'ref']) {
                await assert.rejects(wdt[c](arr, 'Close', { kp: own([['a', 5], [key, bad]]) }), (e) => e.message === msg, key)
            }
        })

    }

    for (let c of CALCS) {

        it(`K4 ${c}: 特殊鍵名之期別(單獨與全部並列)之輸出同一般鍵名者, period 即鍵名`, async function() {
            let keys = [...SPECIAL, 'ref']
            //refs, 各值以一般鍵名單獨計算之結果(並列時之第 i 期用第 i 個值)
            let refs = []
            for (let i = 0; i < keys.length; i++) {
                let ref = await wdt[c](arr, 'Close', { kp: { ref: valueOf(c, i) } })
                assert.strictEqual(ref.length, 1)
                assert.ok(ref[0].vs.length > 0, '前提: 對照期須有輸出')
                let { period: _, ...rest } = ref[0]
                refs.push(rest)
            }
            if (c !== 'calcKlr' && c !== 'calcCandle') {
                assert.notDeepStrictEqual(refs[0], refs[1], '前提: 不同值之輸出相異(並列錯置可辨)')
            }
            for (let i = 0; i < SPECIAL.length; i++) {
                let key = SPECIAL[i]
                let rs = await wdt[c](arr, 'Close', { kp: own([[key, valueOf(c, i)]]) })
                assert.strictEqual(rs.length, 1, `${key} 期數`)
                let { period, ...rest } = rs[0]
                assert.strictEqual(period, key)
                assert.deepStrictEqual(rest, refs[i], key)
            }
            let all = await wdt[c](arr, 'Close', { kp: own(keys.map((k, i) => [k, valueOf(c, i)])) })
            assert.deepStrictEqual(all.map((r) => r.period), keys)
            all.forEach((r, i) => {
                let { period, ...rest } = r
                assert.deepStrictEqual(rest, refs[i], `並列 ${period}`)
            })
        })

    }

})
