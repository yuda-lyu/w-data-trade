//NORM_BASES, opt.normBase之允許值(第一個為預設): 'value'以現值、'meanAbs'以絕對值之平均為偏離比例之分母; calcMa、calcEma、calcVec、caEma共用, 各函數以getOptReader之strictEnum讀取(給了而非此二者即拒), 本檔為內部常數, 不入聚合匯出
let NORM_BASES = ['value', 'meanAbs']


export default NORM_BASES
