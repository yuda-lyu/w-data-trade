import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dataConvert from '../src/dataConvert.mjs'


//規格來源: src/dataConvert.mjs 之 JSDoc、README〈Breaking changes: dataConvert file writing〉、規則帳本 R-IO-01~R-IO-03(排程第 753 項)
//  W1 序列檔寫入失敗(建立資料夾、寫暫存檔、改名取代)即 reject Error `invalid fdSelfData: must allow writing files`, 系統錯誤碼設於 err.code; 訊息不含路徑與原錯誤之訊息, 不以 console 輸出
//  W2 失敗時目標檔維持原內容(或仍不存在)、不留暫存檔、不出現寫到一半之檔
//  W3 失敗後不寫出後續各檔、不呼叫後續之 calc(本次呼叫已寫出之檔保留)
//  W4 改名遇占用類錯誤(EPERM、EBUSY)重試, 重試用盡即 reject, 不退回直接覆寫目標檔
//  W5 序列(time)無法轉成 JSON 即 reject `invalid time: must be serializable as JSON`: 含轉 JSON 時會被略去而使該列沒有 time 者(Symbol、函數、toJSON 回傳 undefined 或此類值); time 為 undefined 或列沒有 time 者不拒, 該列照寫而沒有 time
//  W6 fdSelfData 含 NUL 即 reject `invalid fdSelfData: must not contain a NUL character`, 先於任何計算與寫檔(含 opt.denyOutput)
//  W7 正常路徑: 檔之內容逐位元組為 JSON.stringify([{ time, param }])(UTF-8、無 BOM、無結尾換行), 既有同名檔完整取代, 夾不存在時建立, 不留暫存檔
//  W8 組成輸出檔名之段(cointpe、keyKind、keysIn 元素、method、會處理之 deal 之 keyOut)須可作為檔名之一段(wsemi 之 chkPath 之 segment, 第 795 項: 固定套 Windows 之嚴格規則而不依執行環境): 空、'.'、'..'、含 '/'、反斜線、NUL 者拒, 冒號、< > " | ? * 與控制字元者拒, 尾端為點或空白者拒, Windows 保留裝置名(CON、PRN、AUX、NUL、COM0~9、LPT0~9,含副檔名、大小寫不分、上標數字)拒; 先於任何計算與寫檔(含 denyOutput)以 chkPath 之固定訊息拒(`invalid <名稱>: must …`)、不回顯名稱; 中文、空白(非尾端)、'..' 起首之一般名稱等照常寫出
//  W9 各期之 period 同一規則(非空字串或有限數; undefined 與 null 屬回傳形狀不符, 訊息另定): 該次 calc 結果寫出任何檔之前拒; 先前 calc 已寫出之檔保留(整組非原子)
//  W10 檢測之值即使用之值(method、deals、keyOut、period 以檢核時讀得之值使用); 寫每檔前以 isPathInside 確認完整路徑在輸出夾內(任何寫法之 fdSelfData 皆以解析後之路徑為基準); fdSelfData 於呼叫之初解析為絕對路徑一次, 其後工作目錄改變者不影響寫出位置
//寫入失敗以注入使之發生: wsemi 之寫檔函數取 Node 內建 fs 之預設匯出物件, 於此替換其 writeFileSync、renameSync(只作用於本檔暫存夾下之路徑, 用畢還原)


let MSG_WRITE = 'invalid fdSelfData: must allow writing files'
let MSG_TIME = 'invalid time: must be serializable as JSON'
let MSG_NUL = 'invalid fdSelfData: must not contain a NUL character'
let SENT = 'SENT-753-9c1f'


//PERIODS, 合成 calc 之各期: 期別、筆數與各值逐筆相異; time 含非 ASCII 字元
let PERIODS = [
    { period: 'a', len: 1, vs: [{ time: 't0', X: 10 }, { time: '時間1', X: 0 }, { time: 't2', X: NaN }] },
    { period: 'b', len: 2, vs: [{ time: 'u0', X: 21 }, { time: 'u1', X: 33 }] },
    { period: 'c', len: 3, vs: [{ time: 'v0', X: 45 }] },
]


//EXPECT, nm { avg: 1, std: 2 } 下各期序列檔應有之全文(手算: param = (X - 1) / 2; NaN 於 JSON 為 null)
let EXPECT = {
    a: '[{"time":"t0","param":4.5},{"time":"時間1","param":-0.5},{"time":"t2","param":null}]',
    b: '[{"time":"u0","param":10},{"time":"u1","param":16}]',
    c: '[{"time":"v0","param":22}]',
}


let fnOf = (period, method = 'fx', keyIn = 'k1') => `price_ohlc_${keyIn}_X_${method}_${period}.json`


//genKp, 合成之 calc 對應表(fx 與 gx 回傳同一組期別), st 記各 calc 被呼叫次數
let genKp = (periods = PERIODS) => {
    let st = { fx: 0, gx: 0 }
    let of = (name) => async () => {
        st[name]++
        return periods.map((p) => ({ period: p.period, len: p.len, vs: p.vs.map((m) => ({ ...m })) }))
    }
    return { kp: { fx: of('fx'), gx: of('gx') }, st }
}


let methodsOf = (names = ['fx']) => names.map((method) => ({ method, deals: [{ keyOut: 'X', nm: { avg: 1, std: 2 } }] }))


//mute, 執行 fn 期間攔截 console 全部方法, 回傳 { err, val, outs }
let mute = async (fn) => {
    let names = Object.keys(console).filter((k) => typeof console[k] === 'function')
    let orgs = {}
    let r = { err: null, val: null, outs: [] }
    names.forEach((k) => {
        orgs[k] = console[k]
        console[k] = (...a) => {
            r.outs.push([k, a])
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


describe('dataConvert(寫檔: 失敗不靜默、暫存檔改名、寫出目標)', function() {

    let fdRoot = fileURLToPath(new URL('./_tmp/unit-dataConvertWrite/', import.meta.url))
    let seq = 0

    //fresh, 取得全新之空夾(絕對路徑, 無尾端分隔字元)
    let fresh = () => {
        let fd = path.join(fdRoot, `c${seq++}`)
        fs.mkdirSync(fd, { recursive: true })
        return fd
    }

    //seed, 於 fd 預置各期之舊結果檔
    let seed = (fd, periods = ['a', 'b', 'c']) => {
        for (let p of periods) {
            fs.writeFileSync(path.join(fd, fnOf(p)), `OLD-${p}`, 'utf8')
        }
    }

    let read = (fd, p, method = 'fx', keyIn = 'k1') => fs.readFileSync(path.join(fd, fnOf(p, method, keyIn)), 'utf8')

    let ls = (fd) => fs.readdirSync(fd).sort()

    //call, keysIn 預設 ['k1']
    let call = (fd, { names = ['fx'], kp = genKp().kp, opt = {} } = {}) => dataConvert('t', 'SYM', '4hr', 'price', 'ohlc', methodsOf(names), [{ time: 't0' }], kp, fd, { keysIn: ['k1'], ...opt })

    //inject, 執行 fn 期間替換 fs[name]: 第 iTarget 個引數(路徑)位於本檔暫存夾下且 match 者交給 impl, 其餘照原函數; 回傳 { r, hits }
    let inject = async (name, iTarget, match, impl, fn) => {
        let org = fs[name]
        let hits = 0
        fs[name] = (...args) => {
            let p = args[iTarget]
            if (typeof p === 'string' && p.startsWith(fdRoot) && match(p)) {
                hits++
                return impl(org, hits, ...args)
            }
            return org(...args)
        }
        try {
            let r = await fn()
            return { r, hits }
        }
        finally {
            fs[name] = org
        }
    }

    let errSys = (code, p) => Object.assign(new Error(`${code}: ${SENT}, '${p}'`), { code })

    //assertFail, 失敗通道: reject 之值為 Error、訊息逐字、code 如期、不以 console 輸出
    let assertFail = (r, msg, codes) => {
        assert.ok(r.err instanceof Error, '須 reject Error')
        assert.strictEqual(r.err.message, msg)
        if (codes === null) {
            assert.strictEqual(r.err.code, undefined)
        }
        else {
            assert.ok(codes.includes(r.err.code), `code ${r.err.code}`)
        }
        assert.deepStrictEqual(r.outs, [])
    }

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        try {
            fs.rmdirSync(fileURLToPath(new URL('./_tmp/', import.meta.url))) //test/_tmp 已空時一併移除(非空則保留)
        }
        catch (err) {}
    })

    describe('W7 正常路徑', function() {

        it('各期序列檔之全文逐位元組為手算值(含非 ASCII、NaN 為 null), 夾內恰為各期之檔、無暫存檔', async function() {
            let fd = fresh()
            let rs = await call(fd)
            assert.strictEqual(rs.length, 1)
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
            for (let p of ['a', 'b', 'c']) {
                assert.ok(fs.readFileSync(path.join(fd, fnOf(p))).equals(Buffer.from(EXPECT[p], 'utf8')), p)
            }
        })

        it('既有同名之舊檔(較長與較短者)完整取代為新內容', async function() {
            let fd = fresh()
            fs.writeFileSync(path.join(fd, fnOf('a')), 'x'.repeat(5000), 'utf8')
            fs.writeFileSync(path.join(fd, fnOf('b')), '', 'utf8')
            await call(fd)
            assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, EXPECT.b, EXPECT.c])
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
        })

        it('fdSelfData 不存在(多層)時建立', async function() {
            let fd = path.join(fresh(), 'x', 'y', 'z')
            await call(fd)
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
            assert.strictEqual(read(fd, 'c'), EXPECT.c)
        })

        it('每一檔皆先寫同夾之暫存檔(.tmp 結尾)再改名為目標檔, 不直接寫目標檔', async function() {
            let fd = fresh()
            let writes = []
            let renames = []
            await inject('writeFileSync', 0, () => true, (org, n, p, ...a) => {
                writes.push(p)
                return org(p, ...a)
            }, () => inject('renameSync', 1, () => true, (org, n, from, to) => {
                renames.push([from, to])
                return org(from, to)
            }, () => call(fd)))
            let tos = ['a', 'b', 'c'].map((p) => path.join(fd, fnOf(p)))
            assert.deepStrictEqual(renames.map((v) => v[1]), tos)
            assert.deepStrictEqual(writes, renames.map((v) => v[0]))
            renames.forEach(([from, to]) => {
                assert.ok(from !== to && from.startsWith(to) && from.endsWith('.tmp') && path.dirname(from) === path.dirname(to), from)
            })
        })

        it('既有目標為他檔之硬連結: 另一名稱之內容不變', async function() {
            let fd = fresh()
            let other = path.join(fresh(), 'other.txt')
            fs.writeFileSync(other, 'KEEP', 'utf8')
            fs.linkSync(other, path.join(fd, fnOf('a')))
            await call(fd)
            assert.strictEqual(read(fd, 'a'), EXPECT.a)
            assert.strictEqual(fs.readFileSync(other, 'utf8'), 'KEEP')
        })

        it('既有目標為符號連結: reject(wsemi 1.9.91 起原子寫入拒收連結之目標, 無 code), 連結與指向之檔皆不改、不寫出後續各期(無建立檔案符號連結之權限者略過)', async function() {
            let fd = fresh()
            let other = path.join(fresh(), 'other.txt')
            fs.writeFileSync(other, 'KEEP', 'utf8')
            let link = path.join(fd, fnOf('a'))
            try {
                fs.symlinkSync(other, link, 'file')
            }
            catch (err) {
                if (err.code === 'EPERM') {
                    this.skip()
                }
                throw err
            }
            let r = await mute(() => call(fd))
            assertFail(r, MSG_WRITE, ['EINVAL'])
            assert.strictEqual(fs.lstatSync(link).isSymbolicLink(), true)
            assert.strictEqual(fs.readlinkSync(link), other)
            assert.strictEqual(fs.readFileSync(other, 'utf8'), 'KEEP')
            assert.deepStrictEqual(ls(fd), [fnOf('a')])
        })

        it('既有目標為目錄連結(junction; 不需特殊權限): reject(EINVAL), 連結本身與其指向之夾內容皆不改、不寫出後續各期、無暫存檔', async function() {
            let fd = fresh()
            let tdir = fresh()
            fs.writeFileSync(path.join(tdir, 'inner.txt'), 'KEEP', 'utf8')
            let link = path.join(fd, fnOf('a'))
            fs.symlinkSync(tdir, link, 'junction')
            try {
                assert.ok(fs.lstatSync(link).isSymbolicLink(), '鑑別前提: 目標為連結')
                let r = await mute(() => call(fd))
                assertFail(r, MSG_WRITE, ['EINVAL'])
                assert.ok(fs.lstatSync(link).isSymbolicLink(), '連結本身不改')
                assert.deepStrictEqual(ls(fd), [fnOf('a')])
                assert.deepStrictEqual(fs.readdirSync(tdir), ['inner.txt'])
                assert.strictEqual(fs.readFileSync(path.join(tdir, 'inner.txt'), 'utf8'), 'KEEP')
            }
            finally {
                //先拆連結(只移除連結本身), 再回驗指向之夾完好, 以免其後遞迴刪除測試夾時進入連結
                try {
                    fs.unlinkSync(link)
                }
                catch (err) {
                    fs.rmdirSync(link)
                }
                assert.ok(!fs.existsSync(link), '連結已拆除')
                assert.strictEqual(fs.readFileSync(path.join(tdir, 'inner.txt'), 'utf8'), 'KEEP')
            }
        })

        it('denyOutput 為 true 時不寫檔: fdSelfData 是檔、time 無法轉成 JSON 亦照常 resolve', async function() {
            let f = path.join(fresh(), 'f')
            fs.writeFileSync(f, 'KEEP', 'utf8')
            let { kp } = genKp([{ period: 'a', len: 1, vs: [{ time: 1n, X: 3 }] }])
            let rs = await call(f, { kp, opt: { denyOutput: true } })
            assert.strictEqual(rs[0].avg, 1)
            assert.strictEqual(fs.readFileSync(f, 'utf8'), 'KEEP')
        })

    })

    describe('W1 寫不出之夾具', function() {

        it('fdSelfData 是既有之檔: reject(ENOTDIR), 該檔不變', async function() {
            let d = fresh()
            let f = path.join(d, 'f')
            fs.writeFileSync(f, 'KEEP', 'utf8')
            let r = await mute(() => call(f))
            assertFail(r, MSG_WRITE, ['ENOTDIR'])
            assert.deepStrictEqual(ls(d), ['f'])
            assert.strictEqual(fs.readFileSync(f, 'utf8'), 'KEEP')
        })

        it('fdSelfData 位於檔之下: reject(ENOTDIR 或 ENOENT), 該檔不變', async function() {
            let d = fresh()
            let f = path.join(d, 'f')
            fs.writeFileSync(f, 'KEEP', 'utf8')
            let r = await mute(() => call(path.join(f, 'sub')))
            assertFail(r, MSG_WRITE, ['ENOTDIR', 'ENOENT'])
            assert.deepStrictEqual(ls(d), ['f'])
            assert.strictEqual(fs.readFileSync(f, 'utf8'), 'KEEP')
        })

        it('第二期之目標檔名為既有資料夾: 第一期寫出, 其後 reject(目標之種類於寫暫存檔前即拒, wsemi 1.9.128 起 code 為 EISDIR), 第三期之舊檔不變、無暫存檔、後續 calc 未呼叫', async function() {
            let fd = fresh()
            seed(fd, ['a', 'c'])
            fs.mkdirSync(path.join(fd, fnOf('b')))
            let { kp, st } = genKp()
            let r = await mute(() => call(fd, { names: ['fx', 'gx'], kp, opt: { keysIn: ['k1', 'k2'] } }))
            assertFail(r, MSG_WRITE, ['EISDIR'])
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
            assert.deepStrictEqual([read(fd, 'a'), read(fd, 'c')], [EXPECT.a, 'OLD-c'])
            assert.ok(fs.statSync(path.join(fd, fnOf('b'))).isDirectory())
            assert.deepStrictEqual(st, { fx: 1, gx: 0 })
        })

    })

    describe('W2 W3 寫入中途失敗(注入)', function() {

        it('寫入暫存檔寫到一半即 ENOSPC: 目標舊檔逐位不變、無暫存檔、其後之檔與 calc 不處理', async function() {
            let fd = fresh()
            seed(fd)
            let { kp, st } = genKp()
            let { r, hits } = await inject('writeFileSync', 0, (p) => path.basename(p).startsWith(fnOf('b')), (org, n, p, c, ...a) => {
                org(p, c.slice(0, 7), ...a) //寫出半份後失敗
                throw errSys('ENOSPC', p)
            }, () => mute(() => call(fd, { names: ['fx', 'gx'], kp })))
            assert.strictEqual(hits, 1)
            assertFail(r, MSG_WRITE, ['ENOSPC'])
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
            assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, 'OLD-b', 'OLD-c'])
            assert.deepStrictEqual(st, { fx: 1, gx: 0 })
        })

        it('目標尚不存在時寫入失敗: 目標仍不存在、無暫存檔', async function() {
            let fd = fresh()
            let { r } = await inject('writeFileSync', 0, () => true, (org, n, p, c, ...a) => {
                org(p, c.slice(0, 3), ...a)
                throw errSys('EIO', p)
            }, () => mute(() => call(fd)))
            assertFail(r, MSG_WRITE, ['EIO'])
            assert.deepStrictEqual(ls(fd), [])
        })

        it('寫入拋出無系統錯誤碼之錯誤: reject 固定訊息, 不帶原訊息', async function() {
            let fd = fresh()
            let { r } = await inject('writeFileSync', 0, () => true, () => {
                throw new Error(SENT)
            }, () => mute(() => call(fd)))
            assertFail(r, MSG_WRITE, null)
            assert.deepStrictEqual(ls(fd), [])
        })

        for (let [code, busy] of [['EPERM', true], ['EBUSY', true], ['EXDEV', false]]) {
            it(`改名持續失敗(${code}): reject, 目標舊檔逐位不變、無暫存檔、不退回直接覆寫`, async function() {
                let fd = fresh()
                seed(fd)
                let direct = await inject('writeFileSync', 0, (p) => p.endsWith('.json'), (org, n, ...a) => org(...a), () => {
                    return inject('renameSync', 1, (p) => p.endsWith(fnOf('b')), (org, n, from, to) => {
                        throw errSys(code, to)
                    }, () => mute(() => call(fd)))
                })
                let renamed = direct.r
                assert.strictEqual(direct.hits, 0, '不得直接寫目標檔')
                assert.ok(renamed.hits >= (busy ? 2 : 1), `改名次數 ${renamed.hits}`)
                assertFail(renamed.r, MSG_WRITE, [code])
                assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
                assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, 'OLD-b', 'OLD-c'])
            })
        }

        it('改名暫時被占用(EBUSY 一次)後成功: 重試而 resolve, 各檔為新內容', async function() {
            let fd = fresh()
            seed(fd)
            let { r, hits } = await inject('renameSync', 1, (p) => p.endsWith(fnOf('b')), (org, n, from, to) => {
                if (n === 1) {
                    throw errSys('EBUSY', to)
                }
                return org(from, to)
            }, () => mute(() => call(fd)))
            assert.strictEqual(hits, 2)
            assert.strictEqual(r.err, null)
            assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, EXPECT.b, EXPECT.c])
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
        })

        it('多個 keysIn 與 method: 第一個檔即失敗時只呼叫第一個 calc 一次, 不寫出任何檔', async function() {
            let fd = fresh()
            let { kp, st } = genKp()
            let { r, hits } = await inject('renameSync', 1, () => true, (org, n, from, to) => {
                throw errSys('EACCES', to)
            }, () => mute(() => call(fd, { names: ['fx', 'gx'], kp, opt: { keysIn: ['k1', 'k2'] } })))
            assert.ok(hits >= 1)
            assertFail(r, MSG_WRITE, ['EACCES'])
            assert.deepStrictEqual(ls(fd), [])
            assert.deepStrictEqual(st, { fx: 1, gx: 0 })
        })

    })

    describe('W5 序列無法轉成 JSON', function() {

        let BADS = [
            ['BigInt', () => 7n],
            ['toJSON拋錯', () => ({
                toJSON() {
                    throw new Error(SENT)
                },
            })],
            ['循環參照', () => {
                let o = { k: SENT }
                o.self = o
                return o
            }],
            ['Symbol', () => Symbol(SENT)],
            ['函數', () => () => SENT],
            ['toJSON回傳undefined', () => ({ toJSON: () => undefined })],
            ['toJSON回傳Symbol', () => ({ toJSON: () => Symbol(SENT) })],
            ['toJSON回傳函數', () => ({ toJSON: () => () => SENT })],
        ]

        for (let [tag, gen] of BADS) {
            it(`第二期之 time 為${tag}: reject 固定訊息、不回顯, 目標舊檔不變、無暫存檔、其後之 calc 不呼叫`, async function() {
                let fd = fresh()
                seed(fd)
                let periods = [PERIODS[0], { period: 'b', len: 2, vs: [{ time: 'u0', X: 21 }, { time: gen(), X: 33 }] }, PERIODS[2]]
                let { kp, st } = genKp(periods)
                let r = await mute(() => call(fd, { names: ['fx', 'gx'], kp }))
                assertFail(r, MSG_TIME, null)
                assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
                assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, 'OLD-b', 'OLD-c'])
                assert.deepStrictEqual(st, { fx: 1, gx: 0 })
            })
        }

        it('time 為 undefined 或列沒有 time 者不拒: 該列照寫而沒有 time; 其餘可轉 JSON 之值(null、數值、布林、Date、物件)照 JSON.stringify 寫出, toJSON 只呼叫 1 次', async function() {
            let fd = fresh()
            let nTo = 0
            let once = {
                toJSON: (k) => {
                    nTo++
                    return nTo === 1 ? `once-${k}` : undefined
                },
            }
            let times = [undefined, null, 5, NaN, false, new Date(0), { a: 'x', b: undefined }, once, 'param', '']
            let vs = [{ X: 3 }, ...times.map((time) => ({ time, X: 3 }))]
            await call(fd, { kp: genKp([{ period: 'a', len: 1, vs }]).kp })
            let ts = ['', '', '"time":null,', '"time":5,', '"time":null,', '"time":false,', '"time":"1970-01-01T00:00:00.000Z",', '"time":{"a":"x"},', '"time":"once-time",', '"time":"param",', '"time":"",']
            assert.strictEqual(read(fd, 'a'), `[${ts.map((t) => `{${t}"param":1}`).join(',')}]`)
            assert.strictEqual(nTo, 1)
        })

    })

    describe('W6 寫出目標 fdSelfData', function() {

        for (let [tag, tail] of [['尾端', 'o\0'], ['中段', 'o\0ut'], ['單一字元', '\0']]) {
            for (let denyOutput of [false, true]) {
                it(`含 NUL(${tag}, denyOutput=${denyOutput}): reject 固定訊息, funAddKeysIn 與 calc 未呼叫、不建立任何物`, async function() {
                    let d = fresh()
                    let { kp, st } = genKp()
                    let nAdd = 0
                    let funAddKeysIn = (v) => {
                        nAdd++
                        return v
                    }
                    let r = await mute(() => call(`${d}${path.sep}${tail}`, { kp, opt: { denyOutput, funAddKeysIn } }))
                    assertFail(r, MSG_NUL, null)
                    assert.strictEqual(nAdd, 0)
                    assert.deepStrictEqual(st, { fx: 0, gx: 0 })
                    assert.deepStrictEqual(ls(d), [])
                })
            }
        }

        it('非字串或空字串: 訊息為 invalid fdSelfData: must be a non-empty string(V19, wsemi chkPath 之二分; 第 795 項起,原為 invalid fdSelfData; 全部必須參數之訊息見 unit-dataConvertArgs)', async function() {
            for (let [i, v] of [undefined, null, 0, 1, true, '', [], ['a'], {}].entries()) {
                let { kp, st } = genKp()
                let r = await mute(() => call(v, { kp }))
                assert.ok(r.err instanceof Error, `${i}`)
                assert.strictEqual(r.err.message, 'invalid fdSelfData: must be a non-empty string', `${i}`)
                assert.deepStrictEqual(st, { fx: 0, gx: 0 })
            }
        })

    })

    //WIN, 執行環境是否為 Windows(只用於 fdSelfData 之磁碟代號寫法; 組成檔名之段之規則自第 795 項起不依平台)
    let WIN = process.platform === 'win32'

    //組成檔名之段之規則(第 795 項: wsemi 之 chkPath 之 segment, 固定套 Windows 之嚴格規則而不依執行環境, 各平台之結果相同; 原 isFileName 依執行環境):
    //  BADS_ALL 分隔字元、'.'、'..' 與 NUL; BADS_WIN Windows 不允許之字元(冒號、< > " | ? *、控制字元); BADS_STRICT 尾端為點或空白、Windows 保留裝置名(含加副檔名、大小寫不分、上標數字)
    let BADS_SEP = ['..', '.', '/', 'a/b', '../x', 'a/../b', '\\', 'a\\b', '..\\x']
    let BADS_NUL = ['\0', 'a\0b']
    let BADS_ALL = [...BADS_SEP, ...BADS_NUL]
    let BADS_WIN = [':', 'a:b', 'a<b', 'a>b', 'a"b', 'a|b', 'a?b', 'a*b', `a${String.fromCharCode(1)}b`, 'a\nb', 'a\tb', `a${String.fromCharCode(31)}b`]
    let BADS_STRICT = ['x.', 'x ', 'a. ', ' ', '...', ' 首尾空白 ', 'nul', 'NUL', 'Nul.txt', 'con', 'CON.x', 'prn', 'aux', 'com1', 'COM9', 'lpt1', 'LPT0.log', 'CON .x', 'conin$', 'CONOUT$', 'com¹', 'LPT²']

    //segMsg, 值 v 作為名稱 name 之一段不合時 wsemi 之 chkPath 之說明字串(逐字; 不含輸入值): 非字串或空字串、含 NUL、其餘(分隔字元、'.'、'..'、Windows 規則)
    let segMsg = (name, v) => {
        if (typeof v !== 'string' || v === '') {
            return `invalid ${name}: must be a non-empty string`
        }
        if (v.includes('\0')) {
            return `invalid ${name}: must not contain a NUL character`
        }
        return `invalid ${name}: must be a single file or folder name (no path separators, not '.' or '..', no control characters or <>:"|?*, no trailing dot or space, not a Windows reserved device name)`
    }

    //withPlatform, 執行 fn 期間把 process.platform 換成 plat(模擬他平台; 用畢還原)
    let withPlatform = async (plat, fn) => {
        let desc = Object.getOwnPropertyDescriptor(process, 'platform')
        Object.defineProperty(process, 'platform', { value: plat, configurable: true, enumerable: desc.enumerable, writable: true })
        try {
            return await fn()
        }
        finally {
            Object.defineProperty(process, 'platform', desc)
        }
    }

    //callNames, 可指定組成檔名之各段
    let callNames = (fd, { cointpe = 'price', keyKind = 'ohlc', methods = methodsOf(), kp = genKp().kp, opt = {} } = {}) => dataConvert('t', 'SYM', '4hr', cointpe, keyKind, methods, [{ time: 't0' }], kp, fd, { keysIn: ['k1'], ...opt })

    //POSITIONS, 把值 v 放到各位置之呼叫參數與該位置之名稱(訊息中之 <名稱>; keysIn、method 放在第 2 個以驗索引)
    let POSITIONS = [
        ['cointpe', 'cointpe', (v) => ({ cointpe: v })],
        ['keyKind', 'keyKind', (v) => ({ keyKind: v })],
        ['keysIn 元素', 'opt.keysIn[1]', (v) => ({ opt: { keysIn: ['k1', v] } })],
        ['method', 'methods[1].method', (v) => ({ methods: methodsOf(['fx', v]), extra: v })],
        ['keyOut', 'deal.keyOut', (v) => ({ methods: [...methodsOf(), { method: 'gx', deals: [{ keyOut: 'X', nm: { avg: 1, std: 2 } }, { keyOut: v, nm: { avg: 1, std: 2 } }] }] })],
    ]

    describe('W8 組成檔名之段', function() {

        //guarded, 執行 fn 期間, 寫檔、建夾、改名之目標須在本案之夾 fdCase 內: 以分隔字元起首或帶磁碟代號之段會使組出之路徑指到磁碟根或他處, 不檢核之版本於此擋下而不使其發生
        let guarded = async (fdCase, fn) => {
            let targets = [['writeFileSync', 0], ['mkdirSync', 0], ['renameSync', 1]]
            let orgs = {}
            let outside = []
            targets.forEach(([name, i]) => {
                orgs[name] = fs[name]
                fs[name] = (...args) => {
                    let p = path.resolve(String(args[i]))
                    if (!p.startsWith(`${fdCase}${path.sep}`)) {
                        outside.push(p)
                        throw Object.assign(new Error('GUARD'), { code: 'EACCES' })
                    }
                    return orgs[name](...args)
                }
            })
            try {
                let r = await fn()
                return { r, outside }
            }
            finally {
                targets.forEach(([name]) => {
                    fs[name] = orgs[name]
                })
            }
        }

        //runBad, 以 v 放在指定位置呼叫, 回傳觀察
        let runBad = async (make, v, denyOutput) => {
            let d = fresh()
            let fd = path.join(d, 'out')
            let { kp, st } = genKp()
            let nAdd = 0
            let funAddKeysIn = (x) => {
                nAdd++
                return x
            }
            let a = make(v)
            if (a.extra !== undefined) {
                let calls = kp.fx
                kp[a.extra] = calls
            }
            let { r, outside } = await guarded(d, () => mute(() => callNames(fd, { ...a, kp, opt: { keysIn: ['k1'], ...a.opt, denyOutput, funAddKeysIn } })))
            return { r, outside, st, nAdd, made: ls(d) }
        }

        for (let [pos, name, make] of POSITIONS) {

            it(`${pos}: 分隔字元、'.'、'..'、NUL 之值 ⇒ chkPath 之固定訊息 reject(denyOutput 開與關), 不呼叫 funAddKeysIn 與 calc、不建立任何物`, async function() {
                for (let v of BADS_ALL) {
                    for (let denyOutput of [false, true]) {
                        let tag = `${JSON.stringify(v)} denyOutput=${denyOutput}`
                        let o = await runBad(make, v, denyOutput)
                        assert.ok(o.r.err instanceof Error, tag)
                        assert.strictEqual(o.r.err.message, segMsg(name, v), tag)
                        assert.deepStrictEqual(o.r.outs, [], tag)
                        assert.strictEqual(o.nAdd, 0, tag)
                        assert.deepStrictEqual(o.st, { fx: 0, gx: 0 }, tag)
                        assert.deepStrictEqual(o.made, [], tag)
                        assert.deepStrictEqual(o.outside, [], tag)
                    }
                }
            })

            it(`${pos}: Windows 不可作檔名之字元(冒號、< > " | ? *、控制字元)、尾端為點或空白、保留裝置名 ⇒ 各平台皆 chkPath 之固定訊息 reject 且不建立任何物(模擬非 win32 之平台亦同)`, async function() {
                for (let plat of ['win32', 'linux', 'darwin']) {
                    await withPlatform(plat, async () => {
                        for (let v of [...BADS_WIN, ...BADS_STRICT]) {
                            let tag = `${plat} ${JSON.stringify(v)}`
                            let o = await runBad(make, v, false)
                            assert.ok(o.r.err instanceof Error, tag)
                            assert.strictEqual(o.r.err.message, segMsg(name, v), tag)
                            assert.strictEqual(o.nAdd, 0, tag)
                            assert.deepStrictEqual(o.st, { fx: 0, gx: 0 }, tag)
                            assert.deepStrictEqual(o.made, [], tag)
                            assert.deepStrictEqual(o.outside, [], tag)
                        }
                    })
                }
            })

        }

        let LEGITS = ['價格', '中文 與 空白', '..a', '..hidden', '.x', 'a b', 'a\'b', 'a&b#c%d', 'a(b)[c]{d}', 'a;b,c=d+e', 'a!b@c$d^e~f', 'ünï-é', 'nulx', 'console', 'com10', 'lpt', 'a.nul', 'x.con']

        it('合法名稱(中文、空白、`..` 起首之一般名稱、各種符號、保留裝置名之相似字樣)放在全部位置: 寫出之檔名即各段原樣、內容正確、夾內只有該些檔', async function() {
            for (let v of LEGITS) {
                let fd = fresh()
                let tag = JSON.stringify(v)
                let { kp } = genKp([{ period: v, len: 1, vs: [{ time: 't0', [v]: 5 }] }]) //keyOut 須為結果列之鍵(R-MIS-02)
                kp[v] = kp.fx
                let methods = [{ method: v, deals: [{ keyOut: v, nm: { avg: 1, std: 2 } }] }]
                let rs = await dataConvert('t', 'SYM', '4hr', v, v, methods, [{ time: 't0' }], kp, fd, { keysIn: [v] })
                let fn = `${v}_${v}_${v}_${v}_${v}_${v}.json`
                assert.deepStrictEqual(ls(fd), [fn], tag)
                assert.strictEqual(fs.readFileSync(path.join(fd, fn), 'utf8'), '[{"time":"t0","param":2}]', tag)
                assert.strictEqual(rs.length, 1, tag)
            }
        })

        it('deal.keyIn 指定而不在 keysIn 內之 deal 不處理, 其 keyOut 不檢核', async function() {
            let fd = fresh()
            let methods = [{ method: 'fx', deals: [{ keyIn: 'other', keyOut: '../x', nm: { avg: 1, std: 2 } }, { keyOut: 'X', nm: { avg: 1, std: 2 } }] }]
            await callNames(fd, { methods })
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
        })

        it('keysIn 之元素非非空字串仍為原訊息(先於檔名之檢核)', async function() {
            let fd = fresh()
            let r = await mute(() => callNames(fd, { opt: { keysIn: ['k1', 5] } }))
            assertFail(r, 'invalid opt.keysIn[1]: must be a non-empty string', null)
        })

    })

    describe('W9 各期之 period', function() {

        //MSG_P, 該期之 period 為 undefined 或 null 者屬回傳形狀不符(不帶期之索引), 其餘為檔名段之說明字串
        let MSG_P = (i, j, p) => (p === undefined || p === null ? `invalid methods[${i}].result: must be an array of { period, len, vs } objects` : segMsg(`methods[${i}].result[${j}].period`, p))

        //mid, 三期之第 2 期用 p
        let mid = (p) => [PERIODS[0], { period: p, len: 2, vs: [{ time: 'u0', X: 21 }] }, PERIODS[2]]

        let BAD_PERIODS = [...BADS_ALL, '', undefined, null, true, {}, ['a'], Symbol(SENT), NaN, Infinity, -Infinity, { toString: () => 'ok' }]

        it('不可作檔名之 period ⇒ chkPath 之固定訊息 reject(含 denyOutput; 非字串或空字串為 must be a non-empty string; undefined 與 null 為回傳形狀之訊息), 同一結果之任何檔皆不寫出(連其前之有效期), 其後之 calc 不呼叫', async function() {
            for (let [k, p] of BAD_PERIODS.entries()) {
                for (let denyOutput of [false, true]) {
                    let d = fresh()
                    let fd = path.join(d, 'out')
                    let { kp, st } = genKp(mid(p))
                    let r = await mute(() => call(fd, { names: ['fx', 'gx'], kp, opt: { denyOutput } }))
                    let tag = `#${k} denyOutput=${denyOutput}`
                    assert.ok(r.err instanceof Error, tag)
                    assert.strictEqual(r.err.message, MSG_P(0, 1, p), tag)
                    assert.deepStrictEqual(r.outs, [], tag)
                    assert.deepStrictEqual(ls(d), [], tag)
                    assert.deepStrictEqual(st, { fx: 1, gx: 0 }, tag)
                }
            }
        })

        it('Windows 不可作檔名之 period(冒號、< > " | ? *、控制字元、尾端為點或空白、保留裝置名) ⇒ 各平台皆 reject 且不寫出(模擬非 win32 之平台亦同)', async function() {
            for (let plat of ['win32', 'linux', 'darwin']) {
                await withPlatform(plat, async () => {
                    for (let p of [...BADS_WIN, ...BADS_STRICT]) {
                        let d = fresh()
                        let fd = path.join(d, 'out')
                        let r = await mute(() => call(fd, { kp: genKp(mid(p)).kp }))
                        let tag = `${plat} ${JSON.stringify(p)}`
                        assert.ok(r.err instanceof Error, tag)
                        assert.strictEqual(r.err.message, MSG_P(0, 1, p), tag)
                        assert.deepStrictEqual(ls(d), [], tag)
                    }
                })
            }
        })

        it('後一個 method 之結果有不可用之 period: 先前 method 已寫出之檔保留(整組非原子), 該結果不寫出、舊檔不變', async function() {
            let fd = fresh()
            seed(fd)
            fs.writeFileSync(path.join(fd, fnOf('a', 'gx')), 'OLD-gx', 'utf8')
            let kp = { fx: genKp().kp.fx, gx: genKp([PERIODS[0], PERIODS[1], { period: 'a/b', len: 3, vs: [] }]).kp.fx }
            let r = await mute(() => call(fd, { names: ['fx', 'gx'], kp }))
            assertFail(r, MSG_P(1, 2, 'a/b'), null)
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('a', 'gx'), fnOf('b'), fnOf('c')].sort())
            assert.deepStrictEqual([read(fd, 'a'), read(fd, 'b'), read(fd, 'c')], [EXPECT.a, EXPECT.b, EXPECT.c])
            assert.strictEqual(read(fd, 'a', 'gx'), 'OLD-gx')
        })

        it('有限數與 bigint 之 period 照常寫出(檔名為其字串)', async function() {
            let fd = fresh()
            let periods = [5, 0, -1.5, 1e21, 10n].map((period, i) => ({ period, len: 1, vs: [{ time: `t${i}`, X: i * 2 + 1 }] }))
            await call(fd, { kp: genKp(periods).kp })
            assert.deepStrictEqual(ls(fd), ['5', '0', '-1.5', '1e+21', '10'].map((p) => fnOf(p)).sort())
            assert.strictEqual(read(fd, '10'), '[{"time":"t4","param":4}]')
        })

    })

    describe('W10 檢測之值即使用之值與完整路徑', function() {

        //flip, 存取器: 第 1 次回傳 good, 其後回傳 bad; st.n 記讀取次數
        let flip = (obj, key, good, bad) => {
            let st = { n: 0 }
            Object.defineProperty(obj, key, {
                enumerable: true,
                get: () => {
                    st.n++
                    return st.n === 1 ? good : bad
                },
            })
            return st
        }

        it('method、deals、keyOut 為存取器(第 2 次起回傳他值): 檔名用第 1 次讀得之值、各只讀 1 次(含兩個 keyIn)', async function() {
            let d = fresh()
            let fd = path.join(d, 'out')
            let deal = { nm: { avg: 1, std: 2 } }
            let sKeyOut = flip(deal, 'keyOut', 'X', '../../evil')
            let m = {}
            let sMethod = flip(m, 'method', 'fx', '../evil')
            let sDeals = flip(m, 'deals', [deal], [{ keyOut: '../evil2', nm: { avg: 1, std: 2 } }])
            let rs = await callNames(fd, { methods: [m], opt: { keysIn: ['k1', 'k2'] } })
            assert.deepStrictEqual(ls(d), ['out'])
            assert.deepStrictEqual(ls(fd), ['k1', 'k2'].flatMap((k) => ['a', 'b', 'c'].map((p) => fnOf(p, 'fx', k))).sort())
            assert.deepStrictEqual(rs.map((r) => [r.method, r.keyOut]), [['fx', 'X'], ['fx', 'X']])
            assert.deepStrictEqual([sMethod.n, sDeals.n, sKeyOut.n], [1, 1, 1])
        })

        it('同一 deal 物件用於兩個 method: keyOut 只讀 1 次', async function() {
            let fd = fresh()
            let deal = { nm: { avg: 1, std: 2 } }
            let sKeyOut = flip(deal, 'keyOut', 'X', '../evil')
            await callNames(fd, { methods: [{ method: 'fx', deals: [deal] }, { method: 'gx', deals: [deal] }] })
            assert.strictEqual(sKeyOut.n, 1)
            assert.deepStrictEqual(ls(fd), ['fx', 'gx'].flatMap((m) => ['a', 'b', 'c'].map((p) => fnOf(p, m))).sort())
        })

        it('keyIn 為存取器(第 2 次起回傳另一個 keysIn 內之值): 比對與檔名用第 1 次讀得之值, 兩個 keyIn、兩個 method 共用同一 deal 之全程只讀 1 次', async function() {
            let fd = fresh()
            let deal = { keyOut: 'X', nm: { avg: 1, std: 2 } }
            let sKeyIn = flip(deal, 'keyIn', 'k1', 'k2')
            let rs = await callNames(fd, { methods: [{ method: 'fx', deals: [deal] }, { method: 'gx', deals: [deal] }], opt: { keysIn: ['k1', 'k2'] } })
            assert.deepStrictEqual(rs.map((r) => [r.method, r.keyIn]), [['fx', 'k1'], ['gx', 'k1']])
            assert.deepStrictEqual(ls(fd), ['fx', 'gx'].flatMap((m) => ['a', 'b', 'c'].map((p) => fnOf(p, m, 'k1'))).sort())
            assert.strictEqual(sKeyIn.n, 1)
        })

        it('keyIn 第 1 次讀得不在 keysIn 內(不處理、不檢核), 其後回傳 keysIn 內之值: 仍不處理', async function() {
            let fd = fresh()
            let skipped = { nm: 'not-checked' }
            let sKeyIn = flip(skipped, 'keyIn', 'zzz', 'k1')
            let kept = { keyOut: 'X', nm: { avg: 1, std: 2 } }
            let rs = await callNames(fd, { methods: [{ method: 'fx', deals: [skipped, kept] }] })
            assert.deepStrictEqual(rs.map((r) => [r.method, r.keyIn]), [['fx', 'k1']])
            assert.deepStrictEqual(ls(fd), ['a', 'b', 'c'].map((p) => fnOf(p)).sort())
            assert.strictEqual(sKeyIn.n, 1)
        })

        it('keyIn 第 1 次讀得未給(處理全部 keyIn), 其後回傳 keysIn 外之值: 仍處理全部 keyIn', async function() {
            let fd = fresh()
            let deal = { keyOut: 'X', nm: { avg: 1, std: 2 } }
            let sKeyIn = flip(deal, 'keyIn', undefined, 'zzz')
            let rs = await callNames(fd, { methods: [{ method: 'fx', deals: [deal] }], opt: { keysIn: ['k1', 'k2'] } })
            assert.deepStrictEqual(rs.map((r) => r.keyIn), ['k1', 'k2'])
            assert.strictEqual(sKeyIn.n, 1)
        })

        it('檢核後(funAddKeysIn 執行時)於 methods、deals 增加元素: 不處理新增者', async function() {
            let d = fresh()
            let fd = path.join(d, 'out')
            let deals = [{ keyOut: 'X', nm: { avg: 1, std: 2 } }]
            let methods = [{ method: 'fx', deals }]
            let funAddKeysIn = (v) => {
                methods.push({ method: '../evil', deals: [{ keyOut: 'X', nm: { avg: 1, std: 2 } }] })
                deals.push({ keyOut: '../evil', nm: { avg: 1, std: 2 } })
                return v
            }
            let { kp, st } = genKp()
            kp['../evil'] = kp.gx
            let rs = await callNames(fd, { methods, kp, opt: { funAddKeysIn } })
            assert.strictEqual(rs.length, 1)
            assert.deepStrictEqual(st, { fx: 1, gx: 0 })
            assert.deepStrictEqual(ls(d), ['out'])
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
        })

        it('period 為存取器(第 2 次起回傳他值): 檔名用檢核時讀得之值', async function() {
            let d = fresh()
            let fd = path.join(d, 'out')
            let kp = {
                fx: async () => {
                    let r = { len: 1, vs: [{ time: 't0', X: 3 }] }
                    flip(r, 'period', 'a', '../../evil')
                    return [r]
                },
                gx: async () => [],
            }
            await callNames(fd, { kp })
            assert.deepStrictEqual(ls(d), ['out'])
            assert.deepStrictEqual(ls(fd), [fnOf('a')])
        })

        it('組好之完整路徑不在輸出夾內(注入: path.resolve 組檔名時指到他處)⇒ reject 固定訊息, 內外皆不寫出', async function() {
            for (let [tag, outsideOf] of [['上層', (fd) => path.dirname(fd)], ['同層名稱前綴相同之夾', (fd) => `${fd}2`], ['輸出夾本身', null]]) {
                let d = fresh()
                let fd = path.join(d, 'out')
                fs.mkdirSync(fd)
                let org = path.resolve
                path.resolve = (...a) => {
                    if (a.length === 2 && a[0] === fd && String(a[1]).endsWith('.json')) {
                        return outsideOf === null ? org(fd) : org(outsideOf(fd), a[1])
                    }
                    return org(...a)
                }
                let r
                try {
                    r = await mute(() => callNames(fd))
                }
                finally {
                    path.resolve = org
                }
                assert.ok(r.err instanceof Error, tag)
                assert.strictEqual(r.err.message, 'invalid output file: must be inside fdSelfData', tag)
                assert.deepStrictEqual(ls(d), ['out'], tag)
                assert.deepStrictEqual(ls(fd), [], tag)
            }
        })

        it('執行環境沒有 process.getBuiltinModule(較舊之 Node)時照常寫入(完整路徑之確認使用注入之 path)', async function() {
            let fd = fresh()
            let org = process.getBuiltinModule
            process.getBuiltinModule = undefined
            try {
                await callNames(fd)
            }
            finally {
                process.getBuiltinModule = org
            }
            assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')])
        })

        it('相對路徑之 fdSelfData 以呼叫當下之工作目錄解析一次: 計算或轉 JSON 期間工作目錄改變者, 全部檔仍寫入同一夾', async function() {
            let org = process.cwd()
            for (let when of ['calc', 'toJSON']) {
                let d = fresh()
                let [a, b] = ['a', 'b'].map((k) => path.join(d, k))
                fs.mkdirSync(a)
                fs.mkdirSync(b)
                let go = () => process.chdir(b)
                let time = {
                    toJSON: () => {
                        go()
                        return 't1'
                    },
                }
                let kp = {
                    fx: async () => {
                        if (when === 'calc') {
                            go()
                        }
                        return [{ period: 'a', len: 1, vs: [{ time: when === 'toJSON' ? time : 't1', X: 3 }] }, { period: 'b', len: 1, vs: [{ time: 't2', X: 5 }] }]
                    },
                }
                try {
                    process.chdir(a)
                    await callNames('out', { kp })
                }
                finally {
                    process.chdir(org)
                }
                assert.deepStrictEqual([ls(path.join(a, 'out')), ls(b)], [[fnOf('a'), fnOf('b')], []], when)
                assert.strictEqual(read(path.join(a, 'out'), 'a'), '[{"time":"t1","param":1}]')
            }
        })

        it('fdSelfData 之各種合法寫法(相對、`./`、尾端分隔字元、含 `..` 段、大小寫不同之磁碟代號)照常寫入', async function() {
            let rel = (fd) => path.relative(process.cwd(), fd)
            let forms = [
                ['相對', rel],
                ['./相對', (fd) => `.${path.sep}${rel(fd)}`],
                ['尾端分隔字元', (fd) => `${fd}${path.sep}`],
                ['相對加尾端斜線', (fd) => `${rel(fd).replace(/\\/g, '/')}/`],
                ['含..段', (fd) => `${fd}${path.sep}x${path.sep}..`],
                ['開頭小寫(Windows 磁碟代號)', (fd) => WIN ? fd.slice(0, 1).toLowerCase() + fd.slice(1) : fd],
            ]
            for (let [tag, of] of forms) {
                let fd = fresh()
                await callNames(of(fd))
                assert.deepStrictEqual(ls(fd), [fnOf('a'), fnOf('b'), fnOf('c')], tag)
            }
        })

    })

})
