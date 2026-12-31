import assert from 'assert/strict'
import wdt from '../src/WDataTrade.mjs'
import { genArr } from './tools/cmpOutputs.mjs'


//規格來源: 各calc之JSDoc(視窗統計量只取決於視窗內之值, 與資料自哪一根開始無關)
//  W1 calcMfi: 三欄皆只取決於視窗內之值, 同一資料自不同起點開始計算者於共同時刻逐位相同(MFIdiv另取len根前之MFI, 自起點後第2×len根起比)
//  W2 calcMfi: 視窗內典型價全部上漲者MFI恰為100、MFIratio恰為1, 全部下跌者恰為0, 不論其前之資料; 前後兩個MFI同為100(或0)者MFIdiv為0
//  W3 calcObv: OBVdiv之OBV方向為視窗內帶號量之和之正負, 量互相抵銷者為0, 與其前之累積無關; 同一資料自不同起點開始計算者相同
//  W4 calcAts、calcVwap、calcVortex、calcBbpb: 視窗內全為0(或Close全同)時取定義之替代值, 不論其前之資料
//  W5 calcAts、calcCvd: 單根之值溢位者只影響含該根之視窗, 其後之視窗同自該根之後開始計算者
//  W6 各期首筆之輸入索引與最少根數同各calc之JSDoc所載
//  其餘滾動和之末位差不改變上列之判定者屬容許之連續誤差, 不在此驗


let kp = { a: 1, b: 3, c: 6, d: 24 }
let KINDS = ['price', 'thin', 'prem']

//tailOf, 以有雜訊之前段接上自訂之後段
let joinTail = (head, tail) => [...head, ...tail].map((v, i) => ({ ...v, time: `t${String(i).padStart(4, '0')}` }))

//byStart, 同一資料自各起點開始計算, 逐一交給fn(全長之一列, 自起點開始者之一列, 該列距起點之根數, len)
let byStart = async (name, arr, fn) => {
    let full = await wdt[name](arr, 'Close', { kp })
    let n = 0
    for (let s of [1, 2, 7, 100, 211]) {
        let part = await wdt[name](arr.slice(s), 'Close', { kp })
        for (let p = 0; p < full.length; p++) {
            let { len } = full[p]
            let m = new Map(full[p].vs.map((v) => [v.time, v]))
            part[p].vs.forEach((v, k) => {
                fn(m.get(v.time), v, len + k, len, `${name} 起點 ${s} len ${len} ${v.time}`)
                n++
            })
        }
    }
    return n
}


describe('視窗和與資料起點無關', function() {

    for (let kind of KINDS) {

        it(`W1 calcMfi(${kind}): 自不同起點開始計算者逐位相同`, async function() {
            let nDiv = 0
            for (let seed of [1, 2, 3, 4]) {
                let n = await byStart('calcMfi', genArr(600, seed, kind), (u, v, k, len, at) => {
                    assert.ok(Object.is(u.MFI, v.MFI), `${at} MFI: ${u.MFI} 與 ${v.MFI}`)
                    assert.ok(Object.is(u.MFIratio, v.MFIratio), `${at} MFIratio: ${u.MFIratio} 與 ${v.MFIratio}`)
                    if (k >= 2 * len) {
                        assert.equal(u.MFIdiv, v.MFIdiv, `${at} MFIdiv`)
                        nDiv += v.MFIdiv !== 0 ? 1 : 0
                    }
                })
                assert.ok(n > 8000, `比對之列數 ${n}`)
            }
            assert.ok(nDiv > 1000, `前提: MFIdiv非0之列數 ${nDiv}`)
        })

        it(`W3 calcObv(${kind}): OBVdiv自不同起點開始計算者相同`, async function() {
            for (let seed of [1, 2, 3, 4]) {
                await byStart('calcObv', genArr(600, seed, kind), (u, v, k, len, at) => {
                    assert.equal(u.OBVdiv, v.OBVdiv, at)
                })
            }
        })

    }

    it('W2 calcMfi: 有雜訊之前段後接全漲(全跌)段: 視窗全在該段內者MFI恰為100(0)、MFIratio恰為1(0), 其前len根之MFI亦然者MFIdiv為0', async function() {
        let nChk = 0
        for (let seed = 1; seed <= 12; seed++) {
            for (let dir of [1, -1]) {
                let head = genArr(80, seed, 'price')
                let c0 = head[79].Close
                let tail = Array.from({ length: 80 }, (_, i) => {
                    let c = c0 * Math.exp(dir * 0.013 * (i + 1))
                    return { High: c * 1.001, Low: c * 0.999, Close: c, Volumn: 100 + ((i * 37) % 53) / 7 }
                })
                let arr = joinTail(head, tail)
                for (let r of await wdt.calcMfi(arr, 'Close', { kp })) {
                    r.vs.forEach((v, k) => {
                        let i = r.len + k
                        if (i - r.len + 1 > 80) { //視窗[i-len+1, i]之各根皆與前一根比較且皆在後段內
                            assert.ok(v.MFI === (dir > 0 ? 100 : 0) && v.MFIratio === (dir > 0 ? 1 : 0), `seed ${seed} dir ${dir} len ${r.len} 第 ${i} 根: ${JSON.stringify(v)}`)
                            nChk++
                        }
                        if (i - 2 * r.len + 1 > 80) {
                            assert.equal(v.MFIdiv, 0, `seed ${seed} dir ${dir} len ${r.len} 第 ${i} 根 MFIdiv`)
                        }
                    })
                }
            }
        }
        assert.ok(nChk > 5000, `案數 ${nChk}`)
    })

    it('W3 calcObv: 量為0.1之整數倍, OBVdiv同以整數精確計算者(含量互相抵銷而為0者)', async function() {
        let nZero = 0
        let nNonZero = 0
        for (let seed = 1; seed <= 8; seed++) {
            let arr = genArr(500, seed, 'thin')
            let cs = arr.map((v) => Math.round(v.Close * 100))
            let vs = arr.map((v) => Math.round(v.Volumn * 10))
            assert.ok(arr.every((v, i) => v.Close === cs[i] / 100 && v.Volumn === vs[i] / 10), '前提: 收盤為0.01之整數倍、量為0.1之整數倍')
            let sv = cs.map((c, i) => (i === 0 ? 0 : Math.sign(c - cs[i - 1]) * vs[i]))
            for (let r of await wdt.calcObv(arr, 'Close', { kp })) {
                r.vs.forEach((v, k) => {
                    let i = r.len + k
                    let s = sv.slice(i - r.len + 1, i + 1).reduce((a, b) => a + b, 0)
                    let d = cs[i] - cs[i - r.len]
                    let exp = Math.sign(s) * Math.sign(d)
                    assert.ok(v.OBVdiv === exp || (exp === 0 && v.OBVdiv === 0), `seed ${seed} len ${r.len} 第 ${i} 根: ${v.OBVdiv}, 應為 ${exp}`)
                    if (s === 0 && d !== 0) {
                        nZero++
                    }
                    if (exp !== 0) {
                        nNonZero++
                    }
                })
            }
        }
        assert.ok(nZero > 50 && nNonZero > 5000, `前提: 抵銷之視窗 ${nZero}、非0 ${nNonZero}`)
    })

    it('W3 calcObv: 前段累積極大而視窗內之量極小者, 方向仍依視窗內之帶號量', async function() {
        let mk = (rows) => rows.map(([c, v], i) => ({ time: `t${i}`, Close: c, Volumn: v }))
        //OBV累積至1e20後加減1皆不改變其值: 兩累積值之差為0, 而視窗內之帶號量為+1、+1
        let up = (await wdt.calcObv(mk([[1, 1], [2, 1e20], [3, 1], [4, 1]]), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(up[1].OBVdiv, 1)
        let dn = (await wdt.calcObv(mk([[1, 1], [2, 1e20], [1.5, 1], [1.4, 1]]), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(dn[1].OBVdiv, 1)
        //價漲而視窗內之量為淨流出 ⇒ -1
        let div = (await wdt.calcObv(mk([[1, 1], [2, 1e20], [9, 1], [8, 3]]), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(div[1].OBVdiv, -1)
        //量之單位縮小(乘2之負80次方, 視窗內之量約1e-24)者結果相同: 視窗內之方向只比相對大小
        let q = 2 ** -80
        let small = (await wdt.calcObv(mk([[1, 1], [2, 1e20], [9, 1], [8, 3]].map(([c, v]) => [c, v * q])), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(small[1].OBVdiv, -1)
        //帶號量之和恰等於捨入誤差之界限(根數×2之負52次方×絕對值之和)者視為0: 流入1+2之負51次方、流出1-2之負51次方, 和為2之負50次方
        let e = 2 ** -51
        let tie = (await wdt.calcObv(mk([[1, 1], [9, 1 + e], [8, 1 - e]]), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(tie[0].OBVdiv, 0)
        let over = (await wdt.calcObv(mk([[1, 1], [9, 1 + 2 * e], [8, 1 - e]]), 'Close', { kp: { x: 2 } }))[0].vs
        assert.equal(over[0].OBVdiv, 1)
    })

    it('W3 calcObv: 截至該根之累積量皆為0者(收盤全程不變, 或沒有成交)OBVdiv為0且不逐根重掃視窗, 其後始有漲跌者照常判定', async function() {
        //每根重掃視窗者, 每根取絕對值len次: 以計數量測, 不以耗時斷言(calcObv於第一個await之前即算完, 故呼叫後立即還原)
        let countAbs = async (arr, len) => {
            let { abs } = Math
            let n = 0
            Math.abs = (v) => {
                n++
                return abs(v)
            }
            let p = null
            try {
                p = wdt.calcObv(arr, 'Close', { kp: { x: len } })
            }
            finally {
                Math.abs = abs
            }
            return { n, vs: (await p)[0].vs }
        }
        let len = 500
        let mk = (n, fnClose, fnVol) => Array.from({ length: n }, (_, i) => ({ time: `t${i}`, Close: fnClose(i), Volumn: fnVol(i) }))
        for (let [tag, arr] of [['收盤不變', mk(3000, () => 100, (i) => 1 + i)], ['沒有成交', mk(3000, (i) => 100 + i, () => 0)]]) {
            let { n, vs } = await countAbs(arr, len)
            assert.equal(vs.length, 2500, tag)
            assert.ok(vs.every((v) => v.OBVnorm === 0 && v.OBVslope === 0 && v.OBVdiv === 0), tag)
            assert.ok(n > 0 && n <= 10 * arr.length, `${tag}: 取絕對值 ${n} 次, 每根至多10次`)
        }
        //第1999根起始有一次上漲(量5): 含該根之視窗為同向1, 其前為0; 視窗離開該根後, 收盤與len根前相同而為0
        let { vs } = await countAbs(mk(3000, (i) => (i < 1999 ? 100 : 101), () => 5), len)
        vs.forEach((v, k) => {
            let i = len + k
            assert.equal(v.OBVdiv, i >= 1999 && i < 1999 + len ? 1 : 0, `第 ${i} 根`)
        })
    })

    it('W4 有雜訊之前段後接無成交且價格不變之段: 視窗全在該段內者取定義之替代值(atsRatio 1、vwapDist與vwapDistATR 0、VIplus與VIminus 0、BBpctB 0.5與BBwidth 0)', async function() {
        let exps = {
            calcAts: { atsRatio: 1, atsChange: 0 },
            calcVwap: { vwapDist: 0, vwapDistATR: 0 },
            calcVortex: { VIplus: 0, VIminus: 0, VIdiff: 0 },
            calcBbpb: { BBpctB: 0.5, BBwidth: 0, BBwidthMod: 0 },
        }
        for (let [name, exp] of Object.entries(exps)) {
            let nChk = 0
            for (let kind of KINDS) {
                for (let seed = 1; seed <= 12; seed++) {
                    let head = genArr(70, seed, kind)
                    let c = head[69].Close
                    let arr = joinTail(head, Array.from({ length: 60 }, () => ({ Open: c, High: c, Low: c, Close: c, Volumn: 0, QuoteAssetVolume: 0, NumberOfTrades: 0, TakerBuyBaseAssetVolume: 0 })))
                    for (let r of await wdt[name](arr, 'Close', { kp })) {
                        r.vs.forEach((v, k) => {
                            let i = arr.length - r.vs.length + k
                            if (i - r.len < (name === 'calcBbpb' ? 68 : 70)) { //視窗(含其前一根)須全在後段內; calcBbpb只看視窗內之Close, 前段末根之Close同後段, 故自恰len根相同者起
                                return
                            }
                            for (let f of Object.keys(exp)) {
                                assert.ok(v[f] === exp[f], `${name} ${kind} seed ${seed} len ${r.len} 第 ${i} 根 ${f}: ${v[f]}, 應為 ${exp[f]}`)
                                nChk++
                            }
                        })
                    }
                }
            }
            assert.ok(nChk > 5000, `${name}: 案數 ${nChk}`)
        }
    })

    it('W4 calcVwap: 視窗內各根之量不為0而總和為0者VWAP以Close計, vwapDist與vwapDistATR為0(首筆與其後各筆皆然)', async function() {
        let arr = [1, 2, -2, 2, 5].map((v, i) => ({ time: `t${i}`, High: 12 + i, Low: 9 + i, Close: 10 + i, Volumn: v }))
        let vs = (await wdt.calcVwap(arr, 'Close', { kp: { x: 2 } }))[0].vs
        assert.deepEqual(vs.slice(0, 2).map((v) => [v.vwapDist, v.vwapDistATR]), [[0, 0], [0, 0]])
        //末筆: 視窗之量為2、5, 典型價為(15+12+13)/3、(16+13+14)/3
        assert.ok(Math.abs(vs[2].vwapDist - (14 - (2 * 40 / 3 + 5 * 43 / 3) / 7) / 14) < 1e-14)
    })

    it('W4 視窗自替代值之段離開後照常計算: 恰一根不為0即不取替代值', async function() {
        let flat = (n) => Array.from({ length: n }, () => ({ Open: 5, High: 5, Low: 5, Close: 5, Volumn: 0, QuoteAssetVolume: 0, NumberOfTrades: 0, TakerBuyBaseAssetVolume: 0 }))
        let arr = joinTail(flat(10), [{ Open: 5, High: 8, Low: 5, Close: 8, Volumn: 2, QuoteAssetVolume: 6, NumberOfTrades: 2, TakerBuyBaseAssetVolume: 1 }, ...flat(6).map((v) => ({ ...v, Open: 8, High: 8, Low: 8, Close: 8 }))])
        let at = async (name, i) => {
            let r = (await wdt[name](arr, 'Close', { kp: { x: 3 } }))[0].vs
            return r[r.length - arr.length + i]
        }
        //第10根: 每筆均量3, 視窗均值1 ⇒ 3; 第11、12根均量0 ⇒ 0; 第13根起視窗內全為0 ⇒ 1
        assert.deepEqual([(await at('calcAts', 10)).atsRatio, (await at('calcAts', 11)).atsRatio, (await at('calcAts', 12)).atsRatio, (await at('calcAts', 13)).atsRatio], [3, 0, 0, 1])
        //第10根: VWAP為典型價7, 收盤8 ⇒ 1/8; 第12根仍含該根, 第13根起無量 ⇒ 0
        assert.deepEqual([(await at('calcVwap', 10)).vwapDist, (await at('calcVwap', 12)).vwapDist, (await at('calcVwap', 13)).vwapDist], [1 / 8, 1 / 8, 0])
        //第10根: 真實波幅3, VM+為|8-5|=3、VM-為|5-5|=0; 第11根VM-為|8-8|=0、VM+為|8-5|=3 ⇒ 6/3
        assert.deepEqual([(await at('calcVortex', 10)).VIplus, (await at('calcVortex', 11)).VIplus, (await at('calcVortex', 13)).VIplus], [1, 2, 0])
        //第11根: 視窗[5, 8, 8]非全同; 第12根起[8, 8, 8]
        assert.ok((await at('calcBbpb', 11)).BBwidth > 0)
        assert.deepEqual([(await at('calcBbpb', 12)).BBwidth, (await at('calcBbpb', 12)).BBpctB], [0, 0.5])
    })

    it('W5 calcAts、calcCvd: 單根之值溢位者, 含該根之視窗為null, 其後之視窗同自該根之後開始計算者', async function() {
        let bads = {
            calcAts: { QuoteAssetVolume: 1e100, NumberOfTrades: 1e-300 },
            calcCvd: { Volumn: 1e-300, TakerBuyBaseAssetVolume: 1e100 },
        }
        let fields = { calcAts: 'atsRatio', calcCvd: 'cvd' }
        for (let [name, bad] of Object.entries(bads)) {
            let arr = genArr(300, 6, 'price')
            arr[50] = { ...arr[50], ...bad }
            let full = await wdt[name](arr, 'Close', { kp })
            let part = await wdt[name](arr.slice(51), 'Close', { kp })
            full.forEach((r, p) => {
                let m = new Map(r.vs.map((v) => [v.time, v]))
                assert.ok(part[p].vs.length > 200, '前提: 有列可比')
                part[p].vs.forEach((v) => {
                    assert.equal(m.get(v.time)[fields[name]], v[fields[name]], `${name} len ${r.len} ${v.time}`)
                    assert.ok(Number.isFinite(v[fields[name]]))
                })
                for (let i = Math.max(50, arr.length - r.vs.length); i < 50 + r.len; i++) {
                    assert.equal(m.get(arr[i].time)[fields[name]], null, `${name} len ${r.len} 第 ${i} 根含溢位之根`)
                }
            })
        }
    })

})


describe('首筆之索引與最少根數', function() {

    //[calc, kp(由len得), 首筆之輸入索引, opt]: 式取自各calc之JSDoc; 首筆隨資料而定者(calcBreakAge、calcDirChange、calcDirChangeAdp)不在此驗
    let num = (len) => len
    let mul = (len) => ({ len, mult: 2 })
    let rows = [
        ['calcAdx', num, (len) => 2 * len - 1],
        ['calcAtr', num, (len) => len],
        ['calcAts', num, (len) => len - 1],
        ['calcBbpb', num, (len) => len - 1],
        ['calcCandle', num, () => 1],
        ['calcCvd', num, (len) => len + 2],
        ['calcDonchian', num, (len) => len - 1],
        ['calcDonchian', num, (len) => len, { excludeCurrent: true }],
        ['calcDown', num, (len) => len + 10 - 1, { volLen: 10 }],
        ['calcEma', num, (len) => len - 1],
        ['calcFlow', num, (len) => 10 + 3 * len - 1, { scaleWin: 20, scaleMin: 10 }],
        ['calcIchimoku', (len) => ({ tenkan: len + 2, kijun: len, senkouB: len + 1 }), (len) => len + (len + 2) - 1],
        ['calcIchimoku', (len) => ({ tenkan: 1, kijun: len + 1, senkouB: len }), (len) => (len + 1) + (len + 1) - 1],
        ['calcKdj', num, (len) => len - 1],
        ['calcKeltner', mul, (len) => len],
        ['calcKlr', num, () => 0],
        ['calcLinFit', num, (len) => len - 1],
        ['calcMa', num, (len) => len - 1],
        ['calcMacd', num, (len) => 35 * len - 2],
        ['calcMfi', num, (len) => len],
        ['calcMomz', num, (len) => len + 10, { volLen: 10 }],
        ['calcObv', num, (len) => len],
        ['calcOrig', num, () => 0],
        ['calcRangeCover', num, (len) => len],
        ['calcRsi', num, (len) => len],
        ['calcSupertrend', mul, (len) => len],
        ['calcVec', num, (len) => len],
        ['calcVolx', num, (len) => Math.max(len * 2, len + 1, len + 7 - 1, len + 4 - 1), { longMult: 2, vrLag: 7, vovLen: 4 }],
        ['calcVortex', num, (len) => len],
        ['calcVwap', num, (len) => len],
    ]
    let all = genArr(400, 9, 'price')

    for (let [name, kpOf, first, opt] of rows) {
        it(`W6 ${name}${opt ? ` ${JSON.stringify(opt)}` : ''}: 恰足首筆所需之根數者得至該根止之列, 少1根者vs為空陣列`, async function() {
            for (let len of [3, 8]) {
                let i0 = first(len)
                //calcAts之首筆在索引len-1, 而根數須至少len+1(JSDoc)
                let need = name === 'calcAts' ? len + 1 : i0 + 1
                let run = async (n) => (await wdt[name](all.slice(0, n), 'Close', { ...opt, kp: { x: kpOf(len) } }))[0].vs
                let vs = await run(need)
                assert.deepEqual(vs.map((v) => v.time), all.slice(i0, need).map((v) => v.time), `len ${len}`)
                assert.deepEqual(await run(need - 1), [], `len ${len} 少1根`)
            }
        })
    }

})
