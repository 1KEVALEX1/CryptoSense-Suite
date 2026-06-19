(function () {
  'use strict';

  if (document.getElementById('cryptosense-panel')) return;

  // ── Estado local ──
  let panelCollapsed = false;
  let isDragging     = false;
  let dragOffset     = { x: 0, y: 0 };
  let lastAnalysis   = null;
  let lastSymbol     = 'BTCUSDT';
  let tradeFlowBuy   = 0;
  let tradeFlowSell  = 0;
  let flowTimer      = null;

  // ── Crear Panel HTML ───
  function createPanel() {
    const panel = document.createElement('div');
    panel.id = 'cryptosense-panel';
    panel.innerHTML = `
      <div class="cs-header" id="cs-drag-handle">
        <div class="cs-logo">
          <div class="cs-logo-dot"></div>
          CryptoSense
        </div>
        <div class="cs-header-controls">
          <div class="cs-status-dot" id="cs-status-dot" title="Desconectado"></div>
          <button class="cs-btn-icon" id="cs-collapse-btn" title="Colapsar">▾</button>
          <button class="cs-btn-icon" id="cs-close-btn" title="Cerrar">✕</button>
        </div>
      </div>

      <div class="cs-body" id="cs-body">

        <!-- Price Banner -->
        <div class="cs-price-banner">
          <div class="cs-pair" id="cs-pair">BTC/USDT</div>
          <div class="cs-current-price" id="cs-price">—</div>
          <div class="cs-change" id="cs-change">Conectando...</div>
        </div>

        <!-- Señal General + Confianza -->
        <div class="cs-signal-card neutral" id="cs-signal-card">
          <div class="cs-signal-label" id="cs-signal-label">ANALIZANDO</div>
          <div class="cs-signal-sub" id="cs-signal-sub">Esperando datos...</div>

          <!-- Barra de confianza v2 -->
          <div id="cs-confidence-wrap" style="margin-top:10px;display:none">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <span style="font-size:9px;color:var(--cs-text2);letter-spacing:0.08em">CONFIANZA</span>
              <span id="cs-confidence-pct" style="font-size:11px;font-weight:700;font-family:'Syne',sans-serif">—</span>
            </div>
            <div style="height:5px;background:var(--cs-border);border-radius:3px;overflow:hidden">
              <div id="cs-confidence-bar" style="height:100%;width:0%;border-radius:3px;transition:width 0.6s ease,background 0.4s ease"></div>
            </div>
            <!-- Advertencia mercado plano -->
            <div id="cs-flat-warning" style="display:none;margin-top:6px;padding:4px 8px;background:rgba(255,184,48,0.1);border-left:2px solid var(--cs-warn);border-radius:0 4px 4px 0;font-size:9px;color:var(--cs-warn)">
              ⚠ ATR bajo — mercado sin rango, señales menos fiables
            </div>
          </div>

          <div class="cs-signal-score" id="cs-signal-score"></div>
        </div>

        <!-- MTF Confirmation Panel (v2 nuevo) -->
        <div class="cs-section" id="cs-mtf-section" style="display:none">
          <div class="cs-section-header"><div class="cs-dot"></div>CONFIRMACIÓN MULTI-TF<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body" id="cs-mtf-body">
            <div style="color:var(--cs-text2);font-size:10px">Cargando TF superior...</div>
          </div>
        </div>

        <!-- Indicadores Técnicos -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>INDICADORES<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body">

            <!-- RSI -->
            <div>
              <div class="cs-indicator-row">
                <span class="cs-ind-name">RSI Wilder (14)</span>
                <div style="display:flex;align-items:center">
                  <span class="cs-ind-value" id="cs-rsi">—</span>
                  <span class="cs-ind-badge neutral" id="cs-rsi-badge">—</span>
                </div>
              </div>
              <div class="cs-rsi-bar">
                <div class="cs-rsi-fill" id="cs-rsi-fill" style="width:0%;background:#5a7080"></div>
              </div>
              <div class="cs-rsi-zones"><span>Sobreventa 30</span><span>50</span><span>70 Sobrecompra</span></div>
            </div>

            <!-- MACD -->
            <div class="cs-indicator-row">
              <span class="cs-ind-name">MACD</span>
              <div style="display:flex;align-items:center">
                <span class="cs-ind-value" id="cs-macd">—</span>
                <span class="cs-ind-badge neutral" id="cs-macd-badge">—</span>
              </div>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">└ Histograma</span>
              <span class="cs-ind-value" id="cs-macd-hist">—</span>
            </div>

            <!-- Bollinger Bands -->
            <div class="cs-indicator-row">
              <span class="cs-ind-name">BB Superior</span>
              <span class="cs-ind-value" id="cs-bb-upper">—</span>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">BB Media</span>
              <span class="cs-ind-value" id="cs-bb-mid">—</span>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">BB Inferior</span>
              <span class="cs-ind-value" id="cs-bb-lower">—</span>
            </div>

            <!-- EMAs -->
            <div class="cs-indicator-row">
              <span class="cs-ind-name">EMA 20</span>
              <span class="cs-ind-value" id="cs-ema20">—</span>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">EMA 50</span>
              <span class="cs-ind-value" id="cs-ema50">—</span>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">EMA 200</span>
              <span class="cs-ind-value" id="cs-ema200">—</span>
            </div>

            <!-- VWAP -->
            <div class="cs-indicator-row">
              <span class="cs-ind-name">VWAP</span>
              <span class="cs-ind-value" id="cs-vwap">—</span>
            </div>

            <!-- ATR (v2 nuevo) -->
            <div class="cs-indicator-row">
              <span class="cs-ind-name">ATR (14)</span>
              <div style="display:flex;align-items:center">
                <span class="cs-ind-value" id="cs-atr">—</span>
                <span class="cs-ind-badge neutral" id="cs-atr-badge">—</span>
              </div>
            </div>

          </div>
        </div>

        <!-- Scoring Breakdown (v2 nuevo) -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>DESGLOSE DE SCORING<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body" id="cs-score-breakdown">
            <div style="color:var(--cs-text2);font-size:10px">Esperando análisis...</div>
          </div>
        </div>

        <!-- Tendencia -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>TENDENCIA<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body" id="cs-trend-body">
            <div style="color:var(--cs-text2);font-size:10px">Cargando tendencia...</div>
          </div>
        </div>

        <!-- Volumen -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>VOLUMEN<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body">
            <div class="cs-indicator-row">
              <span class="cs-ind-name">Vol actual / avg</span>
              <span class="cs-ind-value" id="cs-vol-ratio">—</span>
            </div>
            <div class="cs-indicator-row">
              <span class="cs-ind-name">Presión</span>
              <span class="cs-ind-value" id="cs-vol-pressure">—</span>
            </div>
            <div style="margin-top:4px">
              <div class="cs-vol-label">
                <span style="color:var(--cs-bull)" id="cs-vol-buy-pct">Compra —%</span>
                <span style="color:var(--cs-bear)" id="cs-vol-sell-pct">Venta —%</span>
              </div>
              <div class="cs-vol-split">
                <div class="cs-vol-buy" id="cs-vol-buy-bar" style="width:50%"></div>
                <div class="cs-vol-sell" id="cs-vol-sell-bar"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Flujo en tiempo real -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>FLUJO EN TIEMPO REAL<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body">
            <div class="cs-flow-labels">
              <span style="color:var(--cs-bull)" id="cs-flow-buy-pct">Compras —%</span>
              <span style="color:var(--cs-bear)" id="cs-flow-sell-pct">Ventas —%</span>
            </div>
            <div class="cs-flow-bar">
              <div class="cs-flow-buy" id="cs-flow-buy" style="flex:1"></div>
              <div class="cs-flow-sell" id="cs-flow-sell" style="flex:1"></div>
            </div>
          </div>
        </div>

        <!-- Soportes y Resistencias -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>SOPORTES & RESISTENCIAS<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body" id="cs-sr-body">
            <div style="color:var(--cs-text2);font-size:10px">Calculando niveles...</div>
          </div>
        </div>

        <!-- Order Book -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>ORDER BOOK (Top 5)<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body">
            <div id="cs-book-asks"></div>
            <div style="text-align:center;padding:3px 0;border-top:1px solid var(--cs-border);border-bottom:1px solid var(--cs-border);margin:4px 0;font-size:9px;color:var(--cs-text2)">
              SPREAD: <span id="cs-spread">—</span>
            </div>
            <div id="cs-book-bids"></div>
          </div>
        </div>

        <!-- Señales Activas -->
        <div class="cs-section">
          <div class="cs-section-header"><div class="cs-dot"></div>SEÑALES ACTIVAS<span class="cs-chevron">▾</span></div>
          <div class="cs-section-body" id="cs-signals-body">
            <div style="color:var(--cs-text2);font-size:10px">Sin señales aún...</div>
          </div>
        </div>

      </div><!-- /cs-body -->

      <div class="cs-footer">
        <div class="cs-interval-selector" id="cs-tf-selector">
          <button class="cs-tf-btn" data-tf="1m">1m</button>
          <button class="cs-tf-btn" data-tf="5m">5m</button>
          <button class="cs-tf-btn active" data-tf="15m">15m</button>
          <button class="cs-tf-btn" data-tf="1h">1h</button>
          <button class="cs-tf-btn" data-tf="4h">4h</button>
          <button class="cs-tf-btn" data-tf="1d">1D</button>
        </div>
        <span id="cs-timestamp" style="font-size:8px;color:var(--cs-text2)">—</span>
      </div>
    `;

    document.body.appendChild(panel);
    initEventListeners(panel);
    return panel;
  }

  // ── Event Listeners ──
  function initEventListeners(panel) {
    const handle = document.getElementById('cs-drag-handle');
    handle.addEventListener('mousedown', onDragStart);
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);

    document.getElementById('cs-collapse-btn').addEventListener('click', () => {
      panelCollapsed = !panelCollapsed;
      panel.classList.toggle('collapsed', panelCollapsed);
      document.getElementById('cs-collapse-btn').textContent = panelCollapsed ? '▸' : '▾';
    });

    document.getElementById('cs-close-btn').addEventListener('click', () => panel.remove());

    panel.querySelectorAll('.cs-section-header').forEach(header => {
      header.addEventListener('click', () => {
        const section = header.closest('.cs-section');
        if (section) section.classList.toggle('cs-collapsed');
      });
    });

    document.getElementById('cs-tf-selector').addEventListener('click', (e) => {
      if (!e.target.classList.contains('cs-tf-btn')) return;
      document.querySelectorAll('.cs-tf-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      chrome.runtime.sendMessage({ type: 'CONNECT', symbol: lastSymbol, interval: e.target.dataset.tf });
    });
  }

  // ── Drag ───
  function onDragStart(e) {
    if (e.target.classList.contains('cs-btn-icon')) return;
    isDragging = true;
    const panel = document.getElementById('cryptosense-panel');
    const rect  = panel.getBoundingClientRect();
    dragOffset  = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    panel.style.transition = 'none';
  }

  function onDragMove(e) {
    if (!isDragging) return;
    const panel = document.getElementById('cryptosense-panel');
    if (!panel) return;
    panel.style.right = 'auto';
    panel.style.left  = `${Math.max(0, e.clientX - dragOffset.x)}px`;
    panel.style.top   = `${Math.max(0, e.clientY - dragOffset.y)}px`;
  }

  function onDragEnd() {
    isDragging = false;
    const panel = document.getElementById('cryptosense-panel');
    if (panel) panel.style.transition = 'all 0.3s ease';
  }

  // ── Helpers de formato ───
  function fmtPrice(v) {
    if (v === null || v === undefined) return '—';
    if (v >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (v >= 1)    return v.toFixed(4);
    return v.toFixed(6);
  }

  function fmtVolume(v) {
    if (v >= 1e9) return `${(v/1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v/1e6).toFixed(2)}M`;
    if (v >= 1e3) return `${(v/1e3).toFixed(2)}K`;
    return v.toFixed(2);
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function colorByPrice(id, levelPrice, currentPrice) {
    const el = document.getElementById(id);
    if (!el || !levelPrice || !currentPrice) return;
    el.style.color = currentPrice > levelPrice ? 'var(--cs-bull)' : 'var(--cs-bear)';
  }

  const SIGNAL_LABELS = {
    strong_buy:  '🚀 COMPRA FUERTE',
    buy:         '📈 COMPRAR',
    neutral:     '⟷ NEUTRAL',
    sell:        '📉 VENDER',
    strong_sell: '🔻 VENTA FUERTE'
  };

  const SIGNAL_SUBS = {
    strong_buy:  'Alta confluencia alcista',
    buy:         'Sesgo alcista moderado',
    neutral:     'Sin dirección clara',
    sell:        'Sesgo bajista moderado',
    strong_sell: 'Alta confluencia bajista'
  };

  // ── Actualizar Panel Principal ──
  function updatePanel(data) {
    if (!data) return;
    lastSymbol   = data.symbol;
    lastAnalysis = data;

    const { symbol, price, change24h, indicators, signals } = data;
    const { rsi, macd, bollinger, vwap, ema, volume, trend, srLevels, atr, atrPct, mtfBias } = indicators;

    // Par y precio
    setText('cs-pair', symbol.replace('USDT', '/USDT'));
    const priceEl = document.getElementById('cs-price');
    if (priceEl) {
      priceEl.textContent = fmtPrice(price);
      priceEl.classList.add('cs-price-flash');
      setTimeout(() => priceEl.classList.remove('cs-price-flash'), 300);
    }

    if (change24h !== null) {
      const changeEl = document.getElementById('cs-change');
      if (changeEl) {
        const sign = change24h >= 0 ? '+' : '';
        changeEl.textContent = `${sign}${change24h.toFixed(2)}% (24h)`;
        changeEl.className = `cs-change ${change24h >= 0 ? 'positive' : 'negative'}`;
      }
    }

    // ── Signal Card ───
    const sig  = signals.overallSignal;
    const card = document.getElementById('cs-signal-card');
    if (card) {
      card.className = `cs-signal-card ${sig}`;
      setText('cs-signal-label', SIGNAL_LABELS[sig] || sig);
      setText('cs-signal-sub', SIGNAL_SUBS[sig] || '');

      // Score dots (compatibilidad v1)
      const scoreEl = document.getElementById('cs-signal-score');
      if (scoreEl) {
        const total = 5;
        let html = '';
        for (let i = 0; i < total; i++) {
          let cls = '';
          if (i < signals.buyCount) cls = 'bull';
          else if (total - 1 - i < signals.sellCount) cls = 'bear';
          html += `<div class="cs-score-dot ${cls}"></div>`;
        }
        scoreEl.innerHTML = html;
      }
    }

    // ── Barra de Confianza ───
    const confWrap = document.getElementById('cs-confidence-wrap');
    if (confWrap && signals.confidenceScore !== undefined) {
      confWrap.style.display = 'block';
      const pct   = signals.confidenceScore;
      const isBull = signals.direction === 'bull';
      const barColor = pct >= 60
        ? (isBull ? 'var(--cs-bull)' : 'var(--cs-bear)')
        : pct >= 30
          ? 'var(--cs-accent2)'
          : 'var(--cs-text2)';

      const confPctEl = document.getElementById('cs-confidence-pct');
      const confBarEl = document.getElementById('cs-confidence-bar');
      if (confPctEl) {
        confPctEl.textContent = `${pct}%`;
        confPctEl.style.color = barColor;
      }
      if (confBarEl) {
        confBarEl.style.width      = `${pct}%`;
        confBarEl.style.background = barColor;
      }

      const flatWarn = document.getElementById('cs-flat-warning');
      if (flatWarn) {
        flatWarn.style.display = signals.marketIsFlat ? 'block' : 'none';
      }
    }

    // ── Panel MTF (v2) ─────
    const mtfSection = document.getElementById('cs-mtf-section');
    const mtfBody    = document.getElementById('cs-mtf-body');
    if (mtfBias && mtfSection && mtfBody) {
      mtfSection.style.display = 'block';
      const biasColor = mtfBias.bias === 'bullish' ? 'var(--cs-bull)'
                      : mtfBias.bias === 'bearish' ? 'var(--cs-bear)'
                      : 'var(--cs-neutral)';
      const biasEmoji = mtfBias.bias === 'bullish' ? '↗' : mtfBias.bias === 'bearish' ? '↘' : '→';
      const biasLabel = mtfBias.bias.toUpperCase();

      // Alineación TF principal vs superior
      const mainSig  = sig.includes('buy') ? 'bull' : sig.includes('sell') ? 'bear' : 'neutral';
      const mtfSig   = mtfBias.bias === 'bullish' ? 'bull' : mtfBias.bias === 'bearish' ? 'bear' : 'neutral';
      const aligned  = mainSig === mtfSig && mainSig !== 'neutral';
      const alignMsg = aligned
        ? `<span style="color:var(--cs-bull);font-size:9px">✓ TFs alineados — mayor confianza</span>`
        : mainSig !== 'neutral' && mtfSig !== 'neutral' && mainSig !== mtfSig
          ? `<span style="color:var(--cs-warn);font-size:9px">⚠ Conflicto de TFs — cuidado</span>`
          : '';

      mtfBody.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="color:var(--cs-text2);font-size:10px">TF ${mtfBias.timeframe}</span>
          <span style="color:${biasColor};font-family:'Syne',sans-serif;font-weight:700;font-size:12px">${biasEmoji} ${biasLabel}</span>
        </div>
        <div class="cs-indicator-row">
          <span class="cs-ind-name">RSI ${mtfBias.timeframe}</span>
          <span class="cs-ind-value" style="color:${mtfBias.rsi < 35 ? 'var(--cs-bull)' : mtfBias.rsi > 65 ? 'var(--cs-bear)' : 'var(--cs-text)'}">${mtfBias.rsi ?? '—'}</span>
        </div>
        <div class="cs-indicator-row">
          <span class="cs-ind-name">MACD ${mtfBias.timeframe}</span>
          <span class="cs-ind-value" style="color:${mtfBias.macdTrend === 'bullish' ? 'var(--cs-bull)' : 'var(--cs-bear)'}">${mtfBias.macdTrend ? mtfBias.macdTrend.toUpperCase() : '—'}</span>
        </div>
        <div class="cs-indicator-row">
          <span class="cs-ind-name">Precio vs EMA20</span>
          <span class="cs-ind-value" style="color:${mtfBias.emaBias === 'above' ? 'var(--cs-bull)' : 'var(--cs-bear)'}">${mtfBias.emaBias === 'above' ? 'ENCIMA ↑' : mtfBias.emaBias === 'below' ? 'DEBAJO ↓' : '—'}</span>
        </div>
        ${alignMsg ? `<div style="margin-top:6px;padding:4px 6px;background:rgba(30,37,48,0.6);border-radius:4px">${alignMsg}</div>` : ''}
      `;
    }

    // ── RSI ───
    if (rsi !== null) {
      setText('cs-rsi', rsi.toFixed(1));
      const rsiEl = document.getElementById('cs-rsi-fill');
      if (rsiEl) {
        rsiEl.style.width      = `${rsi}%`;
        rsiEl.style.background = rsi < 30 ? 'var(--cs-bull)' : rsi > 70 ? 'var(--cs-bear)' : 'var(--cs-accent2)';
      }
      const badge = document.getElementById('cs-rsi-badge');
      if (badge) {
        if      (rsi < 25) { badge.textContent = 'EXTREMO ↓'; badge.className = 'cs-ind-badge bull'; }
        else if (rsi < 35) { badge.textContent = 'SOBREVENTA'; badge.className = 'cs-ind-badge bull'; }
        else if (rsi > 75) { badge.textContent = 'EXTREMO ↑'; badge.className = 'cs-ind-badge bear'; }
        else if (rsi > 65) { badge.textContent = 'SOBRECOMPRA'; badge.className = 'cs-ind-badge bear'; }
        else if (rsi < 45) { badge.textContent = 'BAJO'; badge.className = 'cs-ind-badge bull'; }
        else if (rsi > 55) { badge.textContent = 'ALTO'; badge.className = 'cs-ind-badge bear'; }
        else               { badge.textContent = 'NEUTRO'; badge.className = 'cs-ind-badge neutral'; }
      }
    }

    // ── MACD ───
    if (macd) {
      setText('cs-macd', macd.macd.toFixed(4));
      const histEl = document.getElementById('cs-macd-hist');
      if (histEl) {
        histEl.textContent  = macd.histogram.toFixed(4);
        histEl.style.color  = macd.histogram > 0 ? 'var(--cs-bull)' : 'var(--cs-bear)';
      }
      const badge = document.getElementById('cs-macd-badge');
      if (badge) {
        if      (macd.crossover === 'bullish_cross') { badge.textContent = 'CRUCE ↑'; badge.className = 'cs-ind-badge bull'; }
        else if (macd.crossover === 'bearish_cross') { badge.textContent = 'CRUCE ↓'; badge.className = 'cs-ind-badge bear'; }
        else { badge.textContent = macd.trend === 'bullish' ? 'ALCISTA' : 'BAJISTA'; badge.className = `cs-ind-badge ${macd.trend === 'bullish' ? 'bull' : 'bear'}`; }
      }
    }

    // ── Bollinger Bands ───
    if (bollinger) {
      setText('cs-bb-upper', fmtPrice(bollinger.upper));
      setText('cs-bb-mid',   fmtPrice(bollinger.middle));
      setText('cs-bb-lower', fmtPrice(bollinger.lower));
    }

    // ── EMAs ───
    if (ema) {
      setText('cs-ema20',  fmtPrice(ema.ema20));
      setText('cs-ema50',  fmtPrice(ema.ema50));
      setText('cs-ema200', fmtPrice(ema.ema200));
      colorByPrice('cs-ema20',  ema.ema20,  price);
      colorByPrice('cs-ema50',  ema.ema50,  price);
      colorByPrice('cs-ema200', ema.ema200, price);
    }

    // ── VWAP ───
    if (vwap) {
      setText('cs-vwap', fmtPrice(vwap));
      colorByPrice('cs-vwap', vwap, price);
    }

    // ── ATR (v2) ───
    if (atr !== undefined && atr !== null) {
      setText('cs-atr', fmtPrice(atr));
      const atrBadge = document.getElementById('cs-atr-badge');
      if (atrBadge && atrPct !== null) {
        const pctVal = atrPct;
        if (pctVal < 0.3) {
          atrBadge.textContent = 'PLANO';
          atrBadge.className   = 'cs-ind-badge neutral';
        } else if (pctVal < 0.8) {
          atrBadge.textContent = 'NORMAL';
          atrBadge.className   = 'cs-ind-badge neutral';
        } else if (pctVal < 2) {
          atrBadge.textContent = 'VOLÁTIL';
          atrBadge.className   = 'cs-ind-badge bull';
        } else {
          atrBadge.textContent = 'MUY VOLÁTIL';
          atrBadge.className   = 'cs-ind-badge bear';
        }
      }
    }

    // ── Desglose de Scoring (v2) ───
    const scoreBreakdown = document.getElementById('cs-score-breakdown');
    if (scoreBreakdown && signals.componentScores) {
      const cs = signals.componentScores;
      const rows = [
        { label: 'RSI Wilder',  key: 'rsi',    max: 28 },
        { label: 'MACD',        key: 'macd',   max: 22 },
        { label: 'Tendencia',   key: 'trend',  max: 20 },
        { label: 'Bollinger',   key: 'bb',     max: 15 },
        { label: 'Volumen',     key: 'volume', max: 10 },
        { label: 'Multi-TF',   key: 'mtf',    max:  5 },
      ];

      scoreBreakdown.innerHTML = rows.map(r => {
        const val      = cs[r.key] || 0;
        const barPct   = Math.min(100, Math.abs(val) / r.max * 100);
        const isBull   = val > 0;
        const isNeutral = val === 0;
        const barColor = isNeutral ? 'var(--cs-text2)' : isBull ? 'var(--cs-bull)' : 'var(--cs-bear)';
        const sign     = val > 0 ? '+' : '';
        return `
          <div style="margin-bottom:6px">
            <div style="display:flex;justify-content:space-between;margin-bottom:3px">
              <span style="color:var(--cs-text2);font-size:9px">${r.label}</span>
              <span style="font-size:9px;font-weight:700;color:${barColor}">${sign}${val.toFixed(1)} / ${r.max}</span>
            </div>
            <div style="height:3px;background:var(--cs-border);border-radius:2px;overflow:hidden">
              <div style="height:100%;width:${barPct}%;background:${barColor};border-radius:2px;transition:width 0.5s ease"></div>
            </div>
          </div>`;
      }).join('');

      const total      = signals.weightedScore || 0;
      const totalColor = total > 0 ? 'var(--cs-bull)' : total < 0 ? 'var(--cs-bear)' : 'var(--cs-neutral)';
      scoreBreakdown.innerHTML += `
        <div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--cs-border);display:flex;justify-content:space-between;align-items:center">
          <span style="color:var(--cs-text2);font-size:9px;letter-spacing:0.08em">SCORE TOTAL</span>
          <span style="font-family:'Syne',sans-serif;font-weight:700;font-size:12px;color:${totalColor}">${total > 0 ? '+' : ''}${total.toFixed(1)}</span>
        </div>`;
    }

    // ── Tendencia ───
    if (trend) {
      const trendBody = document.getElementById('cs-trend-body');
      if (trendBody) {
        const dir   = trend.direction;
        const color = dir === 'bullish' ? 'var(--cs-bull)' : dir === 'bearish' ? 'var(--cs-bear)' : 'var(--cs-neutral)';
        const emoji = dir === 'bullish' ? '↗' : dir === 'bearish' ? '↘' : '→';
        let html    = `<div style="color:${color};font-family:'Syne',sans-serif;font-weight:700;font-size:13px;margin-bottom:6px">${emoji} ${dir.toUpperCase()}</div>`;
        if (trend.signals) {
          trend.signals.forEach(s => {
            const isPositive = s.includes('✓');
            html += `<div style="color:${isPositive ? 'var(--cs-bull)' : 'var(--cs-text2)'};font-size:9px;padding:2px 0">${s}</div>`;
          });
        }
        trendBody.innerHTML = html;
      }
    }

    // ── Volumen ───
    if (volume) {
      const volRatioEl = document.getElementById('cs-vol-ratio');
      if (volRatioEl) {
        volRatioEl.textContent = `${fmtVolume(volume.current)} / ${volume.ratio.toFixed(2)}x avg`;
        volRatioEl.style.color = volume.isSpike ? 'var(--cs-warn)' : 'var(--cs-text)';
      }

      const pressureMap = {
        buying_pressure:  { label: 'PRESIÓN COMPRADORA', color: 'var(--cs-bull)' },
        selling_pressure: { label: 'PRESIÓN VENDEDORA',  color: 'var(--cs-bear)' },
        neutral:          { label: 'NEUTRAL',             color: 'var(--cs-neutral)' }
      };
      const press  = pressureMap[volume.trend] || pressureMap.neutral;
      const pressEl = document.getElementById('cs-vol-pressure');
      if (pressEl) { pressEl.textContent = press.label; pressEl.style.color = press.color; }

      const buyPct  = (volume.buyRatio * 100).toFixed(1);
      const sellPct = (volume.sellRatio * 100).toFixed(1);
      setText('cs-vol-buy-pct',  `Compra ${buyPct}%`);
      setText('cs-vol-sell-pct', `Venta ${sellPct}%`);
      const buyBar = document.getElementById('cs-vol-buy-bar');
      if (buyBar) buyBar.style.width = `${buyPct}%`;
    }

    // ── Soportes y Resistencias ──
    if (srLevels && srLevels.length > 0) {
      const srBody = document.getElementById('cs-sr-body');
      if (srBody) {
        const sorted = [...srLevels].sort((a, b) => b.price - a.price);
        srBody.innerHTML = sorted.map(level => {
          const pips   = [1, 2, 3].map(i =>
            `<div class="cs-sr-pip ${i <= level.strength ? 'active' : ''}"></div>`
          ).join('');
          const dist   = price ? ((level.price - price) / price * 100).toFixed(2) : null;
          const distStr = dist ? ` (${dist > 0 ? '+' : ''}${dist}%)` : '';
          return `
            <div class="cs-sr-item ${level.type}">
              <span class="cs-sr-label">${level.type === 'support' ? 'SUP' : 'RES'}</span>
              <span class="cs-sr-price">${fmtPrice(level.price)}<span style="color:var(--cs-text2);font-size:9px">${distStr}</span></span>
              <div class="cs-sr-strength">${pips}</div>
            </div>`;
        }).join('');
      }
    }

    // ── Señales activas ───
    const sigBody = document.getElementById('cs-signals-body');
    if (sigBody && signals.signals) {
      if (signals.signals.length === 0) {
        sigBody.innerHTML = '<div style="color:var(--cs-text2);font-size:10px">Sin confluencias detectadas</div>';
      } else {
        sigBody.innerHTML = signals.signals.map(s => `
          <div class="cs-signal-item">
            <span class="cs-signal-icon">${s.icon}</span>
            <span class="cs-signal-text">${s.reason}</span>
            <span class="cs-signal-type ${s.type}">${s.type.toUpperCase()}</span>
          </div>
        `).join('');
      }
    }

    const ts = new Date(data.timestamp);
    setText('cs-timestamp',
      `${ts.getHours().toString().padStart(2,'0')}:${ts.getMinutes().toString().padStart(2,'0')}:${ts.getSeconds().toString().padStart(2,'0')}`
    );
  }

  // ── Order Book ────
  function updateOrderBook(data) {
    const { bids, asks } = data;
    const asksEl = document.getElementById('cs-book-asks');
    const bidsEl = document.getElementById('cs-book-bids');
    if (!asksEl || !bidsEl) return;

    const maxAskQty = Math.max(...asks.map(a => a.qty));
    const maxBidQty = Math.max(...bids.map(b => b.qty));

    const sortedAsks = [...asks].sort((a, b) => a.price - b.price);
    asksEl.innerHTML = sortedAsks.slice(0, 5).reverse().map(a => {
      const barW = (a.qty / maxAskQty * 100).toFixed(0);
      return `<div class="cs-book-row ask">
        <div class="cs-book-bar" style="width:${barW}%"></div>
        <span class="cs-book-price">${fmtPrice(a.price)}</span>
        <span class="cs-book-qty">${fmtVolume(a.qty)}</span>
      </div>`;
    }).join('');

    if (asks.length && bids.length) {
      const bestAsk = Math.min(...asks.map(a => a.price));
      const bestBid = Math.max(...bids.map(b => b.price));
      const spread  = ((bestAsk - bestBid) / bestBid * 100).toFixed(3);
      setText('cs-spread', `${spread}%`);
    }

    const sortedBids = [...bids].sort((a, b) => b.price - a.price);
    bidsEl.innerHTML = sortedBids.slice(0, 5).map(b => {
      const barW = (b.qty / maxBidQty * 100).toFixed(0);
      return `<div class="cs-book-row bid">
        <div class="cs-book-bar" style="width:${barW}%"></div>
        <span class="cs-book-price">${fmtPrice(b.price)}</span>
        <span class="cs-book-qty">${fmtVolume(b.qty)}</span>
      </div>`;
    }).join('');
  }

  // ── Trade Flow ────
  function updateTradeFlow(buyVol, sellVol) {
    tradeFlowBuy  += buyVol;
    tradeFlowSell += sellVol;
    const total    = tradeFlowBuy + tradeFlowSell;
    if (total === 0) return;

    const buyPct  = (tradeFlowBuy  / total * 100).toFixed(1);
    const sellPct = (tradeFlowSell / total * 100).toFixed(1);
    setText('cs-flow-buy-pct',  `Compras ${buyPct}%`);
    setText('cs-flow-sell-pct', `Ventas ${sellPct}%`);

    const buyEl  = document.getElementById('cs-flow-buy');
    const sellEl = document.getElementById('cs-flow-sell');
    if (buyEl)  buyEl.style.flex  = buyVol.toString();
    if (sellEl) sellEl.style.flex = sellVol.toString();

    clearTimeout(flowTimer);
    flowTimer = setTimeout(() => { tradeFlowBuy = 0; tradeFlowSell = 0; }, 60000);
  }

  // ── Escuchar mensajes del background ──
  chrome.runtime.onMessage.addListener((msg) => {
    switch (msg.type) {
      case 'ANALYSIS_UPDATE':
        updatePanel(msg);
        break;
      case 'PRICE_UPDATE': {
        const priceEl = document.getElementById('cs-price');
        if (priceEl) {
          priceEl.textContent = fmtPrice(msg.price);
          priceEl.classList.add('cs-price-flash');
          setTimeout(() => priceEl.classList.remove('cs-price-flash'), 300);
        }
        break;
      }
      case 'ORDER_BOOK':
        updateOrderBook(msg.data);
        break;
      case 'TRADE_FLOW':
        updateTradeFlow(msg.buyVol, msg.sellVol);
        break;
      case 'CONNECTION_STATUS': {
        const dot = document.getElementById('cs-status-dot');
        if (dot) {
          dot.className = `cs-status-dot ${msg.status}`;
          dot.title     = msg.status === 'connected' ? 'Conectado a Binance' : 'Desconectado';
        }
        break;
      }
    }
  });

  // ── Init ───
  function init() {
    createPanel();
    chrome.runtime.sendMessage({ type: 'GET_LAST_ANALYSIS' }, (data) => {
      if (data) updatePanel(data);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 1500);
  }

})();
