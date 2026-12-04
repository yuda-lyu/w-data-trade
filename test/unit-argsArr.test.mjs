import assert from 'assert'
import fs from 'fs'
import { fileURLToPath } from 'url'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'
import { labelOf } from './unit-setupFeat.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉K2(一般參數必給, 未給即無效)、§3.6 A1(資料陣列: Array.isArray 為真, 非陣列與類陣列物件無效)、V19(固定訊息)、V20(不回顯輸入值)、§5.1(回傳 Promise 者 reject, 不同步 throw)、§7.2(依參數順序由左至右, 先於任何運算), 排程第 880 項
//  R1 各 calc(聚合匯出之全部, 含 calcOrig)之 arr 非陣列者(未給、null、數字、布林、字串、{}與類陣列物件、函數、Map、Set、TypedArray、已撤銷之陣列 Proxy 等)⇒ reject `invalid arr: must be an array`
//  R2 arr 之檢核先於 key 與 opt 之檢核
//  R3 空陣列為陣列, 其處置不變: calcMa、calcEma、calcVec 經 pickValue 拒(`invalid arr: must be a non-empty array`), 其餘回各期 vs 為空
//  R4 訊息不含輸入值、不以 console 輸出、不呼叫輸入值之方法


let msg = 'invalid arr: must be an array'
let msgNe = 'invalid arr: must be a non-empty array'

//CALCS, 站點全集 = 聚合匯出之全部 calc(29 個); 新增 calc 時此數須同步
let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k)).sort()

//NON_EMPTY, 空陣列亦拒之 calc(經 pickValue 取值)
let NON_EMPTY = ['calcEma', 'calcMa', 'calcVec']

let rvArr = Proxy.revocable([], {})
rvArr.revoke()
let rvObj = Proxy.revocable({}, {})
rvObj.revoke()

//SENT, 哨兵字串: 訊息不得含之
let SENT = 'SECRET-arr-value-7f3a'

//argsObj, arguments 物件; badToString, toString 拋錯之物件(chkArr 不得呼叫輸入值之方法)
function argsObj() {
    return arguments
}
function badToString() {
    return {
        toString: () => {
            throw new Error(SENT)
        },
    }
}

//BADS, 非陣列之各型; [標籤, 值]
let BADS = [
    ['undefined', undefined], ['null', null], ['NaN', NaN], ['0', 0], ['5', 5], ['-Infinity', -Infinity], ['true', true], ['false', false],
    ['空字串', ''], ['字串', SENT], ['長字串', 'abcdefghij'.repeat(40)], ['{}', {}], ['物件', { a: 1 }], ['無原型物件', Object.create(null)],
    ['類陣列 length 0', { length: 0 }], ['類陣列 length 3', { length: 3, 0: {}, 1: {}, 2: {} }], ['函數(0 參數)', () => 1], ['函數(1 參數)', (x) => x],
    ['Map', new Map()], ['Map[1]', new Map([[1, 2]])], ['Set', new Set([1])], ['Date', new Date(0)], ['Symbol', Symbol(SENT)], ['10n', 10n],
    ['Float64Array', new Float64Array(0)], ['Uint8Array', new Uint8Array([1, 2, 3])], ['已撤銷之陣列 Proxy', rvArr.proxy], ['已撤銷之物件 Proxy', rvObj.proxy],
    ['偽造 toStringTag 為 Array 之物件', { [Symbol.toStringTag]: 'Array', length: 0 }], ['以陣列為原型之物件', Object.create([])],
    ['arguments 物件', argsObj()], ['toString 拋錯之物件', badToString()],
]


//mute, 記錄 fn 執行期間之 console 輸出
let mute = async(fn) => {
    let outs = []
    let keys = ['log', 'warn', 'error', 'info', 'debug']
    let org = {}
    for (let k of keys) {
        org[k] = console[k]
        console[k] = (...a) => {
            outs.push(a)
        }
    }
    let err = null
    let ok = false
    try {
        await fn()
        ok = true
    }
    catch (e) {
        err = e
    }
    finally {
        for (let k of keys) {
            console[k] = org[k]
        }
    }
    return { err, ok, outs }
}


describe('各 calc 之 arr 為必須參數且須為陣列(排程第 880 項)', function() {

    it('R1 站點全集: 聚合匯出之 calc 共 29 個, 各源檔之公開入口皆呼叫 chkArr(arr)', function() {
        assert.strictEqual(CALCS.length, 29, CALCS.join(','))
        for (let name of CALCS) {
            let code = fs.readFileSync(fileURLToPath(new URL(`../src/${name}.mjs`, import.meta.url)), 'utf8')
            assert.strictEqual((code.match(/^ {8}chkArr\(arr\)\r?$/gm) || []).length, 1, `${name} 須恰一處呼叫`)
            assert.strictEqual((code.match(/^import chkArr from '\.\/chkArr\.mjs'\r?$/gm) || []).length, 1, `${name} 須匯入 chkArr`)
        }
    })

    for (let name of CALCS) {

        it(`R1/R4 ${name}: 非陣列之 arr ⇒ reject(不同步 throw)\`${msg}\`, 不含輸入值、不以 console 輸出`, async function() {
            for (let [label, v] of BADS) {
                //R1: 回傳 promise 而非同步 throw
                let p
                assert.doesNotThrow(() => {
                    p = wdt[name](v, 'Close')
                }, `${name} ${label}: 不得同步 throw`)
                assert.ok(p && typeof p.then === 'function', `${name} ${label}: 須回傳 promise`)
                let r = await mute(() => p)
                assert.ok(!r.ok && r.err instanceof Error && r.err.message === msg, `${name} ${label}(${r.ok ? '未拒' : String(r.err && r.err.message).slice(0, 80)})`)
                assert.strictEqual(r.outs.length, 0, `${name} ${label}: 不得以 console 輸出`)
            }
            //完全未給(無引數)
            await assert.rejects(wdt[name](), (e) => e.message === msg, `${name} 無引數`)
        })

        it(`R2 ${name}: arr 之檢核先於 key 與 opt(依參數順序)`, async function() {
            for (let v of [undefined, null, 0, '', {}, 'abc']) {
                for (let key of [undefined, null, '', 5, 'Close']) {
                    await assert.rejects(wdt[name](v, key, { intervalSec: 'abc', kp: { x: 'bad' } }), (e) => e.message === msg, `${name} arr ${labelOf(v)} key ${labelOf(key)} 壞 opt`)
                }
                await assert.rejects(wdt[name](v, 'Close', 5), (e) => e.message === msg, `${name} arr ${labelOf(v)} opt 非物件`)
                await assert.rejects(wdt[name](v, 'Close', rvObj.proxy), (e) => e.message === msg, `${name} arr ${labelOf(v)} opt 已撤銷之 Proxy`)
            }
        })

    }

    it('R3 空陣列: calcMa、calcEma、calcVec 拒(非空陣列之訊息, 同以往), 其餘各期 vs 為空(同以往)', async function() {
        for (let name of CALCS) {
            if (NON_EMPTY.includes(name)) {
                await assert.rejects(wdt[name]([], 'Close'), (e) => e.message === msgNe, name)
                continue
            }
            let rrs = await wdt[name]([], 'Close')
            assert.ok(Array.isArray(rrs) && rrs.length > 0 && rrs.every((r) => Array.isArray(r.vs) && r.vs.length === 0), `${name}: ${JSON.stringify(rrs).slice(0, 80)}`)
        }
    })

    it('R1 有效之陣列(含 Array 子類與陣列之 Proxy)照常: 結果與一般陣列相同', async function() {
        class Sub extends Array {}
        let arr = genOhlc(500)
        let sub = Sub.from(arr)
        let px = new Proxy(arr, {})
        for (let name of CALCS) {
            let base = JSON.stringify(await wdt[name](arr, 'Close'))
            assert.strictEqual(JSON.stringify(await wdt[name](sub, 'Close')), base, `${name} 子類`)
            assert.strictEqual(JSON.stringify(await wdt[name](px, 'Close')), base, `${name} Proxy`)
        }
    })

})
