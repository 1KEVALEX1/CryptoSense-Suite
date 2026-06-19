// ============================================================
// CryptoSense - Popup Script
// ============================================================

const SIGNAL_LABELS = {
  strong_buy:  '🚀 COMPRA FUERTE',
  buy:         '📈 COMPRAR',
  neutral:     '⟷ NEUTRAL',
  sell:        '📉 VENDER',
  strong_sell: '🔻 VENTA FUERTE'
};

function fmtPrice(v) {
  if (!v) return '—';
  if (v >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (v >= 1)    return v.toFixed(4);
  return v.toFixed(6);
}

// ── Estado de conexión ──
chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (res) => {
  if (!res) return;
  const pill = document.getElementById('status-pill');
  if (pill) {
    pill.textContent = res.connected ? 'LIVE' : 'OFFLINE';
    pill.className = `status-pill ${res.connected ? 'connected' : 'disconnected'}`;
  }
  if (res.symbol) {
    document.getElementById('symbol-input').value = res.symbol;
    document.querySelectorAll('.pair-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.pair === res.symbol);
    });
  }
  if (res.interval) {
    document.getElementById('interval-select').value = res.interval;
  }
});

// ── Cargar último análisis ───
chrome.runtime.sendMessage({ type: 'GET_LAST_ANALYSIS' }, (data) => {
  if (!data) return;
  showSnapshot(data);
});

function showSnapshot(data) {
  const { price, change24h, indicators, signals } = data;
  const snapshot = document.getElementById('snapshot');
  if (snapshot) snapshot.style.display = 'block';

  const sigEl = document.getElementById('snap-signal');
  if (sigEl) {
    const sig = signals.overallSignal;
    sigEl.innerHTML = `<span class="signal-badge ${sig}">${SIGNAL_LABELS[sig] || sig}</span>`;
  }

  const priceEl = document.getElementById('snap-price');
  if (priceEl) priceEl.textContent = fmtPrice(price);

  const changeEl = document.getElementById('snap-change');
  if (changeEl && change24h !== null) {
    const sign = change24h >= 0 ? '+' : '';
    changeEl.textContent = `${sign}${change24h.toFixed(2)}% (24h)`;
    changeEl.style.color = change24h >= 0 ? '#00e5a0' : '#ff3d5a';
  }

  const indEl = document.getElementById('snap-indicators');
  if (indEl && indicators) {
    const { rsi, macd, trend } = indicators;
    let html = '';
    if (rsi !== null) {
      const rsiColor = rsi < 30 ? '#00e5a0' : rsi > 70 ? '#ff3d5a' : '#c8d8e8';
      html += `<div class="info-row"><span class="info-label">RSI (14)</span><span class="info-value" style="color:${rsiColor}">${rsi.toFixed(1)}</span></div>`;
    }
    if (macd) {
      const macdColor = macd.trend === 'bullish' ? '#00e5a0' : '#ff3d5a';
      html += `<div class="info-row"><span class="info-label">MACD</span><span class="info-value" style="color:${macdColor}">${macd.trend?.toUpperCase()}</span></div>`;
    }
    if (trend) {
      const tColor = trend.direction === 'bullish' ? '#00e5a0' : trend.direction === 'bearish' ? '#ff3d5a' : '#8899aa';
      html += `<div class="info-row"><span class="info-label">Tendencia</span><span class="info-value" style="color:${tColor}">${trend.direction?.toUpperCase()}</span></div>`;
    }
    html += `<div class="info-row"><span class="info-label">Señales compra</span><span class="info-value bull">${signals.buyCount}</span></div>`;
    html += `<div class="info-row"><span class="info-label">Señales venta</span><span class="info-value bear">${signals.sellCount}</span></div>`;
    indEl.innerHTML = html;
  }
}

// ── Quick pairs ───
document.querySelectorAll('.pair-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pair-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('symbol-input').value = btn.dataset.pair;
  });
});

// ── Conectar ───
document.getElementById('btn-connect').addEventListener('click', () => {
  const symbol   = document.getElementById('symbol-input').value.trim().toUpperCase() || 'BTCUSDT';
  const interval = document.getElementById('interval-select').value;

  const btn = document.getElementById('btn-connect');
  btn.textContent = '⏳ Conectando...';
  btn.disabled = true;

  chrome.runtime.sendMessage({ type: 'CONNECT', symbol, interval }, () => {
    setTimeout(() => {
      btn.textContent = '⚡ CONECTAR';
      btn.disabled = false;
      const pill = document.getElementById('status-pill');
      if (pill) {
        pill.textContent = 'LIVE';
        pill.className = 'status-pill connected';
      }
    }, 2000);
  });
});
