import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import dataConvert from '../src/dataConvert.mjs'
import dataCalibrate from '../src/dataCalibrate.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格V11(每鍵只讀一次, 檢測之值即使用之值): dataConvert、dataCalibrate於入口讀得之optMethod值以快照下傳, 同一鍵於單次呼叫只讀使用端物件一次; 不得丟失本套件不認得之鍵


//counted, 存取器物件: 每個鍵之讀取次數記於cnt; vals為各鍵之回傳值序列(依序取, 取盡沿用末值)
let counted = (vals, cnt, setLog = null) => {
    let o = {}
    Object.keys(vals).forEach((k) => {
        cnt[k] = 0
        Object.defineProperty(o, k, {
            enumerable: true,
            configurable: true,
            get() {
                let s = vals[k]
                let v = s[Math.min(cnt[k], s.length - 1)]
                cnt[k]++
                return v
            },
            set(v) {
                setLog?.push([k, v])
            },
        })
    })
    return o
}

let arr = genOhlc(40)
let METHOD = (name, optMethod) => ({ method: name, deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod })

//mkCalc, 自訂calc: 重複讀optMethod之鍵並記錄所見之值
let mkCalc = (seen) => async (a, keyIn, om) => {
    seen.push({ intervalSec: [om.intervalSec, om.intervalSec], myKey: [om.myKey, om.myKey], keys: Object.keys(om), proto: Object.getPrototypeOf(om) })
    return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: v.Close })) }]
}

let run = (methods, kp, keysIn = ['Close', 'High']) => dataConvert('n', 's', '4hr', 'price', 'ohlc', methods, arr, kp, './tmp/never', { denyOutput: true, keysIn })


describe('dataConvert: optMethod入口快照', function() {

    it('各鍵於單次呼叫只讀使用端物件一次(跨多個keyIn與method), calc見到入口讀得之值', async function() {
        let cnt = {}
        let om = counted({ intervalSec: [14400, 86400], myKey: ['a', 'b'] }, cnt)
        let seen = []
        await run([METHOD('A', om), METHOD('B', om)], { A: mkCalc(seen), B: mkCalc(seen) })
        assert.deepStrictEqual(cnt, { intervalSec: 1, myKey: 1 })
        assert.strictEqual(seen.length, 4)
        seen.forEach((s) => {
            assert.deepStrictEqual(s.intervalSec, [14400, 14400])
            assert.deepStrictEqual(s.myKey, ['a', 'a'])
            assert.deepStrictEqual(s.keys, ['intervalSec', 'myKey'])
            assert.strictEqual(s.proto, Object.prototype)
        })
    })

    it('內建calc之intervalSec讀一次(入口與calc不再各讀一次)', async function() {
        let cnt = {}
        let om = counted({ intervalSec: [86400, 14400] }, cnt)
        let rs = await run([{ method: 'E', deals: [{ keyOut: 'value', nm: { avg: 0, std: 1 } }], optMethod: om }], { E: wdt.calcEma }, ['Close'])
        assert.strictEqual(cnt.intervalSec, 1)
        assert.ok(rs.length > 0)
        assert.ok(rs[0].periods.every((p) => /day$/.test(p.period || p)), JSON.stringify(rs[0].periods))
    })

    it('不認得之鍵與null原型物件照收, 快照保留原型', async function() {
        let om = Object.create(null)
        om.myKey = 7
        let seen = []
        await run([METHOD('A', om)], { A: mkCalc(seen) }, ['Close'])
        assert.strictEqual(seen[0].proto, null)
        assert.deepStrictEqual(seen[0].myKey, [7, 7])
    })

    it('Symbol鍵與不可列舉鍵亦在快照內且值之身分不變(使用端可據以跨呼叫識別同一選項), 可列舉性照原物件', async function() {
        let sy = Symbol('id')
        let tag = {}
        let hid = {}
        let om = { [sy]: tag }
        Object.defineProperty(om, 'hidden', { value: hid, enumerable: false })
        let seen = []
        let kp = {
            A: async (a, k, o) => {
                seen.push({ o, tag: o[sy], hid: o.hidden, keys: Object.keys(o) })
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            }
        }
        await run([METHOD('A', om)], kp, ['Close'])
        await run([METHOD('A', om)], kp, ['Close'])
        assert.strictEqual(seen.length, 2)
        assert.notStrictEqual(seen[0].o, seen[1].o)
        for (let s of seen) {
            assert.strictEqual(s.tag, tag)
            assert.strictEqual(s.hid, hid)
            assert.deepStrictEqual(s.keys, [])
        }
    })

    it('calc對既有鍵之寫入照舊寫回使用端物件', async function() {
        let om = { count: 0, fixed: 1 }
        await run([METHOD('A', om)], {
            A: async (a, k, o) => {
                o.count = o.count + 1
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            },
        })
        assert.strictEqual(om.count, 2)
    })

    it('沒被讀到之存取器不呼叫', async function() {
        let cnt = {}
        let om = counted({ never: ['x'] }, cnt)
        await run([METHOD('A', om)], { A: async (a) => [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }] }, ['Close'])
        assert.strictEqual(cnt.never, 0)
    })

    it('存取器拋錯: 錯誤照原樣傳給calc(不留存、不改寫), 成功讀到值前之每次讀取皆呼叫使用端', async function() {
        let n = 0
        let om = {
            get bad() {
                n++
                throw new Error(`fail-${n}`)
            },
        }
        let got = []
        await run([METHOD('A', om)], {
            A: async (a, k, o) => {
                for (let i = 0; i < 2; i++) {
                    try {
                        got.push(o.bad)
                    }
                    catch (e) {
                        got.push(e.message)
                    }
                }
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            },
        }, ['Close'])
        assert.deepStrictEqual(got, ['fail-1', 'fail-2'])
        assert.strictEqual(n, 2)
    })

    it('calc刪除傳入物件之鍵只作用於快照, 使用端物件不受影響', async function() {
        let om = { a: 1, b: 2 }
        let seen = []
        await run([METHOD('A', om)], {
            A: async (a, k, o) => {
                delete o.b
                seen.push(Object.keys(o))
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            },
        }, ['Close'])
        assert.deepStrictEqual(seen, [['a']])
        assert.deepStrictEqual(om, { a: 1, b: 2 })
    })

    it('optMethod為類別實例者照舊reject(非一般物件)', async function() {
        class Om {}
        await assert.rejects(run([METHOD('A', new Om())], { A: mkCalc([]) }), { message: 'invalid opt: must be a readable object' })
    })

    //改前即然: 未給者calc收到{}
    it('optMethod未給者calc收到空物件', async function() {
        let got = []
        await run([{ method: 'A', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }] }], {
            A: async (a, k, o) => {
                got.push(o)
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            },
        }, ['Close'])
        assert.deepStrictEqual(got, [{}])
    })

    it('鍵之列舉拋錯之Proxy無法建快照, 原物件照傳給calc(改前即然)', async function() {
        let target = { a: 1 }
        let om = new Proxy(target, {
            ownKeys() {
                throw new Error('no-keys')
            },
        })
        let got = []
        await run([METHOD('A', om)], {
            A: async (a, k, o) => {
                got.push(o === om)
                return [{ period: 'p', len: 1, vs: a.map((v) => ({ time: v.time, X: 1 })) }]
            },
        }, ['Close'])
        assert.deepStrictEqual(got, [true])
    })

})


describe('dataCalibrate: optMethodInit與opt.optMethodRef入口快照', function() {

    let mkArr = (n) => Array.from({ length: n }, (_, i) => ({ time: `t${i}`, u: Math.sin(i * 1.7) }))
    let calcFn = (seen) => async (a, keyIn, om) => {
        seen.push([om.a, om.a, om.myKey, om.myKey])
        let x = om.a !== undefined ? om.a : 0
        return [{ period: 'p1', len: 1, vs: a.map((v) => ({ time: v.time, X: v.u + x * v.u * v.u })) }]
    }

    it('兩個optMethod之各鍵於單次呼叫只讀使用端物件一次, calcFn見到入口讀得之值', async function() {
        let cntInit = {}
        let cntRef = {}
        let init = counted({ a: [0, 9], myKey: ['i', 'z'] }, cntInit)
        let ref = counted({ a: [0.1, 9], myKey: ['r', 'z'] }, cntRef)
        let seen = []
        let a = mkArr(400)
        let r = await dataCalibrate(calcFn(seen), a, a, ['X'], init, { optMethodRef: ref, params: ['a'] })
        assert.deepStrictEqual(cntInit, { a: 1, myKey: 1 })
        assert.deepStrictEqual(cntRef, { a: 1, myKey: 1 })
        assert.ok(seen.length > 1)
        assert.deepStrictEqual(seen[0], [0.1, 0.1, 'r', 'r'])
        assert.deepStrictEqual(seen[1], [0, 0, 'i', 'i'])
        assert.strictEqual(r.optMethod.myKey, 'i')
    })

    it('同一物件給兩者只建一份快照, 各鍵只讀一次', async function() {
        let cnt = {}
        let om = counted({ a: [0.1], myKey: ['m'] }, cnt)
        let a = mkArr(200)
        await dataCalibrate(calcFn([]), a, a, ['X'], om, { optMethodRef: om, params: ['a'] })
        assert.deepStrictEqual(cnt, { a: 1, myKey: 1 })
    })

    it('不給optMethodRef時取空物件(改前即然)', async function() {
        let a = mkArr(100)
        let seen = []
        await dataCalibrate(calcFn(seen), a, a, ['X'], { a: 0 })
        assert.deepStrictEqual(seen[0], [undefined, undefined, undefined, undefined])
    })

})
