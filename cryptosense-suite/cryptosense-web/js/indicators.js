// js/indicators.js

export const SIGNAL_WEIGHTS = {rsi: 28, macd: 22, trend: 20, bb: 15, volume: 10, mtf: 5};
export const MIN_CONFIDENCE = 30;
export const ATR_MIN_PCT = 0.003;

export function calcSMA(a, n) {
  if(a.length < n) return null;
  const s = a.slice(-n);
  return s.reduce((x, y) => x + y, 0) / n;
}

export function calcEMA(a, n) {
  if(a.length < n) return null;
  const k = 2 / (n + 1);
  let e = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  for(let i = n; i < a.length; i++) e = a[i] * k + e * (1 - k);
  return e;
}

export function calcEMAArray(a, n) {
  if(a.length < n) return [];
  const k = 2 / (n + 1), r = [];
  let e = a.slice(0, n).reduce((x, y) => x + y, 0) / n;
  r.push(e);
  for(let i = n; i < a.length; i++) { e = a[i] * k + e * (1 - k); r.push(e); }
  return r;
}

export function calcRSI(a, n = 14) {
  if(a.length < n + 1) return null;
  let g = 0, l = 0;
  for(let i = 1; i <= n; i++) { const d = a[i] - a[i - 1]; if(d > 0) g += d; else l += Math.abs(d); }
  g /= n; l /= n;
  for(let i = n + 1; i < a.length; i++) {
    const d = a[i] - a[i - 1];
    g = (g * (n - 1) + (d > 0 ? d : 0)) / n;
    l = (l * (n - 1) + (d < 0 ? Math.abs(d) : 0)) / n;
  }
  if(l === 0) return 100;
  return 100 - (100 / (1 + g / l));
}

export function calcATR(c, n = 14) {
  if(c.length < n + 1) return null;
  const trs = [];
  for(let i = 1; i < c.length; i++) {
    const cur = c[i], prev = c[i - 1];
    trs.push(Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close)));
  }
  let a = trs.slice(0, n).reduce((x, y) => x + y, 0) / n;
  for(let i = n; i < trs.length; i++) a = (a * (n - 1) + trs[i]) / n;
  return a;
}

export function calcMACD(a) {
  const e12 = calcEMAArray(a, 12), e26 = calcEMAArray(a, 26);
  if(!e12.length || !e26.length) return null;
  const d = e12.length - e26.length;
  const ml = e26.map((v, i) => e12[i + d] - v);
  const sig = calcEMAArray(ml, 9);
  if(!sig.length) return null;
  const lm = ml[ml.length - 1], ls = sig[sig.length - 1];
  let cross = null;
  if(ml.length >= 2 && sig.length >= 2) {
    const pm = ml[ml.length - 2], ps = sig[sig.length - 2];
    if(pm <= ps && lm > ls) cross = 'bullish_cross';
    if(pm >= ps && lm < ls) cross = 'bearish_cross';
  }
  return {macd: lm, signal: ls, histogram: lm - ls, trend: lm > ls ? 'bullish' : 'bearish', crossover: cross};
}

export function calcBB(a, n = 20, s = 2) {
  if(a.length < n) return null;
  const sl = a.slice(-n);
  const sma = sl.reduce((x, y) => x + y, 0) / n;
  const std = Math.sqrt(sl.reduce((acc, v) => acc + Math.pow(v - sma, 2), 0) / n);
  return {upper: sma + s * std, middle: sma, lower: sma - s * std, width: ((s * 2 * std) / sma) * 100};
}

export function calcVWAP(c) {
  if(!c.length) return null;
  let tpv = 0, vol = 0;
  for(const k of c) { const tp = (k.high + k.low + k.close) / 3; tpv += tp * k.volume; vol += k.volume; }
  return vol > 0 ? tpv / vol : null;
}

export function calcTrend(a) {
  const e20 = calcEMA(a, 20), e50 = calcEMA(a, 50), e200 = calcEMA(a, 200);
  const price = a[a.length - 1];
  let score = 0, sigs = [];
  if(e20 && e50) { if(e20 > e50) { score++; sigs.push('EMA20>EMA50'); } else { score--; sigs.push('EMA20<EMA50'); } }
  if(e50 && e200) { if(e50 > e200) { score++; sigs.push('Golden Cross'); } else { score--; sigs.push('Death Cross'); } }
  if(e20) { if(price > e20) { score++; sigs.push('P>EMA20'); } else { score--; sigs.push('P<EMA20'); } }
  return {score, direction: score >= 2 ? 'bullish' : score <= -2 ? 'bearish' : 'sideways', ema20: e20, ema50: e50, ema200: e200, signals: sigs};
}

export function calcSR(c, lb = 60) {
  const sl = c.slice(-lb), levels = [];
  for(let i = 2; i < sl.length - 2; i++) {
    if(sl[i].high > sl[i - 1].high && sl[i].high > sl[i - 2].high && sl[i].high > sl[i + 1].high && sl[i].high > sl[i + 2].high)
      levels.push({price: sl[i].high, type: 'resistance', strength: 1});
    if(sl[i].low < sl[i - 1].low && sl[i].low < sl[i - 2].low && sl[i].low < sl[i + 1].low && sl[i].low < sl[i + 2].low)
      levels.push({price: sl[i].low, type: 'support', strength: 1});
  }
  const grp = [];
  for(const lv of levels) {
    const ex = grp.find(g => Math.abs(g.price - lv.price) / lv.price < 0.004);
    if(ex) { ex.strength++; ex.price = (ex.price + lv.price) / 2; } else grp.push({...lv});
  }
  return grp.sort((a, b) => b.strength - a.strength).slice(0, 6);
}

export function calcVolAnalysis(c, lb = 20) {
  if(c.length < lb) return null;
  const sl = c.slice(-lb);
  const avg = sl.reduce((a, k) => a + k.volume, 0) / lb;
  const last = c[c.length - 1]?.volume || 0;
  const r5 = c.slice(-5);
  const buy5 = r5.reduce((a, k) => a + (k.buyVolume || 0), 0);
  const tot5 = r5.reduce((a, k) => a + k.volume, 0);
  const br = tot5 > 0 ? buy5 / tot5 : 0.5;
  return {current: last, average: avg, ratio: last / avg, isSpike: last > avg * 1.5, buyRatio: br, sellRatio: 1 - br,
    trend: br > 0.55 ? 'buying_pressure' : br < 0.45 ? 'selling_pressure' : 'neutral'};
}

export function generateSignals(ind) {
  const {rsi, macd, bollinger: bb, volume, trend, currentPrice, atr, mtfBias} = ind;
  const signals = [];
  const atrPct = atr && currentPrice ? atr / currentPrice : null;
  const flat = atrPct !== null && atrPct < ATR_MIN_PCT;
  let rsiScore = 0, macdScore = 0, trendScore = 0, bbScore = 0, volScore = 0, mtfScore = 0;
  
  if(rsi !== null) {
    if(rsi < 25) { rsiScore = 1; signals.push({type: 'buy', strength: 'strong', reason: `RSI sobreventa severa (${rsi.toFixed(1)})`, icon: '📉→📈'}); }
    else if(rsi < 35) { rsiScore = 0.7; signals.push({type: 'buy', strength: 'medium', reason: `RSI sobreventa (${rsi.toFixed(1)})`, icon: '📉'}); }
    else if(rsi < 45) { rsiScore = 0.3; signals.push({type: 'buy', strength: 'weak', reason: `RSI bajo (${rsi.toFixed(1)})`, icon: '⚠️'}); }
    else if(rsi > 75) { rsiScore = -1; signals.push({type: 'sell', strength: 'strong', reason: `RSI sobrecompra severa (${rsi.toFixed(1)})`, icon: '📈→📉'}); }
    else if(rsi > 65) { rsiScore = -0.7; signals.push({type: 'sell', strength: 'medium', reason: `RSI sobrecompra (${rsi.toFixed(1)})`, icon: '📈'}); }
    else if(rsi > 55) { rsiScore = -0.3; signals.push({type: 'sell', strength: 'weak', reason: `RSI alto (${rsi.toFixed(1)})`, icon: '⚠️'}); }
  }
  if(macd) {
    if(macd.crossover === 'bullish_cross') { macdScore = 1; signals.push({type: 'buy', strength: 'strong', reason: 'MACD cruce alcista', icon: '⚡'}); }
    else if(macd.crossover === 'bearish_cross') { macdScore = -1; signals.push({type: 'sell', strength: 'strong', reason: 'MACD cruce bajista', icon: '⚡'}); }
    else if(macd.trend === 'bullish') { macdScore = macd.histogram > 0 ? 0.5 : 0.2; if(macd.histogram > 0) signals.push({type: 'buy', strength: 'weak', reason: 'MACD momentum alcista', icon: '↗️'}); }
    else { macdScore = macd.histogram < 0 ? -0.5 : -0.2; if(macd.histogram < 0) signals.push({type: 'sell', strength: 'weak', reason: 'MACD momentum bajista', icon: '↘️'}); }
  }
  if(trend) {
    trendScore = trend.direction === 'bullish' ? 0.8 : trend.direction === 'bearish' ? -0.8 : 0;
    if(trend.score >= 3) signals.push({type: 'buy', strength: 'medium', reason: 'Alineación alcista EMAs completa', icon: '📊'});
    else if(trend.score <= -3) signals.push({type: 'sell', strength: 'medium', reason: 'Alineación bajista EMAs completa', icon: '📊'});
  }
  if(bb && currentPrice) {
    const rng = bb.upper - bb.lower, pct = rng > 0 ? (currentPrice - bb.lower) / rng : 0.5;
    if(currentPrice <= bb.lower) { bbScore = 1; signals.push({type: 'buy', strength: 'strong', reason: 'Precio toca banda inferior BB', icon: '🎯'}); }
    else if(currentPrice >= bb.upper) { bbScore = -1; signals.push({type: 'sell', strength: 'strong', reason: 'Precio toca banda superior BB', icon: '🎯'}); }
    else if(pct < 0.3) bbScore = 0.4;
    else if(pct > 0.7) bbScore = -0.4;
  }
  if(volume) {
    if(volume.isSpike && volume.trend === 'buying_pressure') { volScore = 1; signals.push({type: 'buy', strength: 'strong', reason: `Spike comprador ${volume.ratio.toFixed(1)}x avg`, icon: '📊'}); }
    else if(volume.isSpike && volume.trend === 'selling_pressure') { volScore = -1; signals.push({type: 'sell', strength: 'strong', reason: `Spike vendedor ${volume.ratio.toFixed(1)}x avg`, icon: '📊'}); }
    else if(volume.trend === 'buying_pressure') volScore = 0.4;
    else if(volume.trend === 'selling_pressure') volScore = -0.4;
  }
  if(mtfBias && mtfBias.bias !== 'neutral') {
    mtfScore = mtfBias.bias === 'bullish' ? 1 : -1;
    signals.push({type: mtfBias.bias === 'bullish' ? 'buy' : 'sell', strength: 'medium', reason: `TF ${mtfBias.timeframe} confirma sesgo ${mtfBias.bias}`, icon: '🔭'});
  }
  
  const ws = rsiScore * SIGNAL_WEIGHTS.rsi + macdScore * SIGNAL_WEIGHTS.macd + trendScore * SIGNAL_WEIGHTS.trend
           + bbScore * SIGNAL_WEIGHTS.bb + volScore * SIGNAL_WEIGHTS.volume + mtfScore * SIGNAL_WEIGHTS.mtf;
  const conf = Math.min(100, Math.round(Math.abs(ws)));
  const effConf = flat ? Math.round(conf * 0.5) : conf;
  const dir = ws >= 0 ? 'bull' : 'bear';
  let sig = 'neutral';
  if(effConf >= MIN_CONFIDENCE) { sig = dir === 'bull' ? (effConf >= 60 ? 'strong_buy' : 'buy') : (effConf >= 60 ? 'strong_sell' : 'sell'); }
  
  return {signals, overallSignal: sig, buyCount: signals.filter(s => s.type === 'buy').length,
    sellCount: signals.filter(s => s.type === 'sell').length, weightedScore: parseFloat(ws.toFixed(1)),
    confidenceScore: effConf, direction: dir, marketIsFlat: flat, atrPct,
    componentScores: {rsi: +(rsiScore * SIGNAL_WEIGHTS.rsi).toFixed(1), macd: +(macdScore * SIGNAL_WEIGHTS.macd).toFixed(1),
      trend: +(trendScore * SIGNAL_WEIGHTS.trend).toFixed(1), bb: +(bbScore * SIGNAL_WEIGHTS.bb).toFixed(1),
      volume: +(volScore * SIGNAL_WEIGHTS.volume).toFixed(1), mtf: +(mtfScore * SIGNAL_WEIGHTS.mtf).toFixed(1)}};
}

export function calcMTFBias(klines) {
  if(!klines || klines.length < 50) return null;
  const c = klines.map(k => k.close);
  const rsi = calcRSI(c), macd = calcMACD(c), e20 = calcEMA(c, 20), e50 = calcEMA(c, 50), price = c[c.length - 1];
  let b = 0, br = 0;
  if(rsi !== null) { if(rsi < 45) b++; else if(rsi > 55) br++; }
  if(macd) { if(macd.trend === 'bullish') b++; else br++; if(macd.crossover === 'bullish_cross') b++; if(macd.crossover === 'bearish_cross') br++; }
  if(e20 && e50) { if(e20 > e50 && price > e20) b++; if(e20 < e50 && price < e20) br++; }
  return {bias: b > br ? 'bullish' : br > b ? 'bearish' : 'neutral', rsi: rsi ? parseFloat(rsi.toFixed(1)) : null, bullScore: b, bearScore: br};
}