import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { cmpOutputs, selfTest, genArr, ser, MUTS } from './tools/cmpOutputs.mjs'


//規格來源: test/tools/cmpOutputs.mjs之檔頭(新舊輸出之逐位對拍工具)
//  T1 鑑別力: 於src之複本植入一項變異者判為不同, 未改之複本0處不同
//  T2 序列化: 不同之值(含-0與0、NaN與null、鍵序)必得不同字串
//  T3 樣本資料為有效之K線, 同種子者相同
//  T4 只接受套件根之下之夾(相依須解析到同一份node_modules); 暫存檔於結束時刪除


let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let leftOf = () => (fs.existsSync(path.join(root, 'test', '_tmp')) ? fs.readdirSync(path.join(root, 'test', '_tmp')).filter((v) => v.startsWith('cmpOutputs')) : [])


describe('cmpOutputs(對拍工具)', function() {

    it('T1 逐項植入變異(多寫一檔、少寫一檔、改一個數字、-0變0、鍵序、訊息)皆判為不同, 未改者0處不同; 暫存檔已刪', async function() {
        let before = leftOf()
        let rs = await selfTest('src', { quick: true })
        assert.deepEqual(rs.map((v) => v.id), ['未改', ...MUTS.map((v) => v.id)])
        assert.equal(rs.length, 7)
        assert.deepEqual(rs.filter((v) => !v.ok), [])
        assert.ok(rs[0].n === 0 && rs.slice(1).every((v) => v.n > 0), JSON.stringify(rs))
        assert.deepEqual(leftOf().filter((v) => !before.includes(v) && v.startsWith('cmpOutputsMut-')), [])
    })

    it('T1 only只跑鍵以該字串開頭之格', async function() {
        let r = await cmpOutputs('src', 'src', { quick: true, only: 'calc|calcRsi|' })
        assert.ok(r.n > 0 && r.n < 20, `格數 ${r.n}`)
        assert.deepEqual(r.diffs, [])
        assert.equal((await cmpOutputs('src', 'src', { quick: true, only: 'diviProt|' })).n, 1)
    })

    it('T2 不同之值必得不同字串', function() {
        let vs = [0, -0, 1, 1 + 2 ** -52, NaN, Infinity, -Infinity, null, undefined, '', '0', 'null', true, 10n, [], [null], [[]], {}, { a: 1, b: 2 }, { b: 2, a: 1 }, { a: undefined }, { a: null }]
        assert.equal(new Set(vs.map(ser)).size, vs.length)
        assert.equal(ser([{ a: -0 }]), ser([{ a: -0 }]))
        assert.equal(ser(0.1 + 0.2), '0.30000000000000004')
    })

    it('T3 樣本資料為有效之K線, 同種子者相同、異種子者不同', function() {
        for (let kind of ['price', 'prem', 'thin']) {
            let arr = genArr(300, 5, kind)
            assert.equal(arr.length, 300)
            assert.ok(arr.every((v) => v.Low <= Math.min(v.Open, v.Close) && Math.max(v.Open, v.Close) <= v.High && v.Volumn >= 0 && v.TakerBuyBaseAssetVolume <= v.Volumn), kind)
            assert.ok(kind === 'prem' || arr.every((v) => v.Low > 0), `${kind}: 價格為正`)
            assert.equal(ser(genArr(300, 5, kind)), ser(arr))
            assert.notEqual(ser(genArr(300, 6, kind)), ser(arr))
        }
        assert.ok(genArr(300, 5, 'prem').some((v) => v.Close < 0), 'prem: 有負值')
        assert.ok(genArr(300, 5, 'thin').some((v) => v.Volumn === 0), 'thin: 有無成交之根')
    })

    it('T4 套件根之外之夾拒絕', async function() {
        await assert.rejects(cmpOutputs('src', '..'), { message: 'invalid fdSrc: must be inside the package folder' })
    })

})
