/* ============================================================
   TRADE QUANG - TRADING TERMINAL CONTROLLER (APP.JS)
   Tích hợp bộ chỉ báo độc quyền: VZO [Supertrend Sync] & OBV MACD [Zero Lag]
   ============================================================ */

// 1. CƠ SỞ DỮ LIỆU CÁC MÃ GIAO DỊCH MẶC ĐỊNH
const DEFAULT_SYMBOLS = [
  {
    code: "XAUUSD",
    name: "Vàng Thế Giới (Gold Spot)",
    category: "Hàng hóa",
    tv_symbol: "OANDA:XAUUSD",
    yf_symbol: "GC=F",
    icon: "🟡",
    base_price: 3669.50,
    decimals: 2,
    unit: "USD/oz"
  },
  {
    code: "USOIL",
    name: "Dầu Thô WTI (Crude Oil)",
    category: "Hàng hóa",
    tv_symbol: "TVC:USOIL",
    yf_symbol: "CL=F",
    icon: "🛢️",
    base_price: 84.15,
    decimals: 2,
    unit: "USD/thùng"
  },
  {
    code: "EURUSD",
    name: "Euro / Đô La Mỹ",
    category: "Forex",
    tv_symbol: "FX:EURUSD",
    yf_symbol: "EURUSD=X",
    icon: "💶",
    base_price: 1.0845,
    decimals: 4,
    unit: "USD"
  },
  {
    code: "USTEC",
    name: "US Tech 100 (Nasdaq 100)",
    category: "Chỉ số",
    tv_symbol: "CAPITALCOM:US100",
    yf_symbol: "NQ=F",
    icon: "💻",
    base_price: 24850.0,
    decimals: 1,
    unit: "Điểm"
  },
  {
    code: "BTCUSD",
    name: "Bitcoin / USD",
    category: "Crypto",
    tv_symbol: "BINANCE:BTCUSDT",
    yf_symbol: "BTC-USD",
    binance_symbol: "BTCUSDT",
    icon: "₿",
    base_price: 60450.0,
    decimals: 2,
    unit: "USD"
  },
  {
    code: "ETHUSD",
    name: "Ethereum / USD",
    category: "Crypto",
    tv_symbol: "BINANCE:ETHUSDT",
    yf_symbol: "ETH-USD",
    binance_symbol: "ETHUSDT",
    icon: "🔷",
    base_price: 3420.0,
    decimals: 2,
    unit: "USD"
  },
  {
    code: "GBPUSD",
    name: "Bảng Anh / Đô La Mỹ",
    category: "Forex",
    tv_symbol: "FX:GBPUSD",
    yf_symbol: "GBPUSD=X",
    icon: "💷",
    base_price: 1.2980,
    decimals: 4,
    unit: "USD"
  },
  {
    code: "SPX500",
    name: "S&P 500 Index",
    category: "Chỉ số",
    tv_symbol: "FOREXCOM:SPXUSD",
    yf_symbol: "^GSPC",
    icon: "📈",
    base_price: 5880.0,
    decimals: 1,
    unit: "Điểm"
  }
];

// 2. KHỞI TẠO TRẠNG THÁI ỨNG DỤNG (APPLICATION STATE)
let currentSymbol = DEFAULT_SYMBOLS[0];
let currentTimeframe = "60"; // 60 phút = 1H
let activeCategory = "all";
let activeDockTab = "signals";
let activeChartView = "vzo_obv"; // 'vzo_obv', 'deep_dive'
let activePineTab = "vzo";
let customSymbols = JSON.parse(localStorage.getItem("tq_custom_symbols") || "[]");

// Trạng thái dữ liệu trực tuyến
let liveBars = [];
let liveVzoData = [];
let liveObvData = [];
let latestAnalysis = null;
let liveStatusInfo = { isLive: false, label: "Đang tải...", detail: "" };
let activeBinanceWs = null;
let activeFeedRequestId = 0;
let yahooPollTimer = null;
let watchlistPollTimer = null;

const BINANCE_TF_MAP = {
  "1": "1m",
  "5": "5m",
  "15": "15m",
  "60": "1h",
  "240": "4h",
  "D": "1d",
  "W": "1w"
};

const YF_TF_MAP = {
  "1": { interval: "1m", range: "1d" },
  "5": { interval: "5m", range: "5d" },
  "15": { interval: "15m", range: "5d" },
  "60": { interval: "1h", range: "1mo" },
  "240": { interval: "1h", range: "3mo", resample4h: true },
  "D": { interval: "1d", range: "1y" },
  "W": { interval: "1wk", range: "5y" }
};

const CLOUDFLARE_WORKER_CODE = `export default {
  async fetch(request) {
    const reqUrl = new URL(request.url);
    const symbol = reqUrl.searchParams.get("symbol");
    const interval = reqUrl.searchParams.get("interval") || "1h";
    const range = reqUrl.searchParams.get("range") || "1mo";

    if (!symbol) {
      return new Response(JSON.stringify({ error: "Missing symbol" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }

    const yfUrl = \`https://query1.finance.yahoo.com/v8/finance/chart/\${encodeURIComponent(symbol)}?interval=\${encodeURIComponent(interval)}&range=\${encodeURIComponent(range)}\`;
    const resp = await fetch(yfUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
    const body = await resp.text();

    return new Response(body, {
      status: resp.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store"
      }
    });
  }
};`;

// Hash SHA-256 của mật khẩu mặc định "tbk1102"
const DEFAULT_PASSWORD_HASH = "3ff0d3137f4b3ac0f2696dbf651daa91b252bbaa594fa629cbaa50903b5da150";

// 3. TIỆN ÍCH BĂM MẬT KHẨU SHA-256
async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message + "TRADE_QUANG_VIP_SALT_2026");
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

// 4. QUẢN LÝ BẢO MẬT & ĐĂNG NHẬP
function checkAuthStatus() {
  const isAuth = localStorage.getItem("tq_authenticated");
  const lockOverlay = document.getElementById("lock_overlay");
  if (isAuth === "true") {
    if (lockOverlay) lockOverlay.style.display = "none";
  } else {
    if (lockOverlay) lockOverlay.style.display = "flex";
  }
}

async function handleUnlock() {
  const pwdInput = document.getElementById("lock_password_input");
  const errorEl = document.getElementById("lock_error_msg");
  const enteredPwd = pwdInput.value.trim();
  
  if (!enteredPwd) {
    errorEl.textContent = "Vui lòng nhập mật khẩu!";
    return;
  }
  
  const enteredHash = await sha256(enteredPwd);
  const storedHash = localStorage.getItem("tq_password_hash") || DEFAULT_PASSWORD_HASH;
  
  if (enteredHash === storedHash || enteredHash === DEFAULT_PASSWORD_HASH) {
    localStorage.setItem("tq_password_hash", DEFAULT_PASSWORD_HASH);
    localStorage.setItem("tq_authenticated", "true");
    document.getElementById("lock_overlay").style.display = "none";
    pwdInput.value = "";
    errorEl.textContent = "";
  } else {
    errorEl.textContent = "Mật khẩu không chính xác! Vui lòng thử lại.";
    pwdInput.focus();
  }
}

function handleLockScreen() {
  localStorage.removeItem("tq_authenticated");
  checkAuthStatus();
}

async function handleChangePassword() {
  const oldPwd = prompt("Nhập mật khẩu hiện tại:");
  if (!oldPwd) return;
  
  const oldHash = await sha256(oldPwd);
  const storedHash = localStorage.getItem("tq_password_hash") || DEFAULT_PASSWORD_HASH;
  if (oldHash !== storedHash) {
    alert("❌ Mật khẩu cũ không đúng!");
    return;
  }
  
  const newPwd = prompt("Nhập mật khẩu mới (ít nhất 6 ký tự):");
  if (!newPwd || newPwd.length < 6) {
    alert("❌ Mật khẩu mới quá ngắn!");
    return;
  }
  
  const newHash = await sha256(newPwd);
  localStorage.setItem("tq_password_hash", newHash);
  alert("✅ Đã đổi mật khẩu thành công! Hãy ghi nhớ mật khẩu mới nhé.");
}

// 5. HIỂN THỊ DANH SÁCH MÃ THEO DÕI (WATCHLIST)
function getAllSymbols() {
  return [...DEFAULT_SYMBOLS, ...customSymbols];
}

function renderWatchlist() {
  const container = document.getElementById("watchlist_symbols");
  if (!container) return;
  container.innerHTML = "";
  
  const symbols = getAllSymbols();
  
  symbols.forEach(s => {
    if (activeCategory !== "all" && s.category !== activeCategory) {
      return;
    }
    
    const isSelected = s.code === currentSymbol.code;
    const item = document.createElement("div");
    item.className = `symbol-item ${isSelected ? "active" : ""}`;
    
    const displayPrice = typeof s.live_price === "number" ? s.live_price : s.base_price;
    const hasPct = typeof s.change_pct === "number";
    const changePct = hasPct ? s.change_pct.toFixed(2) : "0.00";
    const isPositive = parseFloat(changePct) >= 0;
    const changeColor = hasPct ? (isPositive ? "text-green" : "text-red") : "";
    const changeSign = (hasPct && isPositive) ? "+" : "";
    const liveDot = s.is_live ? `<span style="color:#00e676; font-size:9px; margin-left:4px;" title="Giá Online Thật">●</span>` : "";
    
    item.innerHTML = `
      <div class="symbol-left">
        <span class="symbol-icon">${s.icon}</span>
        <div>
          <div class="symbol-code">${s.code}${liveDot}</div>
          <div class="symbol-name">${s.name}</div>
        </div>
      </div>
      <div class="symbol-right">
        <div class="symbol-price">${displayPrice.toLocaleString("en-US", {minimumFractionDigits: s.decimals, maximumFractionDigits: s.decimals})}</div>
        <div class="symbol-change ${changeColor}">${hasPct ? `${changeSign}${changePct}%` : "—"}</div>
      </div>
    `;
    
    item.onclick = () => {
      selectSymbol(s);
    };
    
    container.appendChild(item);
  });
}

function filterCategory(cat) {
  activeCategory = cat;
  document.querySelectorAll(".cat-pill").forEach(p => {
    p.classList.toggle("active", p.dataset.cat === cat);
  });
  renderWatchlist();
}

function selectSymbol(symbolObj) {
  currentSymbol = symbolObj;
  renderWatchlist();
  
  if (activeChartView === "deep_dive") {
    renderDeepDive();
  }
  
  loadRealMarketFeedForActiveSymbol();
  renderSignalsAndIntelligence();
}

// 6. CHUYỂN ĐỔI CHẾ ĐỘ XEM BIỂU ĐỒ (TÍCH HỢP VZO & OBV vs PHÂN TÍCH CHUYÊN SÂU)
function switchChartView(mode) {
  activeChartView = mode;
  const btnSub = document.getElementById("btn_view_subcharts");
  const btnDeep = document.getElementById("btn_view_deep");
  const subContainer = document.getElementById("integrated_indicators_container");
  const deepContainer = document.getElementById("deep_dive_container");
  
  if (btnSub) btnSub.classList.toggle("active", mode === "vzo_obv");
  if (btnDeep) btnDeep.classList.toggle("active", mode === "deep_dive");
  
  if (mode === "vzo_obv") {
    if (subContainer) subContainer.style.display = "flex";
    if (deepContainer) deepContainer.style.display = "none";
    if (liveBars.length > 0) {
      redrawVzoObvCanvasesOnly();
    }
    loadRealMarketFeedForActiveSymbol();
  } else if (mode === "deep_dive") {
    if (subContainer) subContainer.style.display = "none";
    if (deepContainer) {
      deepContainer.style.display = "flex";
      renderDeepDive();
    }
  }
}

function setTimeframe(tf) {
  currentTimeframe = tf;
  document.querySelectorAll(".tf-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tf === tf);
  });
  
  if (activeChartView === "deep_dive") {
    renderDeepDive();
  }
  loadRealMarketFeedForActiveSymbol();
  renderSignalsAndIntelligence();
}

// 8. TÍNH TOÁN DỮ LIỆU & VẼ BIỂU ĐỒ NẾN + VZO + OBV TRÊN CANVAS NATIVE (GÓC NHÌN TOÀN CẢNH RỘNG HƠN)
function generateSimulatedMarketBars(basePrice, count = 220) {
  const bars = [];
  let price = basePrice * 0.935;
  
  for (let i = 0; i < count; i++) {
    // Sóng chu kỳ vĩ mô nhiều nhịp để mở rộng góc nhìn toàn cảnh (Panoramic Macro Cycles)
    const macroCycle = Math.sin(i / 22.0) * 0.0032;
    const midCycle = Math.sin(i / 7.0) * 0.0016;
    const microCycle = Math.cos(i / 3.0) * 0.0008;
    const noise = (Math.random() - 0.485) * 0.0032;
    const delta = (macroCycle + midCycle + microCycle + noise) * price;
    
    const open = price;
    const close = price + delta;
    const spread = Math.abs(close - open) + Math.random() * 0.0028 * price;
    const high = Math.max(open, close) + Math.random() * spread * 0.65;
    const low = Math.min(open, close) - Math.random() * spread * 0.65;
    const volume = 1000 + Math.random() * 3800;
    
    bars.push({ open, high, low, close, volume });
    price = close;
  }
  return bars;
}

// Thuật toán VZO
function computeVZO(bars, length = 14) {
  const vzoVals = [];
  const alpha = 2 / (length + 1);
  let vzoVol = 0;
  let totVol = 0;
  
  for (let i = 0; i < bars.length; i++) {
    const prevClose = i > 0 ? bars[i - 1].close : bars[i].close;
    const volDir = bars[i].close > prevClose ? bars[i].volume : (bars[i].close < prevClose ? -bars[i].volume : 0);
    
    if (i === 0) {
      vzoVol = volDir;
      totVol = bars[i].volume;
    } else {
      vzoVol = alpha * volDir + (1 - alpha) * vzoVol;
      totVol = alpha * bars[i].volume + (1 - alpha) * totVol;
    }
    
    const rawVzo = totVol !== 0 ? (100 * vzoVol / totVol) : 0;
    vzoVals.push(rawVzo);
  }
  
  // Smooth EMA 4
  const smoothVzo = [];
  const alpha4 = 2 / (4 + 1);
  let s = vzoVals[0];
  for (let v of vzoVals) {
    s = alpha4 * v + (1 - alpha4) * s;
    smoothVzo.push(s);
  }
  return smoothVzo;
}

// Thuật toán OBV MACD Zero Lag (Đo lường áp lực dòng tiền)
function computeOBV(bars) {
  let cumVol = 0;
  const obvVals = [];
  
  for (let i = 0; i < bars.length; i++) {
    const prevClose = i > 0 ? bars[i - 1].close : bars[i].close;
    const sign = bars[i].close > prevClose ? 1 : (bars[i].close < prevClose ? -1 : 0);
    cumVol += sign * bars[i].volume;
    obvVals.push(cumVol);
  }
  
  const alpha12 = 2 / (12 + 1);
  const alpha26 = 2 / (26 + 1);
  let ema12 = obvVals[0];
  let ema26 = obvVals[0];
  const macdObv = [];
  
  for (let i = 0; i < obvVals.length; i++) {
    ema12 = alpha12 * obvVals[i] + (1 - alpha12) * ema12;
    ema26 = alpha26 * obvVals[i] + (1 - alpha26) * ema26;
    macdObv.push(ema12 - ema26);
  }
  
  let mean = 0;
  for (let v of macdObv) mean += Math.abs(v);
  mean = (mean / macdObv.length) || 1;
  
  return macdObv.map(v => (v / mean) * 9.5);
}

function computeEMA(values, period) {
  if (!values || values.length === 0) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function computeTechnicalMetrics(bars, vzoArr, obvArr) {
  if (!bars || bars.length < 2) return null;
  const closes = bars.map(b => b.close);
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];

  const ema20Arr = computeEMA(closes, 20);
  const ema50Arr = computeEMA(closes, 50);
  const ema200Arr = computeEMA(closes, 200);
  const ema12Arr = computeEMA(closes, 12);
  const ema26Arr = computeEMA(closes, 26);

  const macdSeries = ema12Arr.map((v, i) => v - ema26Arr[i]);
  const macdSignalArr = computeEMA(macdSeries, 9);

  // RSI 14
  let gainSum = 0;
  let lossSum = 0;
  const rsiPeriod = Math.min(14, closes.length - 1);
  for (let i = closes.length - rsiPeriod; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gainSum += diff;
    else lossSum -= diff;
  }
  const avgGain = gainSum / (rsiPeriod || 1);
  const avgLoss = lossSum / (rsiPeriod || 1);
  const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  const rsi14 = avgLoss === 0 ? 100 : (100 - 100 / (1 + rs));

  // ATR 14
  const atrPeriod = Math.min(14, bars.length - 1);
  let trSum = 0;
  for (let i = bars.length - atrPeriod; i < bars.length; i++) {
    const b = bars[i];
    const pc = bars[i - 1].close;
    trSum += Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  }
  const atr14 = trSum / (atrPeriod || 1);

  // Bollinger Bands 20
  const bbSlice = closes.slice(-20);
  const sma20 = bbSlice.reduce((a, b) => a + b, 0) / bbSlice.length;
  const variance = bbSlice.reduce((a, b) => a + Math.pow(b - sma20, 2), 0) / bbSlice.length;
  const std20 = Math.sqrt(variance);
  const bbUpper = sma20 + 2 * std20;
  const bbLower = sma20 - 2 * std20;

  // Pivot Points (24 thanh gần nhất)
  const recent = bars.slice(-24);
  const h = Math.max(...recent.map(b => b.high));
  const l = Math.min(...recent.map(b => b.low));
  const c = last.close;
  const p = (h + l + c) / 3;
  const pivots = {
    r3: h + 2 * (p - l),
    r2: p + (h - l),
    r1: 2 * p - l,
    p,
    s1: 2 * p - h,
    s2: p - (h - l),
    s3: l - 2 * (h - p)
  };

  const ema20 = ema20Arr[ema20Arr.length - 1];
  const ema50 = ema50Arr[ema50Arr.length - 1];
  const ema200 = ema200Arr[ema200Arr.length - 1];
  const macd = macdSeries[macdSeries.length - 1];
  const macdSignal = macdSignalArr[macdSignalArr.length - 1];

  const vzoNow = vzoArr[vzoArr.length - 1] ?? 0;
  const vzoPrev = vzoArr[vzoArr.length - 2] ?? vzoNow;
  const obvNow = obvArr[obvArr.length - 1] ?? 0;
  const obvPrev = obvArr[obvArr.length - 2] ?? obvNow;

  // Chấm điểm đa chỉ số thực tế
  let bullPoints = 0;
  let totalWeight = 100;
  bullPoints += (c > ema20 && ema20 > ema50) ? 25 : (c > ema20 ? 15 : 5);
  bullPoints += (c > ema200) ? 15 : 3;
  bullPoints += (rsi14 > 50 && rsi14 < 75) ? 15 : (rsi14 <= 30 ? 14 : 6);
  bullPoints += (macd > macdSignal) ? 15 : 4;
  bullPoints += (vzoNow > 0 || vzoNow > vzoPrev) ? 15 : 4;
  bullPoints += (obvNow > 0 || obvNow > obvPrev) ? 15 : 4;

  const bullProb = Math.max(10, Math.min(92, Math.round((bullPoints / totalWeight) * 100)));
  const bearProb = 100 - bullProb;

  return {
    price: c,
    prevClose: prev.close,
    ema20,
    ema50,
    ema200,
    rsi14,
    macd,
    macdSignal,
    bbUpper,
    bbLower,
    atr14,
    pivots,
    vzoNow,
    vzoPrev,
    vzoHookUp: vzoNow >= vzoPrev,
    obvNow,
    obvPrev,
    obvHookUp: obvNow >= obvPrev,
    bullProb,
    bearProb,
    isBullish: bullProb >= 55
  };
}

function updateDataBadgeUI() {
  const badge = document.getElementById("data_source_badge");
  if (!badge) return;
  badge.textContent = liveStatusInfo.label;
  badge.title = liveStatusInfo.detail || "Bấm để cài đặt nguồn dữ liệu thật";
  badge.classList.remove("live", "warn");
  badge.classList.add(liveStatusInfo.isLive ? "live" : "warn");
}

function redrawVzoObvCanvasesOnly() {
  const labelEl = document.getElementById("label_price_chart");
  if (labelEl) {
    const modeTag = liveStatusInfo.isLive ? "Dữ Liệu Thật Online" : "Mô Phỏng";
    labelEl.textContent = `${currentSymbol.code} — Nến Nhật, Supertrend, VZO & OBV (${modeTag})`;
  }
  updateDataBadgeUI();
  if (!liveBars.length) return;
  drawPriceCanvas(liveBars);
  drawVzoCanvas(liveVzoData);
  drawObvCanvas(liveObvData);
}

function updateMarketStateFromBars(symbolObj, bars, sourceLabel, isLive, changePctOverride = null) {
  if (!bars || bars.length < 2) return;
  liveBars = bars;
  liveVzoData = computeVZO(bars);
  liveObvData = computeOBV(bars);
  latestAnalysis = computeTechnicalMetrics(bars, liveVzoData, liveObvData);

  const lastClose = bars[bars.length - 1].close;
  const firstOpen = bars[0].open;
  symbolObj.live_price = lastClose;
  symbolObj.is_live = isLive;
  if (typeof changePctOverride === "number" && !Number.isNaN(changePctOverride)) {
    symbolObj.change_pct = changePctOverride;
  } else if (typeof symbolObj.change_pct !== "number" && firstOpen) {
    symbolObj.change_pct = ((lastClose - firstOpen) / firstOpen) * 100;
  }

  const timeStr = new Date().toLocaleTimeString("vi-VN");
  liveStatusInfo = {
    isLive,
    label: isLive ? `🟢 LIVE: ${sourceLabel} (${timeStr})` : `🟡 MÔ PHỎNG — Bấm gắn Proxy lấy giá thật`,
    detail: isLive
      ? `Đang nhận dữ liệu thật từ ${sourceLabel}, cập nhật lúc ${timeStr}`
      : "Chưa có kết nối Yahoo Finance proxy cho mã này. Bấm để cài đặt Cloudflare Worker miễn phí."
  };

  if (activeChartView === "vzo_obv") {
    redrawVzoObvCanvasesOnly();
  } else {
    updateDataBadgeUI();
    if (activeChartView === "deep_dive") {
      updateDeepDiveLiveStrip();
    }
  }

  renderWatchlist();
  if (activeDockTab === "signals" || activeDockTab === "vzo_obv" || activeDockTab === "indicators") {
    renderSignalsAndIntelligence();
  }
}

function stopActiveFeeds() {
  if (activeBinanceWs) {
    try { activeBinanceWs.close(); } catch (_) {}
    activeBinanceWs = null;
  }
  if (yahooPollTimer) {
    clearInterval(yahooPollTimer);
    yahooPollTimer = null;
  }
}

function getSavedProxyUrl() {
  return (localStorage.getItem("tq_yf_proxy_url") || "").trim().replace(/\/+$/, "");
}

function isLocalPythonServer() {
  const host = window.location.hostname;
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
  return false;
}

function buildYahooFetchUrl(yfSymbol, interval, range) {
  const savedProxy = getSavedProxyUrl();
  const qs = `symbol=${encodeURIComponent(yfSymbol)}&interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  if (savedProxy) {
    return `${savedProxy}?${qs}`;
  }
  if (isLocalPythonServer()) {
    return `/api/yf?${qs}`;
  }
  return null;
}

function resampleBarsTo4H(bars) {
  const grouped = [];
  for (let i = 0; i < bars.length; i += 4) {
    const chunk = bars.slice(i, i + 4);
    grouped.push({
      time: chunk[0].time,
      open: chunk[0].open,
      high: Math.max(...chunk.map(c => c.high)),
      low: Math.min(...chunk.map(c => c.low)),
      close: chunk[chunk.length - 1].close,
      volume: chunk.reduce((s, c) => s + (c.volume || 0), 0)
    });
  }
  return grouped;
}

async function fetchYahooBars(yfSymbol, tf) {
  const cfg = YF_TF_MAP[tf] || YF_TF_MAP["60"];
  const url = buildYahooFetchUrl(yfSymbol, cfg.interval, cfg.range);
  if (!url) return null;

  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  const result = data?.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error("Dữ liệu Yahoo Finance trống");
  }

  const ts = result.timestamp;
  const q = result.indicators.quote[0];
  let bars = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i] ?? 0;
    if (o == null || h == null || l == null || c == null) continue;
    bars.push({ time: ts[i] * 1000, open: o, high: h, low: l, close: c, volume: v || 1 });
  }

  if (cfg.resample4h) {
    bars = resampleBarsTo4H(bars);
  }
  if (bars.length > 220) {
    bars = bars.slice(-220);
  }

  const meta = result.meta || {};
  let changePct = typeof meta.regularMarketChangePercent === "number" ? meta.regularMarketChangePercent : null;
  if (changePct === null && meta.previousClose && bars.length) {
    changePct = ((bars[bars.length - 1].close - meta.previousClose) / meta.previousClose) * 100;
  }

  return { bars, changePct };
}

async function fetchBinanceBars(binanceSymbol, tf) {
  const interval = BINANCE_TF_MAP[tf] || "1h";
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${interval}&limit=220`;
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) throw new Error(`Binance HTTP ${resp.status}`);
  const raw = await resp.json();
  return raw.map(k => ({
    time: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]) || 1
  }));
}

function startBinanceWebSocket(symbolObj, tf, reqId) {
  const interval = BINANCE_TF_MAP[tf] || "1h";
  const stream = `${symbolObj.binance_symbol.toLowerCase()}@kline_${interval}`;
  const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${stream}`);
  activeBinanceWs = ws;

  ws.onmessage = (event) => {
    if (reqId !== activeFeedRequestId) return;
    try {
      const payload = JSON.parse(event.data);
      const k = payload.k;
      if (!k || !liveBars.length) return;

      const candle = {
        time: k.t,
        open: parseFloat(k.o),
        high: parseFloat(k.h),
        low: parseFloat(k.l),
        close: parseFloat(k.c),
        volume: parseFloat(k.v) || 1
      };

      const last = liveBars[liveBars.length - 1];
      if (last.time === candle.time) {
        liveBars[liveBars.length - 1] = candle;
      } else if (candle.time > last.time) {
        liveBars.push(candle);
        if (liveBars.length > 220) liveBars.shift();
      }
      updateMarketStateFromBars(symbolObj, liveBars, "Binance WS", true);
    } catch (_) {}
  };
}

async function loadRealMarketFeedForActiveSymbol() {
  stopActiveFeeds();
  const reqId = ++activeFeedRequestId;
  const symbolObj = currentSymbol;
  const tf = currentTimeframe;

  liveStatusInfo = { isLive: false, label: "⏳ Đang kết nối dữ liệu thật...", detail: "" };
  updateDataBadgeUI();

  // 1. Ưu tiên Binance Live API + WebSocket cho Crypto
  if (symbolObj.binance_symbol) {
    try {
      const bars = await fetchBinanceBars(symbolObj.binance_symbol, tf);
      if (reqId !== activeFeedRequestId) return;
      updateMarketStateFromBars(symbolObj, bars, "Binance Live", true);
      startBinanceWebSocket(symbolObj, tf, reqId);
      return;
    } catch (err) {
      console.warn("Binance fetch error:", err);
    }
  }

  // 2. Yahoo Finance (qua /api/yf local hoặc Cloudflare Worker URL)
  if (symbolObj.yf_symbol) {
    const pullYahoo = async () => {
      try {
        const res = await fetchYahooBars(symbolObj.yf_symbol, tf);
        if (reqId !== activeFeedRequestId) return false;
        if (res && res.bars && res.bars.length >= 2) {
          updateMarketStateFromBars(symbolObj, res.bars, "Yahoo Finance", true, res.changePct);
          return true;
        }
      } catch (err) {
        console.warn("Yahoo fetch error:", err);
      }
      return false;
    };

    const ok = await pullYahoo();
    if (reqId !== activeFeedRequestId) return;
    if (ok) {
      yahooPollTimer = setInterval(pullYahoo, 10000);
      return;
    }
  }

  // 3. Fallback mô phỏng nếu chưa cấu hình proxy cho Vàng/Forex/Chỉ số
  const simBars = generateSimulatedMarketBars(symbolObj.base_price, 220);
  updateMarketStateFromBars(symbolObj, simBars, "Mô phỏng", false);
}

async function refreshWatchlistLiveQuotes() {
  const all = getAllSymbols();

  // Cập nhật tất cả mã Crypto từ Binance 24h Ticker (miễn phí, không cần key)
  const binanceSyms = all.filter(s => s.binance_symbol);
  if (binanceSyms.length > 0) {
    try {
      const symbolListParam = encodeURIComponent(JSON.stringify(binanceSyms.map(s => s.binance_symbol)));
      const resp = await fetch(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${symbolListParam}`, { cache: "no-store" });
      if (resp.ok) {
        const tickers = await resp.json();
        tickers.forEach(t => {
          const match = binanceSyms.find(s => s.binance_symbol === t.symbol);
          if (match) {
            match.live_price = parseFloat(t.lastPrice);
            match.change_pct = parseFloat(t.priceChangePercent);
            match.is_live = true;
          }
        });
      }
    } catch (_) {}
  }

  // Cập nhật các mã Yahoo nếu có proxy
  const yfSyms = all.filter(s => s.yf_symbol && !s.binance_symbol);
  if (yfSyms.length > 0 && (getSavedProxyUrl() || isLocalPythonServer())) {
    await Promise.all(yfSyms.map(async (s) => {
      try {
        const res = await fetchYahooBars(s.yf_symbol, "D");
        if (res && res.bars.length) {
          s.live_price = res.bars[res.bars.length - 1].close;
          if (typeof res.changePct === "number") s.change_pct = res.changePct;
          s.is_live = true;
        }
      } catch (_) {}
    }));
  }

  renderWatchlist();
}

function renderVzoObvCanvases() {
  loadRealMarketFeedForActiveSymbol();
}

function drawPriceCanvas(bars) {
  const canvas = document.getElementById("canvas_price");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;
  canvas.width = w;
  canvas.height = h;
  
  ctx.fillStyle = "#0e1117";
  ctx.fillRect(0, 0, w, h);
  
  let minP = Math.min(...bars.map(b => b.low));
  let maxP = Math.max(...bars.map(b => b.high));
  const pad = (maxP - minP) * 0.08;
  minP -= pad;
  maxP += pad;
  
  const rightMargin = 60;
  const leftMargin = 10;
  const usableW = w - rightMargin - leftMargin;
  const barW = Math.max(1.8, usableW / bars.length);
  const getY = (p) => h - 22 - ((p - minP) / (maxP - minP)) * (h - 35);
  
  // Lưới giá ngang
  ctx.strokeStyle = "#181d29";
  ctx.lineWidth = 1;
  for (let step = 0; step <= 5; step++) {
    const yVal = minP + (step / 5) * (maxP - minP);
    const yPos = getY(yVal);
    ctx.beginPath();
    ctx.moveTo(leftMargin, yPos);
    ctx.lineTo(w - rightMargin, yPos);
    ctx.stroke();
    
    ctx.fillStyle = "#64748b";
    ctx.font = "10px monospace";
    ctx.fillText(yVal.toFixed(currentSymbol.decimals), w - rightMargin + 6, yPos + 3);
  }
  
  // Đường kẻ Đỉnh cao nhất (High) và Đáy thấp nhất (Low)
  const trueMax = Math.max(...bars.map(b => b.high));
  const trueMin = Math.min(...bars.map(b => b.low));
  
  ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(leftMargin, getY(trueMax));
  ctx.lineTo(w - rightMargin, getY(trueMax));
  ctx.stroke();
  ctx.fillStyle = "#f59e0b";
  ctx.font = "9px sans-serif";
  ctx.fillText("▲ Đỉnh: " + trueMax.toFixed(currentSymbol.decimals), leftMargin + 8, getY(trueMax) - 4);
  
  ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
  ctx.beginPath();
  ctx.moveTo(leftMargin, getY(trueMin));
  ctx.lineTo(w - rightMargin, getY(trueMin));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("▼ Đáy: " + trueMin.toFixed(currentSymbol.decimals), leftMargin + 8, getY(trueMin) + 12);
  
  // Vẽ các cây nến
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const x = leftMargin + i * barW;
    const isUp = b.close >= b.open;
    const col = isUp ? "#089981" : "#f23645";
    
    // Râu nến (Wick)
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + barW / 2, getY(b.high));
    ctx.lineTo(x + barW / 2, getY(b.low));
    ctx.stroke();
    
    // Thân nến (Body)
    const yOpen = getY(b.open);
    const yClose = getY(b.close);
    const topY = Math.min(yOpen, yClose);
    const height = Math.max(1.5, Math.abs(yClose - yOpen));
    const candleW = Math.max(1.2, barW - 1.2);
    
    ctx.fillStyle = col;
    ctx.fillRect(x + (barW - candleW) / 2, topY, candleW, height);
  }
  
  // Vẽ đường Supertrend động
  ctx.lineWidth = 1.8;
  let isSupertrendUp = true;
  for (let i = 1; i < bars.length; i++) {
    const x1 = leftMargin + (i - 1) * barW + barW / 2;
    const x2 = leftMargin + i * barW + barW / 2;
    
    if (bars[i].close > bars[i - 1].high) isSupertrendUp = true;
    else if (bars[i].close < bars[i - 1].low) isSupertrendUp = false;
    
    const stVal1 = isSupertrendUp ? (bars[i - 1].low * 0.988) : (bars[i - 1].high * 1.012);
    const stVal2 = isSupertrendUp ? (bars[i].low * 0.988) : (bars[i].high * 1.012);
    
    ctx.strokeStyle = isSupertrendUp ? "#00e676" : "#ff1744";
    ctx.beginPath();
    ctx.moveTo(x1, getY(stVal1));
    ctx.lineTo(x2, getY(stVal2));
    ctx.stroke();
  }
  
  // Đường giá hiện tại (Current Price Line)
  const latestPrice = bars[bars.length - 1].close;
  const latestY = getY(latestPrice);
  ctx.strokeStyle = "#38bdf8";
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(leftMargin, latestY);
  ctx.lineTo(w - rightMargin, latestY);
  ctx.stroke();
  ctx.setLineDash([]);
  
  // Badge giá hiện tại ở mép phải
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(w - rightMargin + 2, latestY - 8, 56, 16);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 10px monospace";
  ctx.fillText(latestPrice.toFixed(currentSymbol.decimals), w - rightMargin + 4, latestY + 4);
}

function drawVzoCanvas(vzo) {
  const canvas = document.getElementById("canvas_vzo");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;
  canvas.width = w;
  canvas.height = h;
  
  ctx.fillStyle = "#121620";
  ctx.fillRect(0, 0, w, h);
  
  const minV = -80;
  const maxV = 80;
  const getY = (val) => h - 14 - ((val - minV) / (maxV - minV)) * (h - 28);
  const rightMargin = 60;
  const leftMargin = 10;
  const usableW = w - rightMargin - leftMargin;
  const barW = Math.max(1.8, usableW / vzo.length);
  
  // Các mốc ngưỡng VZO: +65, +25, 0.0, -25, -55
  const lines = [
    { val: 65, col: "#f23645", dash: [4, 4], label: "+65 Quá Mua" },
    { val: 25, col: "#475569", dash: [2, 4], label: "+25" },
    { val: 0, col: "#94a3b8", dash: [], label: "0.0" },
    { val: -25, col: "#475569", dash: [2, 4], label: "-25" },
    { val: -55, col: "#089981", dash: [4, 4], label: "-55 Quá Bán" }
  ];
  
  lines.forEach(l => {
    const y = getY(l.val);
    ctx.strokeStyle = l.col;
    ctx.setLineDash(l.dash);
    ctx.lineWidth = (l.val === 0) ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(leftMargin, y);
    ctx.lineTo(w - rightMargin, y);
    ctx.stroke();
    
    ctx.setLineDash([]);
    ctx.fillStyle = l.col;
    ctx.font = "9px monospace";
    ctx.fillText(l.label, w - rightMargin + 4, y + 3);
  });
  
  // Vẽ đường VZO toàn cảnh mượt mà đổi màu Xanh/Đỏ
  for (let i = 1; i < vzo.length; i++) {
    const x1 = leftMargin + (i - 1) * barW + barW / 2;
    const y1 = getY(vzo[i - 1]);
    const x2 = leftMargin + i * barW + barW / 2;
    const y2 = getY(vzo[i]);
    
    const isUp = vzo[i] >= vzo[i - 1];
    ctx.strokeStyle = isUp ? "#00e676" : "#ff1744";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  
  // Tag giá trị VZO mới nhất ở mép phải
  const latestVzo = vzo[vzo.length - 1];
  const latestY = getY(latestVzo);
  ctx.fillStyle = latestVzo >= 0 ? "#065f46" : "#991b1b";
  ctx.fillRect(w - rightMargin + 2, latestY - 7, 56, 14);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 9px monospace";
  ctx.fillText(latestVzo.toFixed(1), w - rightMargin + 12, latestY + 4);
}

function drawObvCanvas(obv) {
  const canvas = document.getElementById("canvas_obv");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.parentElement.clientWidth;
  const h = canvas.parentElement.clientHeight;
  canvas.width = w;
  canvas.height = h;
  
  ctx.fillStyle = "#121620";
  ctx.fillRect(0, 0, w, h);
  
  const minO = -22;
  const maxO = 22;
  const getY = (val) => h - 14 - ((val - minO) / (maxO - minO)) * (h - 28);
  const rightMargin = 60;
  const leftMargin = 10;
  const usableW = w - rightMargin - leftMargin;
  const barW = Math.max(1.8, usableW / obv.length);
  const yZero = getY(0);
  
  // Trục 0
  ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftMargin, yZero);
  ctx.lineTo(w - rightMargin, yZero);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#64748b";
  ctx.font = "9px monospace";
  ctx.fillText("0.0 Trục", w - rightMargin + 4, yZero + 3);
  
  // Vẽ dải mây gradient màu xanh khi > 0, đỏ khi < 0
  for (let i = 1; i < obv.length; i++) {
    const x1 = leftMargin + (i - 1) * barW + barW / 2;
    const y1 = getY(obv[i - 1]);
    const x2 = leftMargin + i * barW + barW / 2;
    const y2 = getY(obv[i]);
    
    const isPositive = obv[i] >= 0;
    ctx.fillStyle = isPositive ? "rgba(0, 230, 118, 0.22)" : "rgba(255, 23, 68, 0.22)";
    ctx.beginPath();
    ctx.moveTo(x1, yZero);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2, yZero);
    ctx.closePath();
    ctx.fill();
    
    // Đường tín hiệu Zero-Lag
    ctx.strokeStyle = isPositive ? "#00e676" : "#ff1744";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  
  // Tag giá trị OBV mới nhất ở mép phải (ĐÃ BỎ TÍN HIỆU CHỮ K THEO YÊU CẦU)
  const latestObv = obv[obv.length - 1];
  const latestY = getY(latestObv);
  ctx.fillStyle = latestObv >= 0 ? "#065f46" : "#991b1b";
  ctx.fillRect(w - rightMargin + 2, latestY - 7, 56, 14);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 9px monospace";
  ctx.fillText(latestObv.toFixed(2), w - rightMargin + 10, latestY + 4);
}


// 9. QUẢN LÝ DOCK PHẢI (SIGNALS & VZO/OBV MATRIX)
function renderSignalsAndIntelligence() {
  const dockContent = document.getElementById("dock_content_area");
  if (!dockContent) return;
  
  if (activeDockTab === "signals") {
    renderSignalsTab(dockContent);
  } else if (activeDockTab === "vzo_obv") {
    renderVzoObvTab(dockContent);
  } else if (activeDockTab === "gauge") {
    renderGaugeTab(dockContent);
  } else if (activeDockTab === "indicators") {
    renderIndicatorsTab(dockContent);
  } else if (activeDockTab === "calendar") {
    renderCalendarTab(dockContent);
  } else if (activeDockTab === "news") {
    renderNewsTab(dockContent);
  }
}

function renderSignalsTab(container) {
  const m = latestAnalysis;
  const price = m ? m.price : (currentSymbol.live_price || currentSymbol.base_price);
  const atr = m ? m.atr14 : (price * 0.012);
  const dec = currentSymbol.decimals;

  const isBullish = m ? m.isBullish : (currentSymbol.code === "XAUUSD" || currentSymbol.code === "USTEC" || currentSymbol.code === "BTCUSD");
  const bullProb = m ? m.bullProb : (isBullish ? 72 : 40);
  const bearProb = 100 - bullProb;
  const verdictText = bullProb >= 68
    ? "TĂNG MẠNH (STRONG BUY)"
    : (bullProb >= 55 ? "THIÊN VỀ TĂNG (BUY)" : (bullProb <= 32 ? "GIẢM MẠNH (STRONG SELL)" : "THIÊN VỀ GIẢM (BEARISH)"));
  const badgeClass = bullProb >= 68
    ? "badge-strong-buy"
    : (bullProb >= 55 ? "badge-buy" : (bullProb <= 32 ? "badge-strong-sell" : "badge-sell"));

  const vzoVal = m ? m.vzoNow : 0;
  const vzoHookText = m ? `${m.vzoHookUp ? "Móc Lên" : "Móc Xuống"} (${vzoVal >= 0 ? "+" : ""}${vzoVal.toFixed(1)})` : "Đang tính...";
  const vzoColorClass = (m && m.vzoHookUp) ? "text-green" : "text-red";

  const obvVal = m ? m.obvNow : 0;
  const obvText = m
    ? `${obvVal >= 0 ? "Mây Xanh" : "Mây Đỏ"} (${obvVal >= 0 ? "+" : ""}${obvVal.toFixed(2)})`
    : "Đang tính...";
  const obvColorClass = (obvVal >= 0) ? "text-green" : "text-red";

  const entry = price;
  const sl = isBullish ? (price - 1.5 * atr) : (price + 1.5 * atr);
  const tp1 = isBullish ? (price + 1.5 * atr) : (price - 1.5 * atr);
  const tp2 = isBullish ? (price + 3.0 * atr) : (price - 3.0 * atr);
  const syncText = (m && m.vzoHookUp && obvVal >= 0)
    ? "⭐ VZO và OBV đang đồng thuận pha TĂNG!"
    : ((m && !m.vzoHookUp && obvVal < 0)
      ? "⚠️ VZO và OBV đang đồng thuận pha GIẢM!"
      : "⚖️ VZO và OBV đang phân hóa — chờ xác nhận thêm.");
  const syncColor = (m && m.vzoHookUp && obvVal >= 0) ? "#089981" : ((m && !m.vzoHookUp && obvVal < 0) ? "#f23645" : "#f59e0b");

  container.innerHTML = `
    <!-- Card Đánh Giá Cốt Lõi -->
    <div class="signal-box">
      <div class="signal-box-header">
        <span style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; font-weight: 700;">
          ĐÁNH GIÁ XU HƯỚNG QUANT ${liveStatusInfo.isLive ? "🟢" : ""}
        </span>
        <span class="signal-badge ${badgeClass}">${verdictText}</span>
      </div>
      
      <div class="prob-meter">
        <div class="prob-labels">
          <span style="color: var(--color-green);">XÁC SUẤT TĂNG: ${bullProb}%</span>
          <span style="color: var(--color-red);">XÁC SUẤT GIẢM: ${bearProb}%</span>
        </div>
        <div class="prob-bar">
          <div class="prob-fill" style="width: ${bullProb}%;"></div>
        </div>
      </div>
    </div>
    
    <!-- Mini VZO & OBV status card -->
    <div class="vzo-obv-card" style="margin-top: 10px; cursor: pointer;" onclick="switchDockTab('vzo_obv')">
      <div class="vzo-obv-header">
        <span style="font-size: 12px; font-weight: 800; color: #00e5ff;">🌊 ĐỒNG THUẬN VZO & OBV</span>
        <span style="font-size: 10px; color: #38bdf8; font-weight: 700;">BẤM XEM CHI TIẾT 👉</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">VZO Khối lượng ĐT:</span>
        <span class="indicator-status-pill ${vzoColorClass}" style="background: rgba(8,153,129,0.15);">${vzoHookText}</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">OBV MACD Zero Lag:</span>
        <span class="indicator-status-pill ${obvColorClass}" style="background: rgba(8,153,129,0.15);">${obvText}</span>
      </div>
      <div style="font-size: 11px; color: ${syncColor}; font-weight: 700; margin-top: 6px;">
        ${syncText}
      </div>
    </div>

    <!-- Kế Hoạch Trade Thực Chiến -->
    <div class="plan-container">
      <div class="plan-title">🎯 KẾ HOẠCH VÀO LỆNH ĐỀ XUẤT (SETUP)</div>
      <div class="plan-grid">
        <div class="plan-item entry">
          <div class="plan-label">Vùng Vào (Entry)</div>
          <div class="plan-val">${entry.toFixed(dec)}</div>
        </div>
        <div class="plan-item sl">
          <div class="plan-label">Cắt Lỗ (Stop Loss)</div>
          <div class="plan-val">${sl.toFixed(dec)}</div>
        </div>
        <div class="plan-item tp1">
          <div class="plan-label">Chốt Lời 1 (TP1 - 1:1.5)</div>
          <div class="plan-val">${tp1.toFixed(dec)}</div>
        </div>
        <div class="plan-item tp2">
          <div class="plan-label">Chốt Lời 2 (TP2 - 1:3.0)</div>
          <div class="plan-val">${tp2.toFixed(dec)}</div>
        </div>
      </div>
      <div class="plan-tip">
        💡 <b>Lời khuyên cho Quang:</b> Cấu trúc nến và EMA đang hỗ trợ vị thế ${isBullish ? 'MUA (LONG)' : 'BÁN (SHORT)'}. Hãy kiểm tra thêm VZO &amp; OBV trước khi vào lệnh.
      </div>
    </div>
  `;
}

function renderVzoObvTab(container) {
  const m = latestAnalysis;
  const vzoVal = m ? m.vzoNow : 0;
  const vzoZone = vzoVal >= 65 ? "Quá Mua (+65)" : (vzoVal <= -55 ? "Quá Bán (-55)" : (vzoVal >= 0 ? "Vùng Mua Tích Cực" : "Vùng Bán Suy Yếu"));
  const vzoColor = vzoVal >= 0 ? "text-green" : "text-red";
  const vzoHook = m ? (m.vzoHookUp ? "VZO Hook Up (Móc Lên)" : "VZO Hook Down (Móc Xuống)") : "Đang tính...";

  const obvVal = m ? m.obvNow : 0;
  const obvColor = obvVal >= 0 ? "text-green" : "text-red";
  const obvHook = m ? (m.obvHookUp && obvVal < 0 ? "XÁC NHẬN CẠN CUNG" : (!m.obvHookUp && obvVal > 0 ? "XÁC NHẬN CẠN CẦU" : "Đang tích lũy dòng tiền")) : "Đang tính...";
  const trendText = m ? (m.price >= m.ema20 ? "Macro Trend: TĂNG (Trên EMA20)" : "Macro Trend: GIẢM (Dưới EMA20)") : "Đang tải...";

  container.innerHTML = `
    <div style="font-size: 14px; font-weight: 800; color: white; display: flex; align-items: center; gap: 8px;">
      <span>🌊</span> <span>PHÂN TÍCH CHUYÊN SÂU: VZO & OBV (${currentSymbol.code})</span>
    </div>
    <div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">
      ${liveStatusInfo.isLive ? "Đang tính trực tiếp từ nến thật Online" : "Đang dùng dữ liệu mô phỏng (chưa có Proxy cho mã này)"}
    </div>

    <!-- Card VZO Chi Tiết -->
    <div class="vzo-obv-card" style="margin-top: 12px; border-color: #089981;">
      <div style="font-size: 12px; font-weight: 800; color: #00e5ff; margin-bottom: 8px;">
        1. VZO Trend & Pyramiding Pro [Supertrend Sync]
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Chỉ số VZO:</span>
        <span class="indicator-status-pill ${vzoColor}" style="background: rgba(8,153,129,0.2);">${vzoVal >= 0 ? "+" : ""}${vzoVal.toFixed(1)} (${vzoZone})</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Trạng thái Móc Câu:</span>
        <span class="indicator-status-pill ${m && m.vzoHookUp ? 'text-green' : 'text-red'}" style="background: rgba(8,153,129,0.2);">${vzoHook}</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Xu Hướng Chính:</span>
        <span class="indicator-status-pill ${m && m.price >= m.ema20 ? 'text-green' : 'text-red'}" style="background: rgba(8,153,129,0.2);">${trendText}</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Vùng Quá Mua / Bán:</span>
        <span style="font-size: 11px; color: #d1d4dc;">Ngưỡng +65 / -55</span>
      </div>
      <div style="font-size: 11px; color: #a5d6ff; background: rgba(0,229,255,0.06); padding: 8px; border-radius: 6px; margin-top: 8px;">
        📌 <b>Đặc điểm VZO:</b> Tự động nhận diện nhịp rũ hàng (nhồi lệnh) và phân kỳ đỉnh đáy để phát hiện điểm đảo chiều sớm.
      </div>
    </div>

    <!-- Card OBV Chi Tiết -->
    <div class="vzo-obv-card" style="margin-top: 12px; border-color: #2962ff;">
      <div style="font-size: 12px; font-weight: 800; color: #38bdf8; margin-bottom: 8px;">
        2. OBV MACD Pro [Zero Lag]
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Tín hiệu Signal Line:</span>
        <span class="indicator-status-pill ${obvColor}" style="background: rgba(8,153,129,0.2);">${obvVal >= 0 ? "+" : ""}${obvVal.toFixed(2)} (${obvVal >= 0 ? "Mây Xanh" : "Mây Đỏ"})</span>
      </div>
      <div class="indicator-row">
        <span class="indicator-name">Nhận diện Cạn Kiệt:</span>
        <span class="indicator-status-pill ${obvColor}" style="background: rgba(8,153,129,0.2);">${obvHook}</span>
      </div>
      <div style="font-size: 11px; color: #a5d6ff; background: rgba(41,98,255,0.08); padding: 8px; border-radius: 6px; margin-top: 8px;">
        📌 <b>Đặc điểm OBV:</b> Thuật toán Zero-Lag Hook bẻ cong ngay tại cây nến đóng cửa, đo lường áp lực dòng tiền mua/bán thực tế.
      </div>
    </div>

    <!-- Nút bật sang biểu đồ VZO + OBV -->
    <button class="action-btn" onclick="switchChartView('vzo_obv')" style="margin-top: 12px; width: 100%; justify-content: center; background: linear-gradient(135deg, #1e3a8a, #089981); color: white; padding: 10px; font-weight: 800;">
      ⚡ BẬT BIỂU ĐỒ NẾN KÈM VZO & OBV
    </button>
  `;
}

function renderGaugeTab(container) {
  container.innerHTML = `
    <div style="font-size: 13px; font-weight: 700; color: var(--text-bright); margin-bottom: 12px;">
      🧭 ĐỒNG HỒ PHÂN TÍCH KỸ THUẬT TOÀN DIỆN (${currentSymbol.code})
    </div>
    <div id="tv_gauge_full" style="height: 480px; border-radius: 8px; overflow: hidden;"></div>
  `;
  renderTradingViewTechnicalWidget("tv_gauge_full", currentSymbol.tv_symbol);
}

function renderTradingViewTechnicalWidget(containerId, tvSymbol) {
  const target = document.getElementById(containerId);
  if (!target) return;
  target.innerHTML = "";
  
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-technical-analysis.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    "interval": "1h",
    "width": "100%",
    "isTransparent": false,
    "height": "100%",
    "symbol": tvSymbol,
    "showIntervalTabs": true,
    "displayMode": "single",
    "locale": "vi_VN",
    "colorTheme": "dark"
  });
  target.appendChild(script);
}

function renderIndicatorsTab(container) {
  const m = latestAnalysis;
  const p = m ? m.price : (currentSymbol.live_price || currentSymbol.base_price);
  const d = currentSymbol.decimals;
  const atr = m ? m.atr14 : (p * 0.012);
  const rsi = m ? m.rsi14 : 50;
  const rsiLabel = rsi >= 70 ? "Quá Mua" : (rsi <= 30 ? "Quá Bán" : (rsi >= 50 ? "Xu hướng Mua" : "Xu hướng Bán"));
  const rsiClass = rsi >= 50 ? "text-green" : "text-red";
  const macdBull = m ? (m.macd >= m.macdSignal) : true;
  const ema20 = m ? m.ema20 : p * 0.992;
  const ema50 = m ? m.ema50 : p * 0.985;
  const ema200 = m ? m.ema200 : p * 0.965;
  const bbUpper = m ? m.bbUpper : (p + 2 * atr);
  const bbLower = m ? m.bbLower : (p - 2 * atr);
  const piv = m ? m.pivots : {
    r3: p + 2.5 * atr, r2: p + 1.8 * atr, r1: p + 0.9 * atr,
    p,
    s1: p - 0.9 * atr, s2: p - 1.8 * atr, s3: p - 2.5 * atr
  };

  container.innerHTML = `
    <div style="font-size: 12px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase;">
      📐 MA TRẬN CHỈ SỐ KỸ THUẬT (${currentSymbol.code})
    </div>
    <table class="indicators-table">
      <tr><td class="td-label">RSI (14)</td><td class="td-val ${rsiClass}">${rsi.toFixed(1)} (${rsiLabel})</td></tr>
      <tr><td class="td-label">MACD (12, 26, 9)</td><td class="td-val ${macdBull ? 'text-green' : 'text-red'}">${macdBull ? 'Trên Signal (+)' : 'Dưới Signal (-)'}</td></tr>
      <tr><td class="td-label">EMA 20</td><td class="td-val">${ema20.toFixed(d)}</td></tr>
      <tr><td class="td-label">EMA 50</td><td class="td-val">${ema50.toFixed(d)}</td></tr>
      <tr><td class="td-label">EMA 200 (Dài hạn)</td><td class="td-val">${ema200.toFixed(d)}</td></tr>
      <tr><td class="td-label">Bollinger Band Trên</td><td class="td-val">${bbUpper.toFixed(d)}</td></tr>
      <tr><td class="td-label">Bollinger Band Dưới</td><td class="td-val">${bbLower.toFixed(d)}</td></tr>
      <tr><td class="td-label">Độ biến động ATR (14)</td><td class="td-val">${atr.toFixed(d)}</td></tr>
    </table>
    
    <div style="font-size: 12px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; margin-top: 18px;">
      🎯 CÁC MỨC CẢN PIVOT POINTS
    </div>
    <table class="indicators-table">
      <tr><td class="td-label">Kháng cự 3 (R3)</td><td class="td-val" style="color: var(--color-red);">${piv.r3.toFixed(d)}</td></tr>
      <tr><td class="td-label">Kháng cự 2 (R2)</td><td class="td-val" style="color: var(--color-red);">${piv.r2.toFixed(d)}</td></tr>
      <tr><td class="td-label">Kháng cự 1 (R1)</td><td class="td-val" style="color: var(--color-red);">${piv.r1.toFixed(d)}</td></tr>
      <tr style="background: rgba(41, 98, 255, 0.1);"><td class="td-label" style="color: #38bdf8; font-weight: 700;">⭐ ĐIỂM XOAY PIVOT</td><td class="td-val" style="color: #38bdf8;">${piv.p.toFixed(d)}</td></tr>
      <tr><td class="td-label">Hỗ trợ 1 (S1)</td><td class="td-val" style="color: var(--color-green);">${piv.s1.toFixed(d)}</td></tr>
      <tr><td class="td-label">Hỗ trợ 2 (S2)</td><td class="td-val" style="color: var(--color-green);">${piv.s2.toFixed(d)}</td></tr>
      <tr><td class="td-label">Hỗ trợ 3 (S3)</td><td class="td-val" style="color: var(--color-green);">${piv.s3.toFixed(d)}</td></tr>
    </table>
  `;
}

function renderCalendarTab(container) {
  container.innerHTML = `
    <div style="font-size: 12px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 10px;">
      📅 LỊCH SỰ KIỆN KINH TẾ QUỐC TẾ
    </div>
    <div id="tv_events_box" style="height: 520px; border-radius: 8px; overflow: hidden;"></div>
  `;
  const target = document.getElementById("tv_events_box");
  if (!target) return;
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-events.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    "width": "100%",
    "height": "100%",
    "colorTheme": "dark",
    "isTransparent": false,
    "locale": "vi_VN",
    "importanceFilter": "0,1"
  });
  target.appendChild(script);
}

function renderNewsTab(container) {
  container.innerHTML = `
    <div style="font-size: 12px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; margin-bottom: 10px;">
      📰 TIN TỨC THỊ TRƯỜNG CHỨNG KHOÁN & TIỀN TỆ
    </div>
    <div id="tv_news_box" style="height: 520px; border-radius: 8px; overflow: hidden;"></div>
  `;
  const target = document.getElementById("tv_news_box");
  if (!target) return;
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-timeline.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    "feedMode": "all_symbols",
    "isTransparent": false,
    "displayMode": "regular",
    "width": "100%",
    "height": "100%",
    "colorTheme": "dark",
    "locale": "vi_VN"
  });
  target.appendChild(script);
}

function switchDockTab(tabName) {
  activeDockTab = tabName;
  document.querySelectorAll(".dock-tab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  renderSignalsAndIntelligence();
}

// 10. QUẢN LÝ MODAL PINE SCRIPT (VZO & OBV)
function openPineModal() {
  document.getElementById("pine_modal").style.display = "flex";
  switchPineTab(activePineTab);
}

function closePineModal() {
  document.getElementById("pine_modal").style.display = "none";
}

function switchPineTab(tab) {
  activePineTab = tab;
  document.getElementById("tab_pine_vzo").classList.toggle("active", tab === "vzo");
  document.getElementById("tab_pine_obv").classList.toggle("active", tab === "obv");
  
  const preview = document.getElementById("pine_code_preview");
  const desc = document.getElementById("pine_desc");
  
  if (tab === "vzo") {
    preview.textContent = window.VZO_PINE_CODE || "// Đang tải mã VZO...";
    desc.textContent = "Pine Script v6 — Tự động nhận diện Phân kỳ Đỉnh Đáy, Vùng Rũ hàng & Supertrend";
  } else {
    preview.textContent = window.OBV_PINE_CODE || "// Đang tải mã OBV...";
    desc.textContent = "Pine Script v5 — Thuật toán Zero-Lag Hook, Cạn Cung/Cạn Cầu & Phân Kỳ Chữ K";
  }
}

function copyCurrentPineScript() {
  const code = activePineTab === "vzo" ? window.VZO_PINE_CODE : window.OBV_PINE_CODE;
  navigator.clipboard.writeText(code).then(() => {
    alert(`✅ ĐÃ COPY THÀNH CÔNG MÃ PINE SCRIPT CHO ${activePineTab.toUpperCase()}!\n\n👉 Bây giờ bạn chỉ cần mở TradingView -> Bấm Pine Editor ở góc dưới -> Dán vào -> Bấm "Add to chart" là xong!`);
  }).catch(() => {
    prompt("Vui lòng bôi đen toàn bộ và nhấn Ctrl+C để copy:", code);
  });
}

// 11. BĂNG CHUYỀN GIÁ CHẠY ĐÁY TRANG
function renderBottomTickerTape() {
  const container = document.getElementById("bottom_ticker_container");
  if (!container) return;
  container.innerHTML = "";
  
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    "symbols": [
      { "proName": "OANDA:XAUUSD", "title": "XAUUSD (VÀNG)" },
      { "proName": "TVC:USOIL", "title": "USOIL (DẦU WTI)" },
      { "proName": "FX:EURUSD", "title": "EURUSD" },
      { "proName": "CAPITALCOM:US100", "title": "USTEC (US100)" },
      { "proName": "BINANCE:BTCUSDT", "title": "BTCUSD" },
      { "proName": "BINANCE:ETHUSDT", "title": "ETHUSD" },
      { "proName": "FX:GBPUSD", "title": "GBPUSD" }
    ],
    "showSymbolLogo": true,
    "isTransparent": false,
    "displayMode": "adaptive",
    "colorTheme": "dark",
    "locale": "vi_VN"
  });
  container.appendChild(script);
}

// 12. THÊM MÃ MỚI
function handleAddCustomSymbol() {
  const code = prompt("Nhập mã giao dịch (VD: SOLUSD, AUDUSD, US500):");
  if (!code) return;
  const tvSym = prompt("Nhập mã TradingView (VD: BINANCE:SOLUSDT hoặc FX:AUDUSD):");
  if (!tvSym) return;
  const yfSym = prompt("Nhập mã Yahoo Finance nếu có (VD: SOL-USD, AUDUSD=X, để trống nếu dùng Binance):", "") || "";
  const name = prompt("Tên mô tả:", code) || code;

  const trimmedTv = tvSym.trim();
  const binanceSym = trimmedTv.toUpperCase().startsWith("BINANCE:")
    ? trimmedTv.split(":")[1].toUpperCase()
    : "";

  const newObj = {
    code: code.toUpperCase().trim(),
    name: name.trim(),
    category: "Tùy chọn",
    tv_symbol: trimmedTv,
    yf_symbol: yfSym.trim() || undefined,
    binance_symbol: binanceSym || undefined,
    icon: "📌",
    base_price: 100.0,
    decimals: 2,
    unit: "USD"
  };
  
  customSymbols.push(newObj);
  localStorage.setItem("tq_custom_symbols", JSON.stringify(customSymbols));
  renderWatchlist();
  selectSymbol(newObj);
  refreshWatchlistLiveQuotes();
  alert(`✅ Đã thêm mã ${newObj.code} vào danh mục theo dõi của bạn!`);
}

// 12B. QUẢN LÝ MODAL NGUỒN DỮ LIỆU THẬT (CLOUDFLARE WORKER / LOCAL PROXY)
function openDataModal() {
  const modal = document.getElementById("data_modal");
  if (!modal) return;
  modal.style.display = "flex";
  const input = document.getElementById("yf_proxy_input");
  const preview = document.getElementById("worker_code_preview");
  const statusEl = document.getElementById("data_proxy_status");
  if (input) input.value = getSavedProxyUrl();
  if (preview) preview.textContent = CLOUDFLARE_WORKER_CODE;
  if (statusEl) {
    if (getSavedProxyUrl()) {
      statusEl.innerHTML = `<span style="color:#00e676;">✅ Đang dùng Cloudflare Worker: ${getSavedProxyUrl()}</span>`;
    } else if (isLocalPythonServer()) {
      statusEl.innerHTML = `<span style="color:#00e676;">✅ Đang chạy máy chủ Python nội bộ (/api/yf) cho toàn bộ 8 mã.</span>`;
    } else {
      statusEl.innerHTML = `<span style="color:#f59e0b;">⚠️ Chưa gắn Worker URL: Crypto (Binance) đang chạy Live; Vàng/Dầu/Forex/Chỉ số cần Worker URL để lấy giá thật trên GitHub Pages.</span>`;
    }
  }
}

function closeDataModal() {
  const modal = document.getElementById("data_modal");
  if (modal) modal.style.display = "none";
}

async function saveDataProxyUrl() {
  const input = document.getElementById("yf_proxy_input");
  const statusEl = document.getElementById("data_proxy_status");
  if (!input) return;

  const raw = input.value.trim().replace(/\/+$/, "");
  if (!raw || !/^https?:\/\/.+/i.test(raw)) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#f23645;">❌ Vui lòng nhập URL hợp lệ bắt đầu bằng https://</span>`;
    return;
  }

  if (statusEl) statusEl.innerHTML = `<span style="color:#38bdf8;">⏳ Đang kiểm tra kết nối tới ${raw} với mã XAUUSD (GC=F)...</span>`;
  localStorage.setItem("tq_yf_proxy_url", raw);

  try {
    const res = await fetchYahooBars("GC=F", "60");
    if (res && res.bars && res.bars.length) {
      const last = res.bars[res.bars.length - 1].close;
      if (statusEl) statusEl.innerHTML = `<span style="color:#00e676;">✅ Kết nối thành công! Giá XAUUSD thật hiện tại: ${last.toFixed(2)}</span>`;
      loadRealMarketFeedForActiveSymbol();
      refreshWatchlistLiveQuotes();
    } else {
      throw new Error("Không đọc được dữ liệu nến");
    }
  } catch (err) {
    if (statusEl) statusEl.innerHTML = `<span style="color:#f23645;">❌ Không kết nối được Worker (${err.message}). Kiểm tra lại URL hoặc mã Worker.</span>`;
  }
}

function clearDataProxyUrl() {
  localStorage.removeItem("tq_yf_proxy_url");
  const input = document.getElementById("yf_proxy_input");
  const statusEl = document.getElementById("data_proxy_status");
  if (input) input.value = "";
  if (statusEl) statusEl.innerHTML = `<span style="color:#94a3b8;">Đã xóa Worker URL.</span>`;
  loadRealMarketFeedForActiveSymbol();
}

function copyWorkerCode() {
  navigator.clipboard.writeText(CLOUDFLARE_WORKER_CODE).then(() => {
    alert("✅ Đã copy mã Cloudflare Worker! Hãy vào dash.cloudflare.com -> Workers & Pages -> Create Worker -> dán vào và Deploy.");
  }).catch(() => {
    prompt("Vui lòng copy đoạn mã dưới đây:", CLOUDFLARE_WORKER_CODE);
  });
}


// ============================================================
// 14. TRUNG TÂM PHÂN TÍCH CHUYÊN SÂU (2 CHIỀU TĂNG / GIẢM + BẢNG MA TRẬN)
// ============================================================
const DEEP_DIVE_PROFILES = {
  XAUUSD: {
    title: "XAUUSD — PHÂN TÍCH CHUYÊN SÂU ĐỘNG LỰC TĂNG & HẠ GIÁ VÀNG",
    subtitle: "Tổng hợp các yếu tố vĩ mô, lãi suất, dòng tiền tổ chức và địa chính trị quyết định xu hướng giá Vàng thế giới.",
    focusBadge: "⚖️ Trọng tâm: DXY • Lợi suất US10Y • Fed • ETF SPDR",
    bullDrivers: [
      {
        title: "1. Đồng USD (DXY) suy yếu",
        weight: "25%",
        desc: "Vàng định giá bằng USD. Khi DXY giảm, giá vàng trở nên rẻ hơn với nhà đầu tư ngoài Mỹ, kích thích lực mua toàn cầu."
      },
      {
        title: "2. Fed hạ lãi suất & Lợi suất thực 10Y giảm",
        weight: "25%",
        desc: "Vàng không trả lãi định kỳ. Khi lãi suất và lợi suất trái phiếu Mỹ đi xuống, chi phí cơ hội giữ vàng giảm mạnh -> dòng tiền chảy vào vàng."
      },
      {
        title: "3. Ngân hàng Trung ương & Quỹ ETF (GLD) gom ròng",
        weight: "20%",
        desc: "Các NHTW (PBOC, Ấn Độ, Ba Lan...) và quỹ SPDR mua ròng tạo lực cầu nền bền vững, đỡ giá khi thị trường rung lắc."
      },
      {
        title: "4. Lạm phát neo cao & Nợ công Mỹ phình to",
        weight: "15%",
        desc: "Khi CPI/Core PCE dai dẳng hoặc nợ công tăng nhanh, nhà đầu tư dùng vàng để phòng ngừa rủi ro mất giá tiền pháp định."
      },
      {
        title: "5. Bất ổn địa chính trị & Rủi ro hệ thống tài chính",
        weight: "15%",
        desc: "Chiến sự leo thang, khủng hoảng ngân hàng hoặc chiến tranh thương mại kích hoạt dòng tiền trú ẩn an toàn (Safe Haven)."
      }
    ],
    bearDrivers: [
      {
        title: "1. Đồng USD (DXY) tăng vọt",
        weight: "25%",
        desc: "DXY bứt phá mạnh (ví dụ nhờ dữ liệu kinh tế Mỹ vượt kỳ vọng) thường tạo lực cản trực tiếp kéo XAUUSD điều chỉnh."
      },
      {
        title: "2. Fed giữ lãi suất cao lâu hơn / Lợi suất US10Y tăng",
        weight: "25%",
        desc: "Trái phiếu chính phủ Mỹ mang lại lợi suất hấp dẫn hơn sẽ hút vốn ra khỏi vàng, gây áp lực bán ngắn và trung hạn."
      },
      {
        title: "3. Lạm phát hạ nhiệt nhanh & Tâm lý Risk-on",
        weight: "20%",
        desc: "Khi kinh tế hạ cánh mềm và chứng khoán (SPX500, USTEC) bùng nổ, dòng tiền rời tài sản trú ẩn sang tài sản rủi ro."
      },
      {
        title: "4. Quỹ ETF xả hàng & Chốt lời quá mua vùng đỉnh",
        weight: "15%",
        desc: "Khi vị thế Long đòn bẩy quá đông hoặc SPDR bán ròng liên tiếp, các nhịp quét thanh khoản có thể khiến vàng giảm sâu nhanh."
      },
      {
        title: "5. Địa chính trị hạ nhiệt bất ngờ",
        weight: "15%",
        desc: "Tin thỏa thuận ngừng bắn hoặc giảm căng thẳng khu vực làm phần bù rủi ro (Risk Premium) trong giá vàng rút ra nhanh chóng."
      }
    ],
    tableRows: [
      {
        factor: "Sức mạnh USD (Chỉ số DXY)",
        weight: "25%",
        bullWhen: "DXY suy yếu, gãy hỗ trợ / xu hướng giảm trên H4-D1.",
        bearWhen: "DXY bứt phá tăng mạnh, vượt kháng cự kỹ thuật.",
        watch: "TVC:DXY (Nghịch biến mạnh)",
        impact: "Rất mạnh",
        impactClass: "dd-impact-critical"
      },
      {
        factor: "Chính sách Fed & Lợi suất thực 10Y",
        weight: "25%",
        bullWhen: "Fed phát tín hiệu cắt giảm lãi suất (Dovish), US10Y giảm.",
        bearWhen: "Fed diều hâu (Hawkish), trì hoãn hạ lãi suất, US10Y tăng.",
        watch: "FOMC, Phát biểu Chủ tịch Fed, US10Y",
        impact: "Rất mạnh",
        impactClass: "dd-impact-critical"
      },
      {
        factor: "Dữ liệu Kinh tế & Lạm phát Mỹ",
        weight: "15%",
        bullWhen: "NFP yếu hơn dự báo, thất nghiệp tăng, lạm phát dai dẳng khi kinh tế chậm.",
        bearWhen: "NFP/GDP Mỹ quá khỏe, lạm phát giảm đẹp giúp Fed tự tin giữ USD mạnh.",
        watch: "CPI, Core PCE, Non-Farm Payrolls, PMI",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Dòng tiền Tổ chức (ETF GLD & NHTW)",
        weight: "15%",
        bullWhen: "SPDR GLD tăng trữ lượng vàng, NHTW tiếp tục mua ròng.",
        bearWhen: "SPDR GLD bán ròng nhiều phiên liên tiếp.",
        watch: "AMEX:GLD, Báo cáo World Gold Council",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Địa chính trị & Trú ẩn an toàn",
        weight: "10%",
        bullWhen: "Xung đột leo thang, căng thẳng thương mại / thuế quan.",
        bearWhen: "Đàm phán hòa bình tiến triển, thị trường quay lại ưa rủi ro.",
        watch: "Tin tức Trung Đông, Nga-Ukraine, Thuế quan",
        impact: "Mạnh (Đột biến)",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Cấu trúc Kỹ thuật (VZO, OBV & EMA)",
        weight: "10%",
        bullWhen: "Giá giữ trên EMA20/50, VZO móc lên, OBV mây xanh / cạn cung.",
        bearWhen: "Giá mất EMA50, phân kỳ đỉnh, VZO móc xuống từ vùng quá mua (+65).",
        watch: "Tab Biểu Đồ VZO & OBV + Pivot S1/R1",
        impact: "Trung bình",
        impactClass: "dd-impact-medium"
      }
    ],
    widgets: [
      { id: "dd_widget_1", title: "💵 Chỉ Số USD (DXY) — Đối Trọng Nghịch Biến Với Vàng", symbol: "TVC:DXY", note: "DXY giảm thường hỗ trợ XAUUSD tăng; DXY tăng mạnh thường đè XAUUSD." },
      { id: "dd_widget_2", title: "🐋 Quỹ ETF Vàng SPDR (GLD) — Nhiệt Kế Dòng Tiền Phố Wall", symbol: "AMEX:GLD", note: "Theo dõi xu hướng dòng vốn tổ chức nắm giữ vàng vật chất." }
    ],
    checklist: [
      "Kiểm tra DXY và lịch tin Mỹ (CPI / Non-Farm / FOMC) trong ngày trước khi mở lệnh.",
      "Thuận xu hướng: Chỉ ưu tiên BUY khi giá trên EMA20/50 + VZO móc lên hoặc OBV xác nhận cạn cung.",
      "Quản trị rủi ro: Không giữ lệnh đòn bẩy lớn sát giờ ra tin đỏ, luôn đặt Stop Loss theo ATR."
    ]
  },

  BTCUSD: {
    title: "BTCUSD — PHÂN TÍCH CHUYÊN SÂU ĐỘNG LỰC TĂNG & HẠ GIÁ BITCOIN",
    subtitle: "Tổng hợp dòng vốn Spot ETF, thanh khoản toàn cầu (M2/Fed), dữ liệu On-chain, đòn bẩy phái sinh và chu kỳ cung cầu Bitcoin.",
    focusBadge: "⚖️ Trọng tâm: Spot ETF Flow • Thanh khoản USD • Funding/OI",
    bullDrivers: [
      {
        title: "1. Dòng tiền vào Spot Bitcoin ETF (IBIT, FBTC...)",
        weight: "25%",
        desc: "Các quỹ Phố Wall mua ròng hàng trăm triệu USD mỗi ngày tạo lực cầu giao ngay liên tục, trực tiếp hút nguồn cung trên thị trường."
      },
      {
        title: "2. Thanh khoản toàn cầu (M2) mở rộng & Fed hạ lãi suất",
        weight: "25%",
        desc: "Bitcoin cực nhạy với thanh khoản USD. Khi Fed nới lỏng và DXY giảm, dòng vốn đầu cơ rủi ro (Risk-on) đổ mạnh vào Crypto."
      },
      {
        title: "3. Nguồn cung sàn cạn kiệt & Hậu Halving",
        weight: "15%",
        desc: "Lượng BTC phát hành mới giảm sau Halving kết hợp xu hướng rút BTC về ví lạnh khiến lượng bán sẵn trên sàn ít đi (Supply Shock)."
      },
      {
        title: "4. Chính sách thân thiện & Doanh nghiệp tích trữ BTC",
        weight: "15%",
        desc: "Khung pháp lý rõ ràng hoặc các tập đoàn lớn đưa Bitcoin vào bảng cân đối kế toán giúp củng cố niềm tin dài hạn."
      },
      {
        title: "5. Short Squeeze & Đồng thuận dòng tiền VZO/OBV",
        weight: "20%",
        desc: "Khi giá phá kháng cự mạnh lúc phe Short đông đúc, lệnh thanh lý dây chuyền đẩy BTC tăng dựng đứng trong thời gian ngắn."
      }
    ],
    bearDrivers: [
      {
        title: "1. Spot Bitcoin ETF bị rút vốn ròng (Outflow)",
        weight: "25%",
        desc: "Khi các quỹ ETF bị rút tiền nhiều phiên liên tiếp, tổ chức buộc phải bán BTC ra thị trường, làm suy yếu tâm lý toàn thị trường."
      },
      {
        title: "2. Fed thắt chặt / Lạm phát bật tăng (DXY & US10Y tăng)",
        weight: "25%",
        desc: "Thanh khoản USD bị thu hẹp khiến nhà đầu tư ưu tiên bán các tài sản biến động cao như Crypto đầu tiên."
      },
      {
        title: "3. Cá voi, Thợ đào hoặc Chính phủ xả BTC lên sàn",
        weight: "15%",
        desc: "Lượng lớn BTC chuyển lên sàn giao dịch (Exchange Inflow tăng vọt) thường báo hiệu áp lực chốt lời hoặc bán thanh lý."
      },
      {
        title: "4. Quá nóng đòn bẩy (Funding Rate cao & Long Squeeze)",
        weight: "20%",
        desc: "Open Interest và Funding Rate tăng quá cao cho thấy quá nhiều người dùng đòn bẩy Long -> dễ bị quét rũ hàng giảm sốc 5–15%."
      },
      {
        title: "5. Rủi ro pháp lý, thuế hoặc sự cố bảo mật sàn",
        weight: "15%",
        desc: "Tin kiện tụng từ cơ quan quản lý, siết giao dịch hoặc tin hack sàn lớn gây bán tháo hoảng loạn ngắn hạn."
      }
    ],
    tableRows: [
      {
        factor: "Dòng tiền Spot Bitcoin ETF (Mỹ)",
        weight: "25%",
        bullWhen: "Net Inflow dương liên tục (BlackRock IBIT, Fidelity FBTC gom mạnh).",
        bearWhen: "Net Outflow âm nhiều ngày liên tiếp.",
        watch: "NASDAQ:IBIT, Thống kê Spot ETF Flow hàng ngày",
        impact: "Rất mạnh",
        impactClass: "dd-impact-critical"
      },
      {
        factor: "Thanh khoản USD, Lãi suất Fed & DXY",
        weight: "25%",
        bullWhen: "Cung tiền M2 tăng, Fed hạ lãi suất, DXY & US10Y suy yếu.",
        bearWhen: "Fed giữ lãi suất cao, DXY tăng mạnh, chứng khoán công nghệ bán tháo.",
        watch: "TVC:DXY, US10Y, CPI/FOMC, USTEC (tương quan cùng chiều)",
        impact: "Rất mạnh",
        impactClass: "dd-impact-critical"
      },
      {
        factor: "Phái sinh (Funding Rate & Open Interest)",
        weight: "15%",
        bullWhen: "OI tăng cùng giá tăng, Funding cân bằng hoặc âm (dễ Short Squeeze).",
        bearWhen: "Funding Rate quá dương (>0.05%) + giá chững -> nguy cơ Long Squeeze.",
        watch: "Funding Rate, Tổng Open Interest, Bản đồ thanh lý",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      },
      {
        factor: "On-chain (Tồn kho sàn & Cá voi / Miner)",
        weight: "15%",
        bullWhen: "BTC rút ròng khỏi sàn về ví lạnh, ví dài hạn tích lũy.",
        bearWhen: "BTC nạp ròng lớn lên sàn tập trung, thợ đào bán mạnh.",
        watch: "Exchange Netflow, Miner Reserve",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Chu kỳ Cung & Pháp lý Crypto",
        weight: "10%",
        bullWhen: "Khung pháp lý cởi mở, quỹ/quốc gia chấp nhận BTC dự trữ.",
        bearWhen: "Siết thuế/cấm giao dịch, sự cố sàn lớn hoặc stablecoin mất neo.",
        watch: "Tin SEC, Chính sách Mỹ/EU/Châu Á, Peg USDT/USDC",
        impact: "Mạnh (Đột biến)",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Kỹ thuật (VZO, OBV, EMA & Khối lượng)",
        weight: "10%",
        bullWhen: "Vượt kháng cự kèm Volume Binance tăng, VZO móc lên, OBV mây xanh.",
        bearWhen: "Phân kỳ giảm + VZO móc xuống từ vùng +65, mất EMA20/50.",
        watch: "Tab Biểu Đồ VZO & OBV (Live Binance) + Pivot",
        impact: "Trung bình",
        impactClass: "dd-impact-medium"
      }
    ],
    widgets: [
      { id: "dd_widget_1", title: "🏦 Quỹ Spot Bitcoin ETF BlackRock (IBIT) — Dòng Vốn Phố Wall", symbol: "NASDAQ:IBIT", note: "Phản ánh trực tiếp nhu cầu Bitcoin của các tổ chức tài chính Mỹ." },
      { id: "dd_widget_2", title: "💵 Chỉ Số USD (DXY) — Thước Đo Thanh Khoản Rủi Ro", symbol: "TVC:DXY", note: "DXY giảm thường hỗ trợ dòng tiền vào tài sản rủi ro như BTCUSD." }
    ],
    checklist: [
      "Kiểm tra dòng tiền ETF ngày gần nhất và trạng thái DXY/USTEC trước khi mở vị thế.",
      "Tránh FOMO Long khi VZO quá mua (> +65) hoặc Funding quá nóng; ưu tiên canh nhịp rũ hàng tại S1/EMA20.",
      "Bitcoin biến động biên độ rộng: Luôn chia vốn và đặt Stop Loss rõ ràng ngoài vùng quét râu nến."
    ]
  }
};

function getDeepDiveProfileForSymbol(symbol) {
  if (DEEP_DIVE_PROFILES[symbol.code]) {
    return DEEP_DIVE_PROFILES[symbol.code];
  }
  if (symbol.category === "Crypto") {
    return {
      ...DEEP_DIVE_PROFILES.BTCUSD,
      title: `${symbol.code} — PHÂN TÍCH CHUYÊN SÂU ĐỘNG LỰC TĂNG & HẠ GIÁ`,
      subtitle: `Biến động của ${symbol.name} chịu ảnh hưởng lớn bởi xu hướng Bitcoin (BTC), thanh khoản USD và dòng tiền đầu cơ trên thị trường Crypto.`
    };
  }

  const isEnergy = symbol.code === "USOIL";
  const isIndex = symbol.category === "Chỉ số";
  return {
    title: `${symbol.code} — PHÂN TÍCH CHUYÊN SÂU ĐỘNG LỰC TĂNG & HẠ GIÁ`,
    subtitle: `Tổng hợp các yếu tố cơ bản, chính sách tiền tệ và dòng tiền chính quyết định xu hướng tăng hoặc giảm của ${symbol.name}.`,
    focusBadge: isEnergy
      ? "⚖️ Trọng tâm: OPEC+ • Tồn kho EIA • Địa chính trị"
      : (isIndex ? "⚖️ Trọng tâm: Lãi suất Fed • Lợi suất US10Y • Báo cáo lợi nhuận" : "⚖️ Trọng tâm: Chênh lệch lãi suất NHTW • DXY • Tin vĩ mô"),
    bullDrivers: isEnergy
      ? [
          { title: "1. OPEC+ cắt giảm sản lượng", weight: "30%", desc: "Thắt chặt nguồn cung toàn cầu trực tiếp đẩy giá dầu WTI đi lên." },
          { title: "2. Tồn kho dầu Mỹ (EIA) giảm mạnh", weight: "25%", desc: "Cho thấy nhu cầu tiêu thụ nhiên liệu thực tế đang cao hơn dự báo." },
          { title: "3. Căng thẳng địa chính trị vùng mỏ / vận tải biển", weight: "25%", desc: "Nguy cơ gián đoạn nguồn cung ở Trung Đông hoặc Biển Đỏ đẩy giá dầu tăng sốc." },
          { title: "4. Kinh tế Mỹ/Trung Quốc phục hồi & USD yếu", weight: "20%", desc: "Nhu cầu sản xuất công nghiệp tăng cộng hưởng với đồng USD giảm giá." }
        ]
      : (isIndex
        ? [
            { title: "1. Fed hạ lãi suất & Lợi suất trái phiếu giảm", weight: "30%", desc: "Chi phí vốn rẻ giúp doanh nghiệp tăng trưởng và nâng định giá cổ phiếu." },
            { title: "2. Kết quả kinh doanh Big Tech / Doanh nghiệp vượt kỳ vọng", weight: "30%", desc: "Doanh thu và biên lợi nhuận tăng (đặc biệt nhóm AI/Bán dẫn) kéo chỉ số lập đỉnh." },
            { title: "3. Dữ liệu việc làm & Kinh tế hạ cánh mềm", weight: "20%", desc: "Lạm phát giảm mà không suy thoái là kịch bản lý tưởng nhất cho chứng khoán." },
            { title: "4. Dòng tiền quỹ & Tâm lý Risk-on", weight: "20%", desc: "Vốn đổ mạnh vào các ETF chỉ số lớn khi thị trường ổn định." }
          ]
        : [
            { title: "1. NHTW đồng tiền đứng trước (EUR/GBP) cứng rắn hơn Fed", weight: "35%", desc: "Chênh lệch lãi suất thu hẹp về phía có lợi cho EUR/GBP kéo cặp tiền tăng." },
            { title: "2. Đồng USD (DXY) suy yếu", weight: "30%", desc: "Tin kinh tế Mỹ yếu hoặc Fed ôn hòa làm USD giảm, đẩy EURUSD/GBPUSD đi lên." },
            { title: "3. Dữ liệu PMI / GDP Khu vực Eurozone & Anh tích cực", weight: "20%", desc: "Kinh tế châu Âu khởi sắc hỗ trợ dòng vốn quay lại đồng tiền bản địa." },
            { title: "4. Tâm lý ưa rủi ro toàn cầu (Risk-on)", weight: "15%", desc: "Khi thị trường bớt lo ngại khủng hoảng, vốn giảm trú ẩn vào USD." }
          ]),
    bearDrivers: isEnergy
      ? [
          { title: "1. OPEC+ tăng sản lượng hoặc bất đồng nội bộ", weight: "30%", desc: "Nguồn cung tăng nhanh hơn cầu khiến giá dầu chịu áp lực giảm kéo dài." },
          { title: "2. Tồn kho dầu Mỹ (EIA) tăng vọt", weight: "25%", desc: "Dấu hiệu dư cung hoặc nhu cầu tiêu thụ năng lượng đang suy yếu." },
          { title: "3. Nguy cơ suy thoái kinh tế toàn cầu", weight: "25%", desc: "PMI sản xuất yếu tại Mỹ/Trung Quốc làm giảm kỳ vọng tiêu thụ dầu." },
          { title: "4. Đồng USD tăng mạnh / Hạ nhiệt xung đột", weight: "20%", desc: "USD mạnh làm dầu đắt hơn với nước nhập khẩu và rút bớt phần bù rủi ro." }
        ]
      : (isIndex
        ? [
            { title: "1. Fed giữ lãi suất cao / Lợi suất US10Y tăng mạnh", weight: "30%", desc: "Chi phí vay cao ăn mòn lợi nhuận doanh nghiệp và hút vốn sang trái phiếu." },
            { title: "2. Lợi nhuận doanh nghiệp giảm hoặc dự báo yếu", weight: "30%", desc: "Các công ty đầu tàu hạ triển vọng tăng trưởng gây bán tháo diện rộng." },
            { title: "3. Nguy cơ suy thoái hoặc lạm phát quay lại", weight: "25%", desc: "Dữ liệu xấu làm dấy lên lo ngại đình lạm (Stagflation)." },
            { title: "4. Bất ổn địa chính trị / Tâm lý Risk-off", weight: "15%", desc: "Nhà đầu tư rút khỏi cổ phiếu chuyển sang tiền mặt, USD và Vàng." }
          ]
        : [
            { title: "1. Fed giữ lãi suất cao hơn ECB / BoE", weight: "35%", desc: "Lợi thế lãi suất nghiêng về USD khiến dòng tiền ưu tiên nắm giữ USD." },
            { title: "2. Đồng USD (DXY) tăng mạnh", weight: "30%", desc: "Số liệu việc làm/lạm phát Mỹ nóng đẩy DXY lên và ép EURUSD/GBPUSD giảm." },
            { title: "3. Kinh tế Eurozone / Anh suy yếu hoặc khủng hoảng năng lượng", weight: "20%", desc: "PMI/GDP kém buộc ECB hoặc BoE sớm hạ lãi suất." },
            { title: "4. Tâm lý phòng thủ (Risk-off)", weight: "15%", desc: "Biến động thị trường đẩy vốn quay về đồng USD trú ẩn." }
          ]),
    tableRows: [
      {
        factor: "Động lực Vĩ mô chính",
        weight: "40%",
        bullWhen: "Chính sách tiền tệ / nguồn cung ủng hộ chiều mua của tài sản.",
        bearWhen: "Yếu tố vĩ mô đảo chiều gây áp lực rút vốn hoặc dư cung.",
        watch: isEnergy ? "OPEC+, Tồn kho EIA" : "Fed, ECB/BoE, US10Y, DXY",
        impact: "Rất mạnh",
        impactClass: "dd-impact-critical"
      },
      {
        factor: "Tin tức Kinh tế Định kỳ",
        weight: "35%",
        bullWhen: "Dữ liệu công bố thực tế tốt hơn kỳ vọng theo hướng hỗ trợ giá.",
        bearWhen: "Dữ liệu xấu bất ngờ hoặc tạo lợi thế cho phe đối nghịch (USD).",
        watch: "Lịch kinh tế tab 📅 (CPI, NFP, PMI, GDP)",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      },
      {
        factor: "Kỹ thuật & Dòng tiền (VZO + OBV)",
        weight: "25%",
        bullWhen: "Giá trên EMA20/50, VZO móc lên, OBV mây xanh xác nhận cầu.",
        bearWhen: "Giá mất EMA20/50, VZO móc xuống, OBV chuyển mây đỏ.",
        watch: "Tab Biểu Đồ Kèm VZO & OBV + Pivot S1/R1",
        impact: "Mạnh",
        impactClass: "dd-impact-high"
      }
    ],
    widgets: [
      { id: "dd_widget_1", title: `📈 Biểu Đồ Tổng Quan ${symbol.code} (12 Tháng)`, symbol: symbol.tv_symbol, note: "Quan sát xu hướng khung lớn trước khi quyết định vị thế." },
      { id: "dd_widget_2", title: "💵 Chỉ Số USD (DXY) — Thước Đo Sức Mạnh Tiền Tệ", symbol: "TVC:DXY", note: "Theo dõi biến động đồng USD tác động lên thị trường." }
    ],
    checklist: [
      "Kiểm tra lịch tin kinh tế mạnh trong ngày ở tab 📅 bên phải.",
      "Ưu tiên giao dịch thuận chiều xu hướng chính và đồng thuận VZO + OBV.",
      "Đặt Stop Loss theo ATR và đảm bảo tỷ lệ Rủi ro / Lợi nhuận tối thiểu 1:1.5."
    ]
  };
}

function buildDeepDiveLiveMetricsHtml() {
  const m = latestAnalysis;
  const price = m ? m.price : (currentSymbol.live_price || currentSymbol.base_price);
  const dec = currentSymbol.decimals;
  const vzoText = m ? `${m.vzoNow >= 0 ? "+" : ""}${m.vzoNow.toFixed(1)} (${m.vzoHookUp ? "Móc lên" : "Móc xuống"})` : "Đang tính...";
  const obvText = m ? `${m.obvNow >= 0 ? "+" : ""}${m.obvNow.toFixed(2)} (${m.obvNow >= 0 ? "Mây xanh" : "Mây đỏ"})` : "Đang tính...";
  const rsiText = m ? `${m.rsi14.toFixed(1)} (${m.rsi14 >= 70 ? "Quá mua" : m.rsi14 <= 30 ? "Quá bán" : (m.rsi14 >= 50 ? "Khỏe" : "Yếu")})` : "Đang tính...";
  const trendText = m ? (m.price >= m.ema20 && m.ema20 >= m.ema50 ? "🟢 Tăng (Trên EMA20/50)" : (m.price < m.ema20 && m.ema20 < m.ema50 ? "🔴 Giảm (Dưới EMA20/50)" : "🟡 Giằng co")) : "Đang tải...";

  return `
    <div class="dd-live-metric">
      <div class="dd-live-metric-label">Giá ${currentSymbol.code} (${liveStatusInfo.isLive ? "Live" : "Tham chiếu"})</div>
      <div class="dd-live-metric-val">${price.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}</div>
    </div>
    <div class="dd-live-metric">
      <div class="dd-live-metric-label">Xu Hướng EMA 20 / 50</div>
      <div class="dd-live-metric-val" style="font-family: inherit; font-size: 13px;">${trendText}</div>
    </div>
    <div class="dd-live-metric">
      <div class="dd-live-metric-label">Chỉ Báo VZO (Khối lượng)</div>
      <div class="dd-live-metric-val ${m && m.vzoHookUp ? "text-green" : "text-red"}">${vzoText}</div>
    </div>
    <div class="dd-live-metric">
      <div class="dd-live-metric-label">Chỉ Báo OBV (Áp lực tiền)</div>
      <div class="dd-live-metric-val ${m && m.obvNow >= 0 ? "text-green" : "text-red"}">${obvText}</div>
    </div>
    <div class="dd-live-metric">
      <div class="dd-live-metric-label">Động Lượng RSI (14)</div>
      <div class="dd-live-metric-val ${m && m.rsi14 >= 50 ? "text-green" : "text-red"}">${rsiText}</div>
    </div>
  `;
}

function updateDeepDiveLiveStrip() {
  const strip = document.getElementById("dd_live_strip");
  if (strip) {
    strip.innerHTML = buildDeepDiveLiveMetricsHtml();
  }
}

function renderDeepDive() {
  const container = document.getElementById("deep_dive_container");
  if (!container) return;

  const profile = getDeepDiveProfileForSymbol(currentSymbol);

  const renderDriverItems = (items) => items.map(item => `
    <div class="dd-driver-item">
      <div class="dd-driver-item-title">
        <span>${item.title}</span>
        <span class="dd-weight-badge">Trọng số ${item.weight}</span>
      </div>
      <div class="dd-driver-item-desc">${item.desc}</div>
    </div>
  `).join("");

  const renderTableRows = (rows) => rows.map(r => `
    <tr>
      <td>
        <div style="font-weight: 800; color: #ffffff;">${r.factor}</div>
        <span class="dd-weight-badge">Trọng số ${r.weight}</span>
      </td>
      <td style="color: #86efac;">${r.bullWhen}</td>
      <td style="color: #fca5a5;">${r.bearWhen}</td>
      <td style="color: #cbd5e1; font-weight: 600;">${r.watch}</td>
      <td><span class="dd-impact-pill ${r.impactClass}">${r.impact}</span></td>
    </tr>
  `).join("");

  const renderWidgetCards = (widgets) => widgets.map(w => `
    <div class="macro-card">
      <div class="macro-card-header">
        <div>
          <div class="macro-card-title">${w.title}</div>
          <div class="macro-card-subtitle">${w.note}</div>
        </div>
      </div>
      <div class="macro-chart-box" id="${w.id}"></div>
    </div>
  `).join("");

  container.innerHTML = `
    <!-- 1. HERO BANNER + CHỈ SỐ LIVE HIỆN TẠI -->
    <div class="macro-hero-banner">
      <div style="flex: 1; min-width: 280px;">
        <div class="macro-hero-title">
          <span style="font-size: 26px;">${currentSymbol.icon}</span>
          <span>${profile.title}</span>
        </div>
        <div class="macro-hero-sub">${profile.subtitle}</div>
        <div class="dd-live-strip" id="dd_live_strip">
          ${buildDeepDiveLiveMetricsHtml()}
        </div>
      </div>
      <div>
        <div class="macro-score-badge" style="border-color: #38bdf8; color: #38bdf8; background: rgba(56, 189, 248, 0.12);">
          <span>${profile.focusBadge}</span>
        </div>
      </div>
    </div>

    <!-- 2. HAI CỘT ĐỐI CHIẾU: YẾU TỐ LÀM TĂNG GIÁ vs YẾU TỐ LÀM HẠ GIÁ -->
    <div class="dd-drivers-grid">
      <div class="dd-driver-card bull">
        <div class="macro-card-header" style="margin-bottom: 4px;">
          <div>
            <div class="macro-card-title" style="color: #00e676;">🟢 YẾU TỐ ĐẨY ${currentSymbol.code} TĂNG GIÁ</div>
            <div class="macro-card-subtitle">Các điều kiện thuận lợi cho kịch bản MUA (LONG)</div>
          </div>
          <span class="macro-impact-tag impact-bullish">TĂNG GIÁ</span>
        </div>
        <div class="dd-driver-list">
          ${renderDriverItems(profile.bullDrivers)}
        </div>
      </div>

      <div class="dd-driver-card bear">
        <div class="macro-card-header" style="margin-bottom: 4px;">
          <div>
            <div class="macro-card-title" style="color: #ff5252;">🔴 YẾU TỐ ÉP ${currentSymbol.code} HẠ GIÁ</div>
            <div class="macro-card-subtitle">Các rủi ro / áp lực kích hoạt kịch bản BÁN (SHORT)</div>
          </div>
          <span class="macro-impact-tag impact-bearish">HẠ GIÁ</span>
        </div>
        <div class="dd-driver-list">
          ${renderDriverItems(profile.bearDrivers)}
        </div>
      </div>
    </div>

    <!-- 3. BẢNG PHÂN TÍCH CHUYÊN SÂU RIÊNG -->
    <div class="dd-table-card">
      <div class="macro-card-header" style="margin-bottom: 0;">
        <div>
          <div class="macro-card-title">📋 BẢNG MA TRẬN PHÂN TÍCH CHUYÊN SÂU: ${currentSymbol.code}</div>
          <div class="macro-card-subtitle">Đối chiếu điều kiện tăng/giảm, mức trọng số và các chỉ báo cần theo dõi trước khi vào lệnh</div>
        </div>
        <span class="macro-impact-tag impact-neutral">BẢNG CHUẨN PRO</span>
      </div>
      <div class="dd-table-wrap">
        <table class="dd-analysis-table">
          <thead>
            <tr>
              <th style="width: 19%;">Yếu tố cốt lõi</th>
              <th style="width: 24%;">🟢 Khi nào đẩy GIÁ TĂNG</th>
              <th style="width: 24%;">🔴 Khi nào ép GIÁ GIẢM</th>
              <th style="width: 21%;">📡 Chỉ số / Tin theo dõi</th>
              <th style="width: 12%;">Mức độ</th>
            </tr>
          </thead>
          <tbody>
            ${renderTableRows(profile.tableRows)}
          </tbody>
        </table>
      </div>
    </div>

    <!-- 4. BIỂU ĐỒ TƯƠNG QUAN LIVE & CHECKLIST THỰC CHIẾN -->
    <div class="macro-grid">
      ${renderWidgetCards(profile.widgets)}
    </div>

    <div class="dd-table-card" style="border-color: rgba(8, 153, 129, 0.5);">
      <div class="macro-card-title" style="color: #00e5ff; margin-bottom: 10px;">
        🎯 CHECKLIST 3 BƯỚC GIAO DỊCH ${currentSymbol.code} CHO TRADER QUANG
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px; font-size: 13px; color: #e2e8f0; line-height: 1.5;">
        ${profile.checklist.map((step, idx) => `<div><b>Bước ${idx + 1}:</b> ${step}</div>`).join("")}
      </div>
    </div>
  `;

  profile.widgets.forEach(w => {
    renderTradingViewMiniOverview(w.id, w.symbol);
  });
}

function renderTradingViewMiniOverview(containerId, tvSymbol) {
  const target = document.getElementById(containerId);
  if (!target) return;
  target.innerHTML = "";
  
  const script = document.createElement("script");
  script.type = "text/javascript";
  script.src = "https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js";
  script.async = true;
  script.innerHTML = JSON.stringify({
    "symbol": tvSymbol,
    "width": "100%",
    "height": "100%",
    "locale": "vi_VN",
    "dateRange": "12M",
    "colorTheme": "dark",
    "isTransparent": false,
    "autosize": true,
    "largeChartUrl": ""
  });
  target.appendChild(script);
}

// 13. KHỞI CHẠY HỆ THỐNG KHI TẢI TRANG
window.addEventListener("DOMContentLoaded", () => {
  checkAuthStatus();
  renderWatchlist();
  renderSignalsAndIntelligence();
  renderBottomTickerTape();
  loadRealMarketFeedForActiveSymbol();
  refreshWatchlistLiveQuotes();
  watchlistPollTimer = setInterval(refreshWatchlistLiveQuotes, 6000);
  
  const pwdInput = document.getElementById("lock_password_input");
  if (pwdInput) {
    pwdInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleUnlock();
    });
  }
  
  // Tự động resize canvas khi thay đổi kích thước cửa sổ
  window.addEventListener("resize", () => {
    if (activeChartView === "vzo_obv") {
      redrawVzoObvCanvasesOnly();
    }
  });
});
