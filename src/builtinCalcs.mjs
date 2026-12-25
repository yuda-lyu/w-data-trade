import calcAdx from './calcAdx.mjs'
import calcAtr from './calcAtr.mjs'
import calcAts from './calcAts.mjs'
import calcBbpb from './calcBbpb.mjs'
import calcBreakAge from './calcBreakAge.mjs'
import calcCandle from './calcCandle.mjs'
import calcCvd from './calcCvd.mjs'
import calcDirChange from './calcDirChange.mjs'
import calcDirChangeAdp from './calcDirChangeAdp.mjs'
import calcDonchian from './calcDonchian.mjs'
import calcDown from './calcDown.mjs'
import calcEma from './calcEma.mjs'
import calcFlow from './calcFlow.mjs'
import calcIchimoku from './calcIchimoku.mjs'
import calcKdj from './calcKdj.mjs'
import calcKeltner from './calcKeltner.mjs'
import calcKlr from './calcKlr.mjs'
import calcLinFit from './calcLinFit.mjs'
import calcMa from './calcMa.mjs'
import calcMacd from './calcMacd.mjs'
import calcMfi from './calcMfi.mjs'
import calcMomz from './calcMomz.mjs'
import calcObv from './calcObv.mjs'
import calcOrig from './calcOrig.mjs'
import calcRangeCover from './calcRangeCover.mjs'
import calcRsi from './calcRsi.mjs'
import calcSupertrend from './calcSupertrend.mjs'
import calcVec from './calcVec.mjs'
import calcVolx from './calcVolx.mjs'
import calcVortex from './calcVortex.mjs'
import calcVwap from './calcVwap.mjs'


//BUILTIN_CALCS, 本套件之全部calc函數(dataConvert以函數本身判定kp內之函數是否為內建者; 須與WDataTrade匯出之calc*一致, 由測試比對)
const BUILTIN_CALCS = new Set([
    calcAdx,
    calcAtr,
    calcAts,
    calcBbpb,
    calcBreakAge,
    calcCandle,
    calcCvd,
    calcDirChange,
    calcDirChangeAdp,
    calcDonchian,
    calcDown,
    calcEma,
    calcFlow,
    calcIchimoku,
    calcKdj,
    calcKeltner,
    calcKlr,
    calcLinFit,
    calcMa,
    calcMacd,
    calcMfi,
    calcMomz,
    calcObv,
    calcOrig,
    calcRangeCover,
    calcRsi,
    calcSupertrend,
    calcVec,
    calcVolx,
    calcVortex,
    calcVwap,
])

//KEY_CALCS, 讀取key(第2個參數)該欄而不因整欄皆無值而拒絕之calc: 欄名拼錯時得到空序列或整欄缺值(其餘calc不讀key, 或讀到無效值即拒)
const KEY_CALCS = new Set([
    calcOrig,
    calcMa,
    calcEma,
    calcVec,
])

//LABEL_ROWS, 供calcLabels取得期別標籤之無效輸入(沒有可計算之列): 空陣列; 不收空陣列之calc改用只有一列而該列沒有時間者
const LABEL_ROWS = [[], [{ time: null }]]


//calcLabels, 內建calc以optMethod計算所得之各期別標籤(以沒有可計算之列之輸入呼叫而得, 標籤與資料無關); 不是內建calc、或optMethod無效而被拒者回傳null, 即無從得知
let calcLabels = async (f, optMethod) => {
    if (!BUILTIN_CALCS.has(f)) {
        return null
    }
    for (let rows of LABEL_ROWS) {
        try {
            let rrs = await f(rows, 'none', optMethod)
            return rrs.map((v) => v.period)
        }
        catch (err) {
            //此輸入不被接受, 改用下一種
        }
    }
    return null
}


export {
    BUILTIN_CALCS,
    KEY_CALCS,
    calcLabels
}
