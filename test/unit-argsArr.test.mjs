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
//排程第 899 項(匯出 helper 之陣列參數同一判準與訊息; 原則 4 所有入口一致):
//  H1 匯出之 helper(聚合匯出中非 calc 者)全集固定(新增者須逐一判其參數); 接受陣列之參數: caEma 之 vs、pickValue 之 arr、dataConvert 之 methods 與 arrOhlc、dataCalibrate 之 arrSrc、arrRef、pairs; 其餘 helper(diviProt、resolvePeriods、periodInfo)無陣列參數
//  H2 上列參數給非陣列(同 BADS)⇒ `invalid <參數名>: must be an array`(同步之 caEma、pickValue 為 throw; async 之 dataConvert、dataCalibrate 為 reject), 不含輸入值、不以 console 輸出
//  H3 依參數順序由左至右報第一個無效者, 先於其他檢核(caEma 之 len、pickValue 之 key)
//  H4 空陣列之處置不變: caEma 回 [], 其餘拒 `invalid <參數名>: must be a non-empty array`(含只有一個無效元素之 [null]、[''])
//  H5 無陣列參數之 helper 不受影響


let msg = 'invalid arr: must be an array'
let msgNe = 'invalid arr: must be a non-empty array'

//CALCS, 站點全集 = 聚合匯出之全部 calc(31 個); 新增 calc 時此數須同步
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

    it('R1 站點全集: 聚合匯出之 calc 共 31 個, 各源檔之公開入口皆呼叫 chkArr(arr)', function() {
        assert.strictEqual(CALCS.length, 31, CALCS.join(','))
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


describe('匯出 helper 之陣列參數為同一判準與訊息(排程第 899 項)', function() {

    let bars = genOhlc(60)
    let tmpRoot = fileURLToPath(new URL('./_tmp/argsArr-helper/', import.meta.url))
    let calc = async(a) => [{ period: 'p', len: 1, vs: a.map((v, i) => ({ time: v.time, X: i % 7 })) }]
    let methods = [{ method: 'ma', deals: [{ keyOut: 'param', nm: { avg: 0, std: 1 } }], optMethod: {} }]

    //dcRun, dataConvert 之呼叫(over 覆寫指定之參數); 寫出目標在夾具內(檢核後移之情形下方有未建夾之斷言)
    let dcRun = (over = {}) => {
        let a = { methods, arrOhlc: bars, ...over }
        return wdt.dataConvert('n', 's', '4hr', 'price', 'ohlc', a.methods, a.arrOhlc, { ma: wdt.calcMa }, `${tmpRoot}out`, { keysIn: ['Close'] })
    }
    //calRun, dataCalibrate 之呼叫; st.calls 為 calcFn 之呼叫數
    let calRun = (over = {}, st = { calls: 0 }) => {
        let a = { arrSrc: bars, arrRef: bars, pairs: ['X'], ...over }
        let calcFn = async(x) => {
            st.calls++
            return calc(x)
        }
        return wdt.dataCalibrate(calcFn, a.arrSrc, a.arrRef, a.pairs, { a: 0 }, { nSweep: 0 })
    }

    //SITES, 陣列參數站點: [helper, 參數名, 是否 async, 呼叫(v)]
    let SITES = [
        ['caEma', 'vs', false, (v) => wdt.caEma(v, 2)],
        ['pickValue', 'arr', false, (v) => wdt.pickValue(v, 'Close')],
        ['dataConvert', 'methods', true, (v) => dcRun({ methods: v })],
        ['dataConvert', 'arrOhlc', true, (v) => dcRun({ arrOhlc: v })],
        ['dataCalibrate', 'arrSrc', true, (v) => calRun({ arrSrc: v })],
        ['dataCalibrate', 'arrRef', true, (v) => calRun({ arrRef: v })],
        ['dataCalibrate', 'pairs', true, (v) => calRun({ pairs: v })],
    ]

    after(function() {
        fs.rmSync(tmpRoot, { recursive: true, force: true })
    })

    //本案只釘住 helper 全集(新增者轉紅, 須逐一判其參數); 下列 SITES 所涵蓋者為已判定有陣列參數之七站, 源碼之呼叫站另由 unit-errMsg 之〈chkArr 之呼叫站〉釘住
    it('H1 站點全集: 聚合匯出中非 calc 之 helper 恰為這 7 個', function() {
        let helpers = Object.keys(wdt).filter((k) => !/^calc[A-Z]/.test(k) && k !== 'outputVersions').sort() //outputVersions為物件而非函數, 無參數可判
        assert.deepStrictEqual(helpers, ['caEma', 'dataCalibrate', 'dataConvert', 'diviProt', 'periodInfo', 'pickValue', 'resolvePeriods'])
    })

    for (let [helper, param, isAsync, call] of SITES) {

        it(`H2 ${helper} 之 ${param}: 非陣列 ⇒ \`invalid ${param}: must be an array\`(${isAsync ? 'reject' : 'throw'}), 不含輸入值、不以 console 輸出`, async function() {
            let exp = `invalid ${param}: must be an array`
            for (let [label, v] of BADS) {
                if (isAsync) {
                    //回傳 promise 而非同步 throw
                    let p
                    assert.doesNotThrow(() => {
                        p = call(v)
                    }, `${helper} ${label}: 不得同步 throw`)
                    let r = await mute(() => p)
                    assert.ok(!r.ok && r.err instanceof Error && r.err.message === exp, `${helper} ${param} ${label}(${r.ok ? '未拒' : String(r.err && r.err.message).slice(0, 80)})`)
                    assert.strictEqual(r.outs.length, 0, `${helper} ${label}: 不得以 console 輸出`)
                }
                else {
                    //同步 throw(非回傳 rejected promise): assert.throws 對回傳 promise 者不接受
                    let r = await mute(() => assert.throws(() => call(v), (e) => e instanceof Error && e.message === exp))
                    assert.ok(r.ok, `${helper} ${param} ${label}(${String(r.err && r.err.message).slice(0, 80)})`)
                    assert.strictEqual(r.outs.length, 0, `${helper} ${label}: 不得以 console 輸出`)
                }
            }
        })

    }

    it('H2 dataConvert 之陣列參數無效時先於任何寫檔(輸出夾不建立), dataCalibrate 先於任何 calcFn 呼叫', async function() {
        fs.rmSync(tmpRoot, { recursive: true, force: true })
        for (let v of [5, 'abc', {}, null]) {
            await assert.rejects(dcRun({ methods: v }), { message: 'invalid methods: must be an array' })
            await assert.rejects(dcRun({ arrOhlc: v }), { message: 'invalid arrOhlc: must be an array' })
        }
        assert.strictEqual(fs.existsSync(`${tmpRoot}out`), false, '輸出夾不得建立')
        let st = { calls: 0 }
        for (let key of ['arrSrc', 'arrRef', 'pairs']) {
            await assert.rejects(calRun({ [key]: 5 }, st), { message: `invalid ${key}: must be an array` })
        }
        assert.strictEqual(st.calls, 0, 'calcFn 不得被呼叫')
    })

    it('H3 依參數順序報第一個無效者, 先於其他參數之檢核', async function() {
        //caEma: vs 先於 len 與 opt
        assert.throws(() => wdt.caEma(null, 'x'), { message: 'invalid vs: must be an array' })
        assert.throws(() => wdt.caEma(null), { message: 'invalid vs: must be an array' })
        assert.throws(() => wdt.caEma(), { message: 'invalid vs: must be an array' })
        assert.throws(() => wdt.caEma({}, 2, { norm: 'x' }), { message: 'invalid vs: must be an array' })
        //pickValue: arr 先於 key
        assert.throws(() => wdt.pickValue(null, 5), { message: 'invalid arr: must be an array' })
        assert.throws(() => wdt.pickValue(), { message: 'invalid arr: must be an array' })
        //dataConvert: methods 先於 arrOhlc 與 kp; 較左之參數(keyKind)仍先報
        await assert.rejects(dcRun({ methods: null, arrOhlc: null }), { message: 'invalid methods: must be an array' })
        await assert.rejects(wdt.dataConvert('n', 's', '4hr', 'price', '', null, null, null, './unused'), { message: 'invalid keyKind: must be a non-empty string' })
        //dataCalibrate: arrSrc → arrRef → pairs; 較左之參數為空陣列時先報該參數之非空訊息
        await assert.rejects(calRun({ arrSrc: 5, arrRef: 5, pairs: 5 }), { message: 'invalid arrSrc: must be an array' })
        await assert.rejects(calRun({ arrRef: 5, pairs: 5 }), { message: 'invalid arrRef: must be an array' })
        await assert.rejects(calRun({ arrSrc: [], arrRef: 5 }), { message: 'invalid arrSrc: must be a non-empty array' })
    })

    it('H4 空陣列之處置不變: caEma 回 [], 其餘拒非空陣列之訊息(含 [null]、[\'\'])', async function() {
        assert.deepStrictEqual(wdt.caEma([], 2), [])
        assert.deepStrictEqual(wdt.caEma([], 1), [])
        for (let v of [[], [null], ['']]) {
            assert.throws(() => wdt.pickValue(v, 'Close'), { message: 'invalid arr: must be a non-empty array' })
            await assert.rejects(dcRun({ methods: v }), { message: 'invalid methods: must be a non-empty array' })
            await assert.rejects(dcRun({ arrOhlc: v }), { message: 'invalid arrOhlc: must be a non-empty array' })
            await assert.rejects(calRun({ arrSrc: v }), { message: 'invalid arrSrc: must be a non-empty array' })
            await assert.rejects(calRun({ arrRef: v }), { message: 'invalid arrRef: must be a non-empty array' })
            await assert.rejects(calRun({ pairs: v }), { message: 'invalid pairs: must be a non-empty array' })
        }
    })

    it('H4 有效之陣列(含 Array 子類與陣列之 Proxy)照常: 結果與一般陣列相同', function() {
        class Sub extends Array {}
        let vs = bars.map((b) => ({ time: b.time, value: b.Close }))
        let base = JSON.stringify(wdt.caEma(vs, 6))
        assert.strictEqual(JSON.stringify(wdt.caEma(Sub.from(vs), 6)), base)
        assert.strictEqual(JSON.stringify(wdt.caEma(new Proxy(vs, {}), 6)), base)
        let pv = JSON.stringify(wdt.pickValue(bars, 'Close'))
        assert.strictEqual(JSON.stringify(wdt.pickValue(Sub.from(bars), 'Close')), pv)
        assert.strictEqual(JSON.stringify(wdt.pickValue(new Proxy(bars, {}), 'Close')), pv)
    })

    it('H5 無陣列參數之 helper 不受影響: diviProt、resolvePeriods、periodInfo', function() {
        assert.strictEqual(wdt.diviProt(6, 3), 2)
        assert.deepStrictEqual(wdt.resolvePeriods({ '12hr': 3 }), { '12hr': 3 })
        assert.deepStrictEqual(wdt.periodInfo('12hr'), { period: '12hr', bars: 3, spanSec: 43200 })
        //kp 不是陣列參數: 給陣列仍為非空物件之訊息(未改)
        assert.throws(() => wdt.resolvePeriods([1]), { message: 'invalid kp: must be a non-empty object' })
    })

})
