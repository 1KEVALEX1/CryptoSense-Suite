// js/app.js
import { 
  calcRSI, calcMACD, calcBB, calcVWAP, calcVolAnalysis, 
  calcTrend, calcSR, calcATR, calcEMA, calcEMAArray, 
  generateSignals, calcMTFBias 
} from './indicators.js';

// ── UTILS (Helpers internos) ──────────────────────────────
function el(id) { return document.getElementById(id); }
function setTxt(id, v) { const e = el(id); if(e) e.textContent = v; }
function setCol(id, c) { const e = el(id); if(e) e.style.color = c; }
function fmtPrice(v, sym = state.symbol) {
  if(v == null || isNaN(v)) return '—';
  if(v >= 1000) return v.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  if(v >= 1) return v.toFixed(4);
  return v.toFixed(6);
}
function fmtVol(v) {
  if(!v) return '—';
  if(v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if(v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if(v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
  return v.toFixed(0);
}

// ── ESTADO GLOBAL ──────────────────────────────────────────
const MTF_MAP = {
  '1m': '15m', '5m': '1h', '15m': '1h', '30m': '4h',
  '1h': '4h', '4h': '1d', '1d': '1w'
};

const SIG_LABELS = {
  strong_buy: '🚀 COMPRA FUERTE', buy: '📈 COMPRAR',
  neutral: '⟷ NEUTRAL', sell: '📉 VENDER', strong_sell: '🔻 VENTA FUERTE'
};

let state = {
  symbol: 'BTCUSDT', interval: '15m',
  klines: [], mtfKlines: {},
  ws: null, connected: false,
  currentPrice: null, lastAnalysis: null,
  orderBook: {bids: [], asks: []},
  buyVolAccum: 0, sellVolAccum: 0, lastTradeFlush: 0
};

let priceChart = null;

// ── RENDERIZADO UI ─────────────────────────────────────────
function renderAnalysis() {
  const d = state.lastAnalysis; if(!d) return;
  const {price, rsi, macd, bb, vwap, volume, trend, srLevels, atr, ema20, ema50, ema200, sigs, mtfBias, cf} = d;

  el('price-big').textContent = fmtPrice(price);
  el('pnl-live-price').textContent = fmtPrice(price);

  const sc = el('signal-card');
  sc.className = `signal-main ${sigs.overallSignal}`;
  setTxt('sig-label', SIG_LABELS[sigs.overallSignal] || sigs.overallSignal);
  setTxt('sig-sub', `Score: ${sigs.weightedScore} · ${sigs.marketIsFlat ? 'Mercado plano' : 'Mercado activo'}`);
  setTxt('sig-conf-pct', sigs.confidenceScore);
  const cf2 = el('conf-fill');
  if(cf2) { cf2.style.width = sigs.confidenceScore + '%'; cf2.className = 'conf-fill ' + (sigs.direction === 'bull' ? 'bull' : 'bear'); }
  setTxt('buy-count', sigs.buyCount);
  setTxt('sell-count', sigs.sellCount);

  // RSI
  if(rsi !== null) {
    setTxt('rsi-val', rsi.toFixed(1));
    const rb = el('rsi-badge'), rf = el('rsi-fill');
    const rsiCls = rsi < 30 ? 'bull' : rsi > 70 ? 'bear' : 'neutral';
    if(rb) { rb.textContent = rsi < 30 ? 'SOBREVENTA' : rsi > 70 ? 'SOBRECOMPRA' : 'NEUTRAL'; rb.className = `ind-badge ${rsiCls}`; }
    if(rf) { rf.style.width = rsi + '%'; rf.style.background = rsi < 30 ? '#00e5a0' : rsi > 70 ? '#ff3d5a' : '#5a7080'; }
    setCol('rsi-val', rsi < 30 ? '#00e5a0' : rsi > 70 ? '#ff3d5a' : '#c8d8e8');
  }

  // MACD
  if(macd) {
    setTxt('macd-val', macd.macd.toFixed(4));
    setTxt('macd-signal-val', macd.signal.toFixed(4));
    setTxt('macd-hist-val', macd.histogram.toFixed(4));
    setCol('macd-hist-val', macd.histogram > 0 ? '#00e5a0' : '#ff3d5a');
    const mb = el('macd-badge');
    if(mb) {
      mb.textContent = macd.crossover === 'bullish_cross' ? 'CRUCE ↑' : macd.crossover === 'bearish_cross' ? 'CRUCE ↓' : macd.trend === 'bullish' ? 'ALCISTA' : 'BAJISTA';
      mb.className = `ind-badge ${macd.trend === 'bullish' ? 'bull' : 'bear'}`;
    }
  }

  // Trend
  if(trend) {
    setTxt('trend-val', trend.direction.toUpperCase());
    setCol('trend-val', trend.direction === 'bullish' ? '#00e5a0' : trend.direction === 'bearish' ? '#ff3d5a' : '#5a7080');
    const tb = el('trend-badge');
    if(tb) { tb.textContent = `Score ${trend.score}`; tb.className = `ind-badge ${trend.direction === 'bullish' ? 'bull' : trend.direction === 'bearish' ? 'bear' : 'neutral'}`; }
  }

  if(bb) {
    setTxt('bb-width', bb.width.toFixed(2) + '%');
    if(bb.pct != null) setTxt('bb-pct', (bb.pct * 100).toFixed(1) + '%');
  }

  if(vwap) setTxt('vwap-val', fmtPrice(vwap));

  if(atr && price) {
    setTxt('atr-val', fmtPrice(atr));
    const atrPct = atr / price * 100;
    setTxt('atr-pct-val', atrPct.toFixed(3) + '%');
    setTxt('metric-atr', atrPct.toFixed(3) + '%');
    setTxt('metric-atr-status', atrPct < 0.3 ? 'Mercado dormido' : 'Volatilidad normal');
    setCol('metric-atr', atrPct < 0.3 ? '#ffb830' : '#c8d8e8');
  }

  if(ema20) setTxt('ema20', fmtPrice(ema20));
  if(ema50) setTxt('ema50', fmtPrice(ema50));
  if(ema200) setTxt('ema200', fmtPrice(ema200));

  if(volume) {
    setTxt('vol-ratio', volume.ratio.toFixed(2) + 'x');
    setTxt('vol-trend', volume.trend === 'buying_pressure' ? 'COMPRA' : volume.trend === 'selling_pressure' ? 'VENTA' : 'NEUTRAL');
    setCol('vol-trend', volume.trend === 'buying_pressure' ? '#00e5a0' : volume.trend === 'selling_pressure' ? '#ff3d5a' : '#5a7080');
  }

  const scoreEl = el('metric-score');
  if(scoreEl) { scoreEl.textContent = sigs.weightedScore; scoreEl.style.color = sigs.weightedScore > 0 ? '#00e5a0' : sigs.weightedScore < 0 ? '#ff3d5a' : '#5a7080'; }
  if(volume) setTxt('metric-buyratio', (volume.buyRatio * 100).toFixed(1) + '%');
  if(mtfBias) {
    setTxt('metric-mtf', mtfBias.bias.toUpperCase());
    setCol('metric-mtf', mtfBias.bias === 'bullish' ? '#00e5a0' : mtfBias.bias === 'bearish' ? '#ff3d5a' : '#5a7080');
    setTxt('metric-mtf-tf', 'TF: ' + (cf || '—'));
  }

  renderSR(srLevels, price);
  renderSignalsList(sigs.signals);
  renderComponents(sigs.componentScores);
  renderMTF(mtfBias);
}

function renderSR(levels, price) {
  const wrap = el('sr-list'); if(!wrap) return;
  if(!levels || !levels.length) { wrap.innerHTML = '<div style="color:var(--text2);font-size:11px;padding:10px">Sin niveles detectados</div>'; return; }
  const sorted = [...levels].sort((a, b) => b.price - a.price);
  wrap.innerHTML = sorted.map(lv => {
    const cls = lv.type === 'resistance' ? 'res' : 'sup', tag = lv.type === 'resistance' ? 'RES' : 'SUP';
    const dist = price ? (((lv.price - price) / price) * 100).toFixed(2) : null;
    const pips = Array.from({length: 5}, (_, i) => `<div class="sr-pip${i < lv.strength ? ' on' : ''}"></div>`).join('');
    return `<div class="sr-item ${cls}"><span class="sr-tag">${tag}</span><span class="sr-price-val">${fmtPrice(lv.price)}</span><div class="sr-pips">${pips}</div>${dist ? `<span class="sr-dist">${dist > 0 ? '+' : ''}${dist}%</span>` : ''}</div>`;
  }).join('');
}

function renderSignalsList(signals) {
  const wrap = el('signals-list'); if(!wrap) return;
  if(!signals || !signals.length) { wrap.innerHTML = '<div style="color:var(--text2);font-size:11px;text-align:center;padding:20px">Sin señales activas</div>'; return; }
  wrap.innerHTML = signals.map(s => `<div class="sig-item"><span class="sig-icon">${s.icon || '—'}</span><span class="sig-text">${s.reason}</span><span class="sig-type ${s.type}">${s.type === 'buy' ? 'COMPRA' : 'VENTA'}</span><span class="sig-strength">${s.strength}</span></div>`).join('');
}

function renderComponents(cs) {
  if(!cs) return;
  const wrap = el('components-wrap'); if(!wrap) return;
  const items = [{label: 'RSI (peso 28)', key: 'rsi'}, {label: 'MACD (peso 22)', key: 'macd'}, {label: 'Tendencia EMAs (peso 20)', key: 'trend'}, {label: 'Bollinger Bands (peso 15)', key: 'bb'}, {label: 'Volumen (peso 10)', key: 'volume'}, {label: 'Multi-Timeframe (peso 5)', key: 'mtf'}];
  wrap.innerHTML = items.map(it => {
    const v = cs[it.key] || 0, col = v > 0 ? '#00e5a0' : v < 0 ? '#ff3d5a' : '#5a7080', w = Math.abs(v) / 28 * 100;
    return `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:7px;padding:9px 12px"><div style="display:flex;justify-content:space-between;margin-bottom:6px"><span style="font-size:10px;color:var(--text2)">${it.label}</span><span style="font-size:11px;font-weight:700;color:${col}">${v > 0 ? '+' : ''}${v}</span></div><div style="height:4px;background:var(--border);border-radius:2px;overflow:hidden"><div style="height:100%;width:${Math.min(100, w)}%;background:${col};border-radius:2px;transition:width .5s"></div></div></div>`;
  }).join('');
}

function renderMTF(mtf) {
  const wrap = el('mtf-panel'); if(!wrap) return;
  if(!mtf) { wrap.innerHTML = '<div style="color:var(--text2);font-size:10px;padding:6px 0">Sin datos MTF</div>'; return; }
  const total = mtf.bullScore + mtf.bearScore || 1, bullW = (mtf.bullScore / total * 100).toFixed(0), bearW = (mtf.bearScore / total * 100).toFixed(0), col = mtf.bias === 'bullish' ? '#00e5a0' : mtf.bias === 'bearish' ? '#ff3d5a' : '#5a7080';
  wrap.innerHTML = `<div class="mtf-row"><span class="mtf-tf">Bias</span><div class="mtf-bars"><div class="mtf-bar" style="width:${bullW}%;background:var(--bull)"></div><div class="mtf-bar" style="width:${bearW}%;background:var(--bear)"></div></div><span class="mtf-label ${mtf.bias}" style="color:${col}">${mtf.bias.toUpperCase()}</span></div>${mtf.rsi != null ? `<div class="mtf-row"><span class="mtf-tf" style="color:var(--text2);font-size:9px">RSI</span><span style="margin-left:auto;font-size:10px;font-weight:700">${mtf.rsi}</span></div>` : ''}<div class="mtf-row"><span class="mtf-tf" style="color:var(--text2);font-size:9px">Bull</span><span style="margin-left:auto;font-size:10px;font-weight:700;color:var(--bull)">${mtf.bullScore}</span></div><div class="mtf-row"><span class="mtf-tf" style="color:var(--text2);font-size:9px">Bear</span><span style="margin-left:auto;font-size:10px;font-weight:700;color:var(--bear)">${mtf.bearScore}</span></div>`;
}

function renderOrderBook() {
  const {bids, asks} = state.orderBook;
  const asksWrap = el('book-asks'), bidsWrap = el('book-bids');
  if(!asksWrap || !bidsWrap) return;
  const maxQ = Math.max(...bids.concat(asks).map(x => x.qty), 1);
  const top5asks = [...asks].sort((a, b) => a.price - b.price).slice(0, 5), top5bids = [...bids].sort((a, b) => b.price - a.price).slice(0, 5);
  asksWrap.innerHTML = top5asks.reverse().map(a => `<div class="book-row ask"><div class="book-bar-bg" style="width:${(a.qty / maxQ * 100).toFixed(0)}%"></div><span class="book-price">${fmtPrice(a.price)}</span><span class="book-qty">${a.qty.toFixed(4)}</span></div>`).join('');
  bidsWrap.innerHTML = top5bids.map(b => `<div class="book-row bid"><div class="book-bar-bg" style="width:${(b.qty / maxQ * 100).toFixed(0)}%"></div><span class="book-price">${fmtPrice(b.price)}</span><span class="book-qty">${b.qty.toFixed(4)}</span></div>`).join('');
  if(top5asks.length && top5bids.length) {
    const spread = (top5asks[0].price - top5bids[0].price).toFixed(4), pct = ((top5asks[0].price - top5bids[0].price) / top5asks[0].price * 100).toFixed(3);
    setTxt('book-spread', `Spread: ${spread} (${pct}%)`);
  }
}

function updateTradeFlow(buy, sell) {
  const total = buy + sell; if(!total) return;
  const buyPct = buy / total;
  const fb = el('flow-buy'), fs = el('flow-sell');
  if(fb) fb.style.flex = buyPct;
  if(fs) fs.style.flex = 1 - buyPct;
  setTxt('flow-buy-pct', 'Buy ' + (buyPct * 100).toFixed(0) + '%');
  setTxt('flow-sell-pct', 'Sell ' + ((1 - buyPct) * 100).toFixed(0) + '%');
}

function updateLivePrice(price) {
  state.currentPrice = price;
  el('price-big').textContent = fmtPrice(price);
  el('pnl-live-price').textContent = fmtPrice(price);
}

// ── CHART ──────────────────────────────────────────────────
function initChart() {
  const ctx = el('price-chart').getContext('2d');
  priceChart = new Chart(ctx, {
    type: 'line',
    data: {labels: [], datasets: [{label: 'Precio', data: [], borderColor: '#00d4a1', backgroundColor: 'rgba(0,212,161,0.05)', borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 3, tension: 0.2, fill: true}, {label: 'EMA20', data: [], borderColor: '#0094ff', borderWidth: 1, pointRadius: 0, borderDash: [4, 4], fill: false}, {label: 'EMA50', data: [], borderColor: '#7c5ef8', borderWidth: 1, pointRadius: 0, borderDash: [2, 4], fill: false}]},
    options: {
      responsive: true, maintainAspectRatio: false, animation: {duration: 300}, interaction: {intersect: false, mode: 'index'},
      plugins: {legend: {display: false}, tooltip: {backgroundColor: '#0c1018', borderColor: '#1a2233', borderWidth: 1, titleColor: '#5a7080', bodyColor: '#c8d8e8', callbacks: {label: ctx => `${ctx.dataset.label}: ${fmtPrice(ctx.raw)}`}}},
      scales: {
        x: {ticks: {color: '#3a4e60', font: {size: 9}, maxTicksLimit: 10}, grid: {color: 'rgba(26,34,51,.4)'}, border: {display: false}},
        y: {position: 'right', ticks: {color: '#3a4e60', font: {size: 9}, callback: v => fmtPrice(v)}, grid: {color: 'rgba(26,34,51,.4)'}, border: {display: false}}
      }
    }
  });
}

function updateChart() {
  if(!priceChart || !state.klines.length) return;
  const kl = state.klines.slice(-100);
  const labels = kl.map(k => { const d = new Date(k.time); return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`; });
  const closes = kl.map(k => k.close), allCloses = state.klines.map(k => k.close);
  const ema20arr = calcEMAArray(allCloses, 20).slice(-100), ema50arr = calcEMAArray(allCloses, 50).slice(-100);
  priceChart.data.labels = labels;
  priceChart.data.datasets[0].data = closes;
  priceChart.data.datasets[1].data = ema20arr.length === closes.length ? ema20arr : [];
  priceChart.data.datasets[2].data = ema50arr.length === closes.length ? ema50arr : [];
  priceChart.update('none');
}

// ── DATA FETCHING & WEBSOCKETS ──────────────────────────────
async function fetchKlines(sym, interval, limit = 150) {
  const url = `https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}`;
  const r = await fetch(url);
  const d = await r.json();
  return d.map(k => ({time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], closeTime: k[6], buyVolume: +k[9], sellVolume: +k[5] - +k[9]}));
}

function startWS() {
  if(state.ws) { state.ws.close(); state.ws = null; }
  const cf = MTF_MAP[state.interval];
  const streams = [`${state.symbol.toLowerCase()}@kline_${state.interval}`, `${state.symbol.toLowerCase()}@depth5@100ms`, `${state.symbol.toLowerCase()}@aggTrade`];
  if(cf && cf !== '1w') streams.push(`${state.symbol.toLowerCase()}@kline_${cf}`);
  const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams.join('/')}`);
  ws.onopen = () => { state.connected = true; updateStatus(true); };
  ws.onmessage = e => { try { const msg = JSON.parse(e.data); handleWSMsg(msg); } catch(err) {} };
  ws.onclose = () => { state.connected = false; updateStatus(false); setTimeout(() => { if(state.symbol) startWS(); }, 4000); };
  ws.onerror = () => { updateStatus(false); };
  state.ws = ws;
}

function handleWSMsg(msg) {
  if(!msg.stream) return;
  const {stream, data} = msg;
  if(stream.includes('@kline')) {
    const k = data.k;
    const c = {time: k.t, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v, isClosed: k.x, buyVolume: +k.V, sellVolume: +k.v - +k.V};
    const isMTF = !stream.includes(`@kline_${state.interval}`);
    const cf = MTF_MAP[state.interval];
    if(isMTF) {
      if(!state.mtfKlines[cf]) state.mtfKlines[cf] = [];
      const arr = state.mtfKlines[cf];
      if(c.isClosed) { arr.push(c); if(arr.length > 300) arr.shift(); } else { if(arr.length && arr[arr.length - 1].time === c.time) arr[arr.length - 1] = c; }
      return;
    }
    if(c.isClosed) { state.klines.push(c); if(state.klines.length > 400) state.klines.shift(); runAnalysis(); updateChart(); } 
    else { if(state.klines.length && state.klines[state.klines.length - 1].time === c.time) state.klines[state.klines.length - 1] = c; updateLivePrice(c.close); }
  } else if(stream.includes('@depth')) {
    state.orderBook = {bids: data.bids.map(b => ({price: +b[0], qty: +b[1]})), asks: data.asks.map(a => ({price: +a[0], qty: +a[1]}))};
    renderOrderBook();
  } else if(stream.includes('@aggTrade')) {
    const isBuy = !data.m, qty = +data.q, price = +data.p;
    if(isBuy) state.buyVolAccum += qty * price; else state.sellVolAccum += qty * price;
    const now = Date.now();
    if(now - state.lastTradeFlush > 1000) { state.lastTradeFlush = now; updateTradeFlow(state.buyVolAccum, state.sellVolAccum); state.buyVolAccum = 0; state.sellVolAccum = 0; }
  }
}

function runAnalysis() {
  const kl = state.klines; if(kl.length < 50) return;
  const closes = kl.map(k => k.close);
  const rsi = calcRSI(closes), macd = calcMACD(closes), bb = calcBB(closes), vwap = calcVWAP(kl), volume = calcVolAnalysis(kl), trend = calcTrend(closes), srLevels = calcSR(kl), atr = calcATR(kl), ema20 = calcEMA(closes, 20), ema50 = calcEMA(closes, 50), ema200 = calcEMA(closes, 200), price = closes[closes.length - 1], cf = MTF_MAP[state.interval], mtfBias = cf && state.mtfKlines[cf] ? calcMTFBias(state.mtfKlines[cf]) : null;
  if(bb && price) { const rng = bb.upper - bb.lower; bb.pct = rng > 0 ? parseFloat(((price - bb.lower) / rng).toFixed(3)) : 0.5; }
  const ind = {rsi, macd, bollinger: bb, volume, trend, currentPrice: price, atr, mtfBias};
  const sigs = generateSignals(ind);
  state.lastAnalysis = {price, rsi, macd, bb, vwap, volume, trend, srLevels, atr, ema20, ema50, ema200, sigs, mtfBias, cf};
  renderAnalysis();
}

async function connect() {
  const sym = el('custom-symbol').value.trim().toUpperCase() || 'BTCUSDT';
  const tf = document.querySelector('.tf-btn.active')?.dataset?.tf || '15m';
  state.symbol = sym; state.interval = tf; state.klines = []; state.mtfKlines = {};
  el('price-pair').textContent = sym.replace('USDT', ' / USDT').replace('BTC', 'BTC');
  el('chart-title').textContent = `${sym.replace('USDT', '/USDT')} — ${tf}`;
  el('loading').classList.add('show');
  const btn = el('connect-btn'); btn.textContent = '⏳ Conectando...'; btn.disabled = true;
  try {
    const [klines, ticker, mtfKlines] = await Promise.all([
      fetchKlines(sym, tf, 150),
      fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${sym}`).then(r => r.json()),
      (() => { const cf = MTF_MAP[tf]; return cf && cf !== '1w' ? fetchKlines(sym, cf, 200) : Promise.resolve(null); })()
    ]);
    state.klines = klines;
    if(mtfKlines && MTF_MAP[tf]) state.mtfKlines[MTF_MAP[tf]] = mtfKlines;
    updateTicker(ticker); runAnalysis(); updateChart(); startWS();
    loadHeatmap(); loadNews(sym);
  } catch(e) { alert('Error al conectar. Verifica el símbolo e inténtalo de nuevo.'); } 
  finally { el('loading').classList.remove('show'); btn.textContent = '⚡ CONECTAR'; btn.disabled = false; }
}

function updateTicker(t) {
  setTxt('stat-high', fmtPrice(+t.highPrice)); setTxt('stat-low', fmtPrice(+t.lowPrice));
  setTxt('stat-vol', fmtVol(+t.volume)); setTxt('stat-trades', fmtVol(+t.count));
  const chg = +t.priceChangePercent, chEl = el('price-change');
  if(chEl) { chEl.textContent = `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}% (24h)`; chEl.className = `price-change ${chg >= 0 ? 'pos' : 'neg'}`; }
}

function updateStatus(on) {
  const dot = el('status-dot'), txt = el('status-text');
  if(dot) dot.className = 'status-dot' + (on ? ' live' : '');
  if(txt) { txt.textContent = on ? 'LIVE' : 'OFFLINE'; txt.style.color = on ? '#00e5a0' : '#ff3d5a'; }
}

// ── COMPONENTES EXTRA (Heatmap y News) ─────────────────────
const HEAT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'AVAXUSDT', 'DOTUSDT'];
async function loadHeatmap() {
  const wrap = el('heatmap'); if(!wrap) return;
  try {
    const rows = await Promise.all(HEAT_SYMBOLS.map(s => fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${s}`).then(r => r.json())));
    wrap.innerHTML = rows.map(r => {
      const pct = +r.priceChangePercent, bg = pct > 3 ? 'rgba(0,229,160,.18)' : pct > 0 ? 'rgba(0,229,160,.08)' : pct < -3 ? 'rgba(255,61,90,.18)' : 'rgba(255,61,90,.08)';
      return `<div class="heat-cell" style="background:${bg}" data-pair="${r.symbol}"><div class="heat-name" style="color:var(--text2)">${r.symbol.replace('USDT', '')}</div><div class="heat-pct" style="color:${pct >= 0 ? '#00e5a0' : '#ff3d5a'}">${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%</div></div>`;
    }).join('');
    document.querySelectorAll('.heat-cell').forEach(c => c.addEventListener('click', () => {
      el('custom-symbol').value = c.dataset.pair;
      document.querySelectorAll('.pair-btn').forEach(b => b.classList.toggle('active', b.dataset.pair === c.dataset.pair));
      connect();
    }));
  } catch(e) { wrap.innerHTML = '<div style="font-size:9px;color:var(--text3)">Error cargando</div>'; }
}

async function loadNews(sym) {
  const wrap = el('news-list'); if(!wrap) return;
  const base = sym.replace('USDT', '').replace('BUSD', '');
  try {
    const r = await fetch(`https://min-api.cryptocompare.com/data/v2/news/?lang=ES&categories=${base},BTC,ETH&sortOrder=latest&limit=15`);
    const d = await r.json();
    if(!d.Data || !d.Data.length) throw new Error('no data');
    wrap.innerHTML = d.Data.map(n => {
      const diff = Date.now() - n.published_on * 1000, m = Math.floor(diff / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24), ago = d > 0 ? `hace ${d}d` : h > 0 ? `hace ${h}h` : `hace ${m}m`;
      const t = n.title.toLowerCase(), b = ['surges', 'rallies', 'bullish', 'gains', 'sube', 'alza', 'alcista'].filter(w => t.includes(w)).length, s = ['falls', 'crashes', 'bearish', 'baja', 'caída', 'bajista'].filter(w => t.includes(w)).length;
      const sent = b > s ? {cls: 'pos', label: 'POSITIVO'} : s > b ? {cls: 'neg', label: 'NEGATIVO'} : {cls: 'neu', label: 'NEUTRAL'};
      return `<div class="news-item" onclick="window.open('${n.url}','_blank')"><div class="news-source">${n.source_info?.name || n.source}</div><div class="news-headline">${n.title.replace(/</g, '&lt;')}</div><div class="news-meta"><span class="news-time">${ago}</span><span class="news-sentiment ${sent.cls}">${sent.label}</span></div></div>`;
    }).join('');
  } catch(e) { wrap.innerHTML = '<div style="padding:14px;color:var(--text2);font-size:10px;text-align:center">No se pudieron cargar noticias</div>'; }
}

// ── EVENTOS Y CALCULADORA ──────────────────────────────────
el('connect-btn').addEventListener('click', connect);

document.querySelectorAll('.pair-btn').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.pair-btn').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); el('custom-symbol').value = b.dataset.pair;
}));

document.querySelectorAll('.tf-btn').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tf-btn').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
}));

document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tab-btn, .tab-content').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); el('tab-' + b.dataset.tab).classList.add('active');
}));

el('custom-symbol').addEventListener('keydown', e => { if(e.key === 'Enter') connect(); });

el('pnl-calc-btn').addEventListener('click', () => {
  const entry = +el('pnl-entry').value, capital = +el('pnl-capital').value, tp = +el('pnl-tp').value, sl = +el('pnl-sl').value;
  const price = state.currentPrice || state.lastAnalysis?.price;
  if(!price) { alert('Conecta primero para obtener el precio actual.'); return; }
  if(!entry) { alert('Ingresa el precio de entrada.'); return; }
  let q = +el('pnl-qty').value;
  if(!q && capital) q = capital / entry;
  if(!q) { alert('Ingresa la cantidad o el capital invertido.'); return; }
  
  const pnlNow = (price - entry) * q, pctNow = ((price - entry) / entry) * 100, pnlTP = tp ? (tp - entry) * q : null, pnlSL = sl ? (sl - entry) * q : null, rr = tp && sl && sl !== entry ? Math.abs(tp - entry) / Math.abs(sl - entry) : null;
  const fmtPnl = v => `${v >= 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
  
  const pnlEl = el('pnl-current');
  if(pnlEl) { pnlEl.textContent = fmtPnl(pnlNow); pnlEl.style.color = pnlNow >= 0 ? '#00e5a0' : '#ff3d5a'; }
  setTxt('pnl-pct', (pctNow >= 0 ? '+' : '') + pctNow.toFixed(2) + '%'); setCol('pnl-pct', pnlNow >= 0 ? '#00e5a0' : '#ff3d5a');
  setTxt('pnl-at-tp', pnlTP != null ? fmtPnl(pnlTP) : '—'); setTxt('pnl-at-sl', pnlSL != null ? fmtPnl(pnlSL) : '—');
  setTxt('pnl-rr', rr != null ? '1:' + rr.toFixed(2) : '—'); setCol('pnl-rr', rr && rr >= 1.5 ? '#00e5a0' : rr && rr < 1 ? '#ff3d5a' : '#c8d8e8');
  el('pnl-result').classList.add('show');
});

initChart();
connect();