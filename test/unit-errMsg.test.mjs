import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import * as acorn from 'acorn'
import wdt from '../src/WDataTrade.mjs'
import pickValue from '../src/pickValue.mjs'
import dataCalibrate from '../src/dataCalibrate.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉V19(訊息格式 `invalid <名稱>: must be <種類描述>`)、V20(訊息與 console 皆不回顯輸入值; 名稱以位置定位, 陣列帶索引)與排程第 694 項
//  E1 各 calc 逐根檢核 K 線欄位(`isNumber`)之訊息為 `invalid arr[i].<欄名>: must be a finite number`: i 為持有無效值之那一根(前一根之欄位用 i - 1), 不含輸入值, 不呼叫輸入值之 toString(符號、BigInt、toString 拋錯之物件亦同), 不以 console 輸出
//  E2 `pickValue` 之量級防呆訊息為 `invalid arr[i][key]: must be a number with an absolute value of at most 1e15`
//  E3 `dataCalibrate` 之 pairs 元素之訊息為 `invalid pairs[i].keyOutSrc|keyOutRef: must be a non-empty string`
//  E4 src 內不得有 console 之使用(排程第 694 項件 2: 原 `calcMacd` 之 4 行除錯輸出)
//  E5 src 內 `new Error(...)` 之實參只能為字串字面值、`MSG_*` 常數或樣板字串, 樣板內之運算式只能為位置(索引、鍵名)且逐檔釘住(新增、消失皆使測試失敗, 迫使逐項審查); `throw` 之對象只能為 `new Error(...)`
//  E6 K 線元素與欄位之檢核一律經 `chkBar`、`chkField`(訊息只寫於該兩檔): 各呼叫站之索引與欄名逐檔釘住, 欄名只能為字串字面值(或 calcCandle 首根之固定欄名清單), 不得為輸入值
//  掃描器本身有盲點自測(夾具字串, 見〈E5 掃描器自測〉), 且先對已知正例驗過再採信空結果


let SENT = 'SENT-9f2c41'
let rootSrc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src')


//BADS, 非數值之各種輸入(lodash isNumber 為 false 者): 含不得被呼叫 toString 之物件與符號、BigInt
let BADS = [
    ['null', () => null],
    ['undefined', () => undefined],
    ['字串', () => SENT],
    ['數字字串', () => '123.5'],
    ['布林', () => true],
    ['陣列', () => [SENT]],
    ['物件', () => ({ k: SENT })],
    ['toString拋錯之物件', () => ({
        toString() {
            throw new Error(`boom-${SENT}`)
        },
    })],
    ['符號', () => Symbol(SENT)],
    ['BigInt', () => 10n],
]


//mute, 執行 fn 期間攔截 console 全部方法, 回傳 { r, outs }
let mute = async (fn) => {
    let names = Object.keys(console).filter((k) => typeof console[k] === 'function')
    let orgs = {}
    let outs = []
    names.forEach((k) => {
        orgs[k] = console[k]
        console[k] = (...a) => {
            outs.push([k, a])
        }
    })
    let r = { err: null, val: null }
    try {
        r.val = await fn()
    }
    catch (e) {
        r.err = e
    }
    finally {
        names.forEach((k) => {
            console[k] = orgs[k]
        })
    }
    return { r, outs }
}


//ROWS, 各 calc 逐根檢核之站點: spec[欄名] = 持有無效值之索引 k 之清單(皆為該欄於該 calc 實際被檢核之索引; 訊息之索引須等於 k)
//  n 為資料根數; 各清單之取法: 區間兩端與中間(某些欄之第 0 根不被檢核, 如 calcAtr 之 High、Low)
let ROWS = [
    { calc: 'calcAdx', n: 40, spec: { High: [0, 1, 20, 39], Low: [0, 1, 20, 39], Close: [0, 20, 38] } },
    { calc: 'calcAtr', n: 40, spec: { High: [1, 20, 39], Low: [1, 20, 39], Close: [0, 20, 38] } },
    { calc: 'calcAts', n: 40, spec: { QuoteAssetVolume: [0, 20, 39], NumberOfTrades: [0, 20, 39] } },
    { calc: 'calcBbpb', n: 40, spec: { Close: [0, 20, 39] } },
    { calc: 'calcCandle', n: 40, spec: { Open: [1, 20, 39], High: [1, 20, 39], Low: [1, 20, 39], Close: [1, 20, 39] } },
    { calc: 'calcCvd', n: 40, spec: { Volumn: [0, 20, 39], TakerBuyBaseAssetVolume: [0, 20, 39] } },
    { calc: 'calcDonchian', n: 40, spec: { High: [7, 20, 39], Low: [7, 20, 39], Close: [7, 20, 39] } },
    { calc: 'calcIchimoku', n: 400, spec: { Close: [399] } },
    { calc: 'calcKdj', n: 40, spec: { High: [0, 20, 39], Low: [0, 20, 39], Close: [0, 20, 39] } },
    { calc: 'calcKeltner', n: 40, spec: { High: [1, 20, 39], Low: [1, 20, 39], Close: [0, 7, 20, 38, 39] } },
    { calc: 'calcMfi', n: 40, spec: { High: [0, 20, 39], Low: [0, 20, 39], Close: [0, 20, 39], Volumn: [0, 20, 39] } },
    { calc: 'calcObv', n: 40, spec: { Close: [0, 20, 39], Volumn: [1, 20, 39] } },
    { calc: 'calcRsi', n: 40, spec: { Close: [0, 3, 20, 39] } },
    { calc: 'calcSupertrend', n: 40, spec: { High: [1, 20, 39], Low: [1, 20, 39], Close: [0, 20, 38, 39] } },
    { calc: 'calcVortex', n: 40, spec: { High: [0, 1, 20, 39], Low: [0, 1, 20, 39], Close: [0, 20, 38] } },
    { calc: 'calcVwap', n: 40, spec: { High: [0, 1, 20, 39], Low: [0, 1, 20, 39], Close: [0, 20, 38, 39], Volumn: [0, 20, 39] } },
]


describe('固定訊息(排程第 694 項件 1、2: V19、V20)', function() {

    describe('E1 各 calc 逐根檢核 K 線欄位之訊息', function() {

        ROWS.forEach(({ calc, n, spec }) => {
            it(`${calc}: 欄位非數值 ⇒ reject 固定訊息 invalid arr[i].欄名: must be a finite number(i 為持有無效值之根)、不含輸入值、不呼叫 toString、不以 console 輸出`, async function() {
                let base = genOhlc(n)
                let nCase = 0
                for (let [field, ks] of Object.entries(spec)) {
                    for (let k of ks) {
                        for (let [tag, mk] of BADS) {
                            let arr = base.map((v) => ({ ...v }))
                            arr[k][field] = mk()
                            let { r, outs } = await mute(() => wdt[calc](arr, 'Close'))
                            let exp = `invalid arr[${k}].${field}: must be a finite number`
                            let label = `${calc} ${field}[${k}] ${tag}`
                            assert.ok(r.err !== null, `${label}: 應 reject`)
                            assert.ok(r.err.message === exp, `${label}: 訊息(實際 ${r.err.message})`)
                            assert.ok(!r.err.message.includes(SENT), `${label}: 訊息不含輸入值`)
                            assert.ok(outs.length === 0, `${label}: 不得以 console 輸出(實際 ${outs.length} 則)`)
                            nCase++
                        }
                    }
                }
                assert.ok(nCase > 0)
            })
        })

        it('calcKeltner: 恰 len + 1 根且最末根之 Close 無效 ⇒ 由 arr[len] 之檢核攔下(索引為 len)', async function() {
            //該站(`cAtLen`)只於 n = len + 1 時可達: 其前之逐根檢核涵蓋 arr[0..n-2], 本案之無效值在 arr[n-1]
            let len = (await wdt.calcKeltner(genOhlc(60), 'Close'))[0].len
            let arr = genOhlc(len + 1)
            arr[len].Close = null
            let { r, outs } = await mute(() => wdt.calcKeltner(arr, 'Close'))
            assert.ok(r.err !== null && r.err.message === `invalid arr[${len}].Close: must be a finite number`, `訊息(實際 ${r.err && r.err.message})`)
            assert.strictEqual(outs.length, 0)
        })

        it('有效資料不受影響(各 calc 之合法輸入不 reject、不以 console 輸出)', async function() {
            for (let { calc, n } of ROWS) {
                let { r, outs } = await mute(() => wdt[calc](genOhlc(n), 'Close'))
                assert.ok(r.err === null, `${calc} 不應 reject`)
                assert.ok(Array.isArray(r.val) && r.val.length > 0, `${calc} 應有結果`)
                assert.ok(outs.length === 0, `${calc} 不得以 console 輸出`)
            }
        })

        it('calcMacd: 有效與各種無效輸入皆不以 console 輸出(原 4 行除錯輸出已移除)', async function() {
            let arr = genOhlc(120)
            let cases = [arr, genOhlc(10), [], null, undefined, 'x', [{ time: 't', Close: SENT }], arr.map((v, i) => (i === 30 ? { ...v, Close: null } : v))]
            for (let [i, a] of cases.entries()) {
                let { outs } = await mute(() => wdt.calcMacd(a, 'Close'))
                assert.ok(outs.length === 0, `case ${i}: 不得以 console 輸出`)
            }
        })

    })

    describe('E2 pickValue 量級防呆之訊息', function() {

        let MSG = (i) => `invalid arr[${i}][key]: must be a number with an absolute value of at most 1e15`

        it('越界之值於 arr[i] ⇒ 訊息帶實際索引 i(含被剔除之列之後)、不含輸入值', function() {
            let arr = [
                { time: 't0', Close: 1 },
                { time: 't1', Close: 'x' }, //被剔除(非數值)仍佔索引
                { time: 5, Close: 7 }, //被剔除(time 非字串)仍佔索引
                { time: 't3', Close: 1e16 },
            ]
            assert.throws(() => pickValue(arr, 'Close'), { message: MSG(3) })
            let arr2 = [{ time: 't0', Close: 2 }, { time: 't1', Close: '-1e20' }]
            assert.throws(() => pickValue(arr2, 'Close'), { message: MSG(1) })
            let arr3 = [{ time: 't0', Close: Infinity }]
            assert.throws(() => pickValue(arr3, 'Close'), { message: MSG(0) })
        })

        it('訊息不含越界之值(數字、數字字串、±Infinity 皆然)', function() {
            for (let v of [1e16, -1e16, '1234567890123456789', '1e16', Infinity, -Infinity]) {
                let err = null
                try {
                    pickValue([{ time: 't0', Close: v }], 'Close')
                }
                catch (e) {
                    err = e
                }
                assert.ok(err !== null, '應拋錯')
                assert.ok(err.message === MSG(0), `訊息(實際 ${err.message})`)
                assert.ok(!/\d{4}|Infinity/.test(err.message.replace('1e15', '')), '訊息不含越界之值')
            }
        })

    })

    describe('E3 dataCalibrate 之 pairs 元素之訊息', function() {

        let calcFn = async () => []
        let arr = [{ time: 't', u: 1 }]

        it('keyOutSrc、keyOutRef 無效(含符號、toString 拋錯之物件)⇒ reject 固定訊息、含元素索引、不含輸入值、calcFn 未被呼叫', async function() {
            let called = 0
            let fn = async () => {
                called++
                return []
            }
            //非字串之各種輸入(字串與數字字串為有效之非空字串, 不在此列)
            for (let [tag, mk] of BADS.filter(([t]) => t !== '字串' && t !== '數字字串')) {
                let r1 = await mute(() => dataCalibrate(fn, arr, arr, ['X', { keyOutSrc: mk(), keyOutRef: 'X' }], { a: 0 }))
                assert.ok(r1.r.err !== null && r1.r.err.message === 'invalid pairs[1].keyOutSrc: must be a non-empty string', `Src ${tag}(實際 ${r1.r.err && r1.r.err.message})`)
                assert.ok(!r1.r.err.message.includes(SENT) && r1.outs.length === 0, `Src ${tag}: 不含輸入值、不以 console 輸出`)
                let r2 = await mute(() => dataCalibrate(fn, arr, arr, [{ keyOutSrc: 'X', keyOutRef: mk() }], { a: 0 }))
                assert.ok(r2.r.err !== null && r2.r.err.message === 'invalid pairs[0].keyOutRef: must be a non-empty string', `Ref ${tag}(實際 ${r2.r.err && r2.r.err.message})`)
                assert.ok(!r2.r.err.message.includes(SENT) && r2.outs.length === 0, `Ref ${tag}: 不含輸入值、不以 console 輸出`)
            }
            assert.strictEqual(called, 0)
            //空字串亦為無效
            let r3 = await mute(() => dataCalibrate(calcFn, arr, arr, [{ keyOutSrc: '', keyOutRef: 'X' }], { a: 0 }))
            assert.strictEqual(r3.r.err.message, 'invalid pairs[0].keyOutSrc: must be a non-empty string')
        })

    })

})


//scanSrc, 以 acorn 解析 src 內各檔, 蒐集: Error 之實參(種類與樣板內運算式之原文)、console 之使用、throw 之對象種類
let scanCode = (code) => {
    let ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' })
    let errArgs = [] //{ kind, exprs }
    let consoles = 0
    let throws = [] //{ kind }
    let chkArrs = [] //[第 1 引數之原文, 第 2 引數(字串字面值或 <種類> 或 null)]
    let chkFields = [] //`<索引之原文>|<欄名: 字串字面值, 其他為 <種類> 原文>`
    let chkBars = [] //`<陣列之原文>|<索引之原文>`
    let walk = (node, parent, key) => {
        if (node === null || typeof node !== 'object') {
            return
        }
        if (Array.isArray(node)) {
            node.forEach((c) => walk(c, parent, key))
            return
        }
        if (typeof node.type !== 'string') {
            return
        }
        if (node.type === 'NewExpression' && node.callee.type === 'Identifier' && /^(Error|TypeError|RangeError|SyntaxError|EvalError|ReferenceError|URIError|AggregateError)$/.test(node.callee.name)) {
            let a = node.arguments[0]
            if (a === undefined) {
                errArgs.push({ kind: 'None', exprs: [] })
            }
            else if (a.type === 'TemplateLiteral') {
                errArgs.push({ kind: 'Template', exprs: a.expressions.map((e) => code.slice(e.start, e.end)) })
            }
            else if (a.type === 'Literal' && typeof a.value === 'string') {
                errArgs.push({ kind: 'Literal', exprs: [] })
            }
            else if (a.type === 'Identifier' && /^MSG_[A-Z_]+$/.test(a.name)) {
                errArgs.push({ kind: 'Const', exprs: [] })
            }
            else {
                errArgs.push({ kind: `Other:${a.type}`, exprs: [], name: a.type === 'Identifier' ? a.name : null })
            }
        }
        if (node.type === 'Identifier' && node.name === 'console') {
            let isProp = parent && parent.type === 'MemberExpression' && key === 'property' && !parent.computed
            let isKey = parent && parent.type === 'Property' && key === 'key' && !parent.computed
            if (!isProp && !isKey) {
                consoles++
            }
        }
        if (node.type === 'ThrowStatement') {
            throws.push({ kind: node.argument.type === 'NewExpression' ? 'New' : `Other:${node.argument.type}` })
        }
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'chkArr') {
            let [a, b] = node.arguments
            chkArrs.push([a ? code.slice(a.start, a.end) : null, b === undefined ? null : (b.type === 'Literal' && typeof b.value === 'string' ? b.value : `<${b.type}>`)])
        }
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'chkField') {
            let [, i, at] = node.arguments
            chkFields.push(`${code.slice(i.start, i.end)}|${at.type === 'Literal' && typeof at.value === 'string' ? at.value : `<${at.type}> ${code.slice(at.start, at.end)}`}`)
        }
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'chkBar') {
            chkBars.push(node.arguments.map((a) => code.slice(a.start, a.end)).join('|'))
        }
        for (let k of Object.keys(node)) {
            if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range') {
                continue
            }
            walk(node[k], node, k)
        }
    }
    walk(ast, null, null)
    return { errArgs, consoles, throws, chkArrs, chkFields, chkBars }
}


//EXPRS, 各檔 `new Error(樣板)` 內運算式之清單(釘住: 皆為位置: 索引 i、物件之鍵名 period(`resolvePeriods` 之 kp 為物件, 鍵名為位置, V20 之①)、chkField 之欄名 at(呼叫站見 FIELDS)); 新增或消失皆使測試失敗
let EXPRS = {
    'caEma.mjs': ['i', 'i'],
    'chkArr.mjs': ['name'], //name: 參數名, 呼叫端一律傳字串字面值(下方〈chkArr 之呼叫站〉逐檔釘住), 不是輸入值(第 899 項)
    'chkBar.mjs': ['i'],
    'chkField.mjs': ['i', 'at', 'i', 'at'], //at: 欄名, 呼叫端一律傳字串字面值(下方 FIELDS 逐檔釘住)
    'dataCalibrate.mjs': ['i', 'i', 'i', 'i', 'i', 'i'], //i: pairs之索引(4)與opt.params之索引(2)
    'dataConvert.mjs': ['i', 'i', 'i', 'i', 'i', 'i', 'i', 'i', 'i', 'i', 'ik', 'deal.j', 'deal.j', 'deal.j'], //i: keysIn元素與methods之索引; ik: keysIn元素之索引; deal.j: deals之索引(deal.j為入口檢核時記下之原索引, 不是輸入值)(第795項: 檔名段之檢核改為 wsemi 之 chkPath 之說明字串〔見 ALLOW_ID〕, 原 4 站〔keysIn 元素、method、period 之索引 i、j〕之樣板隨之移除)
    'pickValue.mjs': ['i'],
    'resolvePeriods.mjs': ['period', 'period'],
}

//FIELDS, 各檔 chkField 之呼叫站(`<索引>|<欄名>`; 欄名為字串字面值): 索引須為該值所在之根(前一根為 i - 1, 末根為 n - 1); 新增或消失皆使測試失敗
//  calcCandle 首根之欄名為樣板, 其 k 取自固定清單 ['Open', 'High', 'Low', 'Close'](另以原始碼核對)
let FIELDS = {
    'calcAdx.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'i - 1|.High', 'i - 1|.Low'],
    'calcAtr.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'n - 1|.Close'],
    'calcAts.mjs': ['i|.QuoteAssetVolume', 'i|.NumberOfTrades'],
    'calcBbpb.mjs': ['i|.Close'],
    'calcBreakAge.mjs': ['i|.High'],
    'calcCandle.mjs': [`0|<TemplateLiteral> \`.\${k}\``, 'i|.Open', 'i|.High', 'i|.Low', 'i|.Close'],
    'calcCvd.mjs': ['i|.Volumn', 'i|.TakerBuyBaseAssetVolume'],
    'calcDirChange.mjs': ['i|.Close'],
    'calcDirChangeAdp.mjs': ['i|.High'],
    'calcDonchian.mjs': ['j|.High', 'j|.Low', 'i|.Close'],
    'calcDown.mjs': ['i|[key]', 'i|.Volumn'],
    'calcFlow.mjs': ['i|.Volumn', 'i|.TakerBuyBaseAssetVolume'],
    'calcIchimoku.mjs': ['j|.High', 'j|.Low', 'i|.Close'],
    'calcKdj.mjs': ['i|.High', 'i|.Low', 'i|.Close'],
    'calcKeltner.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'n - 1|.Close'],
    'calcKlr.mjs': ['i|.Open', 'i|.High', 'i|.Low', 'i|.Close'],
    'calcLinFit.mjs': ['i|[key]'],
    'calcMfi.mjs': ['i|.High', 'i|.Low', 'i|.Close', 'i|.Volumn'],
    'calcMomz.mjs': ['i|[key]'],
    'calcObv.mjs': ['i|.Close', 'i - 1|.Close', 'i|.Volumn'],
    'calcOrig.mjs': ['i|[key]'],
    'calcRangeCover.mjs': ['i|.High', 'i|.Volumn'],
    'calcRsi.mjs': ['i - 1|.Close', 'i|.Close'],
    'calcSupertrend.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'n - 1|.Close'],
    'calcVolx.mjs': ['i|.High'],
    'calcVortex.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'i - 1|.High', 'i - 1|.Low'],
    'calcVwap.mjs': ['i|.High', 'i|.Low', 'i - 1|.Close', 'i|.High', 'i|.Low', 'i|.Close', 'i|.Volumn'],
}

//BARS, 各檔 chkBar 之呼叫站: 讀前一根者另檢第 0 根(不經其後之迴圈); 自有固定訊息之 calc(calcBreakAge 等 9 個)與經 pickValue 取值者不呼叫
let BARS = {
    'calcAdx.mjs': ['arr|0', 'arr|i'],
    'calcAtr.mjs': ['arr|0', 'arr|i'],
    'calcAts.mjs': ['arr|i'],
    'calcBbpb.mjs': ['arr|i'],
    'calcCandle.mjs': ['arr|0', 'arr|i'],
    'calcCvd.mjs': ['arr|i'],
    'calcDonchian.mjs': ['arr|j', 'arr|i'],
    'calcIchimoku.mjs': ['arr|j'],
    'calcKdj.mjs': ['arr|i'],
    'calcKeltner.mjs': ['arr|0', 'arr|i'],
    'calcKlr.mjs': ['arr|i'],
    'calcMfi.mjs': ['arr|i'],
    'calcObv.mjs': ['arr|0', 'arr|i'],
    'calcOrig.mjs': ['arr|i'],
    'calcRsi.mjs': ['arr|0', 'arr|i'],
    'calcSupertrend.mjs': ['arr|0', 'arr|i'],
    'calcVortex.mjs': ['arr|0', 'arr|i'],
    'calcVwap.mjs': ['arr|0', 'arr|i'],
}

//ALLOW_ID, `new Error(變數)` 之允許站點(逐檔釘住變數名之清單; 新增或消失皆使測試失敗): dataConvert.mjs 之 chkPart 拋 wsemi 之 chkPath 回傳之說明字串 msg(格式 `invalid <名稱>: must …`, 名稱為位置與索引, 不含輸入值, 跨套件規格 K9、V19、V20; 該變數之來源以下方之 E5 專案測試核對)
let ALLOW_ID = {
    'dataConvert.mjs': ['msg'],
}


describe('src 之原始碼掃描(排程第 694 項件 1、2)', function() {

    let files = fs.readdirSync(rootSrc).filter((f) => f.endsWith('.mjs')).sort()
    let scans = {}
    files.forEach((f) => {
        scans[f] = scanCode(fs.readFileSync(path.join(rootSrc, f), 'utf8'))
    })

    describe('E5 掃描器自測(盲點寫法各一正例)', function() {

        it('Error 實參: 樣板之運算式、字面值、MSG_ 常數、其他(字串相加、函數呼叫、成員、變數)皆被分類', function() {
            let s = scanCode([
                `let a = new Error(\`x \${i} y \${j - 1}\`)`,
                `let b = new Error('lit')`,
                `let c = new Error(MSG_ABC)`,
                `let d = new Error('a' + v)`,
                `let e = new Error(String(v))`,
                `let f = new Error(err.message)`,
                `let g = new TypeError(msg)`,
                `let h = new Error()`,
                `let k = new Error(\`\${v}\`)`,
            ].join('\n'))
            assert.deepStrictEqual(s.errArgs.map((v) => v.kind), ['Template', 'Literal', 'Const', 'Other:BinaryExpression', 'Other:CallExpression', 'Other:MemberExpression', 'Other:Identifier', 'None', 'Template'])
            assert.strictEqual(s.errArgs[6].name, 'msg', '變數之名稱被記錄(ALLOW_ID 逐檔釘住用)')
            assert.deepStrictEqual(s.errArgs[0].exprs, ['i', 'j - 1'])
            assert.deepStrictEqual(s.errArgs[8].exprs, ['v'])
        })

        it('console: 呼叫、別名、解構、括號存取皆計入; 屬性名與物件鍵名不計', function() {
            let s = scanCode([
                `console.log('a')`,
                `let c = console`,
                `let { log } = console`,
                `console['warn']('x')`,
                `let o = { console: 1 }`,
                `let p = o.console`,
                `// console.log(1)`,
                `/* console.log(2) */`,
                `let s = 'console.log(3)'`,
            ].join('\n'))
            assert.strictEqual(s.consoles, 4)
        })

        it('chkArr 呼叫: 第 2 引數之字面值照記, 變數、樣板、呼叫記為其種類(盲點寫法)', function() {
            let s = scanCode([
                `chkArr(arr)`,
                `chkArr(vs, 'vs')`,
                `chkArr(a, name)`,
                `chkArr(b, \`\${x}\`)`,
                `chkArr(c, f())`,
                `obj.chkArr(d, e)`,
            ].join('\n'))
            assert.deepStrictEqual(s.chkArrs, [['arr', null], ['vs', 'vs'], ['a', '<Identifier>'], ['b', '<TemplateLiteral>'], ['c', '<CallExpression>']])
        })

        it('chkField、chkBar 呼叫: 欄名之字面值照記, 變數、樣板、呼叫記為其種類與原文(盲點寫法)', function() {
            let s = scanCode([
                `chkField(h, i - 1, '.High')`,
                `chkField(h, i, k)`,
                `chkField(h, i, \`.\${k}\`)`,
                `chkField(h, i, f(k))`,
                `obj.chkField(h, i, k)`,
                `chkBar(arr, i)`,
                `chkBar(arr, i - 1)`,
            ].join('\n'))
            assert.deepStrictEqual(s.chkFields, ['i - 1|.High', 'i|<Identifier> k', `i|<TemplateLiteral> \`.\${k}\``, 'i|<CallExpression> f(k)'])
            assert.deepStrictEqual(s.chkBars, ['arr|i', 'arr|i - 1'])
        })

        it('throw: new 以外之對象(變數、呼叫、成員)被分類', function() {
            let s = scanCode('function f() { throw new Error("a") }\nfunction g(e) { throw e }\nfunction h(e) { throw wrap(e) }\nfunction k(e) { throw e.cause }')
            assert.deepStrictEqual(s.throws.map((v) => v.kind), ['New', 'Other:Identifier', 'Other:CallExpression', 'Other:MemberExpression'])
        })

    })

    it('掃描範圍: src 內 .mjs 檔 53 個、其中含 new Error 者皆已掃到(先驗已知正例再採信空結果)', function() {
        assert.strictEqual(files.length, 53, `掃描檔數(實際 ${files.length})`)
        assert.ok(scans['chkArr.mjs'].errArgs.length === 1, 'chkArr 應掃到 Error 站點(arr 之固定訊息)')
        assert.deepStrictEqual(scans['chkField.mjs'].errArgs, [{ kind: 'Template', exprs: ['i', 'at'] }, { kind: 'Template', exprs: ['i', 'at'] }], 'chkField 應掃到兩個 Error 站點')
        assert.deepStrictEqual(scans['calcAtr.mjs'].chkFields, ['i|.High', 'i|.Low', 'i - 1|.Close', 'n - 1|.Close'], 'calcAtr 應掃到 chkField 之呼叫站')
        assert.ok(scans['dataConvert.mjs'].errArgs.length >= 10)
    })

    it('E5 chkArr 之呼叫站逐檔釘住: 各 calc 為 chkArr(arr)(參數名預設 arr); helper 之第 2 引數為與第 1 引數同名之字串字面值(訊息之參數名不得為變數或輸入值; 第 899 項)', function() {
        let got = {}
        files.forEach((f) => {
            if (scans[f].chkArrs.length > 0) {
                got[f] = scans[f].chkArrs
            }
        })
        let exp = {}
        files.filter((f) => /^calc[A-Z]/.test(f)).forEach((f) => {
            if (f !== 'chkArr.mjs') {
                exp[f] = [['arr', null]]
            }
        })
        exp['caEma.mjs'] = [['vs', 'vs']]
        exp['pickValue.mjs'] = [['arr', 'arr']]
        exp['dataConvert.mjs'] = [['methods', 'methods'], ['arrOhlc', 'arrOhlc']]
        exp['dataCalibrate.mjs'] = [['arrSrc', 'arrSrc'], ['arrRef', 'arrRef'], ['pairs', 'pairs']]
        assert.strictEqual(Object.keys(exp).length, 35, 'calc 31 個 + helper 4 檔')
        assert.deepStrictEqual(got, exp)
    })

    it('E6 chkField、chkBar 之呼叫站逐檔釘住(索引為該值所在之根; 欄名為字串字面值)', function() {
        let gotF = {}
        let gotB = {}
        files.forEach((f) => {
            if (scans[f].chkFields.length > 0) {
                gotF[f] = scans[f].chkFields
            }
            if (scans[f].chkBars.length > 0) {
                gotB[f] = scans[f].chkBars
            }
        })
        assert.deepStrictEqual(gotF, FIELDS)
        assert.deepStrictEqual(gotB, BARS)
        let code = fs.readFileSync(path.join(rootSrc, 'calcCandle.mjs'), 'utf8')
        assert.ok(/for \(let k of \[kOpen, kHigh, kLow, kClose\]\) \{\r?\n\s+chkField\(arr\[0\]\[k\], 0, /.test(code), 'calcCandle 首根之欄名取自固定清單')
        let consts = [...code.matchAll(/let k(Open|High|Low|Close) = '(\w+)'/g)].map((m) => [m[1], m[2]])
        assert.deepStrictEqual(consts, [['Open', 'Open'], ['High', 'High'], ['Low', 'Low'], ['Close', 'Close']], '固定清單之各欄名為常數')
    })

    it('E4 src 內無 console 之使用(含別名、解構、括號存取; 註解與 JSDoc 範例不計)', function() {
        let bad = files.filter((f) => scans[f].consoles > 0).map((f) => `${f}:${scans[f].consoles}`)
        assert.deepStrictEqual(bad, [])
    })

    it('E5 `new Error(...)` 之實參只能為字串字面值、MSG_* 常數或樣板字串(例外: ALLOW_ID 逐檔釘住之 chkPath 說明字串)', function() {
        let bad = []
        let ids = {}
        files.forEach((f) => {
            scans[f].errArgs.forEach((a) => {
                if (a.kind === 'Other:Identifier') {
                    ids[f] = ids[f] || []
                    ids[f].push(a.name)
                }
                else if (!['Template', 'Literal', 'Const'].includes(a.kind)) {
                    bad.push(`${f}:${a.kind}`)
                }
            })
        })
        assert.deepStrictEqual(bad, [])
        assert.deepStrictEqual(ids, ALLOW_ID)
    })

    it('E5 ALLOW_ID 之變數即 chkPath 之回傳值(dataConvert.mjs 之 chkPart: 回傳說明字串 msg 非空才拋, 不經他處改寫; chkSegment 與 fdSelfData 皆經它)', function() {
        let code = fs.readFileSync(path.join(rootSrc, 'dataConvert.mjs'), 'utf8')
        let m = code.match(/let chkPart = \(v, name, opt\) => \{\r?\n\s+let msg = chkPath\(v, name, opt\)\r?\n\s+if \(msg !== ''\) \{\r?\n\s+throw new Error\(msg\)\r?\n\s+\}\r?\n\}/)
        assert.ok(m !== null, 'chkPart 之寫法應為 let msg = chkPath(...) 後 throw new Error(msg)')
        assert.strictEqual((code.match(/chkPath\(/g) || []).length, 1, 'dataConvert.mjs 只於 chkPart 呼叫 chkPath 一次')
        assert.strictEqual((code.match(/let chkSegment = \(v, name\) => chkPart\(v, name, SEGMENT_OPT\)/g) || []).length, 1, 'chkSegment 只經 chkPart 並帶 SEGMENT_OPT')
        assert.strictEqual((code.match(/chkPart\(fdSelfData, 'fdSelfData'\)/g) || []).length, 1, 'fdSelfData 之檢核經 chkPart(整段路徑: 不帶 segment)')
    })

    it('E5 樣板之運算式逐檔釘住(皆為位置: 索引或鍵名; 不得為輸入值)', function() {
        let got = {}
        files.forEach((f) => {
            let ex = []
            scans[f].errArgs.forEach((a) => {
                if (a.kind === 'Template') {
                    ex.push(...a.exprs)
                }
            })
            if (ex.length > 0) {
                got[f] = ex.sort()
            }
        })
        let exp = {}
        Object.keys(EXPRS).forEach((f) => {
            exp[f] = [...EXPRS[f]].sort()
        })
        assert.deepStrictEqual(got, exp)
    })

    it('E5 `throw` 之對象一律為 new Error(...)(不重拋他處之錯誤、不拋非 Error 之值)', function() {
        let bad = []
        files.forEach((f) => {
            scans[f].throws.forEach((t) => {
                if (t.kind !== 'New') {
                    bad.push(`${f}:${t.kind}`)
                }
            })
        })
        assert.deepStrictEqual(bad, [])
    })

})
