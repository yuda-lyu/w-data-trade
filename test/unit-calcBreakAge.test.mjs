import assert from 'assert'
import crypto from 'crypto'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import calcBreakAge from '../src/calcBreakAge.mjs'
import calcDonchian from '../src/calcDonchian.mjs'
import periodInfo from '../src/periodInfo.mjs'
import { spanLabelOf } from '../src/resolvePeriods.mjs'
import wdt from '../src/WDataTrade.mjs'
import { genOhlc, genFlat, genUp, genDown } from './unit-setup.mjs'
import { mkBars, mkRand, labelOf, assertFiniteRrs, assertCausal } from './unit-setupFeat.mjs'


//規格來源: src/calcBreakAge.mjs 之 JSDoc(距上次收盤突破前段區間之根數; 依使用端經確認之兩個版本逐位重現)
//  B1 定義: 前段區間為當根之前 len 根(第 k−len ~ k−1 根, 不含當根), up(k) 為其最高 High、dn(k) 為其最低 Low; 第 k 根(k 至少為 len)為突破 ⟺ Close(k) > up(k) 或 Close(k) < dn(k)(嚴格不等); breakAge(k) = min(k − j, cap), j 為不大於 k 之最近一根突破根(當根突破 ⇒ 0); 不帶正負號
//  B2 輸出之範圍: vs 自第一次突破之根(輸入索引至少為 len)起, 其後逐根連續對齊至最後一根; 第一次突破前無值; n 不大於 len 或未曾突破者為 []; 輸出皆為 0 ~ cap 之整數
//  B3 退化與極端: 平坦序列(永不嚴格突破)為 []; 高低收全同; 單根、筆數不足; len 為 1; cap 為 1(二元)、cap 小於 len、cap 極大(不封頂)
//  B4 比較之精確性: 只作比較、不作算術, 故與價格之量級及相鄰兩值之相對差(至 1 ulp)無關
//  B5 週期表 { len, cap }: 內建 { '7day': { len: 42, cap: 360 } }; opt.intervalSec 根數與上限不變、標籤換算; opt.kp 直接採用(值須為 { len, cap })
//  B6 輸入: arr 須為陣列(否則 reject `invalid arr: must be an array`; 空陣列為無資料); High、Low、Close 須為正之有限數且 Low <= Close <= High, 任一根無效即整批 reject; 除 opt.rangeSrc(B8)外無其他選項
//  B7 因果: 只用當根與其前之資料
//  B8 區間之來源 opt.rangeSrc: 'hl'(預設, 即 B1 之定義)或 'close'(up(k) 取前 len 根之最高 Close、dn(k) 取最低 Close, 其餘皆同); 給了而不是此二值者 reject `invalid opt.rangeSrc: must be one of 'hl', 'close'`(K3 之例外, 決定突破之定義; 不改用預設、訊息不含傳入之值; undefined 與 null 為未給); 預設與未有此選項之版本逐位相同; close 之區間含於 hl 之區間 ⇒ hl 之突破必為 close 之突破, 反之不然


let msgArr = 'invalid arr: must have a positive finite High, Low and Close in every element'
let msgOrd = 'invalid arr: must have Low <= Close <= High in every element'
let msgNotArr = 'invalid arr: must be an array'
let msgKp = 'invalid opt.kp: must be an object of { len, cap } with a positive integer len and a positive integer cap'
let msgIv = 'invalid opt.intervalSec: must be a positive integer multiple of 60 up to 31536000'
let msgOpt = 'invalid opt: must be a readable object'

//P7, 日線之 len 7、cap 60(經確認之設定; 不在內建表)
let P7 = { kp: { '7day': { len: 7, cap: 60 } } }

//kpOf, 單一期別之 opt.kp
let kpOf = (len, cap) => ({ kp: { x: { len, cap } } })

//mkB, 由 [High, Low, Close] 組 K 線(time 為序號字串)
let mkB = (rows) => rows.map(([h, l, c], i) => ({ time: `t${String(i).padStart(4, '0')}`, High: h, Low: l, Close: c }))

//f64 與 u64, 同一塊記憶體之兩種視圖, 供取相鄰浮點數(僅用於正數)
let f64 = new Float64Array(1)
let u64 = new BigUint64Array(f64.buffer)
let nextUp = (x) => {
    f64[0] = x
    u64[0] += 1n
    return f64[0]
}
let nextDown = (x) => {
    f64[0] = x
    u64[0] -= 1n
    return f64[0]
}
let upBy = (x, k) => {
    let y = x
    for (let i = 0; i < k; i++) {
        y = nextUp(y)
    }
    return y
}

//refFlags, 參考解之一(依 B1 之定義式逐根判定, 不用滑動窗之技巧): flags[j] 為第 j 根是否為突破(j 小於 len 者恆為否); 前 len 根以 slice 取出再逐一比較
let refFlags = (arr, len) => {
    return arr.map((b, j) => {
        if (j < len) {
            return false
        }
        let w = arr.slice(j - len, j)
        let up = w.reduce((a, x) => (x.High > a ? x.High : a), -Infinity)
        let dn = w.reduce((a, x) => (x.Low < a ? x.Low : a), Infinity)
        return b.Close > up || b.Close < dn
    })
}

//refAge, 參考解之二(依 B1 之定義式): 第 t 根之值 = min(t − j, cap), j 為不大於 t 之最近一根突破根(自 t 往回找); 無突破根者為 NaN
let refAge = (flags, cap) => {
    let n = flags.length
    let out = new Array(n).fill(NaN)
    for (let t = 0; t < n; t++) {
        for (let j = t; j >= 0; j--) {
            if (flags[j]) {
                out[t] = Math.min(t - j, cap)
                break
            }
        }
    }
    return out
}
let refBreak = (arr, len, cap) => refAge(refFlags(arr, len), cap)

//refFlagsSrc, 參考解之一(B8; 依定義式逐根判定, 不用滑動窗之技巧): src 為 'hl'(前 len 根之 High 最大與 Low 最小)或 'close'(前 len 根之 Close 最大與最小); 前 len 根以 slice 取出再逐一比較
let refFlagsSrc = (arr, len, src) => {
    let hiOf = (x) => (src === 'close' ? x.Close : x.High)
    let loOf = (x) => (src === 'close' ? x.Close : x.Low)
    return arr.map((b, j) => {
        if (j < len) {
            return false
        }
        let w = arr.slice(j - len, j)
        let up = w.reduce((a, x) => (hiOf(x) > a ? hiOf(x) : a), -Infinity)
        let dn = w.reduce((a, x) => (loOf(x) < a ? loOf(x) : a), Infinity)
        return b.Close > up || b.Close < dn
    })
}
let refBreakSrc = (arr, len, cap, src) => refAge(refFlagsSrc(arr, len, src), cap)

//assertSameAsRef, 某期之 vs 與參考解逐位置相同(NaN 之位置即 vs 無值之位置; vs 須自第一個有值之位置起連續, time 對位)
let assertSameAsRef = (vs, arr, ref, msg) => {
    let n = arr.length
    assert.strictEqual(ref.length, n)
    let idx = new Map(arr.map((b, i) => [b.time, i]))
    assert.strictEqual(idx.size, n, `${msg} 前提: 輸入之 time 相異`)
    let got = new Array(n).fill(NaN)
    vs.forEach((v, k) => {
        let i = idx.get(v.time)
        assert.ok(i !== undefined, `${msg} 第 ${k} 筆 time 不在輸入內`)
        assert.ok(Number.isNaN(got[i]), `${msg} 第 ${k} 筆 time 重複`)
        got[i] = v.breakAge
    })
    for (let i = 0; i < n; i++) {
        assert.ok(Object.is(got[i], ref[i]), `${msg} 位置 ${i}: 實得 ${got[i]} 應為 ${ref[i]}`)
    }
    let first = ref.findIndex((x) => !Number.isNaN(x))
    assert.strictEqual(vs.length, first < 0 ? 0 : n - first, `${msg} 筆數(自第一次突破起連續)`)
    vs.forEach((v, k) => {
        assert.strictEqual(v.time, arr[first + k].time, `${msg} 第 ${k} 筆 time 對位`)
    })
}

//vsOf, 單一期別(kpOf)之 vs
let vsOf = async(arr, len, cap) => (await calcBreakAge(arr, 'Close', kpOf(len, cap)))[0].vs

//agesOf, 某期 vs 之 breakAge 序列
let agesOf = (vs) => vs.map((v) => v.breakAge)

//vsOfSrc, 單一期別(kpOf)並指定 opt.rangeSrc 之 vs(B8)
let vsOfSrc = async(arr, len, cap, src) => (await calcBreakAge(arr, 'Close', { ...kpOf(len, cap), rangeSrc: src }))[0].vs

//MSG_SRC, opt.rangeSrc 無效時之固定訊息(B8)
let msgSrc = `invalid opt.rangeSrc: must be one of 'hl', 'close'`

//snapBars, 快照用之確定性資料(只用四則運算、Math.floor、Math.max、Math.min 與整數線性同餘亂數, 不用超越函數; 與產生快照之腳本逐字相同): 隨機漫步, 分段切換低波動與高波動、向上與向下之漂移, 另有凍結段(與前一根逐值相同, 永不嚴格突破)
let snapBars = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    let left = 0
    let vol = 0.01
    let drift = 0
    let freeze = false
    for (let i = 0; i < n; i++) {
        if (left <= 0) {
            let r = rnd()
            freeze = r >= 0.85
            left = freeze ? 100 + Math.floor(rnd() * 700) : 20 + Math.floor(rnd() * 100)
            vol = r < 0.45 ? 0.002 : 0.02
            drift = r < 0.2 ? 0.004 : (r < 0.45 ? -0.004 : 0)
        }
        left--
        if (freeze && arr.length > 0) {
            //凍結段: 與前一根逐值相同(永不嚴格突破)
            let p = arr[arr.length - 1]
            arr.push({ time: `t${i}`, High: p.High, Low: p.Low, Close: p.Close })
            continue
        }
        let z = rnd() + rnd() + rnd() + rnd() - 2
        let cl = c * (1 + z * vol + drift)
        let hi = Math.max(c, cl) * (1 + rnd() * vol * 0.8)
        let lo = Math.min(c, cl) * (1 - rnd() * vol * 0.8)
        arr.push({ time: `t${i}`, High: hi, Low: lo, Close: cl })
        c = cl
    }
    return arr
}

//SNAPS, 逐位對拍快照: 以使用端經確認之兩個成品(日線之 len 7、cap 60 與 4 小時線之 len 42、cap 360, 其參數改為各組之值, 其餘逐字不變; 兩個成品於各組之輸出逐位相同)於 snapBars 所產之輸出, 取各根之值(無值以 n、其餘為 String(值))以逗號串接之 sha256; 快照不得以現行程式碼重產
let SNAPS = [
    { len: 7, cap: 60, n: 3000, seed: 2, nVal: 2993, first: 7, nZero: 719, nCap: 1360, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'f075b81c10bfe1a0bbb30231a02b99bbf4e9c512efe0b3babb529f9885f9ae09' },
    { len: 42, cap: 360, n: 3000, seed: 2, nVal: 2958, first: 42, nZero: 579, nCap: 637, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'a2ea8e74f5e6616597e791b092765cad778271c1f2289031e70f0461f2e327cb' },
    { len: 1, cap: 1, n: 1000, seed: 3, nVal: 999, first: 1, nZero: 464, nCap: 535, head: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'cdf22b9bd8519251b50542ff06b54eb35fda26d0b22db7fbac9231c5009eeb43' },
    { len: 3, cap: 5, n: 1200, seed: 4, nVal: 1197, first: 3, nZero: 118, nCap: 990, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '3e5902c933e35e030d381626115c5d3c029065f3743feedc05580d2a33e63806' },
    { len: 14, cap: 30, n: 2000, seed: 5, nVal: 1986, first: 14, nZero: 1229, nCap: 328, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '27dd3a176b5515ee5711afecbe4d60983cac55390568f6a7f01c5bb149ecbe7a' },
    { len: 84, cap: 300, n: 3000, seed: 6, nVal: 2916, first: 84, nZero: 426, nCap: 982, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'd89d4f34e5f4d1ee474ede885b2300d3bf74815e4191ec5eb62a800c1bdc0de8' },
    { len: 5, cap: 2, n: 800, seed: 7, nVal: 795, first: 5, nZero: 336, nCap: 447, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'f94bfe3b210027a69fef3d3c04ee545c20270c158440d8bc96abc409c06f15b4' },
    { len: 20, cap: 1000000, n: 2500, seed: 8, nVal: 2466, first: 34, nZero: 754, nCap: 0, head: [0, 1, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8], sha: '691710cf70480d9e4f75aa177e3caa7d8d6e9c7baed713685024cc166e8e99c7' },
]

//SNAPS_CLOSE, 逐位對拍快照(B8, opt.rangeSrc 為 'close'): 以使用端經確認之日線成品(收盤區間版: 以前段之最高與最低收盤為界, 其窗與上限之參數改為各組之值, 其餘逐字不變)於 snapBars 所產之輸出, 取各根之值(無值以 n、其餘為 String(值))以逗號串接之 sha256; 快照不得以現行程式碼重產
let SNAPS_CLOSE = [
    { len: 7, cap: 60, n: 3000, seed: 2, nVal: 2993, first: 7, nZero: 978, nCap: 1351, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '710aed2feca0b423b684eccfac6942a038c7a924cf78f425bc592b71d9b3cf89' },
    { len: 42, cap: 360, n: 3000, seed: 2, nVal: 2958, first: 42, nZero: 711, nCap: 635, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '313990d30270c08081fb6698ba094d1370f7f044a803c8d6ff85afc2751ce731' },
    { len: 1, cap: 1, n: 1000, seed: 3, nVal: 999, first: 1, nZero: 691, nCap: 308, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'cb5d552ae487c53255de549b3e9cc492cc43fa0214321561b09c57e73e6371e6' },
    { len: 3, cap: 5, n: 1200, seed: 4, nVal: 1197, first: 3, nZero: 200, nCap: 926, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '5d8cceed8b885720d0319a20f907abe02e951163b5dee5ad8472a3dd2804b933' },
    { len: 14, cap: 30, n: 2000, seed: 5, nVal: 1986, first: 14, nZero: 1332, nCap: 315, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '4961a588180a42cdc7ffbfd9cd4f1ee8d85a3a43b6ba6ffd039d734acf6b47da' },
    { len: 84, cap: 300, n: 3000, seed: 6, nVal: 2916, first: 84, nZero: 455, nCap: 980, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: '4bc9a103a3f9aece231b376bb44a73040b1fac6229bb648f50dea5bb8709b97b' },
    { len: 5, cap: 2, n: 800, seed: 7, nVal: 795, first: 5, nZero: 363, nCap: 411, head: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sha: 'dec31e9c00ec6c9c93f24c5ac927ccea8d824d95d0544871da684786d5c2582e' },
    { len: 20, cap: 1000000, n: 2500, seed: 8, nVal: 2479, first: 21, nZero: 842, nCap: 0, head: [0, 1, 2, 3, 4, 5, 0, 1, 0, 1, 2, 3], sha: '7232e9eadd5708b7f2ba5e486d1eeccb57728817a49a30be7aefcf0dd78d7e2b' },
]

//snapOf, 某組快照規格於指定來源之輸出摘要(筆數、首筆之索引、前 12 筆、值為 0 與達上限之筆數、sha256)
let snapOf = async(s, src) => {
    let a = snapBars(s.n, s.seed)
    let vs = await vsOfSrc(a, s.len, s.cap, src)
    let full = new Array(s.n).fill(NaN)
    vs.forEach((v) => {
        full[Number(v.time.slice(1))] = v.breakAge
    })
    return {
        nVal: vs.length,
        first: Number(vs[0].time.slice(1)),
        head: agesOf(vs).slice(0, 12),
        nZero: vs.filter((v) => v.breakAge === 0).length,
        nCap: vs.filter((v) => v.breakAge === s.cap).length,
        sha: crypto.createHash('sha256').update(full.map((v) => (Number.isNaN(v) ? 'n' : String(v))).join(',')).digest('hex'),
    }
}

//mkWick, 長影線之隨機漫步(收盤逐根小幅變動、上下影線長而不對稱, 故前段之 High 與 Low 常遠在收盤之外; 高低皆涵蓋收盤且為正)
let mkWick = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        c = Math.max(20, c + (rnd() - 0.5) * 4)
        arr.push({ time: `t${i}`, High: c + rnd() * rnd() * 12, Low: c - rnd() * rnd() * 12, Close: c })
    }
    return arr
}

//mkTied, 整數格點之資料: 高低收皆為整數且變動小, 故收盤常恰等於前段之最高或最低(鑑別嚴格不等)
let mkTied = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        c = Math.max(5, Math.min(195, c + Math.floor(rnd() * 5) - 2))
        arr.push({ time: `t${i}`, High: c + Math.floor(rnd() * 3), Low: c - Math.floor(rnd() * 3), Close: c })
    }
    return arr
}

//mkLine, 高低收全同之整數隨機漫步(每根無影線; 常重複前一根之值)
let mkLine = (n, seed) => {
    let rnd = mkRand(seed)
    let arr = []
    let c = 100
    for (let i = 0; i < n; i++) {
        c += Math.floor(rnd() * 3) - 1
        arr.push({ time: `t${i}`, High: c, Low: c, Close: c })
    }
    return arr
}

//mkStretch, 前 60 根為寬幅隨機(含上下突破), 第 60 根為大幅上破(High 200、Low 99、Close 190), 其後為逐值相同之窄幅根(High 101、Low 99、Close 100), 使其後長期不突破(值達上限)
let mkStretch = (n) => {
    let rnd = mkRand(5)
    let arr = []
    for (let i = 0; i < n; i++) {
        if (i < 60) {
            let c = 100 + (rnd() - 0.5) * 40
            arr.push({ time: `t${i}`, High: c + 1 + rnd() * 3, Low: c - 1 - rnd() * 3, Close: c })
        }
        else if (i === 60) {
            arr.push({ time: `t${i}`, High: 200, Low: 99, Close: 190 })
        }
        else {
            arr.push({ time: `t${i}`, High: 101, Low: 99, Close: 100 })
        }
    }
    return arr
}

//mkUlp, 以基準值之相鄰浮點數(1 ulp)為單位之隨機漫步: 價格 = base + k × ulp(base)(base 與其右側數個 ulp 同一個二進位區間, 乘加皆精確), 高低收之差皆為 ulp 之整數倍
let mkUlp = (n, seed, base) => {
    let u = nextUp(base) - base
    let rnd = mkRand(seed)
    let k = 0
    let arr = []
    for (let i = 0; i < n; i++) {
        k += Math.floor(rnd() * 5) - 2
        let ch = Math.floor(rnd() * 3)
        let cl = Math.floor(rnd() * 3)
        let c = base + k * u
        arr.push({ time: `t${i}`, High: base + (k + ch) * u, Low: base + (k - cl) * u, Close: c })
    }
    return arr
}

//SETS, 資料集(各組皆有上破與下破; 見「資料集之鑑別力」)
let SETS = {
    隨機: mkBars(500, 3),
    低波動: mkBars(500, 11, { vol: 0.003 }),
    震盪: genOhlc(400),
    上升: genUp(200),
    下降: genDown(200),
    整數格點: mkTied(600, 5),
    單線: mkLine(500, 7),
    凍結段: mkStretch(900),
    快照式: snapBars(900, 3),
}
let LENS = [1, 2, 3, 5, 7, 14, 42]
let CAPS = [1, 2, 5, 10, 60, 1000]

//SETS_B8, B8 之資料集: SETS 另加長影線之隨機漫步(前段之 High 與 Low 常遠在收盤之外, 兩種來源之結果相差大)
let SETS_B8 = { ...SETS, 長影線: mkWick(600, 21) }

//countSides, 某資料集於某 len 之上破、下破、收盤恰等於前段最高、收盤恰等於前段最低之根數
let countSides = (arr, len) => {
    let r = { up: 0, dn: 0, eqUp: 0, eqDn: 0 }
    for (let j = len; j < arr.length; j++) {
        let w = arr.slice(j - len, j)
        let up = Math.max(...w.map((x) => x.High))
        let dn = Math.min(...w.map((x) => x.Low))
        let c = arr[j].Close
        if (c > up) {
            r.up++
        }
        if (c < dn) {
            r.dn++
        }
        if (c === up) {
            r.eqUp++
        }
        if (c === dn) {
            r.eqDn++
        }
    }
    return r
}


//countSidesSrc, 某資料集於某 len 與某來源('hl' 或 'close')之上破、下破、收盤恰等於前段上界、收盤恰等於前段下界之根數
let countSidesSrc = (arr, len, src) => {
    let r = { up: 0, dn: 0, eqUp: 0, eqDn: 0 }
    for (let j = len; j < arr.length; j++) {
        let w = arr.slice(j - len, j)
        let up = Math.max(...w.map((x) => (src === 'close' ? x.Close : x.High)))
        let dn = Math.min(...w.map((x) => (src === 'close' ? x.Close : x.Low)))
        let c = arr[j].Close
        if (c > up) {
            r.up++
        }
        if (c < dn) {
            r.dn++
        }
        if (c === up) {
            r.eqUp++
        }
        if (c === dn) {
            r.eqDn++
        }
    }
    return r
}


describe('calcBreakAge', function() {

    let arr = mkBars(700, 3)

    it('資料集之鑑別力(前提): 隨機、低波動、震盪、整數格點、單線、快照式皆有上破與下破; 整數格點與單線有收盤恰等於前段最高、最低者(嚴格不等之案); 上升只有上破、下降只有下破; 凍結段有達上限者', function() {
        for (let nm of ['隨機', '低波動', '震盪', '整數格點', '單線', '快照式']) {
            let c = countSides(SETS[nm], 7)
            assert.ok(c.up > 0 && c.dn > 0, `${nm}: 上破 ${c.up}、下破 ${c.dn}`)
        }
        for (let nm of ['整數格點', '單線']) {
            let c = countSides(SETS[nm], 3)
            assert.ok(c.eqUp > 0 && c.eqDn > 0, `${nm}: 恰等於最高 ${c.eqUp}、恰等於最低 ${c.eqDn}`)
        }
        let up = countSides(SETS.上升, 7)
        let dn = countSides(SETS.下降, 7)
        assert.ok(up.up === 193 && up.dn === 0, JSON.stringify(up))
        assert.ok(dn.dn === 193 && dn.up === 0, JSON.stringify(dn))
        assert.ok(refBreak(SETS.凍結段, 42, 360).includes(360), '凍結段須有達上限者')
    })

    it('B5 回傳結構: 內建週期表只有 7day(42 根、上限 360)、各期之鍵為 period、len、vs, 各筆之欄為 time、breakAge(無他欄); 內建值同參考解(含達上限 360 者); 聚合匯出', async function() {
        let rrs = await calcBreakAge(arr, 'Close')
        assert.strictEqual(rrs.length, 1)
        assert.deepStrictEqual(Object.keys(rrs[0]), ['period', 'len', 'vs'])
        assert.strictEqual(rrs[0].period, '7day')
        assert.strictEqual(rrs[0].len, 42)
        assert.ok(rrs[0].vs.length > 400, `輸出筆數 ${rrs[0].vs.length}`)
        assertFiniteRrs(rrs, ['breakAge'], '內建表')
        assertSameAsRef(rrs[0].vs, arr, refBreak(arr, 42, 360), '內建表之值同窗 42、上限 360 之參考解')
        let st = SETS.凍結段
        let rs = (await calcBreakAge(st, 'Close'))[0].vs
        assertSameAsRef(rs, st, refBreak(st, 42, 360), '凍結段(內建表)')
        assert.ok(rs.some((v) => v.breakAge === 360), '內建表之上限 360 須實際生效')
        assert.ok(rs.every((v) => v.breakAge <= 360))
        assert.deepStrictEqual(rrs[0].vs, (await calcBreakAge(arr, 'Close', kpOf(42, 360)))[0].vs)
        assert.strictEqual(wdt.calcBreakAge, calcBreakAge)
        assert.strictEqual(typeof calcBreakAge(arr, 'Close').then, 'function')
        assert.deepStrictEqual(periodInfo('7day'), { period: '7day', bars: 42, spanSec: 42 * 14400 })
    })

    it('B1 手算例(JSDoc 之例): 9 根、len 2、cap 2 ⇒ 7 筆 0、1、2、0、1、2、2(第 4 根收盤恰等於前段最高 12 不算突破; 第 6 根下破; 第 9 根之齡 3 被封頂為 2)', async function() {
        let a = [
            { time: '2020-01-01T00:00:00', High: 10, Low: 8, Close: 9 },
            { time: '2020-01-02T00:00:00', High: 10, Low: 8, Close: 9 },
            { time: '2020-01-03T00:00:00', High: 12, Low: 9, Close: 11.5 },
            { time: '2020-01-04T00:00:00', High: 12.5, Low: 11, Close: 12 },
            { time: '2020-01-05T00:00:00', High: 12, Low: 10.5, Close: 11 },
            { time: '2020-01-06T00:00:00', High: 11.5, Low: 10, Close: 10.2 },
            { time: '2020-01-07T00:00:00', High: 10.5, Low: 10, Close: 10.1 },
            { time: '2020-01-08T00:00:00', High: 10.5, Low: 10, Close: 10.2 },
            { time: '2020-01-09T00:00:00', High: 10.5, Low: 10, Close: 10.3 },
        ]
        let rs = await calcBreakAge(a, 'Close', { kp: { '2day': { len: 2, cap: 2 } } })
        assert.deepStrictEqual(rs[0], {
            period: '2day',
            len: 2,
            vs: [
                { time: '2020-01-03T00:00:00', breakAge: 0 },
                { time: '2020-01-04T00:00:00', breakAge: 1 },
                { time: '2020-01-05T00:00:00', breakAge: 2 },
                { time: '2020-01-06T00:00:00', breakAge: 0 },
                { time: '2020-01-07T00:00:00', breakAge: 1 },
                { time: '2020-01-08T00:00:00', breakAge: 2 },
                { time: '2020-01-09T00:00:00', breakAge: 2 },
            ],
        })
        //不封頂(cap 極大)時第 9 根為 3
        assert.deepStrictEqual(agesOf(await vsOf(a, 2, 1000)), [0, 1, 2, 0, 1, 2, 3])
    })

    it('B1 對抗④窗之邊界: 嚴格不等(收盤恰等於前段最高或最低不算突破; 差 1 ulp 即算)、上下兩側對稱', async function() {
        for (let base of [100, 1e12, 1e-9]) {
            //前 3 根(len 3): 最高 High = up(base, 5)、最低 Low = base; 第 4 根收盤之各種情形(High 與 Low 令其涵蓋收盤)
            let hiMax = upBy(base, 5)
            let mk = (c4, h4 = null, l4 = null) => mkB([
                [upBy(base, 3), base, upBy(base, 2)],
                [hiMax, upBy(base, 1), upBy(base, 2)],
                [upBy(base, 4), upBy(base, 1), upBy(base, 3)],
                [h4 === null ? Math.max(c4, upBy(base, 4)) : h4, l4 === null ? Math.min(c4, upBy(base, 2)) : l4, c4],
            ])
            let at = async(a) => agesOf(await vsOf(a, 3, 10))
            //上緣: 恰等於 ⇒ 無突破(無值); 高 1 ulp ⇒ 突破; 低 1 ulp ⇒ 無突破
            assert.deepStrictEqual(await at(mk(hiMax)), [], `base ${base}: 收盤恰等於前段最高不算突破`)
            assert.deepStrictEqual(await at(mk(nextUp(hiMax))), [0], `base ${base}: 收盤高於前段最高 1 ulp 即突破`)
            assert.deepStrictEqual(await at(mk(upBy(base, 4))), [], `base ${base}: 低於前段最高 1 ulp 不突破`)
            //下緣: 前段最低 base; 收盤恰等於 base ⇒ 無突破; 低 1 ulp ⇒ 突破(base 取不到更小之正數者不適用, 此處 base 為正常數)
            assert.deepStrictEqual(await at(mk(base, upBy(base, 3), base)), [], `base ${base}: 收盤恰等於前段最低不算突破`)
            let below = nextDown(base)
            assert.ok(below < base && below > 0)
            assert.deepStrictEqual(await at(mk(below, upBy(base, 3), below)), [0], `base ${base}: 收盤低於前段最低 1 ulp 即突破`)
            assert.deepStrictEqual(await at(mk(upBy(base, 1), upBy(base, 3), base)), [], `base ${base}: 高於前段最低 1 ulp 不突破`)
        }
    })

    it('B1 對抗④窗之邊界: 前段區間 = 當根之前 len 根([k−len, k−1]): 含第 k−len 根、不含第 k−len−1 根、不含當根; 上緣(High 之尖峰)與下緣(Low 之谷底)各自逐一對照 len', async function() {
        //SIDES, 兩側之構造: 基準各根 [High 100, Low 90, Close 95](不突破); spike 為窗內之極端根(上緣: High 200; 下緣: Low 50); brk 為第 k 根之突破收盤(上緣 150、下緣 70, 皆越過基準之邊界 100 與 90 而未越過 spike 之邊界); cur 為「當根自帶 spike」之根(上緣 High 200、下緣 Low 40, 收盤同 brk)
        let SIDES = {
            上緣: { spike: [200, 90, 95], brk: [150, 90, 150], cur: [200, 90, 150] },
            下緣: { spike: [100, 50, 95], brk: [100, 70, 70], cur: [100, 40, 70] },
        }
        for (let [side, sd] of Object.entries(SIDES)) {
            for (let len of [1, 2, 3, 5, 14]) {
                let n = len + 8
                let base = () => Array.from({ length: n }, () => [100, 90, 95])
                for (let k = len + 1; k < n; k++) {
                    let tk = `t${String(k).padStart(4, '0')}`
                    //spike 於第 k−len 根(窗之第一根): 在窗內 ⇒ 第 k 根之收盤不突破
                    let r1 = base()
                    r1[k - len] = sd.spike
                    r1[k] = sd.brk
                    assert.ok(!refFlags(mkB(r1), len)[k], `${side} 前提: 參考解`)
                    let v1 = await vsOf(mkB(r1), len, 1000)
                    assert.ok(!v1.some((v) => v.time === tk && v.breakAge === 0), `${side} len ${len} k ${k}: spike 於第 k−len 根仍在窗內, 不得為突破`)
                    //spike 於第 k−len−1 根(窗外一根): 已出窗 ⇒ 第 k 根之收盤突破
                    let r2 = base()
                    r2[k - len - 1] = sd.spike
                    r2[k] = sd.brk
                    let hit = (await vsOf(mkB(r2), len, 1000)).find((v) => v.time === tk)
                    assert.ok(hit !== undefined && hit.breakAge === 0, `${side} len ${len} k ${k}: spike 於第 k−len−1 根已出窗, 須為突破`)
                    //spike 於當根本身: 當根不在窗內 ⇒ 突破(含當根之窗會使收盤落在其內而不突破)
                    let r3 = base()
                    r3[k] = sd.cur
                    let hit3 = (await vsOf(mkB(r3), len, 1000)).find((v) => v.time === tk)
                    assert.ok(hit3 !== undefined && hit3.breakAge === 0, `${side} len ${len} k ${k}: 當根不在窗內, 須為突破`)
                }
            }
        }
    })

    it('B2 起算與對抗④: 第一個可能突破者為輸入索引 len(其前之根無前段完整之 len 根, 縱收盤極端亦無值); n = len ⇒ []; n = len + 1 且突破 ⇒ 恰 1 筆(索引 len, 值 0); n = len + 1 而未突破 ⇒ []', async function() {
        for (let len of [1, 2, 5, 14, 42, 84]) {
            //前 len 根為平穩(High 100、Low 90、Close 95), 第 len 根收盤 150
            let rows = []
            for (let i = 0; i < len; i++) {
                rows.push([100, 90, 95])
            }
            //第 len−1 根(最後一根平穩根)之前之極端收盤不得產生值
            let ext = rows.map((r) => [...r])
            ext[len - 1] = [1000, 90, 1000]
            assert.deepStrictEqual(await vsOf(mkB(ext), len, 10), [], `len ${len} n = len ⇒ []`)
            assert.deepStrictEqual(await vsOf(mkB(rows), len, 10), [], `len ${len} n = len(平穩)⇒ []`)
            assert.deepStrictEqual(await vsOf(mkB(rows.slice(0, Math.max(0, len - 1))), len, 10), [], `len ${len} n = len−1 ⇒ []`)
            let hit = [...rows, [150, 90, 150]]
            assert.deepStrictEqual(await vsOf(mkB(hit), len, 10), [{ time: `t${String(len).padStart(4, '0')}`, breakAge: 0 }], `len ${len} n = len + 1 且突破`)
            let miss = [...rows, [100, 90, 95]]
            assert.deepStrictEqual(await vsOf(mkB(miss), len, 10), [], `len ${len} n = len + 1 而未突破`)
            let low = [...rows, [95, 50, 50]]
            assert.deepStrictEqual(await vsOf(mkB(low), len, 10), [{ time: `t${String(len).padStart(4, '0')}`, breakAge: 0 }], `len ${len} n = len + 1 且下破`)
        }
        //突破恰發生於索引 len 與 len + 1 之別: 索引 len 之前 len 根為 [0, len−1], 索引 len + 1 之前 len 根為 [1, len]
        let a = mkB([[100, 90, 95], [100, 90, 95], [100, 90, 95], [102, 91, 101], [102, 91, 101]])
        assert.deepStrictEqual(await vsOf(a, 3, 10), [{ time: 't0003', breakAge: 0 }, { time: 't0004', breakAge: 1 }])
    })

    it('B2 vs 之範圍: 自第一次突破之根起連續至最後一根(其前無值、其後無洞); 與參考解之有值與無值之位置逐一相同', async function() {
        for (let [nm, a] of Object.entries(SETS)) {
            for (let len of [3, 14]) {
                let vs = await vsOf(a, len, 1000)
                let ref = refBreak(a, len, 1000)
                let first = ref.findIndex((x) => !Number.isNaN(x))
                if (first >= 0) {
                    assert.ok(first >= len, `${nm} len ${len}: 第一次突破之索引 ${first} 須不小於 len`)
                    assert.strictEqual(vs[0].time, a[first].time, `${nm} len ${len} 首筆`)
                    assert.strictEqual(vs[0].breakAge, 0, `${nm} len ${len}: 首筆為突破之根, 值為 0`)
                    assert.strictEqual(vs.length, a.length - first, `${nm} len ${len} 連續至最後一根`)
                }
                else {
                    assert.deepStrictEqual(vs, [], `${nm} len ${len}`)
                }
            }
        }
    })

    it('B1/B3 與獨立參考解逐位置相同(定義式, 不用滑動窗): 9 組資料(上破、下破、等於邊界、凍結段) × len 7 種 × cap 6 種 = 378 格', async function() {
        let nCells = 0
        let nVals = 0
        for (let [nm, a] of Object.entries(SETS)) {
            for (let len of LENS) {
                let flags = refFlags(a, len)
                for (let cap of CAPS) {
                    let ref = refAge(flags, cap)
                    let vs = await vsOf(a, len, cap)
                    assertSameAsRef(vs, a, ref, `${nm} len ${len} cap ${cap}`)
                    nCells++
                    nVals += vs.length
                }
            }
        }
        assert.strictEqual(nCells, 378)
        assert.ok(nVals > 80000, `比對之筆數 ${nVals}`)
    })

    it('B1 上下兩側: 只上破、只下破、上下交錯; 任一側之突破皆重置齡為 0(最近一次突破不分方向)', async function() {
        //上升: 每根皆上破 ⇒ 全為 0; 下降: 每根皆下破 ⇒ 全為 0
        let up = await vsOf(SETS.上升, 5, 100)
        assert.strictEqual(up.length, 195)
        assert.ok(up.every((v) => v.breakAge === 0))
        let dn = await vsOf(SETS.下降, 5, 100)
        assert.strictEqual(dn.length, 195)
        assert.ok(dn.every((v) => v.breakAge === 0))
        //交錯: len 2; 第 2 根上破、第 4 根下破、第 6 根上破、中間之根於區間內
        let a = mkB([
            [10, 8, 9], [10, 8, 9],
            [12, 9, 11], //第 2 根: 11 > 10 上破
            [11, 9.5, 10], //第 3 根: 區間 [1, 2]: 最高 12 最低 8, 10 在內
            [10, 5, 6], //第 4 根: 區間 [2, 3]: 最高 12 最低 9, 6 < 9 下破
            [9, 7, 8], //第 5 根: 區間 [3, 4]: 最高 11 最低 5, 8 在內
            [14, 8, 13], //第 6 根: 區間 [4, 5]: 最高 10 最低 5, 13 > 10 上破
            [13, 11, 12], //第 7 根: 區間 [5, 6]: 最高 14 最低 7, 12 在內
        ])
        assert.deepStrictEqual(agesOf(await vsOf(a, 2, 100)), [0, 1, 0, 1, 0, 1])
        //上破後下破: 下破重置; 只上破未再下破: 持續累計
        let b = mkB([[10, 8, 9], [10, 8, 9], [12, 9, 11], [12, 10, 11], [12, 10, 11], [12, 10, 11], [12, 10, 11]])
        assert.deepStrictEqual(agesOf(await vsOf(b, 2, 100)), [0, 1, 2, 3, 4])
        //兩側各自之側別在其他資料集上亦各有重置(以參考解逐位置核對, 見 378 格案)
    })

    it('B3 對抗③參數之極端: len 1(窗為前一根)、cap 1(二元: 突破當根 0, 其餘 1)、cap 小於 len、cap 等於齡之邊界、cap 極大(不封頂 = 原始之齡)、len 大於一般(2000)', async function() {
        let a = SETS.快照式
        //len 1
        let r1 = await vsOf(a, 1, 1000)
        assertSameAsRef(r1, a, refBreak(a, 1, 1000), 'len 1')
        let manual = []
        let last = -1
        for (let i = 1; i < a.length; i++) {
            if (a[i].Close > a[i - 1].High || a[i].Close < a[i - 1].Low) {
                last = i
            }
            if (last >= 0) {
                manual.push(Math.min(i - last, 1000))
            }
        }
        assert.deepStrictEqual(agesOf(r1), manual, 'len 1 逐根手算(窗為前一根)')
        //cap 1: 只有 0 與 1, 且 0 之位置恰為突破之根
        let c1 = await vsOf(a, 7, 1)
        assert.ok(c1.every((v) => v.breakAge === 0 || v.breakAge === 1))
        let flags7 = refFlags(a, 7)
        let first7 = flags7.findIndex((f) => f)
        c1.forEach((v, k) => {
            assert.strictEqual(v.breakAge === 0, flags7[first7 + k], `cap 1 第 ${first7 + k} 根`)
        })
        //cap 小於 len(cap 3、len 10)
        assertSameAsRef(await vsOf(a, 10, 3), a, refBreak(a, 10, 3), 'cap 小於 len')
        //cap 等於齡之邊界: 單次突破後之齡依序 0、1、2、3、…; cap 2 時為 0、1、2、2、2; cap 3 時為 0、1、2、3、3
        let seq = mkB([[10, 8, 9], [10, 8, 9], [12, 9, 11], [12, 9.5, 11], [12, 9.5, 11], [12, 9.5, 11], [12, 9.5, 11], [12, 9.5, 11]])
        assert.deepStrictEqual(agesOf(await vsOf(seq, 2, 2)), [0, 1, 2, 2, 2, 2])
        assert.deepStrictEqual(agesOf(await vsOf(seq, 2, 3)), [0, 1, 2, 3, 3, 3])
        assert.deepStrictEqual(agesOf(await vsOf(seq, 2, 4)), [0, 1, 2, 3, 4, 4])
        assert.deepStrictEqual(agesOf(await vsOf(seq, 2, 5)), [0, 1, 2, 3, 4, 5])
        assert.deepStrictEqual(agesOf(await vsOf(seq, 2, 6)), [0, 1, 2, 3, 4, 5])
        //cap 極大: 不封頂, 等於原始之齡(自參考解之 cap 為 Infinity)
        for (let cap of [Number.MAX_SAFE_INTEGER, '9007199254740991', 1e15]) {
            let vs = await vsOf(SETS.凍結段, 7, cap)
            assertSameAsRef(vs, SETS.凍結段, refBreak(SETS.凍結段, 7, Infinity), `cap ${cap}`)
            assert.ok(Math.max(...agesOf(vs)) > 360, '凍結段之齡可達數百')
        }
        //len 大於一般
        let big = snapBars(6000, 9)
        assertSameAsRef(await vsOf(big, 2000, 500), big, refBreak(big, 2000, 500), 'len 2000')
        assertSameAsRef(await vsOf(big, 5999, 500), big, refBreak(big, 5999, 500), 'len 5999(n − 1)')
        assert.deepStrictEqual(await vsOf(big, 6000, 500), [], 'len = n ⇒ []')
        assert.deepStrictEqual(await vsOf(big, 9999, 500), [], 'len > n ⇒ []')
    })

    it('B3 對抗②退化之輸入: 平坦序列(永不嚴格突破)⇒ [](任何 len 與 cap); 高低收全同之隨機漫步(每根無影線); 單根、兩根、筆數不足、空陣列; 常數段後之單次突破', async function() {
        //平坦: genFlat(High = Low = Close = 100) 與逐根相同之寬窄 K 線
        for (let a of [genFlat(300), mkB(Array.from({ length: 300 }, () => [101, 99, 100])), mkB(Array.from({ length: 300 }, () => [100, 100, 100]))]) {
            for (let len of [1, 2, 7, 42, 299]) {
                for (let cap of [1, 5, 1000]) {
                    assert.deepStrictEqual(await vsOf(a, len, cap), [], `平坦 len ${len} cap ${cap}`)
                }
            }
        }
        //高低收全同之隨機漫步: 與參考解逐位置相同, 且有突破(上破與下破皆有)
        let line = SETS.單線
        for (let len of [1, 3, 14]) {
            let vs = await vsOf(line, len, 60)
            assertSameAsRef(vs, line, refBreak(line, len, 60), `單線 len ${len}`)
            assert.ok(vs.length > 300, `單線 len ${len} 筆數 ${vs.length}`)
        }
        //單根、兩根、筆數不足
        let one = mkB([[100, 90, 95]])
        for (let len of [1, 2, 42]) {
            assert.deepStrictEqual(await vsOf(one, len, 10), [], `單根 len ${len}`)
            assert.deepStrictEqual(await vsOf(mkB([[100, 90, 95], [200, 90, 200]]), len, 10), len === 1 ? [{ time: 't0001', breakAge: 0 }] : [], `兩根 len ${len}`)
            assert.deepStrictEqual(await vsOf([], len, 10), [], `空陣列 len ${len}`)
        }
        //常數段後之單次突破: 其後逐根累計
        let rows = Array.from({ length: 50 }, () => [101, 99, 100])
        rows.push([120, 99, 119]) //第 50 根: 突破
        for (let i = 0; i < 20; i++) {
            rows.push([121, 119, 120]) //窗內有 120 以下: 120 不高於前段最高 120(第 51 根起窗含第 50 根 High 120)
        }
        let vs = await vsOf(mkB(rows), 10, 1000)
        assert.strictEqual(vs[0].time, 't0050')
        assert.strictEqual(vs[0].breakAge, 0)
        assertSameAsRef(vs, mkB(rows), refBreak(mkB(rows), 10, 1000), '常數段後之突破')
    })

    it('B4 對抗①大偏移而小變異: 價格 5e-324(非正規數)、1e-9、100、1e12、1e15、1e300 附近、高低收相鄰僅 1 ulp 之序列 ⇒ 突破判定與位置同手算(比較只看大小、不受量級與相對差影響)', async function() {
        for (let base of [5e-324, 1e-9, 100, 1e12, 1e15, 1e300]) {
            let u = (k) => upBy(base, k)
            //len 3; 第 3 根收盤 = 前段最高 ⇒ 不突破; 第 4 根收盤高於前段最高 1 ulp ⇒ 上破; 第 5 根收盤 = 窗內最低之 1 ulp 以下 ⇒ 下破; 第 6 根收盤 = 前段最低 ⇒ 不突破(齡 1)
            let a = mkB([
                [u(2), base, u(1)],
                [u(3), u(1), u(2)],
                [u(2), u(1), u(2)],
                [u(3), u(2), u(3)], //第 3 根: 前段 [0, 2]: 最高 u(3)、最低 base; 收盤 u(3) 恰等於最高 ⇒ 不突破
                [u(4), u(3), u(4)], //第 4 根: 前段 [1, 3]: 最高 u(3)、最低 u(1); 收盤 u(4) 高 1 ulp ⇒ 上破
                [u(1), base, base], //第 5 根: 前段 [2, 4]: 最高 u(4)、最低 u(1); 收盤 base 低 1 ulp ⇒ 下破
                [u(1), base, base], //第 6 根: 前段 [3, 5]: 最高 u(4)、最低 base; 收盤 base 恰等於最低 ⇒ 不突破
            ])
            assert.deepStrictEqual(await vsOf(a, 3, 100), [{ time: 't0004', breakAge: 0 }, { time: 't0005', breakAge: 0 }, { time: 't0006', breakAge: 1 }], `base ${base}`)
            assert.deepStrictEqual(refBreak(a, 3, 100).filter((x) => !Number.isNaN(x)), [0, 0, 1], `base ${base} 前提: 參考解`)
        }
        //大偏移 + 小變異之隨機漫步(價格 = base + k × 1 ulp): 與參考解逐位置相同
        for (let base of [1e12, 1e-9, 100]) {
            let a = mkUlp(400, 4, base)
            for (let len of [1, 3, 14]) {
                let c = countSides(a, len)
                assert.ok(c.up > 0 && c.dn > 0 && c.eqUp > 0 && c.eqDn > 0, `base ${base} len ${len} 前提: ${JSON.stringify(c)}`)
                assertSameAsRef(await vsOf(a, len, 60), a, refBreak(a, len, 60), `ulp 漫步 base ${base} len ${len}`)
            }
        }
        //以 2 之冪等比縮放(精確)輸出不變
        let p = SETS.隨機
        let base = agesOf(await vsOf(p, 7, 60))
        for (let s of [2 ** -40, 2 ** 40, 1]) {
            let q = p.map((b) => ({ ...b, High: b.High * s, Low: b.Low * s, Close: b.Close * s }))
            assert.deepStrictEqual(agesOf(await vsOf(q, 7, 60)), base, `縮放 ${s}`)
        }
    })

    it('B1 窗同 calcDonchian 之 opt.excludeCurrent 為 true: 以其 dcPctB 大於 1 或小於 0 判定之突破位置, 推得之齡逐位相同(三種 len)', async function() {
        let a = SETS.隨機
        for (let len of [3, 7, 14]) {
            let dc = (await calcDonchian(a, 'Close', { excludeCurrent: true, kp: { x: len } }))[0].vs
            assert.strictEqual(dc.length, a.length - len)
            let out = []
            let last = -1
            dc.forEach((v, k) => {
                let i = len + k
                assert.strictEqual(v.time, a[i].time)
                if (v.dcPctB > 1 || v.dcPctB < 0) {
                    last = i
                }
                if (last >= 0) {
                    out.push({ time: v.time, breakAge: Math.min(i - last, 60) })
                }
            })
            assert.ok(out.length > 100)
            assert.deepStrictEqual(await vsOf(a, len, 60), out, `len ${len}`)
        }
    })

    it('B1 路徑相依程度低: 起點較晚之序列, 有值之處與完整序列逐位相同, 差別只在「第一次突破前無值」較晚結束(其起點後 len 根內之突破不計); 每根之值只取決於其前 cap + len 根與「是否曾有突破」', async function() {
        let a = SETS.快照式
        let len = 7
        let cap = 60
        let full = refBreak(a, len, cap)
        let flags = refFlags(a, len)
        let nMissingWhileFull = 0
        for (let s of [1, 5, 37, 200, 450]) {
            let sub = a.slice(s)
            let vs = await vsOf(sub, len, cap)
            let got = new Array(a.length).fill(NaN)
            vs.forEach((v) => {
                got[Number(v.time.slice(1))] = v.breakAge
            })
            for (let t = s; t < a.length; t++) {
                //有突破之根於 [s + len, t] ⟺ 該序列於第 t 根有值
                let any = false
                for (let j = s + len; j <= t; j++) {
                    if (flags[j]) {
                        any = true
                        break
                    }
                }
                assert.strictEqual(!Number.isNaN(got[t]), any, `起點 ${s} 第 ${t} 根有值與否`)
                if (any) {
                    assert.ok(Object.is(got[t], full[t]), `起點 ${s} 第 ${t} 根: ${got[t]} 應同完整序列之 ${full[t]}`)
                }
                else if (!Number.isNaN(full[t])) {
                    nMissingWhileFull++
                }
            }
        }
        assert.ok(nMissingWhileFull > 0, '前提: 有「完整序列有值而較晚起點尚無值」之位置(鑑別)')
    })

    it('B1 逐位對拍快照: 與使用端經確認之兩個成品(日線 len 7、cap 60 與 4 小時線 len 42、cap 360, 及其參數變體)於確定性合成資料所產之輸出逐位相同(8 組, 共 16,310 筆)', async function() {
        let tot = 0
        for (let s of SNAPS) {
            let a = snapBars(s.n, s.seed)
            let vs = await vsOf(a, s.len, s.cap)
            let full = new Array(s.n).fill(NaN)
            vs.forEach((v) => {
                full[Number(v.time.slice(1))] = v.breakAge
            })
            let tag = `len ${s.len} cap ${s.cap}`
            assert.strictEqual(vs.length, s.nVal, `${tag} 筆數`)
            assert.strictEqual(Number(vs[0].time.slice(1)), s.first, `${tag} 第一筆之索引`)
            assert.deepStrictEqual(agesOf(vs).slice(0, 12), s.head, `${tag} 前 12 筆`)
            assert.strictEqual(vs.filter((v) => v.breakAge === 0).length, s.nZero, `${tag} 值為 0 之筆數`)
            assert.strictEqual(vs.filter((v) => v.breakAge === s.cap).length, s.nCap, `${tag} 達上限之筆數`)
            let sha = crypto.createHash('sha256').update(full.map((v) => (Number.isNaN(v) ? 'n' : String(v))).join(',')).digest('hex')
            assert.strictEqual(sha, s.sha, `${tag} sha256`)
            tot += vs.length
        }
        assert.strictEqual(tot, 16310, '快照筆數')
    })

    it('B7 只用當根(含)以前之資料: 第 t 根之後依根而異地改動, 其前之輸出逐值不變而其後有變; 以第 t 根截斷之輸出同完整序列之前段', async function() {
        await assertCausal((a) => calcBreakAge(a, 'Close', P7), arr, 300, [100, 280, 450, 600], 'len 7')
        await assertCausal((a) => calcBreakAge(a, 'Close'), arr, 400, [380, 450, 600], '內建 42 根')
        let a2 = mkBars(300, 9)
        await assertCausal((a) => calcBreakAge(a, 'Close', { kp: { x: { len: 3, cap: 5 }, y: { len: 1, cap: 2 } } }), a2, 100, [60, 130], '小參數兩期')
    })

    it('B2 輸出皆為有限整數(0 ~ cap): 隨機、震盪、單調上升、單調下降、定值、凍結段 × len × cap, 各筆之欄為 time、breakAge', async function() {
        let sets = { 隨機: arr, 震盪: genOhlc(500), 上升: genUp(500), 下降: genDown(500), 定值: genFlat(500), 凍結段: SETS.凍結段 }
        for (let [nm, a] of Object.entries(sets)) {
            for (let [len, cap] of [[1, 1], [7, 60], [42, 360], [42, 5], [200, 1000]]) {
                let rrs = await calcBreakAge(a, 'Close', kpOf(len, cap))
                assertFiniteRrs(rrs, ['breakAge'], `${nm} len ${len} cap ${cap}`)
                for (let v of rrs[0].vs) {
                    assert.ok(Number.isInteger(v.breakAge) && v.breakAge >= 0 && v.breakAge <= cap, `${nm} len ${len} cap ${cap}: ${v.breakAge}`)
                }
                if (nm === '定值') {
                    assert.deepStrictEqual(rrs[0].vs, [], `${nm} len ${len} cap ${cap}`)
                }
            }
        }
    })

    it('B6 輸入檢核: High、Low、Close 須為正之有限數(任一根無效整批 reject, 不略過該根亦不輸出 NaN; 訊息不含輸入值)', async function() {
        for (let fld of ['High', 'Low', 'Close']) {
            for (let bad of [0, -5, NaN, Infinity, -Infinity, '100', null, undefined, true, {}, [], 10n]) {
                //第 0 根、中間、最後一根各一案(最後一根位於最後一次突破之後)
                for (let k of [0, 30, 59]) {
                    let a = mkBars(60, 2)
                    a[k] = { ...a[k], [fld]: bad }
                    await assert.rejects(calcBreakAge(a, 'Close', P7), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根`)
                    await assert.rejects(calcBreakAge(a, 'Close'), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根(內建表)`)
                }
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: -987654.321 }
        await assert.rejects(calcBreakAge(a1, 'Close'), (e) => e.message === msgArr && !e.message.includes('987654'))
        //缺欄位、元素非物件
        for (let fld of ['High', 'Low', 'Close']) {
            let a = mkBars(60, 2).map((v) => {
                let w = { ...v }
                delete w[fld]
                return w
            })
            await assert.rejects(calcBreakAge(a, 'Close'), (e) => e.message === msgArr, `缺 ${fld}`)
        }
        await assert.rejects(calcBreakAge([null, ...mkBars(60, 2)], 'Close'), (e) => e.message === msgArr)
        await assert.rejects(calcBreakAge([...mkBars(60, 2), 5], 'Close'), (e) => e.message === msgArr)
    })

    it('B6 高低須涵蓋收盤(Low <= Close <= High): 違反者(Low 大於 High、Close 高於 High、Close 低於 Low, 含差 1 ulp)整批 reject(訊息固定、不含值), 任一根(首、中、末)皆然; 恰在邊界(Close = High、Close = Low、High = Low = Close)可; 欄位檢核先於次序檢核(同一根), 較前之根先判', async function() {
        //[High, Low, Close]
        let bads = [
            [100, 100.0000001, 100], //Low > High
            [100, 101, 100.5], //Low > High(Close 在兩者之間亦拒)
            [105, 98, 106], //Close > High
            [105, 98, 97], //Close < Low
            [105, 98, nextUp(105)], //Close 高於 High 僅 1 ulp
            [105, nextUp(98), 98], //Close 低於 Low 僅 1 ulp
        ]
        assert.ok(bads[4][2] > 105 && nextDown(bads[4][2]) === 105 && bads[5][1] > 98 && nextDown(bads[5][1]) === 98, '1 ulp 之構造(恰差一個相鄰浮點數)')
        for (let k of [0, 30, 59]) {
            for (let [h, l, c] of bads) {
                let a = mkBars(60, 2)
                a[k] = { ...a[k], High: h, Low: l, Close: c }
                await assert.rejects(calcBreakAge(a, 'Close', P7), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根`)
                await assert.rejects(calcBreakAge(a, 'Close'), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根(內建表)`)
            }
        }
        //訊息不含輸入值
        let a1 = mkBars(60, 2)
        a1[20] = { ...a1[20], High: 987654.321, Low: 100, Close: 1000000 }
        await assert.rejects(calcBreakAge(a1, 'Close'), (e) => e.message === msgOrd && !e.message.includes('987654') && !e.message.includes('1000000'))
        //恰在邊界者可
        for (let [h, l, c] of [[105, 98, 105], [105, 98, 98], [100, 100, 100]]) {
            let a = mkBars(60, 2)
            a[10] = { ...a[10], High: h, Low: l, Close: c }
            assertSameAsRef(await vsOf(a, 7, 60), a, refBreak(a, 7, 60), `邊界 [${h}, ${l}, ${c}]`)
        }
        //同一根: 欄位無效之訊息先於次序
        let a2 = mkBars(60, 2)
        a2[10] = { ...a2[10], High: 100, Low: 101, Close: NaN }
        await assert.rejects(calcBreakAge(a2, 'Close'), (e) => e.message === msgArr)
        //不同根: 較前之根先判
        let a3 = mkBars(60, 2)
        a3[10] = { ...a3[10], High: 100, Low: 101 }
        a3[20] = { ...a3[20], Close: NaN }
        await assert.rejects(calcBreakAge(a3, 'Close'), (e) => e.message === msgOrd)
        let a4 = mkBars(60, 2)
        a4[10] = { ...a4[10], Close: NaN }
        a4[20] = { ...a4[20], High: 100, Low: 101 }
        await assert.rejects(calcBreakAge(a4, 'Close'), (e) => e.message === msgArr)
    })

    it('B6 無資料與非陣列: [] ⇒ 回期別而 vs 為空; 非陣列值(未給、null、{}、數字、布林、字串、函數、Map、類陣列物件)⇒ reject `invalid arr: must be an array`(排程第 880 項); key 不使用、不檢核', async function() {
        assert.deepStrictEqual(await calcBreakAge([], 'Close'), [{ period: '7day', len: 42, vs: [] }])
        for (let a of [null, undefined, {}, 0, 5, true, NaN, '', (x) => x, 'abc', new Map([[1, 2]]), { a: 1 }, { length: 0 }]) {
            await assert.rejects(calcBreakAge(a, 'Close'), (e) => e.message === msgNotArr, labelOf(a))
        }
        let base = await calcBreakAge(arr, 'Close', P7)
        for (let k of [undefined, null, '', 5, true, {}, [], 'Nope', 'Open', Symbol('s')]) {
            assert.deepStrictEqual(await calcBreakAge(arr, k, P7), base, `key ${labelOf(k)}`)
        }
    })

    it('B6 只讀 High、Low、Close: 無 Open、Volumn 等欄者照算; time 原樣帶出(不檢核, 缺者為 undefined); 純函式: 重複呼叫一致且不改動輸入', async function() {
        let slim = arr.map((v) => ({ time: v.time, High: v.High, Low: v.Low, Close: v.Close }))
        assert.deepStrictEqual(await calcBreakAge(slim, 'Close', P7), await calcBreakAge(arr, 'Close', P7))
        let noTime = slim.map((v, i) => ({ High: v.High, Low: v.Low, Close: v.Close, time: i % 3 === 0 ? { x: i } : undefined }))
        let rt = (await calcBreakAge(noTime, 'Close', P7))[0]
        assert.ok(rt.vs.length > 400)
        let a = (await calcBreakAge(slim, 'Close', P7))[0]
        let first = arr.findIndex((b) => b.time === a.vs[0].time)
        rt.vs.forEach((v, i) => {
            assert.strictEqual(v.breakAge, a.vs[i].breakAge)
            assert.strictEqual(v.time, noTime[first + i].time)
        })
        let snap = JSON.stringify(arr)
        let r1 = await calcBreakAge(arr, 'Close')
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close'), r1)
        assert.strictEqual(JSON.stringify(arr), snap)
    })

    it('B5 opt.intervalSec: 期別標籤 = 根數 × 每根秒數(42 根), 根數、上限與各值不變(含達上限者); periodInfo 回對應根數; 無效 ⇒ reject(先於 opt.kp 與資料之檢核)', async function() {
        let st = SETS.凍結段
        let base = (await calcBreakAge(st, 'Close'))[0]
        assert.ok(base.vs.some((v) => v.breakAge === 360))
        let labels = {}
        for (let iv of [60, 900, 3600, 14400, '14400', 43200, 86400, 604800, 31536000]) {
            let r = (await calcBreakAge(st, 'Close', { intervalSec: iv }))[0]
            let sec = Number(iv)
            labels[sec] = r.period
            assert.strictEqual(r.period, spanLabelOf(42 * sec), `intervalSec ${iv} 標籤`)
            assert.strictEqual(r.len, 42)
            assert.deepStrictEqual(r.vs, base.vs, `intervalSec ${iv} vs`)
            assert.deepStrictEqual(periodInfo(r.period, { intervalSec: sec }), { period: r.period, bars: 42, spanSec: 42 * sec })
        }
        assert.deepStrictEqual(labels[14400], '7day')
        assert.deepStrictEqual(labels[86400], '42day')
        assert.deepStrictEqual(labels[3600], '42hr')
        assert.deepStrictEqual(labels[900], '630m')
        //opt.kp 給了時不換算(標籤與根數、上限原樣)
        let rk = await calcBreakAge(arr, 'Close', { intervalSec: 86400, kp: { '7day': { len: 7, cap: 60 } } })
        assert.deepStrictEqual(rk, await calcBreakAge(arr, 'Close', P7))
        //無效: 先於 opt.kp 與資料
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        for (let v of [0, -60, 59, 90, 1.5, 31536060, 'abc', '', NaN, Infinity, true, [], {}]) {
            await assert.rejects(calcBreakAge(arr, 'Close', { intervalSec: v }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)}`)
            await assert.rejects(calcBreakAge(bad, 'Close', { intervalSec: v, kp: { a: 5 } }), (e) => e.message === msgIv, `intervalSec ${labelOf(v)} 先於 kp 與資料`)
        }
    })

    it('B5 opt.kp: 標籤、根數與上限原樣採用(數字字串轉數值, 他鍵忽略)、各期獨立, 結果同參考解; 多期之鍵序同輸入', async function() {
        let rrs = await calcBreakAge(arr, 'Close', { kp: { a: { len: 5, cap: 3 }, b: { len: '14', cap: '60' }, c: { len: 30, cap: ' 7 ', other: 'x' }, d: { len: 1, cap: 1000 } } })
        assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 5], ['b', 14], ['c', 30], ['d', 1]])
        assertSameAsRef(rrs[0].vs, arr, refBreak(arr, 5, 3), 'a')
        assertSameAsRef(rrs[1].vs, arr, refBreak(arr, 14, 60), 'b')
        assertSameAsRef(rrs[2].vs, arr, refBreak(arr, 30, 7), 'c')
        assertSameAsRef(rrs[3].vs, arr, refBreak(arr, 1, 1000), 'd')
        //數字字串與數值同值(輸出為數值)
        assert.deepStrictEqual(rrs[1].vs, await vsOf(arr, 14, 60))
        assert.deepStrictEqual(rrs[2].vs, await vsOf(arr, 30, 7))
        assert.ok(rrs[2].vs.every((v) => typeof v.breakAge === 'number'))
        for (let cap of ['5', ' 5 ', '+5']) {
            assert.deepStrictEqual(await vsOf(arr, 7, cap), await vsOf(arr, 7, 5), `cap ${JSON.stringify(cap)}`)
            assert.ok((await vsOf(arr, 7, cap)).every((v) => typeof v.breakAge === 'number' && v.breakAge <= 5))
        }
        //相異之上限相異之輸出(並列不錯置)
        let r2 = await calcBreakAge(arr, 'Close', { kp: { lo: { len: 7, cap: 2 }, hi: { len: 7, cap: 200 } } })
        assert.notDeepStrictEqual(r2[0].vs, r2[1].vs)
        assert.deepStrictEqual(r2[0].vs, await vsOf(arr, 7, 2))
        assert.deepStrictEqual(r2[1].vs, await vsOf(arr, 7, 200))
        //len 相異之並列
        let r3 = await calcBreakAge(arr, 'Close', { kp: { s: { len: 3, cap: 60 }, l: { len: 30, cap: 60 } } })
        assert.notDeepStrictEqual(r3[0].vs, r3[1].vs)
        //len 大於筆數 ⇒ vs 為 []; len 為 1 可
        assert.deepStrictEqual(await vsOf(arr.slice(0, 30), 31, 10), [])
        assert.ok((await vsOf(arr, 1, 10)).length > 600)
    })

    it('B5 opt.kp 之值不適用於本指標 ⇒ reject(K3 之例外: 週期表是呼叫端指定之口徑): 正整數(無上限)、缺 len、缺 cap、cap 無效(0、負、小數、非有限、非數字字串、布林、物件等)', async function() {
        for (let kp of [{ a: 5 }, { a: '5' }, { a: { len: 5 } }, { a: { cap: 5 } }, { a: {} }, { a: { len: 5, cap: undefined } }, { a: { len: 5, cap: null } }, { a: 5, b: { len: 5, cap: 5 } }, { a: { len: 5, cap: 5 }, b: 3 }, { a: { len: 5, mult: 1 } }]) {
            await assert.rejects(calcBreakAge(arr, 'Close', { kp }), (e) => e.message === msgKp, `kp ${JSON.stringify(kp)}`)
        }
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        for (let cap of [0, -1, -1e-9, '0', '-1', 1.5, '1.5', 0.1, '0.5', NaN, Infinity, -Infinity, 'abc', '', ' ', 'Infinity', '1e999', '0x10', '1,5', '-', 'NP', true, false, [], [5], {}, 10n, Object(5), Symbol('s'), () => 5, rv.proxy, 2 ** 53, '9007199254740993']) {
            await assert.rejects(calcBreakAge(arr, 'Close', kpOf(7, cap)), (e) => e.message === msgKp, `cap ${labelOf(cap)}`)
            //並列有效期別時亦拒(整張表先檢)
            await assert.rejects(calcBreakAge(arr, 'Close', { kp: { ok: { len: 5, cap: 5 }, x: { len: 7, cap } } }), (e) => e.message === msgKp, `並列 cap ${labelOf(cap)}`)
        }
        //先於資料之檢核
        let bad = mkBars(60, 2)
        bad[3] = { ...bad[3], Close: -1 }
        await assert.rejects(calcBreakAge(bad, 'Close', { kp: { a: { len: 5 } } }), (e) => e.message === msgKp)
        //合格之邊界值
        for (let cap of [1, 2, 60, 1e6, Number.MAX_SAFE_INTEGER, '1', ' 3 ', '+2', '9007199254740991']) {
            let r = await calcBreakAge(arr, 'Close', kpOf(7, cap))
            assert.ok(r[0].vs.length > 0 && r[0].vs.every((v) => Number.isInteger(v.breakAge)), `cap ${labelOf(cap)}`)
        }
    })

    it('B5 opt.kp 非預期之輸入視為未給(同其他 calc 之週期表): 非物件、空物件、len 為 0、負、非整數、非數字字串者, 整張表改用內建表, 不 reject; opt.debug 恰為 true 時警告一次(固定詞彙、不含值)', async function() {
        let base = await calcBreakAge(arr, 'Close')
        for (let kp of [{}, 'x', 4, [4], null, undefined, true, { a: 0 }, { a: -4 }, { a: 1.5 }, { a: 'abc' }, { a: { len: 0, cap: 5 } }, { a: { len: -5, cap: 5 } }, { a: { len: 1.5, cap: 5 } }, { a: { len: 'abc', cap: 5 } }, { a: { len: 5, cap: 5 }, b: 0 }, { a: { len: 5, cap: 5 }, b: { len: 0, cap: 5 } }]) {
            assert.deepStrictEqual(await calcBreakAge(arr, 'Close', { kp }), base, `kp ${JSON.stringify(kp)}`)
        }
        getOptReader.resetWarned()
        let logs = []
        let funLog = (msg, meta) => {
            logs.push({ msg, meta })
        }
        for (let k = 0; k < 2; k++) {
            assert.deepStrictEqual(await calcBreakAge(arr, 'Close', { kp: { secretLabel: { len: 0, cap: 5 } }, debug: true, funLog }), base)
        }
        assert.strictEqual(logs.length, 1)
        assert.deepStrictEqual(logs[0].meta, { fn: 'w-data-trade calcBreakAge', reason: 'invalid', key: 'kp' }) //第 934 項: 本函數之讀取器傳給 resolvePeriods, 警告標籤為本函數
        assert.ok(logs[0].msg.startsWith('[w-data-trade calcBreakAge] invalid opt.kp: '), logs[0].msg)
        assert.ok(!logs[0].msg.includes('secretLabel'))
        getOptReader.resetWarned()
    })

    it('B6 opt 各型: undefined、null、{}、Object.create(null) 取預設; 無其他選項(cap、len、mult、excludeCurrent、window 等鍵不影響); 非一般物件 ⇒ reject, 先於資料之檢核', async function() {
        let base = await calcBreakAge(arr, 'Close')
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close', undefined), base)
        for (let opt of [null, {}, Object.create(null), { intervalSec: null }, { intervalSec: undefined }, { kp: undefined }, { cap: 5 }, { len: 3, window: 2, debug: 'x' }, { excludeCurrent: true, mult: 2 }, { threshold: 0.5 }]) {
            assert.deepStrictEqual(await calcBreakAge(arr, 'Close', opt), base, `opt ${labelOf(opt)}`)
        }
        class Foo {}
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        let bads = [['陣列', []], ['數字', 5], ['字串', 'x'], ['布林', false], ['函數', () => {}], ['Map', new Map()], ['類別實例', new Foo()], ['已撤銷之 Proxy', rv.proxy]]
        let bad = mkB([[1, 2, -3]])
        for (let [nm, opt] of bads) {
            await assert.rejects(calcBreakAge(arr, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm}`)
            await assert.rejects(calcBreakAge(bad, 'Close', opt), (e) => e.message === msgOpt, `opt ${nm} 先於資料`)
        }
    })

    it('B5 期別表之特殊鍵名: __proto__、constructor、length 等作期別標籤照常(同一般鍵名之輸出, period 即鍵名)', async function() {
        let ref = (await calcBreakAge(arr, 'Close', kpOf(7, 60)))[0]
        for (let key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'length']) {
            let kp = Object.create(Object.prototype)
            Object.defineProperty(kp, key, { value: { len: 7, cap: 60 }, enumerable: true, writable: true, configurable: true })
            let rs = await calcBreakAge(arr, 'Close', { kp })
            assert.strictEqual(rs.length, 1, key)
            assert.strictEqual(rs[0].period, key)
            assert.deepStrictEqual({ ...rs[0], period: 'x' }, ref, key)
        }
    })

    it('B8 手算例: 前段之影線使 hl 之區間較寬 ⇒ close 突破而 hl 未突破(上緣與下緣各一); len 2、cap 10 時 hl 為 0、1、2、0、1、2, close 為 0、1、0、0、1、0; len 1 時 close 來源為「收盤異於前一根之收盤」', async function() {
        let a = mkB([
            [10, 8, 9],
            [10, 8, 9],
            [14, 9, 11], //第 2 根: 前段 [0, 1]; hl 為 [8, 10], close 為 [9, 9]; 收盤 11 ⇒ 兩者皆上破
            [12, 10, 10.5], //第 3 根: 前段 [1, 2]; hl 為 [8, 14], close 為 [9, 11]; 10.5 皆在內
            [12.5, 10.5, 12], //第 4 根: 前段 [2, 3]; hl 為 [9, 14](第 2 根之影線 High 14), close 為 [10.5, 11]; 收盤 12 ⇒ hl 在內、close 上破
            [12, 9, 9.5], //第 5 根: 前段 [3, 4]; hl 為 [10, 12.5], close 為 [10.5, 12]; 收盤 9.5 ⇒ 兩者皆下破
            [10, 9.2, 9.8], //第 6 根: 前段 [4, 5]; hl 為 [9, 12.5], close 為 [9.5, 12]; 9.8 皆在內
            [9.9, 9, 9.4], //第 7 根: 前段 [5, 6]; hl 為 [9, 12](第 5 根之影線 Low 9), close 為 [9.5, 9.8]; 收盤 9.4 ⇒ hl 在內、close 下破
        ])
        let times = ['t0002', 't0003', 't0004', 't0005', 't0006', 't0007']
        let hl = await vsOfSrc(a, 2, 10, 'hl')
        let cl = await vsOfSrc(a, 2, 10, 'close')
        assert.deepStrictEqual(hl.map((v) => v.time), times)
        assert.deepStrictEqual(cl.map((v) => v.time), times)
        assert.deepStrictEqual(agesOf(hl), [0, 1, 2, 0, 1, 2])
        assert.deepStrictEqual(agesOf(cl), [0, 1, 0, 0, 1, 0])
        //不給 opt.rangeSrc 同 hl
        assert.deepStrictEqual(await vsOf(a, 2, 10), hl)
        //手算與參考解一致
        assertSameAsRef(hl, a, refBreakSrc(a, 2, 10, 'hl'), '手算例 hl')
        assertSameAsRef(cl, a, refBreakSrc(a, 2, 10, 'close'), '手算例 close')
        //len 1: 前段為前一根; hl 來源為「收盤越過前一根之高低」, close 來源為「收盤異於前一根之收盤」(等於不算突破)
        let b = mkB([[10, 8, 9], [10, 8, 9.5], [10, 8, 9.5], [10, 8, 9], [11, 8, 10.5]])
        assert.deepStrictEqual(await vsOfSrc(b, 1, 10, 'hl'), [{ time: 't0004', breakAge: 0 }])
        assert.deepStrictEqual(await vsOfSrc(b, 1, 10, 'close'), [{ time: 't0001', breakAge: 0 }, { time: 't0002', breakAge: 1 }, { time: 't0003', breakAge: 0 }, { time: 't0004', breakAge: 0 }])
    })

    it('B8 資料集之鑑別力(前提): 隨機、震盪、整數格點、快照式、長影線有「close 突破而 hl 未突破」之根, 反向(hl 突破而 close 未突破)於各資料集皆為 0; 單線(高低收全同)兩來源全同; 整數格點與單線之 close 來源有收盤恰等於前段上界與下界者(嚴格不等之案); 長影線與快照式之 close 來源有上破與下破', function() {
        for (let nm of ['隨機', '震盪', '整數格點', '快照式', '長影線']) {
            let fh = refFlagsSrc(SETS_B8[nm], 7, 'hl')
            let fc = refFlagsSrc(SETS_B8[nm], 7, 'close')
            let onlyClose = fc.filter((f, i) => f && !fh[i]).length
            let onlyHl = fh.filter((f, i) => f && !fc[i]).length
            assert.ok(onlyClose > 0, `${nm}: 只有 close 突破之根 ${onlyClose}`)
            assert.strictEqual(onlyHl, 0, `${nm}: 只有 hl 突破之根 ${onlyHl}`)
        }
        assert.deepStrictEqual(refFlagsSrc(SETS_B8.單線, 7, 'hl'), refFlagsSrc(SETS_B8.單線, 7, 'close'))
        for (let nm of ['整數格點', '單線']) {
            let c = countSidesSrc(SETS_B8[nm], 3, 'close')
            assert.ok(c.eqUp > 0 && c.eqDn > 0, `${nm}: close 來源恰等於上界 ${c.eqUp}、恰等於下界 ${c.eqDn}`)
        }
        for (let nm of ['長影線', '快照式']) {
            let c = countSidesSrc(SETS_B8[nm], 7, 'close')
            assert.ok(c.up > 0 && c.dn > 0, `${nm}: close 來源上破 ${c.up}、下破 ${c.dn}`)
        }
    })

    it('B8 與獨立參考解逐位置相同(定義式, 不用滑動窗): 10 組資料 × 2 種來源 × len 7 種 × cap 6 種 = 840 格(hl 為明給)', async function() {
        let nCells = 0
        let nVals = { hl: 0, close: 0 }
        for (let [nm, a] of Object.entries(SETS_B8)) {
            for (let len of LENS) {
                for (let src of ['hl', 'close']) {
                    let flags = refFlagsSrc(a, len, src)
                    for (let cap of CAPS) {
                        let vs = await vsOfSrc(a, len, cap, src)
                        assertSameAsRef(vs, a, refAge(flags, cap), `${nm} ${src} len ${len} cap ${cap}`)
                        nCells++
                        nVals[src] += vs.length
                    }
                }
            }
        }
        assert.strictEqual(nCells, 840)
        assert.ok(nVals.close > 80000 && nVals.hl > 80000, `比對之筆數 ${JSON.stringify(nVals)}`)
    })

    it('B8 預設不變: 不給、undefined、null、明給 hl 之輸出(含各期之 period 與 len)逐位相同; 明給 hl 於改前即有之 8 組快照(sha256)逐位相同', async function() {
        let nCells = 0
        for (let [nm, a] of Object.entries(SETS_B8)) {
            for (let [len, cap] of [[7, 60], [42, 360], [1, 1], [3, 2], [14, 1000]]) {
                let base = await calcBreakAge(a, 'Close', kpOf(len, cap))
                for (let v of [undefined, null, 'hl']) {
                    assert.deepStrictEqual(await calcBreakAge(a, 'Close', { ...kpOf(len, cap), rangeSrc: v }), base, `${nm} len ${len} cap ${cap} rangeSrc ${labelOf(v)}`)
                    nCells++
                }
            }
            //內建表
            assert.deepStrictEqual(await calcBreakAge(a, 'Close', { rangeSrc: 'hl' }), await calcBreakAge(a, 'Close'), `${nm} 內建表`)
        }
        assert.strictEqual(nCells, 150)
        for (let s of SNAPS) {
            assert.deepStrictEqual(await snapOf(s, 'hl'), { nVal: s.nVal, first: s.first, head: s.head, nZero: s.nZero, nCap: s.nCap, sha: s.sha }, `hl len ${s.len} cap ${s.cap} 快照`)
        }
    })

    it('B8 逐位對拍快照(close): 與使用端經確認之日線成品(收盤區間版)於確定性合成資料所產之輸出逐位相同(8 組, 共 16,323 筆); 與 hl 之快照相異(鑑別)', async function() {
        let tot = 0
        SNAPS_CLOSE.forEach((s, i) => {
            assert.notStrictEqual(s.sha, SNAPS[i].sha, `前提: close 與 hl 於第 ${i} 組之輸出相異`)
        })
        for (let s of SNAPS_CLOSE) {
            let r = await snapOf(s, 'close')
            assert.deepStrictEqual(r, { nVal: s.nVal, first: s.first, head: s.head, nZero: s.nZero, nCap: s.nCap, sha: s.sha }, `close len ${s.len} cap ${s.cap} 快照`)
            tot += r.nVal
        }
        assert.strictEqual(tot, 16323, '快照筆數')
    })

    it('B8 關係式: close 區間含於 hl 區間 ⇒ close 有值之位置為 hl 之超集、兩者皆有值處 close 之值不大於 hl 之值、hl 為 0 之根 close 亦為 0; 把 High 與 Low 代換為 Close 後 hl 同原資料之 close(以 hl 之路徑對拍 close); 2 之冪縮放輸出不變', async function() {
        let nPos = 0
        let nStrict = 0
        for (let [nm, a] of Object.entries(SETS_B8)) {
            let flat = a.map((b) => ({ ...b, High: b.Close, Low: b.Close }))
            for (let [len, cap] of [[1, 1000], [3, 60], [7, 60], [14, 5], [42, 360]]) {
                let h = await vsOfSrc(a, len, cap, 'hl')
                let c = await vsOfSrc(a, len, cap, 'close')
                assert.ok(c.length >= h.length, `${nm} len ${len}: close 之筆數 ${c.length} 不得少於 hl 之 ${h.length}`)
                let off = c.length - h.length
                h.forEach((v, k) => {
                    assert.strictEqual(c[off + k].time, v.time, `${nm} len ${len} 第 ${k} 筆 time 對位`)
                    assert.ok(c[off + k].breakAge <= v.breakAge, `${nm} len ${len} ${v.time}: close ${c[off + k].breakAge} 不得大於 hl ${v.breakAge}`)
                    if (v.breakAge === 0) {
                        assert.strictEqual(c[off + k].breakAge, 0, `${nm} len ${len} ${v.time}: hl 突破者 close 亦突破`)
                    }
                    if (c[off + k].breakAge < v.breakAge) {
                        nStrict++
                    }
                })
                nPos += h.length
                //代換: 無影線之資料, 兩來源皆同原資料之 close
                assert.deepStrictEqual(await vsOfSrc(flat, len, cap, 'hl'), c, `${nm} len ${len} 代換後 hl`)
                assert.deepStrictEqual(await vsOfSrc(flat, len, cap, 'close'), c, `${nm} len ${len} 代換後 close`)
            }
        }
        assert.ok(nPos > 20000 && nStrict > 1000, `比對之位置 ${nPos}、close 較小之位置 ${nStrict}`)
        //2 之冪縮放(精確): close 之輸出不變
        let p = SETS_B8.長影線
        let base = agesOf(await vsOfSrc(p, 7, 60, 'close'))
        for (let s of [2 ** -40, 2 ** 40, 1]) {
            let q = p.map((b) => ({ ...b, High: b.High * s, Low: b.Low * s, Close: b.Close * s }))
            assert.deepStrictEqual(agesOf(await vsOfSrc(q, 7, 60, 'close')), base, `縮放 ${s}`)
        }
    })

    it('B8 對抗①大偏移而小變異(close 來源): 收盤僅差 1 ulp 而影線極寬(hl 全無突破)⇒ 價格 5e-324、1e-9、100、1e12、1e15、1e300 附近之 close 突破判定同手算; ulp 隨機漫步與參考解逐位置相同; 1e12 附近與 100 附近之半單位格點(皆精確)輸出逐位相同', async function() {
        for (let base of [5e-324, 1e-9, 100, 1e12, 1e15, 1e300]) {
            let u = (k) => upBy(base, k)
            //收盤之階為 1、2、2、2、3、2、1、1 個 ulp; 影線恆為 [base, u(10)] ⇒ 收盤皆在 hl 區間內
            let a = mkB([1, 2, 2, 2, 3, 2, 1, 1].map((k) => [u(10), base, u(k)]))
            assert.deepStrictEqual(await vsOfSrc(a, 3, 100, 'hl'), [], `base ${base}: 影線極寬 ⇒ hl 無突破(前提)`)
            //第 3 根收盤 = 前段最高收盤 ⇒ 不突破; 第 4 根高 1 ulp ⇒ 上破; 第 5 根 = 前段最低收盤 ⇒ 不突破(齡 1); 第 6 根低 1 ulp ⇒ 下破; 第 7 根 = 前段最低收盤 ⇒ 不突破(齡 1)
            assert.deepStrictEqual(await vsOfSrc(a, 3, 100, 'close'), [
                { time: 't0004', breakAge: 0 }, { time: 't0005', breakAge: 1 }, { time: 't0006', breakAge: 0 }, { time: 't0007', breakAge: 1 },
            ], `base ${base}`)
            assert.deepStrictEqual(refBreakSrc(a, 3, 100, 'close').filter((x) => !Number.isNaN(x)), [0, 1, 0, 1], `base ${base} 前提: 參考解`)
        }
        //大偏移 + 小變異之隨機漫步(價格 = base + k × 1 ulp; 影線 0 ~ 2 ulp): close 來源與參考解逐位置相同
        for (let base of [1e12, 1e-9, 100]) {
            let a = mkUlp(400, 4, base)
            for (let len of [1, 3, 14]) {
                let c = countSidesSrc(a, len, 'close')
                assert.ok(c.up > 0 && c.dn > 0 && c.eqUp > 0 && c.eqDn > 0, `base ${base} len ${len} 前提: ${JSON.stringify(c)}`)
                assertSameAsRef(await vsOfSrc(a, len, 60, 'close'), a, refBreakSrc(a, len, 60, 'close'), `ulp 漫步 close base ${base} len ${len}`)
            }
        }
        //半單位格點: 價格 = base + 0.5 × j(j 為小整數, 於 1e12 與 100 附近皆為精確之浮點數), 兩個量級之輸出逐位相同(只比較、與量級無關)
        let walk = (base) => {
            let rnd = mkRand(9)
            let j = 0
            return Array.from({ length: 500 }, (_, i) => {
                j = Math.max(-40, Math.min(40, j + Math.floor(rnd() * 5) - 2))
                let ch = Math.floor(rnd() * 4)
                let cl = Math.floor(rnd() * 4)
                return { time: `t${i}`, High: base + 0.5 * (j + ch), Low: base + 0.5 * (j - cl), Close: base + 0.5 * j }
            })
        }
        for (let src of ['close', 'hl']) {
            let big = await vsOfSrc(walk(1e12), 7, 60, src)
            let small = await vsOfSrc(walk(100), 7, 60, src)
            assert.ok(big.length > 400, `${src}: 筆數 ${big.length}`)
            assert.deepStrictEqual(agesOf(big), agesOf(small), `${src}: 1e12 附近與 100 附近`)
            assertSameAsRef(big, walk(1e12), refBreakSrc(walk(1e12), 7, 60, src), `${src} 1e12 附近`)
        }
        assert.notDeepStrictEqual(agesOf(await vsOfSrc(walk(1e12), 7, 60, 'close')), agesOf(await vsOfSrc(walk(1e12), 7, 60, 'hl')), '前提: 兩來源於此資料不同')
    })

    it('B8 對抗②退化之輸入(close 來源): 高低收全同之漫步兩來源全同; 全同之 K 線與收盤恆定而影線隨機 ⇒ 兩來源皆 []; 收盤於 100 與 101 交替(恆等於前段上界或下界) ⇒ len 不小於 2 時為 [](嚴格不等)、len 1 時 close 為逐根 0 而 hl(影線寬)為 []; 凍結段之 close 達上限', async function() {
        //高低收全同之漫步: 兩來源逐位相同
        let line = SETS_B8.單線
        for (let len of [1, 3, 14]) {
            let c = await vsOfSrc(line, len, 60, 'close')
            assert.deepStrictEqual(c, await vsOfSrc(line, len, 60, 'hl'), `單線 len ${len}`)
            assertSameAsRef(c, line, refBreakSrc(line, len, 60, 'close'), `單線 close len ${len}`)
            assert.ok(c.length > 300, `單線 len ${len} 筆數 ${c.length}`)
        }
        //全同之 K 線、收盤恆定而影線隨機
        let rnd = mkRand(31)
        let constClose = mkB(Array.from({ length: 300 }, () => [100 + rnd() * 5, 100 - rnd() * 5, 100]))
        for (let a of [genFlat(300), mkB(Array.from({ length: 300 }, () => [101, 99, 100])), constClose]) {
            for (let src of ['hl', 'close']) {
                for (let len of [1, 2, 7, 42, 299]) {
                    for (let cap of [1, 5, 1000]) {
                        assert.deepStrictEqual(await vsOfSrc(a, len, cap, src), [], `平坦或恆定 ${src} len ${len} cap ${cap}`)
                    }
                }
            }
        }
        //收盤於 100 與 101 交替
        let alt = (hi, lo) => mkB(Array.from({ length: 200 }, (_, i) => [hi(i), lo(i), i % 2 === 0 ? 100 : 101]))
        let tight = alt((i) => (i % 2 === 0 ? 100 : 101), (i) => (i % 2 === 0 ? 100 : 101)) //無影線
        let wide = alt(() => 103, () => 98) //影線恆為 [98, 103]
        for (let len of [2, 3, 7, 50]) {
            for (let a of [tight, wide]) {
                for (let src of ['hl', 'close']) {
                    assert.deepStrictEqual(await vsOfSrc(a, len, 10, src), [], `交替 ${src} len ${len}: 收盤恆等於前段上界或下界, 不突破`)
                }
            }
        }
        let all0 = await vsOfSrc(tight, 1, 10, 'close')
        assert.strictEqual(all0.length, 199)
        assert.ok(all0.every((v) => v.breakAge === 0), 'len 1: 收盤逐根異於前一根 ⇒ 逐根突破')
        assert.deepStrictEqual(await vsOfSrc(tight, 1, 10, 'hl'), all0, '無影線: 兩來源相同')
        assert.deepStrictEqual(await vsOfSrc(wide, 1, 10, 'hl'), [], 'len 1 影線寬: hl 無突破')
        assert.deepStrictEqual(await vsOfSrc(wide, 1, 10, 'close'), all0, 'len 1 影線寬: close 逐根突破')
        //凍結段: close 來源亦達上限(與參考解逐位置相同)
        let st = SETS_B8.凍結段
        let vs = await vsOfSrc(st, 42, 360, 'close')
        assertSameAsRef(vs, st, refBreakSrc(st, 42, 360, 'close'), '凍結段 close')
        assert.ok(vs.some((v) => v.breakAge === 360), '凍結段 close 須有達上限者')
    })

    it('B8 對抗③參數之極端(close 來源): len 1(前段為前一根之收盤 ⇒ 突破 ⟺ 收盤異於前一根)、cap 1(二元: 突破當根為 0、其餘 1)、cap 小於 len、cap 極大(不封頂)、len 2000 與 n − 1、len 等於 n 與大於 n ⇒ []', async function() {
        let a = SETS_B8.快照式
        //len 1 逐根手算
        let r1 = await vsOfSrc(a, 1, 1000, 'close')
        let manual = []
        let last = -1
        for (let i = 1; i < a.length; i++) {
            if (a[i].Close !== a[i - 1].Close) {
                last = i
            }
            if (last >= 0) {
                manual.push(Math.min(i - last, 1000))
            }
        }
        assert.deepStrictEqual(agesOf(r1), manual, 'len 1 逐根手算(收盤異於前一根)')
        assertSameAsRef(r1, a, refBreakSrc(a, 1, 1000, 'close'), 'len 1')
        //cap 1: 只有 0 與 1, 且 0 之位置恰為突破之根
        let c1 = await vsOfSrc(a, 7, 1, 'close')
        assert.ok(c1.every((v) => v.breakAge === 0 || v.breakAge === 1))
        let flags7 = refFlagsSrc(a, 7, 'close')
        let first7 = flags7.findIndex((f) => f)
        c1.forEach((v, k) => {
            assert.strictEqual(v.breakAge === 0, flags7[first7 + k], `cap 1 第 ${first7 + k} 根`)
        })
        //cap 小於 len
        assertSameAsRef(await vsOfSrc(a, 10, 3, 'close'), a, refBreakSrc(a, 10, 3, 'close'), 'cap 小於 len')
        //cap 極大: 不封頂
        for (let cap of [Number.MAX_SAFE_INTEGER, '9007199254740991', 1e15]) {
            let vs = await vsOfSrc(SETS_B8.凍結段, 7, cap, 'close')
            assertSameAsRef(vs, SETS_B8.凍結段, refBreakSrc(SETS_B8.凍結段, 7, Infinity, 'close'), `cap ${cap}`)
            assert.ok(Math.max(...agesOf(vs)) > 360, '凍結段之齡可達數百')
        }
        //len 大於一般
        let big = snapBars(6000, 9)
        assertSameAsRef(await vsOfSrc(big, 2000, 500, 'close'), big, refBreakSrc(big, 2000, 500, 'close'), 'len 2000')
        assertSameAsRef(await vsOfSrc(big, 5999, 500, 'close'), big, refBreakSrc(big, 5999, 500, 'close'), 'len 5999(n − 1)')
        assert.deepStrictEqual(await vsOfSrc(big, 6000, 500, 'close'), [], 'len = n ⇒ []')
        assert.deepStrictEqual(await vsOfSrc(big, 9999, 500, 'close'), [], 'len > n ⇒ []')
        //筆數不足與空陣列
        for (let len of [1, 2, 42]) {
            assert.deepStrictEqual(await vsOfSrc(mkB([[100, 90, 95]]), len, 10, 'close'), [], `單根 len ${len}`)
            assert.deepStrictEqual(await vsOfSrc(mkB([[100, 90, 95], [200, 90, 200]]), len, 10, 'close'), len === 1 ? [{ time: 't0001', breakAge: 0 }] : [], `兩根 len ${len}`)
            assert.deepStrictEqual(await vsOfSrc([], len, 10, 'close'), [], `空陣列 len ${len}`)
        }
    })

    it('B8 對抗④選項之無效值: opt.rangeSrc 給了而不是 \'hl\' 或 \'close\'(大小寫、空白、其他字串、原型鏈之名稱、非字串、包裝物件)⇒ reject 固定訊息(不含傳入之值、不改用預設、debug 為 true 亦不警告); undefined 與 null 為未給; 存取器拋錯亦 reject(不洩漏)', async function() {
        let bads = ['HL', 'Hl', 'CLOSE', 'Close', 'high', 'low', 'hlc', 'ohlc', 'open', 'High', ' hl', 'hl ', ' close', 'close ', 'hl\n', '', ' ', 'hl,close', 'close|hl', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'length', 0, 1, -1, NaN, Infinity, true, false, [], ['close'], ['hl'], {}, { rangeSrc: 'close' }, Object('close'), Object('hl'), 10n, Symbol('close'), () => 'close']
        let base = await calcBreakAge(arr, 'Close', P7)
        let logs = []
        for (let v of bads) {
            await assert.rejects(calcBreakAge(arr, 'Close', { ...P7, rangeSrc: v }), (e) => e.message === msgSrc, `rangeSrc ${labelOf(v)}`)
            await assert.rejects(calcBreakAge(arr, 'Close', { ...P7, rangeSrc: v, debug: true, funLog: (m) => logs.push(m) }), (e) => e.message === msgSrc, `rangeSrc ${labelOf(v)} debug`)
        }
        assert.deepStrictEqual(logs, [], 'debug 為 true 時 reject 亦不警告')
        //訊息不含傳入之值
        await assert.rejects(calcBreakAge(arr, 'Close', { rangeSrc: 'SENTINEL-rs42' }), (e) => e.message === msgSrc && !e.message.includes('SENTINEL'))
        //未給: undefined 與 null
        for (let v of [undefined, null]) {
            assert.deepStrictEqual(await calcBreakAge(arr, 'Close', { ...P7, rangeSrc: v }), base, `rangeSrc ${labelOf(v)} 視為未給`)
        }
        //合格: hl 同預設, close 不同(鑑別前提)
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close', { ...P7, rangeSrc: 'hl' }), base)
        assert.notDeepStrictEqual(await calcBreakAge(arr, 'Close', { ...P7, rangeSrc: 'close' }), base, '前提: 兩來源於此資料不同')
        //次序: arr 之型別、opt 本身、opt.intervalSec、opt.kp 之檢核先於 opt.rangeSrc, opt.rangeSrc 先於各根之檢核
        let badData = mkBars(60, 2)
        badData[20] = { ...badData[20], Close: NaN }
        await assert.rejects(calcBreakAge(badData, 'Close', { rangeSrc: 'x' }), (e) => e.message === msgSrc, 'rangeSrc 無效先於資料')
        await assert.rejects(calcBreakAge(badData, 'Close', { rangeSrc: 'close' }), (e) => e.message === msgArr, 'rangeSrc 有效時資料之訊息照舊')
        await assert.rejects(calcBreakAge(null, 'Close', { rangeSrc: 'x' }), (e) => e.message === msgNotArr)
        await assert.rejects(calcBreakAge(arr, 'Close', { rangeSrc: 'x', intervalSec: 'abc' }), (e) => e.message === msgIv)
        await assert.rejects(calcBreakAge(arr, 'Close', { rangeSrc: 'x', kp: { a: 5 } }), (e) => e.message === msgKp)
        await assert.rejects(calcBreakAge(arr, 'Close', { rangeSrc: 'x', kp: { a: { len: 5, cap: 0 } } }), (e) => e.message === msgKp)
        let rv = Proxy.revocable({}, {})
        rv.revoke()
        for (let o of [[], 5, 'x', () => {}, new Map(), rv.proxy, Object.create({ rangeSrc: 'close' })]) {
            await assert.rejects(calcBreakAge(arr, 'Close', o), (e) => e.message === msgOpt, `opt ${labelOf(o)}`)
        }
        //存取器拋錯: reject 固定訊息(不洩漏拋出之訊息)
        let o = { ...P7 }
        Object.defineProperty(o, 'rangeSrc', {
            enumerable: true,
            get() {
                throw new Error('SECRET-boom')
            },
        })
        await assert.rejects(calcBreakAge(arr, 'Close', o), (e) => e.message === msgSrc && !e.message.includes('SECRET'))
        //無原型之一般物件與凍結之 opt 可用, 不改寫呼叫端之 opt
        let rc = await calcBreakAge(arr, 'Close', { ...P7, rangeSrc: 'close' })
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close', Object.assign(Object.create(null), { ...P7, rangeSrc: 'close' })), rc)
        let frozen = Object.freeze({ ...P7, rangeSrc: 'close' })
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close', frozen), rc)
        assert.strictEqual(JSON.stringify(frozen), JSON.stringify({ ...P7, rangeSrc: 'close' }))
        //opt.rangeSrc 只讀一次(與 opt.kp、opt.intervalSec、opt.debug 各一次; V11, 第 934 項)
        let reads = []
        let px = new Proxy({ ...P7, rangeSrc: 'close', intervalSec: 86400 }, {
            getOwnPropertyDescriptor(t, k) {
                reads.push(k)
                return Reflect.getOwnPropertyDescriptor(t, k)
            },
        })
        assert.deepStrictEqual(await calcBreakAge(arr, 'Close', px), rc)
        for (let k of ['rangeSrc', 'kp', 'intervalSec', 'debug']) {
            assert.strictEqual(reads.filter((x) => x === k).length, 1, `opt.${k} 只讀一次`)
        }
    })

    it('B8 與 opt.intervalSec、opt.kp、多期並用: 標籤、len 與輸出之欄不因來源而變; 各期共用同一來源且各期獨立(同單期呼叫); 日線 len 7、cap 60 之設定', async function() {
        let st = SETS_B8.長影線
        //intervalSec: 根數與上限不變、標籤換算
        let rk = (await calcBreakAge(st, 'Close', { intervalSec: 86400, rangeSrc: 'close' }))[0]
        assert.strictEqual(rk.period, '42day')
        assert.strictEqual(rk.len, 42)
        assert.deepStrictEqual(rk.vs, (await calcBreakAge(st, 'Close', { rangeSrc: 'close' }))[0].vs)
        assert.deepStrictEqual(Object.keys(rk), ['period', 'len', 'vs'])
        assert.deepStrictEqual(Object.keys(rk.vs[0]), ['time', 'breakAge'])
        //多期
        let kp = { a: { len: 3, cap: 5 }, b: { len: '14', cap: '60' }, c: { len: 30, cap: 7 }, d: { len: 1, cap: 1000 } }
        let rrs = await calcBreakAge(st, 'Close', { kp, rangeSrc: 'close' })
        assert.deepStrictEqual(rrs.map((r) => [r.period, r.len]), [['a', 3], ['b', 14], ['c', 30], ['d', 1]])
        for (let [i, len, cap] of [[0, 3, 5], [1, 14, 60], [2, 30, 7], [3, 1, 1000]]) {
            assert.deepStrictEqual(rrs[i].vs, await vsOfSrc(st, len, cap, 'close'), `期 ${i} 同單期呼叫`)
            assertSameAsRef(rrs[i].vs, st, refBreakSrc(st, len, cap, 'close'), `期 ${i}`)
        }
        assert.notDeepStrictEqual(rrs, await calcBreakAge(st, 'Close', { kp, rangeSrc: 'hl' }), '前提: 兩來源於此資料不同')
        //期別值內之 rangeSrc 鍵忽略(他鍵忽略): 各期只依頂層之 opt.rangeSrc(與同期無此鍵者逐位相同)
        let kpX = { x: { len: 7, cap: 60, rangeSrc: 'hl' }, y: { len: 7, cap: 60 }, z: { len: 7, cap: 60, rangeSrc: 'close' } }
        for (let [o, src] of [[{ kp: kpX, rangeSrc: 'close' }, 'close'], [{ kp: kpX }, 'hl'], [{ kp: kpX, rangeSrc: 'hl' }, 'hl']]) {
            let rx = await calcBreakAge(st, 'Close', o)
            let want = await vsOfSrc(st, 7, 60, src)
            for (let r of rx) {
                assert.deepStrictEqual(r.vs, want, `期 ${r.period} 依頂層 ${src}`)
            }
        }
        //日線 len 7、cap 60
        let r7 = await calcBreakAge(st, 'Close', { ...P7, rangeSrc: 'close' })
        assert.deepStrictEqual(r7.map((r) => [r.period, r.len]), [['7day', 7]])
        assertSameAsRef(r7[0].vs, st, refBreakSrc(st, 7, 60, 'close'), '日線 7/60')
    })

    it('B8 因果(close): 只用當根(含)以前之資料, 第 t 根之後依根而異地改動, 其前之輸出逐值不變', async function() {
        await assertCausal((a) => calcBreakAge(a, 'Close', { ...P7, rangeSrc: 'close' }), arr, 300, [100, 280, 450, 600], 'close len 7')
        await assertCausal((a) => calcBreakAge(a, 'Close', { rangeSrc: 'close' }), arr, 400, [380, 450, 600], 'close 內建 42 根')
    })

    it('B8 輸入檢核同 hl(close 來源亦然): High、Low、Close 須為正之有限數且 Low <= Close <= High, 任一根(首、中、末)無效整批 reject、訊息不含輸入值; 恰在邊界者可', async function() {
        for (let [fld, bads] of [['High', [0, NaN, Infinity, '100', null]], ['Low', [-5, NaN, -Infinity, undefined]], ['Close', [0, NaN, '100', {}]]]) {
            for (let bad of bads) {
                for (let k of [0, 30, 59]) {
                    let a = mkBars(60, 2)
                    a[k] = { ...a[k], [fld]: bad }
                    await assert.rejects(calcBreakAge(a, 'Close', { ...P7, rangeSrc: 'close' }), (e) => e.message === msgArr, `${fld} ${labelOf(bad)} 於第 ${k} 根`)
                }
            }
        }
        for (let [h, l, c] of [[100, 100.0000001, 100], [105, 98, 106], [105, 98, 97], [105, 98, nextUp(105)], [105, nextUp(98), 98]]) {
            for (let k of [0, 30, 59]) {
                let a = mkBars(60, 2)
                a[k] = { ...a[k], High: h, Low: l, Close: c }
                await assert.rejects(calcBreakAge(a, 'Close', { ...P7, rangeSrc: 'close' }), (e) => e.message === msgOrd, `[${h}, ${l}, ${c}] 於第 ${k} 根`)
            }
        }
        for (let [h, l, c] of [[105, 98, 105], [105, 98, 98], [100, 100, 100]]) {
            let a = mkBars(60, 2)
            a[10] = { ...a[10], High: h, Low: l, Close: c }
            assertSameAsRef(await vsOfSrc(a, 7, 60, 'close'), a, refBreakSrc(a, 7, 60, 'close'), `邊界 [${h}, ${l}, ${c}]`)
        }
        await assert.rejects(calcBreakAge(null, 'Close', { rangeSrc: 'close' }), (e) => e.message === msgNotArr)
        assert.deepStrictEqual(await calcBreakAge([], 'Close', { rangeSrc: 'close' }), [{ period: '7day', len: 42, vs: [] }])
    })

})
