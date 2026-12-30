import assert from 'assert'
import dataCalibrate from '../src/dataCalibrate.mjs'


//規格來源: src/dataCalibrate.mjs 檔頭註解
//  dataCalibrate(calcFn, arrSrc, arrRef, pairs, optMethodInit, opt): 校正 optMethod, 使來源側各 keyOut 之
//  z-score 分布形狀對齊參考側對應 keyOut
//    形狀特徵 zshape = { 十分位 qs, |z|<0.1 之佔比 pNearZero }, 有限值不足 100 筆時為 null
//    距離 dist = 十分位平均絕對差 + pNearZero 差, 任一側形狀為 null 時為 Infinity
//    目標函數 score = 各 pair 之 dist 平均, 以 params 之值為鍵做快取
//    搜尋為逐維座標下降: 每維先粗掃 (現值 + 0 + ±mags), 再以粗掃最佳為中心做倍率細化與微調
//    防churn: 需 (score0-scoreBest)/score0 > threshold 且 (score0-scoreBest) > thresholdAbs 才採納; score0 非有限而 scoreBest 為有限者直接採納
//    計算失敗: calcFn 拋錯或結果列沒有 keyOutSrc 之候選其分數為 Infinity, 照舊取其餘之最佳, 失敗數列入 opt.funLog 之進度訊息(無失敗者訊息不變); 沒有任何候選得到有限分數而其中有失敗者拋第一個失敗之原因(參考側之形狀無法估計者除外: 無從評分而與候選失敗與否無關, 照常回傳不採納); 最終 optMethod 之形狀對照計算失敗者亦拋固定訊息; 參考側沒有 keyOutRef 者於搜尋前拋
//      calcFn 之回傳不是各期物件 { period, len, vs } 之陣列者(含 period 或 len 為 undefined、null)亦為計算失敗, 訊息固定, 參考側與來源側同一判定(空陣列為有效; period 與 len 只檢是否存在, 不限型別與內容)
//      各期皆至多 1 列而攤平後之總列數已達 100 者照常判定有無該鍵(以全期之值評分, 不是資料筆數不足)
//    有效數字(數字字串轉為數值, 缺值不計入)不足 100 筆、標準差為 0, 或平均、標準差不是有限值者為形狀無法估計, 不屬計算失敗
//    鍵是否存在(keyOutSrc、keyOutRef)不計由 Object.prototype 繼承者
//    搜尋時寫入選項鍵一律建立自有鍵(鍵名為 __proto__ 等者亦同): 評分所用之值與回傳之 optMethod、optMethodBest 相同
//    起始值不是有效數字之鍵: 未給 opt.params 時不搜尋而原樣傳入 calcFn; opt.params 列出者拒收(未給起始值, 即沒有該鍵、undefined、null 者以 0 起算或照舊); 沒有任何可搜尋之鍵者同空之 opt.params
//    opt.funLog 回傳 Promise 者等待其完成; 其拒絕與同步拋錯相同, 由回傳之 Promise 傳出
//    回傳 { adopt, optMethod, optMethodBest, score0, scoreBest, nEval, detail }
//      adopt=false 時 optMethod 維持 optMethodInit, optMethodBest 仍為搜尋所得最佳值


//測試用 K 線: 僅需 time 與供 calcFn 取用之欄位
let mkArr = (n) => {
    let arr = []
    for (let i = 0; i < n; i++) {
        arr.push({ time: `t${i}`, u: Math.sin(i * 1.7) })
    }
    return arr
}

//測試用 calcFn: X = u + a*u^2 (a 取自 optMethod.a, 預設 0), Y 與 X 同值供異名 pair 使用
//  二次項會改變分布之偏態, 故 z-score 形狀隨 a 變動
//  兩側取相同 a 時形狀完全一致 → dist 為 0, 此即目標函數之唯一最小值
let mkCalcFn = () => {
    let calls = []
    let calcFn = async (arr, keyIn, optMethod) => {
        calls.push({ n: arr.length, keyIn, optMethod: { ...optMethod } })
        let a = optMethod.a !== undefined ? optMethod.a : 0
        let vs = arr.map((v) => {
            let x = v.u + a * v.u * v.u
            return { time: v.time, X: x, Y: x }
        })
        return [{ period: 'p1', len: 1, vs }]
    }
    return { calcFn, calls }
}


describe('dataCalibrate', function() {

    it('回傳物件須含規格所列之各鍵', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.deepStrictEqual(Object.keys(r).sort(), ['adopt', 'detail', 'nEval', 'optMethod', 'optMethodBest', 'score0', 'scoreBest'])
        assert.strictEqual(typeof r.adopt, 'boolean')
        assert.ok(Array.isArray(r.detail))
    })

    it('搜尋須收斂至使兩側形狀一致之參數 (參考側 a=0.1 → 最佳 a=0.1, 距離為 0)', async function() {
        //ref 側以 optMethodRef={a:0.1} 產生形狀, src 側取同值時兩序列完全相同 → 十分位與 pNearZero 皆相等 → dist=0
        //0.1 落在預設粗掃階梯 mags 內, 故粗掃即可命中, 後續細化因無法再降低而保持該值
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.optMethodBest.a, 0.1)
        assert.strictEqual(r.scoreBest, 0)
        assert.ok(r.score0 > 0, '起點 a=0 之距離須大於 0')
        assert.strictEqual(r.adopt, true, '相對與絕對改善皆達門檻須採納')
        assert.deepStrictEqual(r.optMethod, { a: 0.1 })
        assert.strictEqual(r.detail[0].dist, 0)
        assert.strictEqual(r.detail[0].pNearZeroSrc, r.detail[0].pNearZeroRef)
    })

    it('參考側須以 opt.optMethodRef 呼叫, keyIn 未指定時為 none', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.deepStrictEqual(m.calls[0].optMethod, { a: 0.1 }, '第一次呼叫為參考側')
        assert.strictEqual(m.calls[0].keyIn, 'none')
    })

    it('opt.keyIn 須原樣傳入 calcFn', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { keyIn: 'Close' })
        m.calls.forEach((v, i) => {
            assert.strictEqual(v.keyIn, 'Close', `第 ${i} 次呼叫`)
        })
    })

    it('目標函數具快取: calcFn 呼叫次數為 nEval 加 2 (參考側一次 + 最終 detail 一次)', async function() {
        //粗掃候選含重複值(現值與 0 或 ±mags 可能重合), 細化階段亦會重訪, 命中快取者不再呼叫 calcFn
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(m.calls.length, r.nEval + 2)
    })

    it('pairs 之字串縮寫須展開為兩側同名之 keyOut', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.detail.length, 1)
        assert.strictEqual(r.detail[0].keyOutSrc, 'X')
        assert.strictEqual(r.detail[0].keyOutRef, 'X')
    })

    it('pairs 之物件形式可指定兩側不同名之 keyOut', async function() {
        //Y 與 X 同值, 故 keyOutSrc=Y 對 keyOutRef=X 之最佳解仍為 a=0.1
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, [{ keyOutSrc: 'Y', keyOutRef: 'X' }], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.detail[0].keyOutSrc, 'Y')
        assert.strictEqual(r.detail[0].keyOutRef, 'X')
        assert.strictEqual(r.optMethodBest.a, 0.1)
        assert.strictEqual(r.scoreBest, 0)
    })

    it('防churn: 絕對改善未達 thresholdAbs 時不採納, optMethod 維持起始值', async function() {
        //起點 a=0.3 之距離約 0.087, 搜尋雖找到 a=0.1 使距離為 0, 但絕對改善 0.087 未達 thresholdAbs=1
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0.3 }, { optMethodRef: { a: 0.1 }, thresholdAbs: 1 })
        assert.strictEqual(r.adopt, false)
        assert.deepStrictEqual(r.optMethod, { a: 0.3 }, '不採納時須回傳起始值')
        assert.strictEqual(r.optMethodBest.a, 0.1, '不採納亦須回報搜尋所得最佳值')
        assert.ok(r.score0 - r.scoreBest > 0, '確有改善只是未達門檻')
    })

    it('防churn: 搜尋無改善時不採納', async function() {
        //對不影響 calcFn 之參數 c 搜尋, 各候選之距離皆與起點相同 → 改善為 0
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0.1 }, { params: ['c'], optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.score0, r.scoreBest)
        assert.strictEqual(r.adopt, false)
        assert.deepStrictEqual(r.optMethod, { a: 0.1 })
    })

    it('params 指定 optMethodInit 內不存在之鍵時以 0 起算, 其餘鍵原樣保留', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { b: 5 }, { params: ['a'], optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.optMethodBest.b, 5, '未列入 params 之鍵須保留')
        assert.strictEqual(r.optMethodBest.a, 0.1)
        assert.strictEqual(m.calls[1].optMethod.a, 0, '搜尋起點須以 0 起算')
    })

    it('有限值不足 100 筆時形狀無法估計, 距離與分數為 Infinity 且不採納', async function() {
        //zshape 於 n<100 回傳 null, dist 對 null 給 Infinity
        let arr = mkArr(50)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.score0, Infinity)
        assert.strictEqual(r.scoreBest, Infinity)
        assert.strictEqual(r.adopt, false)
        assert.strictEqual(r.detail[0].dist, Infinity)
        assert.strictEqual(r.detail[0].pNearZeroSrc, null)
        assert.strictEqual(r.detail[0].pNearZeroRef, null)
    })

    it('calcFn 拋錯之候選其分數為 Infinity, 不影響整體流程', async function() {
        //僅在 a 為某特定值時拋錯, 該候選應被視為 Infinity 而不中斷搜尋
        let arr = mkArr(400)
        let calcFn = async (arr2, keyIn, optMethod) => {
            let a = optMethod.a !== undefined ? optMethod.a : 0
            if (a === 0.3) {
                throw new Error('boom')
            }
            let vs = arr2.map((v) => {
                let x = v.u + a * v.u * v.u
                return { time: v.time, X: x }
            })
            return [{ period: 'p1', len: 1, vs }]
        }
        let r = await dataCalibrate(calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        assert.strictEqual(r.optMethodBest.a, 0.1)
        assert.strictEqual(r.scoreBest, 0)
    })

    describe('起點與候選之計算失敗: 不得默默變成「不採納」', function() {

        //mkFail, 來源側於 isBad(a) 為真時以 bad(第幾次失敗) 處置之 calcFn; 參考側(以 ref 識別)恆正常; st 記來源側之呼叫數與失敗數
        let mkFail = (ref, isBad, bad) => {
            let st = { nSrc: 0, nBad: 0, nRef: 0 }
            let m = mkCalcFn()
            let calcFn = async (arr, keyIn, optMethod) => {
                if (arr === ref) {
                    st.nRef++
                    return await m.calcFn(arr, keyIn, optMethod)
                }
                st.nSrc++
                if (isBad(optMethod.a)) {
                    return bad(st.nBad++, await m.calcFn(arr, keyIn, optMethod))
                }
                return await m.calcFn(arr, keyIn, optMethod)
            }
            return { calcFn, st }
        }
        let boom = (i) => {
            throw new Error(`boom ${i}`)
        }
        //noKey, 結果列沒有 X(只有 Y); flat, X 為定值(標準差為 0, 形狀無法估計); lack, 只留前 99 列(有效數字不足 100 筆, 形狀無法估計); nan, 有 X 而全為 NaN
        let noKey = (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.map((r) => ({ time: r.time, Y: r.Y })) }))
        let flat = (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.map((r) => ({ ...r, X: 1 })) }))
        let lack = (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.slice(0, 99) }))
        let nan = (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.map((r) => ({ ...r, X: NaN })) }))

        //NO_SHAPES, 計算成功而形狀無法估計之兩種
        let NO_SHAPES = [['標準差為 0', flat], ['有效數字不足 100 筆', lack]]

        for (let [tag, bad] of [['calcFn 拋錯', boom], ['結果列沒有該鍵', noKey], ['標準差為 0', flat], ['有效數字不足 100 筆', lack], ['該鍵之值皆為 NaN', nan]]) {
            it(`起點分數非有限(${tag})而最佳為有限 ⇒ 採納最佳, detail 為最佳參數之形狀對照`, async function() {
                let ref = mkArr(400)
                let { calcFn } = mkFail(ref, (a) => a === 0, bad)
                let r = await dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
                assert.strictEqual(r.score0, Infinity)
                assert.strictEqual(r.scoreBest, 0)
                assert.strictEqual(r.adopt, true)
                assert.deepStrictEqual(r.optMethod, { a: 0.1 })
                assert.deepStrictEqual(r.optMethodBest, { a: 0.1 })
                assert.strictEqual(r.detail[0].dist, 0)
            })
        }

        it('起點分數非有限時不受 threshold、thresholdAbs 限制(無從計算改善量); 起點為有限者照舊受限', async function() {
            let ref = mkArr(400)
            let { calcFn } = mkFail(ref, (a) => a === 0, boom)
            let r = await dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, threshold: 0.99, thresholdAbs: 1000 })
            assert.strictEqual(r.adopt, true)
            let r2 = await dataCalibrate(mkCalcFn().calcFn, mkArr(400), mkArr(400), ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, thresholdAbs: 1000 })
            assert.strictEqual(r2.adopt, false)
        })

        it('全部候選之 calcFn 皆拋錯 ⇒ reject 固定訊息(不含拋出之訊息), 第一個失敗之原因於 cause', async function() {
            let ref = mkArr(400)
            let { calcFn, st } = mkFail(ref, () => true, boom)
            await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } }), (err) => {
                assert.strictEqual(err.message, 'invalid calcFn: must give a usable result for at least one candidate')
                assert.strictEqual(err.cause.message, 'boom 0', '第一個失敗之原因')
                return true
            })
            assert.ok(st.nBad > 1, `全部候選皆已試過(${st.nBad})`)
            assert.strictEqual(st.nSrc, st.nBad, '不以起點參數再算 detail')
        })

        it('不搜尋(nSweep 為 0)而起點失敗者, 唯一之候選即失敗 ⇒ 同樣 reject', async function() {
            let ref = mkArr(400)
            let { calcFn, st } = mkFail(ref, () => true, boom)
            await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 }), { message: 'invalid calcFn: must give a usable result for at least one candidate' })
            assert.strictEqual(st.nSrc, 1)
        })

        it('keyOutSrc 不是結果列之鍵 ⇒ reject 固定訊息(指名 pairs 之索引, 不含輸入值)', async function() {
            let arr = mkArr(400)
            await assert.rejects(dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X', { keyOutSrc: 'Xtypo', keyOutRef: 'X' }], { a: 0 }), { message: 'invalid pairs[1].keyOutSrc: must be a key of the rows returned by calcFn' })
        })

        it('keyOutRef 不是結果列之鍵 ⇒ 搜尋前即 reject(calcFn 只於參考側呼叫 1 次)', async function() {
            let arr = mkArr(400)
            let m = mkCalcFn()
            await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X', { keyOutSrc: 'X', keyOutRef: 'Xtypo' }], { a: 0 }), { message: 'invalid pairs[1].keyOutRef: must be a key of the rows returned by calcFn' })
            assert.strictEqual(m.calls.length, 1)
        })

        it('全部失敗而原因不一者, 帶第一個(先缺鍵後拋錯、先拋錯後缺鍵)', async function() {
            let ref = mkArr(400)
            let a = mkFail(ref, () => true, (i, rrs) => (i === 0 ? noKey(i, rrs) : boom(i)))
            await assert.rejects(dataCalibrate(a.calcFn, mkArr(400), ref, ['X'], { a: 0 }), { message: 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn' })
            let b = mkFail(ref, () => true, (i, rrs) => (i === 0 ? boom(i) : noKey(i, rrs)))
            await assert.rejects(dataCalibrate(b.calcFn, mkArr(400), ref, ['X'], { a: 0 }), (err) => err.message === 'invalid calcFn: must give a usable result for at least one candidate' && err.cause.message === 'boom 0')
        })

        it('部分候選失敗 ⇒ 取其餘之最佳, 失敗數列入進度訊息(兩種失敗皆計); 結果與不含失敗之鍵', async function() {
            for (let bad of [boom, noKey]) {
                let ref = mkArr(400)
                let { calcFn, st } = mkFail(ref, (a) => a > 0.2, bad)
                let logs = []
                let r = await dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, funLog: (msg) => logs.push(msg) })
                assert.strictEqual(r.optMethodBest.a, 0.1)
                assert.strictEqual(r.adopt, true)
                assert.ok(st.nBad > 1)
                assert.strictEqual(logs.length, 1)
                assert.strictEqual(logs[0], `sweep1 a: 0.1 (score 0.0000, eval ${r.nEval}, fail ${st.nBad})`)
                assert.deepStrictEqual(Object.keys(r).sort(), ['adopt', 'detail', 'nEval', 'optMethod', 'optMethodBest', 'score0', 'scoreBest'])
            }
        })

        it('無失敗者之進度訊息不變(不含失敗數)', async function() {
            let logs = []
            let r = await dataCalibrate(mkCalcFn().calcFn, mkArr(400), mkArr(400), ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, funLog: (msg) => logs.push(msg) })
            assert.deepStrictEqual(logs, [`sweep1 a: 0.1 (score 0.0000, eval ${r.nEval})`])
        })

        for (let [tag, bad] of NO_SHAPES) {
            it(`部分候選之形狀無法估計(${tag})者不計為失敗: 進度訊息不含失敗數, 取其餘之最佳`, async function() {
                let ref = mkArr(400)
                let { calcFn, st } = mkFail(ref, (a) => a > 0.2, bad)
                let logs = []
                let r = await dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, funLog: (msg) => logs.push(msg) })
                assert.ok(st.nBad > 1, '前提: 有形狀無法估計之候選')
                assert.deepStrictEqual(logs, [`sweep1 a: 0.1 (score 0.0000, eval ${r.nEval})`])
                assert.deepStrictEqual([r.adopt, r.optMethod], [true, { a: 0.1 }])
            })

            it(`全部候選之形狀皆無法估計(${tag})而無失敗者: 不拋錯、不採納`, async function() {
                let ref = mkArr(400)
                let r = await dataCalibrate(mkFail(ref, () => true, bad).calcFn, mkArr(400), ref, ['X'], { a: 0 }, {})
                assert.deepStrictEqual([r.adopt, r.score0, r.scoreBest], [false, Infinity, Infinity])
                assert.deepStrictEqual(r.optMethod, { a: 0 })
                assert.deepStrictEqual([r.detail[0].dist, r.detail[0].pNearZeroSrc], [Infinity, null])
            })
        }

        it('有效數字恰 100 筆者即可評分(與不足 100 筆之界線)', async function() {
            let ref = mkArr(400)
            let run = (n) => dataCalibrate(mkFail(ref, () => true, (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.slice(0, n) }))).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
            assert.ok(Number.isFinite((await run(100)).score0))
            assert.strictEqual((await run(99)).score0, Infinity)
        })

        //singles, 改為 n 期各 1 列之結果(key 為輸出鍵)
        let singles = (n, key) => Array.from({ length: n }, (_, i) => ({ period: `p${i}`, len: i + 1, vs: [{ time: 't0', [key]: Math.sin(i * 1.7) }] }))

        it('各期皆至多 1 列而總列數已達 100(足以評分)者, 整批沒有該鍵 ⇒ 拒絕; 不足 100 者無從判定而不拋錯(來源側)', async function() {
            let ref = mkArr(400)
            let run = (n, key) => dataCalibrate(mkFail(ref, () => true, () => singles(n, key)).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
            await assert.rejects(run(100, 'Xtypo'), { message: 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn' })
            let r99 = await run(99, 'Xtypo')
            assert.deepStrictEqual([r99.adopt, r99.scoreBest], [false, Infinity])
            let r100 = await run(100, 'X')
            assert.ok(Number.isFinite(r100.scoreBest), `對照: 有該鍵者可評分(${r100.scoreBest})`)
        })

        it('同上(參考側): 搜尋前即拒絕; 不足 100 者不拋錯', async function() {
            let ref = mkArr(400)
            let run = (n, key) => dataCalibrate(async (arr, keyIn, om) => (arr === ref ? singles(n, key) : mkCalcFn().calcFn(arr, keyIn, om)), mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
            await assert.rejects(run(100, 'Xtypo'), { message: 'invalid pairs[0].keyOutRef: must be a key of the rows returned by calcFn' })
            let r99 = await run(99, 'Xtypo')
            assert.deepStrictEqual([r99.adopt, r99.scoreBest], [false, Infinity])
            assert.ok(Number.isFinite((await run(100, 'X')).scoreBest))
        })

        //NOT_RESULTS, 不是各期物件之陣列之回傳
        let NOT_RESULTS = [
            ['undefined(漏寫 return)', undefined],
            ['單一期物件', { period: 'p1', len: 1, vs: [] }],
            ['元素為 null', [null]],
            ['元素之 vs 不是陣列', [{ period: 'p1', len: 1, vs: 'SECRET' }]],
            ['元素沒有 period', [{ len: 1, vs: [] }]],
            ['元素之 period 為 null', [{ period: null, len: 1, vs: [] }]],
            ['元素沒有 len', [{ period: 'p1', vs: [] }]],
            ['元素之 len 為 null', [{ period: 'p1', len: null, vs: [] }]],
            ['第 1 期有效而其後之期沒有 len', [{ period: 'p1', len: 1, vs: [] }, { period: 'p2', vs: [] }]],
        ]
        for (let [tag, res] of NOT_RESULTS) {
            it(`calcFn 之回傳不是各期物件之陣列(${tag}) ⇒ 固定訊息: 參考側於搜尋前拒絕; 來源側全部候選皆如此者拒絕, 只有部分者取其餘之最佳`, async function() {
                let MSG = 'invalid calcFn: must return an array of { period, len, vs } objects'
                let ref = mkArr(400)
                let nRef = 0
                await assert.rejects(dataCalibrate(async () => {
                    nRef++
                    return res
                }, mkArr(400), ref, ['X'], { a: 0 }), { message: MSG })
                assert.strictEqual(nRef, 1, '參考側即拒, 不進行搜尋')

                let all = mkFail(ref, () => true, () => res)
                await assert.rejects(dataCalibrate(all.calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } }), { message: MSG })
                assert.ok(all.st.nBad > 1, '各候選皆已試過')

                let part = mkFail(ref, (a) => a > 0.2, () => res)
                let logs = []
                let r = await dataCalibrate(part.calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, funLog: (msg) => logs.push(msg) })
                assert.deepStrictEqual([r.adopt, r.optMethod], [true, { a: 0.1 }])
                assert.deepStrictEqual(logs, [`sweep1 a: 0.1 (score 0.0000, eval ${r.nEval}, fail ${part.st.nBad})`])
            })
        }

        it('各期之 period 與 len 只檢是否存在, 不限型別與內容(0、空字串、NaN 等照收)', async function() {
            let base = await dataCalibrate(mkCalcFn().calcFn, mkArr(400), mkArr(400), ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
            for (let [period, len] of [[0, 0], ['', ''], [NaN, NaN], [false, false], ['p1', '6']]) {
                let m = mkCalcFn()
                let calcFn = async (...args) => (await m.calcFn(...args)).map((v) => ({ period, len, vs: v.vs }))
                let r = await dataCalibrate(calcFn, mkArr(400), mkArr(400), ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
                assert.deepStrictEqual(r, base)
            }
        })

        for (let key of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
            it(`pairs 之鍵名為 ${key} 而結果列只由 Object.prototype 繼承者視為沒有該鍵: 兩側皆拒; 列有自己之該鍵者照常評分`, async function() {
                let arr = mkArr(400)
                await assert.rejects(dataCalibrate(mkCalcFn().calcFn, arr, arr, [{ keyOutSrc: 'X', keyOutRef: key }], { a: 0 }), { message: 'invalid pairs[0].keyOutRef: must be a key of the rows returned by calcFn' })
                await assert.rejects(dataCalibrate(mkCalcFn().calcFn, arr, arr, [{ keyOutSrc: key, keyOutRef: 'X' }], { a: 0 }), { message: 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn' })
                let m = mkCalcFn()
                let calcFn = async (...args) => (await m.calcFn(...args)).map((v) => ({ ...v, vs: v.vs.map((r) => ({ time: r.time, [key]: r.X })) }))
                let r = await dataCalibrate(calcFn, arr, arr, [key], { a: 0 }, { optMethodRef: { a: 0.1 } })
                assert.deepStrictEqual([r.adopt, r.optMethod, r.scoreBest], [true, { a: 0.1 }, 0])
            })
        }

        it('結果列為類別實例而以存取器提供該鍵者照舊可用(含名稱與 Object.prototype 成員相同者)', async function() {
            class Row {

                constructor(r) {
                    this.r = r
                }

                get X() {
                    return this.r.X
                }

                get valueOf() {
                    return this.r.X
                }

            }
            let arr = mkArr(400)
            let m = mkCalcFn()
            let calcFn = async (...args) => (await m.calcFn(...args)).map((v) => ({ ...v, vs: v.vs.map((r) => new Row(r)) }))
            for (let key of ['X', 'valueOf']) {
                let r = await dataCalibrate(calcFn, arr, arr, [key], { a: 0 }, { optMethodRef: { a: 0.1 } })
                assert.deepStrictEqual([r.adopt, r.optMethod, r.scoreBest], [true, { a: 0.1 }, 0], key)
            }
            await assert.rejects(dataCalibrate(calcFn, arr, arr, ['constructor'], { a: 0 }), { message: 'invalid pairs[0].keyOutRef: must be a key of the rows returned by calcFn' }, '類別本身之 constructor 不是欄位')
        })

        it('來源側回傳空陣列或各期 vs 為空陣列(資料筆數不足)為有效, 不屬計算失敗: 不拋錯、不採納', async function() {
            for (let res of [[], [{ period: 'p1', len: 1, vs: [] }]]) {
                let ref = mkArr(400)
                let r = await dataCalibrate(mkFail(ref, () => true, () => res).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
                assert.deepStrictEqual([r.adopt, r.score0, r.scoreBest], [false, Infinity, Infinity])
            }
        })

        it('標準差溢位(值為有限數而其平方和不是)之候選為形狀無法估計: 分數為 Infinity 而不採納, 對照之佔比為 null(不得以全為 0 之 z-score 評分)', async function() {
            let ref = mkArr(400)
            let huge = (i, rrs) => rrs.map((v) => ({ ...v, vs: v.vs.map((r, k) => ({ ...r, X: k % 2 === 0 ? 1e155 : -1e155 })) }))
            let r = await dataCalibrate(mkFail(ref, () => true, huge).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
            assert.deepStrictEqual([r.adopt, r.score0, r.scoreBest], [false, Infinity, Infinity])
            assert.deepStrictEqual([r.detail[0].dist, r.detail[0].pNearZeroSrc], [Infinity, null])
            //定值(標準差為 0)者同一處置: 對照之佔比為 null, 不得以無意義之 z-score 算得 0
            let r0 = await dataCalibrate(mkFail(ref, () => true, flat).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { nSweep: 0 })
            assert.deepStrictEqual([r0.adopt, r0.score0, r0.detail[0].dist, r0.detail[0].pNearZeroSrc], [false, Infinity, Infinity, null])
            //起點拋錯而其餘候選皆溢位者: 沒有可用之結果 ⇒ 拒絕, 不得採納溢位之候選
            let m = mkCalcFn()
            let calcFn = async (arr, keyIn, om) => {
                let rrs = await m.calcFn(arr, keyIn, om)
                if (arr === ref) {
                    return rrs
                }
                return om.a === 1 ? boom(0) : huge(0, rrs)
            }
            await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 1 }), { message: 'invalid calcFn: must give a usable result for at least one candidate' })
        })

        it('各期皆至多 1 列(資料筆數不足)而該列沒有該鍵者無從判定, 不屬計算失敗: 不拋錯、不採納', async function() {
            let ref = mkArr(400)
            let few = (i, rrs) => rrs.map((v) => ({ ...v, vs: [{ time: 't0', Y: 1 }] }))
            let r = await dataCalibrate(mkFail(ref, () => true, few).calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
            assert.deepStrictEqual([r.adopt, r.score0, r.scoreBest], [false, Infinity, Infinity])
            assert.deepStrictEqual(r.optMethod, { a: 0 })
            assert.deepStrictEqual([r.detail[0].dist, r.detail[0].pNearZeroSrc], [Infinity, null])
        })

        for (let [tag, isNoShape, noShape] of NO_SHAPES.flatMap(([why, f]) => [[`起點失敗而另一候選之形狀無法估計(${why})`, (a) => a === 0.3, f], [`起點之形狀無法估計(${why})而其餘皆失敗`, (a) => a === 0, f]])) {
            it(`沒有任何候選得到有限分數而其中有失敗者: ${tag} ⇒ reject 第一個失敗之原因, 不得回傳「不採納」`, async function() {
                let ref = mkArr(400)
                let m = mkCalcFn()
                for (let [bad, message, cause] of [[boom, 'invalid calcFn: must give a usable result for at least one candidate', 'boom 0'], [noKey, 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn', undefined]]) {
                    let nBad = 0
                    let calcFn = async (arr, keyIn, om) => {
                        let rrs = await m.calcFn(arr, keyIn, om)
                        if (arr === ref) {
                            return rrs
                        }
                        return isNoShape(om.a) ? noShape(0, rrs) : bad(nBad++, rrs)
                    }
                    await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } }), (err) => {
                        assert.strictEqual(err.message, message)
                        assert.strictEqual(err.cause && err.cause.message, cause)
                        return true
                    })
                    assert.ok(nBad > 1)
                }
            })
        }

        //BAD_REFS, 參考側形狀無從評分之各種資料; 各為 [說明, u 之序列, pairs, 輸出鍵 Y 之改寫]
        let BAD_REFS = [
            ['有效數字不足 100 筆', mkArr(50), ['X'], (y) => y],
            ['標準差為 0', mkArr(400).map((v) => ({ ...v, u: 1 })), ['X'], (y) => y],
            ['加總溢位', mkArr(400).map((v) => ({ ...v, u: 1e308 })), ['X'], (y) => y],
            ['只有第 2 個 pair 無法估計', mkArr(400), ['X', { keyOutSrc: 'X', keyOutRef: 'Y' }], () => 1],
            ['只有第 1 個 pair 無法估計', mkArr(400), [{ keyOutSrc: 'X', keyOutRef: 'Y' }, 'X'], () => 1],
        ]
        for (let [tag, ref, pairs, editY] of BAD_REFS) {
            //mkRef, 參考側之 Y 依 editY 改寫之 calcFn
            let mkRef = (isBad, bad) => {
                let { calcFn, st } = mkFail(ref, isBad, bad)
                let calcFnRef = async (arr, keyIn, om) => {
                    let rrs = await calcFn(arr, keyIn, om)
                    return arr === ref ? rrs.map((v) => ({ ...v, vs: v.vs.map((r) => ({ ...r, Y: editY(r.Y) })) })) : rrs
                }
                return { st, calcFn: calcFnRef }
            }

            it(`參考側無從評分(${tag})者, 部分候選失敗不致 reject: 照常回傳不採納, 失敗數仍列入進度訊息`, async function() {
                for (let bad of [boom, noKey]) {
                    let { calcFn, st } = mkRef((a) => a < 0, bad)
                    let logs = []
                    let r = await dataCalibrate(calcFn, mkArr(400), ref, pairs, { a: 0 }, { funLog: (msg) => logs.push(msg) })
                    assert.deepStrictEqual([r.adopt, r.score0, r.scoreBest], [false, Infinity, Infinity])
                    assert.deepStrictEqual([r.optMethod, r.optMethodBest], [{ a: 0 }, { a: 0 }])
                    assert.ok(st.nBad > 1 && st.nSrc > st.nBad, '前提: 有失敗者亦有成功者')
                    assert.deepStrictEqual(logs, [`sweep1 a: 0 (score Infinity, eval ${r.nEval}, fail ${st.nBad})`])
                }
            })

            it(`參考側無從評分(${tag})而起點亦失敗者, 最終 optMethod 之形狀對照仍無從計算 ⇒ reject 該對照之訊息`, async function() {
                let { calcFn } = mkRef(() => true, boom)
                await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, pairs, { a: 0 }), (err) => {
                    assert.strictEqual(err.message, 'invalid calcFn: must succeed for the resulting optMethod')
                    assert.match(err.cause.message, /^boom \d+$/)
                    return true
                })
                await assert.rejects(dataCalibrate(mkRef(() => true, noKey).calcFn, mkArr(400), ref, pairs, { a: 0 }), { message: 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn' })
            })
        }

        it('最終 optMethod 之形狀對照計算失敗 ⇒ reject 固定訊息(不含拋出之訊息, 原錯誤於 cause); 結果列沒有該鍵者為 pairs 之訊息', async function() {
            //params 指定 optMethodInit 沒有之鍵: 搜尋以 0 起算而皆成功, 不採納時以 optMethodInit 原值(缺該鍵)計算對照
            for (let [bad, message, cause] of [[() => boom('SECRET'), 'invalid calcFn: must succeed for the resulting optMethod', 'boom SECRET'], [(rrs) => noKey(0, rrs), 'invalid pairs[0].keyOutSrc: must be a key of the rows returned by calcFn', undefined]]) {
                let ref = mkArr(400)
                let m = mkCalcFn()
                let calcFn = async (arr, keyIn, om) => {
                    let rrs = await m.calcFn(arr, keyIn, om)
                    return arr !== ref && om.a === undefined ? bad(rrs) : rrs
                }
                let run = (opt) => dataCalibrate(calcFn, mkArr(400), ref, ['X'], { q: 1 }, { params: ['a'], optMethodRef: { a: 0.1 }, ...opt })
                await assert.rejects(run({ thresholdAbs: 1000 }), (err) => {
                    assert.strictEqual(err.message, message)
                    assert.strictEqual(err.cause && err.cause.message, cause)
                    return true
                })
                let r = await run({})
                assert.deepStrictEqual([r.adopt, r.optMethod], [true, { q: 1, a: 0.1 }], '採納者之 optMethod 含該鍵, 不失敗')
            }
        })

        it('參考側之 calcFn 拋錯者照原樣傳出, 不進行搜尋', async function() {
            let ref = mkArr(400)
            let e = new Error('ref boom')
            let n = 0
            let calcFn = async (arr) => {
                n++
                throw arr === ref ? e : new Error('src')
            }
            await assert.rejects(dataCalibrate(calcFn, mkArr(400), ref, ['X'], { a: 0 }), (err) => err === e)
            assert.strictEqual(n, 1)
        })

    })

    it('結果列之值為數字字串者不是缺值: 轉為數值後取形狀, 結果與數值逐位相同', async function() {
        let toStr = (v) => String(v)
        for (let sides of [['src'], ['ref'], ['src', 'ref']]) {
            let src = mkArr(400)
            let ref = mkArr(400)
            let m = mkCalcFn()
            let calcFn = async (arr, keyIn, om) => {
                let rrs = await m.calcFn(arr, keyIn, om)
                return sides.includes(arr === ref ? 'ref' : 'src') ? rrs.map((v) => ({ ...v, vs: v.vs.map((r) => ({ ...r, X: toStr(r.X) })) })) : rrs
            }
            let r = await dataCalibrate(calcFn, src, ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
            let exp = await dataCalibrate(mkCalcFn().calcFn, src, ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
            assert.deepStrictEqual(r, exp, sides.join('、'))
            assert.strictEqual(r.adopt, true)
        }
    })

    it('結果列之缺值不計入形狀: null、空字串與非有效數字者同刪去該些列', async function() {
        let bads = [null, '', undefined, NaN, Infinity, true, 'abc', '0x10', 10n]
        let ref = mkArr(400)
        let run = (edit) => {
            let m = mkCalcFn()
            return dataCalibrate(async (arr, keyIn, om) => {
                let rrs = await m.calcFn(arr, keyIn, om)
                return arr === ref ? rrs : rrs.map((v) => ({ ...v, vs: edit(v.vs) }))
            }, mkArr(400), ref, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
        }
        let holed = await run((vs) => vs.map((r, i) => (i % 40 < bads.length ? { ...r, X: bads[i % 40] } : r)))
        let kept = await run((vs) => vs.filter((r, i) => i % 40 >= bads.length))
        assert.deepStrictEqual(holed, kept)
        assert.ok(Number.isFinite(kept.scoreBest))
    })

    it('opt.funLog 於每輪每個參數各回呼一次, 且多參數時預設掃 2 輪', async function() {
        //nSweep 預設: 單參數 1 輪, 多參數 2 輪
        let arr = mkArr(400)

        let logs1 = []
        let m1 = mkCalcFn()
        await dataCalibrate(m1.calcFn, arr, arr, ['X'], { a: 0 }, {
            optMethodRef: { a: 0.1 },
            funLog: (msg) => {
                logs1.push(msg)
            },
        })
        assert.strictEqual(logs1.length, 1, '單參數 1 輪 × 1 參數')
        assert.ok(logs1[0].indexOf('sweep1 a: 0.1') === 0, `訊息須含參數名與最終值: ${logs1[0]}`)

        let logs2 = []
        let m2 = mkCalcFn()
        await dataCalibrate(m2.calcFn, arr, arr, ['X'], { a: 0, c: 0 }, {
            optMethodRef: { a: 0.1 },
            funLog: (msg) => {
                logs2.push(msg)
            },
        })
        assert.strictEqual(logs2.length, 4, '多參數 2 輪 × 2 參數')
    })

    it('opt.funLog 回傳 Promise 者等待其完成, 才計算下一個候選', async function() {
        let arr = mkArr(400)
        let evs = []
        let m = mkCalcFn()
        let calcFn = async (...args) => {
            evs.push('calc')
            return await m.calcFn(...args)
        }
        await dataCalibrate(calcFn, arr, arr, ['X'], { a: 0, c: 0 }, {
            optMethodRef: { a: 0.1 },
            nSweep: 1,
            funLog: async () => {
                evs.push('log')
                await new Promise((resolve) => setTimeout(resolve, 20))
                evs.push('logged')
            },
        })
        let is = evs.flatMap((v, i) => (v === 'log' ? [i] : []))
        assert.strictEqual(is.length, 2)
        for (let i of is) {
            assert.strictEqual(evs[i + 1], 'logged', '回呼完成前不進行其後之計算')
            assert.strictEqual(evs[i + 2], 'calc')
        }
    })

    it('opt.funLog 回傳之 Promise 拒絕者與同步拋錯相同: 由回傳之 Promise 傳出同一錯誤、其後不再計算, 不成為未處理之拒絕', async function() {
        let arr = mkArr(400)
        let e = new Error('log failed')
        let unhandled = []
        let on = (err) => unhandled.push(err)
        let orgs = process.listeners('unhandledRejection')
        process.removeAllListeners('unhandledRejection')
        process.on('unhandledRejection', on)
        try {
            let ns = []
            for (let funLog of [() => {
                throw e
            }, async () => {
                throw e
            }, () => Promise.reject(e)]) {
                let m = mkCalcFn()
                await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0, c: 0 }, { optMethodRef: { a: 0.1 }, funLog }), (err) => err === e)
                ns.push(m.calls.length)
            }
            assert.ok(ns[0] > 1)
            assert.deepStrictEqual(ns, [ns[0], ns[0], ns[0]], '三者之計算次數相同(止於第一則進度訊息)')
            await new Promise((resolve) => setImmediate(resolve))
            assert.deepStrictEqual(unhandled, [])
        }
        finally {
            process.removeListener('unhandledRejection', on)
            orgs.forEach((f) => process.on('unhandledRejection', f))
        }
    })

    for (let key of ['__proto__', 'toString', 'constructor']) {
        it(`params 之鍵名為 ${key}: 自 0 起算並建立自有鍵, 評分所用之值與回傳之 optMethod、optMethodBest 相同, 不改原型`, async function() {
            //calc 只讀自有鍵: X 之形狀隨該鍵之值而變(同 mkCalcFn 之 a)
            let seen = []
            let calcFn = async (arr, keyIn, om) => {
                let own = Object.hasOwn(om, key)
                seen.push([own, own ? om[key] : null])
                let a = own ? om[key] : 0
                return [{ period: 'p1', len: 1, vs: arr.map((v) => ({ time: v.time, X: v.u + a * v.u * v.u })) }]
            }
            let arr = mkArr(400)
            let r = await dataCalibrate(calcFn, arr, arr, ['X'], { q: 5 }, { params: [key], optMethodRef: { [key]: 0.1 } })
            assert.deepStrictEqual(seen[0], [true, 0.1], '參考側')
            assert.deepStrictEqual(seen[1], [true, 0], '搜尋起點以 0 起算')
            assert.ok(seen.every(([own, v]) => own && typeof v === 'number'), '各候選皆有自己之該鍵')
            assert.deepStrictEqual([r.adopt, r.scoreBest, r.detail[0].dist], [true, 0, 0])
            for (let om of [r.optMethod, r.optMethodBest]) {
                assert.deepStrictEqual(Object.keys(om), ['q', key])
                assert.deepStrictEqual(Object.getOwnPropertyDescriptor(om, key), { value: 0.1, writable: true, enumerable: true, configurable: true })
                assert.strictEqual(Object.getPrototypeOf(om), Object.prototype)
            }
        })
    }

    describe('起始值不是有效數字之鍵', function() {

        let nonNums = [['字串', 'abc'], ['空字串', ''], ['布林', true], ['BigInt', 10n], ['NaN', NaN], ['Infinity', Infinity], ['陣列', [1]], ['物件', { x: 1 }], ['循環之物件', (() => {
            let o = {}
            o.me = o
            return o
        })()], ['函數', () => 1], ['符號', Symbol('SENT-5c')]]

        it('未給 opt.params: 只搜尋起始值為有效數字(含數字字串)之鍵, 其餘鍵每次皆原樣傳入 calcFn 並原樣回傳; 搜尋過程同沒有該鍵者', async function() {
            let arr = mkArr(400)
            let base = mkCalcFn()
            let r0 = await dataCalibrate(base.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 } })
            assert.strictEqual(r0.adopt, true, '前提: 有採納')
            for (let [tag, v] of nonNums) {
                let m = mkCalcFn()
                let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { mode: v, a: 0 }, { optMethodRef: { a: 0.1 } })
                assert.ok(Object.is(r.optMethod.mode, v) && Object.is(r.optMethodBest.mode, v), `${tag}: 原樣回傳`)
                assert.deepStrictEqual([r.adopt, r.optMethod.a, r.score0, r.scoreBest, r.nEval, r.detail], [r0.adopt, r0.optMethod.a, r0.score0, r0.scoreBest, r0.nEval, r0.detail], tag)
                assert.deepStrictEqual(m.calls.slice(1).map((c) => c.optMethod.a), base.calls.slice(1).map((c) => c.optMethod.a), `${tag}: 候選相同`)
                assert.ok(m.calls.slice(1).every((c) => Object.is(c.optMethod.mode, v)), `${tag}: 每次皆原樣傳入`)
            }
            //數字字串之起始值照舊搜尋
            let m = mkCalcFn()
            let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: '0' }, { optMethodRef: { a: 0.1 } })
            assert.strictEqual(r.optMethod.a, 0.1)
        })

        it('預設輪數依可搜尋之鍵數: 只有一個數字鍵者 1 輪', async function() {
            let arr = mkArr(400)
            let logs = []
            await dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X'], { a: 0, mode: 'abc', norm: true }, { optMethodRef: { a: 0.1 }, funLog: (msg) => logs.push(msg.split(':')[0]) })
            assert.deepStrictEqual(logs, ['sweep1 a'])
        })

        it('opt.params 列出者拒收: 固定訊息(指名 opt.params 之索引, 不含輸入值與鍵名), 先於任何計算', async function() {
            let arr = mkArr(400)
            for (let [tag, v] of nonNums) {
                for (let [params, i] of [[['mode'], 0], [['a', 'mode'], 1]]) {
                    let m = mkCalcFn()
                    await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0, mode: v }, { params }), { message: `invalid optMethodInit[${i}]: must be a valid number for the key opt.params[${i}]` }, `${tag} ${params}`)
                    assert.strictEqual(m.calls.length, 0, `${tag}: calcFn 不得被呼叫`)
                }
            }
        })

        it('相異之候選各計算一次: 未給之起始值(null)與溢位之候選(Infinity)不得視為同一候選; -0 與 0 為同一候選', async function() {
            let arr = mkArr(400)
            //a 為 Infinity 者與參考側形狀一致, 為 null 或有限數者不一致
            let coefOf = (a) => (a === null ? 0.5 : (a === Infinity ? 0.1 : (a > 0 ? 0.2 : 0.4)))
            let seen = []
            let calcFn = (arr, keyIn, om) => {
                seen.push(om.a)
                return [{ period: 'p1', len: 1, vs: arr.map((v) => ({ time: v.time, X: v.u + coefOf(om.a) * v.u * v.u })) }]
            }
            let r = await dataCalibrate(calcFn, arr, arr, ['X'], { a: null }, { params: ['a'], mags: [1e308], optMethodRef: { a: Infinity } })
            assert.strictEqual(seen.slice(1).filter((a) => a === null).length, 1)
            assert.strictEqual(seen.slice(1, 1 + r.nEval).filter((a) => a === Infinity).length, 1)
            assert.strictEqual(r.optMethodBest.a, Infinity)
            assert.strictEqual(r.scoreBest, 0)
            let ns = []
            for (let a of [0, -0]) {
                ns.push((await dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X'], { a }, { optMethodRef: { a: 0.1 }, nSweep: 2 })).nEval)
            }
            assert.strictEqual(ns[0], ns[1])
        })

        it('opt.params 列出而未給起始值(沒有該鍵、undefined、null)者不拒; 名為 Object.prototype 成員者以沒有該鍵計', async function() {
            let arr = mkArr(400)
            for (let init of [{ b: 1 }, { b: 1, a: undefined }, { b: 1, a: null }]) {
                let r = await dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X'], init, { params: ['a'], optMethodRef: { a: 0.1 } })
                assert.ok(r.nEval > 1)
            }
            let r = await dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X'], { b: 1 }, { params: ['toString'], nSweep: 0 })
            assert.strictEqual(r.optMethodBest.toString, 0)
        })

        it('沒有任何起始值為有效數字之鍵而未給 opt.params ⇒ 同空之 opt.params: reject 固定訊息, 先於任何計算而後於 intervalSec 之檢核', async function() {
            let arr = mkArr(400)
            for (let init of [{ mode: 'abc' }, { mode: 'abc', norm: true, x: null }]) {
                let m = mkCalcFn()
                await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], init), { message: 'invalid opt.params: must be a non-empty array of non-empty strings' })
                assert.strictEqual(m.calls.length, 0, 'calcFn 不得被呼叫')
            }
            await assert.rejects(dataCalibrate(mkCalcFn().calcFn, arr, arr, ['X'], { intervalSec: 'abc' }), (err) => /intervalSec: must be/.test(err.message))
        })

        it('快取: 數值與數字字串為不同之候選, -0 與 0 相同', async function() {
            let arr = mkArr(400)
            //起點'0.5'與階梯之0.5各評估一次; 起點-0與候選0只評估一次
            let run = async (a) => {
                let m = mkCalcFn()
                let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a }, { mags: [0.5], nSweep: 1, optMethodRef: { a: 0 } })
                return { r, as: m.calls.slice(1, 1 + r.nEval).map((c) => c.optMethod.a) }
            }
            let s = await run('0.5')
            assert.ok(s.as.includes('0.5') && s.as.includes(0.5), JSON.stringify(s.as))
            let z = await run(-0)
            assert.strictEqual(z.as.filter((v) => v === 0).length, 1, JSON.stringify(z.as))
        })

    })

    it('opt.mags 可自訂粗掃階梯', async function() {
        //階梯不含 0.1 且細化倍率無法由其他候選乘抵至 0.1 時, 最佳值不會是 0.1
        let arr = mkArr(400)
        let m = mkCalcFn()
        let r = await dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { optMethodRef: { a: 0.1 }, mags: [0.5] })
        assert.ok(r.scoreBest <= r.score0, '搜尋不得使分數變差')
        assert.ok(Number.isFinite(r.optMethodBest.a))
    })

    it('輸入檢核: 各必要參數不合法時須拋錯', async function() {
        let arr = mkArr(400)
        let m = mkCalcFn()
        //訊息依跨套件規格 V19(第 795 項最末輪起逐字; 原為 invalid calcFn 等, 以正則比對); 全部必須參數之無效值與檢核順序見 unit-argsV19
        await assert.rejects(dataCalibrate(null, arr, arr, ['X'], { a: 0 }), { message: 'invalid calcFn: must be a function' })
        await assert.rejects(dataCalibrate(m.calcFn, null, arr, ['X'], { a: 0 }), { message: 'invalid arrSrc: must be an array' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, null, ['X'], { a: 0 }), { message: 'invalid arrRef: must be an array' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, [], { a: 0 }), { message: 'invalid pairs: must be a non-empty array' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], {}), { message: 'invalid optMethodInit: must be a non-empty object' })
    })

    it('輸入檢核: pair 與 opt.params、opt.keyIn 不合法時須拋固定訊息(含元素索引、不含輸入值)', async function() {
        //排程第694項: 原 `invalid pair.keyOutSrc[值]`、`invalid opt.params[值]`、`invalid opt.keyIn[值]` 改為固定詞彙、不含輸入值;
        //  params、keyIn 屬跨套件規格 K3 之例外(決定資料口徑之 opt): 給了而無效即拒, 其餘案例見 unit-optIo
        let arr = mkArr(400)
        let m = mkCalcFn()
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, [{ keyOutRef: 'X' }], { a: 0 }), { message: 'invalid pairs[0].keyOutSrc: must be a non-empty string' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, [{ keyOutSrc: 'X' }], { a: 0 }), { message: 'invalid pairs[0].keyOutRef: must be a non-empty string' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X', { keyOutSrc: 'X', keyOutRef: 5 }], { a: 0 }), { message: 'invalid pairs[1].keyOutRef: must be a non-empty string' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { params: [1] }), { message: 'invalid opt.params: must be a non-empty array of non-empty strings' })
        await assert.rejects(dataCalibrate(m.calcFn, arr, arr, ['X'], { a: 0 }, { keyIn: 5 }), { message: 'invalid opt.keyIn: must be a non-empty string' })
        assert.strictEqual(m.calls.length, 0, 'calcFn 不得被呼叫')
    })

})
