import isPlainObj from 'wsemi/src/isPlainObj.mjs'


//snapOpt, 傳給calc之opt物件之快照(dataConvert與dataCalibrate之內部helper): 入口讀得之值即下傳之值, 使用端物件之每個鍵於單次呼叫內只讀一次(跨套件規格V11)
//  回傳與原物件同原型之新物件, 含其全部自有鍵(本套件不認得之鍵亦保留, 供使用端自訂calc讀取; 可列舉性照原物件)
//  資料屬性之值於建快照時取自描述子; 存取器於首次被讀到值時呼叫(this為原物件)並留存該值, 其後不再呼叫(沒被讀到之存取器不呼叫; 拋錯者照原樣傳出, 不留存)
//  對既有鍵之寫入照舊寫回原物件(原物件不可寫者照舊拋錯); 寫入原物件沒有之鍵只留在快照
//  非一般物件(undefined、null、陣列、類別實例、已撤銷之Proxy等)原樣回傳, 由下游之既有檢核處置
//  snaps: Map(原物件 => 快照), 同一物件於同一次呼叫內只建一份
//  onlyEnum(選配): 為true時只含可列舉之自有鍵, 不可列舉者視為沒有(dataCalibrate之候選由展開複製快照而得, 不可列舉之鍵到不了calcFn, 故檢核、參考側與來源側須同樣視為沒有); 同一份snaps只用同一種
let snapOpt = (o, snaps, onlyEnum = false) => {

    //check
    if (!isPlainObj(o)) {
        return o
    }

    let s = snaps.get(o)
    if (s !== undefined) {
        return s
    }

    try {
        s = Object.create(Object.getPrototypeOf(o))
        for (let k of Reflect.ownKeys(o)) {
            let d = Object.getOwnPropertyDescriptor(o, k)

            //check
            if (onlyEnum && !d.enumerable) {
                continue
            }

            //got, 讀得之值({ v }); null為尚未讀(只有存取器)
            let got = 'value' in d ? { v: d.value } : null

            Object.defineProperty(s, k, {
                enumerable: d.enumerable,
                configurable: true,
                get() {
                    if (got === null) {
                        got = { v: o[k] }
                    }
                    return got.v
                },
                set(v) {
                    o[k] = v
                    got = { v }
                },
            })

        }
    }
    catch (err) {
        //鍵之列舉或描述子讀取拋錯(Proxy陷阱)者無法建快照, 原樣回傳, 由下游之既有檢核處置
        return o
    }
    snaps.set(o, s)

    return s
}


export default snapOpt
