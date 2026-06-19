// ── Estado global ─────────────────────────────────────────
let wsConnection   = null;
let currentSymbol  = 'BTCUSDT';
let currentInterval = '15m';
let klineHistory   = [];          // TF principal
let mtfHistory     = {};          // { '1h': [], '4h': [] } — TF superior
let orderBookData  = { bids: [], asks: [] };
let isConnected    = false;

// Mapa de TF principal 
const MTF_MAP = {
  '1m':  '15m',
  '5m':  '1h',
  '15m': '1h',
  '30m': '4h',
  '1h':  '4h',
  '4h':  '1d',
  '1d':  '1w'
};

// Pesos del scoring 
const SIGNAL_WEIGHTS = {
  rsi:     28,  
  macd:    22,   
  trend:   20, 
  bb:      15,  
  volume:  10,   
  mtf:     5     
};

const MIN_CONFIDENCE_THRESHOLD = 30;

const ATR_MIN_PCT = 0.003; 

// ── Conexión WebSocket a Binance ──
function connectBinance(symbol, interval) {
  if (wsConnection) {
    wsConnection.close();
    wsConnection = null;
  }

  currentSymbol   = symbol.toUpperCase();
  currentInterval = interval;
  klineHistory    = [];
  mtfHistory      = {};

  const confirmTF = MTF_MAP[interval];

  fetchKlineHistory(currentSymbol, currentInterval, klineHistory).then(() => {
    if (confirmTF && confirmTF !== '1w') {
      if (!mtfHistory[confirmTF]) mtfHistory[confirmTF] = [];
      return fetchKlineHistory(currentSymbol, confirmTF, mtfHistory[confirmTF]);
    }
  }).then(() => {
    startWebSocket();
  });
}

async function fetchKlineHistory(symbol, interval, targetArray, limit = 250) {
  try {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
    const response = await fetch(url);
    const data = await response.json();

    const parsed = data.map(k => ({
      time:       k[0],
      open:       parseFloat(k[1]),
      high:       parseFloat(k[2]),
      low:        parseFloat(k[3]),
      close:      parseFloat(k[4]),
      volume:     parseFloat(k[5]),
      closeTime:  k[6],
      buyVolume:  parseFloat(k[9]),
      sellVolume: parseFloat(k[5]) - parseFloat(k[9])
    }));

    targetArray.splice(0, targetArray.length, ...parsed);

    if (targetArray === klineHistory) {
      const tickerRes = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`);
      const ticker = await tickerRes.json();
      broadcastAnalysis(ticker);
    }
  } catch (err) {
    console.error('[CryptoSense] Error fetching history:', interval, err);
  }
}

function startWebSocket() {
  const confirmTF = MTF_MAP[currentInterval];
  const streams = [
    `${currentSymbol.toLowerCase()}@kline_${currentInterval}`,
    `${currentSymbol.toLowerCase()}@depth5@100ms`,
    `${currentSymbol.toLowerCase()}@aggTrade`
  ];

  if (confirmTF && confirmTF !== '1w') {
    streams.push(`${currentSymbol.toLowerCase()}@kline_${confirmTF}`);
  }

  const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams.join('/')}`;
  wsConnection = new WebSocket(wsUrl);
  isConnected  = false;

  wsConnection.onopen = () => {
    isConnected = true;
    console.log('[CryptoSense] WebSocket conectado a Binance');
    broadcastStatus('connected');
  };

  wsConnection.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    handleStreamMessage(msg);
  };

  wsConnection.onclose = () => {
    isConnected = false;
    broadcastStatus('disconnected');
    setTimeout(() => {
      if (currentSymbol) connectBinance(currentSymbol, currentInterval);
    }, 3000);
  };

  wsConnection.onerror = (err) => {
    console.error('[CryptoSense] WebSocket error:', err);
    broadcastStatus('error');
  };
}

function handleStreamMessage(msg) {
  if (!msg.stream) return;
  const { stream, data } = msg;

  if (stream.includes('@kline')) {
    handleKline(data, stream);
  } else if (stream.includes('@depth')) {
    handleDepth(data);
  } else if (stream.includes('@aggTrade')) {
    handleTrade(data);
  }
}

function handleKline(data, stream) {
  const k = data.k;
  const candle = {
    time:       k.t,
    open:       parseFloat(k.o),
    high:       parseFloat(k.h),
    low:        parseFloat(k.l),
    close:      parseFloat(k.c),
    volume:     parseFloat(k.v),
    closeTime:  k.T,
    isClosed:   k.x,
    buyVolume:  parseFloat(k.V),
    sellVolume: parseFloat(k.v) - parseFloat(k.V)
  };

  const isMTF = !stream.includes(`@kline_${currentInterval}`);

  if (isMTF) {
    const confirmTF = MTF_MAP[currentInterval];
    if (!mtfHistory[confirmTF]) mtfHistory[confirmTF] = [];
    const arr = mtfHistory[confirmTF];
    if (candle.isClosed) {
      arr.push(candle);
      if (arr.length > 300) arr.shift();
    } else {
      const last = arr.length - 1;
      if (last >= 0 && arr[last].time === candle.time) arr[last] = candle;
    }
    return;
  }

  if (candle.isClosed) {
    klineHistory.push(candle);
    if (klineHistory.length > 350) klineHistory.shift();
    broadcastAnalysis(null);
  } else {
    const last = klineHistory.length - 1;
    if (last >= 0 && klineHistory[last].time === candle.time) {
      klineHistory[last] = candle;
    }
    broadcastPrice(candle.close);
  }
}

function handleDepth(data) {
  orderBookData = {
    bids: data.bids.map(b => ({ price: parseFloat(b[0]), qty: parseFloat(b[1]) })),
    asks: data.asks.map(a => ({ price: parseFloat(a[0]), qty: parseFloat(a[1]) }))
  };
  broadcastOrderBook();
}

let lastTradeTime = 0;
let buyVolAccum   = 0;
let sellVolAccum  = 0;

function handleTrade(data) {
  const isBuy = !data.m;
  const qty   = parseFloat(data.q);
  const price = parseFloat(data.p);

  if (isBuy) buyVolAccum  += qty * price;
  else       sellVolAccum += qty * price;

  const now = Date.now();
  if (now - lastTradeTime > 1000) {
    lastTradeTime = now;
    chrome.tabs.query({ url: 'https://*.tradingview.com/*' }, tabs => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          type:    'TRADE_FLOW',
          buyVol:  buyVolAccum,
          sellVol: sellVolAccum
        }).catch(() => {});
      });
    });
    buyVolAccum  = 0;
    sellVolAccum = 0;
  }
}

// ============================================================
// INDICADORES TÉCNICOS
// ============================================================

// ── SMA ───
function calcSMA(closes, period) {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

// ── EMA estándar (para MACD, Bollinger, EMAs) ───
function calcEMA(closes, period) {
  if (closes.length < period) return null;
  const k = 2 / (period + 1);
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
  }
  return ema;
}

function calcEMAArray(closes, period) {
  if (closes.length < period) return [];
  const k = 2 / (period + 1);
  const result = [];
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result.push(ema);
  for (let i = period; i < closes.length; i++) {
    ema = closes[i] * k + ema * (1 - k);
    result.push(ema);
  }
  return result;
}

// ── RSI WILDER REAL ───
function calcRSI(closes, period = 14) {
  if (closes.length < period + 1) return null;

  // Calcular gains/losses iniciales con SMA 
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else          avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  // Suavizado Wilder (RMA) 
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

// ── ATR (Average True Range) ───
function calcATR(candles, period = 14) {
  if (candles.length < period + 1) return null;
  const trueRanges = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low  - prev.close)
    );
    trueRanges.push(tr);
  }

  let atr = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;

  for (let i = period; i < trueRanges.length; i++) {
    atr = (atr * (period - 1) + trueRanges[i]) / period;
  }

  return atr;
}

// ── MACD ───
function calcMACD(closes) {
  const ema12 = calcEMAArray(closes, 12);
  const ema26 = calcEMAArray(closes, 26);
  if (ema12.length < 1 || ema26.length < 1) return null;

  const diff    = ema12.length - ema26.length;
  const macdLine = ema26.map((v, i) => ema12[i + diff] - v);
  const signal   = calcEMAArray(macdLine, 9);
  if (signal.length === 0) return null;

  const lastMACD   = macdLine[macdLine.length - 1];
  const lastSignal = signal[signal.length - 1];

  let crossover = null;
  if (macdLine.length >= 2 && signal.length >= 2) {
    const prevMACD = macdLine[macdLine.length - 2];
    const prevSig  = signal[signal.length - 2];
    if (prevMACD <= prevSig && lastMACD > lastSignal) crossover = 'bullish_cross';
    if (prevMACD >= prevSig && lastMACD < lastSignal) crossover = 'bearish_cross';
  }

  return {
    macd:      lastMACD,
    signal:    lastSignal,
    histogram: lastMACD - lastSignal,
    trend:     lastMACD > lastSignal ? 'bullish' : 'bearish',
    crossover
  };
}

// ── BOLLINGER BANDS ────
function calcBollingerBands(closes, period = 20, stdDev = 2) {
  if (closes.length < period) return null;
  const slice = closes.slice(-period);
  const sma   = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((acc, v) => acc + Math.pow(v - sma, 2), 0) / period;
  const std   = Math.sqrt(variance);

  return {
    upper:  sma + stdDev * std,
    middle: sma,
    lower:  sma - stdDev * std,
    width:  ((stdDev * 2 * std) / sma) * 100,
    pct:    null 
  };
}

// ── VWAP ───
function calcVWAP(candles) {
  if (candles.length === 0) return null;
  let cumTPV = 0, cumVol = 0;
  for (const c of candles) {
    const tp = (c.high + c.low + c.close) / 3;
    cumTPV += tp * c.volume;
    cumVol += c.volume;
  }
  return cumVol > 0 ? cumTPV / cumVol : null;
}

// ── SOPORTES Y RESISTENCIAS ───
function calcSupportResistance(candles, lookback = 60) {
  const slice  = candles.slice(-lookback);
  const levels = [];

  for (let i = 2; i < slice.length - 2; i++) {
    if (slice[i].high > slice[i-1].high && slice[i].high > slice[i-2].high &&
        slice[i].high > slice[i+1].high && slice[i].high > slice[i+2].high) {
      levels.push({ price: slice[i].high, type: 'resistance', strength: 1 });
    }
    if (slice[i].low < slice[i-1].low && slice[i].low < slice[i-2].low &&
        slice[i].low < slice[i+1].low && slice[i].low < slice[i+2].low) {
      levels.push({ price: slice[i].low, type: 'support', strength: 1 });
    }
  }

  const grouped = [];
  for (const level of levels) {
    const existing = grouped.find(g =>
      Math.abs(g.price - level.price) / level.price < 0.004
    );
    if (existing) {
      existing.strength++;
      existing.price = (existing.price + level.price) / 2;
    } else {
      grouped.push({ ...level });
    }
  }

  return grouped.sort((a, b) => b.strength - a.strength).slice(0, 6);
}

// ── ANÁLISIS DE VOLUMEN ───
function calcVolumeAnalysis(candles, lookback = 20) {
  if (candles.length < lookback) return null;
  const slice  = candles.slice(-lookback);
  const avgVol = slice.reduce((a, c) => a + c.volume, 0) / lookback;
  const lastVol = candles[candles.length - 1]?.volume || 0;
  const recent5 = candles.slice(-5);
  const buyVol5  = recent5.reduce((a, c) => a + c.buyVolume, 0);
  const totalVol5 = recent5.reduce((a, c) => a + c.volume, 0);
  const buyRatio = totalVol5 > 0 ? buyVol5 / totalVol5 : 0.5;

  return {
    current:   lastVol,
    average:   avgVol,
    ratio:     lastVol / avgVol,
    isSpike:   lastVol > avgVol * 1.5,
    buyRatio,
    sellRatio: 1 - buyRatio,
    trend:     buyRatio > 0.55 ? 'buying_pressure' : buyRatio < 0.45 ? 'selling_pressure' : 'neutral'
  };
}

// ── TENDENCIA (EMAs) ───
function calcTrend(closes) {
  const ema20  = calcEMA(closes, 20);
  const ema50  = calcEMA(closes, 50);
  const ema200 = calcEMA(closes, 200);
  const price  = closes[closes.length - 1];

  let score = 0;
  const signals = [];

  if (ema20 && ema50) {
    if (ema20 > ema50) { score++; signals.push('EMA20 > EMA50 ✓'); }
    else               { score--; signals.push('EMA20 < EMA50 ✗'); }
  }
  if (ema50 && ema200) {
    if (ema50 > ema200) { score++; signals.push('Golden Cross activo ✓'); }
    else                { score--; signals.push('Death Cross activo ✗'); }
  }
  if (ema20) {
    if (price > ema20) { score++; signals.push('Precio > EMA20 ✓'); }
    else               { score--; signals.push('Precio < EMA20 ✗'); }
  }

  return {
    score,
    direction: score >= 2 ? 'bullish' : score <= -2 ? 'bearish' : 'sideways',
    ema20, ema50, ema200,
    signals
  };
}

// ── ANÁLISIS MTF (Multi-Timeframe) ───
function calcMTFBias(confirmTF) {
  const arr = mtfHistory[confirmTF];
  if (!arr || arr.length < 50) return null;

  const closes = arr.map(k => k.close);
  const rsi    = calcRSI(closes);
  const macd   = calcMACD(closes);
  const ema20  = calcEMA(closes, 20);
  const ema50  = calcEMA(closes, 50);
  const price  = closes[closes.length - 1];

  let bullScore = 0;
  let bearScore = 0;

  if (rsi !== null) {
    if (rsi < 45)      bullScore++;
    else if (rsi > 55) bearScore++;
  }
  if (macd) {
    if (macd.trend === 'bullish') bullScore++;
    else                          bearScore++;
    if (macd.crossover === 'bullish_cross') bullScore++;
    if (macd.crossover === 'bearish_cross') bearScore++;
  }
  if (ema20 && ema50) {
    if (ema20 > ema50 && price > ema20) bullScore++;
    if (ema20 < ema50 && price < ema20) bearScore++;
  }

  const bias = bullScore > bearScore ? 'bullish'
             : bearScore > bullScore ? 'bearish'
             : 'neutral';

  return {
    timeframe: confirmTF,
    bias,
    rsi:        rsi ? parseFloat(rsi.toFixed(1)) : null,
    macdTrend:  macd?.trend || null,
    emaBias:    ema20 && price ? (price > ema20 ? 'above' : 'below') : null,
    bullScore,
    bearScore
  };
}

// ============================================================
// SISTEMA DE SEÑALES CON SCORING PONDERADO
// ============================================================

function generateSignals(indicators) {
  const { rsi, macd, bollinger, volume, trend, currentPrice, atr, mtfBias } = indicators;
  const signals = [];

  const atrPct = atr && currentPrice ? atr / currentPrice : null;
  const marketIsFlat = atrPct !== null && atrPct < ATR_MIN_PCT;


  // RSI (peso 28)
  let rsiScore = 0;
  let rsiSignal = null;
  if (rsi !== null) {
    if (rsi < 25) {
      rsiScore  = 1;
      rsiSignal = { type: 'buy', strength: 'strong', reason: `RSI extremo (${rsi.toFixed(1)}) — sobreventa severa`, icon: '📉→📈' };
    } else if (rsi < 35) {
      rsiScore  = 0.7;
      rsiSignal = { type: 'buy', strength: 'medium', reason: `RSI sobreventa (${rsi.toFixed(1)})`, icon: '📉→📈' };
    } else if (rsi < 45) {
      rsiScore  = 0.3;
      rsiSignal = { type: 'buy', strength: 'weak', reason: `RSI bajo (${rsi.toFixed(1)})`, icon: '⚠️' };
    } else if (rsi > 75) {
      rsiScore  = -1;
      rsiSignal = { type: 'sell', strength: 'strong', reason: `RSI extremo (${rsi.toFixed(1)}) — sobrecompra severa`, icon: '📈→📉' };
    } else if (rsi > 65) {
      rsiScore  = -0.7;
      rsiSignal = { type: 'sell', strength: 'medium', reason: `RSI sobrecompra (${rsi.toFixed(1)})`, icon: '📈→📉' };
    } else if (rsi > 55) {
      rsiScore  = -0.3;
      rsiSignal = { type: 'sell', strength: 'weak', reason: `RSI alto (${rsi.toFixed(1)})`, icon: '⚠️' };
    }
    if (rsiSignal) signals.push(rsiSignal);
  }

  // MACD (peso 22)
  let macdScore = 0;
  if (macd) {
    if (macd.crossover === 'bullish_cross') {
      macdScore = 1;
      signals.push({ type: 'buy', strength: 'strong', reason: 'MACD cruce alcista (señal fuerte)', icon: '⚡' });
    } else if (macd.crossover === 'bearish_cross') {
      macdScore = -1;
      signals.push({ type: 'sell', strength: 'strong', reason: 'MACD cruce bajista (señal fuerte)', icon: '⚡' });
    } else if (macd.trend === 'bullish') {
      macdScore = macd.histogram > 0 ? 0.5 : 0.2;
      if (macd.histogram > 0) signals.push({ type: 'buy', strength: 'weak', reason: 'MACD momentum alcista creciendo', icon: '↗️' });
    } else {
      macdScore = macd.histogram < 0 ? -0.5 : -0.2;
      if (macd.histogram < 0) signals.push({ type: 'sell', strength: 'weak', reason: 'MACD momentum bajista creciendo', icon: '↘️' });
    }
  }

  // Tendencia EMAs (peso 20)
  let trendScore = 0;
  if (trend) {
    trendScore = trend.direction === 'bullish' ? 0.8
               : trend.direction === 'bearish' ? -0.8
               : 0;
    if (trend.score >= 3) {
      signals.push({ type: 'buy', strength: 'medium', reason: 'Alineación alcista completa EMAs', icon: '📊' });
    } else if (trend.score <= -3) {
      signals.push({ type: 'sell', strength: 'medium', reason: 'Alineación bajista completa EMAs', icon: '📊' });
    }
  }

  // Bollinger Bands (peso 15)
  let bbScore = 0;
  if (bollinger && currentPrice) {
    const bbRange = bollinger.upper - bollinger.lower;
    const bbPct   = bbRange > 0 ? (currentPrice - bollinger.lower) / bbRange : 0.5;

    if (currentPrice <= bollinger.lower) {
      bbScore = 1;
      signals.push({ type: 'buy', strength: 'strong', reason: 'Precio toca/cruza banda inferior BB', icon: '🎯' });
    } else if (currentPrice >= bollinger.upper) {
      bbScore = -1;
      signals.push({ type: 'sell', strength: 'strong', reason: 'Precio toca/cruza banda superior BB', icon: '🎯' });
    } else if (bbPct < 0.3) {
      bbScore = 0.4;
    } else if (bbPct > 0.7) {
      bbScore = -0.4;
    }
  }

  // Volumen (peso 10)
  let volumeScore = 0;
  if (volume) {
    if (volume.isSpike && volume.trend === 'buying_pressure') {
      volumeScore = 1;
      signals.push({ type: 'buy', strength: 'strong', reason: `Spike comprador ${(volume.ratio).toFixed(1)}x avg`, icon: '📊' });
    } else if (volume.isSpike && volume.trend === 'selling_pressure') {
      volumeScore = -1;
      signals.push({ type: 'sell', strength: 'strong', reason: `Spike vendedor ${(volume.ratio).toFixed(1)}x avg`, icon: '📊' });
    } else if (volume.trend === 'buying_pressure') {
      volumeScore = 0.4;
    } else if (volume.trend === 'selling_pressure') {
      volumeScore = -0.4;
    }
  }

  // MTF (peso 5)
  let mtfScore = 0;
  if (mtfBias && mtfBias.bias !== 'neutral') {
    mtfScore = mtfBias.bias === 'bullish' ? 1 : -1;
    const dir = mtfBias.bias === 'bullish' ? 'alcista' : 'bajista';
    signals.push({
      type:     mtfBias.bias === 'bullish' ? 'buy' : 'sell',
      strength: 'medium',
      reason:   `TF ${mtfBias.timeframe} confirma sesgo ${dir}`,
      icon:     mtfBias.bias === 'bullish' ? '🔭' : '🔭'
    });
  }

  const weightedScore =
    rsiScore    * SIGNAL_WEIGHTS.rsi    +
    macdScore   * SIGNAL_WEIGHTS.macd   +
    trendScore  * SIGNAL_WEIGHTS.trend  +
    bbScore     * SIGNAL_WEIGHTS.bb     +
    volumeScore * SIGNAL_WEIGHTS.volume +
    mtfScore    * SIGNAL_WEIGHTS.mtf;

  const rawConfidence    = Math.abs(weightedScore);
  const confidenceScore  = Math.min(100, Math.round(rawConfidence));
  const direction        = weightedScore >= 0 ? 'bull' : 'bear';

  const effectiveConfidence = marketIsFlat
    ? Math.round(confidenceScore * 0.5)  
    : confidenceScore;

  let overallSignal = 'neutral';
  if (effectiveConfidence >= MIN_CONFIDENCE_THRESHOLD) {
    if (direction === 'bull') {
      overallSignal = effectiveConfidence >= 60 ? 'strong_buy' : 'buy';
    } else {
      overallSignal = effectiveConfidence >= 60 ? 'strong_sell' : 'sell';
    }
  }

  const buyCount  = signals.filter(s => s.type === 'buy').length;
  const sellCount = signals.filter(s => s.type === 'sell').length;

  return {
    signals,
    overallSignal,
    buyCount,
    sellCount,
    weightedScore:    parseFloat(weightedScore.toFixed(1)),
    confidenceScore:  effectiveConfidence,
    direction,
    marketIsFlat,
    atrPct:           atrPct ? parseFloat((atrPct * 100).toFixed(3)) : null,
    componentScores: {
      rsi:    parseFloat((rsiScore    * SIGNAL_WEIGHTS.rsi).toFixed(1)),
      macd:   parseFloat((macdScore   * SIGNAL_WEIGHTS.macd).toFixed(1)),
      trend:  parseFloat((trendScore  * SIGNAL_WEIGHTS.trend).toFixed(1)),
      bb:     parseFloat((bbScore     * SIGNAL_WEIGHTS.bb).toFixed(1)),
      volume: parseFloat((volumeScore * SIGNAL_WEIGHTS.volume).toFixed(1)),
      mtf:    parseFloat((mtfScore    * SIGNAL_WEIGHTS.mtf).toFixed(1))
    }
  };
}

// ============================================================
// BROADCAST AL CONTENT SCRIPT
// ============================================================

function broadcastAnalysis(ticker) {
  if (klineHistory.length < 50) return;

  const closes   = klineHistory.map(k => k.close);
  const rsi      = calcRSI(closes);
  const macd     = calcMACD(closes);
  const bb       = calcBollingerBands(closes);
  const vwap     = calcVWAP(klineHistory);
  const volume   = calcVolumeAnalysis(klineHistory);
  const trend    = calcTrend(closes);
  const srLevels = calcSupportResistance(klineHistory);
  const atr      = calcATR(klineHistory);
  const ema20    = calcEMA(closes, 20);
  const ema50    = calcEMA(closes, 50);
  const ema200   = calcEMA(closes, 200);
  const currentPrice = closes[closes.length - 1];

  // Análisis MTF
  const confirmTF = MTF_MAP[currentInterval];
  const mtfBias   = confirmTF ? calcMTFBias(confirmTF) : null;

  // Añadir %B a Bollinger
  if (bb && currentPrice) {
    const range = bb.upper - bb.lower;
    bb.pct = range > 0 ? parseFloat(((currentPrice - bb.lower) / range).toFixed(3)) : 0.5;
  }

  const indicators = { rsi, macd, bollinger: bb, volume, trend, srLevels, currentPrice, vwap, atr, mtfBias };
  const signalAnalysis = generateSignals(indicators);

  const payload = {
    type:     'ANALYSIS_UPDATE',
    symbol:   currentSymbol,
    interval: currentInterval,
    price:    currentPrice,
    change24h: ticker ? parseFloat(ticker.priceChangePercent) : null,
    volume24h: ticker ? parseFloat(ticker.volume) : null,
    indicators: {
      rsi:       rsi  ? parseFloat(rsi.toFixed(2)) : null,
      macd,
      bollinger: bb,
      vwap,
      ema:       { ema20, ema50, ema200 },
      volume,
      trend,
      srLevels,
      atr:       atr  ? parseFloat(atr.toFixed(4)) : null,
      atrPct:    atr && currentPrice ? parseFloat((atr / currentPrice * 100).toFixed(3)) : null,
      mtfBias
    },
    signals:   signalAnalysis,
    timestamp: Date.now()
  };

  chrome.tabs.query({ url: 'https://*.tradingview.com/*' }, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
    });
  });

  chrome.storage.local.set({ lastAnalysis: payload });
}

function broadcastPrice(price) {
  chrome.tabs.query({ url: 'https://*.tradingview.com/*' }, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'PRICE_UPDATE', price }).catch(() => {});
    });
  });
}

function broadcastOrderBook() {
  chrome.tabs.query({ url: 'https://*.tradingview.com/*' }, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'ORDER_BOOK', data: orderBookData }).catch(() => {});
    });
  });
}

function broadcastStatus(status) {
  chrome.tabs.query({ url: 'https://*.tradingview.com/*' }, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'CONNECTION_STATUS', status }).catch(() => {});
    });
  });
}

// ── Mensajes del popup / content ────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'CONNECT') {
    connectBinance(msg.symbol, msg.interval);
    sendResponse({ ok: true });
  }
  if (msg.type === 'GET_STATUS') {
    const confirmTF = MTF_MAP[currentInterval];
    sendResponse({
      connected:  isConnected,
      symbol:     currentSymbol,
      interval:   currentInterval,
      confirmTF:  confirmTF || null
    });
  }
  if (msg.type === 'GET_LAST_ANALYSIS') {
    chrome.storage.local.get('lastAnalysis', data => {
      sendResponse(data.lastAnalysis || null);
    });
    return true; 
  }
});

connectBinance('BTCUSDT', '15m');
