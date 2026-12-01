"""
TRADE QUANG - Quant Trading Terminal & Market Prediction Web App
Hệ thống theo dõi và phân tích thị trường chuyên nghiệp dành cho Trader.
Hỗ trợ: XAUUSD, USOIL, EURUSD, USTEC, BTCUSD và các tài sản tài chính toàn cầu.
"""

import streamlit as st
import pandas as pd
import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit.components.v1 as components
from datetime import datetime

# Cấu hình trang Streamlit (Phải luôn nằm đầu tiên)
st.set_page_config(
    page_title="TRADE QUANG | Quant Trading Terminal",
    page_icon="📈",
    layout="wide",
    initial_sidebar_state="expanded"
)

# Nạp các module tiện ích
from utils.auth_manager import render_login_screen, change_password, load_config, save_config
from utils.data_engine import (
    DEFAULT_SYMBOLS,
    INTERVAL_MAP,
    fetch_market_data,
    calculate_indicators,
    calculate_pivot_points,
    analyze_market_consensus
)
from utils.tradingview_widgets import (
    get_tradingview_chart_html,
    get_tradingview_technical_analysis_html,
    get_tradingview_ticker_tape_html,
    get_tradingview_economic_calendar_html
)

# 1. KIỂM TRA BẢO MẬT & ĐĂNG NHẬP
if "authenticated" not in st.session_state:
    st.session_state["authenticated"] = False

if not st.session_state["authenticated"]:
    render_login_screen()
    st.stop()

# 2. CSS TÙY BIẾN GIAO DIỆN PRO TRADER TERMINAL
st.markdown("""
<style>
    /* Tổng thể nền và font */
    .stApp {
        background-color: #0B0E14;
        color: #EAECEF;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    
    /* Ẩn header mặc định của streamlit để tối đa không gian màn hình */
    header[data-testid="stHeader"] {
        background-color: rgba(11, 14, 20, 0.95);
    }
    
    /* Tùy biến sidebar */
    section[data-testid="stSidebar"] {
        background-color: #121620;
        border-right: 1px solid #1E2330;
    }
    
    /* Card thông tin cao cấp */
    .terminal-card {
        background: linear-gradient(145deg, #151922, #10131B);
        border: 1px solid #232A3B;
        border-radius: 10px;
        padding: 16px 20px;
        margin-bottom: 15px;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.35);
    }
    
    /* Card tín hiệu cốt lõi phát sáng */
    .signal-card {
        background: linear-gradient(135deg, #131A29, #0D111A);
        border-radius: 12px;
        padding: 20px 24px;
        margin-bottom: 18px;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5);
    }
    
    /* Badge đánh giá xu hướng */
    .trend-badge {
        display: inline-block;
        padding: 6px 16px;
        border-radius: 20px;
        font-weight: 800;
        font-size: 16px;
        letter-spacing: 0.8px;
        text-transform: uppercase;
    }
    
    /* Box kế hoạch trade */
    .trade-plan-box {
        background-color: rgba(22, 28, 40, 0.8);
        border: 1px solid #28334A;
        border-radius: 8px;
        padding: 14px 16px;
        margin-top: 12px;
    }
    
    /* Nút chọn mã giao dịch ở sidebar */
    .symbol-btn {
        display: block;
        width: 100%;
        padding: 10px 14px;
        margin-bottom: 8px;
        background-color: #181D28;
        border: 1px solid #242C3D;
        border-radius: 8px;
        color: #E2E8F0;
        text-decoration: none;
        transition: all 0.2s ease;
    }
    .symbol-btn:hover {
        background-color: #202738;
        border-color: #00D47E;
    }
    
    /* Metric pill */
    .metric-pill {
        display: inline-block;
        padding: 3px 8px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 600;
    }
    .metric-pill-green { background: rgba(0, 212, 126, 0.15); color: #00D47E; }
    .metric-pill-red { background: rgba(255, 59, 105, 0.15); color: #FF3B69; }
</style>
""", unsafe_allow_html=True)

# 3. KHỞI TẠO STATE
config = load_config()
if "current_symbol_key" not in st.session_state:
    st.session_state["current_symbol_key"] = "XAUUSD"

if "current_timeframe" not in st.session_state:
    st.session_state["current_timeframe"] = "1h"

# 4. THANH BĂNG CHUYỀN GIÁ TRÊN ĐẦU TRANG (Real-Time Ticker Tape)
symbols_dict = DEFAULT_SYMBOLS.copy()
# Tích hợp các mã custom nếu có
for cs in config.get("custom_symbols", []):
    symbols_dict[cs["code"]] = cs

ticker_tape_list = [
    {"code": k, "tv_symbol": v["tv_symbol"]}
    for k, v in symbols_dict.items()
]
components.html(get_tradingview_ticker_tape_html(ticker_tape_list[:7]), height=46)

# 5. SIDEBAR DỌC BÊN TRÁI - DANH SÁCH MÃ GIAO DỊCH
with st.sidebar:
    st.markdown("""
    <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 5px;">
        <span style="font-size: 26px;">📈</span>
        <div>
            <div style="font-size: 19px; font-weight: 800; color: #FFFFFF; letter-spacing: 0.5px;">TRADE QUANG</div>
            <div style="font-size: 11px; color: #00D47E; font-weight: 600;">PRO QUANT TERMINAL</div>
        </div>
    </div>
    """, unsafe_allow_html=True)
    st.markdown("---")

    # Bộ lọc danh mục
    category_filter = st.selectbox(
        "📂 Danh mục tài sản:",
        ["Tất cả danh mục", "Hàng hóa (Vàng, Dầu)", "Ngoại hối (Forex)", "Chỉ số (Indices)", "Tiền số (Crypto)"],
        index=0
    )

    st.markdown("### 🎯 Danh sách mã theo dõi:")
    
    # Lọc danh sách mã theo danh mục
    for code, info in symbols_dict.items():
        cat = info.get("category", "")
        if category_filter == "Hàng hóa (Vàng, Dầu)" and "Hàng hóa" not in cat:
            continue
        if category_filter == "Ngoại hối (Forex)" and "Ngoại hối" not in cat:
            continue
        if category_filter == "Chỉ số (Indices)" and "Chỉ số" not in cat:
            continue
        if category_filter == "Tiền số (Crypto)" and "Tiền số" not in cat:
            continue

        is_active = (st.session_state["current_symbol_key"] == code)
        btn_type = "primary" if is_active else "secondary"
        
        btn_label = f"{info['icon']}  {code}  —  {info['name'].split('(')[0].strip()}"
        if st.button(btn_label, key=f"btn_sym_{code}", type=btn_type, use_container_width=True):
            st.session_state["current_symbol_key"] = code
            st.rerun()

    st.markdown("---")
    
    # Lựa chọn khung thời gian tính toán
    st.markdown("⏱️ **Khung thời gian phân tích:**")
    tf_options = list(INTERVAL_MAP.keys())
    tf_labels = [INTERVAL_MAP[k]["label"] for k in tf_options]
    cur_idx = tf_options.index(st.session_state["current_timeframe"]) if st.session_state["current_timeframe"] in tf_options else 1
    selected_tf_label = st.selectbox("Khung nến:", tf_labels, index=cur_idx)
    selected_tf = tf_options[tf_labels.index(selected_tf_label)]
    if selected_tf != st.session_state["current_timeframe"]:
        st.session_state["current_timeframe"] = selected_tf
        st.rerun()

    st.markdown("---")
    
    # Thêm mã theo dõi mới
    with st.expander("➕ Thêm mã giao dịch mới"):
        with st.form("add_symbol_form", clear_on_submit=True):
            new_code = st.text_input("Mã (VD: SOLUSD, AUDUSD):").upper().strip()
            new_name = st.text_input("Tên hiển thị (VD: Solana / USD):").strip()
            new_tv = st.text_input("TradingView Symbol (VD: BINANCE:SOLUSDT):").strip()
            new_yf = st.text_input("Yahoo Finance Ticker (VD: SOL-USD):").strip()
            submitted = st.form_submit_button("Lưu mã này")
            if submitted and new_code and new_tv and new_yf:
                new_item = {
                    "code": new_code,
                    "name": new_name or new_code,
                    "category": "Tùy chọn",
                    "tv_symbol": new_tv,
                    "yf_symbol": new_yf,
                    "decimals": 2,
                    "unit": "USD",
                    "icon": "📌"
                }
                config_customs = config.get("custom_symbols", [])
                config_customs.append(new_item)
                config["custom_symbols"] = config_customs
                save_config(config)
                st.success(f"Đã thêm mã {new_code}!")
                st.rerun()

    # Quản lý tài khoản & Mật khẩu
    with st.expander("⚙️ Đổi mật khẩu & Bảo mật"):
        with st.form("change_pwd_form", clear_on_submit=True):
            old_p = st.text_input("Mật khẩu hiện tại:", type="password")
            new_p = st.text_input("Mật khẩu mới (≥ 6 ký tự):", type="password")
            btn_chg = st.form_submit_button("Xác nhận đổi")
            if btn_chg:
                success, msg = change_password(old_p, new_p)
                if success:
                    st.success(msg)
                else:
                    st.error(msg)
        
        if st.button("🚪 Đăng xuất khỏi Terminal", use_container_width=True):
            st.session_state["authenticated"] = False
            st.rerun()

    st.markdown(
        f"""
        <div style="font-size: 11px; color: #64748B; text-align: center; margin-top: 20px;">
            Hệ thống phân tích giao dịch cá nhân Quang<br>
            Cập nhật: {datetime.now().strftime('%H:%M:%S - %d/%m/%Y')}
        </div>
        """,
        unsafe_allow_html=True
    )

# 6. KHU VỰC NỘI DUNG CHÍNH (MAIN DASHBOARD)
current_key = st.session_state["current_symbol_key"]
symbol_info = symbols_dict.get(current_key, DEFAULT_SYMBOLS["XAUUSD"])
current_tf = st.session_state["current_timeframe"]

# Tải dữ liệu thị trường và tính toán chỉ báo
with st.spinner(f"Đang đồng bộ dữ liệu thị trường cho {current_key}..."):
    df_raw = fetch_market_data(symbol_info["yf_symbol"], current_tf)
    if not df_raw.empty:
        df = calculate_indicators(df_raw)
        pivots = calculate_pivot_points(df)
        analysis = analyze_market_consensus(df, pivots)
    else:
        df = pd.DataFrame()
        pivots = {}
        analysis = {
            "verdict": "ĐANG TẢI THỊ TRƯỜNG",
            "score_bullish": 50,
            "score_bearish": 50,
            "color": "#F59E0B",
            "sentiment": "NEUTRAL",
            "reasons": ["Dữ liệu nến đang được cập nhật."],
            "trade_plan": None,
            "metrics": {"close": 0, "change_pct": 0, "rsi": 50, "macd": 0, "atr": 0}
        }

metrics = analysis.get("metrics", {})
cur_price = metrics.get("close", 0)
change_pct = metrics.get("change_pct", 0)
change_color = "#00D47E" if change_pct >= 0 else "#FF3B69"
change_sign = "+" if change_pct >= 0 else ""

# Header mã hiện tại
col_h1, col_h2 = st.columns([7, 3])
with col_h1:
    st.markdown(f"""
    <div style="display: flex; align-items: baseline; gap: 14px; margin-bottom: 2px;">
        <span style="font-size: 32px; font-weight: 900; color: #FFFFFF;">{symbol_info['icon']} {current_key}</span>
        <span style="font-size: 16px; color: #94A3B8; font-weight: 500;">{symbol_info['name']}</span>
        <span class="metric-pill" style="background: rgba(30, 41, 59, 0.8); color: #38BDF8; border: 1px solid #334155;">
            {symbol_info.get('category', 'Tài sản')}
        </span>
    </div>
    """, unsafe_allow_html=True)
with col_h2:
    st.markdown(f"""
    <div style="text-align: right;">
        <span style="font-size: 28px; font-weight: 800; color: #FFFFFF;">
            {cur_price:,.{symbol_info.get('decimals', 2)}f}
        </span>
        <span style="font-size: 13px; color: #94A3B8;"> {symbol_info.get('unit', '')}</span>
        <div style="font-size: 14px; font-weight: 700; color: {change_color};">
            {change_sign}{change_pct:.2f}% (24h)
        </div>
    </div>
    """, unsafe_allow_html=True)

# 7. HỘP KẾT LUẬN XU HƯỚNG & KẾ HOẠCH TRADE ĐỀ XUẤT (THE SIGNAL & DECISION MATRIX)
verdict = analysis["verdict"]
verdict_color = analysis["color"]
bull_score = analysis["score_bullish"]
bear_score = analysis["score_bearish"]
plan = analysis.get("trade_plan", {})

st.markdown(f"""
<div class="signal-card" style="border: 2px solid {verdict_color};">
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div>
            <div style="font-size: 13px; color: #94A3B8; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">
                ĐÁNH GIÁ XU HƯỚNG TỔNG HỢP ({INTERVAL_MAP[current_tf]['label'].split('(')[0].strip()})
            </div>
            <div style="margin-top: 6px;">
                <span class="trend-badge" style="background-color: {verdict_color}22; color: {verdict_color}; border: 1.5px solid {verdict_color};">
                    {verdict}
                </span>
            </div>
        </div>
        <div style="min-width: 260px;">
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 5px; font-weight: 700;">
                <span style="color: #00D47E;">TĂNG: {bull_score}%</span>
                <span style="color: #FF3B69;">GIẢM: {bear_score}%</span>
            </div>
            <div style="height: 10px; width: 100%; background: #FF3B69; border-radius: 5px; overflow: hidden;">
                <div style="height: 100%; width: {bull_score}%; background: #00D47E;"></div>
            </div>
        </div>
    </div>
</div>
""", unsafe_allow_html=True)

# Kế hoạch giao dịch thực chiến
if plan:
    col_p1, col_p2, col_p3, col_p4 = st.columns(4)
    with col_p1:
        st.markdown(f"""
        <div class="terminal-card" style="border-left: 4px solid #38BDF8;">
            <div style="font-size: 11px; color: #94A3B8; text-transform: uppercase;">Chiến Lược Đề Xuất</div>
            <div style="font-size: 18px; font-weight: 800; color: #FFFFFF; margin-top: 4px;">{plan.get('type')}</div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 2px;">Vùng vào: <b>{plan.get('entry', 0):,.2f}</b></div>
        </div>
        """, unsafe_allow_html=True)
    with col_p2:
        st.markdown(f"""
        <div class="terminal-card" style="border-left: 4px solid #FF3B69;">
            <div style="font-size: 11px; color: #94A3B8; text-transform: uppercase;">Cắt Lỗ (Stop Loss)</div>
            <div style="font-size: 18px; font-weight: 800; color: #FF3B69; margin-top: 4px;">{plan.get('sl', 0):,.2f}</div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 2px;">Rủi ro: -{plan.get('risk_pips', 0):,.2f} pts</div>
        </div>
        """, unsafe_allow_html=True)
    with col_p3:
        st.markdown(f"""
        <div class="terminal-card" style="border-left: 4px solid #00D47E;">
            <div style="font-size: 11px; color: #94A3B8; text-transform: uppercase;">Chốt Lời 1 (TP1)</div>
            <div style="font-size: 18px; font-weight: 800; color: #00D47E; margin-top: 4px;">{plan.get('tp1', 0):,.2f}</div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 2px;">Tỷ lệ: R:R 1:1.5</div>
        </div>
        """, unsafe_allow_html=True)
    with col_p4:
        st.markdown(f"""
        <div class="terminal-card" style="border-left: 4px solid #A855F7;">
            <div style="font-size: 11px; color: #94A3B8; text-transform: uppercase;">Chốt Lời 2 (TP2 - Kèo dài)</div>
            <div style="font-size: 18px; font-weight: 800; color: #A855F7; margin-top: 4px;">{plan.get('tp2', 0):,.2f}</div>
            <div style="font-size: 12px; color: #94A3B8; margin-top: 2px;">Tỷ lệ: R:R 1:3.0</div>
        </div>
        """, unsafe_allow_html=True)

    st.info(f"💡 **Lời khuyên thực chiến cho Quang:** {plan.get('advice')}")

# 8. KHU VỰC BIỂU ĐỒ TRỰC TIẾP & CÔNG CỤ PHÂN TÍCH
tab_chart_live, tab_chart_quant, tab_gauge, tab_calendar = st.tabs([
    "📊 Biểu Đồ TradingView Pro Live (Nét Nhất & Đủ Công Cụ)",
    "📈 Biểu Đồ Quant Matrix (Plotly Đa Chỉ Báo)",
    "🧭 Đồng Hồ Đánh Giá TradingView (Gauges)",
    "📅 Lịch Tin Tức Kinh Tế (Economic Calendar)"
])

with tab_chart_live:
    # Nhúng TradingView Advanced Real-Time Chart
    components.html(
        get_tradingview_chart_html(symbol_info["tv_symbol"], interval=current_tf, height=640),
        height=650
    )
    st.caption("✨ Biểu đồ TradingView trực tiếp từ các sàn giao dịch quốc tế (OANDA, BINANCE, TVC). Đầy đủ công cụ vẽ Trendline, Fibonacci, nến Real-time và hàng trăm chỉ báo.")

with tab_chart_quant:
    if not df.empty and len(df) >= 20:
        fig = make_subplots(
            rows=3, cols=1,
            shared_xaxes=True,
            vertical_spacing=0.04,
            row_heights=[0.60, 0.20, 0.20],
            subplot_titles=(f"Nến Nhật & Đường Trung Bình Động EMA ({current_key})", "Động Lượng RSI (14)", "Chỉ Báo MACD (12, 26, 9)")
        )

        # Candlestick
        fig.add_trace(
            go.Candlestick(
                x=df.index,
                open=df['Open'], high=df['High'], low=df['Low'], close=df['Close'],
                name="Nến Giá",
                increasing_line_color="#00D47E",
                decreasing_line_color="#FF3B69"
            ),
            row=1, col=1
        )

        # EMAs
        fig.add_trace(go.Scatter(x=df.index, y=df['EMA20'], line=dict(color='#F59E0B', width=1.5), name="EMA 20"), row=1, col=1)
        fig.add_trace(go.Scatter(x=df.index, y=df['EMA50'], line=dict(color='#38BDF8', width=1.5), name="EMA 50"), row=1, col=1)
        if 'EMA200' in df.columns:
            fig.add_trace(go.Scatter(x=df.index, y=df['EMA200'], line=dict(color='#A855F7', width=2), name="EMA 200 (Dài hạn)"), row=1, col=1)

        # Bollinger Bands
        fig.add_trace(go.Scatter(x=df.index, y=df['BB_Upper'], line=dict(color='rgba(255,255,255,0.2)', width=1, dash='dot'), name="BB Upper"), row=1, col=1)
        fig.add_trace(go.Scatter(x=df.index, y=df['BB_Lower'], line=dict(color='rgba(255,255,255,0.2)', width=1, dash='dot'), fill='tonexty', fillcolor='rgba(255,255,255,0.03)', name="BB Lower"), row=1, col=1)

        # RSI Subplot
        fig.add_trace(go.Scatter(x=df.index, y=df['RSI'], line=dict(color='#38BDF8', width=1.5), name="RSI (14)"), row=2, col=1)
        fig.add_hline(y=70, line_dash="dash", line_color="#FF3B69", row=2, col=1)
        fig.add_hline(y=30, line_dash="dash", line_color="#00D47E", row=2, col=1)

        # MACD Subplot
        fig.add_trace(go.Scatter(x=df.index, y=df['MACD'], line=dict(color='#00D47E', width=1.5), name="MACD"), row=3, col=1)
        fig.add_trace(go.Scatter(x=df.index, y=df['MACD_Signal'], line=dict(color='#FF3B69', width=1.5), name="Signal"), row=3, col=1)
        colors_hist = ['#00D47E' if val >= 0 else '#FF3B69' for val in df['MACD_Hist']]
        fig.add_trace(go.Bar(x=df.index, y=df['MACD_Hist'], marker_color=colors_hist, name="Histogram"), row=3, col=1)

        fig.update_layout(
            template="plotly_dark",
            paper_bgcolor="#0E1117",
            plot_bgcolor="#0E1117",
            height=700,
            margin=dict(l=20, r=20, t=40, b=20),
            xaxis_rangeslider_visible=False,
            legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="right", x=1)
        )
        st.plotly_chart(fig, use_container_width=True)
    else:
        st.warning("Đang tải dữ liệu biểu đồ nến...")

with tab_gauge:
    col_g1, col_g2 = st.columns([6, 4])
    with col_g1:
        st.markdown("#### 🧭 Đồng Hồ Phân Tích TradingView")
        components.html(
            get_tradingview_technical_analysis_html(symbol_info["tv_symbol"], interval=current_tf, height=450),
            height=460
        )
    with col_g2:
        st.markdown("#### 📋 Luận Điểm Đánh Giá Định Lượng")
        for reason in analysis.get("reasons", []):
            st.markdown(reason)

with tab_calendar:
    st.markdown("#### 📅 Lịch Sự Kiện & Tin Tức Kinh Tế Toàn Cầu")
    st.caption("Theo dõi tin tức CPI, Lãi suất FED, Báo cáo việc làm phi nông nghiệp (NFP), OPEC để tránh bão giá.")
    components.html(get_tradingview_economic_calendar_html(height=520), height=530)

# 9. BẢNG MA TRẬN CHỈ SỐ KỸ THUẬT & CÁC VÙNG CẢN THEO PIVOT POINTS
st.markdown("---")
st.subheader("📐 Bảng Chi Tiết Chỉ Số Kỹ Thuật & Các Vùng Hỗ Trợ / Kháng Cự")

col_m1, col_m2 = st.columns([5, 5])

with col_m1:
    st.markdown("##### 📊 Chỉ Số Kỹ Thuật Then Chốt")
    table_indicators = [
        {"Chỉ số": "RSI (14)", "Giá trị": f"{metrics.get('rsi', 0):.2f}", "Trạng thái": "Quá mua" if metrics.get('rsi', 0) > 70 else ("Quá bán" if metrics.get('rsi', 0) < 30 else "Bình thường")},
        {"Chỉ số": "MACD", "Giá trị": f"{metrics.get('macd', 0):.4f}", "Trạng thái": "Tăng (Bullish)" if metrics.get('macd', 0) > metrics.get('macd_signal', 0) else "Giảm (Bearish)"},
        {"Chỉ số": "EMA 20", "Giá trị": f"{metrics.get('ema20', 0):,.2f}", "Trạng thái": "Giá nằm trên EMA20" if cur_price > metrics.get('ema20', 0) else "Giá nằm dưới EMA20"},
        {"Chỉ số": "EMA 50", "Giá trị": f"{metrics.get('ema50', 0):,.2f}", "Trạng thái": "Giá nằm trên EMA50" if cur_price > metrics.get('ema50', 0) else "Giá nằm dưới EMA50"},
        {"Chỉ số": "EMA 200 (Dài hạn)", "Giá trị": f"{metrics.get('ema200', 0):,.2f}", "Trạng thái": "Xu hướng Dài hạn Tăng" if cur_price > metrics.get('ema200', 0) else "Xu hướng Dài hạn Giảm"},
        {"Chỉ số": "Bollinger Bands Upper", "Giá trị": f"{metrics.get('bb_upper', 0):,.2f}", "Trạng thái": "Vùng cản trên"},
        {"Chỉ số": "Bollinger Bands Lower", "Giá trị": f"{metrics.get('bb_lower', 0):,.2f}", "Trạng thái": "Vùng đỡ dưới"},
        {"Chỉ số": "ATR (14 - Biên độ nến)", "Giá trị": f"{metrics.get('atr', 0):,.2f}", "Trạng thái": "Biên độ dao động trung bình"}
    ]
    st.dataframe(pd.DataFrame(table_indicators), use_container_width=True, hide_index=True)

with col_m2:
    st.markdown("##### 🎯 Các Vùng Cản Pivot Points (Hỗ Trợ & Kháng Cự)")
    classic = pivots.get("Classic", {})
    fib = pivots.get("Fibonacci", {})
    
    table_pivots = [
        {"Mức Cản": "Kháng cự 3 (R3)", "Classic Pivot": f"{classic.get('R3', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('R3', 0):,.2f}"},
        {"Mức Cản": "Kháng cự 2 (R2)", "Classic Pivot": f"{classic.get('R2', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('R2', 0):,.2f}"},
        {"Mức Cản": "Kháng cự 1 (R1)", "Classic Pivot": f"{classic.get('R1', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('R1', 0):,.2f}"},
        {"Mức Cản": "⭐ ĐIỂM XOAY PIVOT", "Classic Pivot": f"{classic.get('P', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('P', 0):,.2f}"},
        {"Mức Cản": "Hỗ trợ 1 (S1)", "Classic Pivot": f"{classic.get('S1', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('S1', 0):,.2f}"},
        {"Mức Cản": "Hỗ trợ 2 (S2)", "Classic Pivot": f"{classic.get('S2', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('S2', 0):,.2f}"},
        {"Mức Cản": "Hỗ trợ 3 (S3)", "Classic Pivot": f"{classic.get('S3', 0):,.2f}", "Fibonacci Pivot": f"{fib.get('S3', 0):,.2f}"}
    ]
    st.dataframe(pd.DataFrame(table_pivots), use_container_width=True, hide_index=True)
