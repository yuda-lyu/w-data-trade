import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉§11 K3例外(主控2026-12-22改定): w-data-trade全部calc之opt.kp給了而無效即拒, 不改用內建週期表; undefined、null取內建表; 以rd.strict讀取
//站點全集: 聚合匯出之每個calc(執行期盤點); calcOrig為原值複製、不讀opt, 獨立釘住


let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k) && k !== 'calcOrig').sort()

let MSG_GENERAL = 'invalid opt.kp: must be a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers'

//各calc宣告所收形狀之訊息(晚於1.0.110起; calcCandle收任一形狀, 用一般訊息); 新增calc未列於此而自訂訊息者, 於下列各案轉紅
let MSG_INT = 'invalid opt.kp: must be an object of positive integers'
let MSG_LEN_MULT = 'invalid opt.kp: must be an object of { len, mult } with a positive integer len and a positive number mult'
let MSG_OWN = {
    calcDirChange: 'invalid opt.kp: must be an object of positive integer percentages',
    calcDirChangeAdp: MSG_LEN_MULT,
    calcKeltner: MSG_LEN_MULT,
    calcSupertrend: MSG_LEN_MULT,
    calcIchimoku: 'invalid opt.kp: must be an object of { tenkan, kijun, senkouB } with positive integers',
    calcBreakAge: 'invalid opt.kp: must be an object of { len, cap } with a positive integer len and a positive integer cap',
    calcRangeCover: MSG_INT,
    calcDown: MSG_INT,
    calcFlow: MSG_INT,
    calcLinFit: 'invalid opt.kp: must be an object of integers >= 2',
    calcMomz: 'invalid opt.kp: must be an object of integers >= 2',
    calcVolx: 'invalid opt.kp: must be an object of integers >= 2',
    calcAdx: MSG_INT,
    calcAtr: MSG_INT,
    calcAts: MSG_INT,
    calcBbpb: MSG_INT,
    calcCvd: MSG_INT,
    calcDonchian: MSG_INT,
    calcEma: MSG_INT,
    calcKdj: MSG_INT,
    calcKlr: MSG_INT,
    calcMa: MSG_INT,
    calcMacd: MSG_INT,
    calcMfi: MSG_INT,
    calcObv: MSG_INT,
    calcRsi: MSG_INT,
    calcVec: MSG_INT,
    calcVortex: MSG_INT,
    calcVwap: MSG_INT,
}

let thrower = (k) => {
    let o = {}
    Object.defineProperty(o, k, {
        enumerable: true,
        get() {
            throw new Error('boom-secret')
        },
    })
    return o
}

class Table {
    constructor() {
        this['4day'] = 6
    }
}

//無效之opt.kp: [名稱, 值]; 任一期之值無效即整張表無效; 參數物件之根數欄給了而非正整數者不分該calc用不用一律拒
let BAD = [
    ['空物件', {}],
    ['陣列', []],
    ['數字', 5],
    ['字串', 'x'],
    ['布林', true],
    ['false', false],
    ['0', 0],
    ['空字串', ''],
    ['函數', () => ({})],
    ['Map', new Map([['4day', 6]])],
    ['類別實例', new Table()],
    ['原型上另有鍵之物件', Object.create({ '4day': 6 })],
    ['期值0', { '4day': 0 }],
    ['期值負', { '4day': -1 }],
    ['期值非整數', { '4day': 1.5 }],
    ['期值非數字字串', { '4day': 'abc' }],
    ['期值null', { '4day': null }],
    ['期值NaN', { '4day': NaN }],
    ['期值Infinity', { '4day': Infinity }],
    ['期值布林', { '4day': true }],
    ['有效期與無效期並列', { '4day': 6, '8day': 0 }],
    ['參數物件len為0', { '4day': { len: 0 } }],
    ['參數物件tenkan非法(多數calc不用)', { '4day': { len: 5, tenkan: 'x' } }],
    ['參數物件kijun非法(多數calc不用)', { '4day': { len: 5, kijun: 0 } }],
    ['參數物件senkouB非法(多數calc不用)', { '4day': { len: 5, senkouB: 1.5 } }],
    ['表之存取器拋錯', thrower('4day')],
    ['期值存取器拋錯', { '4day': thrower('len') }],
]


describe('opt.kp給了而無效即拒(K3例外, 全部calc一致)', function() {

    it('站點全集: 聚合匯出之calc(除calcOrig)均受下列各案涵蓋, 共30個', function() {
        assert.strictEqual(CALCS.length, 30)
        Object.keys(MSG_OWN).forEach((c) => assert.ok(CALCS.includes(c), c))
    })

    CALCS.forEach((calc) => {
        let msg = MSG_OWN[calc] || MSG_GENERAL

        it(`${calc}: 各種無效opt.kp(空資料與有資料)皆reject固定訊息, 不含輸入值, 不改用內建表`, async function() {
            for (let arr of [[], genOhlc(60)]) {
                //calcMa、calcEma、calcVec 先經pickValue讀資料再讀週期表, 空陣列先得資料之訊息(既有次序)
                let exp = arr.length === 0 && ['calcMa', 'calcEma', 'calcVec'].includes(calc) ? 'invalid arr: must be a non-empty array' : msg
                for (let [name, kp] of BAD) {
                    await assert.rejects(
                        async () => wdt[calc](arr, 'Close', { kp }),
                        { message: exp },
                        `${calc} ${name} n=${arr.length}`
                    )
                }
            }
        })

        it(`${calc}: opt.kp之存取器(opt自身之屬性)拋錯即reject固定訊息, 不含拋出之訊息`, async function() {
            await assert.rejects(async () => wdt[calc](genOhlc(10), 'Close', thrower('kp')), { message: msg })
        })

        it(`${calc}: opt.debug為true時無效opt.kp只reject、不發警告`, async function() {
            let calls = []
            let funLog = (m) => calls.push(m)
            await assert.rejects(async () => wdt[calc](genOhlc(10), 'Close', { kp: { '4day': 0 }, debug: true, funLog }), { message: msg })
            assert.deepStrictEqual(calls, [])
        })

        it(`${calc}: opt.kp為undefined或null同未給(取內建表)`, async function() {
            let arr = genOhlc(200)
            let base = JSON.stringify(await wdt[calc](arr, 'Close', {}))
            assert.strictEqual(JSON.stringify(await wdt[calc](arr, 'Close', { kp: undefined })), base)
            assert.strictEqual(JSON.stringify(await wdt[calc](arr, 'Close', { kp: null })), base)
        })

    })

    it('calcOrig為原值複製、不讀opt: 無效opt.kp亦照常輸出', async function() {
        let arr = genOhlc(10)
        let base = JSON.stringify(await wdt.calcOrig(arr, 'Close', {}))
        assert.strictEqual(JSON.stringify(await wdt.calcOrig(arr, 'Close', { kp: {} })), base)
    })

    it('resolvePeriods: 各種無效opt.kp皆throw一般訊息; undefined、null取內建表', function() {
        let kp = { '12hr': 3, '1day': 6 }
        for (let [name, bad] of BAD) {
            assert.throws(() => wdt.resolvePeriods(kp, { kp: bad }), { message: MSG_GENERAL }, name)
        }
        assert.deepStrictEqual(wdt.resolvePeriods(kp, { kp: undefined }), kp)
        assert.deepStrictEqual(wdt.resolvePeriods(kp, { kp: null }), kp)
    })

    it('resolvePeriods: 參數物件之根數欄皆有效者照收(數字字串轉數值), 本calc不用之有效欄不拒', function() {
        let r = wdt.resolvePeriods({ '12hr': 3 }, { kp: { a: { len: '5', tenkan: '2', kijun: 3, senkouB: 4, mult: 'x' } } })
        assert.deepStrictEqual(r, { a: { len: 5, tenkan: 2, kijun: 3, senkouB: 4, mult: 'x' } })
    })

    it('resolvePeriods: 參數物件之每個根數欄只讀一次(檢測之值即使用之值)', function() {
        let n = 0
        let o = {}
        Object.defineProperty(o, 'len', {
            enumerable: false,
            get() {
                n++
                return 5
            },
        })
        let r = wdt.resolvePeriods({ '12hr': 3 }, { kp: { a: o } })
        assert.strictEqual(r.a.len, 5)
        assert.strictEqual(n, 1)
    })

    it('resolvePeriods: 可列舉之根數欄存取器亦只讀一次(淺複製已讀之值即檢測與使用之值)', function() {
        let n = 0
        let o = {
            get len() {
                n++
                return n === 1 ? 5 : 'abc'
            },
        }
        let r = wdt.resolvePeriods({ '12hr': 3 }, { kp: { a: o } })
        assert.strictEqual(r.a.len, 5)
        assert.strictEqual(n, 1)
    })

    it('resolvePeriods: 參數物件之根數欄下限為1', function() {
        let r = wdt.resolvePeriods({ '12hr': 3 }, { kp: { a: { len: 1, tenkan: '1' } } })
        assert.deepStrictEqual(r, { a: { len: 1, tenkan: 1 } })
    })

    it('只收不小於2之整數之calc: 值恰為2照收, 1拒收(calcLinFit、calcMomz、calcVolx)', async function() {
        let arr = genOhlc(60)
        for (let calc of ['calcLinFit', 'calcMomz', 'calcVolx']) {
            let r = await wdt[calc](arr, 'Close', { kp: { x: 2 } })
            assert.deepStrictEqual(r.map((v) => [v.period, v.len]), [['x', 2]], calc)
            await assert.rejects(async () => wdt[calc](arr, 'Close', { kp: { x: 1 } }), { message: MSG_OWN[calc] }, calc)
        }
    })

})
