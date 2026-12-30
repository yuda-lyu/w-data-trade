import isFiniteNum from './isFiniteNum.mjs'


//chkSlow, 第一個判斷不成立者之檢測(NaN、±Infinity、超過上限、非數值、Number包裝物件): 有限之Number包裝物件照收, 其餘throw固定訊息(不含傳入之值)
let chkSlow = (v, i, at) => {
    if (!isFiniteNum(v)) {
        throw new Error(`invalid arr[${i}]${at}: must be a finite number`)
    }
    if (Math.abs(v) > 1e100) {
        throw new Error(`invalid arr[${i}]${at}: must be a number with an absolute value of at most 1e100`)
    }
}


//chkField, 逐根讀取之K線欄位之檢測(各calc之內部helper, 不入聚合匯出): 須為有限數值且絕對值不大於1e100, 否則throw固定訊息
//  上限1e100使各calc之公式不溢位: 公式內最大之量級為兩欄位之乘積(calcMfi、calcVwap之典型價×量、calcBbpb之Close平方), 至多1e200, 再乘根數或100仍遠小於數值上限(約1.8e308)
//  商不在此保證之內(分母可極小, 如1e100÷1e-300), 由各calc以finOrNull或diviProt回null
//  i為該根之索引, at為欄位於訊息之寫法: 只收呼叫端之字面值(如'.High'; 欄名由參數key指定者一律寫'[key]', 不回顯key之內容)
//  於熱迴圈內逐根呼叫: 本函數只留涵蓋絕大多數情形之判斷(NaN不成立), 其餘移至chkSlow, 使引擎可將其內聯; 上限寫為字面值亦同此故
let chkField = (v, i, at) => {
    if (typeof v !== 'number' || !(v >= -1e100 && v <= 1e100)) {
        chkSlow(v, i, at)
    }
}


export default chkField
