import assert from 'assert'
import fs from 'fs'
import { fileURLToPath } from 'url'
import wdt from '../src/WDataTrade.mjs'
import dataCalibrate from '../src/dataCalibrate.mjs'
import pickValue from '../src/pickValue.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉§6 V19(失敗訊息一律 `invalid <名稱>: must be <種類描述>`, 不含輸入值)、K2(必須參數給錯值即拒)、V17(檢核先於任何計算)與第 795 項(主控裁定: dataCalibrate 與 pickValue 之舊格式訊息統一為 V19; 各參數之有效判準不變; calcMacd 之內部不變式 `invalid data` 保留)
//  C1 dataCalibrate 之必須參數: calcFn 非函式 ⇒ `invalid calcFn: must be a function`; arrSrc、arrRef、pairs 不是陣列 ⇒ `invalid arrSrc: must be an array` 等(排程第 899 項), 空陣列 ⇒ `invalid arrSrc: must be a non-empty array` 等; optMethodInit 非非空物件 ⇒ `invalid optMethodInit: must be a non-empty object`
//  C2 檢核順序 calcFn → arrSrc → arrRef → pairs → optMethodInit, 先於 pairs 元素與 opt 之檢核與任何計算(calcFn 不被呼叫); 訊息不含輸入值、不以 console 輸出
//  C3 pickValue: arr 不是陣列 ⇒ `invalid arr: must be an array`(排程第 899 項), 空陣列 ⇒ `invalid arr: must be a non-empty array`; key 非非空字串 ⇒ `invalid key: must be a non-empty string`; arr 先於 key
//  C4 經 pickValue 取值之 calc(calcMa、calcEma、calcVec、calcMacd)之 arr 與 key 無效時訊息同 pickValue
//  C5 有效輸入不受影響
//  C6 calcMacd 之 `invalid data`(內部不變式)不改(不在本輪範圍): 以原始碼核對該字面仍在


let SENT = 'SENTINEL-795c-8a41'

//revoked, 已撤銷之 Proxy(對它呼叫 String 或 inspect 會拋錯, 故標籤固定)
let revoked = (t) => {
    let p = Proxy.revocable(t, {})
    p.revoke()
    return p.proxy
}

//mute, 執行 fn 期間攔截 console 全部方法, 回傳 { err, val, outs }
let mute = async (fn) => {
    let names = ['log', 'warn', 'error', 'info', 'debug']
    let orgs = {}
    let r = { err: null, val: null, outs: [] }
    names.forEach((k) => {
        orgs[k] = console[k]
        console[k] = (...a) => {
            r.outs.push([k, a.length])
        }
    })
    try {
        r.val = await fn()
    }
    catch (err) {
        r.err = err
    }
    finally {
        names.forEach((k) => {
            console[k] = orgs[k]
        })
    }
    return r
}

//各參數之無效值: [標籤, 值](標籤固定, 不對值呼叫 String)
let NOT_FUN = [
    ['undefined', undefined], ['null', null], ['數字 0', 0], ['數字 5', 5], ['NaN', NaN], ['true', true], ['false', false], ['字串', SENT], ['空字串', ''], ['空物件', {}], ['物件', { call: () => 1 }], ['空陣列', []], ['陣列', [() => 1]], ['symbol', Symbol('s')], ['bigint', 10n], ['Map', new Map()],
]
let NOT_ARR = [
    ['undefined', undefined], ['null', null], ['數字', 5], ['字串', SENT], ['空字串', ''], ['空物件', {}], ['物件', { 0: 'a', length: 1 }], ['空陣列', []], ['true', true], ['函數', () => []], ['symbol', Symbol('s')], ['bigint', 10n], ['已撤銷之陣列 Proxy', revoked([])], ['Map', new Map()],
]
let NOT_OBJ = [
    ['undefined', undefined], ['null', null], ['數字', 5], ['字串', SENT], ['空物件', {}], ['陣列', [{ a: 0 }]], ['空陣列', []], ['true', true], ['symbol', Symbol('s')], ['bigint', 10n], ['已撤銷之 Proxy', revoked({})], ['函數', () => {}],
]
let NOT_STR = [
    ['undefined', undefined], ['null', null], ['數字 0', 0], ['數字 5', 5], ['NaN', NaN], ['true', true], ['false', false], ['空物件', {}], ['空陣列', []], ['字串陣列', ['Close']], ['函數', () => 'Close'], ['symbol', Symbol('s')], ['bigint', 10n], ['空字串', ''], ['包裝字串', Object('Close')], ['toString 回傳哨兵之物件', { toString: () => SENT }], ['已撤銷之 Proxy', revoked({})],
]


describe('dataCalibrate 與 pickValue 必須參數之檢核: V19 訊息與檢核順序(第 795 項最末輪)', function() {

    describe('dataCalibrate', function() {

        let mkArr = (n) => {
            let arr = []
            for (let i = 0; i < n; i++) {
                arr.push({ time: `t${i}`, u: Math.sin(i * 1.7) })
            }
            return arr
        }
        let ARR = mkArr(300)

        //mk, 一組全部有效之參數與記錄 calcFn 呼叫次數之計數器; over 覆寫指定之參數
        let mk = (over = {}) => {
            let st = { calls: 0 }
            let calcFn = async (arr, keyIn, om) => {
                st.calls++
                let a = om.a !== undefined ? om.a : 0
                return [{ period: 'p1', len: 1, vs: arr.map((v) => ({ time: v.time, X: v.u + a * v.u * v.u })) }]
            }
            let a = { calcFn, arrSrc: ARR, arrRef: ARR, pairs: ['X'], optMethodInit: { a: 0 }, opt: { optMethodRef: { a: 0.1 }, nSweep: 0 }, ...over }
            return { a, st }
        }
        let run = (a) => dataCalibrate(a.calcFn, a.arrSrc, a.arrRef, a.pairs, a.optMethodInit, a.opt)

        //expectFail, 以 over 覆寫後呼叫: reject 固定訊息(逐字)、calcFn 未被呼叫、無 console 輸出、訊息不含輸入值
        let expectFail = async (tag, over, msg) => {
            let { a, st } = mk(over) //over 覆寫 calcFn 時(被測之參數本身)計數器不適用, 計數恆為 0
            let r = await mute(() => run(a))
            assert.ok(r.err instanceof Error, `${tag}: 應 reject`)
            assert.ok(r.err.message === msg, `${tag}: 訊息應為 ${msg}(實際 ${String(r.err.message).slice(0, 100)})`)
            assert.ok(!r.err.message.includes(SENT), `${tag}: 訊息不得含輸入值`)
            assert.ok(st.calls === 0, `${tag}: calcFn 不得被呼叫`)
            assert.ok(r.outs.length === 0, `${tag}: 不得以 console 輸出`)
        }

        it('C1 calcFn 非函式 ⇒ reject `invalid calcFn: must be a function`', async function() {
            for (let [label, v] of NOT_FUN) {
                await expectFail(`calcFn ${label}`, { calcFn: v }, 'invalid calcFn: must be a function')
            }
        })

        for (let key of ['arrSrc', 'arrRef', 'pairs']) {
            it(`C1 ${key} 不是陣列 ⇒ reject \`invalid ${key}: must be an array\`; 空陣列 ⇒ \`invalid ${key}: must be a non-empty array\``, async function() {
                for (let [label, v] of NOT_ARR) {
                    let kind = label === '空陣列' ? 'a non-empty array' : 'an array'
                    await expectFail(`${key} ${label}`, { [key]: v }, `invalid ${key}: must be ${kind}`)
                }
            })
        }

        it('C1 optMethodInit 非非空物件 ⇒ reject `invalid optMethodInit: must be a non-empty object`', async function() {
            for (let [label, v] of NOT_OBJ) {
                await expectFail(`optMethodInit ${label}`, { optMethodInit: v }, 'invalid optMethodInit: must be a non-empty object')
            }
        })

        it('C2 檢核順序 calcFn → arrSrc → arrRef → pairs → optMethodInit, 先於 pairs 之元素與 opt 之檢核', async function() {
            let order = [
                ['calcFn', 'invalid calcFn: must be a function'],
                ['arrSrc', 'invalid arrSrc: must be an array'],
                ['arrRef', 'invalid arrRef: must be an array'],
                ['pairs', 'invalid pairs: must be an array'],
                ['optMethodInit', 'invalid optMethodInit: must be a non-empty object'],
            ]
            let over = { calcFn: 5, arrSrc: 5, arrRef: 5, pairs: 5, optMethodInit: 5 }
            for (let [key, msg] of order) {
                await expectFail(`第一個無效為 ${key}`, over, msg)
                over = { ...over, [key]: mk().a[key] }
            }
            //五個必須參數皆有效而 pairs 之元素與 opt 無效: 另有固定訊息(未改)
            await expectFail('pairs 之元素無效', { pairs: [{ keyOutRef: 'X' }] }, 'invalid pairs[0].keyOutSrc: must be a non-empty string')
            await expectFail('opt.params 無效', { opt: { params: 5 } }, 'invalid opt.params: must be a non-empty array of non-empty strings')
        })

        it('C5 有效輸入照常: 回傳搜尋結果(含 nSweep 為 0 之不搜尋)', async function() {
            let { a, st } = mk()
            let r = await run(a)
            assert.ok(r.adopt === false && r.nEval === 1 + 0, `nSweep 為 0 不搜尋: nEval ${r.nEval}`)
            assert.deepStrictEqual(r.optMethod, { a: 0 })
            assert.ok(st.calls >= 2, 'calcFn 被呼叫(參考側與來源側)')
            let { a: a2 } = mk({ opt: { optMethodRef: { a: 0.1 } } })
            let r2 = await run(a2)
            assert.ok(r2.nEval > 1, '預設搜尋')
        })

    })

    describe('pickValue', function() {

        let ARR_OK = [{ time: 't1', Close: 10 }, { time: 't2', Close: 20 }]

        it('C3 arr 不是陣列 ⇒ throw `invalid arr: must be an array`, 空陣列 ⇒ throw `invalid arr: must be a non-empty array`(皆先於 key 之檢核)', function() {
            for (let [label, v] of NOT_ARR) {
                let msg = label === '空陣列' ? 'invalid arr: must be a non-empty array' : 'invalid arr: must be an array'
                let err = null
                try {
                    pickValue(v, 'Close')
                }
                catch (e) {
                    err = e
                }
                assert.ok(err instanceof Error && err.message === msg, `arr ${label}: 訊息(實際 ${err && String(err.message).slice(0, 80)})`)
                assert.ok(!err.message.includes(SENT), `arr ${label}: 訊息不得含輸入值`)
                //arr 與 key 皆無效時報 arr
                let err2 = null
                try {
                    pickValue(v, 5)
                }
                catch (e) {
                    err2 = e
                }
                assert.ok(err2 instanceof Error && err2.message === msg, `arr ${label} 且 key 無效: 先報 arr`)
            }
        })

        it('C3 key 非非空字串 ⇒ throw `invalid key: must be a non-empty string`', function() {
            for (let [label, v] of NOT_STR) {
                let err = null
                try {
                    pickValue(ARR_OK, v)
                }
                catch (e) {
                    err = e
                }
                assert.ok(err instanceof Error && err.message === 'invalid key: must be a non-empty string', `key ${label}: 訊息(實際 ${err && String(err.message).slice(0, 80)})`)
                assert.ok(!err.message.includes(SENT), `key ${label}: 訊息不得含輸入值`)
            }
        })

        it('C5 有效輸入照常: 取出 time 與 value', function() {
            assert.deepStrictEqual(pickValue(ARR_OK, 'Close'), [{ time: 't1', value: 10 }, { time: 't2', value: 20 }])
        })

    })

    describe('C4 經 pickValue 取值之 calc(calcMa、calcEma、calcVec、calcMacd)', function() {

        let arr = genOhlc(60)

        for (let name of ['calcMa', 'calcEma', 'calcVec']) {
            it(`${name}: 非陣列之 arr ⇒ \`invalid arr: must be an array\`(各 calc 共通, 排程第 880 項); 空陣列 ⇒ \`invalid arr: must be a non-empty array\`(同 pickValue); key 無效 ⇒ \`invalid key: must be a non-empty string\``, async function() {
                for (let [label, v] of NOT_ARR) {
                    let exp = label === '空陣列' ? 'invalid arr: must be a non-empty array' : 'invalid arr: must be an array'
                    let r = await mute(() => wdt[name](v, 'Close'))
                    assert.ok(r.err instanceof Error && r.err.message === exp, `${name} arr ${label}(實際 ${r.err && String(r.err.message).slice(0, 80)})`)
                    assert.ok(r.outs.length === 0, `${name} arr ${label}: 不得以 console 輸出`)
                }
                for (let [label, v] of NOT_STR) {
                    let r = await mute(() => wdt[name](arr, v))
                    assert.ok(r.err instanceof Error && r.err.message === 'invalid key: must be a non-empty string', `${name} key ${label}(實際 ${r.err && String(r.err.message).slice(0, 80)})`)
                }
            })
        }

        it('C6 calcMacd 之內部不變式訊息 `invalid data` 不改(主控第 694 項裁示保留): 原始碼仍為 throw new Error(`invalid data`)', function() {
            let code = fs.readFileSync(fileURLToPath(new URL('../src/calcMacd.mjs', import.meta.url)), 'utf8')
            assert.strictEqual((code.match(/throw new Error\(`invalid data`\)/g) || []).length, 1)
        })

        it('calcMacd: 非陣列之 arr ⇒ `invalid arr: must be an array`(各 calc 共通, 排程第 880 項; 先於 pickValue); 空陣列為無資料(各期 vs 為空, 同以往)', async function() {
            for (let [label, v] of NOT_ARR.filter((x) => x[0] !== '空陣列')) {
                let r = await mute(() => wdt.calcMacd(v, 'Close'))
                assert.ok(r.err instanceof Error && r.err.message === 'invalid arr: must be an array', `calcMacd arr ${label}(實際 ${r.err && String(r.err.message).slice(0, 80)})`)
                assert.ok(r.outs.length === 0, `calcMacd arr ${label}: 不得以 console 輸出`)
            }
            let rrs = await wdt.calcMacd([], 'Close')
            assert.ok(rrs.length > 0 && rrs.every((r) => r.vs.length === 0))
        })

    })

})
