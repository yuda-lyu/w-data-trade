import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dataConvert from '../src/dataConvert.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉§6 V19(失敗訊息一律 `invalid <名稱>: must be <種類描述>`, 不含輸入值)、K2(必須參數給錯值即拒)、V17(檢核先於任何計算與寫檔)、§11〈寫入或刪除目標之路徑 opt 比照〉(寫出目標給了而無效即拒), 與第 795 項(主控裁定: dataConvert 之舊格式訊息統一為 V19, fdSelfData 之判定改以 wsemi chkPath 為底, 判準不放寬)
//  A1 name、symbol、interval 非非空字串 ⇒ `invalid <名稱>: must be a non-empty string`
//  A2 cointpe、keyKind 非非空字串 ⇒ `invalid <名稱>: must be a non-empty string`(含 NUL ⇒ `must not contain a NUL character`; 檔名段之規則見 unit-dataConvertWrite W8)
//  A3 methods、arrOhlc 非非空陣列 ⇒ `invalid methods: must be a non-empty array`、`invalid arrOhlc: must be a non-empty array`; kp 非非空物件 ⇒ `invalid kp: must be a non-empty object`
//  A4 fdSelfData 非非空字串 ⇒ `invalid fdSelfData: must be a non-empty string`; 含 NUL ⇒ `invalid fdSelfData: must not contain a NUL character`(wsemi chkPath 之二分; 判準與原版相同: 非空字串且不含 NUL)
//  A5 檢核順序 name、symbol、interval、cointpe、keyKind、methods、arrOhlc、kp、fdSelfData: 多個無效時報第一個
//  A6 上列檢核皆先於任何計算(calc 與 funAddKeysIn 不被呼叫)與寫檔(含 denyOutput 為 true), 訊息不含輸入值、不以 console 輸出
//  A7 有效輸入不受影響(正常寫出)


let SENT = 'SENTINEL-795b-3d9a'
let fdRoot = fileURLToPath(new URL('./_tmp/unit-dataConvertArgs/', import.meta.url))
let seq = 0
let fresh = () => {
    let fd = path.join(fdRoot, `d${seq++}`)
    return fd
}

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


describe('dataConvert 必須參數之檢核: V19 訊息與檢核順序(第 795 項)', function() {

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        try {
            fs.rmdirSync(fileURLToPath(new URL('./_tmp/', import.meta.url))) //test/_tmp 已空時一併移除(非空則保留)
        }
        catch (err) {
            //非空或不存在
        }
    })

    //mk, 一組全部有效之參數與記錄 calc、funAddKeysIn 呼叫次數之計數器; over 覆寫指定之參數
    let mk = (over = {}) => {
        let st = { calc: 0, add: 0 }
        let kp = {
            fx: async () => {
                st.calc++
                return [{ period: 'a', len: 1, vs: [{ time: 't0', X: 10 }] }]
            },
        }
        let a = {
            name: 'n',
            symbol: 's',
            interval: '4hr',
            cointpe: 'price',
            keyKind: 'ohlc',
            methods: [{ method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }] }],
            arrOhlc: [{ time: 't0' }],
            kp,
            fdSelfData: fresh(),
            opt: {
                funAddKeysIn: (v) => {
                    st.add++
                    return v
                },
            },
            ...over,
        }
        return { a, st }
    }
    let run = (a) => dataConvert(a.name, a.symbol, a.interval, a.cointpe, a.keyKind, a.methods, a.arrOhlc, a.kp, a.fdSelfData, a.opt)

    //expectFail, 以 over 覆寫後呼叫: reject 固定訊息(逐字)、calc 與 funAddKeysIn 未被呼叫、不建立輸出夾、無 console 輸出、訊息不含輸入值(denyOutput 開與關)
    let expectFail = async (tag, over, msg) => {
        for (let denyOutput of [false, true]) {
            let { a, st } = mk(over)
            a.opt = { ...a.opt, denyOutput }
            let r = await mute(() => run(a))
            assert.ok(r.err instanceof Error, `${tag} denyOutput=${denyOutput}: 應 reject`)
            assert.ok(r.err.message === msg, `${tag} denyOutput=${denyOutput}: 訊息應為 ${msg}(實際 ${String(r.err.message).slice(0, 100)})`)
            assert.ok(!r.err.message.includes(SENT), `${tag}: 訊息不得含輸入值`)
            assert.ok(st.calc === 0 && st.add === 0, `${tag}: calc 與 funAddKeysIn 不得被呼叫`)
            assert.ok(r.outs.length === 0, `${tag}: 不得以 console 輸出`)
            if (typeof a.fdSelfData === 'string' && !a.fdSelfData.includes('\0') && a.fdSelfData.startsWith(fdRoot)) {
                assert.ok(!fs.existsSync(a.fdSelfData), `${tag}: 不得建立輸出夾`)
            }
        }
    }

    //各參數之無效值: [標籤, 值](標籤固定, 不對值呼叫 String)
    let NOT_STR = [
        ['undefined', undefined], ['null', null], ['數字 0', 0], ['數字 5', 5], ['NaN', NaN], ['true', true], ['false', false], ['空物件', {}], ['空陣列', []], ['字串陣列', ['a']],
        ['函數', () => 'a'], ['symbol', Symbol('s')], ['bigint', 10n], ['空字串', ''], ['包裝字串', Object('abc')], ['toString 回傳哨兵之物件', { toString: () => SENT }], ['已撤銷之 Proxy', revoked({})],
    ]
    let NOT_ARR = [
        ['undefined', undefined], ['null', null], ['數字', 5], ['字串', SENT], ['空字串', ''], ['空物件', {}], ['物件', { 0: 'a', length: 1 }], ['空陣列', []], ['true', true], ['函數', () => []], ['symbol', Symbol('s')], ['已撤銷之陣列 Proxy', revoked([])], ['Map', new Map()],
    ]
    let NOT_OBJ = [
        ['undefined', undefined], ['null', null], ['數字', 5], ['字串', SENT], ['空物件', {}], ['陣列', [{ fx: () => {} }]], ['true', true], ['symbol', Symbol('s')], ['已撤銷之 Proxy', revoked({})], ['函數', () => {}],
    ]

    describe('A1 name、symbol、interval', function() {

        for (let key of ['name', 'symbol', 'interval']) {
            it(`${key} 非非空字串 ⇒ reject \`invalid ${key}: must be a non-empty string\`(先於任何計算與寫檔)`, async function() {
                for (let [label, v] of NOT_STR) {
                    await expectFail(`${key} ${label}`, { [key]: v }, `invalid ${key}: must be a non-empty string`)
                }
            })
        }

    })

    describe('A2 cointpe、keyKind', function() {

        for (let key of ['cointpe', 'keyKind']) {
            it(`${key} 非非空字串 ⇒ reject \`invalid ${key}: must be a non-empty string\`; 含 NUL ⇒ \`must not contain a NUL character\`(不含輸入值)`, async function() {
                for (let [label, v] of NOT_STR) {
                    await expectFail(`${key} ${label}`, { [key]: v }, `invalid ${key}: must be a non-empty string`)
                }
                await expectFail(`${key} 含 NUL`, { [key]: `a\0${SENT}` }, `invalid ${key}: must not contain a NUL character`)
            })
        }

    })

    describe('A3 methods、arrOhlc、kp', function() {

        it('methods 非非空陣列 ⇒ reject `invalid methods: must be a non-empty array`', async function() {
            for (let [label, v] of NOT_ARR) {
                await expectFail(`methods ${label}`, { methods: v }, 'invalid methods: must be a non-empty array')
            }
        })

        it('arrOhlc 非非空陣列 ⇒ reject `invalid arrOhlc: must be a non-empty array`', async function() {
            for (let [label, v] of NOT_ARR) {
                await expectFail(`arrOhlc ${label}`, { arrOhlc: v }, 'invalid arrOhlc: must be a non-empty array')
            }
        })

        it('kp 非非空物件 ⇒ reject `invalid kp: must be a non-empty object`', async function() {
            for (let [label, v] of NOT_OBJ) {
                await expectFail(`kp ${label}`, { kp: v }, 'invalid kp: must be a non-empty object')
            }
        })

    })

    describe('A4 fdSelfData(以 wsemi chkPath 判定; 判準與原版相同)', function() {

        it('非非空字串 ⇒ reject `invalid fdSelfData: must be a non-empty string`', async function() {
            for (let [label, v] of NOT_STR) {
                await expectFail(`fdSelfData ${label}`, { fdSelfData: v }, 'invalid fdSelfData: must be a non-empty string')
            }
        })

        it('含 NUL(尾端、中段、單一字元、後接哨兵) ⇒ reject `invalid fdSelfData: must not contain a NUL character`(不含輸入值)', async function() {
            for (let [label, v] of [['尾端', `${fdRoot}o\0`], ['中段', `${fdRoot}o\0ut`], ['單一字元', '\0'], ['後接哨兵', `x\0${SENT}`]]) {
                await expectFail(`fdSelfData NUL ${label}`, { fdSelfData: v }, 'invalid fdSelfData: must not contain a NUL character')
            }
        })

        it('判準與原版相同(非空字串且不含 NUL 者放行, 其餘拒): 以 denyOutput 為 true 對 180 餘種值逐一比對, 放行者 calc 被呼叫且不建立任何物', async function() {
            let oracle = (v) => typeof v === 'string' && v !== '' && !v.includes('\0') //原版之判準(isestr 加 NUL 檢查)
            let long = 'a'.repeat(10000)
            let specials = ['\t', '\v', '\f', '\r', String.fromCodePoint(0xa0), String.fromCodePoint(0x2028), String.fromCodePoint(0x2029), String.fromCodePoint(0xfeff), '`', '\'', '#', '%', '&', '(', ')', '[', ']', '{', '}', ';', ',', '=', '+', '!', '@', '^', '~', '$', '-', '_', '.', ' ']
            let vals = [
                ...specials.map((c) => `a${c}b`), ...specials.map((c) => `${c}x`), ...specials.map((c) => `x${c}`),
                'a', ' ', '  ', '.', '..', '/', '\\', ':', 'C:', 'C:\\', '\\\\srv\\share', '\\\\?\\C:\\x', '\\\\.\\pipe\\x', 'a b', ' a ', 'a.', 'a ', 'nul', 'NUL', 'con', 'COM1', 'a:b', 'a*b', 'a?b', 'a<b', 'a>b', 'a|b', 'a"b', '中文', '路徑/中文', '0', 'null', 'undefined',
                long, `${long}\0`, '\u0001', 'a\u0001b', '\n', 'a\nb', '\ud800', 'a\udc00b', '😀', '\u200b', '\u202e', '\u007f', '\u0085', './x', '../x', 'x/../y', 'x/', 'x//', '~', '$HOME', '%TEMP%',
                '', '\0', 'a\0', '\0a', 'a\0b', ' \0', '\0\0',
                undefined, null, 0, 1, -1, 1.5, NaN, Infinity, true, false, {}, [], [''], ['a'], () => 'a', 10n, Symbol('s'), Object('a'), { toString: () => 'a' }, new Date(0), /a/, new Map(), revoked({}),
            ]
            assert.ok(vals.length >= 100, `語料 ${vals.length}`)
            let nOk = 0
            let nBad = 0
            for (let [i, v] of vals.entries()) {
                let { a, st } = mk({ fdSelfData: v })
                a.opt = { ...a.opt, denyOutput: true }
                let r = await mute(() => run(a))
                let tag = `#${i}`
                if (oracle(v)) {
                    nOk++
                    assert.ok(r.err === null, `${tag}: 原判準放行者應放行(實際 ${r.err && String(r.err.message).slice(0, 100)})`)
                    assert.ok(st.calc === 1, `${tag}: calc 應被呼叫 1 次`)
                }
                else {
                    nBad++
                    assert.ok(r.err instanceof Error && /^invalid fdSelfData: must (be a non-empty string|not contain a NUL character)$/.test(r.err.message), `${tag}: 原判準拒收者應以 V19 訊息拒(實際 ${r.err && String(r.err.message).slice(0, 100)})`)
                    assert.ok(st.calc === 0, `${tag}: calc 不得被呼叫`)
                }
            }
            //前提: 語料兩類皆有足夠案數(否則鑑別力不足)
            assert.ok(nOk >= 50 && nBad >= 20, `放行 ${nOk} 案、拒收 ${nBad} 案`)
        })

    })

    describe('A5 檢核順序', function() {

        it('多個必須參數同時無效時報第一個: name → symbol → interval → cointpe → keyKind → methods → arrOhlc → kp → fdSelfData', async function() {
            let bad = { name: 5, symbol: 5, interval: 5, cointpe: 5, keyKind: 5, methods: 5, arrOhlc: 5, kp: 5, fdSelfData: 5 }
            let order = [
                ['name', 'invalid name: must be a non-empty string'],
                ['symbol', 'invalid symbol: must be a non-empty string'],
                ['interval', 'invalid interval: must be a non-empty string'],
                ['cointpe', 'invalid cointpe: must be a non-empty string'],
                ['keyKind', 'invalid keyKind: must be a non-empty string'],
                ['methods', 'invalid methods: must be a non-empty array'],
                ['arrOhlc', 'invalid arrOhlc: must be a non-empty array'],
                ['kp', 'invalid kp: must be a non-empty object'],
                ['fdSelfData', 'invalid fdSelfData: must be a non-empty string'],
            ]
            let over = { ...bad }
            for (let [key, msg] of order) {
                await expectFail(`第一個無效為 ${key}`, over, msg)
                let valid = mk().a
                over = { ...over, [key]: valid[key] }
            }
        })

    })

    describe('A7 有效輸入不受影響', function() {

        it('全部有效 ⇒ 照常寫出、回傳列不變(含相對路徑與含空白、中文之輸出夾)', async function() {
            for (let sub of ['out', 'out dir', '中文夾', 'a.b']) {
                let fd = path.join(fdRoot, `ok-${seq++}`, sub)
                let { a, st } = mk({ fdSelfData: fd })
                let rs = await run(a)
                assert.strictEqual(st.calc, 1, sub)
                assert.strictEqual(st.add, 1, `${sub}: funAddKeysIn 逐筆呼叫 1 次`)
                assert.deepStrictEqual(fs.readdirSync(fd), ['price_ohlc_none_X_fx_a.json'], sub)
                assert.strictEqual(fs.readFileSync(path.join(fd, 'price_ohlc_none_X_fx_a.json'), 'utf8'), '[{"time":"t0","param":10}]', sub)
                assert.strictEqual(rs.length, 1, sub)
            }
        })

    })

})
