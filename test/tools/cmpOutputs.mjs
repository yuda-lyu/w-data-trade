import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'


//cmpOutputs, 既有輸出之逐位對拍: 對src之新舊兩份以同一批輸入各跑一次, 逐格比對整個輸出(回傳值、拒絕之訊息、console之輸出、dataConvert之輸出夾之檔名與內容)
//用法(工作目錄為套件根; 兩份src皆須在套件根之下, 使相依解析到同一份node_modules):
//  node test/tools/cmpOutputs.mjs <舊src夾> <新src夾> [--quick] [--only=<格之前綴>] [--allow=<正規式>] [--json=<結果檔>]
//    --quick  只跑少數資料與選項
//    --only   只跑鍵以該字串開頭之格(如 calc|calcMfi)
//    --allow  預期會變之格(以正規式比對鍵); 不計入非預期之差異
//    --json   另寫逐格之結果
//  離開碼: 0為沒有非預期之差異, 1為有
//  node test/tools/cmpOutputs.mjs --self-test <src夾> [--quick]
//    驗本工具之鑑別力: 於src之複本逐項植入變異(多寫一檔、少寫一檔、改一個數字、-0變0、鍵序、訊息), 每項皆須判為不同, 而未改之複本須0處不同
//數值以最短可逆表示序列化(含-0、NaN、±Infinity), 物件保留鍵序; 亂數為固定種子之LCG, 不用Math.random與當下時刻
//本檔不含describe與it, 由unit-cmpOutputs.test.mjs取用


let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
let fdTmp = path.join(root, 'test', '_tmp')


//ser, 序列化為字串(不同之值必得不同字串)
let ser = (v) => {
    let t = typeof v
    if (v === null) {
        return 'null'
    }
    if (t === 'number') {
        return Object.is(v, -0) ? '-0' : String(v)
    }
    if (t === 'string') {
        return JSON.stringify(v)
    }
    if (Array.isArray(v)) {
        return `[${v.map(ser).join(',')}]`
    }
    if (t === 'object') {
        return `{${Object.keys(v).map((k) => `${JSON.stringify(k)}:${ser(v[k])}`).join(',')}}`
    }
    if (t === 'function') {
        return '<function>'
    }
    return `<${t} ${String(v)}>`
}


//rng, 固定種子之亂數
let rng = (seed) => {
    let st = seed >>> 0
    return () => {
        st = (Math.imul(st, 1664525) + 1013904223) >>> 0
        return st / 4294967296
    }
}
let timeOf = (i) => new Date(Date.UTC(2020, 0, 1) + i * 4 * 3600 * 1000).toISOString().slice(0, 19)
let fix = (x, d) => Number(x.toFixed(d))


//genArr, 有效之K線(Low <= Open, Close <= High、量不小於0), 各欄逐根相異; kind: price為一般價格, prem為溢價指數(有負值, 只供不限正值之calc), thin為低流動性(整段無成交且價格不變)
let genArr = (n, seed, kind) => {
    let r = rng(seed)
    let arr = []
    let c = { price: 100, prem: 0.0002, thin: 3.21 }[kind]
    let idle = 0
    for (let i = 0; i < n; i++) {
        let o = c
        let h
        let l
        let vol
        if (kind === 'thin') {
            let quiet = idle > 0
            if (quiet) {
                idle--
            }
            else {
                c = Math.max(0.5, fix(o + Math.floor(r() * 5 - 2) * 0.01, 2))
                idle = r() < 0.05 ? 3 + Math.floor(r() * 10) : 0
            }
            h = Math.max(o, c)
            l = Math.min(o, c)
            vol = quiet ? 0 : (1 + Math.floor(r() * 5)) / 10
        }
        else {
            let w = kind === 'price' ? 2 : 0.0003
            c = kind === 'price' ? o * Math.exp((r() + r() + r() - 1.5) * 0.04) : o * 0.9 + (r() - 0.5) * 0.001
            h = Math.max(o, c) + r() * w
            l = Math.min(o, c) - r() * w
            vol = 500 + r() * 1000 + i * 0.001
        }
        arr.push({
            time: timeOf(i),
            Open: o,
            High: h,
            Low: l,
            Close: c,
            Volumn: vol,
            QuoteAssetVolume: vol * Math.abs(c) + (vol > 0 ? i * 0.0001 : 0),
            NumberOfTrades: vol > 0 ? 100 + Math.floor(r() * 400) : 0,
            TakerBuyBaseAssetVolume: vol * (0.2 + r() * 0.6),
        })
    }
    return arr
}


//holeArr, 含缺值之K線(由有效之K線導出): 每9根有1根之一欄為缺值, 欄與缺法(沒有該欄、null、空字串、NaN、文字)依序輪替; part: price為價格欄, vol為量類欄
let HOLES = {
    price: [['Close', undefined], ['High', null], ['Low', ''], ['Open', NaN], ['Close', 'x']],
    vol: [['Volumn', undefined], ['QuoteAssetVolume', null], ['TakerBuyBaseAssetVolume', ''], ['NumberOfTrades', NaN], ['Volumn', 'x']],
}
let holeArr = (arr, part) => arr.map((v, i) => {
    if (i % 9 !== 4) {
        return v
    }
    let [k, bad] = HOLES[part][Math.floor(i / 9) % HOLES[part].length]
    let r = { ...v, [k]: bad }
    if (bad === undefined) {
        delete r[k]
    }
    return r
})


//loadSrc, 載入一份src(聚合匯出); 每次以不同之網址查詢字串載入, 不取用先前之模組快取
let nLoad = 0
let loadSrc = async (fdSrc) => {
    let fd = path.resolve(root, fdSrc)
    if (path.relative(root, fd).startsWith('..')) {
        throw new Error('invalid fdSrc: must be inside the package folder')
    }
    nLoad++
    return (await import(`${pathToFileURL(path.join(fd, 'WDataTrade.mjs')).href}?cmp=${nLoad}`)).default
}


//listFiles, 整個輸出夾: { 相對路徑: 內容 }
let listFiles = (fd) => {
    let r = {}
    let walk = (d, rel) => {
        for (let e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            let k = rel === '' ? e.name : `${rel}/${e.name}`
            if (e.isDirectory()) {
                r[`${k}/`] = null
                walk(path.join(d, e.name), k)
            }
            else {
                r[k] = fs.readFileSync(path.join(d, e.name), 'utf8')
            }
        }
    }
    walk(fd, '')
    return r
}


//capture, 執行並取回{ val }或{ err }, 連同console.log與console.warn之輸出
let capture = async (fn) => {
    let logs = []
    let { log, warn } = console
    console.log = (...a) => logs.push(['log', a])
    console.warn = (...a) => logs.push(['warn', a])
    let r = {}
    try {
        r.val = await fn()
    }
    catch (err) {
        r.err = `${err && err.name}: ${err && err.message}`
    }
    finally {
        console.log = log
        console.warn = warn
    }
    r.logs = logs
    return r
}


//OPTS, 各calc另加之選項(共通者見genCells); 週期表為參數物件之calc另給kp
let kpPeriods = { a: 1, b: 2, c: 3, d: 5, e: 20 }
let kpLenMult = { a: { len: 1, mult: 1 }, b: { len: 3, mult: 1.5 }, c: { len: 20, mult: 2.5 } }
let OPTS = {
    calcAtr: [{ plusClose: 0.5 }],
    calcBbpb: [{ k: 1 }, { subMid: 0.1, plusMid: 0.5, powMid: 0.5, plusBandWidth: 0.01 }],
    calcBreakAge: [{ rangeSrc: 'close' }],
    calcDonchian: [{ excludeCurrent: true }, { subMid: 0.1, plusMid: 0.5, powMid: 0.5, plusBandWidth: 0.01 }],
    calcDown: [{ volLen: 5, crashK: 1 }],
    calcEma: [{ norm: true }, { norm: true, normBase: 'meanAbs' }],
    calcFlow: [{ scaleWin: 20, scaleMin: 5 }],
    calcIchimoku: [{ plusClose: 1, plusCloudMid: 1, plusBandWidth: 0.1, plusTenkans: 0.2 }],
    calcKeltner: [{ plusMiddle: 0.5 }],
    calcKlr: [{ plusClose: 0.5 }],
    calcMa: [{ norm: true }, { norm: true, normBase: 'meanAbs' }],
    calcMfi: [{ eps: 0 }, { eps: 0.5 }],
    calcMomz: [{ volLen: 5 }],
    calcRangeCover: [{ weight: 'volume' }, { weight: 'range' }],
    calcRsi: [{ seed: 'first' }, { eps: 0.5 }],
    calcSupertrend: [{ plusClose: 0.5 }],
    calcVec: [{ norm: true }, { norm: true, normBase: 'meanAbs' }],
    calcVolx: [{ longMult: 2, vrLag: 2, vovLen: 3 }],
}
let KPS = {
    calcBreakAge: { a: { len: 3, cap: 5 }, b: { len: 20, cap: 100 } },
    calcDirChangeAdp: kpLenMult,
    calcIchimoku: { a: { tenkan: 1, kijun: 1, senkouB: 1 }, b: { tenkan: 3, kijun: 3, senkouB: 2 }, c: { tenkan: 2, kijun: 5, senkouB: 9 } },
    calcKeltner: kpLenMult,
    calcLinFit: { b: 2, c: 3, d: 5, e: 20 },
    calcMomz: { b: 2, c: 3, d: 5, e: 20 },
    calcSupertrend: kpLenMult,
    calcVolx: { b: 2, c: 3, d: 5, e: 20 },
}


//optLabel, 選項於格名之寫法: 未給為default, 自訂週期表只寫kp(內容見KPS、kpPeriods), 其餘為鍵=值
let optLabel = (opt) => (opt === undefined ? 'default' : Object.entries(opt).map(([k, v]) => (k === 'kp' ? k : `${k}=${JSON.stringify(v).replace(/"/g, '\'')}`)).join(','))


//fixCalc, dataConvert所呼叫之計算函數之固定替身(不取自src): 兩期, 各列為該欄之值減前len根之值, 任一為缺值者為null
let fixCalc = (keyOut) => async (arr, key, om) => Object.entries({ '12hr': 3, '1day': 6 }).map(([period, len]) => ({
    period,
    len,
    vs: arr.slice(len).map((v, i) => {
        let d = typeof v[key] === 'number' && typeof arr[i][key] === 'number' ? (v[key] - arr[i][key]) * (om.norm ? 0.01 : 1) : NaN
        return { time: v.time, [keyOut]: Number.isFinite(d) ? d : null }
    }),
}))


//genCells, 全部格: { id, run, pick, cmpOnly }, run(m, fd)以該份src之聚合匯出m執行(fd為空之輸出夾); pick有給者由run之回傳取出計算結果(不含呼叫過程與console之輸出), 供輸出紀錄(genOutputSnap.mjs)使用
//cmpOnly為true者只供新舊對拍而不入輸出紀錄: 其結果取決於另一個公開函數(dataConvert呼叫內建calc), 該函數改變時本函數以固定輸入所得之結果並未改變
//格名為calc|<函數名>|<資料>|<選項>或<函數名>|<說明>, 不含流水號, 故新增資料或選項時既有各格之名稱不變; 既有各格之資料與選項不改(輸出紀錄以格名對應), 要另測者另加一格
let genCells = (names, quick) => {
    let calcs = names.filter((k) => /^calc[A-Z]/.test(k)).sort()
    let datas = quick
        ? { price60: genArr(60, 11, 'price'), thin60: genArr(60, 12, 'thin') }
        : { price500: genArr(500, 11, 'price'), price361: genArr(361, 13, 'price'), thin400: genArr(400, 12, 'thin'), prem400: genArr(400, 14, 'prem'), n5: genArr(5, 15, 'price'), n2: genArr(2, 16, 'price'), n1: genArr(1, 17, 'price'), n0: [] }
    let datasHole = quick ? {} : { holePrice200: holeArr(genArr(200, 18, 'price'), 'price'), holeVol200: holeArr(genArr(200, 19, 'price'), 'vol') }
    let cells = []
    for (let name of calcs) {
        let kp = KPS[name] || kpPeriods
        let opts = [{ kp }, ...(OPTS[name] || []).map((o) => ({ kp, ...o }))]
        if (!quick) {
            opts = [undefined, { intervalSec: 86400 }, { debug: true, intervalSec: '3600' }, ...opts, ...(OPTS[name] || [])]
        }
        let push = (dn, arr, opt) => cells.push({ id: `calc|${name}|${dn}|${optLabel(opt)}`, run: (m) => m[name](arr, 'Close', opt) })
        for (let [dn, arr] of Object.entries(datas)) {
            opts.forEach((opt) => push(dn, arr, opt))
        }
        for (let [dn, arr] of Object.entries(datasHole)) {
            [undefined, { kp }].forEach((opt) => push(dn, arr, opt))
        }
    }

    //helper
    let nums = [0, -0, 1, -1, 2.5, 1e-9, -1e-9, 1e9, '3', '', null, undefined, NaN, Infinity]
    cells.push({ id: 'diviProt|grid', run: (m) => nums.map((u) => nums.map((d) => [m.diviProt(u, d), m.diviProt(u, d, { plusDenominator: 0.5 })])) })
    let vs = genArr(40, 21, 'price').map((v) => ({ time: v.time, value: v.Close }))
    let vsHole = vs.map((v, i) => (i % 9 === 4 ? { ...v, value: [null, '', 'x', NaN][Math.floor(i / 9) % 4] } : v))
    for (let opt of [undefined, { norm: true }, { norm: true, normBase: 'meanAbs' }]) {
        for (let len of [1, 3, 40, 41, 0, 'x']) {
            cells.push({ id: `caEma|${len}|${optLabel(opt)}`, run: (m) => m.caEma(vs, len, opt) })
        }
        cells.push({ id: `caEma|hole|3|${optLabel(opt)}`, run: (m) => m.caEma(vsHole, 3, opt) })
    }
    let mixed = [{ time: 'a', Close: '12.5' }, { time: 'b', Close: 'x' }, { time: 5, Close: 1 }, { Close: 2 }, null, { time: 'c', Close: -0 }]
    for (let key of ['Close', 'Open', '', null]) {
        cells.push({ id: `pickValue|${key}`, run: (m) => m.pickValue(mixed, key) })
    }
    for (let p of ['12hr', '1day', '90m', '4pct', 'none', 'x', '', null]) {
        for (let opt of [undefined, { intervalSec: 86400 }]) {
            cells.push({ id: `periodInfo|${p}|${optLabel(opt)}`, run: (m) => m.periodInfo(p, opt) })
        }
    }
    for (let opt of [undefined, null, { intervalSec: 900 }, { intervalSec: 59 }, { kp: { x: 7 } }, { kp: {} }, { kp: { a: 0 } }]) {
        cells.push({ id: `resolvePeriods|${JSON.stringify(opt)}`, run: (m) => m.resolvePeriods({ '12hr': 3, '1day': 6 }, opt) })
    }

    //dataConvert, 回傳與整個輸出夾
    let arrDc = quick ? datas.price60 : datas.price500
    let arrDcHole = holeArr(genArr(60, 20, 'price'), 'price')
    let methods = [
        { method: 'ma', deals: [{ keyIn: 'Close', keyOut: 'param', nm: { avg: 100, std: 4 } }, { keyIn: 'Open', keyOut: 'param', nm: { avg: 0, std: 1 } }], optMethod: { norm: true } },
        { method: 'atr', deals: [{ keyOut: 'atr', nm: { avg: 1, std: 2 } }] },
        { method: 'mfi', deals: [{ keyOut: 'MFI', nm: { avg: 50, std: 10 } }, { keyOut: 'MFI', nm: { avg: 50, std: 10 } }] },
    ]
    let byPeriod = [{ method: 'atr', deals: [{ keyOut: 'atr', nm: { avg: 1, std: 2, byPeriod: { '12hr': { avg: 0.5, std: 0.1 } } } }], optMethod: { kp: { '12hr': 3, '1day': 6 } } }]
    let orig = [{ method: 'orig', deals: [{ keyIn: 'Close', keyOut: 'param', nm: { avg: 100, std: 4 } }] }, { method: 'ma', deals: [{ keyIn: 'Close', keyOut: 'param', nm: { avg: 100, std: 4 } }], optMethod: { kp: { '12hr': 3 } } }]
    let getKps = {
        fixed: () => ({ ma: fixCalc('param'), atr: fixCalc('atr'), mfi: fixCalc('MFI'), orig: fixCalc('param') }),
        builtin: (m) => ({ ma: m.calcMa, atr: m.calcAtr, mfi: m.calcMfi, orig: m.calcOrig }),
    }
    for (let [id, ms, arr, opt] of [['files', methods.slice(0, 2), arrDc, {}], ['denyOutput', methods.slice(0, 2), arrDc, { denyOutput: true }], ['sameFile', methods, arrDc, {}], ['byPeriod', byPeriod, arrDc, {}], ['hole', orig, arrDcHole, {}]]) {
        for (let [from, getKp] of Object.entries(getKps)) {
            cells.push({
                id: `dataConvert|${id}|${from}`,
                cmpOnly: from === 'builtin',
                run: async (m, fd) => {
                    let ret = await capture(() => m.dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', ms, arr, getKp(m), fd, { keysIn: ['Close', 'Open'], ...opt }))
                    return { ret, files: listFiles(fd) }
                },
                pick: ({ ret, files }) => ({ err: ret.err, val: { val: ret.val, files } }),
            })
        }
    }

    //dataCalibrate
    let src = genArr(300, 31, 'price')
    let ref = genArr(300, 32, 'price')
    let calcFn = async (arr, key, om) => [{ period: 'p', len: 1, vs: arr.map((v) => ({ time: v.time, X: v.Close + (Number(om.a) || 0) * (v.Close - 100) ** 2 + (Number(om.b) || 0) * v.High })) }]
    let srcHole = src.map((v, i) => (i % 9 === 4 ? { ...v, Close: [null, '', 'x', NaN][Math.floor(i / 9) % 4] } : v))
    let inits = [['a=0', { a: 0 }, {}], ['a=0.01,b=\'0.1\'', { a: 0.01, b: '0.1' }, {}], ['a=0.01,note=5,params=a', { a: 0.01, note: 5 }, { params: ['a'] }], ['a=-0,params=a+b,nSweep=1', { a: -0 }, { params: ['a', 'b'], nSweep: 1 }], ['hole|a=0.01', { a: 0.01 }, {}]]
    for (let [id, om, opt] of inits) {
        cells.push({
            id: `dataCalibrate|${id}`,
            pick: ({ r }) => ({ val: r }),
            run: async (m) => {
                let calls = []
                let r = await m.dataCalibrate((a, k, o) => {
                    calls.push(o)
                    return calcFn(a, k, o)
                }, id.startsWith('hole|') ? srcHole : src, ref, ['X'], om, { mags: [0.001, 0.1], ...opt })
                return { r, calls }
            },
        })
    }
    let ids = cells.map((v) => v.id)
    if (new Set(ids).size !== ids.length) {
        throw new Error('invalid cells: must have unique ids')
    }
    return cells
}


//diffTree, 兩輸出中不同之葉: 依末端鍵名(陣列索引不計)彙整{ n, maxAbs, ex }
let diffTree = (a, b, key, out) => {
    if (ser(a) === ser(b)) {
        return
    }
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
        let ks = Object.keys(a)
        if (ser(ks) === ser(Object.keys(b))) {
            for (let k of ks) {
                diffTree(a[k], b[k], Array.isArray(a) ? key : k, out)
            }
            return
        }
        key = `${key}(${Array.isArray(a) ? `length ${a.length} -> ${b.length}` : 'keys'})`
    }
    let o = out[key] || (out[key] = { n: 0, maxAbs: 0, ex: `${ser(a).slice(0, 60)} -> ${ser(b).slice(0, 60)}` })
    o.n++
    if (typeof a === 'number' && typeof b === 'number') {
        o.maxAbs = Math.max(o.maxAbs, Math.abs(a - b))
    }
}


//cmpOutputs, 比對兩份src, 傳回{ n, diffs: [{ id, fields }] }
let cmpOutputs = async (fdOld, fdNew, { quick = false, only = '' } = {}) => {
    let ms = [await loadSrc(fdOld), await loadSrc(fdNew)]
    let diffs = []
    if (ser(Object.keys(ms[0])) !== ser(Object.keys(ms[1]))) {
        diffs.push({ id: 'exports', fields: { exports: { n: 1, maxAbs: 0, ex: '' } } })
    }
    let cells = genCells(Object.keys(ms[0]), quick).filter((v) => v.id.startsWith(only))
    fs.mkdirSync(fdTmp, { recursive: true })
    let fdOut = fs.mkdtempSync(path.join(fdTmp, 'cmpOutputs-'))
    try {
        for (let cell of cells) {
            let rs = []
            for (let m of ms) {
                let fd = fs.mkdtempSync(path.join(fdOut, 'o'))
                rs.push(await capture(() => cell.run(m, fd)))
            }
            if (ser(rs[0]) !== ser(rs[1])) {
                let fields = {}
                diffTree(rs[0], rs[1], '', fields)
                diffs.push({ id: cell.id, fields })
            }
        }
    }
    finally {
        fs.rmSync(fdOut, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
    return { n: cells.length, diffs }
}


//MUTS, 自驗所植入之變異: find須於該檔恰出現一次(以LF比對); 只比對only所指之格
let MUTS = [
    { id: '多寫一檔', only: 'dataConvert|', file: 'dataConvert.mjs', find: 'chkFsResult(fsWriteTextAtomic(fp, c), ', rep: 'fsWriteTextAtomic(fp + \'.extra.json\', c)\n    chkFsResult(fsWriteTextAtomic(fp, c), ' },
    { id: '少寫一檔', only: 'dataConvert|', file: 'dataConvert.mjs', find: 'chkFsResult(fsWriteTextAtomic(fp, c), ', rep: 'fp.includes(\'1day\') || chkFsResult(fsWriteTextAtomic(fp, c), ' },
    { id: '改一個數字', only: 'calc|calcRsi|', file: 'calcRsi.mjs', find: 'RSI: rsi, //相對強弱', rep: 'RSI: i === 50 ? rsi * (1 + 2 ** -52) : rsi,' },
    { id: '-0變0', only: 'calc|calcVec|', file: 'calcVec.mjs', find: 'let vec = vs[i1].value - vs[i0].value', rep: 'let vec = -(vs[i0].value - vs[i1].value)' },
    { id: '鍵序', only: 'calc|calcMacd|', file: 'calcMacd.mjs', find: 'DIF: dif,\n                    DEM: dem,', rep: 'DEM: dem,\n                    DIF: dif,' },
    { id: '訊息', only: 'pickValue|', file: 'pickValue.mjs', find: 'throw new Error(\'invalid key: must be a non-empty string\')', rep: 'throw new Error(\'invalid key: must be a nonempty string\')' },
]


//selfTest, 驗鑑別力, 傳回[{ id, ok, n }]
let selfTest = async (fdSrc, { quick = false } = {}) => {
    fs.mkdirSync(fdTmp, { recursive: true })
    let fd = fs.mkdtempSync(path.join(fdTmp, 'cmpOutputsMut-'))
    let rs = []
    try {
        for (let mut of [{ id: '未改' }, ...MUTS]) {
            let fdMut = path.join(fd, `m${rs.length}`)
            fs.cpSync(path.resolve(root, fdSrc), fdMut, { recursive: true })
            if (mut.file) {
                let fp = path.join(fdMut, mut.file)
                let code = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n')
                if (code.split(mut.find).length !== 2) {
                    throw new Error(`invalid mutation: must match the source exactly once (${mut.id})`)
                }
                fs.writeFileSync(fp, code.replace(mut.find, () => mut.rep))
            }
            let { diffs } = await cmpOutputs(fdSrc, fdMut, { quick, only: mut.only })
            rs.push({ id: mut.id, ok: mut.file ? diffs.length > 0 : diffs.length === 0, n: diffs.length })
        }
    }
    finally {
        fs.rmSync(fd, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
    return rs
}


//main, 命令列
let main = async () => {
    let args = process.argv.slice(2)
    let fds = args.filter((v) => !v.startsWith('--'))
    let get = (k) => (args.find((v) => v.startsWith(`--${k}=`)) || '').slice(k.length + 3)
    let quick = args.includes('--quick')
    if (args.includes('--self-test')) {
        let rs = await selfTest(fds[0], { quick })
        rs.forEach((v) => console.log(`${v.ok ? 'OK' : 'NG'}\t${v.id}\t差異 ${v.n} 格`))
        process.exitCode = rs.every((v) => v.ok) ? 0 : 1
        return
    }
    let { n, diffs } = await cmpOutputs(fds[0], fds[1], { quick, only: get('only') })
    let allow = get('allow') === '' ? null : new RegExp(get('allow'))
    let bad = diffs.filter((v) => !(allow && allow.test(v.id)))
    for (let v of diffs) {
        for (let [k, f] of Object.entries(v.fields)) {
            console.log(`${bad.includes(v) ? 'DIFF' : 'ALLOWED'}\t${v.id}\t${k}\tn=${f.n}\tmaxAbs=${f.maxAbs}\t${f.ex}`)
        }
    }
    if (get('json') !== '') {
        fs.writeFileSync(get('json'), JSON.stringify({ n, diffs }, null, 1))
    }
    console.log(`CMP cells=${n} same=${n - diffs.length} allowed=${diffs.length - bad.length} unexpected=${bad.length}`)
    process.exitCode = bad.length === 0 ? 0 : 1
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await main()
}


export { cmpOutputs, selfTest, genArr, genCells, loadSrc, capture, ser, MUTS, OPTS, KPS }
