import assert from 'assert'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉§11 K3例外(opt.kp給了而無效即拒)與本輪主控定案:
//  每個calc(calcOrig除外, 其不讀opt)以固定訊息 invalid opt.kp: must be <描述> 宣告自己收之週期表形狀, 不合者一律以該訊息拒, 不落到內層之其他訊息;
//  calcKeltner、calcSupertrend之mult與calcDirChangeAdp同一規則: 數值或數字字串(isenum)且大於0, 數字字串轉數值使用
//站點全集: 聚合匯出之每個calc(執行期盤點); 新增calc而未登錄於SHAPE, 或未以SHAPE所列之描述拒不合之形狀者, 下列各案轉紅


let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k) && k !== 'calcOrig').sort()

//描述(訊息之 must be 之後)
let D_INT = 'an object of positive integers'
let D_INT2 = 'an object of integers >= 2'
let D_PCT = 'an object of positive integer percentages'
let D_ANY = 'a non-empty object of positive integers or objects whose len, tenkan, kijun and senkouB are positive integers'
let D_LM = 'an object of { len, mult } with a positive integer len and a positive number mult'
let D_LC = 'an object of { len, cap } with a positive integer len and a positive integer cap'
let D_ICHI = 'an object of { tenkan, kijun, senkouB } with positive integers'

//各形狀「收」之判定(依描述之字面另行寫出, 不取自src)
let isInt = (v, min = 1) => Number.isInteger(v) && v >= min
let isObj = (v) => v !== null && typeof v === 'object'
let ACCEPT = {
    [D_INT]: (v) => isInt(v),
    [D_INT2]: (v) => isInt(v, 2),
    [D_PCT]: (v) => isInt(v),
    [D_ANY]: (v) => isInt(v) || isObj(v),
    [D_LM]: (v) => isObj(v) && isInt(v.len) && typeof v.mult === 'number' && Number.isFinite(v.mult) && v.mult > 0,
    [D_LC]: (v) => isObj(v) && isInt(v.len) && isInt(v.cap),
    [D_ICHI]: (v) => isObj(v) && isInt(v.tenkan) && isInt(v.kijun) && isInt(v.senkouB),
}

//各calc收之形狀
let SHAPE = {
    calcAdx: D_INT,
    calcAtr: D_INT,
    calcAts: D_INT,
    calcBbpb: D_INT,
    calcBreakAge: D_LC,
    calcCandle: D_ANY,
    calcCvd: D_INT,
    calcDirChange: D_PCT,
    calcDirChangeAdp: D_LM,
    calcDonchian: D_INT,
    calcDown: D_INT,
    calcEma: D_INT,
    calcFlow: D_INT,
    calcIchimoku: D_ICHI,
    calcKdj: D_INT,
    calcKeltner: D_LM,
    calcKlr: D_INT,
    calcLinFit: D_INT2,
    calcMa: D_INT,
    calcMacd: D_INT,
    calcMfi: D_INT,
    calcMomz: D_INT2,
    calcObv: D_INT,
    calcRangeCover: D_INT,
    calcRsi: D_INT,
    calcSupertrend: D_LM,
    calcVec: D_INT,
    calcVolx: D_INT2,
    calcVortex: D_INT,
    calcVwap: D_INT,
}

//探測值: 涵蓋各形狀之正例與鄰近之反例(皆通過一般檢核: 正整數或根數欄為正整數之物件)
let PROBES = [
    ['根數1', 1],
    ['根數5', 5],
    ['空參數物件', {}],
    ['{len}', { len: 5 }],
    ['{len,mult}', { len: 5, mult: 2 }],
    ['{len,cap}', { len: 5, cap: 50 }],
    ['{tenkan,kijun,senkouB}', { tenkan: 3, kijun: 5, senkouB: 10 }],
    ['{tenkan,senkouB}缺kijun', { tenkan: 3, senkouB: 10 }],
    ['{mult}缺len', { mult: 2 }],
    ['{len,mult,cap}多欄', { len: 5, mult: 2, cap: 50 }],
    ['{cap}缺len', { cap: 50 }],
    ['{kijun,senkouB}缺tenkan', { kijun: 5, senkouB: 10 }],
    ['{tenkan,kijun}缺senkouB', { tenkan: 3, kijun: 5 }],
]


describe('opt.kp之形狀: 各calc以固定訊息宣告所收之形狀', function() {

    let arr = genOhlc(300)

    it('站點全集: SHAPE逐一對應聚合匯出之calc(除calcOrig), 共30個', function() {
        assert.deepStrictEqual(Object.keys(SHAPE).sort(), CALCS)
        assert.strictEqual(CALCS.length, 30)
    })

    CALCS.forEach((calc) => {

        it(`${calc}: 形狀合者resolve, 不合者reject固定訊息(不落到內層訊息)`, async function() {
            let desc = SHAPE[calc]
            assert.ok(desc, `${calc} 未登錄所收之形狀`)
            let msg = `invalid opt.kp: must be ${desc}`
            for (let [name, v] of PROBES) {
                let run = async () => wdt[calc](arr, 'Close', { kp: { x: v } })
                if (ACCEPT[desc](v)) {
                    let rs = await run()
                    assert.deepStrictEqual(rs.map((r) => r.period), ['x'], `${calc} ${name}`)
                }
                else {
                    await assert.rejects(run, { message: msg }, `${calc} ${name}`)
                }
            }
        })

        it(`${calc}: 與有效期並列之不合形狀期亦使整張表拒絕(空資料亦同)`, async function() {
            let desc = SHAPE[calc]
            let msg = `invalid opt.kp: must be ${desc}`
            let good = PROBES.find(([, v]) => ACCEPT[desc](v))[1]
            let bad = PROBES.find(([, v]) => !ACCEPT[desc](v))
            if (bad === undefined) {
                return //收任一形狀者(calcCandle)
            }
            await assert.rejects(async () => wdt[calc](arr, 'Close', { kp: { a: good, b: bad[1] } }), { message: msg }, `${calc} ${bad[0]}`)
            //calcMa、calcEma、calcVec先讀資料再讀週期表, 空陣列先得資料之訊息(既有次序)
            let exp = ['calcMa', 'calcEma', 'calcVec'].includes(calc) ? 'invalid arr: must be a non-empty array' : msg
            await assert.rejects(async () => wdt[calc]([], 'Close', { kp: { b: bad[1] } }), { message: exp }, `${calc} ${bad[0]} 空資料`)
        })

    })

    it('收任一形狀之calc(calcCandle): 根數與參數物件之值原樣為輸出之len', async function() {
        let rs = await wdt.calcCandle(arr, 'Close', { kp: { a: 7, b: { len: '3', mult: 'x' }, c: {} } })
        assert.deepStrictEqual(rs.map((r) => [r.period, r.len]), [['a', 7], ['b', { len: 3, mult: 'x' }], ['c', {}]])
    })

    it('只收根數之calc: 數字字串照收, 輸出與數值相同', async function() {
        for (let calc of CALCS.filter((c) => SHAPE[c] === D_INT)) {
            let a = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: 5 } }))
            let b = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: '5' } }))
            assert.strictEqual(b, a, calc)
        }
    })

    it('wdt.resolvePeriods不屬任一calc: 訊息不變, 不合任一calc之形狀者亦照收', function() {
        let base = { '12hr': 3 }
        assert.deepStrictEqual(wdt.resolvePeriods(base, { kp: { a: { len: 5 } } }), { a: { len: 5 } })
        assert.deepStrictEqual(wdt.resolvePeriods(base, { kp: { a: { mult: -1 } } }), { a: { mult: -1 } })
        assert.throws(() => wdt.resolvePeriods(base, { kp: { a: 0 } }), { message: `invalid opt.kp: must be ${D_ANY}` })
    })

})


//mult: 與calcDirChangeAdp同一規則
describe('opt.kp之mult: calcKeltner、calcSupertrend(同calcDirChangeAdp)', function() {

    let arr = genOhlc(300)
    let MULT_CALCS = ['calcKeltner', 'calcSupertrend', 'calcDirChangeAdp']
    let BADS = [NaN, Infinity, -Infinity, 0, -0, -1, -1e-9, '0', '-1', 'abc', '', ' ', 'NaN', 'Infinity', '1e999', '0x10', '1,5', 'NP', '-', true, false, null, undefined, [], [1], {}, 10n, new Number(2), Symbol('s'), () => 1] // eslint-disable-line no-new-wrappers

    MULT_CALCS.forEach((calc) => {

        it(`${calc}: 無效之mult(非有限、0、負、非數字字串、非數值型、缺漏)一律reject固定訊息`, async function() {
            let msg = `invalid opt.kp: must be ${D_LM}`
            for (let data of [arr, []]) {
                for (let mult of BADS) {
                    await assert.rejects(async () => wdt[calc](data, 'Close', { kp: { x: { len: 5, mult } } }), { message: msg }, `${calc} ${String(mult)} n=${data.length}`)
                }
                await assert.rejects(async () => wdt[calc](data, 'Close', { kp: { x: { len: 5 } } }), { message: msg }, `${calc} 缺mult n=${data.length}`)
            }
        })

        it(`${calc}: 數字字串之mult照收, 輸出與同值之數值逐位相同`, async function() {
            for (let [s, n] of [['1.5', 1.5], [' 2 ', 2], ['2e0', 2], ['0.5', 0.5]]) {
                let a = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: { len: 5, mult: n } } }))
                let b = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: { len: 5, mult: s } } }))
                assert.strictEqual(b, a, `${calc} '${s}'`)
            }
        })

        it(`${calc}: mult不同則輸出不同(mult確實用於計算)`, async function() {
            let a = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: { len: 5, mult: 1 } } }))
            let b = JSON.stringify(await wdt[calc](arr, 'Close', { kp: { x: { len: 5, mult: '3' } } }))
            assert.notStrictEqual(b, a, calc)
        })

    })

    it('內建週期表與opt.intervalSec換算之表不經mult之檢核, 輸出不受影響', async function() {
        for (let calc of MULT_CALCS) {
            let a = await wdt[calc](arr, 'Close', {})
            let b = await wdt[calc](arr, 'Close', { intervalSec: 14400 })
            assert.strictEqual(JSON.stringify(b), JSON.stringify(a), calc)
        }
    })

})
