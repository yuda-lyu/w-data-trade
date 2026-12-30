import assert from 'assert'
import fs from 'fs'
import { fileURLToPath } from 'url'
import dataConvert from '../src/dataConvert.mjs'
import { genOhlc, assertNear } from './unit-setup.mjs'
import { NEW_FIELDS, SYN_PERIODS, synCalc, KP, methodsOf, runParityCase } from './unit-dataConvertKit.mjs'
import calcOrig from '../src/calcOrig.mjs'
import calcMa from '../src/calcMa.mjs'
import calcEma from '../src/calcEma.mjs'
import calcVec from '../src/calcVec.mjs'
import calcAtr from '../src/calcAtr.mjs'
import calcCandle from '../src/calcCandle.mjs'
import wdt from '../src/WDataTrade.mjs'
import { BUILTIN_CALCS, KEY_CALCS, calcLabels } from '../src/builtinCalcs.mjs'


//規格來源: src/dataConvert.mjs 之 JSDoc、README〈dataConvert: per-period normalization constants and period statistics〉
//  D1. 未給nm.byPeriod(含null、undefined)時, 寫出之整個資料夾(檔名清單與各檔內容)與回傳列之既有欄位(名稱、次序、值)皆與1.0.66相同(以改動前之sha256快照釘住; 與原版逐檔對拍另見交付之對拍腳本)
//  D2. nm.byPeriod之鍵為期別標籤、值為{avg,std}: 某期別有自己之鍵(own property)者用其avg與std, 否則用nm.avg與nm.std(只給部分期別、空物件、繼承之鍵皆然)
//  D3. nm.byPeriod給了即檢核(先於任何計算與寫檔; 與其他deal之檢核同): 須為一般物件(可為空物件), 各值須為物件、avg為有限數值、std為有限數值且大於0(只收數值, 不收數字字串、BigInt); 否則reject固定訊息(不含輸入值)且不寫出任何檔; deal.keyIn有指定而不在keysIn內者不處理故不檢核
//  D4. 回傳列增列n、median、q25、q75(各期攤平後)與periods(各期正規化後之統計{period,len,n,avg,std,min,max,median,q25,q75}); 分位數為第7型; 回傳列與periods之全部統計(n、avg、std、min、max、median、q25、q75)只取有限數值(NaN、±Infinity皆不計入), n為有限值之個數, 為0時其餘統計欄皆為null(回傳列之min與max亦然); 正規化本身(逐值寫出之檔)不變
//  D5. 往返: 以{avg:0,std:1}取得各期之統計後組成byPeriod重跑, 各期輸出之平均約0、標準差約1; 以中位數與四分位距組成者, 中位數約0、四分位距約1.349
//  D9. 缺值(沒有該鍵、null、空字串與其他非有效數字者, 以wsemi之isenum判定)不當成0計算: 該列照常輸出而param為null, 亦不計入統計; 數字字串轉為數值
//  D10. deal.keyOut須為計算結果列之鍵: 各期全部列皆沒有該鍵者, 於寫出該次calc之任何檔前reject(denyOutput亦檢核); 只有部分列沒有者為缺值、各期皆至多1列者無從判定, 皆不拒; 由Object.prototype繼承之鍵(如toString)不算有, 類別實例以存取器提供者算有(D12同)
//  D11. 輸出檔名(含期別)不得重複(不分大小寫): 期別以外各段相同者, 計算前確知期別亦重複者(同一函式、optMethod深層相等且keyIn相同; 或皆為本套件之calc而期別標籤有交集)先於任何計算與寫檔reject; 其餘於該次calc回傳後、寫出其任何檔前以實際檔名判定, 期別不重複者可用; 同一次calc之結果內兩期之標籤相同(不分大小寫, 1與'1'相同)者亦reject; denyOutput為true時不檢核; keysIn之元素重複者不拒
//  D12. keysIn之元素拼錯: kp內之函式為calcOrig、calcMa、calcEma、calcVec, 且有會處理該元素之deal, 而該元素不是任何一列(funAddKeysIn轉換後)之鍵者, 於該次計算前reject(denyOutput亦檢核); 其他calc與自訂函式不判定
//  D13. 須待計算才得知之檢核以單次calc為單位: 中途reject時較早之calc已寫出之檔保留, 修正後以相同檔名重跑者即覆寫, 改了組成檔名之名稱或期別標籤者舊檔保留
//  D14. 各期之period、len、vs於calc回傳後各只讀一次, 檔名、撞名檢核、byPeriod之查找與回傳皆用讀得之值
//  D15. calc之回傳須為各期物件{period,len,vs}之陣列: vs為陣列, period與len不得為undefined、null(period之內容另以檔名段檢核, len不限型別)
//  D16. opt.funAddKeysIn之回傳為Promise或thenable者等待其結果


//SNAP, 改動前(w-data-trade 1.0.66)之對拍快照: 以原版dataConvert對unit-dataConvertKit之runParityCase各案(genOhlc(600)、vec/ma/rsi/合成calc)產生之輸出夾清單雜湊與回傳列(去除新增欄位)雜湊; 快照不得以現行程式碼重產
let SNAP = {
    write: { nFiles: 68, nRows: 10, manifest: '01569a89bd7f623633ec1311b15f8e9890ccda3a617a4d68be374d9bd071fa34', rows: 'f5a2f4998c0b43ba6bbc0d97dff10cbe2237d4cd8ca3e1fbc3979f0f6706eea0' },
    deny: { nFiles: 0, nRows: 10, manifest: '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a', rows: 'f5a2f4998c0b43ba6bbc0d97dff10cbe2237d4cd8ca3e1fbc3979f0f6706eea0' },
    funAdd: { nFiles: 68, nRows: 10, manifest: '1b86f906352ffa9de7003dc91e498408de402701f9aef7b07a518322f61bd8c4', rows: '28e705d20de00f4e89cf9ce30a7665507ab3348205cca5db2436a203e5402a6e' },
    day: { nFiles: 68, nRows: 10, manifest: '02b5eb2a2bb8152e8b11b1cddf84596f8984475c5a5163d1def4ad1ab2c8b0f6', rows: 'f5a2f4998c0b43ba6bbc0d97dff10cbe2237d4cd8ca3e1fbc3979f0f6706eea0' },
}

let MSG = 'invalid deal.nm.byPeriod: must be an object of { avg, std } with a finite avg and a finite std > 0'
let COLS_OLD = ['method', 'keyIn', 'keyOut', 'avg', 'std', 'min', 'max']
let COLS_PERIOD = ['period', 'len', 'n', 'avg', 'std', 'min', 'max', 'median', 'q25', 'q75']

//ARR, dataConvert要求arrOhlc為非空陣列; 測試用之calc不讀其內容
let ARR = [{ time: 't0' }]


//brute, 另寫之暴力統計(不與src共用程式): 只取有限數值(NaN、±Infinity皆不計), 排序後以分數位置線性內插(第7型之定義); n為0時各欄為null
let brute = (xs) => {
    let v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x))
    let n = v.length
    if (n === 0) {
        return { n, avg: null, std: null, min: null, max: null, median: null, q25: null, q75: null }
    }
    let s = [...v].sort((a, b) => a - b)
    let q = (p) => {
        let pos = (n - 1) * p
        let lo = Math.floor(pos)
        let hi = Math.ceil(pos)
        return s[lo] + (pos - lo) * (s[hi] - s[lo])
    }
    let sum = 0
    for (let x of v) {
        sum += x
    }
    let avg = sum / n
    let std = null
    if (n > 1) {
        let ss = 0
        for (let x of v) {
            ss += (x - avg) * (x - avg)
        }
        std = Math.sqrt(ss / (n - 1))
    }
    return { n, avg, std, min: s[0], max: s[n - 1], median: q(0.5), q25: q(0.25), q75: q(0.75) }
}


//assertStat, 斷言一組統計與暴力計算相同(null須全等, 數值以相對誤差1e-9)
let assertStat = (st, br, tag) => {
    for (let k of ['n', 'avg', 'std', 'min', 'max', 'median', 'q25', 'q75']) {
        if (br[k] === null) {
            assert.strictEqual(st[k], null, `${tag} ${k}`)
        }
        else {
            assertNear(st[k], br[k], 1e-9, `${tag} ${k}`)
        }
    }
}


//fixedCalc, 依 periods([{ period, len, xs }])回傳固定值之calc(keyOut為X), 各筆之time逐筆相異; 回傳{ kp, st }, st.calls為被呼叫次數
let fixedCalc = (periods) => {
    let st = { calls: 0 }
    let kp = {
        fx: async () => {
            st.calls++
            return periods.map((p) => ({ period: p.period, len: p.len, vs: p.xs.map((x, i) => ({ time: `t${i}`, X: x })) }))
        },
    }
    return { kp, st }
}


//deal, 單一method單一deal之methods
let dealOf = (nm, extra = {}) => [{ method: 'fx', deals: [{ keyOut: 'X', nm, ...extra }], optMethod: {} }]


describe('dataConvert(正規化常數依期別、各期統計)', function() {

    let fdRoot = fileURLToPath(new URL('./_tmp/unit-dataConvert/', import.meta.url))
    let seq = 0

    //fresh, 取得全新之空輸出夾
    let fresh = () => {
        let fd = fdRoot + `c${seq++}/`
        fs.mkdirSync(fd, { recursive: true })
        return fd
    }

    //call, 呼叫dataConvert(keysIn預設['none'], 輸出檔名為price_ohlc_none_X_fx_<期別>.json)
    let call = (methods, kp, fd, opt = {}) => dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methods, ARR, kp, fd, { keysIn: ['none'], ...opt })

    //readP, 讀某期之輸出檔之param序列
    let readP = (fd, period, keyOut = 'X') => JSON.parse(fs.readFileSync(`${fd}price_ohlc_none_${keyOut}_fx_${period}.json`, 'utf8')).map((v) => v.param)

    let readPs = (fd, period, keyOut = 'X', method = 'syn') => JSON.parse(fs.readFileSync(`${fd}price_ohlc_none_${keyOut}_${method}_${period}.json`, 'utf8')).map((v) => v.param)

    before(function() {
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        try {
            fs.rmdirSync(fileURLToPath(new URL('./_tmp/', import.meta.url))) //test/_tmp已空時一併移除(非空則保留)
        }
        catch (err) {}
    })

    describe('D1 未給nm.byPeriod: 與1.0.66逐位相同', function() {

        for (let id of ['write', 'deny', 'funAdd', 'day']) {
            it(`對拍快照[${id}]: 輸出夾之檔名清單與各檔內容、回傳列之既有欄位(去除新增欄位)皆同改動前`, async function() {
                let fd = fresh()
                let r = await runParityCase(dataConvert, fd, id)
                assert.strictEqual(Object.keys(r.files).length, SNAP[id].nFiles, `${id} 檔數`)
                assert.strictEqual(r.nRows, SNAP[id].nRows, `${id} 列數`)
                assert.strictEqual(r.manifest, SNAP[id].manifest, `${id} 輸出夾`)
                assert.strictEqual(r.rows, SNAP[id].rows, `${id} 回傳列`)
            })
        }

        it('前提: 對拍資料之各期尺度明顯不同(合成calc之各期原值之標準差相差逾100倍, 且各期之值逐筆相異)', async function() {
            let rrs = await synCalc(ARR, 'none', {})
            let stds = rrs.filter((r) => r.vs.length > 1).map((r) => brute(r.vs.map((m) => m.X)).std)
            assert.ok(Math.max(...stds) / Math.min(...stds) > 100, '各期尺度須明顯不同')
            let all = []
            for (let r of rrs) {
                let xs = r.vs.map((m) => m.X)
                assert.strictEqual(new Set(xs).size, xs.length, `期別${r.period}之值須逐筆相異`)
                all.push(...xs)
            }
            assert.strictEqual(new Set(all).size, all.length, '各期之值須兩兩相異')
            assert.ok(rrs.some((r) => r.vs.length === 0) && rrs.some((r) => r.vs.length === 1), '須含0根與1根之期')
        })

        it('回傳列之欄位名稱與次序: 既有七欄在前且不變, 其後依序為n、median、q25、q75、periods; periods各元素之欄位次序固定', async function() {
            let fd = fresh()
            let rs = await call(methodsOf().slice(3), KP, fd, { denyOutput: true })
            assert.ok(rs.length > 0)
            for (let r of rs) {
                assert.deepStrictEqual(Object.keys(r), [...COLS_OLD, 'n', 'median', 'q25', 'q75', 'periods'])
                assert.deepStrictEqual(NEW_FIELDS, ['n', 'median', 'q25', 'q75', 'periods'])
                for (let p of r.periods) {
                    assert.deepStrictEqual(Object.keys(p), COLS_PERIOD)
                }
            }
        })

        it('byPeriod為undefined、null或空物件時, 輸出夾與回傳列同未給(逐檔逐位相同)', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30, 45] }, { period: 'b', len: 2, xs: [3, 5, 9] }])
            let nm = { avg: 4, std: 2 }
            let fd0 = fresh()
            let r0 = await call(dealOf(nm), kp, fd0)
            for (let [tag, bp] of [['undefined', undefined], ['null', null], ['空物件', {}]]) {
                let fd = fresh()
                let r = await call(dealOf({ ...nm, byPeriod: bp }), kp, fd)
                assert.deepStrictEqual(r, r0, tag)
                assert.deepStrictEqual(fs.readdirSync(fd).sort(), fs.readdirSync(fd0).sort(), tag)
                for (let fn of fs.readdirSync(fd0)) {
                    assert.ok(fs.readFileSync(fd + fn).equals(fs.readFileSync(fd0 + fn)), `${tag} ${fn}`)
                }
            }
        })

    })

    describe('D2 byPeriod只對有自己之鍵之期別生效', function() {

        it('手算例: a與c有自己之鍵, b沿用nm; 輸出之值、各期統計與攤平統計皆等於手算值', async function() {
            let { kp } = fixedCalc([
                { period: 'a', len: 1, xs: [10, 20, 30] },
                { period: 'b', len: 2, xs: [3, 5, 7] },
                { period: 'c', len: 3, xs: [100, 200] },
            ])
            let nm = { avg: 1, std: 2, byPeriod: { a: { avg: 20, std: 10 }, c: { avg: 100, std: 50 } } }
            let fd = fresh()
            let rs = await call(dealOf(nm), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [-1, 0, 1])
            assert.deepStrictEqual(readP(fd, 'b'), [1, 2, 3])
            assert.deepStrictEqual(readP(fd, 'c'), [0, 2])
            assert.deepStrictEqual(fs.readdirSync(fd).sort(), ['price_ohlc_none_X_fx_a.json', 'price_ohlc_none_X_fx_b.json', 'price_ohlc_none_X_fx_c.json'])
            assert.strictEqual(rs.length, 1)
            let r = rs[0]
            //各期: a [-1,0,1]、b [1,2,3]、c [0,2]
            assert.deepStrictEqual(r.periods.map((p) => [p.period, p.len, p.n, p.min, p.max, p.median, p.q25, p.q75]), [
                ['a', 1, 3, -1, 1, 0, -0.5, 0.5],
                ['b', 2, 3, 1, 3, 2, 1.5, 2.5],
                ['c', 3, 2, 0, 2, 1, 0.5, 1.5],
            ])
            assert.deepStrictEqual(r.periods.map((p) => p.avg), [0, 2, 1])
            assertNear(r.periods[0].std, 1, 1e-12)
            assertNear(r.periods[1].std, 1, 1e-12)
            assertNear(r.periods[2].std, Math.SQRT2, 1e-12)
            //攤平 [-1,0,1,1,2,3,0,2] → 排序 [-1,0,0,1,1,2,2,3]: n 8、平均 1、中位數 1、q25 0(h = 1.75)、q75 2(h = 5.25)
            assert.strictEqual(r.n, 8)
            assert.strictEqual(r.avg, 1)
            assert.strictEqual(r.median, 1)
            assert.strictEqual(r.q25, 0)
            assert.strictEqual(r.q75, 2)
            assert.strictEqual(r.min, -1)
            assert.strictEqual(r.max, 3)
        })

        it('只給部分期別: 其餘期別之輸出同只用nm(逐值相同); 有鍵之期別用自己之avg與std(非nm之avg、非nm之std各自之混用)', async function() {
            let { kp } = fixedCalc([
                { period: 'a', len: 1, xs: [10, 20, 30, 40] },
                { period: 'b', len: 2, xs: [3, 5, 9, 11] },
                { period: 'c', len: 3, xs: [7, 8, 9, 10] },
            ])
            let nm = { avg: 6, std: 4 }
            let fdN = fresh()
            await call(dealOf(nm), kp, fdN)
            let fdP = fresh()
            await call(dealOf({ ...nm, byPeriod: { b: { avg: 100, std: 0.5 } } }), kp, fdP)
            assert.deepStrictEqual(readP(fdP, 'a'), readP(fdN, 'a'))
            assert.deepStrictEqual(readP(fdP, 'c'), readP(fdN, 'c'))
            assert.deepStrictEqual(readP(fdP, 'b'), [3, 5, 9, 11].map((x) => (x - 100) / 0.5))
            //只有avg或只有std不同之鍵: avg不同時std取自byPeriod、std不同時avg取自byPeriod(兩者皆取自該期之鍵)
            let fdA = fresh()
            await call(dealOf({ ...nm, byPeriod: { b: { avg: 6, std: 2 } } }), kp, fdA)
            assert.deepStrictEqual(readP(fdA, 'b'), [3, 5, 9, 11].map((x) => (x - 6) / 2))
            let fdS = fresh()
            await call(dealOf({ ...nm, byPeriod: { b: { avg: 5, std: 4 } } }), kp, fdS)
            assert.deepStrictEqual(readP(fdS, 'b'), [3, 5, 9, 11].map((x) => (x - 5) / 4))
        })

        it('byPeriod列了不存在之期別 ⇒ 忽略; 未給nm.avg與nm.std時以0與1為底', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let fd = fresh()
            await call(dealOf({ byPeriod: { zzz: { avg: 1, std: 1 } } }), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [10, 20, 30])
            //nm須為有鍵之物件, 故以byPeriod本身為其唯一鍵時仍成立
            let fd2 = fresh()
            await call(dealOf({ byPeriod: { a: { avg: 10, std: 10 } } }), kp, fd2)
            assert.deepStrictEqual(readP(fd2, 'a'), [0, 1, 2])
        })

        it('只認自有之鍵: 期別標籤為toString、constructor、__proto__、hasOwnProperty時, byPeriod不含該鍵(含繼承之鍵)則沿用nm; 自有之鍵(含JSON.parse建出之__proto__)才生效', async function() {
            let labels = ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf']
            let { kp } = fixedCalc(labels.map((p, i) => ({ period: p, len: i + 1, xs: [10 + i, 20 + i, 30 + i] })))
            let nm = { avg: 0, std: 1 }
            //空物件與繼承鍵之物件: 皆沿用nm(值不變)
            for (let [tag, bp] of [['空物件', {}], ['繼承之鍵', Object.create({ toString: { avg: 5, std: 5 }, constructor: { avg: 5, std: 5 }, valueOf: { avg: 5, std: 5 } })]]) {
                let fd = fresh()
                await call(dealOf({ ...nm, byPeriod: bp }), kp, fd)
                labels.forEach((p, i) => {
                    assert.deepStrictEqual(readP(fd, p), [10 + i, 20 + i, 30 + i], `${tag} ${p}`)
                })
            }
            //自有之鍵
            let bp = JSON.parse('{"toString":{"avg":10,"std":2},"__proto__":{"avg":20,"std":4},"constructor":{"avg":0,"std":10}}')
            let fd = fresh()
            await call(dealOf({ ...nm, byPeriod: bp }), kp, fd)
            assert.deepStrictEqual(readP(fd, 'toString'), [(10 - 10) / 2, (20 - 10) / 2, (30 - 10) / 2])
            assert.deepStrictEqual(readP(fd, '__proto__'), [(12 - 20) / 4, (22 - 20) / 4, (32 - 20) / 4])
            assert.deepStrictEqual(readP(fd, 'constructor'), [11 / 10, 21 / 10, 31 / 10])
            assert.deepStrictEqual(readP(fd, 'hasOwnProperty'), [13, 23, 33])
            assert.deepStrictEqual(readP(fd, 'valueOf'), [14, 24, 34])
        })

        it('自有但不可列舉之鍵不算(檢核與使用皆只走自有可列舉之鍵, 同Object.keys): 該期沿用nm', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }, { period: 'b', len: 2, xs: [1, 2, 3] }])
            let bp = { b: { avg: 2, std: 1 } }
            Object.defineProperty(bp, 'a', { value: { avg: 'bad', std: -1 }, enumerable: false }) //無效值亦不被檢核, 也不被使用
            let fd = fresh()
            await call(dealOf({ avg: 0, std: 10, byPeriod: bp }), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [1, 2, 3])
            assert.deepStrictEqual(readP(fd, 'b'), [-1, 0, 1])
        })

        it('輸入不被改寫: nm與byPeriod於呼叫前後深度相等; 凍結(Object.freeze)之輸入亦可', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }, { period: 'b', len: 2, xs: [1, 2, 3] }])
            let nm = { avg: 1, std: 2, byPeriod: { a: { avg: 20, std: 10 } } }
            let copy = JSON.parse(JSON.stringify(nm))
            Object.freeze(nm.byPeriod.a)
            Object.freeze(nm.byPeriod)
            Object.freeze(nm)
            await call(dealOf(nm), kp, fresh())
            assert.deepStrictEqual(nm, copy)
        })

        it('多個deal各自獨立: 同一method兩個keyOut(X與Y)之byPeriod互不影響', async function() {
            let fd = fresh()
            let deals = [
                { keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: { a: { avg: 3, std: 1 }, c: { avg: 3500, std: 700 } } } },
                { keyOut: 'Y', nm: { avg: 0, std: 1 } },
            ]
            let rs = await call([{ method: 'syn', deals, optMethod: {} }], KP, fd)
            let rrs = await synCalc(ARR, 'none', {})
            let rawX = (p) => rrs.find((r) => r.period === p).vs.map((m) => m.X)
            let rawY = (p) => rrs.find((r) => r.period === p).vs.map((m) => m.Y)
            assert.deepStrictEqual(readPs(fd, 'a', 'X'), rawX('a').map((x) => (x - 3) / 1))
            assert.deepStrictEqual(readPs(fd, 'b', 'X'), rawX('b'))
            assert.deepStrictEqual(readPs(fd, 'c', 'X'), rawX('c').map((x) => (x - 3500) / 700))
            assert.deepStrictEqual(readPs(fd, 'a', 'Y'), rawY('a'))
            assert.deepStrictEqual(readPs(fd, 'c', 'Y'), rawY('c'))
            assert.deepStrictEqual(rs.map((r) => r.keyOut), ['X', 'Y'])
        })

        it('denyOutput為true時不寫檔, 回傳列與寫檔時相同', async function() {
            let nm = { avg: 3, std: 7, byPeriod: { a: { avg: 3, std: 1 }, b: { avg: -2, std: 25 } } }
            let methods = [{ method: 'syn', deals: [{ keyOut: 'X', nm }], optMethod: {} }]
            let fdW = fresh()
            let rW = await call(methods, KP, fdW)
            let fdD = fresh()
            let rD = await call(methods, KP, fdD, { denyOutput: true })
            assert.deepStrictEqual(fs.readdirSync(fdD), [])
            assert.ok(fs.readdirSync(fdW).length > 0)
            assert.deepStrictEqual(rD, rW)
        })

    })

    describe('D3 byPeriod之檢核(先於任何計算與寫檔, 訊息固定)', function() {

        let mkMethods = (bp) => [{ method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: bp } }], optMethod: {} }]

        //expectInvalid, 斷言以固定訊息reject、輸出夾為空、calc未被呼叫; 斷言訊息只含索引(輸入值可能無法讀取)
        let expectInvalid = async (methods, tag, opt = {}) => {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            let err = null
            try {
                await call(methods, kp, fd, opt)
            }
            catch (e) {
                err = e
            }
            assert.ok(err !== null, `${tag} 應reject`)
            assert.strictEqual(err.message, MSG, `${tag} 訊息`)
            assert.deepStrictEqual(fs.readdirSync(fd), [], `${tag} 輸出夾須為空`)
            assert.strictEqual(st.calls, 0, `${tag} calc不得被呼叫`)
        }

        //revoked, 已撤銷之Proxy(任何讀取皆拋TypeError); 斷言只取訊息與計數, 不檢視此值(§6.3)
        let revoked = () => {
            let { proxy, revoke } = Proxy.revocable({}, {})
            revoke()
            return proxy
        }

        let BAD_CONTAINER = [
            ['字串', 'abc'], ['含機敏樣式之字串', 'sk-secret-7q9x'], ['空字串', ''], ['數值5', 5], ['數值0', 0], ['true', true], ['false', false],
            ['空陣列', []], ['陣列', [{ avg: 1, std: 1 }]], ['函數', () => ({})], ['Map', new Map([['a', { avg: 1, std: 1 }]])], ['Date', new Date(0)],
            ['NaN', NaN], ['Symbol', Symbol('s')], ['BigInt', 1n], ['已撤銷之Proxy', revoked()],
        ]
        BAD_CONTAINER.forEach(([tag, v], i) => {
            it(`byPeriod非物件[${i}: ${tag}] ⇒ reject固定訊息、夾為空、calc未被呼叫`, async function() {
                await expectInvalid(mkMethods(v), `container ${i}`)
            })
        })

        let BAD_ENTRY = [
            ['值為null', null], ['值為數值', 5], ['值為字串', 'x'], ['值為陣列', [1, 1]], ['值為空物件', {}], ['值為函數', () => ({ avg: 1, std: 1 })],
            ['值為帶avg與std之函數', Object.assign(() => {}, { avg: 1, std: 2 })], ['值為帶avg與std之陣列', Object.assign([], { avg: 1, std: 2 })], ['值為帶avg與std之Date', Object.assign(new Date(0), { avg: 1, std: 2 })],
            ['缺std', { avg: 1 }], ['缺avg', { std: 1 }],
            ['avg為NaN', { avg: NaN, std: 1 }], ['avg為Infinity', { avg: Infinity, std: 1 }], ['avg為-Infinity', { avg: -Infinity, std: 1 }],
            ['avg為數字字串', { avg: '1', std: 1 }], ['avg為BigInt', { avg: 1n, std: 1 }], ['avg為null', { avg: null, std: 1 }], ['avg為undefined', { avg: undefined, std: 1 }], ['avg為true', { avg: true, std: 1 }],
            ['std為0', { avg: 0, std: 0 }], ['std為-0', { avg: 0, std: -0 }], ['std為負', { avg: 0, std: -1 }], ['std為NaN', { avg: 0, std: NaN }], ['std為Infinity', { avg: 0, std: Infinity }],
            ['std為數字字串', { avg: 0, std: '1' }], ['std為BigInt', { avg: 0, std: 1n }], ['std為null', { avg: 0, std: null }], ['std為undefined', { avg: 0, std: undefined }], ['std為true', { avg: 0, std: true }],
            ['avg為含機敏樣式之字串', { avg: 'sk-secret-7q9x', std: 1 }],
            ['值為已撤銷之Proxy', revoked()],
        ]
        BAD_ENTRY.forEach(([tag, v], i) => {
            it(`byPeriod之值無效[${i}: ${tag}] ⇒ reject固定訊息、夾為空、calc未被呼叫`, async function() {
                await expectInvalid(mkMethods({ a: v }), `entry ${i}`)
                //其他期別有效而僅此一期無效時亦拒(檢核涵蓋每一個值, 不只第1個)
                await expectInvalid(mkMethods({ good: { avg: 0, std: 1 }, a: v }), `entry ${i} 第2個`)
                await expectInvalid(mkMethods({ a: v, good: { avg: 0, std: 1 } }), `entry ${i} 第1個`)
            })
        })

        it('讀取時拋錯之物件(getter拋錯、Proxy陷阱拋錯) ⇒ 視為無效而reject固定訊息(不洩漏拋出之訊息)、夾為空、calc未被呼叫', async function() {
            let thrower = () => {
                throw new Error('boom-secret')
            }
            let inValue = { a: {} }
            Object.defineProperty(inValue.a, 'avg', { enumerable: true, get: thrower })
            inValue.a.std = 1
            let inContainer = {}
            Object.defineProperty(inContainer, 'a', { enumerable: true, get: thrower })
            let proxy = new Proxy({ a: { avg: 0, std: 1 } }, { ownKeys: thrower })
            for (let [i, bp] of [inValue, inContainer, proxy].entries()) {
                let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
                let fd = fresh()
                await assert.rejects(call(mkMethods(bp), kp, fd), (e) => e.message === MSG, `案${i}`)
                assert.deepStrictEqual(fs.readdirSync(fd), [], `案${i}`)
                assert.strictEqual(st.calls, 0, `案${i}`)
            }
        })

        it('nm.byPeriod本身為讀取即拋錯之存取器 ⇒ 視為無效而reject固定訊息(不洩漏拋出之訊息)、夾為空、calc未被呼叫(讀取發生於檢核內, 不早於檢核)', async function() {
            let nm = { avg: 0, std: 1 }
            let thrower = () => {
                throw new Error('boom-secret')
            }
            Object.defineProperty(nm, 'byPeriod', { enumerable: true, get: thrower })
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            await assert.rejects(call(dealOf(nm), kp, fd), (e) => e.message === MSG)
            assert.deepStrictEqual(fs.readdirSync(fd), [])
            assert.strictEqual(st.calls, 0)
        })

        it('無效之byPeriod先於任何計算與寫檔: 第1個method有效、第2個method之deal無效 ⇒ 第1個method之檔亦不寫出, calc與funAddKeysIn皆未被呼叫', async function() {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let kp2 = { ...kp, fy: kp.fx }
            let adds = 0
            let fd = fresh()
            let methods = [
                { method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod: {} },
                { method: 'fy', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }, { keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: { a: { avg: 0, std: 0 } } } }], optMethod: {} },
            ]
            let funAddKeysIn = (v) => {
                adds++
                return v
            }
            await assert.rejects(call(methods, kp2, fd, { funAddKeysIn }), { message: MSG })
            assert.deepStrictEqual(fs.readdirSync(fd), [])
            assert.strictEqual(st.calls, 0)
            assert.strictEqual(adds, 0)
        })

        it('denyOutput為true時亦先檢核(calc未被呼叫)', async function() {
            await expectInvalid(mkMethods('x'), 'denyOutput', { denyOutput: true })
        })

        it('同時有其他檢核失敗時, 各檢核之優先順序: nm非物件之訊息(invalid deal.nm: must be a non-empty object)先於byPeriod之檢核(同一deal)', async function() {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            //行為改變(第688項): 訊息改為固定詞彙(原為`invalid deal.nm[x]`, 方括號內為輸入值), 且不再以console輸出輸入(原需靜音)
            let logs = []
            let org = console.log
            console.log = (...a) => {
                logs.push(a)
            }
            try {
                await assert.rejects(call(dealOf('x'), kp, fd), { message: 'invalid deal.nm: must be a non-empty object' })
            }
            finally {
                console.log = org
            }
            assert.strictEqual(logs.length, 0, '不得以console輸出')
            assert.strictEqual(st.calls, 0)
        })

        it('deal.keyIn有指定而不在keysIn內者不處理故不檢核byPeriod(無效亦不拒); 在keysIn內者照檢核', async function() {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            let deals = [
                { keyIn: 'Open', keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: 'bad' } },
                { keyOut: 'X', nm: { avg: 0, std: 1 } },
            ]
            let rs = await call([{ method: 'fx', deals, optMethod: {} }], kp, fd)
            assert.strictEqual(rs.length, 1)
            assert.strictEqual(st.calls, 1)
            assert.deepStrictEqual(fs.readdirSync(fd), ['price_ohlc_none_X_fx_a.json'])
            //keysIn內
            let m2 = [{ method: 'fx', deals: [{ keyIn: 'none', keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: 'bad' } }], optMethod: {} }]
            await expectInvalid(m2, 'keyIn在keysIn內')
        })

        it('有效之邊界值: avg為0、負數、極大; std為極小之正數、極大; 物件含額外欄位; 無原型之物件; 皆可通過', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let np = Object.create(null)
            np.a = { avg: -5, std: 1e-300 }
            for (let [i, bp] of [{ a: { avg: 0, std: 1e300 } }, { a: { avg: -1e300, std: 5, extra: 'x' } }, np, { a: Object.create(null) }].entries()) {
                if (i === 3) {
                    bp.a.avg = 1
                    bp.a.std = 2
                }
                let fd = fresh()
                let rs = await call(dealOf({ avg: 0, std: 1, byPeriod: bp }), kp, fd)
                assert.strictEqual(rs.length, 1, `案${i}`)
                assert.strictEqual(readP(fd, 'a').length, 3, `案${i}`)
            }
        })

    })

    describe('D4 回傳列之n、median、q25、q75與periods', function() {

        it('分位數(第7型)之手算例: 排序後h = (n - 1) × q, x[⌊h⌋] + (h − ⌊h⌋) × (x[⌊h⌋ + 1] − x[⌊h⌋]); 輸入無須已排序', async function() {
            let cases = [
                //[xs, median, q25, q75]
                [[4, 1, 3, 2], 2.5, 1.75, 3.25],
                [[1, 2, 3, 4, 5], 3, 2, 4],
                [[10, 20], 15, 12.5, 17.5],
                [[5], 5, 5, 5],
                [[-3, -1, 9], -1, -2, 4],
                [[7, 7, 7, 7], 7, 7, 7],
                [[100, -100, 0, 50, -50, 25], 12.5, -37.5, 43.75],
            ]
            let { kp } = fixedCalc(cases.map((c, i) => ({ period: `p${i}`, len: i + 1, xs: c[0] })))
            let rs = await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true })
            cases.forEach((c, i) => {
                let p = rs[0].periods[i]
                assert.deepStrictEqual([p.median, p.q25, p.q75, p.n], [c[1], c[2], c[3], c[0].length], `案${i}`)
            })
            //各案各自成一期; 單獨攤平(全期)之手算例: 只有一期時攤平 = 該期
            for (let [i, c] of cases.entries()) {
                let { kp: kp1 } = fixedCalc([{ period: 'p', len: 1, xs: c[0] }])
                let r = (await call(dealOf({ avg: 0, std: 1 }), kp1, fresh(), { denyOutput: true }))[0]
                assert.deepStrictEqual([r.median, r.q25, r.q75, r.n], [c[1], c[2], c[3], c[0].length], `攤平案${i}`)
            }
        })

        it('n為0之期(vs為空、或值皆為非有限: NaN、±Infinity): n為0且其餘統計欄皆為null; 該期不影響攤平之統計; 整體皆無有限值時攤平亦n為0且各統計為null', async function() {
            let { kp } = fixedCalc([
                { period: 'e0', len: 1, xs: [] },
                { period: 'nan', len: 2, xs: [NaN, NaN] },
                { period: 'inf', len: 4, xs: [Infinity, -Infinity, NaN, Infinity] },
                { period: 'ok', len: 3, xs: [2, 4, 6] },
            ])
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            let nul = { n: 0, avg: null, std: null, min: null, max: null, median: null, q25: null, q75: null }
            assert.deepStrictEqual(r.periods[0], { period: 'e0', len: 1, ...nul })
            assert.deepStrictEqual(r.periods[1], { period: 'nan', len: 2, ...nul })
            assert.deepStrictEqual(r.periods[2], { period: 'inf', len: 4, ...nul })
            assert.deepStrictEqual([r.periods[3].n, r.periods[3].avg, r.periods[3].median, r.periods[3].q25, r.periods[3].q75, r.periods[3].min, r.periods[3].max], [3, 4, 4, 3, 5, 2, 6])
            assert.deepStrictEqual([r.n, r.avg, r.median, r.q25, r.q75, r.min, r.max], [3, 4, 4, 3, 5, 2, 6])
            //整體皆無有限值(空、NaN、±Infinity各種組合): 回傳列之n為0, 其餘統計(含min與max)皆為null
            let sets = [[{ period: 'e0', len: 1, xs: [] }], [{ period: 'n', len: 1, xs: [NaN] }], [{ period: 'i', len: 1, xs: [Infinity, -Infinity] }], [{ period: 'a', len: 1, xs: [] }, { period: 'b', len: 2, xs: [NaN, Infinity] }]]
            for (let [i, set] of sets.entries()) {
                let { kp: kp0 } = fixedCalc(set)
                let r0 = (await call(dealOf({ avg: 0, std: 1 }), kp0, fresh(), { denyOutput: true }))[0]
                assert.deepStrictEqual([r0.n, r0.avg, r0.std, r0.min, r0.max, r0.median, r0.q25, r0.q75], [0, null, null, null, null, null, null, null], `整體皆無有限值案${i}`)
                assert.deepStrictEqual(r0.periods, set.map((p) => ({ period: p.period, len: p.len, ...nul })), `整體皆無有限值案${i} periods`)
            }
        })

        it('含±Infinity與NaN之期: 該期與攤平之統計(n、avg、std、min、max、median、q25、q75)等於去除非有限值後之統計; 非有限值不計入n', async function() {
            let I = Infinity
            //各值逐筆相異; 去除非有限值後各期之個數為4、2、4、5(含一期無非有限值之對照)
            let raw = [
                { period: 'pA', len: 1, xs: [7, I, 2.5, -I, 11, NaN, -4, I] },
                { period: 'pB', len: 2, xs: [I, 3, 9] },
                { period: 'pC', len: 3, xs: [-I, 1.5, 6, 8.25, 20] },
                { period: 'pD', len: 4, xs: [5, 13, 21, 34, 55] },
            ]
            let fin = raw.map((p) => ({ ...p, xs: p.xs.filter((x) => Number.isFinite(x)) }))
            //前提(§6.2第6點): 只排除NaN之基準與只取有限值之基準之個數不同(且分位數不同), 否則取錯基準測不到
            assert.deepStrictEqual(raw.map((p) => p.xs.filter((x) => !Number.isNaN(x)).length), [7, 3, 5, 5])
            assert.deepStrictEqual(fin.map((p) => p.xs.length), [4, 2, 4, 5])
            let { kp } = fixedCalc(raw)
            let { kp: kpF } = fixedCalc(fin)
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            let rf = (await call(dealOf({ avg: 0, std: 1 }), kpF, fresh(), { denyOutput: true }))[0]
            //等於去除非有限值後之統計(整個回傳列逐欄相同, 含periods)
            assert.deepStrictEqual(r, rf)
            //手算(pA排序後[-4, 2.5, 7, 11]): n 4, avg 4.125, min -4, max 11, median h = 1.5 → 4.75, q25 h = 0.75 → 0.875, q75 h = 2.25 → 8
            let pA = r.periods[0]
            assert.deepStrictEqual([pA.n, pA.avg, pA.min, pA.max, pA.median, pA.q25, pA.q75], [4, 4.125, -4, 11, 4.75, 0.875, 8])
            assertNear(pA.std, Math.sqrt(41.395833333333336), 1e-12)
            //pB: 只剩[3, 9]
            assert.deepStrictEqual([r.periods[1].n, r.periods[1].avg, r.periods[1].min, r.periods[1].max, r.periods[1].median, r.periods[1].q25, r.periods[1].q75], [2, 6, 3, 9, 6, 4.5, 7.5])
            //另寫之暴力計算(各期與攤平)
            let flat = []
            for (let [k, p] of raw.entries()) {
                assertStat(r.periods[k], brute(p.xs), `期別${p.period}`)
                flat.push(...p.xs)
            }
            assertStat({ n: r.n, avg: r.avg, std: r.std, min: r.min, max: r.max, median: r.median, q25: r.q25, q75: r.q75 }, brute(flat), '攤平')
            //回傳列之n為各期之n之和; 有限值皆為真實之有限數(min、max不為±Infinity)
            assert.strictEqual(r.n, r.periods.reduce((s, p) => s + p.n, 0))
            assert.strictEqual(r.n, 15)
            assert.ok(Number.isFinite(r.min) && Number.isFinite(r.max) && Number.isFinite(r.avg) && Number.isFinite(r.std), '回傳列之avg、std、min、max皆為有限數值')
            assert.deepStrictEqual([r.min, r.max], [-4, 55])
        })

        it('含±Infinity之各種排列: 位於最前、最後、連續、各一個或單獨一個有限值時, 皆等於去除非有限值後之統計(單一有限值: n為1, 分位數與min、max皆為該值, std為null)', async function() {
            let I = Infinity
            let cases = [
                [-I, 1, 2, 3], //最前之-Infinity
                [1, 2, 3, I], //最後之Infinity
                [-I, -I, 4, 5, 6, I, I], //兩端連續
                [10, I, 20, -I, 30, I, 40], //交錯
                [-I, 8, I], //單一有限值
                [I, 9], //單一有限值, 另一端
                [-I, 12.5, NaN, I], //單一有限值, 含NaN
            ]
            let { kp } = fixedCalc(cases.map((xs, i) => ({ period: `p${i}`, len: i + 1, xs })))
            let { kp: kpF } = fixedCalc(cases.map((xs, i) => ({ period: `p${i}`, len: i + 1, xs: xs.filter((x) => Number.isFinite(x)) })))
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            let rf = (await call(dealOf({ avg: 0, std: 1 }), kpF, fresh(), { denyOutput: true }))[0]
            assert.deepStrictEqual(r, rf)
            for (let i of [4, 5, 6]) {
                let p = r.periods[i]
                assert.deepStrictEqual([p.n, p.std, p.avg === p.min, p.min === p.max, p.median === p.min, p.q25 === p.min, p.q75 === p.min], [1, null, true, true, true, true, true], `單一有限值案${i}`)
                assert.ok(Number.isFinite(p.min), `單一有限值案${i}之值為有限`)
            }
            //每一期各自單獨呼叫(攤平即該期)亦同
            for (let [i, xs] of cases.entries()) {
                let { kp: kp1 } = fixedCalc([{ period: 'p', len: 1, xs }])
                let { kp: kp1F } = fixedCalc([{ period: 'p', len: 1, xs: xs.filter((x) => Number.isFinite(x)) }])
                let a = (await call(dealOf({ avg: 0, std: 1 }), kp1, fresh(), { denyOutput: true }))[0]
                let b = (await call(dealOf({ avg: 0, std: 1 }), kp1F, fresh(), { denyOutput: true }))[0]
                assert.deepStrictEqual(a, b, `單獨呼叫案${i}`)
            }
        })

        it('正規化本身不變: 非有限值照常逐值寫出(JSON內為null), 只是統計不計入; nm.std極小使有限之原值正規化後溢位為±Infinity者, 亦不計入統計', async function() {
            //(值 - avg) ÷ std, avg 1、std 2: [0, Inf, -Inf, NaN, 2, 4]; JSON內非有限值為null
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [1, Infinity, -Infinity, NaN, 5, 9] }])
            let fd = fresh()
            let r = (await call(dealOf({ avg: 1, std: 2 }), kp, fd))[0]
            assert.deepStrictEqual(readP(fd, 'a'), [0, null, null, null, 2, 4])
            assert.deepStrictEqual([r.periods[0].n, r.periods[0].avg, r.periods[0].min, r.periods[0].max, r.periods[0].median], [3, 2, 0, 4, 2])
            assert.deepStrictEqual([r.n, r.avg, r.min, r.max, r.median, r.q25, r.q75], [3, 2, 0, 4, 2, 1, 3])
            //nm.std極小: 有限之原值除以std溢位為±Infinity(正規化之既有行為), 統計只取其餘之有限值
            let std = 1e-307
            let xs = [1e-300, 2e-300, 20, 3e-300, -50]
            let ys = xs.map((x) => (x - 0) / std)
            assert.deepStrictEqual(ys.map((y) => Number.isFinite(y)), [true, true, false, true, false], '前提: 20與-50正規化後溢位')
            let { kp: kp2 } = fixedCalc([{ period: 'b', len: 1, xs }])
            let fd2 = fresh()
            let r2 = (await call(dealOf({ avg: 0, std }), kp2, fd2))[0]
            assert.deepStrictEqual(readP(fd2, 'b'), ys.map((y) => (Number.isFinite(y) ? y : null)))
            assertStat(r2.periods[0], brute(ys), '溢位之期')
            assert.deepStrictEqual([r2.n, r2.periods[0].n], [3, 3])
            assert.deepStrictEqual([r2.min, r2.max], [Math.min(ys[0], ys[1], ys[3]), Math.max(ys[0], ys[1], ys[3])])
        })

        it('有限資料下回傳列之min與max同既有(取原順序中之極值, 平手時取先出現者: 0與-0之平手保留符號), 不因統計只取有限值而改變', async function() {
            let cases = [
                [[0, -0], 0, 0], //平手: min、max皆取先出現之0
                [[-0, 0], -0, -0], //平手: 皆取先出現之-0
                [[3, 0, -0, 7], 0, 7],
                [[3, -0, 0, 7], -0, 7],
            ]
            for (let [i, c] of cases.entries()) {
                let { kp } = fixedCalc([{ period: 'z', len: 1, xs: c[0] }])
                let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
                assert.ok(Object.is(r.min, c[1]), `案${i} min`)
                assert.ok(Object.is(r.max, c[2]), `案${i} max`)
            }
        })

        it('空序列(n為0)時回傳列之avg、std、min、max皆為null(與新增之分位數及periods內該期之各統計欄一致; min與max原為undefined, 改為null)', async function() {
            let { kp } = fixedCalc([{ period: 'e0', len: 1, xs: [] }, { period: 'nan', len: 2, xs: [NaN] }])
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            assert.strictEqual(r.avg, null)
            assert.strictEqual(r.std, null)
            assert.strictEqual(r.min, null)
            assert.strictEqual(r.max, null)
            assert.strictEqual(r.n, 0)
            assert.ok(Object.prototype.hasOwnProperty.call(r, 'min') && Object.prototype.hasOwnProperty.call(r, 'max'), 'min與max仍為回傳列之鍵')
            assert.strictEqual(r.periods[0].min, null)
            assert.strictEqual(r.periods[1].max, null)
        })

        it('n為1之期: 分位數與中位數皆為該值, std為null(同arrStd)', async function() {
            let { kp } = fixedCalc([{ period: 'one', len: 1, xs: [8] }])
            let r = (await call(dealOf({ avg: 2, std: 3 }), kp, fresh(), { denyOutput: true }))[0]
            assert.deepStrictEqual(r.periods[0], { period: 'one', len: 1, n: 1, avg: 2, std: null, min: 2, max: 2, median: 2, q25: 2, q75: 2 })
        })

        it('NaN不計入n與各統計(同arrAverage與arrStd只取有限數值); 其餘值照計', async function() {
            let { kp } = fixedCalc([{ period: 'm', len: 1, xs: [1, NaN, 3, NaN] }])
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            let p = r.periods[0]
            assert.deepStrictEqual([p.n, p.avg, p.min, p.max, p.median, p.q25, p.q75], [2, 2, 1, 3, 2, 1.5, 2.5])
            assertNear(p.std, Math.SQRT2, 1e-12)
            assert.strictEqual(r.n, 2)
        })

        it('n與avg、std取用之母體相同(有限數值): n等於arrAverage與arrStd所計之個數, 以平均反推 ⇒ 含±Infinity時avg、std仍為有限且與只取有限值者相同', async function() {
            let xs = [4, Infinity, 8, 15, -Infinity, 16, 23, 42, NaN]
            let { kp } = fixedCalc([{ period: 'm', len: 1, xs }])
            let r = (await call(dealOf({ avg: 0, std: 1 }), kp, fresh(), { denyOutput: true }))[0]
            let p = r.periods[0]
            assert.strictEqual(p.n, 6)
            assertNear(p.avg, (4 + 8 + 15 + 16 + 23 + 42) / 6, 1e-12)
            assert.deepStrictEqual([r.n, r.avg, r.std], [p.n, p.avg, p.std])
            assert.ok(Number.isFinite(p.avg) && Number.isFinite(p.std), 'avg與std為有限數值(不因Infinity而異常)')
        })

        //行為改變(第688項): 原案以nm之avg與std為BigInt(0n、1n)使BigInt之值可相減, 驗BigInt不計入統計; nm.avg、nm.std現只收有限數值(typeof為number), BigInt即reject(見D7), 該案不再可能成立而刪除
        //  BigInt不計入統計(同arrAverage與arrStd只取有限數值)由arrFilterByENum之母體限定所保證, 見上〈n與avg、std取用之母體相同〉與〈含±Infinity與NaN之期〉等案

        it('合成資料(各期尺度相差逾100倍、含重尾與0根、1根之期)之periods與攤平之n、median、q25、q75皆等於另寫之暴力計算(含avg、std、min、max), 於未正規化與正規化兩種nm下', async function() {
            let rrs = await synCalc(ARR, 'none', {})
            for (let nm of [{ avg: 0, std: 1 }, { avg: 3, std: 7 }, { avg: -50, std: 0.25, byPeriod: { a: { avg: 3, std: 2 }, c: { avg: 3500, std: 700 }, e: { avg: 9, std: 3 } } }]) {
                let r = (await call([{ method: 'syn', deals: [{ keyOut: 'X', nm }], optMethod: {} }], KP, fresh(), { denyOutput: true }))[0]
                let flat = []
                assert.deepStrictEqual(r.periods.map((p) => [p.period, p.len]), SYN_PERIODS.map((p) => [p.period, p.len]))
                for (let [k, rr] of rrs.entries()) {
                    let own = nm.byPeriod && Object.prototype.hasOwnProperty.call(nm.byPeriod, rr.period) ? nm.byPeriod[rr.period] : nm
                    let xs = rr.vs.map((m) => (m.X - own.avg) / own.std)
                    flat.push(...xs)
                    assertStat(r.periods[k], brute(xs), `期別${rr.period}`)
                }
                let bf = brute(flat)
                assertStat({ n: r.n, avg: r.avg, std: r.std, min: r.min, max: r.max, median: r.median, q25: r.q25, q75: r.q75 }, bf, '攤平')
            }
        })

        it('真實calc(vec, 各期尺度隨根數而異)之periods與攤平之統計等於暴力計算, 且各期尺度相差逾3倍', async function() {
            let arr = genOhlc(600)
            let calcs = { vec: KP.vec }
            let r = (await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'vec', deals: [{ keyOut: 'param', nm: { avg: 0, std: 1 } }], optMethod: {} }], arr, calcs, 'unused', { denyOutput: true, keysIn: ['Close'] }))[0]
            let rrs = await KP.vec(arr, 'Close', {})
            let flat = []
            for (let [k, rr] of rrs.entries()) {
                let xs = rr.vs.map((m) => m.param)
                flat.push(...xs)
                assertStat(r.periods[k], brute(xs), `vec 期別${rr.period}`)
                assert.strictEqual(r.periods[k].len, rr.len)
            }
            assertStat({ n: r.n, avg: r.avg, std: r.std, min: r.min, max: r.max, median: r.median, q25: r.q25, q75: r.q75 }, brute(flat), 'vec 攤平')
            let stds = r.periods.map((p) => p.std)
            assert.ok(Math.max(...stds) / Math.min(...stds) > 3, '前提: 各期尺度須明顯不同')
        })

    })

    describe('D5 往返: 以各期之統計組成byPeriod重跑', function() {

        //byPeriodOf, 取各期之統計(nm = {0,1}、denyOutput)後, 以pick(period統計) 組成byPeriod(只收n至少2且std大於0者)
        let roundTrip = async (methodsFn, kp, arr, pick, optX = {}) => {
            let rs0 = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methodsFn({ avg: 0, std: 1 }), arr, kp, 'unused', { denyOutput: true, ...optX })
            let bps = rs0.map((r) => {
                let bp = {}
                for (let p of r.periods) {
                    if (p.n >= 2 && p.std > 0) {
                        bp[p.period] = pick(p)
                    }
                }
                return bp
            })
            let fd = fresh()
            let rs1 = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methodsFn(null, bps), arr, kp, fd, optX)
            return { rs0, rs1, bps, fd }
        }

        let ms = (nm, bps) => [{ method: 'syn', deals: ['X', 'Y'].map((keyOut, j) => ({ keyOut, nm: nm || { avg: 0, std: 1, byPeriod: bps[j] } })), optMethod: {} }]

        it('平均與標準差: 各期輸出之平均約0、標準差約1(容差1e-9); n不足2之期(0根與1根)不在byPeriod而沿用nm(原值)', async function() {
            let { rs0, rs1, bps, fd } = await roundTrip(ms, KP, ARR, (p) => ({ avg: p.avg, std: p.std }), { keysIn: ['none'] })
            assert.deepStrictEqual(Object.keys(bps[0]), ['a', 'b', 'c'])
            let rrs = await synCalc(ARR, 'none', {})
            for (let [j, keyOut] of ['X', 'Y'].entries()) {
                for (let p of ['a', 'b', 'c']) {
                    let ps = readPs(fd, p, keyOut)
                    let b = brute(ps)
                    assertNear(b.avg, 0, 1e-9, `${keyOut} ${p} 平均`)
                    assertNear(b.std, 1, 1e-9, `${keyOut} ${p} 標準差`)
                    let st1 = rs1[j].periods.find((v) => v.period === p)
                    assertNear(st1.avg, 0, 1e-9, `${keyOut} ${p} 回傳之平均`)
                    assertNear(st1.std, 1, 1e-9, `${keyOut} ${p} 回傳之標準差`)
                }
                //1根之期(e): 沿用nm = {0,1}, 輸出同原值
                assert.deepStrictEqual(readPs(fd, 'e', keyOut), rrs.find((r) => r.period === 'e').vs.map((m) => m[keyOut]))
            }
            assert.ok(rs0.length === 2 && rs1.length === 2)
        })

        it('中位數與四分位距: byPeriod之avg為中位數、std為(q75 − q25) ÷ 1.349 ⇒ 各期輸出之中位數約0、四分位距約1.349', async function() {
            let { fd, rs1 } = await roundTrip(ms, KP, ARR, (p) => ({ avg: p.median, std: (p.q75 - p.q25) / 1.349 }), { keysIn: ['none'] })
            for (let keyOut of ['X', 'Y']) {
                for (let p of ['a', 'b', 'c']) {
                    let ps = readPs(fd, p, keyOut)
                    let b = brute(ps)
                    assertNear(b.median, 0, 1e-9, `${keyOut} ${p} 中位數`)
                    assertNear(b.q75 - b.q25, 1.349, 1e-9, `${keyOut} ${p} 四分位距`)
                }
            }
            for (let st1 of rs1[0].periods.filter((v) => ['a', 'b', 'c'].includes(v.period))) {
                assertNear(st1.median, 0, 1e-9, `回傳之中位數 ${st1.period}`)
                assertNear(st1.q75 - st1.q25, 1.349, 1e-9, `回傳之四分位距 ${st1.period}`)
            }
        })

        it('真實calc(vec): 往返後各期之平均約0、標準差約1; 未依期別時攤平之標準差遠離1(各期尺度不同時)', async function() {
            let arr = genOhlc(600)
            let vecM = (nm, bps) => [{ method: 'vec', deals: [{ keyOut: 'param', nm: nm || { avg: 0, std: 1, byPeriod: bps[0] } }], optMethod: {} }]
            let { rs0, rs1, bps } = await roundTrip(vecM, { vec: KP.vec }, arr, (p) => ({ avg: p.avg, std: p.std }), { keysIn: ['Close'] })
            assert.strictEqual(Object.keys(bps[0]).length, rs0[0].periods.length, '各期皆收入(資料充足)')
            for (let p of rs1[0].periods) {
                assertNear(p.avg, 0, 1e-9, `vec ${p.period} 平均`)
                assertNear(p.std, 1, 1e-9, `vec ${p.period} 標準差`)
            }
            assert.ok(Math.abs(rs0[0].std - 1) > 0.1, '前提: 未依期別時攤平之標準差遠離1(此為依期別各自正規化之動機)')
        })

    })

    describe('D6 檢測之值即使用之值(dspec〈輸入參數之檢測機制〉K4、V11): byPeriod之各鍵與各值於檢核時只讀取一次, 其後正規化只用該快照', function() {

        //flipEntry, { avg, std }之存取器: 第1次讀取回傳first之值, 其後回傳later之值; reads記各自之讀取次數
        let flipEntry = (first, later) => {
            let reads = { avg: 0, std: 0 }
            let e = {}
            Object.defineProperty(e, 'avg', { enumerable: true, get: () => (reads.avg++ === 0 ? first.avg : later.avg) })
            Object.defineProperty(e, 'std', { enumerable: true, get: () => (reads.std++ === 0 ? first.std : later.std) })
            return { e, reads }
        }

        let readK = (fd, keyIn, period) => JSON.parse(fs.readFileSync(`${fd}price_ohlc_${keyIn}_X_fx_${period}.json`, 'utf8')).map((v) => v.param)

        it('值之存取器第1次讀取有效、其後無效 ⇒ 通過檢核且輸出用第1次讀得之值; 兩個keyIn與兩個method共用同一deals之全程, avg與std各只讀取1次', async function() {
            let { e, reads } = flipEntry({ avg: 20, std: 10 }, { avg: 'bad', std: -1 })
            let deals = [{ keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: { a: e } } }]
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let fd = fresh()
            let rs = await call([{ method: 'fx', deals, optMethod: {} }, { method: 'fy', deals, optMethod: {} }], { ...kp, fy: kp.fx }, fd, { keysIn: ['none', 'Open'] }) //以兩個名稱登記同一calc(同名則輸出檔名重複, 見D11)
            assert.strictEqual(rs.length, 4)
            assert.deepStrictEqual(readK(fd, 'none', 'a'), [-1, 0, 1])
            assert.deepStrictEqual(readK(fd, 'Open', 'a'), [-1, 0, 1])
            for (let r of rs) {
                assert.deepStrictEqual([r.periods[0].avg, r.periods[0].median, r.periods[0].min, r.periods[0].max], [0, 0, -1, 1])
            }
            assert.deepStrictEqual(reads, { avg: 1, std: 1 })
        })

        it('值之存取器第1次讀取無效、其後有效 ⇒ 以第1次讀得之值判定而reject固定訊息(夾為空、calc未被呼叫)', async function() {
            let { e, reads } = flipEntry({ avg: NaN, std: 1 }, { avg: 0, std: 1 })
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            await assert.rejects(call(dealOf({ avg: 0, std: 1, byPeriod: { a: e } }), kp, fd), (err) => err.message === MSG)
            assert.deepStrictEqual(fs.readdirSync(fd), [])
            assert.strictEqual(st.calls, 0)
            assert.deepStrictEqual(reads, { avg: 1, std: 1 })
        })

        it('nm.byPeriod本身之存取器第1次讀取為有效之物件、其後為無效之值 ⇒ 輸出用第1次讀得者, 只讀取1次', async function() {
            let reads = 0
            let nm = { avg: 0, std: 1 }
            Object.defineProperty(nm, 'byPeriod', { enumerable: true, get: () => (reads++ === 0 ? { a: { avg: 20, std: 10 } } : 'bad') })
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let fd = fresh()
            await call(dealOf(nm), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [-1, 0, 1])
            assert.strictEqual(reads, 1)
        })

        it('Proxy之byPeriod: 走訪鍵(ownKeys)只1次、各鍵之值只讀取1次(含兩個keyIn之全程)', async function() {
            let ownKeys = 0
            let gets = {}
            let target = { a: { avg: 20, std: 10 }, b: { avg: 2, std: 1 } }
            let proxy = new Proxy(target, {
                ownKeys: (t) => {
                    ownKeys++
                    return Reflect.ownKeys(t)
                },
                get: (t, k) => {
                    gets[String(k)] = (gets[String(k)] || 0) + 1
                    return Reflect.get(t, k)
                },
            })
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }, { period: 'b', len: 2, xs: [1, 2, 3] }])
            let fd = fresh()
            await call(dealOf({ avg: 0, std: 1, byPeriod: proxy }), kp, fd, { keysIn: ['none', 'Open'] })
            assert.deepStrictEqual(readK(fd, 'Open', 'a'), [-1, 0, 1])
            assert.deepStrictEqual(readK(fd, 'Open', 'b'), [-1, 0, 1])
            assert.strictEqual(ownKeys, 1)
            assert.strictEqual(gets.a, 1)
            assert.strictEqual(gets.b, 1)
        })

        it('檢核之後(funAddKeysIn與calc執行時)改動byPeriod(改值、刪鍵、增鍵) ⇒ 輸出仍用檢核時讀得之值: 有鍵之期別不變、未有鍵之期別沿用nm', async function() {
            let bp = { a: { avg: 20, std: 10 }, b: { avg: 2, std: 1 } }
            let mutate = () => {
                bp.a.avg = 1e6
                bp.a.std = -5
                delete bp.b
                bp.c = { avg: 0, std: 100 }
            }
            let { kp: kp0 } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }, { period: 'b', len: 2, xs: [1, 2, 3] }, { period: 'c', len: 3, xs: [7, 8, 9] }])
            let kp = {
                fx: async (...args) => {
                    mutate()
                    return kp0.fx(...args)
                },
            }
            let funAddKeysIn = (v) => {
                mutate()
                return v
            }
            let fd = fresh()
            await call(dealOf({ avg: 0, std: 1, byPeriod: bp }), kp, fd, { funAddKeysIn })
            assert.deepStrictEqual(readP(fd, 'a'), [-1, 0, 1])
            assert.deepStrictEqual(readP(fd, 'b'), [-1, 0, 1])
            assert.deepStrictEqual(readP(fd, 'c'), [7, 8, 9])
        })

    })

    describe('D7 nm.avg與nm.std之檢核(第688項; 先於任何計算與寫檔, 訊息固定; 未給時行為不變)', function() {

        let MSG_AVG = 'invalid deal.nm.avg: must be a finite number'
        let MSG_STD = 'invalid deal.nm.std: must be a finite number greater than 0'

        //revoked, 已撤銷之Proxy(任何讀取皆拋TypeError); 斷言只取訊息與計數, 不檢視此值(§6.3)
        let revoked = () => {
            let { proxy, revoke } = Proxy.revocable({}, {})
            revoke()
            return proxy
        }

        //expectMsg, 斷言以指定之固定訊息reject、輸出夾為空、calc未被呼叫、未以console輸出
        let expectMsg = async (methods, msg, tag, opt = {}) => {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            let err = null
            let n = 0
            let names = ['log', 'warn', 'error', 'info', 'debug']
            let orgs = {}
            names.forEach((k) => {
                orgs[k] = console[k]
                console[k] = () => {
                    n++
                }
            })
            try {
                await call(methods, kp, fd, opt)
            }
            catch (e) {
                err = e
            }
            finally {
                names.forEach((k) => {
                    console[k] = orgs[k]
                })
            }
            assert.ok(err !== null, `${tag} 應reject`)
            assert.ok(err.message === msg, `${tag} 訊息(實際 ${err.message})`)
            assert.deepStrictEqual(fs.readdirSync(fd), [], `${tag} 輸出夾須為空`)
            assert.strictEqual(st.calls, 0, `${tag} calc不得被呼叫`)
            assert.strictEqual(n, 0, `${tag} 不得以console輸出`)
        }

        let BAD_AVG = [
            ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['數字字串', '1'], ['含機敏樣式之字串', 'sk-secret-7q9x'], ['空字串', ''], ['BigInt', 1n],
            ['true', true], ['false', false], ['空陣列', []], ['陣列', [1]], ['物件', {}], ['包裝物件', Object(1)], ['函數', () => 1], ['Symbol', Symbol('s')], ['已撤銷之Proxy', revoked()],
        ]
        BAD_AVG.forEach(([tag, v], i) => {
            it(`nm.avg無效[${i}: ${tag}] ⇒ reject固定訊息、夾為空、calc未被呼叫、不以console輸出`, async function() {
                await expectMsg(dealOf({ avg: v, std: 1 }), MSG_AVG, `avg ${i}`)
                //std未給時亦拒
                await expectMsg(dealOf({ avg: v }), MSG_AVG, `avg ${i} 無std`)
            })
        })

        let BAD_STD = [
            ['0', 0], ['-0', -0], ['負數', -1], ['極小負數', -1e-300], ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity], ['數字字串', '1'], ['含機敏樣式之字串', 'sk-secret-7q9x'], ['空字串', ''], ['BigInt', 1n],
            ['true', true], ['false', false], ['空陣列', []], ['陣列', [1]], ['物件', {}], ['包裝物件', Object(1)], ['函數', () => 1], ['Symbol', Symbol('s')], ['已撤銷之Proxy', revoked()],
        ]
        BAD_STD.forEach(([tag, v], i) => {
            it(`nm.std無效[${i}: ${tag}] ⇒ reject固定訊息、夾為空、calc未被呼叫、不以console輸出`, async function() {
                await expectMsg(dealOf({ avg: 0, std: v }), MSG_STD, `std ${i}`)
                await expectMsg(dealOf({ std: v }), MSG_STD, `std ${i} 無avg`)
            })
        })

        it('同時有多項無效: nm.avg之訊息先於nm.std, nm.std先於nm.byPeriod; nm非物件之訊息先於三者', async function() {
            await expectMsg(dealOf({ avg: 'x', std: 'y', byPeriod: 5 }), MSG_AVG, 'avg先於std與byPeriod')
            await expectMsg(dealOf({ avg: 0, std: 'y', byPeriod: 5 }), MSG_STD, 'std先於byPeriod')
            await expectMsg(dealOf({ avg: 0, std: 1, byPeriod: 5 }), MSG, 'byPeriod')
            await expectMsg(dealOf('x'), 'invalid deal.nm: must be a non-empty object', 'nm非物件')
        })

        it('讀取拋錯之nm.avg、nm.std(存取器、Proxy陷阱) ⇒ 視為無效而reject各自之固定訊息(不洩漏拋出之訊息)', async function() {
            let thrower = () => {
                throw new Error('boom-secret')
            }
            let nmA = { std: 1 }
            Object.defineProperty(nmA, 'avg', { enumerable: true, get: thrower })
            let nmS = { avg: 0 }
            Object.defineProperty(nmS, 'std', { enumerable: true, get: thrower })
            await expectMsg(dealOf(nmA), MSG_AVG, 'avg存取器')
            await expectMsg(dealOf(nmS), MSG_STD, 'std存取器')
            //nm本身為讀取即拋錯之Proxy: 無法判定為非空物件, 同為無效(固定訊息, 不洩漏拋出之訊息)
            let px = new Proxy({ avg: 0, std: 1 }, { get: thrower })
            await expectMsg(dealOf(px), 'invalid deal.nm: must be a non-empty object', 'Proxy get陷阱')
        })

        it('給了而無效之檢核先於任何計算與寫檔: 第1個method有效、第2個method之deal之nm.avg或nm.std無效 ⇒ 第1個method之檔亦不寫出, calc與funAddKeysIn皆未被呼叫', async function() {
            for (let [bad, msg] of [[{ avg: '0', std: 1 }, MSG_AVG], [{ avg: 0, std: 0 }, MSG_STD]]) {
                let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
                let kp2 = { ...kp, fy: kp.fx }
                let adds = 0
                let fd = fresh()
                let methods = [
                    { method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod: {} },
                    { method: 'fy', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }, { keyOut: 'X', nm: bad }], optMethod: {} },
                ]
                let funAddKeysIn = (v) => {
                    adds++
                    return v
                }
                await assert.rejects(call(methods, kp2, fd, { funAddKeysIn }), (e) => e.message === msg)
                assert.deepStrictEqual(fs.readdirSync(fd), [])
                assert.strictEqual(st.calls, 0)
                assert.strictEqual(adds, 0)
            }
        })

        it('deal.keyIn有指定而不在keysIn內者不處理故不檢核nm.avg與nm.std(無效亦不拒); 在keysIn內者照檢核', async function() {
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            let methods = [{ method: 'fx', deals: [{ keyIn: 'other', keyOut: 'X', nm: { avg: '1', std: 0 } }, { keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod: {} }]
            let rs = await call(methods, kp, fd)
            assert.strictEqual(rs.length, 1)
            await expectMsg([{ method: 'fx', deals: [{ keyIn: 'none', keyOut: 'X', nm: { avg: '1', std: 1 } }], optMethod: {} }], MSG_AVG, 'keyIn在keysIn內')
        })

        it('未給(undefined、null、缺鍵)時行為不變: avg預設0、std預設1, 輸出與明給{avg:0,std:1}逐位相同(寫出之檔與回傳列)', async function() {
            let xs = [4, 8, 15, 16, 23, 42, -3.5, 0]
            let run = async (nm) => {
                let { kp } = fixedCalc([{ period: 'a', len: 1, xs }, { period: 'b', len: 2, xs: [...xs].reverse() }])
                let fd = fresh()
                let rs = await call(dealOf(nm), kp, fd)
                return { rs, a: readP(fd, 'a'), b: readP(fd, 'b'), files: fs.readdirSync(fd) }
            }
            let ref = await run({ avg: 0, std: 1 })
            for (let nm of [{ byPeriod: {} }, { avg: undefined, std: undefined }, { avg: null, std: null }, { avg: 0 }, { std: 1 }, { avg: undefined, std: 1 }, { avg: 0, std: null }, { avg: null, std: 1, byPeriod: null }]) {
                assert.deepStrictEqual(await run(nm), ref, JSON.stringify(nm))
            }
        })

        it('合法值逐位不變: 有限數值之avg(含0、-0、負數、極小、極大)與std(大於0之有限數值, 含極小)與以往之 (值 − avg) ÷ std 逐位相同; 只給其一時另一為預設', async function() {
            let xs = [4, 8, 15, 16, 23, 42, -3.5, 0, 1e300, 5e-324]
            for (let [avg, std] of [[50, 10], [-7.25, 0.5], [0, 1e-300], [1e308, 3], [-0, 2], [5e-324, 1e308], [3, 5e-324]]) {
                let { kp } = fixedCalc([{ period: 'a', len: 1, xs }])
                let fd = fresh()
                await call(dealOf({ avg, std }), kp, fd)
                let exp = xs.map((x) => (x - avg) / std)
                let got = readP(fd, 'a')
                //檔案為JSON: 非有限值寫成null、-0寫成0; 其餘逐位相同(期望值經同一JSON往返)
                assert.deepStrictEqual(got, JSON.parse(JSON.stringify(exp)), `avg ${avg} std ${std}`)
            }
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let fd1 = fresh()
            await call(dealOf({ avg: 20 }), kp, fd1)
            assert.deepStrictEqual(readP(fd1, 'a'), [-10, 0, 10])
            let fd2 = fresh()
            await call(dealOf({ std: 10 }), kp, fd2)
            assert.deepStrictEqual(readP(fd2, 'a'), [1, 2, 3])
        })

        it('檢測之值即使用之值(V11): nm.avg、nm.std只讀取一次(存取器第2次讀取回傳他值、檢核後被改動皆不影響使用), 同一deal物件於多個method共用時只讀取一次', async function() {
            let reads = { avg: 0, std: 0 }
            let nm = {}
            Object.defineProperty(nm, 'avg', {
                enumerable: true,
                get() {
                    reads.avg++
                    return reads.avg === 1 ? 20 : 1e9
                },
            })
            Object.defineProperty(nm, 'std', {
                enumerable: true,
                get() {
                    reads.std++
                    return reads.std === 1 ? 10 : -1
                },
            })
            let { kp: kp0 } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let kp = { fx: kp0.fx, fy: kp0.fx }
            let deals = [{ keyOut: 'X', nm }]
            let methods = [{ method: 'fx', deals, optMethod: {} }, { method: 'fy', deals, optMethod: {} }]
            let fd = fresh()
            await call(methods, kp, fd)
            assert.deepStrictEqual(reads, { avg: 1, std: 1 }, '各讀取一次(同一deal物件於兩個method共用)')
            assert.deepStrictEqual(readP(fd, 'a'), [-1, 0, 1])
            //檢核後(funAddKeysIn執行時)改動nm ⇒ 仍用檢核時之值
            let nm2 = { avg: 20, std: 10 }
            let fd2 = fresh()
            let funAddKeysIn = (v) => {
                nm2.avg = 1e9
                nm2.std = 1e-9
                return v
            }
            await call(dealOf(nm2), kp, fd2, { funAddKeysIn })
            assert.deepStrictEqual(readP(fd2, 'a'), [-1, 0, 1])
        })

        it('凍結之nm可用、不改寫呼叫端之輸入', async function() {
            let nm = Object.freeze({ avg: 20, std: 10 })
            let deal = Object.freeze({ keyOut: 'X', nm })
            let methods = Object.freeze([Object.freeze({ method: 'fx', deals: Object.freeze([deal]), optMethod: Object.freeze({}) })])
            let { kp } = fixedCalc([{ period: 'a', len: 1, xs: [10, 20, 30] }])
            let fd = fresh()
            await call(methods, kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [-1, 0, 1])
        })

    })

    describe('D8 檢核失敗之處置: 訊息為固定詞彙(只含位置與期望之種類, 不含輸入值)、不以console輸出輸入(V19、V20、〈診斷輸出與遮罩〉)', function() {

        let SENT = 'SENTINEL-8e3b9d'

        //run, 執行並收集拒絕訊息與console輸出(含各層級)
        let run = async (methods, opt = {}) => {
            let { kp, st } = fixedCalc([{ period: 'a', len: 1, xs: [1, 2, 3] }])
            let fd = fresh()
            let err = null
            let outs = []
            let names = ['log', 'warn', 'error', 'info', 'debug']
            let orgs = {}
            names.forEach((k) => {
                orgs[k] = console[k]
                console[k] = (...a) => {
                    outs.push(a)
                }
            })
            try {
                await call(methods, kp, fd, opt)
            }
            catch (e) {
                err = e
            }
            finally {
                names.forEach((k) => {
                    console[k] = orgs[k]
                })
            }
            return { err, outs, st, files: fs.readdirSync(fd) }
        }

        let ok = { method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1 } }], optMethod: {} }

        let CASES = [
            ['keysIn之元素', [ok], { keysIn: ['none', 5] }, 'invalid opt.keysIn[1]: must be a non-empty string'],
            ['keysIn之元素(字串以外之機敏值)', [ok], { keysIn: [{ k: SENT }] }, 'invalid opt.keysIn[0]: must be a non-empty string'],
            ['methods[i]非物件', [ok, SENT], {}, 'invalid methods[1]: must be a non-empty object'],
            ['methods[i]為null', [ok, null], {}, 'invalid methods[1]: must be a non-empty object'],
            ['method非字串', [{ ...ok, method: { k: SENT } }], {}, 'invalid methods[0].method: must be a non-empty string'],
            ['method不在kp內', [{ ...ok, method: SENT }], {}, 'invalid methods[0].method: must be a key of kp'],
            ['deals非陣列', [{ ...ok, deals: SENT }], {}, 'invalid methods[0].deals: must be a non-empty array'],
            ['deals為空陣列', [{ ...ok, deals: [] }], {}, 'invalid methods[0].deals: must be a non-empty array'],
            ['deal.keyOut非字串', [{ ...ok, deals: [{ keyOut: { k: SENT }, nm: { avg: 0, std: 1 } }] }], {}, 'invalid deal.keyOut: must be a non-empty string'],
            ['deal.nm非物件', [{ ...ok, deals: [{ keyOut: 'X', nm: SENT }] }], {}, 'invalid deal.nm: must be a non-empty object'],
            ['deal.nm為空物件', [{ ...ok, deals: [{ keyOut: 'X', nm: {} }] }], {}, 'invalid deal.nm: must be a non-empty object'],
            ['nm.avg無效', [{ ...ok, deals: [{ keyOut: 'X', nm: { avg: SENT, std: 1 } }] }], {}, 'invalid deal.nm.avg: must be a finite number'],
            ['nm.std無效', [{ ...ok, deals: [{ keyOut: 'X', nm: { avg: 0, std: SENT } }] }], {}, 'invalid deal.nm.std: must be a finite number greater than 0'],
            ['nm.byPeriod無效', [{ ...ok, deals: [{ keyOut: 'X', nm: { avg: 0, std: 1, byPeriod: SENT } }] }], {}, 'invalid deal.nm.byPeriod: must be an object of { avg, std } with a finite avg and a finite std > 0'],
        ]
        CASES.forEach(([tag, methods, opt, msg]) => {
            it(`${tag} ⇒ reject固定訊息(逐字)、不含輸入值、不以console輸出、夾為空、calc未被呼叫`, async function() {
                let r = await run(methods, opt)
                assert.ok(r.err !== null, '應reject')
                assert.ok(r.err.message === msg, `訊息(實際 ${r.err.message})`)
                assert.ok(!r.err.message.includes(SENT), '訊息不含輸入值')
                assert.strictEqual(r.outs.length, 0, '不得以console輸出(含methods、m、kp、deals、deal之傾印)')
                assert.deepStrictEqual(r.files, [])
                assert.strictEqual(r.st.calls, 0)
            })
        })

        it('methods之第1個與第2個以後皆依實際索引(i)定位', async function() {
            let r0 = await run([{ ...ok, method: 5 }, ok])
            assert.strictEqual(r0.err.message, 'invalid methods[0].method: must be a non-empty string')
            let r2 = await run([ok, ok, { ...ok, deals: 'x' }])
            assert.strictEqual(r2.err.message, 'invalid methods[2].deals: must be a non-empty array')
        })

    })

    //namesOf, 夾內之檔名(排序)
    let namesOf = (fd) => fs.readdirSync(fd).sort()

    //rowsOf, 讀某檔之各列
    let rowsOf = (fd, name) => JSON.parse(fs.readFileSync(fd + name, 'utf8'))

    //kpOf, 各method名對應之固定輸出: { 名稱: [{ period, len, vs }] 或 (optMethod) => 該陣列 }; st.calls依序記被呼叫之名稱
    let kpOf = (m) => {
        let st = { calls: [] }
        let kp = {}
        Object.keys(m).forEach((name) => {
            kp[name] = async (arr, keyIn, optMethod) => {
                st.calls.push(name)
                return typeof m[name] === 'function' ? m[name](optMethod) : m[name]
            }
        })
        return { kp, st }
    }

    let NM = { avg: 0, std: 1 }

    //blk, 一期之結果, 各列為{ time, [key]: x }
    let blk = (period, xs, key = 'X') => ({ period, len: 1, vs: xs.map((x, i) => ({ time: `t${i}`, [key]: x })) })

    describe('D9 缺值不當成0: 該列保留而param為null, 不計入統計', function() {

        //100與110之平均105、樣本標準差sqrt(50); 缺值若當成0則平均70
        for (let [tag, bad] of [
            ['null', null], ['undefined', undefined], ['空字串', ''], ['空白', '  '], ['文字', 'abc'], ['NaN', NaN], ['Infinity', Infinity], ['布林', true], ['十六進位寫法', '0x10'], ['下溢寫法', '1e-400'], ['BigInt', 10n], ['陣列', [5]], ['包裝物件', Object(5)],
        ]) {
            it(`缺值為${tag}: 正規化後為[(100-avg)/std, null, (110-avg)/std], 統計只取兩筆有效值`, async function() {
                let { kp } = kpOf({ fx: [blk('a', [100, bad, 110])] })
                let fd = fresh()
                let rs = await call(dealOf(NM), kp, fd)
                assert.deepStrictEqual(readP(fd, 'a'), [100, null, 110])
                assert.strictEqual(rs[0].n, 2)
                assert.strictEqual(rs[0].avg, 105)
                assertNear(rs[0].std, Math.sqrt(50), 1e-12, '標準差')
                assert.deepStrictEqual([rs[0].min, rs[0].max, rs[0].median], [100, 110, 105])
                assert.deepStrictEqual([rs[0].periods[0].n, rs[0].periods[0].avg], [2, 105])
                let fd2 = fresh()
                await call(dealOf({ avg: 100, std: 10, byPeriod: null }), kp, fd2)
                assert.deepStrictEqual(readP(fd2, 'a'), [0, null, 1], '有常數時缺值亦為null, 不為(0-avg)/std')
            })
        }

        it('只有部分列沒有該鍵者亦為缺值; 依期別之常數下相同', async function() {
            let b = blk('a', [100, 0, 110])
            delete b.vs[1].X
            let { kp } = kpOf({ fx: [b, blk('b', [null, 7])] })
            let fd = fresh()
            let rs = await call(dealOf({ avg: 0, std: 1, byPeriod: { a: { avg: 100, std: 5 } } }), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [0, null, 2])
            assert.deepStrictEqual(readP(fd, 'b'), [null, 7])
            assert.deepStrictEqual(rs[0].periods.map((p) => [p.period, p.len, p.n]), [['a', 1, 2], ['b', 1, 1]])
            assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_none_X_fx_a.json').map((v) => v.time), ['t0', 't1', 't2'], '缺值之列保留其time')
        })

        it('0與負值為有效值照常計入; 數字字串轉為數值', async function() {
            let { kp } = kpOf({ fx: [blk('a', [0, '103', ' 103 ', '1.03e2', 103, -5])] })
            let fd = fresh()
            let rs = await call(dealOf({ avg: 3, std: 2 }), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [-1.5, 50, 50, 50, 50, -4])
            assert.strictEqual(rs[0].n, 6)
        })

        it('全部列皆為缺值而該鍵存在: 不拒, 整欄為null, n為0而其餘統計為null', async function() {
            let { kp } = kpOf({ fx: [blk('a', [null, null])] })
            let fd = fresh()
            let rs = await call(dealOf(NM), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [null, null])
            assert.deepStrictEqual([rs[0].n, rs[0].avg, rs[0].std, rs[0].min, rs[0].max], [0, null, null, null, null])
        })

        it('經calcOrig之實際路徑: K線列之欄位有缺值時, 統計與先剔除該些列者相同, 有效列之輸出亦相同', async function() {
            let arr = genOhlc(60)
            let bads = { 0: null, 7: '', 20: undefined, 33: 'x', 59: NaN }
            let holed = arr.map((v, i) => (i in bads ? { ...v, Close: bads[i] } : v))
            delete holed[20].Close
            let kept = arr.filter((v, i) => !(i in bads))
            let nm = { avg: 90, std: 7 }
            let run = async (rows) => {
                let fd = fresh()
                let rs = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'orig', deals: [{ keyOut: 'param', nm }] }], rows, { orig: calcOrig }, fd, { keysIn: ['Close'] })
                return { rs, rows: rowsOf(fd, 'price_ohlc_Close_param_orig_none.json') }
            }
            let a = await run(holed)
            let b = await run(kept)
            assert.deepStrictEqual(a.rs, b.rs)
            assert.strictEqual(a.rows.length, 60)
            assert.deepStrictEqual(a.rows.filter((v) => v.param !== null), b.rows)
            assert.deepStrictEqual(a.rows.map((v, i) => (v.param === null ? i : -1)).filter((i) => i >= 0), [0, 7, 20, 33, 59])
        })

    })

    describe('D10 deal.keyOut須為計算結果列之鍵', function() {

        let msg = (i, j) => `invalid methods[${i}].deals[${j}].keyOut: must be a key of the rows returned by the method`

        for (let denyOutput of [false, true]) {
            it(`拼錯之keyOut ⇒ reject固定訊息(不含輸入值)且夾為空(denyOutput為${denyOutput})`, async function() {
                let { kp, st } = kpOf({ fx: [blk('a', [1, 2]), blk('b', [3])] })
                let fd = fresh()
                await assert.rejects(call([{ method: 'fx', deals: [{ keyOut: 'Xtypo', nm: NM }] }], kp, fd, { denyOutput }), { message: msg(0, 0) })
                assert.deepStrictEqual(namesOf(fd), [])
                assert.deepStrictEqual(st.calls, ['fx'])
            })
        }

        it('同一method之第2個以後之deal拼錯: 該次calc之任何檔皆未寫出(含先列之有效deal); 索引為原deals之索引(不處理之deal亦佔位)', async function() {
            let { kp } = kpOf({ fx: [blk('a', [1, 2])] })
            let fd = fresh()
            let deals = [{ keyIn: 'Open', keyOut: 'nope', nm: NM }, { keyOut: 'X', nm: NM }, { keyOut: 'X2', nm: NM }]
            await assert.rejects(call([{ method: 'fx', deals }], kp, fd), { message: msg(0, 2) })
            assert.deepStrictEqual(namesOf(fd), [])
            await assert.rejects(call([{ method: 'fx', deals: [{ keyOut: 'x', nm: NM }] }], kp, fd), { message: msg(0, 0) }, '鍵名分大小寫')
        })

        it('後列之method拼錯: 索引為該method者; 先前之calc已寫出之檔保留', async function() {
            let { kp, st } = kpOf({ fx: [blk('a', [1, 2])], fy: [blk('a', [5, 6], 'Y')], fz: [blk('a', [7])] })
            let fd = fresh()
            await assert.rejects(call(['fx', 'fy', 'fz'].map((method) => ({ method, deals: [{ keyOut: 'X', nm: NM }] })), kp, fd), { message: msg(1, 0) })
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_a.json'])
            assert.deepStrictEqual(st.calls, ['fx', 'fy'], '其後之calc不再呼叫')
        })

        it('只有部分列沒有該鍵者不拒: 真實calc(ema)之ratio於各期第0列缺, 該列為null', async function() {
            let fd = fresh()
            let rs = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'ema', deals: [{ keyOut: 'ratio', nm: NM }] }], genOhlc(300), { ema: calcEma }, fd, { keysIn: ['Close'] })
            assert.ok(rs[0].periods.length > 0)
            for (let p of rs[0].periods) {
                let ps = rowsOf(fd, `price_ohlc_Close_ratio_ema_${p.period}.json`).map((v) => v.param)
                assert.strictEqual(ps[0], null, `${p.period} 第0列`)
                assert.strictEqual(ps.filter((x) => x === null).length, 1, `${p.period} 只第0列為缺值`)
                assert.strictEqual(p.n, ps.length - 1)
            }
        })

        it('末期無列(資料筆數少於最長之期)而其餘期有列者不拒: 真實calc(ema)取ratio, 100筆不足以計算30day', async function() {
            let fd = fresh()
            let arr = genOhlc(100)
            let rrs = await calcEma(arr, 'Close')
            assert.ok(rrs[0].vs.length > 1 && rrs[rrs.length - 1].vs.length === 0, '前提: 首期有多列而末期無列')
            let rs = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'ema', deals: [{ keyOut: 'ratio', nm: NM }] }], arr, { ema: calcEma }, fd, { keysIn: ['Close'] })
            assert.deepStrictEqual(rs[0].periods.map((p) => p.n), rrs.map((v) => Math.max(0, v.vs.length - 1)))
            assert.strictEqual(namesOf(fd).length, rrs.length)
        })

        it('只判會處理該keyIn之deal: 結果列之鍵隨keyIn而異時, 各指定其keyIn之兩個deal皆不拒', async function() {
            let kp = { fx: async (arr, keyIn) => [blk('a', [1, 2], `X${keyIn}`)] }
            let deals = [{ keyIn: 'Open', keyOut: 'XOpen', nm: NM }, { keyIn: 'Close', keyOut: 'XClose', nm: NM }]
            let fd = fresh()
            let rs = await call([{ method: 'fx', deals }], kp, fd, { keysIn: ['Open', 'Close'] })
            assert.deepStrictEqual(rs.map((r) => [r.keyIn, r.keyOut, r.n]), [['Open', 'XOpen', 2], ['Close', 'XClose', 2]])
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_Close_XClose_fx_a.json', 'price_ohlc_Open_XOpen_fx_a.json'])
            await assert.rejects(call([{ method: 'fx', deals: [{ keyOut: 'XOpen', nm: NM }] }], kp, fresh(), { keysIn: ['Open', 'Close'] }), { message: msg(0, 0) }, '對照: 不指定keyIn者於Close即無該鍵')
        })

        it('只有某一期之列有該鍵者亦不拒', async function() {
            let { kp } = kpOf({ fx: [blk('a', [1], 'Y'), blk('b', [2, 3])] })
            let fd = fresh()
            let rs = await call(dealOf(NM), kp, fd)
            assert.deepStrictEqual(readP(fd, 'a'), [null])
            assert.deepStrictEqual(readP(fd, 'b'), [2, 3])
            assert.strictEqual(rs[0].n, 2)
        })

        it('各期皆至多1列者(資料筆數恰等於視窗長度)無從判定, 不拒: 真實calc(ema)取ratio, 寫出該列為null(正確之鍵不得當成拼錯)', async function() {
            let fd = fresh()
            let arr = genOhlc(6)
            let rrs = await calcEma(arr, 'Close')
            assert.ok(rrs.every((v) => v.vs.length <= 1) && rrs.some((v) => v.vs.length === 1), '前提: 各期至多1列而至少一期有1列')
            assert.ok(rrs.every((v) => v.vs.every((m) => !('ratio' in m))), '前提: 該列沒有ratio')
            let rs = await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'ema', deals: [{ keyOut: 'param', nm: NM }, { keyOut: 'ratio', nm: NM }] }], arr, { ema: calcEma }, fd, { keysIn: ['Close'] })
            assert.deepStrictEqual(rs.map((r) => [r.keyOut, r.n]), [['param', 1], ['ratio', 0]])
            let p = rrs.find((v) => v.vs.length === 1)
            assert.deepStrictEqual(rowsOf(fd, `price_ohlc_Close_ratio_ema_${p.period}.json`), [{ time: arr[5].time, param: null }])
        })

        for (let key of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
            it(`keyOut為${key}而結果列只由Object.prototype繼承者視為沒有該鍵 ⇒ reject且不寫檔(含denyOutput); 列有自己之該鍵者照常寫出`, async function() {
                for (let denyOutput of [false, true]) {
                    let { kp } = kpOf({ fx: [blk('a', [1, 2])] })
                    let fd = fresh()
                    await assert.rejects(call([{ method: 'fx', deals: [{ keyOut: key, nm: NM }] }], kp, fd, { denyOutput }), { message: msg(0, 0) })
                    assert.deepStrictEqual(namesOf(fd), [])
                }
                let { kp } = kpOf({ fx: [blk('a', [1, 2], key)] })
                let fd = fresh()
                let rs = await call([{ method: 'fx', deals: [{ keyOut: key, nm: NM }] }], kp, fd)
                assert.strictEqual(rs[0].n, 2)
                assert.deepStrictEqual(rowsOf(fd, `price_ohlc_none_${key}_fx_a.json`).map((v) => v.param), [1, 2])
            })
        }

        it('結果列為類別實例或無原型物件者: 以存取器(含名稱與Object.prototype成員相同者)、自有鍵提供之欄位照舊可用; 類別之constructor與方法不是欄位', async function() {
            class Row {

                constructor(i) {
                    this.time = `t${i}`
                    this.own = i
                }

                get acc() {
                    return this.own + 10
                }

                get valueOf() {
                    return this.own + 20
                }

                toString() {
                    return 'row'
                }

            }
            let bare = (i) => Object.assign(Object.create(null), { time: `t${i}`, own: i, toString: i + 30 })
            let { kp } = kpOf({ fx: [{ period: 'a', len: 1, vs: [new Row(1), new Row(2)] }], fy: [{ period: 'a', len: 1, vs: [bare(1), bare(2)] }] })
            for (let [method, keyOut, exp] of [['fx', 'own', [1, 2]], ['fx', 'acc', [11, 12]], ['fx', 'valueOf', [21, 22]], ['fy', 'own', [1, 2]], ['fy', 'toString', [31, 32]]]) {
                let fd = fresh()
                await call([{ method, deals: [{ keyOut, nm: NM }] }], kp, fd)
                assert.deepStrictEqual(rowsOf(fd, `price_ohlc_none_${keyOut}_${method}_a.json`).map((v) => v.param), exp, `${method} ${keyOut}`)
            }
            for (let [method, keyOut] of [['fx', 'constructor'], ['fx', 'toString'], ['fx', 'nope'], ['fy', 'constructor']]) {
                await assert.rejects(call([{ method, deals: [{ keyOut, nm: NM }] }], kp, fresh()), { message: msg(0, 0) }, `${method} ${keyOut}`)
            }
            //自有之鍵而其值為函數者: 有該鍵而值為缺值, 不拒
            let fn = kpOf({ fx: [{ period: 'a', len: 1, vs: [1, 2].map((i) => ({ time: `t${i}`, toString: () => `${i}` })) }] })
            assert.strictEqual((await call([{ method: 'fx', deals: [{ keyOut: 'toString', nm: NM }] }], fn.kp, fresh()))[0].n, 0)
        })

        it('任一期有2列以上即可判定: 其餘期為0列或1列者照常檢出拼錯', async function() {
            let { kp } = kpOf({ fx: [blk('a', []), blk('b', [1]), blk('c', [1, 2])] })
            let fd = fresh()
            await assert.rejects(call([{ method: 'fx', deals: [{ keyOut: 'nope', nm: NM }] }], kp, fd), { message: msg(0, 0) })
            assert.deepStrictEqual(namesOf(fd), [])
        })

        it('各期皆無列者(資料筆數不足)無從判定, 不拒; 沒有任何期者亦同', async function() {
            let { kp } = kpOf({ fx: [blk('a', []), blk('b', [])], fy: [] })
            let fd = fresh()
            let rs = await call([{ method: 'fx', deals: [{ keyOut: 'X', nm: NM }] }, { method: 'fy', deals: [{ keyOut: 'X', nm: NM }] }], kp, fd)
            assert.deepStrictEqual(rs.map((r) => r.n), [0, 0])
            assert.deepStrictEqual(readP(fd, 'a'), [])
        })

    })

    describe('D11 輸出檔名不得重複', function() {

        let msg = (i, j) => `invalid methods[${i}].deals[${j}]: must have a unique output file name (case-insensitive)`
        let one = (method, extra = {}, om = undefined) => ({ method, deals: [{ keyOut: 'X', nm: NM, ...extra }], ...(om === undefined ? {} : { optMethod: om }) })

        //early, 斷言於計算前即拒: calc與opt.funAddKeysIn皆未被呼叫、夾為空
        let early = async (methods, m, exp, opt = {}) => {
            let { kp, st } = kpOf(m)
            let fd = fresh()
            let nAdd = 0
            await assert.rejects(call(methods, kp, fd, {
                funAddKeysIn: (v) => {
                    nAdd++
                    return v
                },
                ...opt,
            }), { message: exp })
            assert.deepStrictEqual(st.calls, [], 'calc未被呼叫')
            assert.strictEqual(nAdd, 0, 'funAddKeysIn未被呼叫')
            assert.deepStrictEqual(namesOf(fd), [])
        }

        it('重複者之比對對象不只最先之來源: 第3個只與第2個確知重複者亦檢出(只與不相鄰之來源重複者另見期別標籤依序為a、b、a之案); 訊息之索引為所給之deals者, 不是本keyIn所處理者', async function() {
            let nCalc = 0
            let f = async (arr, keyIn, om) => {
                nCalc++
                return [{ period: `p${om.z}`, len: 1, vs: [{ time: 't0', X: 1 }] }]
            }
            let fd = fresh()
            await assert.rejects(call([1, 2, 2].map((z) => one('f', {}, { z })), { f }, fd), { message: msg(2, 0) }) //第3個只與第2個確知重複
            await assert.rejects(call([{ method: 'f', deals: [{ keyIn: 'zz', keyOut: 'Q', nm: NM }, { keyOut: 'X', nm: NM }, { keyOut: 'X', nm: NM }], optMethod: { z: 1 } }], { f }, fd), { message: msg(0, 2) })
            assert.strictEqual(nCalc, 0, 'calc未被呼叫')
            assert.deepStrictEqual(namesOf(fd), [])
        })

        //earlyReal, 同early而kp為真實之calc函式: 以opt.funAddKeysIn未被呼叫(先於任何calc)與夾為空判定
        let earlyReal = async (methods, kp, exp, opt = {}) => {
            let fd = fresh()
            let nAdd = 0
            await assert.rejects(dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methods, genOhlc(60), kp, fd, {
                keysIn: ['Close'],
                funAddKeysIn: (v) => {
                    nAdd++
                    return v
                },
                ...opt,
            }), { message: exp })
            assert.strictEqual(nAdd, 0, 'funAddKeysIn未被呼叫')
            assert.deepStrictEqual(namesOf(fd), [])
        }

        //real, 真實calc之method設定(keyOut為param)
        let real = (method, optMethod = undefined, keyOut = 'param') => ({ method, deals: [{ keyOut, nm: NM }], ...(optMethod === undefined ? {} : { optMethod }) })

        it('同一method列兩次而keyIn、keyOut與optMethod相同 ⇒ 計算前reject, 索引為後出現者', async function() {
            await early([one('fx'), one('fy'), one('fx', { nm: { avg: 1, std: 2 } })], { fx: [blk('a', [1])], fy: [blk('a', [2])] }, msg(2, 0))
            await early([one('fx', {}, {}), one('fx')], { fx: [blk('a', [1])] }, msg(1, 0))
            await early([one('fx', {}, { mult: 3, kp: { a: 6 } }), one('fx', {}, { kp: { a: 6 }, mult: 3 })], { fx: [blk('a', [1])] }, msg(1, 0))
        })

        it('optMethod為null者與未給、{}相同: 任兩者組合皆於計算前reject', async function() {
            for (let [omA, omB] of [[null, undefined], [undefined, null], [null, {}], [{}, null], [null, null]]) {
                await early([{ ...one('fx'), optMethod: omA }, { ...one('fx'), optMethod: omB }], { fx: [blk('a', [1])] }, msg(1, 0))
            }
            await earlyReal([{ ...real('ma'), optMethod: null }, real('ma', { norm: true })], { ma: calcMa }, msg(1, 0))
        })

        it('同一函式以只差大小寫之名稱登記者, 判定依函式本身: optMethod相同 ⇒ 計算前reject', async function() {
            let n = 0
            let fn = async () => {
                n++
                return [blk('a', [1])]
            }
            await assert.rejects(call([one('fx'), one('FX')], { fx: fn, FX: fn }, fresh()), { message: msg(1, 0) })
            assert.strictEqual(n, 0)
        })

        it('同一deals內兩個deal之keyIn與keyOut相同 ⇒ 計算前reject; 一個指定keyIn而另一個不指定者亦重複', async function() {
            await early([{ method: 'fx', deals: [{ keyOut: 'Y', nm: NM }, { keyOut: 'X', nm: NM }, { keyOut: 'X', nm: { avg: 5, std: 1 } }] }], { fx: [blk('a', [1])] }, msg(0, 2))
            await early([{ method: 'fx', deals: [{ keyOut: 'X', nm: NM }, { keyIn: 'none', keyOut: 'X', nm: NM }] }], { fx: [blk('a', [1])] }, msg(0, 1))
        })

        it('只差大小寫者亦重複(method名、keyOut; 本套件calc之期別標籤與keyIn無關, 故keysIn之元素亦然)', async function() {
            await earlyReal([real('ma'), real('MA')], { ma: calcMa, MA: calcEma }, msg(1, 0))
            await early([{ method: 'fx', deals: [{ keyOut: 'X', nm: NM }, { keyOut: 'x', nm: NM }] }], { fx: [blk('a', [1])] }, msg(0, 1))
            await earlyReal([real('ma')], { ma: calcMa }, msg(0, 0), { keysIn: ['Close', 'close'] })
        })

        it('各段以底線相接後相同者亦重複: keyOut與method相接後相同之同一函式; 本套件之calc而keyIn與keyOut相接後相同(keyIn為a_b、keyOut為c 與 keyIn為a、keyOut為b_c)', async function() {
            let n = 0
            let fn = async () => {
                n++
                return [blk('a', [1])]
            }
            await assert.rejects(call([one('b_f'), one('f', { keyOut: 'X_b' })], { b_f: fn, f: fn }, fresh()), { message: msg(1, 0) })
            assert.strictEqual(n, 0)
            await earlyReal([{ method: 'ma', deals: [{ keyIn: 'a_b', keyOut: 'c', nm: NM }, { keyIn: 'a', keyOut: 'b_c', nm: NM }] }], { ma: calcMa }, msg(0, 0), { keysIn: ['a', 'a_b'] })
        })

        //byKeyIn, 同一自訂函式而keyIn不同、期別以外各段相同之兩種設定: keysIn之元素只差大小寫; keyIn與keyOut以底線相接後相同(各為[說明, deals, keysIn, 兩檔不含期別之名稱(依keysIn之次序)])
        let byKeyIn = [
            ['keysIn之元素只差大小寫', [{ keyOut: 'X', nm: NM }], ['net', 'NET'], ['price_ohlc_net_X_f', 'price_ohlc_NET_X_f']],
            ['keyIn與keyOut以底線相接後相同', [{ keyIn: 'a_b', keyOut: 'c', nm: NM }, { keyIn: 'a', keyOut: 'b_c', nm: NM }], ['a_b', 'a'], ['price_ohlc_a_b_c_f', 'price_ohlc_a_b_c_f']],
        ]
        //rowsKeyIn, 兩種設定所需之全部輸出鍵, 值依keyIn而異
        let rowsKeyIn = (keyIn) => [0, 1].map((i) => {
            let x = (['net', 'a_b'].includes(keyIn) ? 10 : 20) + i
            return { time: `t${i}`, X: x, c: x, b_c: x }
        })
        for (let [tag, deals, keysIn, names] of byKeyIn) {
            it(`自訂函式之期別可由keyIn決定, 同一函式而keyIn不同者不於計算前判為重複(${tag}): 期別不同即各寫各檔`, async function() {
                let f = async (arr, keyIn) => [{ period: keyIn === keysIn[0] ? 'day' : 'week', len: 1, vs: rowsKeyIn(keyIn) }]
                let fd = fresh()
                let rs = await call([{ method: 'f', deals }], { f }, fd, { keysIn })
                assert.deepStrictEqual(rs.map((r) => r.keyIn), keysIn)
                assert.deepStrictEqual(namesOf(fd), [`${names[0]}_day.json`, `${names[1]}_week.json`].sort())
                assert.deepStrictEqual(rowsOf(fd, `${names[0]}_day.json`).map((v) => v.param), [10, 11])
                assert.deepStrictEqual(rowsOf(fd, `${names[1]}_week.json`).map((v) => v.param), [20, 21])
            })

            it(`同上而期別相同者(${tag}) ⇒ 計算後以實際檔名判定而reject, 先寫出之檔不變`, async function() {
                let calls = []
                let f = async (arr, keyIn) => {
                    calls.push(keyIn)
                    return [{ period: 'day', len: 1, vs: rowsKeyIn(keyIn) }]
                }
                let fd = fresh()
                await assert.rejects(call([{ method: 'f', deals }], { f }, fd, { keysIn }), { message: msg(0, deals.length - 1) })
                assert.deepStrictEqual(calls, keysIn, '兩次計算皆已進行')
                assert.deepStrictEqual(namesOf(fd), [`${names[0]}_day.json`])
                assert.deepStrictEqual(rowsOf(fd, `${names[0]}_day.json`).map((v) => v.param), [10, 11], '先寫出之檔未被蓋掉')
            })
        }

        it('皆為本套件之calc而期別標籤有交集(不分大小寫)者 ⇒ 計算前reject: 兩者皆給optMethod.kp、只有一方給、皆未給而其他選項不同、標籤為固定者(orig)、不同之calc', async function() {
            await earlyReal([real('ma', { kp: { a: 6, b: 12 } }), real('ma', { kp: { c: 3, B: 24 } })], { ma: calcMa }, msg(1, 0))
            await earlyReal([real('ma'), real('ma', { kp: { '2DAY': 3 } })], { ma: calcMa }, msg(1, 0))
            await earlyReal([real('ma', { kp: { 'z': 3, '30day': 5 } }), real('ma')], { ma: calcMa }, msg(1, 0))
            await earlyReal([real('ma'), real('ma', { norm: true })], { ma: calcMa }, msg(1, 0))
            await earlyReal([real('orig'), real('orig', { x: 1 })], { orig: calcOrig }, msg(1, 0))
            await earlyReal([real('vec'), real('b_vec', undefined, 'p'), real('vec', { norm: true }, 'p_b')], { vec: calcVec, b_vec: calcEma }, msg(2, 0))
        })

        it('與先前之每一個比對, 不只最近一個: 三個同method之期別標籤依序為a、b、a ⇒ 計算前reject第3個', async function() {
            await earlyReal([real('ma', { kp: { a: 6 } }), real('ma', { kp: { b: 12 } }), real('ma', { kp: { a: 24 } })], { ma: calcMa }, msg(2, 0))
        })

        it('自訂函式之期別無從於計算前得知(optMethod不相等者): 於計算後以實際檔名判定, 重複者先寫出之檔不變', async function() {
            for (let [methods, m] of [
                [[one('fx'), one('FX')], { fx: [blk('a', [1])], FX: [blk('A', [2]), blk('b', [3])] }],
                [[one('fx', {}, { kp: { a: 6, b: 12 } }), one('fx', {}, { kp: { c: 3, B: 24 } })], { fx: (om) => (om.kp.a ? [blk('a', [1])] : [blk('c', [2]), blk('A', [3])]) }],
                [[one('fx', {}, {}), one('fx', {}, { mult: 3 })], { fx: (om) => [blk('a', [om.mult || 1])] }],
            ]) {
                let { kp, st } = kpOf(m)
                let fd = fresh()
                await assert.rejects(call(methods, kp, fd), { message: msg(1, 0) })
                assert.strictEqual(st.calls.length, 2)
                assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_a.json'], '第2次calc之任何檔皆未寫出')
                assert.deepStrictEqual(readP(fd, 'a'), [1])
            }
        })

        it('自訂函式以kp以外之選項決定期別者可列多次: 期別不同即各寫各檔', async function() {
            let calcTh = async (arr, keyIn, om) => [blk(`${om.th}pct`, [om.th, om.th * 2], 'hit')]
            let th = (n) => ({ method: 'th', optMethod: { th: n }, deals: [{ keyOut: 'hit', nm: NM }] })
            let fd = fresh()
            let rs = await call([th(1), th(2)], { th: calcTh }, fd)
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_hit_th_1pct.json', 'price_ohlc_none_hit_th_2pct.json'])
            assert.deepStrictEqual([rowsOf(fd, 'price_ohlc_none_hit_th_1pct.json').map((v) => v.param), rowsOf(fd, 'price_ohlc_none_hit_th_2pct.json').map((v) => v.param)], [[1, 2], [2, 4]])
            assert.strictEqual(rs.length, 2)
        })

        it('不同函式之名稱段相接後相同(keyOut為a_b、method為c 與 keyOut為a、method為b_c)而期別不同者可用', async function() {
            let { kp } = kpOf({ c: [blk('p1', [1], 'a_b')], b_c: [blk('p2', [2], 'a')] })
            let fd = fresh()
            await call([{ method: 'c', deals: [{ keyOut: 'a_b', nm: NM }] }, { method: 'b_c', deals: [{ keyOut: 'a', nm: NM }] }], kp, fd)
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_a_b_c_p1.json', 'price_ohlc_none_a_b_c_p2.json'])
        })

        it('一方為本套件之calc而另一方為自訂函式者無從得知 ⇒ 不於計算前拒: 期別不同即可用, 相同於計算後reject', async function() {
            let custom = (period) => async () => [blk(period, [1, 2], 'param')]
            let arr = genOhlc(20)
            let run = (kp, fd) => dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [real('ma', { kp: { p3: 3 } }), real('MA')], arr, kp, fd, { keysIn: ['Close'] })
            let fd = fresh()
            await run({ ma: calcMa, MA: custom('q') }, fd)
            assert.strictEqual(namesOf(fd).length, 2)
            let fd2 = fresh()
            await assert.rejects(run({ ma: calcMa, MA: custom('P3') }, fd2), { message: msg(1, 0) })
            assert.deepStrictEqual(namesOf(fd2), ['price_ohlc_Close_param_ma_p3.json'])
        })

        it('比對optMethod時讀取拋錯、或本套件之calc不接受其optMethod者無從得知 ⇒ 不於計算前判為重複, 由計算處置', async function() {
            let nRead = 0
            let bad = (th) => ({
                get note() { //排在th之前: 深層比對遇到相異之值即結束
                    nRead++
                    throw new Error('SECRET')
                },
                th,
            })
            let { kp } = kpOf({ fx: (om) => [blk(`p${om.th}`, [om.th])] })
            let fd = fresh()
            await call([one('fx', {}, bad(1)), one('fx', {}, bad(2))], kp, fd)
            assert.ok(nRead > 0, '前提: 比對時讀到拋錯之存取器')
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_p1.json', 'price_ohlc_none_X_fx_p2.json'])
            let fd2 = fresh()
            await assert.rejects(dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [real('ma', { kp: { a: 0 } }), real('ma', { kp: { b: 6 } })], genOhlc(20), { ma: calcMa }, fd2, { keysIn: ['Close'] }), { message: 'invalid opt.kp: must be an object of positive integers' })
            assert.deepStrictEqual(namesOf(fd2), [])
        })

        it('內建calc之清單等於套件匯出之全部calc*, 且各calc皆可於計算前取得期別標籤(與以有效資料計算者相同)', async function() {
            let names = Object.keys(wdt).filter((k) => /^calc[A-Z]/.test(k))
            assert.strictEqual(names.length, 31)
            assert.deepStrictEqual([...BUILTIN_CALCS].map((f) => names.find((k) => wdt[k] === f)).sort(), names.sort())
            assert.deepStrictEqual([...KEY_CALCS], [calcOrig, calcMa, calcEma, calcVec])
            let arr = genOhlc(60)
            for (let k of names) {
                assert.deepStrictEqual(await calcLabels(wdt[k], {}), (await wdt[k](arr, 'Close', {})).map((v) => v.period), k)
            }
            assert.deepStrictEqual(await calcLabels(calcMa, { intervalSec: 86400 }), (await calcMa(arr, 'Close', { intervalSec: 86400 })).map((v) => v.period))
            assert.strictEqual(await calcLabels(async () => [{ period: 'a' }], {}), null, '自訂函式')
            assert.strictEqual(await calcLabels(calcMa, { kp: { a: 0 } }), null, '不接受之optMethod')
        })

        it('同一次calc之結果內兩期之標籤相同(只差大小寫、1與字串1、完全相同) ⇒ 寫出該次calc之任何檔前reject; denyOutput為true時不檢核', async function() {
            for (let [p1, p2] of [['ab', 'AB'], [1, '1'], ['a', 'a'], [1n, 1]]) {
                let { kp } = kpOf({ f0: [blk('z', [9])], fx: [blk('k', [0]), blk(p1, [1, 2]), blk(p2, [3])] })
                let fd = fresh()
                await assert.rejects(call([one('f0'), { method: 'fx', deals: [{ keyIn: 'Open', keyOut: 'X', nm: NM }, { keyOut: 'X', nm: NM }] }], kp, fd), { message: msg(1, 1) })
                assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_f0_z.json'], '該次calc之k期亦未寫出')
                let rs = await call([one('fx')], kp, fresh(), { denyOutput: true })
                assert.strictEqual(rs[0].n, 4)
            }
            let fd = fresh()
            await assert.rejects(dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [real('ma', { kp: { ab: 3, AB: 12 } })], genOhlc(60), { ma: calcMa }, fd, { keysIn: ['Close'] }), { message: msg(0, 0) })
            assert.deepStrictEqual(namesOf(fd), [])
        })

        it('大小寫之判定為逐字元轉小寫, 不因字元位置而異: Σ與σ視為相同、與ς不同(同Windows之檔名比對)', async function() {
            //同一次calc之結果內: 整串轉小寫者'AΣ'得'aς'(字尾)而'aσ'不變, 會漏判而後者蓋掉前者
            for (let [p1, p2] of [['AΣ', 'aσ'], ['aΣb', 'aσb']]) {
                let { kp } = kpOf({ fx: [blk(p1, [1]), blk(p2, [2])] })
                let fd = fresh()
                await assert.rejects(call([one('fx')], kp, fd), { message: msg(0, 0) }, `${p1}與${p2}`)
                assert.deepStrictEqual(namesOf(fd), [])
            }
            for (let [p1, p2] of [['aς', 'aσ'], ['AΣ', 'aς']]) {
                let { kp } = kpOf({ fx: [blk(p1, [1]), blk(p2, [2])] })
                let fd = fresh()
                await call([one('fx')], kp, fd)
                assert.deepStrictEqual([p1, p2].map((p) => rowsOf(fd, `price_ohlc_none_X_fx_${p}.json`)[0].param), [1, 2], `${p1}與${p2}為不同檔名, 兩檔皆寫出`)
            }
            //計算前之判定: 名稱段(期別以外)與本套件calc之期別標籤
            await early([{ method: 'fx', deals: [{ keyOut: 'aΣ', nm: NM }, { keyOut: 'aσ', nm: NM }] }], { fx: [] }, msg(0, 1))
            let fd = fresh()
            await assert.rejects(dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [real('ma', { kp: { 'aΣ': 3 } }), real('ma', { kp: { 'aσ': 12 } })], genOhlc(60), { ma: calcMa }, fd, { keysIn: ['Close'] }), { message: msg(1, 0) })
            assert.deepStrictEqual(namesOf(fd), [])
        })

        it('轉大寫為多個字元者(ᾳ轉為ΑΙ)與其大寫(ᾼ)於Windows為同一檔名: 視為相同而拒絕, 不使後者蓋掉前者', async function() {
            for (let [p1, p2] of [['k_ᾳ', 'k_ᾼ'], ['ᾀ', 'ᾈ'], ['ῳx', 'ῼx']]) {
                let { kp } = kpOf({ fx: [blk(p1, [1]), blk(p2, [2])] })
                let fd = fresh()
                await assert.rejects(call([one('fx')], kp, fd), { message: msg(0, 0) }, `${p1}與${p2}`)
                assert.deepStrictEqual(namesOf(fd), [], `${p1}與${p2}: 未寫出任何檔`)
            }
            await early([{ method: 'fx', deals: [{ keyOut: 'k_ᾳ', nm: NM }, { keyOut: 'k_ᾼ', nm: NM }] }], { fx: [] }, msg(0, 1))
        })

        it('Windows視為不同而轉小寫後相同者(ß與ẞ)亦拒絕(寧可多拒絕, 不致覆寫); 轉小寫後長度不同者(İ)保留原字元, 與i為不同檔名', async function() {
            let { kp } = kpOf({ fx: [blk('aß', [1]), blk('aẞ', [2])] })
            let fd = fresh()
            await assert.rejects(call([one('fx')], kp, fd), { message: msg(0, 0) })
            assert.deepStrictEqual(namesOf(fd), [])
            let { kp: kp2 } = kpOf({ fx: [blk('aİ', [1]), blk('ai', [2])] })
            fd = fresh()
            await call([one('fx')], kp2, fd)
            assert.deepStrictEqual(['aİ', 'ai'].map((p) => rowsOf(fd, `price_ohlc_none_X_fx_${p}.json`)[0].param), [1, 2])
        })

        it('轉大寫後長度不同之字元(ß轉為SS)與ss為不同檔名, 兩檔皆寫出', async function() {
            let { kp } = kpOf({ fx: [blk('aß', [1]), blk('ass', [2])] })
            let fd = fresh()
            await call([one('fx')], kp, fd)
            assert.deepStrictEqual([rowsOf(fd, 'price_ohlc_none_X_fx_aß.json')[0].param, rowsOf(fd, 'price_ohlc_none_X_fx_ass.json')[0].param], [1, 2])
        })

        it('期別標籤無交集者可用: 真實calc(ma)以兩份optMethod.kp各寫各檔, 內容與分開呼叫者相同', async function() {
            let arr = genOhlc(80)
            let ma = (kp, nm = NM) => ({ method: 'ma', deals: [{ keyOut: 'param', nm }], optMethod: { kp } })
            let run = async (methods) => {
                let fd = fresh()
                await dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methods, arr, KP, fd, { keysIn: ['Close'] })
                return Object.fromEntries(namesOf(fd).map((f) => [f, fs.readFileSync(fd + f, 'utf8')]))
            }
            let both = await run([ma({ p6: 6 }), ma({ p12: 12 }, { avg: 1, std: 3 })])
            assert.deepStrictEqual(Object.keys(both), ['price_ohlc_Close_param_ma_p12.json', 'price_ohlc_Close_param_ma_p6.json'])
            assert.deepStrictEqual(both, { ...await run([ma({ p12: 12 }, { avg: 1, std: 3 })]), ...await run([ma({ p6: 6 })]) })
        })

        it('只有一方給optMethod.kp者於計算後以實際期別判定: 期別重複 ⇒ 該次calc之任何檔寫出前reject, 先寫出之檔內容不變; 不重複 ⇒ 可用', async function() {
            let { kp, st } = kpOf({ fx: (om) => (om.kp ? Object.keys(om.kp).map((k) => blk(k, [om.kp[k]])) : [blk('a', [1]), blk('b', [2])]) })
            let fd = fresh()
            await assert.rejects(call([one('fx'), one('fx', {}, { kp: { z: 8, B: 9 } })], kp, fd), { message: msg(1, 0) })
            assert.deepStrictEqual(st.calls, ['fx', 'fx'])
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_a.json', 'price_ohlc_none_X_fx_b.json'], '第2次calc之z期亦未寫出')
            assert.deepStrictEqual([readP(fd, 'a'), readP(fd, 'b')], [[1], [2]], '先寫出者未被蓋掉')

            let fd2 = fresh()
            let rs = await call([one('fx'), one('fx', {}, { kp: { z: 8 } })], kp, fd2)
            assert.strictEqual(rs.length, 2)
            assert.deepStrictEqual([readP(fd2, 'a'), readP(fd2, 'b'), readP(fd2, 'z')], [[1], [2], [8]])
        })

        it('含期別之完整檔名才重複者(method為f而期別為x_a, 與method為f_x而期別為a)於計算後reject, 先寫出之檔不變', async function() {
            let { kp } = kpOf({ f: [blk('x_a', [1])], f_x: [blk('a', [2])] })
            let fd = fresh()
            await assert.rejects(call([one('f'), one('f_x')], kp, fd), { message: msg(1, 0) })
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_f_x_a.json'])
            assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_none_X_f_x_a.json').map((v) => v.param), [1])
        })

        it('同一次calc之結果內, 兩個deal於不同期別之完整檔名重複(keyOut為a而期別為x_m_y, 與keyOut為a_m_x而期別為y)者 ⇒ 寫出該次calc之任何檔前reject', async function() {
            let vs = [{ time: 't0', a: 1, a_m_x: 2 }, { time: 't1', a: 3, a_m_x: 4 }]
            let { kp, st } = kpOf({ m: [{ period: 'x_m_y', len: 1, vs }, { period: 'y', len: 1, vs }] })
            let fd = fresh()
            await assert.rejects(call([{ method: 'm', deals: [{ keyOut: 'a', nm: NM }, { keyOut: 'a_m_x', nm: NM }] }], kp, fd), { message: msg(0, 1) })
            assert.deepStrictEqual(st.calls, ['m'], '計算後才得知')
            assert.deepStrictEqual(namesOf(fd), [])
        })

        it('不重複者照常: 同一method之兩個deal指定不同keyIn; 同一函式以不同名稱登記', async function() {
            let { kp } = kpOf({ fx: [blk('a', [1])], fy: [blk('a', [2])] })
            let fd = fresh()
            await call([{ method: 'fx', deals: [{ keyIn: 'Open', keyOut: 'X', nm: NM }, { keyIn: 'Close', keyOut: 'X', nm: NM }] }, one('fy', { keyIn: 'Open' })], kp, fd, { keysIn: ['Open', 'Close'] })
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_Close_X_fx_a.json', 'price_ohlc_Open_X_fx_a.json', 'price_ohlc_Open_X_fy_a.json'])
        })

        it('denyOutput為true時不寫檔, 不檢核: 同一method可列多次', async function() {
            let { kp } = kpOf({ fx: [blk('a', [1, 3])] })
            let fd = fresh()
            let rs = await call([one('fx'), one('fx', { nm: { avg: 1, std: 2 } })], kp, fd, { denyOutput: true })
            assert.deepStrictEqual(rs.map((r) => r.avg), [2, 0.5])
            assert.deepStrictEqual(namesOf(fd), [])
        })

        it('keysIn之元素重複者內容相同, 不拒(各次結果之期別次序不同者亦然)', async function() {
            let { kp, st } = kpOf({ fx: () => (st.calls.length % 2 === 1 ? [blk('a', [1, 3]), blk('b', [5])] : [blk('b', [5]), blk('a', [1, 3])]) })
            let fd = fresh()
            let rs = await call([one('fx')], kp, fd, { keysIn: ['none', 'none'] })
            assert.strictEqual(rs.length, 2)
            assert.deepStrictEqual([readP(fd, 'a'), readP(fd, 'b')], [[1, 3], [5]])
        })

    })

    describe('D12 keysIn之元素須為列之鍵(讀取該欄而整欄皆無值時不拒絕之calc)', function() {

        let msg = (i) => `invalid opt.keysIn[${i}]: must be a key of the rows`
        let CALCS = { orig: calcOrig, ma: calcMa, ema: calcEma, vec: calcVec }
        let conv = (methods, kp, fd, opt = {}, arr = genOhlc(60)) => dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methods, arr, kp, fd, opt)
        let m1 = (method, extra = {}) => ({ method, deals: [{ keyOut: 'param', nm: NM, ...extra }] })

        it('keysIn有重複元素而其後拼錯: 索引為所給之opt.keysIn者, 不是去重後者', async function() {
            await assert.rejects(conv([m1('ma')], CALCS, fresh(), { keysIn: ['Close', 'Close', 'typo'], denyOutput: true }), { message: msg(2) })
        })

        for (let k of Object.keys(CALCS)) {
            it(`${k}: 拼錯 ⇒ 該次計算前reject固定訊息(不含輸入值), 索引為keysIn者; 先前之calc已寫出之檔保留; denyOutput為true時亦檢核`, async function() {
                let fd = fresh()
                await assert.rejects(conv([m1(k)], CALCS, fd, { keysIn: ['Close', 'Clsoe'] }), { message: msg(1) })
                assert.ok(namesOf(fd).length > 0)
                assert.ok(namesOf(fd).every((f) => f.startsWith(`price_ohlc_Close_param_${k}_`)))
                await assert.rejects(conv([m1(k)], CALCS, fresh(), { keysIn: ['Clsoe'], denyOutput: true }), { message: msg(0) })
                await assert.rejects(conv([m1(k)], CALCS, fresh()), { message: msg(0) }, '未給keysIn而為預設none')
            })
        }

        it('以funAddKeysIn轉換後之列判定: 增出之欄可用, 被移除之欄則拒', async function() {
            let rs = await conv([m1('orig')], CALCS, fresh(), { keysIn: ['net'], funAddKeysIn: (v) => ({ time: v.time, net: v.Close - v.Open }) })
            assert.strictEqual(rs[0].n, 60)
            await assert.rejects(conv([m1('orig')], CALCS, fresh(), { keysIn: ['Close'], funAddKeysIn: (v) => ({ time: v.time }) }), { message: msg(0) })
        })

        it('只要任一列有該鍵即不拒; 有該鍵而值皆為缺值者為缺值, 亦不拒', async function() {
            let rows = genOhlc(5).map(({ time }) => ({ time }))
            rows[4].x = 7
            let fd = fresh()
            await conv([m1('orig')], CALCS, fd, { keysIn: ['x'] }, rows)
            assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_x_param_orig_none.json').map((v) => v.param), [null, null, null, null, 7])
            let nulls = rows.map((v) => ({ ...v, x: null }))
            for (let k of Object.keys(CALCS)) {
                let rs = await conv([m1(k)], CALCS, fresh(), { keysIn: ['x'] }, nulls)
                assert.strictEqual(rs[0].n, 0, k)
            }
        })

        it('判法同各calc之取值: ma、ema、vec可用巢狀路徑, orig只取列之鍵(含名稱帶點之鍵)', async function() {
            let rows = genOhlc(20).map((v) => ({ 'time': v.time, 'q': { c: v.Close }, 'r.s': v.Open }))
            for (let k of ['ma', 'ema', 'vec']) {
                let rs = await conv([m1(k)], CALCS, fresh(), { keysIn: ['q.c', 'r.s'] }, rows)
                assert.ok(rs.every((r) => r.n > 0), k)
                await assert.rejects(conv([m1(k)], CALCS, fresh(), { keysIn: ['q.d'] }, rows), { message: msg(0) }, k)
            }
            assert.strictEqual((await conv([m1('orig')], CALCS, fresh(), { keysIn: ['r.s'] }, rows))[0].n, 20)
            await assert.rejects(conv([m1('orig')], CALCS, fresh(), { keysIn: ['q.c'] }, rows), { message: msg(0) })
        })

        it('列只由Object.prototype繼承之鍵(含巢狀路徑之任一段)視為沒有; 列(或其巢狀物件)有自己之該鍵者照常計算', async function() {
            let rows = genOhlc(20).map((v) => ({ time: v.time, valueOf: v.Close, q: { toString: v.Close } }))
            for (let k of Object.keys(CALCS)) {
                for (let bad of ['toString', 'constructor', '__proto__', ...(k === 'orig' ? [] : ['constructor.name', 'q.constructor', 'q.valueOf', 'q.toString.x'])]) {
                    await assert.rejects(conv([m1(k)], CALCS, fresh(), { keysIn: [bad] }, rows), { message: msg(0) }, `${k} ${bad}`)
                }
                let rs = await conv([m1(k)], CALCS, fresh(), { keysIn: ['valueOf', ...(k === 'orig' ? [] : ['q.toString'])] }, rows)
                assert.ok(rs.every((r) => r.n > 0), k)
            }
        })

        it('列為類別實例而以存取器提供該欄者照舊可用; 路徑之寫法不成立者(如未成對之括號)依各calc之取值視為整個鍵名', async function() {
            class Row {

                constructor(v) {
                    this.v = v
                }

                get time() {
                    return this.v.time
                }

                get Close() {
                    return this.v.Close
                }

                get q() {
                    return { c: this.v.Close }
                }

            }
            let rows = genOhlc(20).map((v) => new Row(v))
            for (let k of Object.keys(CALCS)) {
                let rs = await conv([m1(k)], CALCS, fresh(), { keysIn: ['Close', ...(k === 'orig' ? [] : ['q.c'])] }, rows)
                assert.ok(rs.every((r) => r.n > 0), k)
                await assert.rejects(conv([m1(k)], CALCS, fresh(), { keysIn: ['Close['] }, rows), { message: msg(0) }, k)
            }
        })

        it('只判有deal處理之元素: 只處理Close之method與不讀該欄之method並用時, keysIn為[Close, none]可用', async function() {
            let fd = fresh()
            let methods = [m1('ma', { keyIn: 'Close' }), { method: 'atr', deals: [{ keyIn: 'none', keyOut: 'atrRatio', nm: NM }] }]
            let rs = await conv(methods, { ma: calcMa, atr: calcAtr }, fd, { keysIn: ['Close', 'none'] })
            assert.deepStrictEqual(rs.map((r) => [r.method, r.keyIn]), [['ma', 'Close'], ['atr', 'none']])
            await assert.rejects(conv([m1('ma', { keyIn: 'Close' }), m1('ma', { keyIn: 'none' })], CALCS, fresh(), { keysIn: ['Close', 'none'] }), { message: msg(1) }, '對照: 有deal處理none者則拒')
        })

        it('其他calc與自訂函式(含包裝本套件calc者)不判定', async function() {
            let rs = await conv([{ method: 'candle', deals: [{ keyOut: 'bodyRatio', nm: NM }] }], { candle: calcCandle }, fresh(), { keysIn: ['none'] })
            assert.ok(rs[0].n > 0)
            let rs2 = await conv([m1('wrap')], { wrap: async (arr, keyIn, om) => calcOrig(arr, keyIn, om) }, fresh(), { keysIn: ['Clsoe'] })
            assert.strictEqual(rs2[0].n, 0)
        })

    })

    describe('D13 須待計算才得知之檢核以單次calc為單位', function() {

        let one2 = (method, keyOut, nm = NM) => ({ method, deals: [{ keyOut, nm }] })

        it('中途reject時較早之calc已寫出之檔保留, 其後之calc不再計算; 修正後重跑即全部覆寫', async function() {
            let NM2 = { avg: 1, std: 2 }
            let ms = (keyOut, nm) => ['f1', 'f2', 'f3'].map((method) => ({ method, deals: [{ keyOut: method === 'f2' ? keyOut : 'X', nm }] }))
            let { kp, st } = kpOf({ f1: [blk('a', [1, 3])], f2: [blk('a', [5, 7])], f3: [blk('a', [9, 11])] })
            let fd = fresh()
            await assert.rejects(call(ms('Xtypo', NM), kp, fd), { message: 'invalid methods[1].deals[0].keyOut: must be a key of the rows returned by the method' })
            assert.deepStrictEqual(st.calls, ['f1', 'f2'])
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_f1_a.json'])
            assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_none_X_f1_a.json').map((v) => v.param), [1, 3])
            await call(ms('X', NM2), kp, fd)
            assert.deepStrictEqual(namesOf(fd).map((f) => rowsOf(fd, f).map((v) => v.param)), [[0, 1], [2, 3], [4, 5]])
        })

        it('修正時改以他名登記而重跑者, 中途reject前以舊名稱寫出之檔不被覆寫(須自行刪除)', async function() {
            let { kp } = kpOf({ f1: [blk('a', [1, 3])], f2: [blk('a', [5, 7])] })
            let fd = fresh()
            await assert.rejects(call([one2('f1', 'X'), one2('f2', 'Xtypo')], kp, fd), { message: 'invalid methods[1].deals[0].keyOut: must be a key of the rows returned by the method' })
            await call([one2('f1b', 'X', { avg: 1, std: 2 }), one2('f2', 'X')], { f1b: kp.f1, f2: kp.f2 }, fd)
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_f1_a.json', 'price_ohlc_none_X_f1b_a.json', 'price_ohlc_none_X_f2_a.json'])
            assert.deepStrictEqual(namesOf(fd).map((f) => rowsOf(fd, f).map((v) => v.param)), [[1, 3], [0, 1], [5, 7]])
        })

    })

    describe('D14 期別標籤於檢核時讀一次: 檔名、撞名檢核、byPeriod之查找用其字串, 回傳之period用其原值', function() {

        let dealOf = (byPeriod) => [{ method: 'fx', deals: [{ keyOut: 'X', nm: { avg: 0, std: 1, byPeriod } }] }]

        it('period為數值或bigint者以其字串查找byPeriod(不得默默改用nm.avg與nm.std); 回傳之period維持原型別', async function() {
            for (let period of [1, 1n, '1']) {
                let { kp } = kpOf({ fx: [blk(period, [9, 11]), blk('k', [7])] })
                let fd = fresh()
                let rs = await call(dealOf({ 1: { avg: 5, std: 2 } }), kp, fd)
                assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_none_X_fx_1.json').map((v) => v.param), [2, 3], `${typeof period}`)
                assert.deepStrictEqual(rowsOf(fd, 'price_ohlc_none_X_fx_k.json').map((v) => v.param), [7], '沒有自己之鍵者沿用nm')
                assert.strictEqual(rs[0].periods[0].period, period)
                assert.strictEqual(rs[0].periods[0].avg, 2.5)
            }
        })

        it('period每次讀取之值不同者: 檔名、常數與回傳皆用同一次讀得之值, 且每次calc只讀一次', async function() {
            let n = 0
            let row = { len: 1, vs: [{ time: 't0', X: 9 }] }
            Object.defineProperty(row, 'period', { enumerable: true, get: () => ['a', 'b', 'c', 'd'][n++] })
            let fd = fresh()
            let rs = await call(dealOf({ a: { avg: 1, std: 1 }, b: { avg: 5, std: 1 }, c: { avg: 6, std: 1 } }), { fx: async () => [row] }, fd)
            assert.strictEqual(n, 1)
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_a.json'])
            assert.deepStrictEqual(rowsOf(fd, namesOf(fd)[0]).map((v) => v.param), [8])
            assert.strictEqual(rs[0].periods[0].period, 'a')
        })

        it('len與vs每次讀取之值不同者(第2次起為無效值): 皆用同一次讀得之值, 且每次calc各只讀一次(含兩個deal)', async function() {
            let n = { len: 0, vs: 0 }
            let row = { period: 'a' }
            Object.defineProperty(row, 'len', { enumerable: true, get: () => (n.len++ === 0 ? 7 : undefined) })
            Object.defineProperty(row, 'vs', { enumerable: true, get: () => (n.vs++ === 0 ? [{ time: 't0', X: 9, Y: 3 }, { time: 't1', X: 5, Y: 4 }] : undefined) })
            let fd = fresh()
            let rs = await call([{ method: 'fx', deals: [{ keyOut: 'X', nm: NM }, { keyOut: 'Y', nm: NM }] }], { fx: async () => [row] }, fd)
            assert.deepStrictEqual(n, { len: 1, vs: 1 })
            assert.deepStrictEqual(rs.map((r) => [r.n, r.periods[0].len]), [[2, 7], [2, 7]])
            assert.deepStrictEqual(namesOf(fd).map((f) => rowsOf(fd, f).map((v) => v.param)), [[9, 5], [3, 4]])
        })

    })

    describe('D15 calc之回傳須為各期物件{period,len,vs}之陣列', function() {

        let msg = (i) => `invalid methods[${i}].result: must be an array of { period, len, vs } objects`
        let m1 = (method) => ({ method, deals: [{ keyOut: 'X', nm: NM }] })

        //BADS, [說明, 回傳值]
        let BADS = [
            ['undefined(漏寫return)', undefined],
            ['null', null],
            ['單一期物件(未包成陣列)', blk('a', [1, 2])],
            ['字串', 'SECRET'],
            ['元素為null', [blk('a', [1, 2]), null]],
            ['元素為陣列', [[blk('a', [1, 2])]]],
            ['元素沒有vs', [{ period: 'a', len: 1 }]],
            ['元素之vs不是陣列', [{ period: 'a', len: 1, vs: { 0: { time: 't', X: 1 } } }]],
            ['第1期有效而其後之期無效', [blk('a', [1, 2]), { period: 'b', len: 1, vs: 'SECRET' }]],
            ['元素沒有period', [{ len: 1, vs: [{ time: 't', X: 1 }] }]],
            ['元素之period為null', [{ ...blk('a', [1, 2]), period: null }]],
            ['元素沒有len', [{ period: 'a', vs: [{ time: 't', X: 1 }] }]],
            ['元素之len為undefined', [{ ...blk('a', [1, 2]), len: undefined }]],
            ['元素之len為null', [{ ...blk('a', [1, 2]), len: null }]],
            ['第1期有效而其後之期沒有len', [blk('a', [1, 2]), { period: 'b', vs: [] }]],
        ]
        for (let [tag, res] of BADS) {
            it(`${tag} ⇒ 寫出該次calc之任何檔前reject固定訊息(索引為該method者); denyOutput為true時亦檢核`, async function() {
                for (let denyOutput of [false, true]) {
                    let { kp, st } = kpOf({ f0: [blk('a', [1])], fx: () => res, fz: [blk('a', [2])] })
                    let fd = fresh()
                    await assert.rejects(call([m1('f0'), m1('fx'), m1('fz')], kp, fd, { denyOutput }), { message: msg(1) })
                    assert.deepStrictEqual(namesOf(fd), denyOutput ? [] : ['price_ohlc_none_X_f0_a.json'], '先前之calc已寫出之檔保留, 本次者未寫')
                    assert.deepStrictEqual(st.calls, ['f0', 'fx'], '其後之calc不再呼叫')
                }
            })
        }

        it('len只檢是否存在: 不限型別與內容, 原樣交回於periods', async function() {
            for (let len of [0, '', NaN, false, '6', { a: 1 }]) {
                let { kp } = kpOf({ fx: [{ ...blk('a', [1, 2]), len }] })
                let rs = await call([m1('fx')], kp, fresh())
                assert.strictEqual(rs[0].n, 2)
                assert.ok(Object.is(rs[0].periods[0].len, len))
            }
        })

        it('空陣列與vs為空陣列之期為有效(資料筆數不足): 不拒, 統計之筆數為0', async function() {
            let { kp } = kpOf({ f0: [], fx: [blk('a', [])] })
            let fd = fresh()
            let rs = await call([m1('f0'), m1('fx')], kp, fd)
            assert.deepStrictEqual(rs.map((r) => [r.n, r.periods.length]), [[0, 0], [0, 1]])
            assert.deepStrictEqual(namesOf(fd), ['price_ohlc_none_X_fx_a.json'])
        })

    })

    describe('D16 opt.funAddKeysIn之回傳為Promise或thenable者等待其結果', function() {

        //thenable, 不是Promise而有then之物件(他種Promise實作)
        let thenable = (run) => ({ then: (resolve, reject) => setTimeout(() => run(resolve, reject), 0) })
        let conv = (funAddKeysIn, rows = genOhlc(5)) => dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', [{ method: 'orig', deals: [{ keyOut: 'param', nm: NM }] }], rows, { orig: calcOrig }, fresh(), { keysIn: ['net'], denyOutput: true, funAddKeysIn })

        it('回傳值、Promise與thenable三者之結果相同, 次序與輸入相同', async function() {
            let f = (v) => ({ time: v.time, net: v.Close - v.Open })
            let exp = await conv(f)
            assert.strictEqual(exp[0].n, 5)
            assert.deepStrictEqual(await conv(async (v) => f(v)), exp)
            assert.deepStrictEqual(await conv((v) => thenable((resolve) => resolve(f(v)))), exp)
        })

        it('同步拋錯、拒絕之Promise與拒絕之thenable皆由回傳之Promise傳出同一錯誤', async function() {
            let e = new Error('add failed')
            for (let f of [() => {
                throw e
            }, () => Promise.reject(e), () => thenable((resolve, reject) => reject(e))]) {
                await assert.rejects(conv(f), (err) => err === e)
            }
        })

    })

})
