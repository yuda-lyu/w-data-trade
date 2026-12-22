import assert from 'assert'
import fs from 'fs'
import { fileURLToPath } from 'url'
import wdt from '../src/WDataTrade.mjs'
import resolvePeriods, { readIntervalSec } from '../src/resolvePeriods.mjs'
import periodInfo from '../src/periodInfo.mjs'
import dataConvert from '../src/dataConvert.mjs'
import dataCalibrate from '../src/dataCalibrate.mjs'
import { genOhlc } from './unit-setup.mjs'


//規格來源: 跨套件規格〈輸入參數之檢測機制〉§4 V4(opt 須為一般物件、只讀自有屬性、每鍵只取一次; K3 例外之鍵以嚴格讀取〔wsemi getOptReader 之 rd.strict〕讀者, opt 給了而非一般物件或不可讀即拒 `invalid opt: must be a readable object`)、K3 之例外(決定資料口徑之 opt: 給了而無效即拒)、V19(訊息固定、不含輸入值)與第 795 項
//  P1 讀 K3 例外之鍵(opt.intervalSec、dataConvert 之 opt.keysIn、dataCalibrate 之 opt.params 與 opt.keyIn、caEma 之 opt.normBase)之函數, opt 給了而非一般物件(陣列、函數、數字、字串、布林、類別實例、原型非 Object.prototype 與 null 者、Map、Date、已撤銷之 Proxy、判型拋錯之 Proxy)即 reject `invalid opt: must be a readable object`(caEma 為同步拋錯), 先於任何計算與寫檔; 含 resolvePeriods、periodInfo、readIntervalSec、30 個 calc(calcOrig 不讀 opt)、caEma、dataConvert 之 opt 與各 method 之 optMethod、dataCalibrate 之 opt 與 optMethodInit、opt.optMethodRef
//  P2 undefined、null、一般物件(含 Object.create(null))照常: opt.intervalSec 有效值生效、未給取預設
//  P3 每鍵只取一次(V11): resolvePeriods、calcDirChange、periodInfo 之單次呼叫內, opt 之每個鍵只被讀取一次(共用同一個 getOptReader, 不為 intervalSec 另建讀取器而使 debug 讀兩次)
//  P4 合法輸入之輸出不變(R-PER-02): 不另列, 見既有之 unit-calc*、unit-intervalSec、unit-optIo 等


let MSG_OPT = 'invalid opt: must be a readable object'
let SENT = 'SENTINEL-795-4e2b'

let fdRoot = fileURLToPath(new URL('./_tmp/unit-optStrict/', import.meta.url))
let seq = 0
let fresh = () => {
    let fd = `${fdRoot}d${seq++}/`
    fs.mkdirSync(fd, { recursive: true })
    return fd
}


//類別實例(原型非 Object.prototype), 帶 K3 例外之各鍵之自有屬性
class K {
    constructor() {
        this.intervalSec = 900
        this.keysIn = ['Close']
        this.params = ['a']
        this.keyIn = 'Close'
    }
}

let revokedOf = (target) => {
    let p = Proxy.revocable(target, {})
    p.revoke()
    return p.proxy
}

let fnWith = (o) => Object.assign(() => {}, o)

//BAD_OPTS, 給了而非一般物件(或不可讀)之 opt: [標籤, 值]; 標籤固定(不對值呼叫 String 或 inspect, 已撤銷之 Proxy 會拋錯)
let BAD_OPTS = [
    ['空陣列', []],
    ['陣列', [60]],
    ['帶鍵之陣列', Object.assign([], { intervalSec: 900, keysIn: ['Close'], params: ['a'], keyIn: 'Close' })],
    ['函數', () => {}],
    ['帶鍵之函數', fnWith({ intervalSec: 900, keysIn: ['Close'], params: ['a'], keyIn: 'Close' })],
    ['數字 0', 0],
    ['數字 5', 5],
    ['NaN', NaN],
    ['空字串', ''],
    ['字串', 'x'],
    ['true', true],
    ['false', false],
    ['bigint', 10n],
    ['symbol', Symbol('s')],
    ['類別實例', new K()],
    ['繼承自帶鍵物件者', Object.create({ intervalSec: 900, keysIn: ['Close'], params: ['a'], keyIn: 'Close' })],
    ['Map', new Map()],
    ['Date', new Date(0)],
    ['已撤銷之 Proxy', revokedOf({})],
    ['已撤銷之函數 Proxy', revokedOf(() => {})],
    ['getPrototypeOf 陷阱拋錯之 Proxy', new Proxy({}, {
        getPrototypeOf() {
            throw new Error(`boom-${SENT}`)
        },
    })],
]

//OK_OPTS, 未給或一般物件: [標籤, 值]
let OK_OPTS = [
    ['undefined', undefined],
    ['null', null],
    ['空物件', {}],
    ['原型為 null 之空物件', Object.create(null)],
    ['帶他鍵之物件', { debug: false, kp: undefined }],
]

let LABELS = BAD_OPTS.map((v) => v[0])
assert.strictEqual(new Set(LABELS).size, LABELS.length, '標籤須相異')

//KP, 30 個讀 opt 之 calc(calcOrig 不讀 opt)
let CALCS = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k) && k !== 'calcOrig').sort()


describe('K3 例外之鍵以 rd.strict 讀取(跨套件規格 V4): opt 非一般物件即拒、每鍵只取一次(第 795 項)', function() {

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

    //expectOpt, 同步或非同步 fn 須以固定訊息 MSG_OPT 失敗(訊息不含輸入值、不含拋出者之訊息)
    let expectOpt = async (tag, fn) => {
        let err = null
        try {
            await fn()
        }
        catch (e) {
            err = e
        }
        assert.ok(err instanceof Error, `${tag}: 應失敗(原先未拒)`)
        assert.ok(err.message === MSG_OPT, `${tag}: 訊息應為固定之 ${MSG_OPT}(實際 ${String(err.message).slice(0, 120)})`)
        assert.ok(!err.message.includes(SENT) && !err.message.includes('boom'), `${tag}: 訊息不得含輸入值或拋出者之訊息`)
    }


    describe('P1 opt 給了而非一般物件 ⇒ reject 固定訊息(先於任何計算與寫檔)', function() {

        it('readIntervalSec、resolvePeriods、periodInfo 之 opt 為非一般物件(含已撤銷之 Proxy 與判型拋錯者) ⇒ throw', async function() {
            for (let [label, o] of BAD_OPTS) {
                await expectOpt(`readIntervalSec ${label}`, () => readIntervalSec(o))
                await expectOpt(`resolvePeriods ${label}`, () => resolvePeriods({ '1day': 6 }, o))
                await expectOpt(`periodInfo ${label}`, () => periodInfo('12hr', o))
            }
        })

        it(`${CALCS.length} 個讀 opt 之 calc(calcOrig 不讀 opt)之 opt 為非一般物件 ⇒ reject(各 calc 皆拒)`, async function() {
            let arr = genOhlc(60)
            assert.strictEqual(CALCS.length, 30, '讀 opt 之 calc 共 30 個(排除 calcOrig)')
            for (let k of CALCS) {
                for (let [label, o] of BAD_OPTS) {
                    await expectOpt(`${k} ${label}`, () => wdt[k](arr, 'Close', o))
                }
            }
        })

        it('caEma(同步)之 opt 為非一般物件 ⇒ throw; 讀嚴格鍵 opt.normBase 者', async function() {
            let vs = genOhlc(10).map((v) => ({ time: v.time, value: v.Close }))
            for (let [label, o] of BAD_OPTS) {
                await expectOpt(`caEma ${label}`, () => wdt.caEma(vs, 3, o))
            }
            for (let [label, o] of OK_OPTS) {
                assert.ok(wdt.caEma(vs, 3, o).length > 0, `caEma ${label}`)
            }
        })

        it('calcOrig 不讀 opt: 任何 opt 皆不拒(維持既有行為)', async function() {
            let arr = genOhlc(10)
            for (let [label, o] of [...BAD_OPTS, ...OK_OPTS]) {
                let r = await wdt.calcOrig(arr, 'Close', o)
                assert.ok(Array.isArray(r) && r.length > 0, `calcOrig ${label}`)
            }
        })

        it('dataConvert 之 opt 為非一般物件 ⇒ reject, calc 與 funAddKeysIn 未被呼叫、不寫出任何檔', async function() {
            for (let [label, o] of BAD_OPTS) {
                let nCalc = 0
                let kp = {
                    fx: async () => {
                        nCalc++
                        return [{ period: 'a', len: 1, vs: [{ time: 't0', X: 1 }] }]
                    },
                }
                let fd = fresh()
                await expectOpt(`dataConvert opt ${label}`, () => dataConvert('n', 's', '4hr', 'price', 'ohlc', [{ method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }] }], [{ time: 't0' }], kp, fd, o))
                assert.strictEqual(nCalc, 0, `dataConvert opt ${label}: calc 不得被呼叫`)
                assert.deepStrictEqual(fs.readdirSync(fd), [], `dataConvert opt ${label}: 不得寫出任何檔`)
            }
        })

        it('dataConvert 之各 method 之 optMethod 為非一般物件(undefined 與 null 除外) ⇒ reject, calc 未被呼叫、不寫出任何檔', async function() {
            for (let [label, o] of BAD_OPTS) {
                let nCalc = 0
                let kp = {
                    fx: async () => {
                        nCalc++
                        return [{ period: 'a', len: 1, vs: [{ time: 't0', X: 1 }] }]
                    },
                }
                let fd = fresh()
                await expectOpt(`dataConvert optMethod ${label}`, () => dataConvert('n', 's', '4hr', 'price', 'ohlc', [{ method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod: o }], [{ time: 't0' }], kp, fd, {}))
                assert.strictEqual(nCalc, 0, `dataConvert optMethod ${label}: calc 不得被呼叫`)
                assert.deepStrictEqual(fs.readdirSync(fd), [], `dataConvert optMethod ${label}: 不得寫出任何檔`)
            }
        })

        let ARR = [{ time: 't0', u: 1 }]
        let mkCalcFn = () => {
            let calls = []
            let calcFn = async (arr, keyIn, optMethod) => {
                calls.push({ keyIn, optMethod })
                return [{ period: 'p1', len: 1, vs: [{ time: 't0', X: 1 }] }]
            }
            return { calcFn, calls }
        }

        it('dataCalibrate 之 opt 為非一般物件 ⇒ reject, calcFn 未被呼叫', async function() {
            for (let [label, o] of BAD_OPTS) {
                let m = mkCalcFn()
                await expectOpt(`dataCalibrate opt ${label}`, () => dataCalibrate(m.calcFn, ARR, ARR, ['X'], { a: 0 }, o))
                assert.strictEqual(m.calls.length, 0, `dataCalibrate opt ${label}: calcFn 不得被呼叫`)
            }
        })

        it('dataCalibrate 之 optMethodInit 與 opt.optMethodRef 為通過物件檢測而非一般物件者(類別實例、繼承自他物件者)⇒ reject, calcFn 未被呼叫', async function() {
            for (let [label, o] of [['類別實例', new K()], ['繼承自帶鍵物件者', Object.assign(Object.create({ intervalSec: 900 }), { a: 0 })]]) {
                let m = mkCalcFn()
                await expectOpt(`dataCalibrate optMethodRef ${label}`, () => dataCalibrate(m.calcFn, ARR, ARR, ['X'], { a: 0 }, { optMethodRef: o }))
                assert.strictEqual(m.calls.length, 0, `dataCalibrate optMethodRef ${label}: calcFn 不得被呼叫`)
                let m2 = mkCalcFn()
                await expectOpt(`dataCalibrate optMethodInit ${label}`, () => dataCalibrate(m2.calcFn, ARR, ARR, ['X'], Object.assign(o, { a: 0 }), {}))
                assert.strictEqual(m2.calls.length, 0, `dataCalibrate optMethodInit ${label}: calcFn 不得被呼叫`)
            }
        })

    })


    describe('P2 opt 未給或為一般物件 ⇒ 照常', function() {

        it('readIntervalSec、resolvePeriods、periodInfo: 未給取預設, 有效之 intervalSec 生效(含原型為 null 之物件)', function() {
            for (let [label, o] of OK_OPTS) {
                assert.strictEqual(readIntervalSec(o), null, label)
                assert.deepStrictEqual(resolvePeriods({ '1day': 6 }, o), { '1day': 6 }, label)
                assert.deepStrictEqual(periodInfo('12hr', o), { period: '12hr', bars: 3, spanSec: 43200 }, label)
            }
            let np = Object.assign(Object.create(null), { intervalSec: '3600' })
            assert.strictEqual(readIntervalSec(np), 3600)
            assert.deepStrictEqual(resolvePeriods({ '1day': 6 }, np), { '6hr': 6 })
            assert.deepStrictEqual(periodInfo('12hr', np), { period: '12hr', bars: 12, spanSec: 43200 })
        })

        it('30 個 calc: 未給與一般物件之 opt 照常回傳', async function() {
            let arr = genOhlc(60)
            for (let k of CALCS) {
                for (let [label, o] of OK_OPTS) {
                    let r = await wdt[k](arr, 'Close', o)
                    assert.ok(Array.isArray(r) && r.length > 0, `${k} ${label}`)
                }
            }
        })

    })


    describe('P3 每鍵只取一次(V11): 單次呼叫內 opt 之每個鍵只被讀取一次', function() {

        //countOpt, 包住 target, 以 get、getOwnPropertyDescriptor、has 三種陷阱計次(鍵 => 次數)
        let countOpt = (target, reads) => {
            let inc = (k) => {
                reads[String(k)] = (reads[String(k)] || 0) + 1
            }
            return new Proxy(target, {
                get(t, k, r) {
                    inc(k)
                    return Reflect.get(t, k, r)
                },
                getOwnPropertyDescriptor(t, k) {
                    inc(k)
                    return Reflect.getOwnPropertyDescriptor(t, k)
                },
                has(t, k) {
                    inc(k)
                    return Reflect.has(t, k)
                },
            })
        }
        let assertOnce = (reads, label) => {
            for (let [k, n] of Object.entries(reads)) {
                assert.ok(n === 1, `${label}: 鍵 ${k} 被讀取 ${n} 次(應只 1 次)`)
            }
        }

        it('resolvePeriods: intervalSec、kp、debug 各讀 1 次(共用同一個讀取器, 不為 intervalSec 另建讀取器而使 debug 讀兩次)', function() {
            let reads = {}
            let o = countOpt({ intervalSec: 3600, kp: { '3day': 18 }, debug: false }, reads)
            resolvePeriods({ '1day': 6 }, o)
            assertOnce(reads, 'resolvePeriods(給 kp)')
            assert.ok(reads.intervalSec === 1 && reads.kp === 1 && reads.debug === 1, JSON.stringify(reads))
            let reads2 = {}
            resolvePeriods({ '1day': 6 }, countOpt({ intervalSec: 3600 }, reads2))
            assertOnce(reads2, 'resolvePeriods(未給 kp)')
            assert.ok(reads2.intervalSec === 1 && reads2.debug === 1, JSON.stringify(reads2))
        })

        it('calcDirChange: intervalSec、kp、debug 各讀 1 次', async function() {
            let reads = {}
            let o = countOpt({ intervalSec: 3600, kp: { '4pct': 4 }, debug: false }, reads)
            await wdt.calcDirChange(genOhlc(60), 'Close', o)
            assertOnce(reads, 'calcDirChange')
            assert.ok(reads.intervalSec === 1 && reads.kp === 1 && reads.debug === 1, JSON.stringify(reads))
        })

        it('periodInfo: 讀取之每個鍵各 1 次, intervalSec 恰讀 1 次', function() {
            let reads = {}
            periodInfo('12hr', countOpt({ intervalSec: 3600 }, reads))
            assertOnce(reads, 'periodInfo')
            assert.ok(reads.intervalSec === 1, JSON.stringify(reads))
        })

        it('readIntervalSec: 讀取之每個鍵各 1 次; 存取器之 intervalSec 以 opt 為 this 呼叫 1 次, 讀得之值即使用之值', function() {
            let n = 0
            let self = null
            let o = {}
            Object.defineProperty(o, 'intervalSec', {
                enumerable: true,
                get() {
                    n++
                    self = this
                    return n === 1 ? '3600' : 'x'
                },
            })
            assert.strictEqual(readIntervalSec(o), 3600)
            assert.strictEqual(n, 1)
            assert.strictEqual(self, o)
            let reads = {}
            readIntervalSec(countOpt({ intervalSec: 60 }, reads))
            assertOnce(reads, 'readIntervalSec')
        })

        it('intervalSec 之存取器於 opt 之 debug 為存取器時, 讀得之 intervalSec 照常檢核(讀取拋錯 ⇒ reject 該鍵之固定訊息)', function() {
            let o = {}
            Object.defineProperty(o, 'intervalSec', {
                enumerable: true,
                get() {
                    throw new Error(`boom-${SENT}`)
                },
            })
            let err = null
            try {
                readIntervalSec(o)
            }
            catch (e) {
                err = e
            }
            assert.ok(err instanceof Error && err.message === 'invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000', err ? err.message : '未拒')
        })

    })

})
