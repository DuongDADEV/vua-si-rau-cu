"use strict";
/* Quản lý vựa sỉ rau củ — bản xem trước giao diện MySQL.
   Giao diện gọi máy chủ cùng địa chỉ qua /api/* (Vercel rewrite sang
   máy chủ dữ liệu). Không còn cấu hình/token/mật khẩu trong mã trang:
   đăng nhập thật bằng tài khoản được cấp, phiên do máy chủ giữ. */
const LS_CACHE_KEY = "vua-si-rau-cu.cache.v1"; /* dữ liệu thật lần tải thành công gần nhất */

/* ---------- Trạng thái ---------- */
let DB = null;
let section = "dashboard";
let searchText = "";
let deliveryDate = "";
let quoteCustomerFilter = "";
let quoteStatusFilter = "all";
let debtFilter = "owing"; // Công nợ: mặc định chỉ khách còn nợ, ẩn đã trả đủ
let selectedQuoteBookId = "";
let quoteItemSearch = "";
let editing = null; // {collection, id|null}
let bulkDeleteState = null; // {collection, selectedIds:Set} khi đang chọn nhiều để xoá

const SECTIONS = [
  { key: "dashboard", label: "Tổng quan", accent: "#35c759", sub: "Doanh thu, lãi, công nợ và đơn giao trong ngày" },
  { key: "quotes", label: "Báo giá tuần", accent: "#12a594", sub: "Bảng báo giá theo tuần cho từng khách, tải Excel lên và xuất Excel gửi khách" },
  { key: "purchases", label: "Nhập hàng", accent: "#e07b1a", sub: "Hàng nhập về vựa và tiền còn nợ nhà cung cấp" },
  { key: "sales", label: "Bán sỉ", accent: "#2e9e4f", sub: "Đơn bán cho khách sỉ, tính theo kg cân thực" },
  { key: "delivery", label: "Giao hàng hôm nay", accent: "#3b82c4", sub: "Tổng hợp đơn cần giao và hàng cần soạn" },
  { key: "debt", label: "Công nợ khách", accent: "#e64533", sub: "Khách còn nợ bao nhiêu, hạn trả và trạng thái nhắc nợ" },
  { key: "stock", label: "Tồn & hao hụt", accent: "#8a9b34", sub: "Hàng còn trong vựa và phần hỏng, héo" },
  { key: "profit", label: "Lãi lỗ theo ngày", accent: "#d9a400", sub: "Doanh thu trừ tiền nhập và chi phí trong ngày" },
  { key: "catalog", label: "Danh mục & Giá", accent: "#8b6fc7", sub: "Loại rau củ, giá ĐN và đơn giá hiện tại" },
  { key: "guide", label: "Hướng dẫn sử dụng", accent: "#6b8296", sub: "Cách dùng đơn giản cho người mới" }
];

/* Icon SVG tự vẽ cho từng mục (nét, không dùng thư viện ngoài) */
const ICON_PATHS = {
  dashboard: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  quotes: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  purchases: '<path d="M12 3v7"/><path d="m8.5 6.5 3.5 3.5 3.5-3.5"/><path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/><path d="M4 13h16"/>',
  sales: '<path d="M3 4h2l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h7.9a1.8 1.8 0 0 0 1.8-1.4L20.5 8H6"/><circle cx="9.5" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  delivery: '<path d="M3 7h11v9H3z"/><path d="M14 10h3.6L21 13.4V16h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/><path d="M8.8 18h6.4"/>',
  debt: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M15.5 5.2a3.5 3.5 0 0 1 0 5.9"/><path d="M17.6 14.8c2 .7 3.4 2.5 3.4 5.2"/>',
  stock: '<path d="m12 3 9 4.8-9 4.8-9-4.8Z"/><path d="m3 12.6 9 4.8 9-4.8"/><path d="m3 17 9 4.8 9-4.8"/>',
  profit: '<path d="M4 4v16h16"/><path d="M8.5 16v-4.5"/><path d="M12.5 16V8"/><path d="M16.5 16v-6.5"/>',
  catalog: '<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><circle cx="5" cy="6" r="1.1"/><circle cx="5" cy="12" r="1.1"/><circle cx="5" cy="18" r="1.1"/>',
  guide: '<path d="M12 6.2C10 4.7 7.5 4.2 4 4.2v13.6c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.2c-3.5 0-6 .5-8 2Z"/><path d="M12 6.2v13.6"/>'
};
function sectionIcon(key, cls = "nav-icon") {
  const paths = ICON_PATHS[key] || ICON_PATHS.dashboard;
  return `<span class="${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" focusable="false">${paths}</svg></span>`;
}

/* ---------- Tiện ích ---------- */
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* --- Tìm kiếm debounce + hộp thoại dùng chung (bẫy Tab, Esc, trả focus) ---
   Gõ tìm kiếm: cập nhật từ khoá ngay (tải nền vẽ lại không mất chữ) nhưng
   chỉ vẽ lại toàn trang sau khi ngừng gõ 250ms; giữ focus + vị trí con trỏ.
   Hộp thoại: mọi .modal-wrap và #tourWrap đều được bẫy Tab vòng trong hộp,
   Esc đóng hộp trên cùng (qua đúng nút Huỷ/Đóng của hộp đó, giữ nguyên
   logic đóng riêng), đóng xong trả focus về nút đã mở hộp. */
const SEARCH_DEBOUNCE_MS = 250;
function debounceSearch(apply) {
  let timer = null;
  const run = () => { timer = null; apply(); };
  const debounced = () => { clearTimeout(timer); timer = setTimeout(run, SEARCH_DEBOUNCE_MS); };
  debounced.flush = () => { if (timer) { clearTimeout(timer); run(); } };
  return debounced;
}
const MODAL_CLOSE_SELECTORS = {
  modalWrap: "#modalCancel",
  accountModalWrap: "#acctClose",
  assistantFeedbackWrap: "#assistantFeedbackCancel",
  infoModalWrap: "#infoModalOk",
  deleteWrap: "#deleteCancel",
  appConfirmWrap: "#appConfirmCancel",
  collectWrap: "#collectCancel",
  quoteModalWrap: "#quoteModalCancel",
  msgOrderWrap: "#msgOrderClose",
  deliveryPrintWrap: "#deliveryPrintCancel",
  tourWrap: "#tourSkip"
};
const modalOpeners = new WeakMap();
const focusHistory = [];
document.addEventListener("focusin", (e) => {
  if (focusHistory[focusHistory.length - 1] !== e.target) {
    focusHistory.push(e.target);
    if (focusHistory.length > 8) focusHistory.shift();
  }
});
function modalFocusable(wrap) {
  return [...wrap.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
}
function visibleModals() {
  return [...document.querySelectorAll(".modal-wrap,#tourWrap")]
    .filter((w) => !w.hidden && w.getClientRects().length);
}
function noteModalOpened(wrap) {
  if (!modalOpeners.has(wrap)) {
    const opener = [...focusHistory].reverse().find((el) => el && el.isConnected && !wrap.contains(el));
    if (opener) modalOpeners.set(wrap, opener);
  }
  if (!wrap.contains(document.activeElement)) {
    const focusables = modalFocusable(wrap);
    const preferred = wrap.id === "tourWrap" ? wrap.querySelector("#tourNext")
      : focusables.find((el) => /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
        || focusables.find((el) => !el.classList.contains("icon-btn"))
        || focusables[0];
    if (preferred) preferred.focus({ preventScroll: true });
  }
}
function noteModalClosed(wrap) {
  const opener = modalOpeners.get(wrap);
  modalOpeners.delete(wrap);
  if (!opener || !opener.isConnected || typeof opener.focus !== "function") return;
  const active = document.activeElement;
  /* Chỉ trả focus khi focus đang ở trong hộp vừa đóng hoặc đã rơi về body;
     nơi khác đã chủ động nhận focus (vd hộp khác mở tiếp) thì không giành. */
  if (!active || active === document.body || wrap.contains(active) || !active.isConnected) {
    opener.focus({ preventScroll: true });
  }
}
function modalWrapsIn(node) {
  if (!node || node.nodeType !== 1) return [];
  const wraps = node.matches && node.matches(".modal-wrap,#tourWrap") ? [node] : [];
  if (node.querySelectorAll) wraps.push(...node.querySelectorAll(".modal-wrap,#tourWrap"));
  return wraps;
}
const modalObserver = new MutationObserver((records) => {
  for (const record of records) {
    if (record.type === "attributes") {
      const wrap = record.target;
      if (wrap.matches && wrap.matches(".modal-wrap,#tourWrap")) {
        if (wrap.hidden) noteModalClosed(wrap); else noteModalOpened(wrap);
      }
    } else {
      record.addedNodes.forEach((node) => modalWrapsIn(node).forEach((w) => { if (!w.hidden) noteModalOpened(w); }));
      record.removedNodes.forEach((node) => modalWrapsIn(node).forEach(noteModalClosed));
    }
  }
});
if (document.body) {
  modalObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" && e.key !== "Tab") return;
  const wraps = visibleModals();
  if (!wraps.length) return;
  const wrap = wraps[wraps.length - 1];
  if (e.key === "Escape") {
    /* Danh sách xổ xuống / lịch con đang mở trong hộp thì Esc đóng nó trước. */
    if (document.querySelector(".pick-menu:not([hidden]),.combobox-menu:not([hidden]),#dateCalendar:not([hidden])")) return;
    e.preventDefault();
    e.stopPropagation();
    const selector = MODAL_CLOSE_SELECTORS[wrap.id];
    const closeBtn = selector ? wrap.querySelector(selector) : null;
    if (closeBtn) closeBtn.click(); else wrap.hidden = true;
    return;
  }
  const focusables = modalFocusable(wrap);
  if (!focusables.length) { e.preventDefault(); return; }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !wrap.contains(active))) {
    e.preventDefault(); last.focus();
  } else if (!e.shiftKey && (active === last || !wrap.contains(active))) {
    e.preventDefault(); first.focus();
  }
}, true);

const num = (v) => {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  let s = String(v ?? "").trim().replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); /* 1.500.000,5 kiểu Việt */
  const n = Number(s); /* "9.5" từ ô nhập số là thập phân */
  return isFinite(n) ? n : 0;
};
const money = (v) => Math.round(num(v)).toLocaleString("vi-VN") + "đ";
/* Số tiền trong ô sửa giá: hiện dấu chấm ngăn nghìn khi không sửa (30.000) */
const fmtPrice = (v) => (v === "" || v === undefined || v === null ? "" : Math.round(num(v)).toLocaleString("vi-VN"));
const kg = (v) => num(v).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kg";
const dmy = (iso) => { if (!iso) return ""; const [y, m, d] = String(iso).slice(0, 10).split("-"); return d && m && y ? `${d}/${m}/${y}` : String(iso); };
const todayISO = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const addDaysISO = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

/* Ô ngày tự vẽ theo ngày/tháng/năm (DD/MM/YYYY): ô date gốc của trình duyệt
   hiện theo ngôn ngữ máy (có máy hiện MM/DD/YYYY) nên không dùng trực tiếp.
   Giá trị lưu/tính toán vẫn là ISO yyyy-mm-dd như cũ. */
const parseDMY = (str) => {
  const m = String(str ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return null;
  const dim = new Date(y, mo, 0).getDate(); /* số ngày thật của tháng, kể cả năm nhuận */
  if (d > dim) return null;
  return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
};
const formatDateTyping = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + "/" + digits.slice(2);
  return digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4);
};
const CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
function dateInputHTML(id, iso, extra = "") {
  return `<span class="date-field"><input id="${id}" type="text" class="date-input" data-date-input value="${esc(dmy(iso))}" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off" maxlength="10" aria-label="Ngày theo định dạng ngày/tháng/năm" ${extra}><button type="button" class="date-cal-btn" data-date-cal="${id}" aria-label="Mở lịch chọn ngày" title="Chọn ngày trên lịch">${CAL_ICON}</button></span>`;
}
/* Lịch chọn ngày tự vẽ (tháng/năm tiếng Việt), dùng chung cho mọi ô ngày */
let calTarget = null, calYear = 0, calMonth = 0;
function closeCalendar() { const el = $("#dateCalendar"); if (el) el.hidden = true; calTarget = null; }
function renderCalendar() {
  let el = $("#dateCalendar");
  if (!el) {
    el = document.createElement("div");
    el.id = "dateCalendar"; el.className = "date-calendar"; el.hidden = true;
    document.body.appendChild(el);
    el.addEventListener("click", (ev) => {
      const nav = ev.target.closest("[data-cal-nav]");
      if (nav) {
        calMonth += Number(nav.dataset.calNav);
        if (calMonth < 0) { calMonth = 11; calYear--; }
        if (calMonth > 11) { calMonth = 0; calYear++; }
        renderCalendar(); return;
      }
      const day = ev.target.closest("[data-cal-day]");
      if (day && calTarget) {
        const iso = calYear + "-" + String(calMonth + 1).padStart(2, "0") + "-" + String(day.dataset.calDay).padStart(2, "0");
        calTarget.value = dmy(iso);
        calTarget.classList.remove("date-invalid");
        calTarget.removeAttribute("aria-invalid");
        const target = calTarget;
        closeCalendar();
        target.dispatchEvent(new Event("change", { bubbles: true }));
        target.focus();
      }
    });
    document.addEventListener("click", (ev) => {
      if (!el.hidden && !el.contains(ev.target) && !ev.target.closest("[data-date-cal]")) closeCalendar();
    });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeCalendar(); });
    window.addEventListener("scroll", () => { if (!el.hidden) closeCalendar(); }, true);
    window.addEventListener("resize", () => { if (!el.hidden) closeCalendar(); });
  }
  const first = new Date(calYear, calMonth, 1);
  const startOffset = (first.getDay() + 6) % 7; /* tuần bắt đầu thứ Hai */
  const dim = new Date(calYear, calMonth + 1, 0).getDate();
  const selected = calTarget ? parseDMY(calTarget.value) : null;
  const today = todayISO();
  let cells = "";
  for (let i = 0; i < startOffset; i++) cells += '<span class="cal-blank"></span>';
  for (let d = 1; d <= dim; d++) {
    const iso = calYear + "-" + String(calMonth + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    cells += `<button type="button" class="cal-day${iso === selected ? " selected" : ""}${iso === today ? " today" : ""}" data-cal-day="${d}">${d}</button>`;
  }
  el.innerHTML = `<div class="cal-head"><button type="button" class="cal-nav" data-cal-nav="-1" aria-label="Tháng trước">‹</button><b>Tháng ${calMonth + 1}/${calYear}</b><button type="button" class="cal-nav" data-cal-nav="1" aria-label="Tháng sau">›</button></div>
    <div class="cal-week">${["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((x) => `<span>${x}</span>`).join("")}</div>
    <div class="cal-grid">${cells}</div>`;
  el.hidden = false;
  if (calTarget) {
    const r = calTarget.getBoundingClientRect();
    el.style.top = Math.min(window.innerHeight - el.offsetHeight - 8, r.bottom + 6) + "px";
    el.style.left = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left)) + "px";
  }
}
function openCalendar(input) {
  calTarget = input;
  const iso = parseDMY(input.value) || todayISO();
  calYear = Number(iso.slice(0, 4)); calMonth = Number(iso.slice(5, 7)) - 1;
  renderCalendar();
}
/* Gắn hành vi cho một ô ngày: tự thêm dấu /, báo lỗi khi ngày không có thật.
   onValid(iso) được gọi khi rời ô / Enter / chọn trên lịch với ngày hợp lệ. */
function bindDateInput(input, onValid) {
  if (!input || input.dataset.dateBound) return;
  input.dataset.dateBound = "1";
  input.addEventListener("input", () => {
    const formatted = formatDateTyping(input.value);
    if (formatted !== input.value) input.value = formatted;
    const invalid = input.value.length === 10 && !parseDMY(input.value);
    input.classList.toggle("date-invalid", invalid);
    if (invalid) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  });
  const commit = () => {
    const iso = parseDMY(input.value);
    if (iso) {
      input.value = dmy(iso);
      input.classList.remove("date-invalid"); input.removeAttribute("aria-invalid");
      if (onValid) onValid(iso);
    } else if (input.value.trim()) {
      input.classList.add("date-invalid"); input.setAttribute("aria-invalid", "true");
    }
  };
  input.addEventListener("change", commit);
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); commit(); input.blur(); } });
  const btn = document.querySelector(`[data-date-cal="${input.id}"]`);
  if (btn) btn.addEventListener("click", () => {
    if (calTarget === input && !$("#dateCalendar")?.hidden) closeCalendar(); else openCalendar(input);
  });
}
const pctText = (part, total) => total > 0 ? (part / total * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" : "—";
const uid = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));

/* Không hiện trạng thái "Đã lưu" thường trực; chỉ khi lỗi mới hiện nút thử lại. */
let retryAction = null;
function setRefreshing(on, label) {
  const el = $("#refreshStatus");
  if (!el) return;
  if (on && label) el.innerHTML = `<span class="refresh-dot" aria-hidden="true"></span>${esc(label)}`;
  el.hidden = !on;
}
function setStatus(text, kind, retry) {
  const btn = $("#saveRetry");
  if (!btn) return;
  if (kind === "error") {
    setRefreshing(false);
    retryAction = typeof retry === "function" ? retry : null;
    btn.textContent = "⚠ " + text.charAt(0).toUpperCase() + text.slice(1);
    btn.hidden = false;
  } else if (kind === "busy") {
    retryAction = null;
    btn.hidden = true;
    setRefreshing(true, text || "Đang cập nhật…");
  } else {
    retryAction = null;
    btn.hidden = true;
    setRefreshing(false);
  }
}
let toastTimer = null;
/* Thêm/sửa/thu tiền/xoá thường: hiện dấu tích "Đã lưu/Đã thu/Đã xoá"
   NGAY khi bấm, không vòng quay chờ lưu nền; lưu nền chạy ngầm, thành
   công không báo lại. Chỉ thao tác thật sự lâu (nhập Excel lớn, nhân
   bản báo giá nhiều mặt hàng — op.longRunning) mới hiện "Đang …" kèm
   vòng quay rồi đổi sang "Đã …" khi xong. Lỗi thì thông báo đỏ ở lâu
   hơn, dữ liệu hoàn tác và có nút Thử lại. */
function toast(msg, kind = "info") {
  const t = $("#toast");
  t.textContent = msg;
  t.dataset.kind = kind;
  t.hidden = false;
  clearTimeout(toastTimer);
  const ms = kind === "pending" ? 20000 : kind === "error" ? 7000 : kind === "success" ? 2800 : 3200;
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function opPendingMsg(op) {
  if (op.successMsg) return op.successMsg.replace(/^Đã /, "Đang ").replace(/\.$/, "…");
  if (op.type === "delete") return "Đang xoá…";
  if (op.type === "deleteQuoteBook") return "Đang xoá bảng báo giá…";
  if (op.type === "bulk" && (op.ops || []).length && op.ops.every((o) => o.type === "delete")) return "Đang xoá…";
  return "Đang lưu…";
}
function opSuccessMsg(op) {
  return op.successMsg || (op.type === "delete" || op.type === "deleteQuoteBook" ? "Đã xoá." : "Đã lưu xong.");
}
function isDeleteOp(op) {
  return op.type === "delete" || op.type === "deleteQuoteBook" ||
    (op.type === "bulk" && (op.ops || []).length > 0 && op.ops.every((o) => o.type === "delete"));
}

/* Hiệu ứng xoá: dòng/thẻ vừa xoá mờ dần và thu gọn chiều cao, các
   dòng dưới trượt lên lấp chỗ trong cùng nhịp (~430ms, mềm đều).
   Cách làm không chờ lưu nền: chụp vị trí + bản sao dòng sắp xoá,
   vẽ lại ngay (thông báo "Đã xoá" hiện tức thì như cũ), rồi đặt bản
   sao mờ/thu gọn chồng đúng vị trí cũ và cho các dòng còn lại trượt
   từ vị trí cũ về vị trí mới. Mọi thứ diễn ra đồng bộ trước khi trình
   duyệt vẽ khung hình tiếp theo nên không nháy màn hình, không phá
   bố cục cột. Lỗi lưu nền vẫn hoàn tác dữ liệu + báo đỏ như cũ. */
const DELETE_ANIM_MS = 430;
/* Mốc kết thúc hiệu ứng xoá đang chạy + số thứ tự lần xoá. Lưu nền
   MySQL trả về rất nhanh, nếu vẽ lại ngay khi máy chủ xác nhận thì
   DOM mới thay DOM đang trượt, hiệu ứng đẩy lên bị cắt giữa chừng:
   hàng dưới nhảy một nhịp, hàng Tổng nhảy nhịp khác, nhìn rời nhau.
   Vì vậy lần vẽ lại sau khi xoá thành công chờ hiệu ứng chạy xong. */
let deleteAnimEndsAt = 0;
let deleteAnimSeq = 0;
function renderAfterDeleteAnim(op) {
  if (isDeleteOp(op)) {
    const wait = deleteAnimEndsAt - Date.now();
    if (wait > 0) {
      const seq = deleteAnimSeq;
      setTimeout(() => { if (seq === deleteAnimSeq) renderPreserving(); }, wait + 20);
      return;
    }
  }
  renderPreserving();
}
function deleteDescriptorsFromOp(op) {
  if (!op) return [];
  if (op.type === "delete") return [{ collection: op.collection, id: op.record && op.record.id }];
  if (op.type === "deleteQuoteBook") return [{ collection: "quoteBooks", id: op.bookId }];
  if (op.type === "bulk") return (op.ops || []).filter((o) => o.type === "delete")
    .map((o) => ({ collection: o.collection, id: o.record && o.record.id }));
  return [];
}
function cssEsc(value) {
  const s = String(value ?? "");
  return window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, "\\$&");
}
function visibleDeleteRow(el) {
  if (!el) return null;
  const row = el.closest("tr, .qi-card, .sales-item, article");
  if (!row) return null;
  const r = row.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? row : null;
}
function findDeleteRow(desc) {
  if (!desc || desc.id === undefined || desc.id === null || desc.id === "") return null;
  const id = cssEsc(desc.id);
  const selectors = [
    `[data-menu-collection="${cssEsc(desc.collection)}"][data-menu-id="${id}"]`,
    `[data-bulk-collection="${cssEsc(desc.collection)}"][data-bulk-id="${id}"]`,
    desc.collection === "quoteBooks" ? `[data-quote-menu="${id}"]` : "",
    desc.collection === "quoteBooks" ? `[data-quote-view="${id}"]` : ""
  ].filter(Boolean);
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      const row = visibleDeleteRow(el);
      if (row) return row;
    }
  }
  return null;
}
function deleteRowKey(el) {
  /* Hàng Tổng không có nút thao tác và số tổng đổi ngay sau khi xoá,
     nên không nhận diện bằng nội dung chữ: nếu không, hàng Tổng không
     khớp vị trí cũ, nhảy lên trước trong khi các hàng dưới còn đang
     trượt, nhìn rời nhịp. Khoá cố định để Tổng đẩy lên cùng một nhịp
     với các hàng dưới (nhiều bảng thì khớp theo thứ tự xuất hiện). */
  if (el.classList && el.classList.contains("total-row")) return "total-row";
  const menu = el.querySelector("[data-menu-collection][data-menu-id]");
  if (menu) return `menu:${menu.dataset.menuCollection}:${menu.dataset.menuId}`;
  const bulk = el.querySelector("[data-bulk-id]");
  if (bulk) return `bulk:${bulk.dataset.bulkCollection}:${bulk.dataset.bulkId}`;
  const quote = el.querySelector("[data-quote-menu]");
  if (quote) return `quote:${quote.dataset.quoteMenu}`;
  return `text:${el.className}:${el.textContent.replace(/\s+/g, " ").trim().slice(0, 160)}`;
}
function captureDeleteLayout() {
  const map = new Map();
  document.querySelectorAll(".content tbody tr, .content .qi-card, .content .sales-item").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    const key = deleteRowKey(el);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r.top);
  });
  return map;
}
function makeDeleteGhost(row) {
  const rect = row.getBoundingClientRect();
  const ghost = document.createElement("div");
  ghost.className = "delete-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.left = rect.left + "px";
  ghost.style.top = rect.top + "px";
  ghost.style.width = rect.width + "px";
  ghost.style.height = rect.height + "px";
  if (row.tagName === "TR") {
    /* Dựng lại đúng bề ngang từng cột để bản sao không xô lệch chữ/số. */
    const wrap = document.createElement("div");
    wrap.className = "table-wrap delete-ghost-table";
    const table = document.createElement("table");
    table.style.width = rect.width + "px";
    const colgroup = document.createElement("colgroup");
    row.querySelectorAll(":scope > td, :scope > th").forEach((cell) => {
      const col = document.createElement("col");
      col.style.width = cell.getBoundingClientRect().width + "px";
      colgroup.appendChild(col);
    });
    const tbody = document.createElement("tbody");
    tbody.appendChild(row.cloneNode(true));
    table.append(colgroup, tbody);
    wrap.appendChild(table);
    ghost.appendChild(wrap);
  } else {
    const clone = row.cloneNode(true);
    clone.style.margin = "0";
    ghost.appendChild(clone);
  }
  ghost.querySelectorAll("input, button, select, textarea").forEach((el) => { el.disabled = true; el.tabIndex = -1; });
  return { ghost, height: rect.height };
}
function animateDeleteAround(descriptors, action) {
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof Element.prototype.animate !== "function") return action();
  const targets = [];
  const seen = new Set();
  for (const desc of descriptors || []) {
    const row = findDeleteRow(desc);
    if (row && !seen.has(row)) { seen.add(row); targets.push(row); }
  }
  if (!targets.length) return action();
  deleteAnimSeq += 1;
  deleteAnimEndsAt = Date.now() + DELETE_ANIM_MS;
  const ghosts = targets.slice(0, 40).map(makeDeleteGhost);
  const before = captureDeleteLayout();
  const result = action();
  /* Dòng còn lại: trượt từ vị trí cũ lên vị trí mới (đẩy lên lấp chỗ).
     Với bảng, dịch từng ô vì transform trên <tr> không ổn định. */
  const used = new Map();
  document.querySelectorAll(".content tbody tr, .content .qi-card, .content .sales-item").forEach((el) => {
    const key = deleteRowKey(el);
    const tops = before.get(key);
    if (!tops || !tops.length) return;
    const idx = used.get(key) || 0;
    used.set(key, idx + 1);
    const oldTop = tops[Math.min(idx, tops.length - 1)];
    const delta = oldTop - el.getBoundingClientRect().top;
    if (!(delta > 1 && delta < window.innerHeight)) return;
    /* Điện thoại hàng là thẻ flex: dịch cả thẻ giữ nguyên khung.
       Máy tính hàng là table-row: dịch từng ô. */
    const parts = el.tagName === "TR" && getComputedStyle(el).display === "table-row"
      ? [...el.querySelectorAll(":scope > td, :scope > th")] : [el];
    parts.forEach((part) => {
      part.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
        { duration: DELETE_ANIM_MS, easing: "cubic-bezier(.45,.05,.25,1)" }
      );
    });
  });
  /* Dòng đã xoá: mờ dần, thu gọn chiều cao, hơi trượt nhẹ sang phải. */
  ghosts.forEach(({ ghost, height }) => {
    document.body.appendChild(ghost);
    const anim = ghost.animate(
      [
        { height: height + "px", opacity: 1, transform: "translateX(0)" },
        { height: "0px", opacity: 0, transform: "translateX(14px)" }
      ],
      { duration: DELETE_ANIM_MS, easing: "cubic-bezier(.45,.05,.25,1)", fill: "forwards" }
    );
    const done = () => ghost.remove();
    if (anim.finished && anim.finished.then) anim.finished.then(done, done);
    else setTimeout(done, DELETE_ANIM_MS + 60);
  });
  return result;
}

/* ---------- Tính toán ---------- */
const saleGoods = (s) => num(s.kgReal) * num(s.price);
/* Phí bao bì và phí vận chuyển đều do vựa chịu (khách chốt 12-13/12):
   KHÔNG cộng vào tiền khách trả. Tổng phải thu = tiền hàng. Bao bì và
   vận chuyển nhập trên từng đơn bán được cộng dồn vào chi phí ở Lãi lỗ
   theo ngày để thấy lãi thực (ví dụ hàng 900k, vận chuyển 50k ->
   khách trả 900k, lãi bị trừ 50k chi phí vận chuyển). */
const saleTotal = (s) => Math.round(saleGoods(s)); /* làm tròn từng đơn: tổng khách = cộng các đơn, không nợ ma 1đ */
const saleDebt = (s) => Math.max(0, saleTotal(s) - Math.round(num(s.paid)));
const buyTotal = (p) => Math.round(num(p.kgReal) * num(p.price));
const buyDebt = (p) => Math.max(0, buyTotal(p) - Math.round(num(p.paid)));
/* Hoá đơn tổng (món lẻ lặt vặt, chỉ biết tổng tiền): lưu trong cùng bảng
   Nhập hàng/Bán sỉ với Loại rau củ = "Hoá đơn tổng", kg nhận/cân thực = 1,
   đơn giá = tổng tiền hoá đơn. Nhờ vậy thành tiền, lãi lỗ, công nợ tính
   đúng như đơn thường mà không cần sửa hệ thống lưu trữ. Riêng tồn kho,
   hao hụt, mặt hàng bán chạy và tổng kg phải loại trừ hoá đơn tổng. */
const LUMP_PRODUCT = "Hoá đơn tổng";
const isLump = (r) => !!r && String(r.product || "").trim().toLowerCase() === LUMP_PRODUCT.toLowerCase();
const lumpBadge = `<span class="pill lump">Hoá đơn tổng</span>`;
/* Ghi chú "Đơn từ tin nhắn" luôn một dòng gọn: tách riêng đoạn này
   khỏi ghi chú dài đi kèm (vd "Tiêu xanh 2 lạng · Đơn từ tin nhắn")
   để phần dài vẫn xuống dòng trong ô, riêng cụm này không ngắt. */
const noteCell = (note) => {
  if (!note) return "";
  const parts = String(note).split(" · ").map((part) =>
    part.trim() === "Đơn từ tin nhắn"
      ? `<span class="msg-note">Đơn từ tin nhắn</span>` : esc(part));
  return `<div class="cell-note">${parts.join(" · ")}</div>`;
};
const productCell = (r) => isLump(r)
  ? `${lumpBadge}${noteCell(r.note)}`
  : `<b>${esc(r.product)}</b>${noteCell(r.note)}`;
const unitKeyOf = (r) => String((r && r.unit) || "kg").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
const isKgUnit = (r) => ["", "kg", "ki", "ky", "kilogram"].includes(unitKeyOf(r));
const unitLabelOf = (r) => isKgUnit(r) ? "kg" : String(r.unit || "").trim().toLowerCase();
/* Chỉ đơn vị kg mới vào tồn/dự trù kg; thùng/bó/quả giữ đơn vị riêng, không giả thành kg. */
const kgRealOf = (r) => isLump(r) || !isKgUnit(r) ? 0 : num(r.kgReal);
const kgOrderOf = (r) => isLump(r) || !isKgUnit(r) ? 0 : num(r.kgOrder);
const qtyTextOf = (r, field) => isLump(r) ? "—" : `${num(r[field]).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} ${unitLabelOf(r)}`;
const qtyUnitText = (v, unit) => `${num(v).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} ${unit || "kg"}`;

/* Công nợ theo hạn từng khách, có thể đặt hạn riêng từng đơn bán:
   tiền đã thu được trừ vào đơn nợ CŨ NHẤT trước (FIFO theo ngày bán),
   phần còn lại của từng đơn có ngày đến hạn = ngày bán + hạn riêng của
   đơn đó (nếu đã đặt), không thì hạn chung của khách ở mục Công nợ,
   không có cả hai thì khoản đó chưa đặt hạn nợ. */
const hasCreditDays = (v) => v !== "" && v !== null && v !== undefined && !isNaN(Number(v));
function debtStatusOf(debt, creditDays, lots, today) {
  today = today || todayISO();
  if (debt <= 0) return { key: "paid", label: "Đã trả đủ", note: "", level: "green", dueDate: "", daysLeft: null, overdueDays: 0 };
  const open = (lots || []).filter((l) => l.remaining > 0)
    .map((l) => {
      /* Hạn nợ một nguồn duy nhất: hồ sơ khách. Hạn ghi trên đơn cũ không còn dùng. */
      const days = hasCreditDays(creditDays) ? Math.max(0, Math.round(Number(creditDays))) : null;
      return { ...l, creditDaysUsed: days, dueDate: days === null ? "" : addDaysISO(l.date, days) };
    })
    .filter((l) => l.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (!open.length) {
    return { key: "unset", label: "Chưa đặt hạn", note: "Cần đặt hạn nợ", level: "grey", dueDate: "", daysLeft: null, overdueDays: 0 };
  }
  const nearest = open[0];
  const daysLeft = daysBetween(today, nearest.dueDate);
  if (daysLeft < 0) return { key: "overdue", label: `Quá hạn ${-daysLeft} ngày`, note: "Cần nhắc thanh toán", level: "red", dueDate: nearest.dueDate, daysLeft, overdueDays: -daysLeft };
  if (daysLeft === 0) return { key: "due", label: "Đến hạn hôm nay", note: "Cần nhắc thu tiền", level: "red", dueDate: nearest.dueDate, daysLeft, overdueDays: 0 };
  if (daysLeft <= 3) return { key: "soon", label: "Sắp đến hạn", note: `Còn ${daysLeft} ngày`, level: "orange", dueDate: nearest.dueDate, daysLeft, overdueDays: 0 };
  return { key: "normal", label: "Bình thường", note: "", level: "green", dueDate: nearest.dueDate, daysLeft, overdueDays: 0 };
}
/* Khóa tên khách/mặt hàng: trim + gọn khoảng trắng + thường hoá.
   Tên hiển thị đầu tiên theo khóa là tên chuẩn, không bỏ dấu. */
const nameKeyOf = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const cleanDisplayName = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
function customerDebt(name, creditDays) {
  /* Ghi nhận theo ngày bán/giao: đơn ngày tương lai chưa vào công nợ hôm nay.
     FIFO một cách duy nhất theo tiền đã thu từng đơn, đơn cũ nhất trước:
     phần còn nợ của mỗi đơn = tổng đơn (đã làm tròn) - đã thu của chính đơn đó. */
  const today = todayISO();
  const allRows = DB.sales.filter((s) => nameKeyOf(s.customer) === nameKeyOf(name)).slice()
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  const rows = allRows.filter((s) => s.date <= today);
  const futureRows = allRows.filter((s) => s.date > today);
  const total = sum(rows, saleTotal);
  const paid = sum(rows, (s) => Math.round(num(s.paid)));
  const lots = rows.map((s) => {
    const amount = saleTotal(s);
    const paidRow = Math.round(num(s.paid));
    return { id: s.id, date: s.date, amount, paid: paidRow, remaining: Math.max(0, amount - paidRow) };
  }).filter((l) => l.remaining > 0);
  const debt = sum(lots, (l) => l.remaining);
  const overpaid = sum(rows, (s) => Math.max(0, Math.round(num(s.paid)) - saleTotal(s)));
  const oldest = lots.length ? lots[0].date : "";
  const age = oldest ? Math.max(0, daysBetween(oldest, today)) : 0;
  const last = rows.length ? rows.map((s) => s.date).sort().slice(-1)[0] : "";
  const status = debtStatusOf(debt, creditDays, lots);
  return { total, paid, debt, overpaid, futureTotal: sum(futureRows, saleTotal),
    futureDebt: sum(futureRows, saleDebt), futureCount: futureRows.length,
    oldest, age, last, lots, status, dueDate: status.dueDate };
}
/* Thu tiền khách trả: phân bổ vào các đơn còn nợ CŨ NHẤT trước (FIFO),
   chỉ tăng "đã thu" từng đơn, giữ nguyên đơn bán/doanh thu/tồn kho.
   Không thu quá tổng nợ ròng của khách. */
function allocateCustomerPayment(name, amount, db) {
  const rows = (db || DB).sales.filter((s) => nameKeyOf(s.customer) === nameKeyOf(name) && s.date <= todayISO()).slice()
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  let remaining = Math.round(num(amount));
  const updates = [];
  for (const row of rows) {
    if (remaining <= 0) break;
    const total = Math.round(saleTotal(row));
    const paid = Math.round(num(row.paid));
    const debt = Math.max(0, total - paid);
    if (debt <= 0) continue;
    const add = Math.min(debt, remaining);
    updates.push({ record: { ...row, paid: paid + add }, original: { ...row }, add });
    remaining -= add;
  }
  return { updates, allocated: Math.round(num(amount)) - remaining, leftover: remaining };
}
function allCustomers() {
  /* Gộp biến thể hoa/thường/khoảng trắng của cùng khách về tên hiển thị
     đầu tiên (hồ sơ khách trước, rồi đơn bán, báo giá). */
  const displayByKey = new Map();
  const remember = (name) => {
    const key = nameKeyOf(name);
    if (key && !displayByKey.has(key)) displayByKey.set(key, cleanDisplayName(name));
  };
  DB.customers.forEach((c) => remember(c.name));
  DB.sales.forEach((x) => remember(x.customer));
  (DB.quotes || []).forEach((q) => remember(q.customer));
  (DB.quoteBooks || []).forEach((b) => remember(b.customer));
  const names = [...displayByKey.values()].sort((a, b) => a.localeCompare(b, "vi"));
  return names.map((name) => {
    const master = DB.customers.find((c) => nameKeyOf(c.name) === nameKeyOf(name));
    /* Hạn nợ một nguồn duy nhất là hồ sơ khách: bỏ trống trên hồ sơ là chưa đặt,
       không khôi phục từ hạn ghi trên đơn bán cũ. */
    const creditDays = master && master.creditDays !== undefined ? master.creditDays : "";
    return { id: master ? master.id : "", name, limit: master ? num(master.limit) : 0,
      creditDays, note: master ? master.note : "", ...customerDebt(name, creditDays) };
  });
}
function debtWarnings() {
  const out = [];
  for (const c of allCustomers()) {
    if (c.debt <= 0) continue;
    const reasons = [];
    const shortReasons = [];
    let level = "orange";
    const st = c.status || {};
    if (st.key === "overdue") {
      level = "red";
      reasons.push(`quá hạn trả ${st.overdueDays} ngày (đến hạn ${dmy(st.dueDate)}) — cần nhắc bên mua thanh toán ngay`);
      shortReasons.push(`QUÁ HẠN ${st.overdueDays} NGÀY — CẦN NHẮC THANH TOÁN`);
    } else if (st.key === "due") {
      level = "red";
      reasons.push(`đến hạn trả hôm nay (${dmy(st.dueDate)}) — nhắc thu tiền`);
      shortReasons.push("ĐẾN HẠN HÔM NAY");
    } else if (st.key === "soon") {
      reasons.push(`sắp đến hạn trả, còn ${st.daysLeft} ngày (${dmy(st.dueDate)})`);
      shortReasons.push(`Sắp đến hạn (còn ${st.daysLeft} ngày)`);
    } else if (st.key === "unset" && c.age >= 45) {
      /* Chưa đặt hạn nợ riêng: vẫn nhắc theo tuổi nợ cũ như trước, không tự bịa hạn. */
      level = "red";
      reasons.push(`nợ cũ nhất ${c.age} ngày, chưa đặt hạn nợ — thông báo ngay`);
      shortReasons.push(`NỢ ${c.age} NGÀY · CHƯA ĐẶT HẠN`);
    } else if (st.key === "unset" && c.age >= 30) {
      reasons.push(`đã nợ ${c.age} ngày, chưa đặt hạn nợ — cần nhắc nợ`);
      shortReasons.push(`Cần nhắc nợ (${c.age} ngày)`);
    }
    if (reasons.length) {
      out.push({ level, customer: c.name, debt: c.debt, limit: c.limit, age: c.age, status: st, reasons, shortReasons, text: `${c.name} nợ ${money(c.debt)}: ${reasons.join("; ")}.` });
    }
  }
  return out.sort((a, b) => (b.level === "red") - (a.level === "red") || b.debt - a.debt);
}
function dayFigures(date) {
  const revenue = sum(DB.sales.filter((s) => s.date === date), saleTotal);
  const importCost = sum(DB.purchases.filter((p) => p.date === date), buyTotal);
  const dayCostRows = DB.dayCosts.filter((d) => d.date === date); /* trùng chi phí ngày: cộng tất cả, khớp tổng tháng */
  const packFromSales = sum(DB.sales.filter((s) => s.date === date), (s) => num(s.packFee));
  const packOther = sum(dayCostRows, (d) => num(d.packCost));
  const shipFromSales = sum(DB.sales.filter((s) => s.date === date), (s) => num(s.shipFee));
  const pack = packFromSales + packOther, ship = shipFromSales + sum(dayCostRows, (d) => num(d.shipCost));
  const staff = sum(dayCostRows, (d) => num(d.staffCount) * num(d.staffWage)), other = sum(dayCostRows, (d) => num(d.otherCost));
  const costs = pack + ship + staff + other;
  return { revenue, importCost, pack, packFromSales, packOther, ship, shipFromSales, staff, other, costs, profit: revenue - importCost - costs };
}
/* Tổng hợp theo tháng: doanh thu = tổng phải thu Bán sỉ trong tháng;
   lãi tháng = cộng lãi từng ngày (doanh thu − tiền nhập − chi phí ngày) trong tháng,
   đúng cách tính của dayFigures/Lãi lỗ theo ngày. */
const monthKeyOf = (iso) => (/^\d{4}-\d{2}/.test(String(iso || "")) ? String(iso).slice(0, 7) : "");
const monthIndex = (key) => { const [y, m] = key.split("-").map(Number); return y * 12 + (m - 1); };
const monthKeyAt = (idx) => Math.floor(idx / 12) + "-" + String(idx % 12 + 1).padStart(2, "0");
const monthLabel = (key) => { const [y, m] = key.split("-"); return `${m}/${y}`; };
function monthlyFigures() {
  const byMonth = new Map();
  const ensure = (key) => {
    if (!byMonth.has(key)) byMonth.set(key, { key, label: monthLabel(key), revenue: 0, importCost: 0, costs: 0, profit: 0, orders: 0, lastDate: "" });
    return byMonth.get(key);
  };
  const touch = (r, date) => { if (date && date > r.lastDate) r.lastDate = date; };
  for (const s of DB.sales.filter((x) => x.date <= todayISO())) { const k = monthKeyOf(s.date); if (k) { const r = ensure(k); r.revenue += saleTotal(s); r.costs += num(s.packFee) + num(s.shipFee); r.orders += 1; touch(r, s.date); } }
  for (const p of DB.purchases.filter((x) => x.date <= todayISO())) { const k = monthKeyOf(p.date); if (k) { const r = ensure(k); r.importCost += buyTotal(p); touch(r, p.date); } }
  for (const d of DB.dayCosts.filter((x) => x.date <= todayISO())) {
    const k = monthKeyOf(d.date); if (!k) continue;
    const r = ensure(k);
    r.costs += num(d.packCost) + num(d.shipCost) + num(d.staffCount) * num(d.staffWage) + num(d.otherCost);
    touch(r, d.date);
  }
  const latestAll = [...DB.sales.map((x) => x.date), ...DB.purchases.map((x) => x.date), ...DB.dayCosts.map((x) => x.date)].filter((d) => d && d <= todayISO()).sort().slice(-1)[0] || "";
  for (const r of byMonth.values()) {
    r.profit = r.revenue - r.importCost - r.costs;
    r.noCost = r.revenue > 0 && r.importCost === 0;
    const [yy, mm] = r.key.split("-").map(Number);
    const monthEnd = `${r.key}-${String(new Date(yy, mm, 0).getDate()).padStart(2, "0")}`;
    r.partial = r.key === monthKeyOf(latestAll) && latestAll < monthEnd;
    r.displayLabel = r.partial ? `${r.label} (đến ${dmy(latestAll).slice(0, 5)})` : r.label;
  }
  const dataKeys = [...byMonth.keys()].sort();
  const currentKey = monthKeyOf(todayISO());
  if (!dataKeys.length) return [ensure(currentKey)];
  /* Cửa sổ 6 tháng liên tục kết thúc ở tháng mới nhất (dữ liệu hoặc tháng hiện tại),
     tháng trống trong cửa sổ hiện 0; nếu dữ liệu cũ hơn 6 tháng so với hiện tại
     thì giữ 6 tháng dữ liệu gần nhất và thêm tháng hiện tại. */
  const lastData = monthIndex(dataKeys[dataKeys.length - 1]);
  const current = monthIndex(currentKey);
  let keys;
  if (current - lastData <= 5) {
    const end = Math.max(lastData, current);
    const start = Math.max(monthIndex(dataKeys[0]), end - 5);
    keys = [];
    for (let i = start; i <= end; i++) keys.push(monthKeyAt(i));
  } else {
    keys = dataKeys.slice(-6);
    if (!keys.includes(currentKey)) keys.push(currentKey);
  }
  return keys.map((k) => ensure(k));
}
function stockRows() {
  /* Tồn hiện tại tính tới hôm nay: đơn bán/giao ngày tương lai chưa trừ tồn,
     phiếu nhập ngày tương lai chưa cộng tồn. Hao hụt trùng mặt hàng cộng tất cả. */
  const today = todayISO();
  const products = uniq([...DB.catalog.map((c) => c.name),
    ...DB.purchases.filter((p) => !isLump(p)).map((p) => p.product),
    ...DB.sales.filter((x) => !isLump(x)).map((x) => x.product)]);
  return products.map((product) => {
    const bought = sum(DB.purchases.filter((p) => p.product === product && !isLump(p) && p.date <= today), kgRealOf);
    const sold = sum(DB.sales.filter((x) => x.product === product && !isLump(x) && x.date <= today), kgRealOf);
    const nonKgSold = DB.sales.filter((x) => x.product === product && !isLump(x) && x.date <= today && !isKgUnit(x))
      .map((x) => `${num(x.kgReal).toLocaleString("vi-VN", { maximumFractionDigits: 3 })} ${unitLabelOf(x)}`);
    const spoilRows = DB.spoilage.filter((h) => h.product === product);
    const damaged = sum(spoilRows, (h) => num(h.damaged));
    const stock = Math.round((bought - sold - damaged) * 1000) / 1000;
    return { id: spoilRows.length ? spoilRows[0].id : "", product, bought, sold, damaged, stock,
      nonKgSold, lossPct: bought > 0 ? (damaged / bought) * 100 : 0,
      note: spoilRows.map((h) => h.note).filter(Boolean).join("; ") };
  }).filter((r) => r.bought || r.sold || r.damaged || r.nonKgSold.length);
}

/* ---------- Lưu trữ ---------- */
function readCache() {
  try {
    const raw = localStorage.getItem(LS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== "object") return null;
    /* Cache hợp lệ kể cả khi trống (khách mới chưa nhập gì):
       hiện ngay giao diện trống thay vì skeleton chờ máy chủ. */
    if (!["catalog", "quotes", "quoteBooks", "quoteItems", "purchases", "sales", "customers", "spoilage", "dayCosts"].some((k) => Array.isArray(data[k]))) return null;
    return normalize(data);
  } catch (e) { return null; }
}
function writeCache(data) {
  const target = data || DB;
  if (!target) return;
  try { localStorage.setItem(LS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: target })); } catch (e) { /* bỏ qua */ }
}
/* Dữ liệu máy chủ đã xác nhận; DB hiển thị = serverDB + các thao tác đang chờ lưu.
   Tách hai lớp này giúp thêm/sửa/xoá hiện ngay mà không mất thao tác khi
   máy chủ trả dữ liệu về. */
let serverDB = null;
const pendingOps = [];
let opChain = Promise.resolve();
const cloneDB = (db) => JSON.parse(JSON.stringify(db));
const dbSignature = (db) => JSON.stringify(db);

/* Vẽ lại nhưng giữ nguyên vị trí cuộn và ô tìm kiếm đang gõ. */
function renderPreserving() {
  const main = document.querySelector(".main");
  const mainTop = main ? main.scrollTop : 0;
  const winTop = window.scrollY || 0;
  const active = document.activeElement;
  const searchFocused = active && active.id === "searchBox";
  const pos = searchFocused ? active.selectionStart : null;
  render();
  if (main) main.scrollTop = mainTop;
  if (winTop) window.scrollTo({ top: winTop });
  if (searchFocused) {
    const again = $("#searchBox");
    if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(pos, pos); } catch (e) { /* bỏ qua */ } }
  }
}

async function fetchFresh() {
  const data = await apiFetch("/api/data");
  const fresh = normalize(data.data);
  mergeDeliveryOrdersFromServer(fresh.deliveryOrder);
  writeCache(fresh);
  /* Dữ liệu mới giống hệt dữ liệu đang hiện: không vẽ lại, tránh nhấp nháy/nhảy cuộn. */
  if (serverDB && dbSignature(fresh) === dbSignature(serverDB) && DB && dbSignature(DB) === dbSignature(fresh)) {
    serverDB = fresh;
    return false;
  }
  serverDB = fresh;
  rebuildOptimistic();
  renderPreserving();
  return true;
}
/* Tải dữ liệu: có cache thì hiện ngay dữ liệu lần trước rồi cập nhật nền;
   không cache thì giữ skeleton trong lúc chờ máy chủ.
   Trả về true nếu đã vẽ lại với dữ liệu mới. */
async function loadData() {
  if (pendingOps.length) return false; /* đang lưu: không để lần tải nền ghi đè thao tác chờ */
  let renderedCache = false;
  if (!DB) {
    const cached = readCache();
    if (cached) {
      serverDB = cached;
      DB = cloneDB(cached);
      render();
      renderedCache = true;
    }
  }
  setStatus("Đang cập nhật…", "busy");
  try {
    const changed = await fetchFresh();
    setStatus("Đã lưu");
    return changed || renderedCache;
  } catch (e) {
    setRefreshing(false);
    throw e;
  }
}
/* Máy chủ có thể trả ngày dạng số serial (ví dụ "46364") thay vì chuỗi ISO.
   Chuẩn hoá mọi trường ngày về yyyy-mm-dd; đồng thời làm tròn số tiền
   để tránh đuôi float kiểu 223200.00000000003. */
const DATE_FIELDS = {
  quotes: ["from", "to"],
  quoteBooks: ["from", "to"],
  purchases: ["date"],
  sales: ["date"],
  dayCosts: ["date"]
};
const MONEY_FIELDS = new Set([
  "importPrice", "price", "vipPrice", "prevPrice", "diff", "total", "paid", "debt",
  "goods", "packFee", "shipFee", "limit", "internalPrice", "revenue", "importCost", "packCost",
  "shipCost", "staffWage", "staffTotal", "otherCost", "totalCost", "profit"
]);
const KG_FIELDS = new Set(["kgOrder", "kgReal", "damaged"]);

function isoFromParts(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return dt.toISOString().slice(0, 10);
}
function normalizeDateValue(v) {
  if (v instanceof Date) {
    return isNaN(v) ? "" : isoFromParts(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === "number" || (typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim()))) {
    /* Số serial Sheets/Excel: số ngày kể từ 1899-12-30.
       Chỉ nhận khoảng hợp lý (khoảng 1954–2119) để không biến số thường thành ngày. */
    const serial = Math.floor(Number(v));
    if (serial >= 20000 && serial <= 80000) {
      return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
    }
    return "";
  }
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (m) return isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) return isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); /* dd/mm/yyyy */
  if (m) return isoFromParts(Number(m[3]), Number(m[2]), Number(m[1]));
  const parsed = s ? new Date(s) : null;
  if (parsed && !isNaN(parsed)) return isoFromParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  return "";
}
function normalize(d) {
  const base = { catalog: [], quotes: [], quoteBooks: [], quoteItems: [], purchases: [], sales: [], customers: [], spoilage: [], dayCosts: [], deliveryOrder: {}, deliveryStatus: {}, stockChecks: {} };
  for (const k of Object.keys(base)) {
    if (!Array.isArray(d && d[k])) continue;
    base[k] = d[k].map((row) => {
      if (!row || typeof row !== "object") return row;
      const out = { ...row };
      for (const f of DATE_FIELDS[k] || []) {
        if (f in out) out[f] = normalizeDateValue(out[f]);
      }
      /* Phòng trường ngày khác nếu máy chủ bổ sung sau này. */
      for (const f of ["startDate", "endDate", "dueDate"]) {
        if (f in out) out[f] = normalizeDateValue(out[f]);
      }
      if ("creditDays" in out) out.creditDays = (out.creditDays === "" || out.creditDays === null || out.creditDays === undefined) ? "" : Math.max(0, Math.round(num(out.creditDays)));
      if ("internalPrice" in out && (out.internalPrice === "" || out.internalPrice === null)) out.internalPrice = "";
      if ("sort" in out) out.sort = num(out.sort);
      for (const f of Object.keys(out)) {
        if (f === "internalPrice" && out[f] === "") continue;
        if (MONEY_FIELDS.has(f)) out[f] = Math.round(num(out[f]));
        else if (KG_FIELDS.has(f)) out[f] = Math.round(num(out[f]) * 1000) / 1000;
      }
      return out;
    }).filter((row) => {
      /* Bỏ bản ghi có trường ngày bắt buộc mà ngày không đọc được:
         không phải dữ liệu thật, giữ lại sẽ làm sai biểu đồ/lãi lỗ. */
      const fields = DATE_FIELDS[k];
      if (!fields || !row || typeof row !== "object") return !!row;
      return fields.every((f) => /^\d{4}-\d{2}-\d{2}$/.test(row[f] || ""));
    });
  }
  /* Thứ tự giao theo ngày từ máy chủ: { "yyyy-mm-dd": [tên khách...] } */
  const rawOrder = d && d.deliveryOrder;
  if (rawOrder && typeof rawOrder === "object" && !Array.isArray(rawOrder)) {
    for (const [date, names] of Object.entries(rawOrder)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Array.isArray(names)) {
        base.deliveryOrder[date] = names.map((x) => String(x ?? "")).filter(Boolean);
      }
    }
  }
  const rawStatus = d && d.deliveryStatus;
  if (rawStatus && typeof rawStatus === "object" && !Array.isArray(rawStatus)) {
    for (const [date, byCustomer] of Object.entries(rawStatus)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !byCustomer || typeof byCustomer !== "object") continue;
      base.deliveryStatus[date] = {};
      for (const [name, status] of Object.entries(byCustomer)) {
        if (["cho_can","chot_can","can_giao","da_giao"].includes(status)) base.deliveryStatus[date][name] = status;
      }
    }
  }
  /* Chuẩn hoá tên khách/mặt hàng về tên hiển thị đầu tiên theo khóa
     (trim + gọn khoảng trắng + thường hoá) và gộp hồ sơ/danh mục trùng. */
  {
    const customerDisplay = new Map(), productDisplay = new Map();
    const remember = (map, name) => {
      const key = nameKeyOf(name);
      if (key && !map.has(key)) map.set(key, cleanDisplayName(name));
    };
    base.customers.forEach((c) => remember(customerDisplay, c.name));
    base.sales.forEach((x) => remember(customerDisplay, x.customer));
    base.quotes.forEach((q) => remember(customerDisplay, q.customer));
    base.quoteBooks.forEach((b) => remember(customerDisplay, b.customer));
    base.catalog.forEach((c) => remember(productDisplay, c.name));
    base.quoteItems.forEach((i) => remember(productDisplay, i.name));
    base.purchases.forEach((p) => { if (!isLump(p)) remember(productDisplay, p.product); });
    base.sales.forEach((x) => { if (!isLump(x)) remember(productDisplay, x.product); });
    base.spoilage.forEach((h) => remember(productDisplay, h.product));
    const cust = (n) => customerDisplay.get(nameKeyOf(n)) || cleanDisplayName(n);
    const prod = (n) => nameKeyOf(n) === nameKeyOf(LUMP_PRODUCT) ? LUMP_PRODUCT
      : (productDisplay.get(nameKeyOf(n)) || cleanDisplayName(n));
    const dedupe = (rows, fields) => {
      const seen = new Map();
      for (const row of rows) {
        const key = nameKeyOf(row.name);
        if (!key) continue;
        if (!seen.has(key)) seen.set(key, row);
        else {
          const first = seen.get(key);
          for (const f of fields) {
            const curEmpty = first[f] === undefined || first[f] === null || first[f] === "" || first[f] === 0;
            const nextHas = row[f] !== undefined && row[f] !== null && row[f] !== "" && row[f] !== 0;
            if (curEmpty && nextHas) first[f] = row[f];
          }
        }
      }
      return [...seen.values()];
    };
    base.customers = dedupe(base.customers.map((c) => ({ ...c, name: cust(c.name) })),
      ["phone", "address", "note", "limit", "creditDays"]);
    base.catalog = dedupe(base.catalog.map((c) => ({ ...c, name: prod(c.name) })),
      ["unit", "importPrice", "price", "note"]);
    base.sales = base.sales.map((x) => ({ ...x, customer: cust(x.customer), product: prod(x.product) }));
    base.purchases = base.purchases.map((p) => ({ ...p, product: prod(p.product) }));
    base.quotes = base.quotes.map((q) => ({ ...q, customer: cust(q.customer), product: prod(q.product) }));
    base.quoteBooks = base.quoteBooks.map((b) => ({ ...b, customer: cust(b.customer) }));
    base.quoteItems = base.quoteItems.map((i) => ({ ...i, name: prod(i.name) }));
    base.spoilage = base.spoilage.map((h) => ({ ...h, product: prod(h.product) }));
    for (const date of Object.keys(base.deliveryOrder)) {
      const next = [];
      for (const n of base.deliveryOrder[date]) {
        const mapped = cust(n);
        if (!next.some((x) => nameKeyOf(x) === nameKeyOf(mapped))) next.push(mapped);
      }
      base.deliveryOrder[date] = next;
    }
    for (const date of Object.keys(base.deliveryStatus)) {
      const next = {};
      for (const [n, status] of Object.entries(base.deliveryStatus[date])) next[cust(n)] = status;
      base.deliveryStatus[date] = next;
    }
    /* Tồn kiểm tra từ máy chủ: { ngày: { mặt hàng: {qty, baseline, updatedBy, updatedAt} } } */
    const rawChecks = d && d.stockChecks;
    if (rawChecks && typeof rawChecks === "object" && !Array.isArray(rawChecks)) {
      for (const [date, byProduct] of Object.entries(rawChecks)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !byProduct || typeof byProduct !== "object") continue;
        for (const [name, entry] of Object.entries(byProduct)) {
          const qty = entry && typeof entry === "object" ? Number(entry.qty) : Number(entry);
          if (!isFinite(qty) || qty < 0) continue;
          const baseline = entry && typeof entry === "object" && isFinite(Number(entry.baseline))
            ? Number(entry.baseline) : null;
          (base.stockChecks[date] = base.stockChecks[date] || {})[prod(name)] = {
            qty, baseline,
            updatedBy: entry && typeof entry === "object" ? entry.updatedBy : undefined,
            updatedAt: entry && typeof entry === "object" ? entry.updatedAt : undefined
          };
        }
      }
    }
  }
  base.paymentsToday = d && d.paymentsToday && typeof d.paymentsToday === 'object' ? d.paymentsToday : null;
  base.paymentsDaily = d && Array.isArray(d.paymentsDaily) ? d.paymentsDaily : null;
  return base;
}
/* Gọi máy chủ cùng địa chỉ /api/*; phiên đăng nhập đi kèm cookie.
   Lỗi mạng/máy chủ đều ném Error với lời dễ hiểu để giao diện hiện ngay. */
async function apiFetch(path, options = {}) {
  let res;
  try {
    res = await fetch(path, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  } catch (e) {
    throw new Error("Chưa kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại nhé.");
  }
  let data = null;
  try { data = await res.json(); } catch (e) { /* máy chủ không trả JSON */ }
  if (!res.ok || (data && data.ok === false)) {
    /* Phiên hết hạn giữa chừng: tải lại để về màn hình đăng nhập. */
    if (res.status === 401 && !path.startsWith("/api/auth/") && !$("#appLayout").hidden) {
      location.reload();
    }
    const err = new Error((data && (data.error || data.message)) ||
      (res.status === 401 ? "Bạn cần đăng nhập lại nhé." : "Máy chủ chưa xử lý được, bạn thử lại nhé."));
    err.status = res.status;
    throw err;
  }
  return data || { ok: true };
}
/* Ghi dữ liệu: cùng payload action append/update/delete/bulk/bulkAppend/
   deleteQuoteBook như trước, máy chủ trả { ok:true, data:{...} }. */
async function postData(payload) {
  return apiFetch("/api/data", { method: "POST", body: payload });
}
/* Thứ tự giao máy chủ trả về ghi vào bộ nhớ máy này (máy chủ là gốc),
   trừ ngày đang chờ đồng bộ lên để không ghi đè thao tác vừa kéo. */
const pendingDeliverySync = new Set();
function mergeDeliveryOrdersFromServer(order) {
  if (!order || typeof order !== "object") return;
  try {
    const all = readDeliveryOrders();
    let changed = false;
    for (const [date, names] of Object.entries(order)) {
      if (pendingDeliverySync.has(date) || !Array.isArray(names)) continue;
      if (JSON.stringify(all[date] || []) !== JSON.stringify(names)) { all[date] = names; changed = true; }
    }
    if (changed) localStorage.setItem(DELIVERY_ORDER_KEY, JSON.stringify(all));
  } catch (e) { /* máy chặn lưu trữ: thứ tự vẫn áp dụng trong phiên này */ }
}
/* ---------- Thêm/sửa/xoá: hiện ngay, lưu nền ----------
   Giao diện cập nhật ngay (optimistic), yêu cầu gửi nền theo hàng đợi
   tuần tự để các thao tác nhanh liên tiếp không lệch nhau. Lỗi thì hoàn
   tác đúng thao tác đó và hiện nút Thử lại. */
const DERIVED_FIELDS = new Set(["diff", "diffPct", "trend", "goods", "total", "debt", "warning",
  "revenue", "importCost", "staffTotal", "totalCost", "profit"]);
/* Tính các cột dẫn xuất ngay tại máy, khớp cách máy chủ tính, để tổng tiền,
   còn nợ và biểu đồ cập nhật tức thì trước khi máy chủ trả lời. */
function deriveRecord(collection, record, db) {
  const r = { ...record };
  if (collection === "quotes") {
    r.diff = Math.round(num(r.price) - num(r.prevPrice));
    r.diffPct = num(r.prevPrice) ? Math.round(r.diff / num(r.prevPrice) * 1000) / 10 : 0;
    r.trend = r.diff > 0 ? "Tăng" : r.diff < 0 ? "Giảm" : "Không đổi";
  } else if (collection === "purchases") {
    r.total = Math.round(buyTotal(r));
    r.debt = Math.round(r.total - num(r.paid));
  } else if (collection === "sales") {
    r.goods = Math.round(saleGoods(r));
    r.total = Math.round(saleTotal(r));
    r.debt = Math.round(r.total - num(r.paid));
    if (r.warning === undefined) r.warning = "";
  } else if (collection === "dayCosts") {
    r.staffTotal = Math.round(num(r.staffCount) * num(r.staffWage));
    const base = db || DB;
    const packFromSales = base ? sum(base.sales.filter((s) => s.date === r.date), (s) => num(s.packFee)) : 0;
    const shipFromSales = base ? sum(base.sales.filter((s) => s.date === r.date), (s) => num(s.shipFee)) : 0;
    r.totalCost = Math.round(packFromSales + num(r.packCost) + shipFromSales + num(r.shipCost) + r.staffTotal + num(r.otherCost));
    r.revenue = base ? Math.round(sum(base.sales.filter((s) => s.date === r.date), saleTotal)) : 0;
    r.importCost = base ? Math.round(sum(base.purchases.filter((p) => p.date === r.date), buyTotal)) : 0;
    r.profit = r.revenue - r.importCost - r.totalCost;
  }
  return r;
}
/* Dấu vân tay nội dung (không gồm id/sheetRow/cột dẫn xuất) để tìm lại đúng
   dòng trên máy chủ sau khi các dòng phía trên bị xoá. */
function recordFingerprint(record) {
  if (!record) return "";
  const entries = Object.keys(record)
    .filter((k) => k !== "id" && k !== "sheetRow" && !DERIVED_FIELDS.has(k))
    .sort()
    .map((k) => [k, record[k]]);
  return JSON.stringify(entries);
}
function findRowIndex(rows, op) {
  const fp = recordFingerprint(op.original || op.record);
  let idx = rows.findIndex((r) => recordFingerprint(r) === fp);
  if (idx < 0 && op.record && op.record.id) idx = rows.findIndex((r) => r.id === op.record.id);
  return idx;
}
function applyOp(db, op) {
  if (op.type === "collect") {
    const { updates } = allocateCustomerPayment(op.customer, op.amount, db);
    for (const u of updates) {
      const idx = db.sales.findIndex((x) => x.id === u.record.id);
      if (idx >= 0) db.sales[idx] = deriveRecord("sales", u.record, db);
    }
    return;
  }
  if (op.type === "bulk") { for (const sub of op.ops || []) applyOp(db, sub); return; }
  if (op.type === "deleteQuoteBook") {
    if (op.legacy) {
      db.quotes = (db.quotes || []).filter((q) =>
        !(q.customer === op.customer && q.from === op.from && q.to === op.to));
    } else {
      db.quoteItems = (db.quoteItems || []).filter((i) => i.bookId !== op.bookId);
      db.quoteBooks = (db.quoteBooks || []).filter((b) => b.bookId !== op.bookId);
    }
    return;
  }
  if (op.type === "bulkAdd") {
    const target = db[op.collection] || (db[op.collection] = []);
    for (const record of op.records || []) target.push(deriveRecord(op.collection, record, db));
    return;
  }
  const rows = db[op.collection];
  if (!rows) return;
  if (op.type === "add") {
    rows.push(deriveRecord(op.collection, op.record, db));
  } else if (op.type === "edit") {
    const idx = findRowIndex(rows, op);
    if (idx >= 0) {
      const merged = { ...rows[idx], ...op.record, id: rows[idx].id, sheetRow: rows[idx].sheetRow };
      rows[idx] = deriveRecord(op.collection, merged, db);
    }
  } else if (op.type === "delete") {
    const idx = findRowIndex(rows, op);
    if (idx >= 0) rows.splice(idx, 1);
  }
}
function rebuildOptimistic() {
  DB = cloneDB(serverDB || normalize(null));
  for (const op of pendingOps) applyOp(DB, op);
}
function updateSaveIndicator() {
  /* Thao tác thường đã báo "Đã lưu" ngay nên góc màn hình không hiện
     "Đang lưu…" nữa; chỉ thao tác lâu mới hiện "Đang xử lý…". */
  if (pendingOps.some((op) => op.longRunning)) setStatus("Đang xử lý…", "busy");
  else if (!retryAction) setStatus("Đã lưu");
}
async function executeOp(op) {
  try {
    if (op.type === "collect") {
      /* Thu tiền do máy chủ phân bổ FIFO và khóa dòng, giao diện chỉ
         hiện trước kết quả dự kiến rồi lấy dữ liệu máy chủ làm gốc. */
      const data = await apiFetch("/api/collect", { method: "POST",
        body: { customer: op.customer, amount: op.amount } });
      const i = pendingOps.indexOf(op);
      if (i >= 0) pendingOps.splice(i, 1);
      serverDB = normalize(data.data);
      mergeDeliveryOrdersFromServer(serverDB.deliveryOrder);
      writeCache(serverDB);
      rebuildOptimistic();
      renderPreserving();
      updateSaveIndicator();
      if (!op.immediateSuccess) toast(opSuccessMsg(op), "success");
      return;
    }
    let payload;
    if (op.type === "deleteQuoteBook") {
      /* Một yêu cầu duy nhất: hệ thống lưu trữ xoá cả bảng lẫn mặt hàng
         theo khoảng dòng. Bản lưu trữ cũ chưa có thao tác này thì tự
         quay về cách xoá từng dòng như trước để vẫn xoá được. */
      payload = { action: "deleteQuoteBook", bookId: op.bookId || "",
        legacy: !!op.legacy, customer: op.customer || "", from: op.from || "", to: op.to || "" };
      try {
        const data = await postData(payload);
        const i = pendingOps.indexOf(op);
        if (i >= 0) pendingOps.splice(i, 1);
        serverDB = normalize(data.data);
        mergeDeliveryOrdersFromServer(serverDB.deliveryOrder);
        writeCache(serverDB);
        rebuildOptimistic();
        renderAfterDeleteAnim(op);
        updateSaveIndicator();
        if (!op.immediateSuccess) toast(op.successMsg || "Đã xoá bảng báo giá.", "success");
        return;
      } catch (e) {
        if (!/Thao tác không hợp lệ|Mục dữ liệu không hợp lệ/.test(String(e && e.message || e))) throw e;
        op = { ...op, type: "bulk", ops: op.fallbackOps || [] };
        /* rơi xuống luồng bulk bên dưới với cùng hàng chờ */
        const idx = pendingOps.findIndex((x) => x.type === "deleteQuoteBook" && x.bookId === op.bookId && x.legacy === op.legacy);
        if (idx >= 0) pendingOps[idx] = op;
      }
    }
    if (op.type === "bulk" || op.type === "bulkAdd") {
      const subs = op.type === "bulkAdd" ? [op] : (op.ops || []);
      const operations = [];
      for (const sub of subs) {
        if (sub.type === "bulkAdd") {
          operations.push({ action: "bulkAppend", collection: sub.collection,
            records: (sub.records || []).map((r) => { const { sheetRow, ...rest } = deriveRecord(sub.collection, r, serverDB); return rest; }) });
        } else if (sub.type === "add") {
          const { sheetRow, ...rest } = deriveRecord(sub.collection, sub.record, serverDB);
          operations.push({ action: "append", collection: sub.collection, record: rest });
        } else {
          const rows = (serverDB && serverDB[sub.collection]) || [];
          const idx = findRowIndex(rows, sub);
          if (idx < 0) {
            /* Đã bị xoá trước đó thì coi như xong, không báo lỗi đỏ
               và không làm bảng đã xoá hiện lại. */
            if (sub.type === "delete") continue;
            throw new Error("Không tìm thấy thông tin này trên hệ thống, dữ liệu có thể đã thay đổi.");
          }
          const target = rows[idx];
          operations.push(sub.type === "edit"
            ? { action: "update", collection: sub.collection, record: { ...deriveRecord(sub.collection, sub.record, serverDB), id: target.id, sheetRow: target.sheetRow } }
            : { action: "delete", collection: sub.collection, record: target });
        }
      }
      payload = { action: "bulk", operations };
      if (Array.isArray(op.aiMemory) && op.aiMemory.length) payload.aiMemory = op.aiMemory;
      if (op.aiLearning) payload.aiLearning = op.aiLearning;
    } else if (op.type === "add") {
      const { sheetRow, ...rest } = deriveRecord(op.collection, op.record, serverDB);
      payload = { action: "append", collection: op.collection, record: rest };
    } else {
      const rows = (serverDB && serverDB[op.collection]) || [];
      const idx = findRowIndex(rows, op);
      if (idx < 0 && op.type === "delete") {
        const i = pendingOps.indexOf(op);
        if (i >= 0) pendingOps.splice(i, 1);
        rebuildOptimistic();
        renderAfterDeleteAnim(op);
        updateSaveIndicator();
        if (!op.immediateSuccess) toast("Đã xoá.", "success");
        return;
      }
      if (idx < 0) throw new Error("Không tìm thấy thông tin này trên hệ thống, dữ liệu có thể đã thay đổi.");
      const target = rows[idx];
      payload = op.type === "edit"
        ? { action: "update", collection: op.collection, record: { ...deriveRecord(op.collection, op.record, serverDB), id: target.id, sheetRow: target.sheetRow } }
        : { action: "delete", collection: op.collection, record: target };
    }
    const data = await postData(payload);
    /* Máy chủ xác nhận: bỏ thao tác khỏi hàng chờ, lấy dữ liệu máy chủ làm gốc
       (id/sheetRow mới nhất) rồi áp lại các thao tác còn đang chờ lên trên. */
    const i = pendingOps.indexOf(op);
    if (i >= 0) pendingOps.splice(i, 1);
    serverDB = normalize(data.data);
    mergeDeliveryOrdersFromServer(serverDB.deliveryOrder);
    writeCache(serverDB);
    rebuildOptimistic();
    renderAfterDeleteAnim(op);
    updateSaveIndicator();
    if (!op.immediateSuccess) toast(opSuccessMsg(op), "success");
  } catch (e) {
    /* Hoàn tác đúng thao tác lỗi, giữ nguyên các thao tác chờ khác. */
    const i = pendingOps.indexOf(op);
    if (i >= 0) pendingOps.splice(i, 1);
    rebuildOptimistic();
    renderPreserving();
    if (typeof op.onError === "function") op.onError(e);
    /* Thu tiền không tự thử lại bằng nút này để tránh thu trùng khi
       máy chủ đã ghi mà phản hồi bị mất; người dùng kiểm tra công nợ rồi thu lại. */
    if (op.type === "collect") setStatus("Chưa thu được — kiểm tra lại công nợ", "error", null);
    else setStatus("Chưa lưu được — Thử lại", "error", () => enqueueOp(op));
    toast((op.errorLabel || (op.type === "delete" || op.type === "deleteQuoteBook" ? "Chưa xoá được: " : "Chưa lưu được: ")) + friendlySaveError(e), "error");
  }
}
function enqueueOp(op) {
  const run = () => {
    pendingOps.push(op);
    rebuildOptimistic();
    renderPreserving();
    updateSaveIndicator();
    /* Phản hồi tức thì: dòng đã hiện/thay đổi/biến mất trên giao diện.
       Thao tác thường hiện "Đã lưu/Đã thu/Đã xoá" luôn, lưu nền chạy
       ngầm; chỉ thao tác lâu (nhập Excel lớn, nhân bản nhiều mặt hàng)
       mới hiện "Đang …" chờ xong. */
    if (op.longRunning) {
      toast(opPendingMsg(op), "pending");
    } else {
      op.immediateSuccess = true;
      toast(opSuccessMsg(op), "success");
    }
    opChain = opChain.then(() => executeOp(op));
    return opChain;
  };
  /* Xoá: chạy hiệu ứng mờ/thu gọn + dòng dưới đẩy lên quanh lần vẽ lại. */
  return isDeleteOp(op) ? animateDeleteAround(deleteDescriptorsFromOp(op), run) : run();
}
function saveRecord(collection, record, isNew) {
  const original = isNew ? null : (DB[collection] || []).find((r) => r.id === record.id) || null;
  return enqueueOp({ type: isNew ? "add" : "edit", collection, record: { ...record }, original: original ? { ...original } : null });
}
function deleteRecord(collection, record) {
  return enqueueOp({ type: "delete", collection, record: { ...record }, original: { ...record } });
}

/* Lỗi máy chủ dịch sang lời dễ hiểu cho người dùng. */
function friendlySaveError(e) {
  const msg = String((e && e.message) || e || "");
  if (/Mục dữ liệu không hợp lệ|Thao tác không hợp lệ/.test(msg)) {
    return "Máy chủ chưa nhận được thao tác này. Dữ liệu cũ vẫn an toàn, hãy báo người quản trị rồi thử lại.";
  }
  return msg;
}
/* Gửi nhiều thao tác trong một lần (nhập Excel 146 mặt hàng, nhân bản, xoá bản nháp).
   ops: [{type:"add"|"edit"|"delete", collection, record, original}, {type:"bulkAdd", collection, records}] */
function saveBulk(ops, successMsg, opts = {}) {
  return enqueueOp({ type: "bulk", ops, successMsg, ...opts });
}

/* ---------- Định nghĩa form ---------- */
const productOptions = () => uniq([...DB.catalog.map((c) => c.name), ...(DB.quoteItems || []).map((i) => i.name),
  ...DB.sales.filter((x) => !isLump(x)).map((x) => x.product)]);
const customerOptions = () => uniq([...DB.customers.map((c) => c.name), ...DB.sales.map((s) => s.customer), ...(DB.quoteBooks || []).map((b) => b.customer)]);
const supplierOptions = () => uniq(DB.purchases.map((p) => p.supplier));
/* Nhóm hàng sẵn có trong bảng báo giá đang mở (để chọn nhanh khi thêm/sửa mặt hàng). */
function quoteGroupOptions() {
  const bookId = (typeof editing !== "undefined" && editing && editing.bookId) || selectedQuoteBookId;
  const items = (DB.quoteItems || []).filter((i) => i.bookId === bookId)
    .slice().sort((a, b) => num(a.sort) - num(b.sort));
  const seen = new Map();
  for (const i of items) {
    const g = String(i.group || "").trim();
    if (g && !seen.has(normGroupKey(g))) seen.set(normGroupKey(g), g);
  }
  return [...seen.values()];
}

function isStaffUser() {
  return typeof currentUser !== "undefined" && !!currentUser && currentUser.role === "staff";
}
const canSeeDebtUI = () => !isStaffUser() || currentUser.permissionLevel !== "sales";
const canSeeProfitUI = () => !isStaffUser();
const SCHEMAS = {
  catalog: {
    title: "loại rau củ",
    fields: [
      { key: "name", label: "Loại rau củ", type: "text", required: true },
      { key: "unit", label: "Đơn vị", type: "text", def: "kg" },
      { key: "importPrice", label: "Giá đề nghị (đ/kg)", type: "number", min: 0 },
      { key: "price", label: "Đơn giá (đ/kg)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ]
  },
  quotes: {
    title: "báo giá tuần",
    fields: [
      { key: "from", label: "Tuần từ ngày", type: "date", required: true },
      { key: "to", label: "Đến ngày", type: "date", required: true },
      { key: "customer", label: "Khách sỉ", type: "text", required: true, list: customerOptions },
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions },
      { key: "prevPrice", label: "Giá tuần trước (đ/kg)", type: "number", min: 0 },
      { key: "price", label: "Giá tuần này (đ/kg)", type: "number", min: 0, required: true },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ],
    preview: (r) => {
      const diff = num(r.price) - num(r.prevPrice);
      const pct = num(r.prevPrice) ? (diff / num(r.prevPrice)) * 100 : 0;
      return `Chênh lệch: <b>${diff > 0 ? "+" : ""}${money(diff)}</b> (${pct > 0 ? "+" : ""}${pct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%) — ${diff > 0 ? "Tăng" : diff < 0 ? "Giảm" : "Không đổi"}`;
    }
  },
  quoteBooks: {
    title: "bảng báo giá",
    fields: [
      { key: "customer", label: "Khách sỉ (Đơn vị mua)", type: "text", required: true, list: customerOptions },
      { key: "supplier", label: "Nhà cung cấp", type: "text" },
      { key: "from", label: "Áp dụng từ ngày", type: "date", required: true },
      { key: "to", label: "Đến ngày", type: "date", required: true },
      { key: "status", label: "Trạng thái", type: "select", options: [["draft", "Bản nháp"], ["active", "Đang áp dụng"]], def: "draft" },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ]
  },
  quoteItems: {
    title: "mặt hàng báo giá",
    fields: [
      { key: "code", label: "Mã hàng", type: "text" },
      { key: "name", label: "Tên hàng", type: "text", required: true, list: productOptions },
      { key: "group", label: "Nhóm hàng", type: "combobox", list: quoteGroupOptions, placeholder: "Chọn nhóm có sẵn hoặc gõ nhóm mới" },
      { key: "unit", label: "Đơn vị", type: "text", def: "Kg" },
      { key: "price", label: "Đơn giá (đ)", type: "number", min: 0, required: true },
      { key: "internalPrice", label: "Giá đề nghị (đ)", type: "number", min: 0 },
      { key: "internalStatus", label: "Giá chốt", type: "text", placeholder: "Số tiền hoặc ok" },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ]
  },
  purchases: {
    title: "đơn nhập hàng",
    fields: [
      { key: "orderType", label: "Loại đơn", type: "segmented", full: true,
        options: [["normal", "Đơn thường"], ["lump", "Hoá đơn tổng"]] },
      { key: "date", label: "Ngày nhập", type: "date", required: true },
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions, mode: "normal" },
      { key: "supplier", label: "Nhà cung cấp", type: "text", list: supplierOptions },
      { key: "kgOrder", label: "Kg đặt", type: "number", min: 0, step: "0.1", mode: "normal" },
      { key: "kgReal", label: "Kg nhận thực", type: "number", min: 0, step: "0.1", required: true, mode: "normal" },
      { key: "price", label: "Giá vốn (đ/kg)", type: "number", min: 0, required: true, mode: "normal" },
      { key: "amount", label: "Tổng tiền hoá đơn (đ)", type: "number", min: 0, required: true, mode: "lump",
        placeholder: "Ví dụ: 70000" },
      { key: "paid", label: "Đã trả nhà cung cấp (đ)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true,
        placeholder: "Ví dụ: tiêu xanh 2 lạng, ngò tây 1 lạng, bí đỏ nụ 1 hộp" }
    ],
    preview: (r) => isStaffUser()
      ? (r.orderType === "lump"
        ? `Hoá đơn tổng: <b>${money(num(r.amount))}</b><br>Không tính vào tồn kho, vẫn tính tiền nhập và lãi lỗ.`
        : `Thành tiền: <b>${money(buyTotal(r))}</b>`)
      : r.orderType === "lump"
      ? `Hoá đơn tổng: <b>${money(num(r.amount))}</b> · Còn nợ nhà cung cấp: <b>${money(num(r.amount) - num(r.paid))}</b><br>Không tính vào tồn kho, vẫn tính tiền nhập và lãi lỗ.`
      : `Thành tiền: <b>${money(buyTotal(r))}</b> · Còn nợ nhà cung cấp: <b>${money(buyDebt(r))}</b>`
  },
  sales: {
    title: "đơn bán sỉ",
    fields: [
      { key: "orderType", label: "Loại đơn", type: "segmented", full: true,
        options: [["normal", "Đơn thường"], ["lump", "Hoá đơn tổng"]] },
      { key: "date", label: "Ngày bán", type: "date", required: true },
      { key: "customer", label: "Khách sỉ", type: "text", required: true, list: customerOptions, placeholder: "Ví dụ: Nhà hàng Sen Vàng" },
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions, placeholder: "Ví dụ: Cải ngọt", mode: "normal" },
      { key: "kgOrder", label: "Kg khách đặt", type: "number", min: 0, step: "0.1", mode: "normal" },
      { key: "kgReal", label: "Kg cân thực", type: "number", min: 0, step: "0.1", required: true, mode: "normal" },
      { key: "price", label: "Giá bán (đ/kg)", type: "number", min: 0, required: true, mode: "normal" },
      { key: "amount", label: "Tổng tiền hoá đơn (đ)", type: "number", min: 0, required: true, mode: "lump",
        placeholder: "Ví dụ: 90000" },
      { key: "packFee", label: "Phí bao bì (vựa chịu) (đ)", type: "number", min: 0, mode: "normal", hint: "Tính vào lãi lỗ, không trừ vào tiền khách trả" },
      { key: "shipFee", label: "Phí vận chuyển (vựa chịu) (đ)", type: "number", min: 0, mode: "normal", hint: "Tính vào lãi lỗ, không cộng vào tiền khách trả" },
      { key: "paid", label: "Khách đã trả (đ)", type: "number", min: 0 },
      { key: "creditDays", label: "Số ngày được nợ", type: "number", min: 0, step: "1", allowEmpty: true,
        placeholder: "Ví dụ: 20", hint: "Nhập tại đây sẽ lưu làm hạn nợ của khách ở mục Công nợ; để trống thì giữ hạn đã đặt" },
      { key: "note", label: "Ghi chú", type: "text", full: true,
        placeholder: "Ví dụ: tiêu xanh 2 lạng, ngò tây 1 lạng, bí đỏ nụ 1 hộp" }
    ],
    preview: (r) => r.orderType === "lump"
      ? `Hoá đơn tổng: <b>${money(num(r.amount))}</b> · Còn nợ: <b>${money(num(r.amount) - num(r.paid))}</b><br>Không tính vào tồn kho, vẫn tính doanh thu, lãi lỗ và công nợ.`
      : `Tiền hàng: <b>${money(saleGoods(r))}</b> · Tổng phải thu: <b>${money(saleTotal(r))}</b> · Còn nợ: <b>${money(saleDebt(r))}</b>${num(r.packFee) ? `<br>Bao bì vựa chịu: <b>${money(num(r.packFee))}</b> (tính vào lãi lỗ, khách không bị trừ)` : ""}${num(r.shipFee) ? `<br>Vận chuyển vựa chịu: <b>${money(num(r.shipFee))}</b> (tính vào lãi lỗ, không cộng vào tiền khách trả)` : ""}`
  },
  customers: {
    title: "khách sỉ",
    fields: [
      { key: "name", label: "Tên khách sỉ", type: "text", required: true },
      { key: "phone", label: "Số điện thoại / Zalo", type: "text", placeholder: "Ví dụ: 09xxxxxxxx", hint: "Để bấm Gọi / Zalo ở mục Giao hàng" },
      { key: "address", label: "Địa chỉ giao", type: "text", full: true, placeholder: "Ví dụ: 12 Nguyễn Trãi, Thanh Xuân", hint: "Hiện trên phiếu giao hàng khi bật lựa chọn" },
      { key: "creditDays", label: "Số ngày được nợ", type: "number", min: 0, step: "1", allowEmpty: true, placeholder: "Ví dụ: 30", hint: "0 = trả ngay, để trống = chưa đặt" },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ]
  },
  spoilage: {
    title: "hao hụt",
    fields: [
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions },
      { key: "damaged", label: "Kg hỏng / héo", type: "number", min: 0, step: "0.1", required: true },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ]
  },
  dayCosts: {
    title: "chi phí ngày",
    fields: [
      { key: "date", label: "Ngày", type: "date", required: true },
      { key: "packCost", label: "Bao bì khác (chưa ghi trên đơn) (đ)", type: "number", min: 0, hint: "Bao bì đã ghi trên đơn bán tự cộng vào lãi lỗ, chỉ nhập phần chưa ghi ở đây" },
      { key: "shipCost", label: "Vận chuyển khác (chưa ghi trên đơn) (đ)", type: "number", min: 0, hint: "Vận chuyển đã ghi trên đơn bán tự cộng vào lãi lỗ, chỉ nhập phần chưa ghi ở đây" },
      { key: "staffCount", label: "Số nhân viên thuê theo ngày", type: "number", min: 0, step: "1" },
      { key: "staffWage", label: "Tiền công / người / ngày (đ)", type: "number", min: 0 },
      { key: "otherCost", label: "Bốc xếp & phí chợ (đ)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ],
    preview: (r) => `Tổng tiền nhân viên: <b>${money(num(r.staffCount) * num(r.staffWage))}</b>`
  }
};

function openForm(collection, record, opts = {}) {
  const schema = SCHEMAS[collection];
  editing = { collection, id: record && record.id ? record.id : null, sheetRow: record ? record.sheetRow : undefined, bookId: record ? record.bookId : selectedQuoteBookId };
  $("#modalTitle").textContent = opts.title || ((record && record.id ? "Sửa " : "Thêm ") + schema.title);
  $("#formError").textContent = "";
  const wrap = $("#formFields");
  const visibleFields = schema.fields.filter((f) =>
    !(collection === "purchases" && f.key === "paid" && isStaffUser()));
  wrap.innerHTML = visibleFields.map((f) => {
    let val = record ? record[f.key] : (f.def ?? (f.type === "date" ? todayISO() : ""));
    if (f.key === "orderType") val = record && isLump(record) ? "lump" : "normal";
    if (f.key === "amount") val = record && isLump(record) ? num(record.price) : "";
    if (record && isLump(record) && ["product", "kgOrder", "kgReal", "price", "packFee", "shipFee"].includes(f.key)) val = "";
    const inputHTML = f.type === "date"
      ? dateInputHTML("f-" + f.key, val, `name="${f.key}"${f.required ? " required" : ""}`)
      : (f.type === "combobox" || f.list)
      ? comboboxHTML("f-" + f.key, val, f.list ? f.list() : [], { name: f.key, placeholder: f.placeholder, required: f.required, label: f.label })
      : f.type === "segmented"
      ? `<span class="segmented" role="group" aria-label="${esc(f.label)}">
          <input type="hidden" id="f-${f.key}" name="${f.key}" value="${esc(val)}">
          ${(f.options || []).map(([v, label]) => `<button type="button" class="segmented-btn${String(val) === String(v) ? " active" : ""}" data-segmented="${esc(v)}" aria-pressed="${String(val) === String(v)}">${esc(label)}</button>`).join("")}
        </span>`
      : f.type === "select"
      ? pickHTML("f-" + f.key, val, f.options || [], { name: f.key, label: f.label })
      : `<input id="f-${f.key}" name="${f.key}" type="${f.type}" value="${esc(val)}"
        ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.step ? `step="${f.step}"` : ""}
        ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}
        ${opts.readonlyFields && opts.readonlyFields.includes(f.key) ? "readonly" : ""}
        ${f.required ? "required" : ""}>`;
    return `<div class="field${f.full ? " full" : ""}${opts.highlightField === f.key ? " field-highlight" : ""}"${f.mode ? ` data-mode="${f.mode}"` : ""}>
      <label for="f-${f.key}">${esc(f.label)}${f.required ? " *" : ""}</label>
      ${inputHTML}
      ${f.hint ? `<span class="field-hint">${esc(f.hint)}</span>` : ""}
    </div>`;
  }).join("");
  const updatePreview = () => {
    const box = $("#formPreview");
    if (!schema.preview) { box.className = "form-preview"; box.innerHTML = ""; return; }
    box.className = "form-preview show";
    box.innerHTML = schema.preview(readForm(collection));
  };
  wrap.querySelectorAll("[data-date-input]").forEach((el) => bindDateInput(el, updatePreview));
  wrap.querySelectorAll(".combobox").forEach((box) => bindCombobox(box, updatePreview));
  bindPicks(wrap);
  const typeEl = document.getElementById("f-orderType");
  if (typeEl) {
    const applyMode = () => {
      const mode = typeEl.value === "lump" ? "lump" : "normal";
      wrap.querySelectorAll("[data-mode]").forEach((el) => { el.hidden = el.dataset.mode !== mode; });
      wrap.querySelectorAll(".segmented-btn").forEach((b) => {
        const active = b.dataset.segmented === mode;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      const noteLabel = wrap.querySelector('label[for="f-note"]');
      if (noteLabel) noteLabel.textContent = mode === "lump" ? "Ghi chú chi tiết các món lẻ" : "Ghi chú";
      updatePreview();
    };
    wrap.querySelectorAll(".segmented-btn").forEach((b) => b.addEventListener("click", () => {
      typeEl.value = b.dataset.segmented;
      applyMode();
    }));
    applyMode();
  }
  wrap.oninput = () => updatePreview();
  updatePreview();
  if (collection === "sales") bindSalePriceSuggestion(record);
  $("#modalWrap").hidden = false;
  const focusEl = opts.focusField ? document.getElementById("f-" + opts.focusField) : wrap.querySelector("input:not([readonly])");
  if (focusEl) { focusEl.focus(); if (focusEl.select) focusEl.select(); }
}
/* Đặt hạn nợ từ bảng Công nợ: khách có thể mới chỉ xuất hiện qua đơn bán,
   chưa có hồ sơ trong DB.customers. Khi đó vẫn mở đúng khách đó với tên
   điền sẵn (khoá tên để không tạo nhầm khách khác), lưu sẽ tạo hồ sơ cho
   chính khách này; khách đã có hồ sơ thì cập nhật đúng bản ghi theo id. */
function openCustomerDebtForm(name, title) {
  const master = DB.customers.find((c) => nameKeyOf(c.name) === nameKeyOf(name));
  const record = master || { name, phone: "", address: "", creditDays: "", note: "" };
  openForm("customers", record, {
    title,
    focusField: "creditDays",
    highlightField: "creditDays",
    readonlyFields: ["name"]
  });
}
function openDebtDaysForm(name) {
  openCustomerDebtForm(name, `Đặt hạn nợ cho ${name}`);
}
function openCustomerEditForm(name) {
  openCustomerDebtForm(name, `Sửa khách ${name}`);
}
/* Danh sách xổ xuống neo tuyệt đối ngay dưới ô chọn: mép trái/phải
   thẳng hàng và bề ngang đúng bằng nút/ô lọc (yêu cầu người dùng).
   Lớp cố định theo màn hình trước đây bị khung nội dung có hiệu ứng
   giữ lại nên danh sách trôi xuống dưới và bị thẻ phía sau lấp.
   CSS nâng lớp chứa (thanh lọc/thẻ/mục nội dung) lên trên nội dung
   phía dưới; ở đây chỉ quyết định mở xuống hay lật lên khi thiếu chỗ
   và giới hạn chiều cao, không đặt left/top/width theo màn hình. */
function placeFloatingMenu(anchor, menu) {
  if (!anchor || !menu || menu.hidden) return;
  menu.style.removeProperty("width");
  menu.style.removeProperty("left");
  menu.style.removeProperty("top");
  const r = anchor.getBoundingClientRect();
  const vh = window.innerHeight;
  const mobile = window.innerWidth <= 760;
  const topReserve = mobile && !anchor.closest(".modal-wrap") ? 72 : 12;
  const below = vh - r.bottom - 12;
  const above = r.top - topReserve - 6;
  const wanted = Math.min(menu.scrollHeight, 340);
  if (below >= wanted || below >= above) {
    menu.classList.remove("up");
    menu.style.maxHeight = Math.max(120, Math.min(340, below - 6)) + "px";
  } else {
    menu.classList.add("up");
    menu.style.maxHeight = Math.max(120, Math.min(340, above)) + "px";
  }
  menu._anchor = anchor;
}
function repositionOpenMenus() {
  document.querySelectorAll(".pick-menu:not([hidden]),.combobox-menu:not([hidden])").forEach((menu) => {
    if (!menu._anchor || !document.contains(menu._anchor)) { menu.hidden = true; return; }
    const r = menu._anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { menu.hidden = true; return; }
    placeFloatingMenu(menu._anchor, menu);
  });
}
document.addEventListener("scroll", repositionOpenMenus, true);
window.addEventListener("resize", repositionOpenMenus);
/* Mọi ô gợi ý dùng chung một combobox tự vẽ theo tông app. */
function comboboxHTML(id, val, options, opts = {}) {
  return `<span class="combobox"><input id="${id}" ${opts.name ? `name="${opts.name}"` : ""} type="text" value="${esc(val ?? "")}" autocomplete="off"
      ${opts.placeholder ? `placeholder="${esc(opts.placeholder)}"` : ""} ${opts.required ? "required" : ""}>
      <button type="button" class="combobox-btn" aria-label="Hiện danh sách ${esc(opts.label || "")}">▾</button>
      <span class="combobox-menu" hidden>${options.map((o) => `<button type="button" class="combobox-option" data-combobox-value="${esc(o)}" title="${esc(o)}">${esc(o)}</button>`).join("")}</span></span>`;
}
/* Ô chọn có sẵn + gõ tay được: bấm vào ô hoặc nút ▾ hiện danh sách,
   gõ để lọc, chạm một nhóm để chọn, gõ tên khác hẳn là tạo nhóm mới. */
function bindCombobox(box, onChange) {
  const input = box.querySelector("input");
  const menu = box.querySelector(".combobox-menu");
  const btn = box.querySelector(".combobox-btn");
  if (!input || !menu) return;
  const options = [...menu.querySelectorAll(".combobox-option")];
  if (!options.length) { if (btn) btn.hidden = true; return; }
  const show = () => {
    let q = normGroupKey(input.value);
    if (options.some((o) => normGroupKey(o.dataset.comboboxValue) === q)) q = "";
    let any = false;
    for (const o of options) {
      /* Khớp một phần, không dấu: gõ "ngổ" hay "ngo" đều hiện Rau ngổ,
         khớp đúng một từ trong tên xếp lên đầu (trước Rau ngót). */
      const key = normGroupKey(o.dataset.comboboxValue);
      const match = !q || q.split(" ").every((t) => key.includes(t));
      o.style.order = !q ? 0 : key === q ? -3 : key.split(" ").includes(q) ? -2 : key.startsWith(q) ? -1 : 0;
      o.hidden = !match;
      o.classList.remove("active");
      if (match) any = true;
    }
    menu.hidden = !any;
    box.classList.toggle("open", any);
    if (any) placeFloatingMenu(input, menu);
  };
  const hide = () => { menu.hidden = true; box.classList.remove("open"); };
  input.addEventListener("focus", show);
  input.addEventListener("click", show);
  input.addEventListener("input", show);
  input.addEventListener("blur", () => setTimeout(hide, 150));
  input.addEventListener("keydown", (ev) => {
    const visible = options.filter((o) => !o.hidden);
    if (ev.key === "Escape") { hide(); return; }
    if (menu.hidden || !visible.length) return;
    const idx = visible.findIndex((o) => o.classList.contains("active"));
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const next = ev.key === "ArrowDown" ? Math.min(idx + 1, visible.length - 1) : Math.max(idx - 1, 0);
      visible.forEach((o, i) => o.classList.toggle("active", i === next));
      visible[next].scrollIntoView({ block: "nearest" });
    } else if (ev.key === "Enter" && idx >= 0) {
      ev.preventDefault();
      visible[idx].click();
    }
  });
  if (btn) btn.addEventListener("click", () => { input.focus(); menu.hidden ? show() : hide(); });
  for (const o of options) {
    o.addEventListener("mousedown", (ev) => ev.preventDefault());
    o.addEventListener("click", () => {
      input.value = o.dataset.comboboxValue;
      hide();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      if (onChange) onChange();
    });
  }
}
/* Hộp chọn tự vẽ tông xanh tối thay select mặc định (điện thoại hiện hộp trắng lạc tông).
   Giá trị giữ ở input ẩn cùng id/name nên đọc form và lọc giữ nguyên cách cũ. */
function pickHTML(id, val, options, opts = {}) {
  const cur = options.find(([v]) => String(v) === String(val)) || options[0] || ["", ""];
  return `<span class="pick"><input type="hidden" id="${id}" ${opts.name ? `name="${opts.name}"` : ""} value="${esc(cur[0])}">
    <button type="button" class="pick-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(opts.label || "Chọn")}"><span class="pick-label">${esc(cur[1])}</span><span class="pick-arrow" aria-hidden="true">▾</span></button>
    <span class="pick-menu" role="listbox" hidden>${options.map(([v, label]) =>
      `<button type="button" class="pick-option${String(v) === String(cur[0]) ? " selected" : ""}" role="option" aria-selected="${String(v) === String(cur[0])}" data-pick-value="${esc(v)}" data-pick-label="${esc(label)}" title="${esc(label)}"><span class="pick-check" aria-hidden="true">${String(v) === String(cur[0]) ? "✓" : ""}</span><span>${esc(label)}</span></button>`).join("")}</span></span>`;
}
function closePicks(except) {
  document.querySelectorAll(".pick.open").forEach((box) => {
    if (box === except) return;
    box.classList.remove("open");
    const menu = box.querySelector(".pick-menu"); if (menu) menu.hidden = true;
    const btn = box.querySelector(".pick-btn"); if (btn) btn.setAttribute("aria-expanded", "false");
  });
}
document.addEventListener("click", (ev) => { if (!ev.target.closest(".pick")) closePicks(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closePicks(); });
function bindPicks(root) {
  (root || document).querySelectorAll(".pick:not([data-pick-bound])").forEach((box) => {
    box.dataset.pickBound = "1";
    const hidden = box.querySelector("input[type=hidden]");
    const btn = box.querySelector(".pick-btn");
    const label = box.querySelector(".pick-label");
    const menu = box.querySelector(".pick-menu");
    const options = [...menu.querySelectorAll(".pick-option")];
    const setOpen = (open) => {
      if (open) {
        closePicks(box);
        menu.hidden = false;
        box.classList.add("open");
        placeFloatingMenu(btn, menu);
      } else {
        menu.hidden = true;
        box.classList.remove("open");
      }
      btn.setAttribute("aria-expanded", String(open));
    };
    btn.addEventListener("click", () => setOpen(menu.hidden));
    btn.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (menu.hidden) setOpen(true);
        const idx = options.findIndex((o) => o.classList.contains("selected"));
        const next = ev.key === "ArrowDown" ? Math.min(idx + 1, options.length - 1) : Math.max(idx - 1, 0);
        if (options[next]) options[next].focus();
      }
    });
    menu.addEventListener("keydown", (ev) => {
      const idx = options.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        const next = ev.key === "ArrowDown" ? Math.min(idx + 1, options.length - 1) : Math.max(idx - 1, 0);
        if (options[next]) options[next].focus();
      } else if (ev.key === "Escape") { setOpen(false); btn.focus(); }
    });
    for (const o of options) {
      o.addEventListener("click", () => {
        const changed = hidden.value !== o.dataset.pickValue;
        hidden.value = o.dataset.pickValue;
        label.textContent = o.dataset.pickLabel;
        options.forEach((x) => {
          const sel = x === o;
          x.classList.toggle("selected", sel);
          x.setAttribute("aria-selected", String(sel));
          x.querySelector(".pick-check").textContent = sel ? "✓" : "";
        });
        setOpen(false);
        btn.focus();
        if (changed) hidden.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
  });
}
function readForm(collection) {
  const out = {};
  for (const f of SCHEMAS[collection].fields) {
    const el = document.getElementById("f-" + f.key);
    if (!el) { out[f.key] = ""; continue; }
    out[f.key] = f.type === "number" ? (f.allowEmpty && el.value.trim() === "" ? "" : num(el.value)) : f.type === "date" ? (parseDMY(el.value) || "") : el.value.trim();
  }
  return out;
}
function closeForm() { $("#modalWrap").hidden = true; editing = null; }

/* Đồng bộ hạn nợ về hồ sơ khách (nguồn duy nhất): nhập hạn ở đơn bán
   thì hồ sơ khách ở Công nợ nhận cùng số ngày, tạo hồ sơ nếu chưa có. */
function syncCustomerCreditDays(name, days) {
  if (!name || !hasCreditDays(days)) return;
  if (typeof canSeeDebtUI === "function" && !canSeeDebtUI()) return;
  const value = Math.max(0, Math.round(Number(days)));
  const master = DB.customers.find((c) => normName(c.name) === normName(name));
  if (!master) {
    saveRecord("customers", { id: uid(), name, phone: "", address: "", limit: 0, creditDays: value, note: "" }, true);
  } else if (!hasCreditDays(master.creditDays) || Math.round(Number(master.creditDays)) !== value) {
    saveRecord("customers", { ...master, creditDays: value }, false);
  }
}
async function submitForm(ev) {
  ev.preventDefault();
  if (!editing) return;
  const { collection, id, sheetRow } = editing;
  const values = readForm(collection);
  const lumpMode = values.orderType === "lump";
  for (const f of SCHEMAS[collection].fields) {
    if (f.mode && f.mode !== (lumpMode ? "lump" : "normal")) continue;
    if (f.type === "date") {
      const el = document.getElementById("f-" + f.key);
      if (el && el.value.trim() && !parseDMY(el.value)) {
        el.classList.add("date-invalid"); el.setAttribute("aria-invalid", "true"); el.focus();
        $("#formError").textContent = f.label + " không hợp lệ, nhập theo ngày/tháng/năm (ví dụ 10/12/2026)."; return;
      }
    }
    if (f.required && (values[f.key] === "" || values[f.key] === null || values[f.key] === undefined)) {
      $("#formError").textContent = "Vui lòng nhập: " + f.label; return;
    }
    if (f.type === "number" && num(values[f.key]) < 0) {
      $("#formError").textContent = f.label + " không được âm."; return;
    }
  }
  if ((collection === "purchases" || collection === "sales") && lumpMode && !(num(values.amount) > 0)) {
    $("#formError").textContent = "Vui lòng nhập tổng tiền hoá đơn lớn hơn 0."; return;
  }
  if (collection === "sales" || collection === "purchases") {
    const formTotal = lumpMode ? Math.round(num(values.amount)) : Math.round(num(values.kgReal) * num(values.price));
    if (Math.round(num(values.paid)) > formTotal) {
      $("#formError").textContent = `Số tiền đã trả (${money(values.paid)}) lớn hơn tổng tiền (${money(formTotal)}). Hãy nhập không quá tổng tiền.`; return;
    }
  }
  const existing = id ? (DB[collection] || []).find((r) => r.id === id) : null;
  const record = { ...(existing || {}), id: id || uid(), ...values };
  if (collection === "purchases" || collection === "sales") {
    /* Hoá đơn tổng lưu dạng kg = 1, đơn giá = tổng tiền (xem isLump).
       Bỏ trường tạm orderType/amount để bản ghi khớp dữ liệu máy chủ trả về. */
    delete record.orderType;
    if (lumpMode) {
      record.product = LUMP_PRODUCT;
      record.kgOrder = 0;
      record.kgReal = 1;
      record.price = Math.round(num(values.amount));
      if (collection === "sales") { record.packFee = 0; record.shipFee = 0; }
    }
    delete record.amount;
  }
  if (collection === "quoteBooks" && !record.bookId) { record.bookId = uid(); record.createdAt = todayISO(); }
  if (collection === "quoteItems" && !record.bookId && selectedQuoteBookId) record.bookId = selectedQuoteBookId;
  if (collection === "quoteItems") {
    /* Khớp nhóm sẵn có không phân biệt hoa thường/dấu/khoảng trắng:
       gõ "Nhóm rau chính" thì vào đúng nhóm "NHÓM RAU CHÍNH", không tạo nhóm trùng. */
    record.group = canonicalQuoteGroup(record.bookId, record.group, existing ? existing.id : null);
    const groupChanged = !existing || normGroupKey(existing.group) !== normGroupKey(record.group);
    if (groupChanged || record.sort === undefined || record.sort === "") {
      /* Mặt hàng mới/đổi nhóm nằm cuối nhóm của nó, không nằm cuối toàn bảng. */
      record.sort = quoteItemSortAtGroupEnd(record.bookId, record.group, existing ? existing.id : null);
    }
  }
  if (sheetRow !== undefined) record.sheetRow = sheetRow;
  /* Hiện ngay trên giao diện và đóng form; lưu lên máy chủ chạy nền,
     lỗi sẽ hoàn tác và hiện nút Thử lại (xem enqueueOp). */
  saveRecord(collection, record, !id);
  if (collection === "sales") syncCustomerCreditDays(record.customer, record.creditDays);
  closeForm();
}
/* Hộp xác nhận xoá tự vẽ trong app (không dùng confirm() của trình duyệt,
   vì hộp gốc dễ bị chặn/tự đóng và nhìn như bấm Xoá không có phản ứng). */
let pendingDelete = null;
function ensureDeleteModal() {
  let wrap = $("#deleteWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap confirm-wrap";
  wrap.id = "deleteWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="deleteTitle" aria-describedby="deleteBody">
      <div class="modal-head"><h2 id="deleteTitle">Bạn có chắc muốn xoá không?</h2></div>
      <p class="confirm-body" id="deleteBody"></p>
      <div class="modal-actions confirm-actions">
        <button type="button" class="btn ghost" id="deleteCancel">Huỷ</button>
        <button type="button" class="btn danger" id="deleteConfirm">Xoá hẳn</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) closeDeleteModal(); });
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDeleteModal(); if (e.key === "Enter" && e.target.id !== "deleteCancel") e.preventDefault(); });
  $("#deleteCancel").addEventListener("click", closeDeleteModal);
  /* Một trình xử lý duy nhất cho nút xác nhận, phân nhánh theo loại xoá.
     Trước đây nút này vừa có addEventListener (xoá đơn lẻ) vừa bị gán
     onclick riêng cho xoá hàng loạt/bảng báo giá: trình đầu chạy trước,
     đóng hộp và xoá pendingDelete nên xoá hàng loạt không bao giờ chạy,
     khách bấm Chọn để xoá mấy lần vẫn không xoá được. */
  $("#deleteConfirm").addEventListener("click", () => {
    if (!pendingDelete) return;
    const pending = pendingDelete;
    closeDeleteModal();
    if (typeof pending.onConfirm === "function") { pending.onConfirm(); return; }
    if (pending.bulkCollection) { executeBulkDelete(pending.bulkCollection, pending.records); return; }
    /* Dòng biến mất ngay; xoá trên máy chủ chạy nền, lỗi sẽ hiện lại dòng. */
    deleteRecord(pending.collection, pending.record);
  });
  return wrap;
}
function closeDeleteModal() {
  pendingDelete = null;
  const wrap = $("#deleteWrap");
  if (wrap) wrap.hidden = true;
}
let appConfirmResolve = null;
function ensureAppConfirmModal() {
  let wrap = $("#appConfirmWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap confirm-wrap";
  wrap.id = "appConfirmWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="appConfirmTitle" aria-describedby="appConfirmBody">
      <div class="modal-head"><h2 id="appConfirmTitle"></h2></div>
      <p class="confirm-body" id="appConfirmBody"></p>
      <div class="modal-actions confirm-actions">
        <button type="button" class="btn ghost" id="appConfirmCancel">Huỷ</button>
        <button type="button" class="btn" id="appConfirmOk"></button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  const finish = (value) => {
    wrap.hidden = true;
    const resolve = appConfirmResolve;
    appConfirmResolve = null;
    if (resolve) resolve(value);
  };
  wrap.addEventListener("click", (e) => { if (e.target === wrap) finish(false); });
  wrap.addEventListener("keydown", (e) => {
    if (e.key === "Escape") finish(false);
    if (e.key === "Enter" && wrap.dataset.danger === "1" && e.target.id !== "appConfirmCancel") e.preventDefault();
  });
  $("#appConfirmCancel").addEventListener("click", () => finish(false));
  $("#appConfirmOk").addEventListener("click", () => finish(true));
  return wrap;
}
function appConfirm({ title, body, confirmText = "Đồng ý", danger = false }) {
  const wrap = ensureAppConfirmModal();
  if (appConfirmResolve) appConfirmResolve(false);
  wrap.dataset.danger = danger ? "1" : "";
  $("#appConfirmTitle").textContent = title;
  $("#appConfirmBody").innerHTML = body;
  const ok = $("#appConfirmOk");
  ok.textContent = confirmText;
  ok.className = "btn" + (danger ? " danger" : "");
  wrap.hidden = false;
  (danger ? $("#appConfirmCancel") : ok).focus();
  return new Promise((resolve) => { appConfirmResolve = resolve; });
}
function confirmDelete(collection, id) {
  const record = (DB[collection] || []).find((r) => r.id === id);
  if (!record) { toast("Không tìm thấy thông tin này, dữ liệu có thể đã thay đổi. Hãy tải lại trang."); return; }
  const what = {
    sales: isLump(record)
      ? `hoá đơn tổng bán cho <b>${esc(record.customer || "")}</b> (${money(saleTotal(record))})`
      : `đơn bán của <b>${esc(record.customer || "")}</b>${record.product ? ` (${esc(record.product)})` : ""}`,
    customers: `khách <b>${esc(record.name || "")}</b>`,
    quotes: `báo giá của <b>${esc(record.customer || "")}</b>${record.product ? ` (${esc(record.product)})` : ""}`,
    quoteItems: `mặt hàng <b>${esc(record.name || "")}</b> trong bảng báo giá`,
    quoteBooks: `bảng báo giá của <b>${esc(record.customer || "")}</b>`,
    purchases: isLump(record)
      ? `hoá đơn tổng nhập${record.supplier ? ` từ <b>${esc(record.supplier)}</b>` : ""} (${money(buyTotal(record))})`
      : `phiếu nhập <b>${esc(record.product || "")}</b>`,
    catalog: `loại rau <b>${esc(record.name || "")}</b>`,
    spoilage: `thông tin hao hụt <b>${esc(record.product || "")}</b>`,
    dayCosts: `chi phí ngày <b>${esc(dmy(record.date))}</b>`
  }[collection] || "thông tin này";
  pendingDelete = { collection, record };
  const wrap = ensureDeleteModal();
  $("#deleteTitle").textContent = "Bạn có chắc muốn xoá không?";
  $("#deleteConfirm").textContent = "Xoá hẳn";
  $("#deleteBody").innerHTML =
    `Bạn có chắc muốn xoá ${what} không?<br>Thông tin đã xoá sẽ không khôi phục được.`;
  wrap.hidden = false;
  $("#deleteCancel").focus();
}

/* ---------- Xoá nhiều bằng ô tích chọn (Bán sỉ, Nhập hàng) ----------
   Bấm "Chọn để xoá" thì mọi dòng đang hiện đều được tích sẵn; bỏ tích
   dòng nào thì dòng đó được giữ lại. Xoá gửi một yêu cầu bulk duy nhất
   (hệ thống lưu trữ gom các dòng và xoá theo khoảng), không xoá từng
   đơn chậm chạp. Lỗi thì các đơn hiện lại nguyên vẹn kèm lựa chọn cũ. */
const BULK_DELETE_META = {
  sales: { unit: "đơn bán", totalOf: saleTotal },
  purchases: { unit: "phiếu nhập", totalOf: buyTotal }
};

/* Hộp Thu tiền ở Công nợ: nhập số tiền khách trả (mặc định trả đủ),
   phân bổ FIFO vào đơn nợ cũ nhất trước, gửi một yêu cầu gộp cập nhật
   các đơn liên quan; lỗi thì hoàn tác và báo rõ (xem enqueueOp). */
let pendingCollect = null;
function ensureCollectModal() {
  let wrap = $("#collectWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap confirm-wrap";
  wrap.id = "collectWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal confirm-modal collect-modal" role="dialog" aria-modal="true" aria-labelledby="collectTitle">
      <div class="modal-head"><h2 id="collectTitle">Thu tiền</h2></div>
      <p class="confirm-body" id="collectBody"></p>
      <div class="field collect-field">
        <label for="collectAmount">Số tiền khách trả (đ)</label>
        <input id="collectAmount" type="text" inputmode="numeric" autocomplete="off" aria-label="Số tiền khách trả">
      </div>
      <p class="collect-preview" id="collectPreview"></p>
      <p class="form-error" id="collectError" role="alert"></p>
      <div class="modal-actions collect-actions">
        <button type="button" class="btn ghost" id="collectCancel">Huỷ</button>
        <button type="button" class="btn ghost collect-full" id="collectFull">Trả đủ</button>
        <button type="button" class="btn collect-confirm" id="collectConfirm">Xác nhận thu</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) closeCollectModal(); });
  $("#collectCancel").addEventListener("click", closeCollectModal);
  const input = $("#collectAmount");
  input.addEventListener("input", () => {
    const digits = input.value.replace(/[^\d]/g, "");
    input.value = digits ? fmtPrice(digits) : "";
    updateCollectPreview();
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submitCollect(); } });
  $("#collectFull").addEventListener("click", () => {
    if (!pendingCollect) return;
    input.value = fmtPrice(pendingCollect.debt);
    updateCollectPreview();
    input.focus();
  });
  $("#collectConfirm").addEventListener("click", submitCollect);
  return wrap;
}
function collectAmountValue() {
  const input = $("#collectAmount");
  return input ? Math.round(num(input.value.replace(/[^\d]/g, ""))) : 0;
}
function updateCollectPreview() {
  if (!pendingCollect) return;
  const amount = collectAmountValue();
  const err = $("#collectError");
  const preview = $("#collectPreview");
  err.textContent = "";
  if (amount > pendingCollect.debt) {
    err.textContent = `Số tiền thu (${money(amount)}) lớn hơn tổng nợ ${money(pendingCollect.debt)}. Hãy nhập không quá tổng nợ.`;
    preview.textContent = "";
    return;
  }
  if (amount <= 0) { preview.textContent = ""; return; }
  const left = pendingCollect.debt - amount;
  preview.innerHTML = left > 0
    ? `Thu ${money(amount)}, khách còn nợ <b>${money(left)}</b>. Tiền tự trừ vào đơn nợ cũ nhất trước.`
    : `Thu đủ ${money(amount)}, khách <b>hết nợ</b>. Đơn bán và doanh thu vẫn giữ nguyên.`;
}
function openCollectModal(name) {
  const customer = allCustomers().find((c) => nameKeyOf(c.name) === nameKeyOf(name));
  if (!customer || customer.debt <= 0) { toast("Khách này không còn nợ."); return; }
  pendingCollect = { name, debt: Math.round(customer.debt) };
  const wrap = ensureCollectModal();
  $("#collectTitle").textContent = `Thu tiền — ${name}`;
  $("#collectBody").innerHTML = `Khách đang còn nợ <b>${money(pendingCollect.debt)}</b>. Nhập số tiền khách trả, hệ thống tự trừ vào các đơn nợ cũ nhất trước. Đơn bán, doanh thu và hàng đã trừ kho vẫn giữ nguyên, không cần xoá đơn.`;
  $("#collectAmount").value = fmtPrice(pendingCollect.debt);
  $("#collectError").textContent = "";
  updateCollectPreview();
  wrap.hidden = false;
  const input = $("#collectAmount");
  input.focus(); input.select();
}
function closeCollectModal() {
  pendingCollect = null;
  const wrap = $("#collectWrap");
  if (wrap) wrap.hidden = true;
}
function submitCollect() {
  if (!pendingCollect) return;
  const { name, debt } = pendingCollect;
  const amount = collectAmountValue();
  const err = $("#collectError");
  if (amount <= 0) { err.textContent = "Vui lòng nhập số tiền khách trả lớn hơn 0."; return; }
  if (amount > debt) {
    err.textContent = `Số tiền thu (${money(amount)}) lớn hơn tổng nợ ${money(debt)}. Hãy nhập không quá tổng nợ.`;
    return;
  }
  const { updates, allocated } = allocateCustomerPayment(name, amount);
  if (!updates.length || allocated !== amount) {
    err.textContent = "Không phân bổ được số tiền này vào các đơn còn nợ, dữ liệu có thể đã thay đổi. Hãy đóng hộp này và tải lại trang.";
    return;
  }
  closeCollectModal();
  enqueueOp({ type: "collect", customer: name, amount,
    successMsg: amount >= debt ? `Đã thu đủ ${money(amount)} của ${name}, khách hết nợ.` : `Đã thu ${money(amount)} của ${name}, còn nợ ${money(debt - amount)}.`,
    errorLabel: "Chưa thu tiền được: " });
}

function bulkVisibleRows(collection) {
  return (DB[collection] || []).filter(matchSearch).slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}
function isBulkSelecting(collection) {
  return !!bulkDeleteState && bulkDeleteState.collection === collection;
}
function bulkSelectedRows(collection, rows) {
  if (!isBulkSelecting(collection)) return [];
  return rows.filter((r) => bulkDeleteState.selectedIds.has(r.id));
}
function bulkDeleteButtonHTML(collection, rows) {
  if (isBulkSelecting(collection)) return "";
  return `<button class="btn bulk-delete-btn" type="button" data-bulk-start="${esc(collection)}"${rows.length ? "" : " disabled"}>Chọn để xoá</button>`;
}
function bulkDeleteSummaryHTML(collection, rows) {
  const meta = BULK_DELETE_META[collection];
  const selected = bulkSelectedRows(collection, rows);
  const total = sum(selected, meta.totalOf);
  return `Đã chọn <b>${selected.length}/${rows.length} ${meta.unit}</b> · Tổng tiền <b>${money(total)}</b><span class="bulk-delete-note"> Bỏ tích mục nào thì mục đó được giữ lại.</span>`;
}
function bulkDeleteBarHTML(collection, rows) {
  if (!isBulkSelecting(collection)) return "";
  const meta = BULK_DELETE_META[collection];
  const selected = bulkSelectedRows(collection, rows);
  return `<div class="bulk-delete-bar" data-bulk-bar="${esc(collection)}" role="region" aria-label="Chọn nhiều để xoá">
      <div class="bulk-delete-summary" data-bulk-summary>${bulkDeleteSummaryHTML(collection, rows)}</div>
      <div class="bulk-delete-actions">
        <button class="btn ghost small" type="button" data-bulk-all>Tích tất cả</button>
        <button class="btn ghost small" type="button" data-bulk-none>Bỏ tích tất cả</button>
        <button class="btn ghost small" type="button" data-bulk-cancel>Huỷ</button>
        <button class="btn danger small bulk-delete-confirm" type="button" data-bulk-delete${selected.length ? "" : " disabled"}>Xoá ${selected.length} ${meta.unit} đã chọn</button>
      </div>
    </div>`;
}
function bulkSelectCell(collection, record) {
  if (!isBulkSelecting(collection)) return "";
  const meta = BULK_DELETE_META[collection];
  const checked = bulkDeleteState.selectedIds.has(record.id);
  return `<td class="select-cell" data-label="Chọn để xoá"><label class="bulk-check"><input type="checkbox" data-bulk-check data-bulk-collection="${esc(collection)}" data-bulk-id="${esc(record.id)}"${checked ? " checked" : ""} aria-label="Chọn ${meta.unit} ngày ${esc(dmy(record.date))} để xoá"><span>Chọn</span></label></td>`;
}
function bulkSelectEmptyCell(collection) {
  return isBulkSelecting(collection) ? `<td class="select-cell select-empty" aria-hidden="true"></td>` : "";
}
function bulkRowClass(collection, record) {
  return isBulkSelecting(collection) && bulkDeleteState.selectedIds.has(record.id)
    ? ` class="bulk-selected"` : "";
}
function refreshBulkDeleteBar(collection) {
  const bar = document.querySelector(`[data-bulk-bar="${collection}"]`);
  if (!bar || !isBulkSelecting(collection)) return;
  const rows = bulkVisibleRows(collection);
  const selected = bulkSelectedRows(collection, rows);
  const summary = bar.querySelector("[data-bulk-summary]");
  if (summary) summary.innerHTML = bulkDeleteSummaryHTML(collection, rows);
  const delBtn = bar.querySelector("[data-bulk-delete]");
  if (delBtn) {
    delBtn.disabled = !selected.length;
    delBtn.textContent = `Xoá ${selected.length} ${BULK_DELETE_META[collection].unit} đã chọn`;
  }
}
function confirmBulkDelete(collection) {
  if (!isBulkSelecting(collection)) return;
  const records = bulkSelectedRows(collection, bulkVisibleRows(collection));
  if (!records.length) { toast("Chưa tích mục nào để xoá."); return; }
  const meta = BULK_DELETE_META[collection];
  const total = sum(records, meta.totalOf);
  pendingDelete = { bulkCollection: collection, records: records.map((r) => ({ ...r })) };
  const wrap = ensureDeleteModal();
  $("#deleteTitle").textContent = `Xoá ${records.length} ${meta.unit} đã chọn?`;
  $("#deleteConfirm").textContent = `Xoá ${records.length} ${meta.unit}`;
  $("#deleteBody").innerHTML =
    `Bạn có chắc muốn xoá <b>${records.length} ${meta.unit}</b> đã tích, tổng tiền <b>${money(total)}</b> không?<br>` +
    `Mục bỏ tích sẽ được giữ lại. Thông tin đã xoá sẽ không khôi phục được.`;
  wrap.hidden = false;
  $("#deleteCancel").focus();
}
function executeBulkDelete(collection, records) {
  const meta = BULK_DELETE_META[collection];
  const selectedIds = new Set(records.map((r) => r.id));
  bulkDeleteState = null;
  const ops = records.map((record) => ({
    type: "delete", collection, record: { ...record }, original: { ...record }
  }));
  saveBulk(ops, `Đã xoá ${records.length} ${meta.unit}.`, {
    errorLabel: "Chưa xoá được: ",
    /* Lỗi: các đơn đã được hoàn tác nguyên vẹn, mở lại chế độ chọn
       với đúng các ô đã tích để người dùng kiểm tra/thử lại. */
    onError: () => {
      bulkDeleteState = { collection, selectedIds };
      renderPreserving();
    }
  });
}
function bindBulkDelete(root) {
  root.querySelectorAll("[data-bulk-start]").forEach((b) => b.addEventListener("click", () => {
    const collection = b.dataset.bulkStart;
    bulkDeleteState = {
      collection,
      selectedIds: new Set(bulkVisibleRows(collection).map((r) => r.id))
    };
    renderPreserving();
  }));
  root.querySelectorAll("[data-bulk-all]").forEach((b) => b.addEventListener("click", () => {
    if (!bulkDeleteState) return;
    const collection = bulkDeleteState.collection;
    bulkVisibleRows(collection).forEach((r) => bulkDeleteState.selectedIds.add(r.id));
    root.querySelectorAll("[data-bulk-check]").forEach((c) => {
      c.checked = true;
      const tr = c.closest("tr, .sales-item"); if (tr) tr.classList.add("bulk-selected");
    });
    syncBulkGroupChecks(root, collection);
    refreshBulkDeleteBar(collection);
  }));
  root.querySelectorAll("[data-bulk-none]").forEach((b) => b.addEventListener("click", () => {
    if (!bulkDeleteState) return;
    const collection = bulkDeleteState.collection;
    bulkDeleteState.selectedIds.clear();
    root.querySelectorAll("[data-bulk-check]").forEach((c) => {
      c.checked = false;
      const tr = c.closest("tr, .sales-item"); if (tr) tr.classList.remove("bulk-selected");
    });
    syncBulkGroupChecks(root, collection);
    refreshBulkDeleteBar(collection);
  }));
  root.querySelectorAll("[data-bulk-cancel]").forEach((b) => b.addEventListener("click", () => {
    bulkDeleteState = null;
    renderPreserving();
  }));
  root.querySelectorAll("[data-bulk-check]").forEach((c) => c.addEventListener("change", () => {
    const collection = c.dataset.bulkCollection;
    if (!isBulkSelecting(collection)) return;
    if (c.checked) bulkDeleteState.selectedIds.add(c.dataset.bulkId);
    else bulkDeleteState.selectedIds.delete(c.dataset.bulkId);
    const tr = c.closest("tr, .sales-item");
    if (tr) tr.classList.toggle("bulk-selected", c.checked);
    syncBulkGroupChecks(root, collection);
    refreshBulkDeleteBar(collection);
  }));
  root.querySelectorAll("[data-bulk-group]").forEach((c) => c.addEventListener("change", () => {
    const collection = c.dataset.bulkCollection;
    if (!isBulkSelecting(collection)) return;
    let ids = [];
    try { ids = JSON.parse(c.dataset.bulkGroupIds || "[]"); } catch (e) { ids = []; }
    ids.forEach((id) => {
      if (c.checked) bulkDeleteState.selectedIds.add(id);
      else bulkDeleteState.selectedIds.delete(id);
    });
    root.querySelectorAll("[data-bulk-check]").forEach((itemCheck) => {
      if (!ids.includes(itemCheck.dataset.bulkId)) return;
      itemCheck.checked = c.checked;
      const row = itemCheck.closest("tr, .sales-item");
      if (row) row.classList.toggle("bulk-selected", c.checked);
    });
    syncBulkGroupChecks(root, collection);
    refreshBulkDeleteBar(collection);
  }));
  syncBulkGroupChecks(root, bulkDeleteState ? bulkDeleteState.collection : "");
  root.querySelectorAll("[data-bulk-delete]").forEach((b) => b.addEventListener("click", () => {
    if (bulkDeleteState) confirmBulkDelete(bulkDeleteState.collection);
  }));
}
function syncBulkGroupChecks(root, collection) {
  if (!root || !isBulkSelecting(collection)) return;
  root.querySelectorAll("[data-bulk-group]").forEach((c) => {
    let ids = [];
    try { ids = JSON.parse(c.dataset.bulkGroupIds || "[]"); } catch (e) { ids = []; }
    const selected = ids.filter((id) => bulkDeleteState.selectedIds.has(id)).length;
    c.checked = ids.length > 0 && selected === ids.length;
    c.indeterminate = selected > 0 && selected < ids.length;
  });
}

/* ---------- Hiển thị ---------- */
function renderNav() {
  const warnCount = DB ? debtWarnings().length : 0;
  $("#nav").innerHTML = SECTIONS.map((s) => `
    <button class="nav-item${section === s.key ? " active" : ""}" data-section="${s.key}" style="--accent:${s.accent}">
      ${sectionIcon(s.key)}<span>${esc(s.label)}</span>
      ${s.key === "debt" && warnCount ? `<span class="badge">${warnCount}</span>` : ""}
    </button>`).join("");
  $("#nav").querySelectorAll("[data-section]").forEach((b) => b.addEventListener("click", () => go(b.dataset.section)));
  const burgerBadge = $("#burgerBadge");
  if (burgerBadge) { burgerBadge.textContent = warnCount; burgerBadge.hidden = !warnCount; }
}
function go(key) {
  section = key; searchText = ""; bulkDeleteState = null;
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
  render(true); /* hiệu ứng hiện hình chỉ khi chuyển mục */
  const main = document.querySelector(".main");
  if (main) main.scrollTop = 0;
  window.scrollTo({ top: 0 });
}
function accentOf(key) { return (SECTIONS.find((s) => s.key === key) || {}).accent || "#2e9e4f"; }

/* ---------- Biểu đồ kiểu bản Muse (SVG tự vẽ, không CDN) ---------- */
const fmtAxis = (v) => {
  const a = Math.abs(v);
  if (a >= 1000000) return (v / 1000000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "tr";
  if (a >= 1000) return Math.round(v / 1000).toLocaleString("vi-VN") + "k";
  return String(Math.round(v));
};
/* Trục tròn dễ đọc: bước 100k / 200k / 500k / 1tr... */
function niceScale(minV, maxV, target = 4) {
  if (!(maxV > minV)) maxV = minV + 1;
  const raw = (maxV - minV) / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  let best = null;
  for (const mult of [0.5, 1, 2, 2.5, 5, 10]) {
    const step = mult * mag;
    const lo = Math.floor(minV / step) * step;
    const hi = Math.ceil(maxV / step) * step;
    const intervals = Math.round((hi - lo) / step);
    if (intervals < 3 || intervals > 7) continue;
    const score = (hi - lo) * (1 + Math.abs(intervals - 5) * 0.03);
    if (!best || score < best.score) best = { lo, hi, step, score };
  }
  if (!best) { const step = mag; best = { lo: Math.floor(minV / step) * step, hi: Math.ceil(maxV / step) * step, step }; }
  const ticks = [];
  for (let v = best.lo; v <= best.hi + best.step / 2; v += best.step) ticks.push(Math.round(v * 1000) / 1000);
  return { lo: best.lo, hi: best.hi, ticks };
}
/* Chỉ tooltip tối tuỳ chỉnh (data-tip); aria-label cho trình đọc màn hình, không dùng title để tránh tooltip trắng của trình duyệt hiện trùng */
const tipAttr = (text) => ` data-tip="${esc(text)}" tabindex="0" aria-label="${esc(text.replace(/\n/g, ", "))}"`;
/* Điện thoại hẹp: biểu đồ ngang đổi bố cục tên nằm trên cột (xem hBarChart),
   khung SVG hẹp lại gần bề ngang thật để chữ không bị co ríu. */
const narrowChart = () => window.innerWidth <= 600;
/* Chọn tối đa max nhãn trục ngày, chia đều và luôn gồm ngày cuối,
   tránh hai nhãn kề nhau dính chữ (12/12 cạnh 13/12). */
function axisLabelIndices(n, max) {
  if (n <= max) return new Set(Array.from({length:n},(_,i)=>i));
  const out=new Set();
  for (let i=0;i<max;i++) out.add(Math.round(i*(n-1)/(max-1)));
  return out;
}
function legendHTML(items) {
  return `<div class="chart-legend">${items.map((i) => `<span><span class="dot-legend" style="background:${i.color}${i.ring ? `;box-shadow:inset 0 0 0 2px ${i.ring}` : ""}"></span>${esc(i.label)}</span>`).join("")}</div>`;
}

/* Doanh thu (cột xanh lá) + lãi (đường vàng, lỗ đỏ) — theo ngày / theo tháng.
   Tooltip gộp một lần xem: doanh thu, lãi/lỗ, tỷ lệ lãi, số đơn. */
function combinedTip(r, profitLabel) {
  const margin = r.revenue > 0 ? `\nTỷ lệ lãi: ${pctText(r.profit, r.revenue)}` : "";
  const orders = r.orders != null ? `\nSố đơn: ${r.orders}` : "";
  const note = r.note ? `\n${r.note}` : "";
  return `${r.label}\nDoanh thu: ${money(r.revenue)}\n${r.profit < 0 ? "Lỗ" : (profitLabel || "Lãi")}: ${money(r.profit)}${margin}${orders}${note}`;
}
function revenueProfitChart(rows, opts = {}) {
  if (!rows.length) return `<p class="empty">${esc(opts.emptyText || "Chưa có số liệu doanh thu/lãi để vẽ biểu đồ. Ghi đơn bán đầu tiên ở mục Bán sỉ.")}</p>`;
  const wide = opts.wide && window.innerWidth > 760;
  const narrow = narrowChart();
  const W = wide ? 980 : narrow ? 400 : 560, H = wide ? 310 : narrow ? 300 : 286;
  const padL = narrow ? 52 : 66, padR = narrow ? 14 : 18, padT = 34, padB = 42;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxV = Math.max(...rows.flatMap((r) => [r.revenue, r.profit]), 1);
  const minV = Math.min(...rows.map((r) => r.profit), 0);
  const { lo, hi, ticks } = niceScale(minV, maxV, 3);
  const y = (v) => padT + (hi - v) / (hi - lo) * plotH;
  const groupW = plotW / rows.length;
  const barW = Math.min(wide ? 110 : 64, groupW * 0.58);
  const grid = ticks.map((t) => `
    <line class="grid-line" x1="${padL}" y1="${y(t).toFixed(1)}" x2="${W - padR}" y2="${y(t).toFixed(1)}"/>
    <text class="axis-label" x="${padL - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${fmtAxis(t)}</text>`).join("");
  const pts = rows.map((r, i) => [padL + groupW * i + groupW / 2, y(r.profit)]);
  /* Đoạn đường đỏ khi điểm đến là lỗ, vàng khi lãi — màu có một nghĩa duy nhất */
  const segments = pts.slice(1).map((pt, i) => {
    const neg = rows[i + 1].profit < 0 || rows[i].profit < 0;
    return `<line class="profit-seg" x1="${pts[i][0].toFixed(1)}" y1="${pts[i][1].toFixed(1)}" x2="${pt[0].toFixed(1)}" y2="${pt[1].toFixed(1)}" stroke="${neg ? "#ff6b57" : "#f2b705"}" stroke-width="2" stroke-linecap="round"/>`;
  }).join("");
  /* Số nhãn vừa bề ngang theo độ dài nhãn (ngày 5 ký tự, tháng 7 ký tự) */
  const labelChars = Math.max(...rows.map((r) => String(r.shortLabel || "").length), 5);
  const maxDayLabels = Math.max(2, Math.min(narrow ? 5 : 7, Math.floor(plotW / (labelChars * (narrow ? 9.8 : 8.2) + 16))));
  const dayLabelIdx = axisLabelIndices(rows.length, maxDayLabels);
  const groups = rows.map((r, i) => {
    const cx = pts[i][0];
    const top = y(Math.max(r.revenue, 0));
    const h = r.revenue > 0 ? Math.max(2, y(0) - top) : 0;
    const tip = combinedTip(r, opts.profitLabel);
    const dotColor = r.profit < 0 ? "#ff6b57" : "#f2b705";
    /* Tối giản: chỉ ghi số lãi/lỗ của kỳ mới nhất, chi tiết còn lại ở tooltip/bảng */
    const profitLabel = i === rows.length - 1 && r.profit !== 0
      ? `<text class="value-label ${r.profit < 0 ? "neg" : "profit"}" x="${cx.toFixed(1)}" y="${(pts[i][1] + (r.profit < 0 ? 22 : -13)).toFixed(1)}" text-anchor="middle">${fmtAxis(r.profit)}</text>` : "";
    const revenueLabel = "";
    const showDayLabel = dayLabelIdx.has(i);
    return `<g class="chart-group">
    ${h ? `<rect class="col-bar chart-hover" data-cx="${cx.toFixed(1)}" x="${(cx - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="#35c759" style="animation-delay:${i * 50}ms"${tipAttr(tip)}/>` : ""}
    ${revenueLabel}
    <circle class="profit-dot${r.noCost ? " no-cost" : ""}" data-point-cx="${cx.toFixed(1)}" cx="${cx.toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="${r.revenue > 0 || r.profit !== 0 ? 3.6 : 2.2}" fill="${r.noCost ? "#07130d" : dotColor}" stroke="${dotColor}" stroke-width="2" style="animation-delay:${i * 50 + 100}ms"/>
    <circle class="chart-hover" cx="${cx.toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="10" fill="transparent"${tipAttr(tip)}/>
    ${profitLabel}
    ${showDayLabel ? `<text class="day-label" data-label-x="${cx.toFixed(1)}" x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(r.shortLabel)}</text>` : ""}
  </g>`;
  }).join("");
  const legendItems = [{ color: "#35c759", label: "Doanh thu" }, { color: "#f2b705", label: opts.profitLabel || "Lãi ngày" }];
  if (rows.some((r) => r.profit < 0)) legendItems.push({ color: "#ff6b57", label: "Lỗ" });
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.ariaLabel || "Biểu đồ doanh thu và lãi")}">
    ${grid}
    <line class="zero-line" x1="${padL}" y1="${y(0).toFixed(1)}" x2="${W - padR}" y2="${y(0).toFixed(1)}"/>
    ${segments}${groups}
  </svg>
  ${legendHTML(legendItems)}`;
}
function columnChart(rows, opts = {}) { return revenueProfitChart(rows, opts); }

/* Nhãn trái 2 dòng cho biểu đồ ngang (tên khách / loại rau) */
function wrapLabel(label, maxChars = 15) {
  const words = String(label).split(/\s+/);
  const lines = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur && (cur + " " + w).length > maxChars && lines.length < 2) lines.push(w);
    else lines[lines.length - 1] = cur ? cur + " " + w : w;
  }
  if (lines.length === 2 && lines[1].length > maxChars + 3) lines[1] = lines[1].slice(0, maxChars + 2) + "…";
  return lines;
}
/* Biểu đồ ngang 1 dãy: rau bán chạy, doanh thu theo khách, hao hụt.
   Số hiện thẳng ở cuối cột; hover chỉ để xem thêm chi tiết. */
function hBarChart(rows, opts = {}) {
  if (!rows.length) return `<p class="empty">${esc(opts.emptyText || "Chưa có số liệu để vẽ biểu đồ này.")}</p>`;
  if (narrowChart()) return hBarChartNarrow(rows, opts);
  const W = 560, padL = 136, padR = opts.valuePad || 92, padT = 10, padB = 32;
  const rowH = 40;
  const H = padT + rows.length * rowH + padB;
  const plotW = W - padL - padR;
  const maxV = Math.max(...rows.map((r) => r.value), 1);
  const { hi, ticks } = niceScale(0, maxV, 4);
  const x = (v) => padL + v / hi * plotW;
  const fmtTick = opts.fmtTick || fmtAxis;
  const grid = ticks.map((t, ti) => `
    <line class="grid-line" x1="${x(t).toFixed(1)}" y1="${padT}" x2="${x(t).toFixed(1)}" y2="${H - padB}"/>
    ${ti === 0 || ti === ticks.length - 1 ? `<text class="axis-label" x="${x(t).toFixed(1)}" y="${H - 8}" text-anchor="middle">${fmtTick(t)}${opts.unit && t === ticks[ticks.length - 1] ? " " + opts.unit : ""}</text>` : ""}`).join("");
  const bars = rows.map((r, i) => {
    const cy = padT + i * rowH + rowH / 2;
    const lines = wrapLabel(r.label, 13);
    const label = lines.map((ln, j) => `<text class="bar-name" x="${padL - 10}" y="${(cy + (lines.length === 1 ? 5 : j === 0 ? -2 : 16)).toFixed(1)}" text-anchor="end">${esc(ln)}</text>`).join("");
    const w = Math.max(3, x(Math.max(r.value, 0)) - padL);
    const tip = opts.tip ? opts.tip(r) : `${r.label}\n${r.text}`;
    const valueText = r.valueText || r.text || "";
    const risk = r.risk ? `<tspan fill="${r.risk === "red" ? "#ff6b57" : "#ff9f43"}"> ⚠</tspan>` : "";
    return `${label}<rect class="h-bar chart-hover" x="${padL}" y="${(cy - 8).toFixed(1)}" width="${w.toFixed(1)}" height="16" rx="3" fill="${r.color || opts.color || "#35c759"}" style="animation-delay:${i * 50}ms"${tipAttr(tip)}></rect>
    <text class="value-label" x="${(padL + w + 8).toFixed(1)}" y="${(cy + 5).toFixed(1)}">${esc(valueText)}${risk}${r.flag ? `<tspan fill="#ff6b57"> ⚠</tspan>` : ""}</text>`;
  }).join("");
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.ariaLabel || "Biểu đồ ngang")}">${grid}${bars}</svg>` +
    (opts.legend ? legendHTML(opts.legend) : "");
}

/* Biểu đồ ngang trên điện thoại: tên đầy đủ một dòng phía trên, số tiền/kg
   cùng dòng bên phải, cột nằm dưới chiếm trọn bề ngang.
   Tên không bao giờ bị cột đè hay cắt chữ như bố cục nhãn trái. */
function narrowName(label, maxChars = 30) {
  const t = String(label || "");
  return t.length > maxChars ? t.slice(0, maxChars - 1).trimEnd() + "…" : t;
}
function hBarChartNarrow(rows, opts = {}) {
  const W = 400, padX = 6, rowH = 60, padT = 6, padB = 30;
  const H = padT + rows.length * rowH + padB;
  const plotW = W - padX * 2;
  const maxV = Math.max(...rows.map((r) => r.value), 1);
  const { hi, ticks } = niceScale(0, maxV, 4);
  const fmtTick = opts.fmtTick || fmtAxis;
  const grid = ticks.map((t) => `<line class="grid-line" x1="${(padX + t / hi * plotW).toFixed(1)}" y1="${padT}" x2="${(padX + t / hi * plotW).toFixed(1)}" y2="${H - padB}"/>`).join("");
  const axis = `<text class="axis-label" x="${padX}" y="${H - 8}">${fmtTick(0)}</text>
    <text class="axis-label" x="${W - padX}" y="${H - 8}" text-anchor="end">${fmtTick(ticks[ticks.length - 1])}${opts.unit ? " " + opts.unit : ""}</text>`;
  const bars = rows.map((r, i) => {
    const top = padT + i * rowH;
    const w = Math.max(3, Math.max(r.value, 0) / hi * plotW);
    const tip = opts.tip ? opts.tip(r) : `${r.label}\n${r.text}`;
    const valueText = r.valueText || r.text || "";
    const risk = r.risk ? `<tspan fill="${r.risk === "red" ? "#e64533" : "#e07b00"}"> ⚠</tspan>` : "";
    return `<text class="bar-name" x="${padX}" y="${top + 17}">${esc(narrowName(r.label))}</text>
    <text class="value-label" x="${W - padX}" y="${top + 17}" text-anchor="end">${esc(valueText)}${risk}${r.flag ? `<tspan fill="#e64533"> ⚠</tspan>` : ""}</text>
    <rect class="h-bar chart-hover" x="${padX}" y="${top + 26}" width="${w.toFixed(1)}" height="18" rx="4" fill="${r.color || opts.color || "#35c759"}" style="animation-delay:${i * 50}ms"${tipAttr(tip)}></rect>`;
  }).join("");
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.ariaLabel || "Biểu đồ ngang")}">${grid}${bars}${axis}</svg>` +
    (opts.legend ? legendHTML(opts.legend) : "");
}
function debtChartNarrow(rows) {
  const W = 400, padX = 6, rowH = 60, padT = 6, padB = 30;
  const H = padT + rows.length * rowH + padB;
  const plotW = W - padX * 2;
  const maxDebt = Math.max(...rows.map((c) => c.debt), 1);
  const { hi, ticks } = niceScale(0, maxDebt * 1.08, 4);
  const debtColors = { red: "#e64533", amber: "#ff9f43", safe: "#35c759" };
  const grid = ticks.map((t) => `<line class="grid-line" x1="${(padX + t / hi * plotW).toFixed(1)}" y1="${padT}" x2="${(padX + t / hi * plotW).toFixed(1)}" y2="${H - padB}"/>`).join("");
  const axis = `<text class="axis-label" x="${padX}" y="${H - 8}">0</text>
    <text class="axis-label" x="${W - padX}" y="${H - 8}" text-anchor="end">${fmtAxis(ticks[ticks.length - 1])}</text>`;
  const bars = rows.map((c, i) => {
    const top = padT + i * rowH;
    const w = Math.max(3, Math.min(Math.max(c.debt, 0), hi) / hi * plotW);
    const tip = `${c.name}\nCòn nợ: ${money(c.debt)}\nSố ngày được nợ: ${c.creditDays === "" || c.creditDays === undefined ? "chưa đặt" : c.creditDays + " ngày"}\nNợ cũ nhất: ${c.debt > 0 && c.oldest ? `${dmy(c.oldest)} (${c.age} ngày)` : "không còn nợ"}${c.dueDate ? `\nĐến hạn: ${dmy(c.dueDate)}` : ""}\n${c.risk.label}`;
    return `<text class="bar-name" x="${padX}" y="${top + 17}">${esc(narrowName(c.name))}</text>
    <text class="direct-label" x="${W - padX}" y="${top + 17}" text-anchor="end">${money(c.debt)}</text>
    <rect class="h-bar chart-hover" x="${padX}" y="${top + 26}" width="${w.toFixed(1)}" height="18" rx="4" fill="${debtColors[c.risk.level]}" style="animation-delay:${i * 50}ms"${tipAttr(tip)}></rect>`;
  }).join("");
  return `<svg class="svg-chart debt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ còn nợ theo khách, màu theo hạn ngày trả">${grid}${bars}${axis}</svg>` +
    legendHTML([
      { color: "#e64533", label: "Quá hạn / đến hạn" }, { color: "#ff9f43", label: "Sắp đến hạn" },
      { color: "#35c759", label: "Bình thường" }
    ]);
}
/* Còn nợ theo khách: một cột mỗi khách, màu theo hạn ngày trả, xếp quá hạn trước. */
/* Rủi ro công nợ chỉ theo số ngày nợ (khách không quan trọng hạn mức tiền). */
function debtRisk(c) {
  const st = c.status || {};
  if (st.key === "overdue" || st.key === "due") return { level: "red", label: st.label };
  if (st.key === "soon") return { level: "amber", label: st.label };
  if (st.key === "unset" && c.age >= 30) return { level: "amber", label: `Nợ ${c.age} ngày, chưa đặt hạn` };
  return { level: "safe", label: c.debt > 0 ? (st.label || "Bình thường") : "An toàn" };
}
function debtPairChart(customers) {
  const rows = customers.filter((c) => c.debt > 0)
    .map((c) => ({ ...c, risk: debtRisk(c) }))
    .sort((a, b) => (b.risk.level === "red") - (a.risk.level === "red") || (b.risk.level === "amber") - (a.risk.level === "amber") || b.age - a.age || b.debt - a.debt);
  if (!rows.length) return `<p class="empty">Chưa có khách còn nợ. Khi ghi đơn bán chưa thu đủ, khách sẽ hiện ở đây để theo dõi thu tiền.</p>`;
  if (narrowChart()) return debtChartNarrow(rows);
  const W = 560, rowH = 46, padL = 132, plotR = 352, padT = 10, padB = 32;
  const H = padT + rows.length * rowH + padB;
  const plotW = plotR - padL;
  const maxDebt = Math.max(...rows.map((c) => c.debt), 1);
  const { hi, ticks } = niceScale(0, maxDebt * 1.08, 4);
  const x = (v) => padL + Math.min(Math.max(v, 0), hi) / hi * plotW;
  const grid = ticks.map((t, ti) => `
    <line class="grid-line" x1="${x(t).toFixed(1)}" y1="${padT}" x2="${x(t).toFixed(1)}" y2="${H - padB}"/>
    ${ti === 0 || ti === ticks.length - 1 ? `<text class="axis-label" x="${x(t).toFixed(1)}" y="${H - 8}" text-anchor="middle">${fmtAxis(t)}</text>` : ""}`).join("");
  const debtColors = { red: "#e64533", amber: "#ff9f43", safe: "#35c759" };
  const bars = rows.map((c, i) => {
    const cy = padT + i * rowH + rowH / 2;
    const lines = wrapLabel(c.name, 12);
    const label = lines.map((ln, j) => `<text class="bar-name" x="${padL - 10}" y="${(cy + (lines.length === 1 ? 5 : j === 0 ? -3 : 16)).toFixed(1)}" text-anchor="end">${esc(ln)}</text>`).join("");
    const tip = `${c.name}\nCòn nợ: ${money(c.debt)}\nSố ngày được nợ: ${c.creditDays === "" || c.creditDays === undefined ? "chưa đặt" : c.creditDays + " ngày"}\nNợ cũ nhất: ${c.debt > 0 && c.oldest ? `${dmy(c.oldest)} (${c.age} ngày)` : "không còn nợ"}${c.dueDate ? `\nĐến hạn: ${dmy(c.dueDate)}` : ""}\n${c.risk.label}`;
    return `${label}
    <rect class="h-bar chart-hover" x="${padL}" y="${(cy - 8).toFixed(1)}" width="${Math.max(c.debt > 0 ? 3 : 0, x(c.debt) - padL).toFixed(1)}" height="16" rx="4" fill="${debtColors[c.risk.level]}" style="animation-delay:${i * 50}ms"${tipAttr(tip)}></rect>
    <text class="direct-label" x="${plotR + 14}" y="${(cy + 5).toFixed(1)}">${money(c.debt)}</text>`;
  }).join("");
  return `<svg class="svg-chart debt-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ còn nợ theo khách, màu theo hạn ngày trả">${grid}${bars}</svg>` +
    legendHTML([
      { color: "#e64533", label: "Quá hạn / đến hạn" }, { color: "#ff9f43", label: "Sắp đến hạn" },
      { color: "#35c759", label: "Bình thường" }
    ]);
}
/* Lãi từng ngày: cột dọc xanh/đỏ quanh trục 0, số hiện ở đầu cột */
function profitColumnChart(rows, opts = {}) {
  if (!rows.length) return `<p class="empty">${esc(opts.emptyText || "Chưa có số liệu lãi lỗ để vẽ biểu đồ. Ghi đơn bán/nhập hoặc nhập chi phí ngày trước.")}</p>`;
  const narrow = narrowChart();
  const W = narrow ? 400 : 560, H = narrow ? 280 : 266, padL = narrow ? 52 : 66, padR = narrow ? 14 : 18, padT = 30, padB = 42;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const { lo, hi, ticks } = niceScale(Math.min(...rows.map((r) => r.value), 0), Math.max(...rows.map((r) => r.value), 1), 3);
  const y = (v) => padT + (hi - v) / (hi - lo) * plotH;
  const groupW = plotW / rows.length;
  const barW = Math.min(52, groupW * 0.58);
  const grid = ticks.map((t) => `
    <line class="grid-line" x1="${padL}" y1="${y(t).toFixed(1)}" x2="${W - padR}" y2="${y(t).toFixed(1)}"/>
    <text class="axis-label" x="${padL - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${fmtAxis(t)}</text>`).join("");
  const bars = rows.map((r, i) => {
    const cx = padL + groupW * i + groupW / 2;
    const top = r.value >= 0 ? y(r.value) : y(0);
    const h = r.value !== 0 ? Math.max(2, Math.abs(y(r.value) - y(0))) : 0;
    const tip = r.tip || `${r.label}\n${r.value < 0 ? "Lỗ" : "Lãi"}: ${money(r.value)}`;
    return `<g class="chart-group">
    ${h ? `<rect class="col-bar chart-hover${r.value < 0 ? " down" : ""}" x="${(cx - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${r.value < 0 ? "#e64533" : "#35c759"}" style="animation-delay:${i * 50}ms"${tipAttr(tip)}/>` : `<rect class="chart-hover" x="${(cx - barW / 2).toFixed(1)}" y="${(y(0) - 4).toFixed(1)}" width="${barW.toFixed(1)}" height="8" fill="transparent"${tipAttr(tip)}/>`}
    ${axisLabelIndices(rows.length, narrow ? 4 : 99).has(i) ? `<text class="day-label" x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(r.label.slice(0, 5))}</text>` : ""}</g>`;
  }).join("");
  return `<svg class="svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ lãi từng ngày">${grid}
    <line class="zero-line" x1="${padL}" y1="${y(0).toFixed(1)}" x2="${W - padR}" y2="${y(0).toFixed(1)}"/>${bars}</svg>` +
    legendHTML([{ color: "#35c759", label: "Lãi" }, { color: "#e64533", label: "Lỗ" }]);
}
/* Tooltip biểu đồ:
   - Máy tính: trỏ đúng cột/điểm thì hiện, rời cột là ẩn, tag trượt theo chuột, tự lật phía gần mép.
   - Điện thoại: chạm hoặc giữ tay trên cột là hiện ngay phía trên ngón tay (không bị ngón che),
     kéo rà ngang qua các cột thì tag đổi theo cột dưới ngón, rời khỏi cột/biểu đồ thì ẩn;
     thả tay tag ở lại 1,8 giây rồi mờ dần, chạm chỗ trống ẩn ngay.
     Cuộn dọc trang khi bắt đầu vuốt trên biểu đồ vẫn cuộn bình thường (touch-action: pan-y),
     giữ lâu không hiện menu chọn chữ của trình duyệt. */
function bindChartTips(root) {
  const tip = $("#chartTip");
  if (!tip) return;
  /* Trạng thái dùng chung qua các lần vẽ lại trang, tránh chuột và chạm lệch nhau */
  const S = root._tipState || (root._tipState = { activeEl: null, raf: 0, tx: 0, ty: 0, above: false, hideTimer: 0, scrubbing: false, lastTouchAt: 0 });
  let { activeEl, raf, tx, ty, above, hideTimer, scrubbing, lastTouchAt } = S;
  const sync = () => Object.assign(S, { activeEl, raf, tx, ty, above, hideTimer, scrubbing, lastTouchAt });
  const place = () => {
    raf = 0;
    const rect = tip.getBoundingClientRect();
    let left, top;
    if (above) { /* điện thoại: tag nằm trên ngón tay, căn giữa theo ngón, kẹp trong màn hình */
      left = tx - rect.width / 2;
      top = ty - rect.height - 20;
      if (top < 8) top = ty + 28; /* sát mép trên thì lật xuống dưới ngón */
    } else {
      const pad = 16;
      left = tx + pad; top = ty + pad;
      if (left + rect.width > innerWidth - 8) left = tx - rect.width - pad;
      if (top + rect.height > innerHeight - 8) top = ty - rect.height - pad;
    }
    left = Math.max(8, Math.min(left, innerWidth - rect.width - 8));
    top = Math.max(8, Math.min(top, innerHeight - rect.height - 8));
    tip.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
  };
  const queuePlace = (x, y) => { tx = x; ty = y; sync(); if (!raf) raf = requestAnimationFrame(place); };
  const cancelHide = () => { if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; } tip.classList.remove("tip-fade"); };
  const show = (el, x, y, isTouch) => {
    cancelHide();
    if (activeEl && activeEl !== el) activeEl.classList.remove("tip-active");
    activeEl = el;
    el.classList.add("tip-active");
    above = !!isTouch;
    const wasHidden = tip.hidden;
    tip.textContent = el.dataset.tip || "";
    tip.hidden = false;
    if (wasHidden) { tip.classList.add("tip-no-anim"); tx = x; ty = y; place(); requestAnimationFrame(() => tip.classList.remove("tip-no-anim")); }
    else queuePlace(x, y);
    sync();
  };
  const hide = (el) => {
    if (activeEl && el && activeEl !== el) return;
    cancelHide();
    if (activeEl) activeEl.classList.remove("tip-active");
    activeEl = null;
    tip.hidden = true;
    sync();
  };
  /* Thả tay trên điện thoại: tag ở lại một lúc để đọc, rồi mờ dần */
  const scheduleHide = () => {
    cancelHide();
    hideTimer = setTimeout(() => {
      tip.classList.add("tip-fade");
      hideTimer = setTimeout(() => hide(null), 220);
    }, 1800);
  };
  /* Tìm cột/điểm dưới ngón tay; nới vùng chạm quanh cột mỏng/điểm nhỏ cho vừa ngón tay */
  const tipAt = (x, y) => {
    let best = null, bestScore = Infinity;
    root.querySelectorAll("[data-tip]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      const tolX = Math.max(0, 22 - r.width) / 2 + 6;
      const tolY = Math.max(0, 34 - r.height) / 2 + 6;
      if (x < r.left - tolX || x > r.right + tolX || y < r.top - tolY || y > r.bottom + tolY) return;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const score = dx * dx + dy * dy;
      if (score < bestScore) { bestScore = score; best = el; }
    });
    return best;
  };
  root.querySelectorAll("[data-tip]").forEach((el) => {
    el.addEventListener("mouseenter", (e) => { if (Date.now() - S.lastTouchAt > 700) show(el, e.clientX, e.clientY, false); });
    el.addEventListener("mousemove", (e) => { if (Date.now() - S.lastTouchAt <= 700) return; if (activeEl === el) queuePlace(e.clientX, e.clientY); else show(el, e.clientX, e.clientY, false); });
    el.addEventListener("mouseleave", () => { if (!scrubbing) hide(el); });
    el.addEventListener("click", (e) => { e.stopPropagation(); if (Date.now() - S.lastTouchAt > 700) show(el, e.clientX, e.clientY, false); });
    el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top, false); });
    el.addEventListener("blur", () => hide(el));
  });
  if (!root.dataset.tipTouchBound) {
    root.dataset.tipTouchBound = "1";
    root.addEventListener("contextmenu", (e) => { if (e.target.closest && e.target.closest(".svg-chart")) e.preventDefault(); });
    root.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      lastTouchAt = Date.now(); sync();
      if (!e.target.closest || !e.target.closest(".svg-chart")) { hide(null); return; }
      const el = tipAt(e.clientX, e.clientY);
      if (el) { scrubbing = true; sync(); show(el, e.clientX, e.clientY, true); }
      else hide(null); /* chạm chỗ trống trong biểu đồ: ẩn ngay */
    }, { passive: true });
    root.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse" || !scrubbing) return;
      lastTouchAt = Date.now(); sync();
      const el = tipAt(e.clientX, e.clientY);
      if (el) show(el, e.clientX, e.clientY, true);
      else hide(null); /* kéo ra khỏi cột: ẩn, kéo vào lại cột khác sẽ hiện lại */
    }, { passive: true });
    const endTouch = (e) => {
      if (e.pointerType === "mouse") return;
      lastTouchAt = Date.now(); sync();
      if (scrubbing) { scrubbing = false; sync(); if (activeEl) scheduleHide(); }
    };
    root.addEventListener("pointerup", endTouch, { passive: true });
    root.addEventListener("pointercancel", (e) => { /* trình duyệt nhận vuốt cuộn trang: ẩn tag, không cản cuộn */
      if (e.pointerType === "mouse") return;
      scrubbing = false; sync();
      hide(null);
    }, { passive: true });
    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" && (!e.target.closest || !e.target.closest(".svg-chart"))) hide(null);
    }, { passive: true });
  }
  document.addEventListener("click", (e) => { if (Date.now() - S.lastTouchAt > 700 && (!e.target.closest || !e.target.closest("[data-tip]"))) hide(null); });
}
/* Biểu đồ + bảng tổng hợp doanh thu/lãi theo tháng */
function monthlySummaryHTML(months) {
  const rows = [...months].reverse().map((r) => `
    <div class="month-row">
      <span class="month-name">${esc(r.displayLabel || r.label)}</span>
      <span class="month-orders">${r.orders} đơn${r.noCost ? " · chưa ghi tiền nhập" : ""}</span>
      <span class="month-revenue">${money(r.revenue)}</span>
      ${r.noCost ? `<span class="month-profit warn">Chưa tính được lãi</span>` : `<span class="month-profit ${r.profit < 0 ? "neg" : "pos"}">${money(r.profit)}</span>`}
    </div>`).join("");
  return `<div class="month-summary" role="table" aria-label="Tổng hợp doanh thu và lãi theo tháng">
    <div class="month-row month-head" role="row"><span>Tháng</span><span>Số đơn</span><span>Doanh thu</span><span>Lãi/lỗ</span></div>
    ${rows}
  </div>`;
}
function monthlyChartCard(months) {
  const rows = months.map((r) => ({
    label: r.displayLabel || r.label, shortLabel: r.label, revenue: r.revenue, profit: r.noCost ? 0 : r.profit, orders: r.orders,
    noCost: r.noCost,
    note: [r.partial ? `Tháng chưa hết, số liệu đến ${dmy(r.lastDate)}` : "", r.noCost ? "Chưa ghi tiền nhập/chi phí tháng này nên lãi chưa đúng" : ""].filter(Boolean).join("\n")
  }));
  return `<div class="card monthly-full"><h3>Doanh thu theo tháng</h3>${revenueProfitChart(rows, { emptyText: "Chưa có số liệu doanh thu/lãi theo tháng. Ghi đơn bán/nhập trong tháng để tổng hợp hiện ở đây.", ariaLabel: "Biểu đồ doanh thu và lãi theo tháng", profitLabel: "Lãi tháng", wide: true })}${monthlySummaryHTML(months)}</div>`;
}


function tableHTML(headers, rowsHTML, totalHTML, opts = {}) {
  if (!rowsHTML) return `<p class="empty">${esc(opts.emptyText || "Chưa có dữ liệu. Bấm nút Thêm để nhập dòng đầu tiên.")}</p>`;
  /* Bảng không có thao tác (vd Hàng cần soạn) không chừa cột cuối trống.
     Chế độ chọn nhiều để xoá thêm cột ô tích ở đầu mỗi hàng. */
  const wrapClass = ["table-wrap", opts.className || ""].filter(Boolean).join(" ");
  return `<div class="${wrapClass}"><table><thead><tr>${opts.select ? `<th class="select-head">Chọn</th>` : ""}${headers.map((h) => `<th class="${h.num ? "num" : ""}">${esc(h.label)}</th>`).join("")}${opts.noActions ? "" : `<th class="actions-head">${esc(opts.actionsLabel ?? "Thao tác")}</th>`}</tr></thead>
    <tbody>${rowsHTML}${totalHTML || ""}</tbody></table></div>`;
}
/* Nhãn rút gọn cho thẻ điện thoại: nhãn dài xuống dòng xấu, giá trị một hàng.
   Tiêu đề cột máy tính giữ nguyên (định nghĩa riêng ở tableHTML). */
const MOBILE_LABELS = {
  "Thời gian áp dụng": "Áp dụng",
  "Đến hạn": "Đến hạn",
  "Thành tiền / đã trả": "Thành tiền",
  "Tổng / đã thu": "Tổng phải thu",
  "Kg nhận": "Kg nhận",
  "Kg cân": "Kg cân",
  "Cần nhập": "Cần nhập",
  "Tồn kiểm tra": "Tồn kiểm tra",
  "Còn nợ NCC": "Còn nợ NCC",
  "Bao bì / vận chuyển": "Bao bì / VC"
};
function cells(values) {
  return values.map((v) => {
    const classes = [v.num ? "num" : "", v.wrap ? "wrap" : "", v.pri ? `pri pri-${v.pri}` : "", v.hideEmpty ? "hide-empty" : ""].filter(Boolean).join(" ");
    const style = v.pri ? ` style="--mobile-order:${v.pri}"` : "";
    /* Bọc giá trị trong một khối: ghi chú phụ (cell-note) xuống dòng nhỏ
       dưới giá trị chính trên điện thoại, không chen ngang cạnh tên/số.
       Nội dung phụ ngắn (Đơn từ tin nhắn, đặt X kg, đã thu, VC...) và
       tên ngắn giữ một dòng khi vừa, tránh ngắt vụn thô; nội dung dài
       vẫn xuống dòng gọn trong cột/thẻ. */
    /* Không ép một dòng theo số ký tự: ngắn vừa cột tự nằm một dòng,
       dài hơn cột tự xuống dòng trong ô (CSS .cell-value), không tràn
       sang ô kề. */
    const html = String(v.html);
    return `<td data-label="${esc(MOBILE_LABELS[v.label] || v.label)}" class="${classes}"${style}><span class="cell-value">${html}</span></td>`;
  }).join("");
}
function rowMenuBtn(collection, id, extra = "") {
  return `<button type="button" class="btn small ghost row-menu-btn" data-row-menu data-menu-collection="${esc(collection)}" data-menu-id="${esc(id)}" ${extra} aria-haspopup="dialog" aria-expanded="false" aria-label="Thêm tác vụ" title="Thêm tác vụ">⋮</button>`;
}
function rowActions(collection, id) {
  return `<td class="actions-cell"><div class="actions">${rowMenuBtn(collection, id)}</div></td>`;
}
/* Menu ba chấm dọc Sửa / Xoá cho mọi dòng bảng, dùng chung kiểu với menu
   Báo giá tuần: gắn vào body position:fixed để không bị khung bảng cắt. */
let rowMenuEl = null;
function closeRowMenu() {
  if (rowMenuEl) { rowMenuEl.remove(); rowMenuEl = null; }
  document.querySelectorAll("[data-row-menu][aria-expanded='true']")
    .forEach((b) => b.setAttribute("aria-expanded", "false"));
}
function openRowMenu(btn, collection, id) {
  const wasOpen = rowMenuEl && rowMenuEl.dataset.collection === collection && rowMenuEl.dataset.id === id;
  closeRowMenu();
  if (typeof closeQuoteMenu === "function") closeQuoteMenu();
  if (wasOpen) return;
  const menu = document.createElement("div");
  menu.className = "quote-menu row-menu";
  menu.dataset.collection = collection;
  menu.dataset.id = id;
  menu.setAttribute("role", "menu");
  const canDelete = !currentUser || currentUser.role !== "staff";
  menu.innerHTML = `
    ${btn.dataset.debtUnset ? `<button type="button" role="menuitem" data-row-debt-days>Đặt hạn nợ</button>` : ""}
    <button type="button" role="menuitem" data-row-edit>Sửa</button>
    ${canDelete ? `<button type="button" role="menuitem" class="danger" data-row-delete>Xoá</button>` : ""}`;
  document.body.appendChild(menu);
  rowMenuEl = menu;
  btn.setAttribute("aria-expanded", "true");
  const r = btn.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8));
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  menu.style.left = left + "px";
  menu.style.top = top + "px";
  menu.querySelector("[data-row-edit]").addEventListener("click", () => {
    closeRowMenu();
    const record = (DB[collection] || []).find((x) => x.id === id);
    if (record && collection === "customers") openCustomerEditForm(record.name);
    else if (record) openForm(collection, record);
    else toast("Không tìm thấy thông tin này, dữ liệu có thể đã thay đổi. Hãy tải lại trang.");
  });
  const debtDaysBtn = menu.querySelector("[data-row-debt-days]");
  if (debtDaysBtn) debtDaysBtn.addEventListener("click", () => {
    closeRowMenu();
    openDebtDaysForm(btn.dataset.debtName || "");
  });
  const deleteBtn = menu.querySelector("[data-row-delete]");
  if (deleteBtn) deleteBtn.addEventListener("click", () => {
    closeRowMenu();
    confirmDelete(collection, id);
  });
  const first = menu.querySelector("button");
  if (first) first.focus();
}
document.addEventListener("click", (ev) => {
  if (rowMenuEl && !rowMenuEl.contains(ev.target) && !ev.target.closest("[data-row-menu]")) closeRowMenu();
});
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeRowMenu(); });
window.addEventListener("resize", closeRowMenu);
window.addEventListener("scroll", closeRowMenu, true);
function bindRowActions(root) {
  root.querySelectorAll("[data-row-menu]").forEach((b) => b.addEventListener("click", () => {
    openRowMenu(b, b.dataset.menuCollection, b.dataset.menuId);
  }));
  root.querySelectorAll("[data-collect]").forEach((b) => b.addEventListener("click", () => openCollectModal(b.dataset.collect)));
  root.querySelectorAll("[data-debt-days]").forEach((b) => b.addEventListener("click", () => openDebtDaysForm(b.dataset.debtDays)));
  root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => openForm(b.dataset.add, null)));
  root.querySelectorAll("[data-spoilage-multi]").forEach((b) => b.addEventListener("click", openSpoilageMulti));
  root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
  root.querySelectorAll("[data-scroll]").forEach((b) => b.addEventListener("click", () => {
    const el = document.getElementById(b.dataset.scroll);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
}
function toolbarHTML(collection, addLabel, placeholder, extraHTML = "") {
  return `<div class="toolbar">
    <input type="search" id="searchBox" placeholder="${esc(placeholder)}" value="${esc(searchText)}" aria-label="Tìm kiếm">
    ${extraHTML}
    <button class="btn" data-add="${collection}" style="--accent:${accentOf(section)}">+ ${esc(addLabel)}</button>
  </div>`;
}
function bindSearch() {
  const box = $("#searchBox");
  if (!box) return;
  const apply = () => {
    const current = $("#searchBox");
    if (!current) return;
    searchText = current.value;
    const wasFocused = document.activeElement === current;
    const pos = current.selectionStart;
    /* renderPreserving giữ vị trí cuộn; render() mặc định không chạy lại
       hiệu ứng hiện hình nên gõ từng chữ không còn nháy màn hình. */
    renderPreserving();
    if (!wasFocused) return;
    const again = $("#searchBox");
    if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(pos, pos); } catch (e) { /* bỏ qua */ } }
  };
  /* Từ khoá cập nhật ngay, vẽ lại sau 250ms ngừng gõ (Enter: lọc ngay). */
  const debouncedApply = debounceSearch(apply);
  box.addEventListener("input", (ev) => { if (!ev.isComposing) { searchText = box.value; debouncedApply(); } });
  box.addEventListener("compositionend", () => { searchText = box.value; debouncedApply(); });
  box.addEventListener("keydown", (ev) => { if (ev.key === "Enter") debouncedApply.flush(); });
}
/* Tìm kiếm khớp một phần, bỏ dấu: gõ "ngổ", "ngo" hay "rau ngo" đều
   thấy Rau ngổ; nhiều từ thì mọi từ phải khớp. */
const searchMatchText = (hay, query) => {
  const q = normGroupKey(query);
  if (!q) return true;
  const h = normGroupKey(hay);
  return q.split(" ").every((t) => h.includes(t));
};
const matchSearch = (obj) => !searchText || searchMatchText(JSON.stringify(obj), searchText);


/* Số liệu bổ sung Tổng quan (24/12/2026): tiền thực thu, nợ đến hạn,
   đơn chưa giao, so sánh doanh thu hôm qua, cảnh báo tồn âm rút gọn. */

/* Bộ lọc kỳ Tổng quan: Hôm nay/Tuần này/Tháng này/Tùy chọn (24/12/2026).
   Doanh thu, lãi, tiền đã thu, bán chạy và biểu đồ theo kỳ; công nợ tổng,
   nợ đến hạn, đơn giao/chưa giao là trạng thái hiện tại. */
let dashRange = { kind: "today", from: "", to: "" };
function dashPeriod() {
  const today = todayISO();
  let from = today, to = today, label = "Hôm nay", short = dmy(today).slice(0, 5), prevLabel = "hôm qua";
  if (dashRange.kind === "week") {
    const d = new Date(today + "T00:00:00");
    const dow = (d.getDay() + 6) % 7; /* thứ Hai = 0 */
    from = addDaysISO(today, -dow); label = "Tuần này"; short = "tuần này"; prevLabel = "tuần trước";
  } else if (dashRange.kind === "month") {
    from = today.slice(0, 8) + "01"; label = "Tháng " + monthLabel(monthKeyOf(today)); short = "tháng này"; prevLabel = "tháng trước";
  } else if (dashRange.kind === "custom") {
    from = dashRange.from || today; to = dashRange.to || today;
    if (from > to) [from, to] = [to, from];
    if (to > today) to = today;
    if (from > today) from = today;
    label = dmy(from).slice(0, 5) + "–" + dmy(to).slice(0, 5); short = label; prevLabel = "kỳ trước";
  }
  const days = Math.round((new Date(to + "T00:00:00") - new Date(from + "T00:00:00")) / 86400000) + 1;
  const prevTo = addDaysISO(from, -1), prevFrom = addDaysISO(prevTo, -(days - 1));
  return { kind: dashRange.kind, from, to, days, label, short, prevFrom, prevTo, prevLabel };
}
function periodFigures(from, to) {
  to = to > todayISO() ? todayISO() : to; /* đơn/phiếu ngày tương lai chưa ghi nhận */
  const inRange = (x) => x.date >= from && x.date <= to;
  const sales = DB.sales.filter(inRange), purchases = DB.purchases.filter(inRange), costsRows = DB.dayCosts.filter(inRange);
  const revenue = sum(sales, saleTotal), importCost = sum(purchases, buyTotal);
  const costs = sum(sales, (s) => num(s.packFee) + num(s.shipFee)) +
    sum(costsRows, (d) => num(d.packCost) + num(d.shipCost) + num(d.staffCount) * num(d.staffWage) + num(d.otherCost));
  return { revenue, importCost, costs, profit: revenue - importCost - costs, orders: sales.length, sales };
}
function periodCollected(from, to) {
  to = to > todayISO() ? todayISO() : to;
  if (Array.isArray(DB.paymentsDaily)) {
    const rows = DB.paymentsDaily.filter((p) => p.date >= from && p.date <= to);
    return { amount: sum(rows, (p) => num(p.amount)), count: sum(rows, (p) => num(p.count)) };
  }
  const sales = DB.sales.filter((s) => s.date >= from && s.date <= to && num(s.paid) > 0);
  return { amount: sum(sales, (s) => Math.round(num(s.paid))), count: sales.length };
}
function dashFilterHTML() {
  const p = dashPeriod();
  const btn = (kind, text) => `<button type="button" class="dash-range-btn${dashRange.kind === kind ? " active" : ""}" data-dash-range="${kind}" aria-pressed="${dashRange.kind === kind}">${text}</button>`;
  return `<div class="dash-filter" role="group" aria-label="Lọc Tổng quan theo ngày">
    ${btn("today", "Hôm nay")}${btn("week", "Tuần này")}${btn("month", "Tháng này")}${btn("custom", "Tùy chọn")}
    ${dashRange.kind === "custom" ? `<span class="dash-custom"><input type="date" id="dashFrom" max="${todayISO()}" value="${p.from}" aria-label="Từ ngày"><span>–</span><input type="date" id="dashTo" max="${todayISO()}" value="${p.to}" aria-label="Đến ngày"></span>` : ""}
    <span class="dash-period-label">${esc(p.label)}${dashRange.kind === "today" ? " · " + dmy(p.from) : ""}</span>
  </div>`;
}
function bindDashFilter(content) {
  content.querySelectorAll("[data-dash-range]").forEach((b) => b.addEventListener("click", () => {
    dashRange.kind = b.dataset.dashRange;
    if (dashRange.kind === "custom" && !dashRange.from) { dashRange.from = todayISO(); dashRange.to = todayISO(); }
    render();
  }));
  const from = content.querySelector("#dashFrom"), to = content.querySelector("#dashTo");
  if (from) from.addEventListener("change", () => { if (from.value) { dashRange.from = from.value; render(); } });
  if (to) to.addEventListener("change", () => { if (to.value) { dashRange.to = to.value; render(); } });
}

function dashboardExtras() {
  const today = todayISO();
  const todaySales = DB.sales.filter((s) => s.date === today);
  const pay = DB.paymentsToday && DB.paymentsToday.date === today ? DB.paymentsToday : null;
  const collected = pay ? num(pay.amount) : sum(todaySales, (s) => Math.round(num(s.paid)));
  const collectedCount = pay ? num(pay.count) : todaySales.filter((s) => num(s.paid) > 0).length;
  let dueAmount = 0, dueCustomers = 0;
  const canDebt = typeof canSeeDebtUI !== "function" || canSeeDebtUI();
  for (const c of canDebt ? allCustomers() : []) {
    if (c.debt <= 0 || !hasCreditDays(c.creditDays)) continue;
    const days = Math.max(0, Math.round(Number(c.creditDays)));
    const amt = sum((c.lots || []).filter((l) => addDaysISO(l.date, days) <= today), (l) => l.remaining);
    if (amt > 0) { dueAmount += amt; dueCustomers += 1; }
  }
  const groups = deliveryGroups(todaySales, today);
  const undeliveredGroups = groups.filter((g) => deliveryStatusOf(g, today) !== "da_giao");
  const undeliveredRows = undeliveredGroups.flatMap((g) => g.rows);
  const undeliveredKg = sum(undeliveredRows, kgRealOf);
  const todayRevenue = sum(todaySales, saleTotal);
  const yesterdayRevenue = sum(DB.sales.filter((s) => s.date === addDaysISO(today, -1)), saleTotal);
  let compareText;
  if (yesterdayRevenue > 0) {
    const pct = (todayRevenue - yesterdayRevenue) / yesterdayRevenue * 100;
    compareText = `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% so với hôm qua`;
  } else compareText = todayRevenue > 0 ? "Hôm qua chưa có doanh thu" : "Hôm qua cũng chưa có doanh thu";
  return { today, todaySales, collected: canDebt ? collected : 0, collectedCount: canDebt ? collectedCount : 0, dueAmount, dueCustomers,
    undeliveredCount: undeliveredRows.length, undeliveredCustomers: undeliveredGroups.length,
    undeliveredKg, todayRevenue, yesterdayRevenue, compareText };
}
function negativeStockAlertHTML(negativeStock) {
  if (!negativeStock.length) return "";
  const sorted = [...negativeStock].sort((a, b) => a.stock - b.stock);
  const worst = sorted[0];
  return `<details class="alert-row red neg-stock"><summary><span class="alert-icon">⚠</span><span class="alert-text"><b>${sorted.length} mặt hàng tồn âm</b> · nặng nhất: ${esc(worst.product)} ${kg(worst.stock)}&nbsp;&nbsp;<span class="alert-reason">Bán nhiều hơn nhập · bấm xem chi tiết</span></span></summary><div class="neg-stock-list">${sorted.map((r) => `<div class="neg-stock-row"><span><b>${esc(r.product)}</b></span><span>tồn âm ${kg(r.stock)}</span></div>`).join("")}</div></details>`;
}
function profitCardHTML(fig, latest) {
  const unknown = fig.revenue > 0 && fig.importCost === 0;
  if (unknown) return `<div class="card kpi kpi-main kpi-profit" style="--accent:#d9a400"><div class="label">${sectionIcon("profit", "kpi-icon")}<span class="kpi-label-text">Lãi ${esc(latest)}</span></div><div class="value warn-value">Chưa tính được lãi</div><div class="hint">⚠ Chưa ghi tiền nhập</div></div>`;
  return `<div class="card kpi kpi-main kpi-profit" style="--accent:#d9a400"><div class="label">${sectionIcon("profit", "kpi-icon")}<span class="kpi-label-text">Lãi ${esc(latest)}</span></div><div class="value ${fig.profit < 0 ? "neg" : "pos"}">${money(fig.profit)}</div><div class="hint">Sau nhập + chi phí</div></div>`;
}

/* Tổng quan */
/* Tổng quan cho nhân viên: chỉ việc bán/giao/tồn, không lãi lỗ, không công nợ */
function viewDashboardStaff() {
  const dates = uniq(DB.sales.filter((x) => x.date <= todayISO()).map((s) => s.date));
  const latest = dates.length ? dates[dates.length - 1] : todayISO();
  const delivery = DB.sales.filter((s) => s.date === latest);
  const negativeStock = stockRows().filter((r) => r.stock < 0);
  const customersToday = uniq(delivery.map((s) => s.customer)).length;
  const ex = dashboardExtras();
  const period = dashPeriod();
  const fig = periodFigures(period.from, period.to);
  const collectedPeriod = periodCollected(period.from, period.to);
  return `
  ${dashFilterHTML()}
  <div class="kpi-rows">
    <div class="grid kpis kpis-primary kpis-flex">
      <div class="card kpi kpi-main kpi-money" style="--accent:#22a35a"><div class="label">${sectionIcon("sales", "kpi-icon")}<span class="kpi-label-text">Doanh thu ${esc(period.short)}</span></div><div class="value">${money(fig.revenue)}</div><div class="hint">${fig.orders} đơn trong kỳ</div></div>
      ${canSeeDebtUI() ? `<div class="card kpi kpi-main kpi-money" style="--accent:#2e9e6b"><div class="label">${sectionIcon("debt", "kpi-icon")}<span class="kpi-label-text">Tiền đã thu</span></div><div class="value">${money(collectedPeriod.amount)}</div><div class="hint">${collectedPeriod.count} lượt · tiền mặt</div></div>
      <div class="card kpi kpi-main kpi-due" style="--accent:#d95d39"><div class="label">${sectionIcon("debt", "kpi-icon")}<span class="kpi-label-text">Nợ đến hạn</span></div><div class="value debt-value">${money(ex.dueAmount)}</div><div class="hint">Hiện tại · ${ex.dueCustomers} khách</div></div>` : ""}
      <div class="card kpi kpi-main kpi-delivery" style="--accent:#3b82c4"><div class="label">${sectionIcon("delivery", "kpi-icon")}<span class="kpi-label-text">Tổng đơn giao</span></div><div class="value">${ex.todaySales.length} đơn · ${kg(sum(ex.todaySales, kgRealOf))}</div><div class="hint">Hiện tại · ${uniq(ex.todaySales.map((x) => x.customer)).length} khách cần giao</div></div>
    </div>
    <div class="grid kpis kpis-secondary kpis-flex">
      <div class="card kpi kpi-sub kpi-undelivered" style="--accent:#64748b"><div class="label">${sectionIcon("delivery", "kpi-icon")}<span class="kpi-label-text">Chưa giao</span></div><div class="value">${ex.undeliveredCount}/${ex.todaySales.length} đơn</div><div class="hint">Hiện tại · ${kg(ex.undeliveredKg)} · ${ex.undeliveredCustomers} khách</div></div>
      <div class="card kpi kpi-sub" style="--accent:#8a9b34"><div class="label">${sectionIcon("stock", "kpi-icon")}<span class="kpi-label-text">Tồn cần chú ý</span></div><div class="value">${negativeStock.length} mặt hàng</div><div class="hint">${negativeStock.length ? "Tồn đang âm, kiểm tra phiếu nhập" : "Không có mặt hàng tồn âm"}</div></div>
    </div>
  </div>
  ${negativeStock.length ? `<div class="card" style="margin-top:14px"><h3>Cần chú ý ngay</h3><div class="alert-list">${negativeStockAlertHTML(negativeStock)}</div></div>` : ""}
  <details class="card today-full dash-collapse" style="margin-top:14px"><summary>Việc hôm nay</summary>
      <p>1. Hàng về thì ghi ở mục <span class="jump-wrap"><button class="jump" data-go="purchases">Nhập hàng</button>.</span></p>
      <p>2. Khách đặt hàng thì ghi ở <span class="jump-wrap"><button class="jump" data-go="sales">Bán sỉ</button>,</span> cân xong sửa kg cân thực.</p>
      <p>3. Soạn và giao theo mục <span class="jump-wrap"><button class="jump" data-go="delivery">Giao hàng hôm nay</button>.</span></p>
      ${canSeeDebtUI() ? `<p>4. Khách trả tiền thì vào <button class="jump" data-go="debt">Công nợ khách</button> bấm Thu tiền.</p>` : ""}
  </details>`;
}

function viewDashboard() {
  if (isStaffUser()) return viewDashboardStaff();
  const dates = uniq(DB.sales.filter((x) => x.date <= todayISO()).map((s) => s.date));
  const latest = dates.length ? dates[dates.length - 1] : todayISO();
  const period = dashPeriod();
  const fig = periodFigures(period.from, period.to);
  const prevFig = periodFigures(period.prevFrom, period.prevTo);
  const collectedPeriod = periodCollected(period.from, period.to);
  const comparePct = prevFig.revenue > 0 ? (fig.revenue - prevFig.revenue) / prevFig.revenue * 100 : null;
  const compareShort = comparePct === null ? (fig.revenue > 0 ? "Kỳ trước chưa có" : "Chưa có doanh thu")
    : `${comparePct >= 0 ? "▲" : "▼"} ${Math.abs(comparePct).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
  const totalDebt = sum(allCustomers(), (c) => Math.max(0, c.debt));
  const warns = debtWarnings();
  const negativeStock = stockRows().filter((r) => r.stock < 0);
  const delivery = DB.sales.filter((s) => s.date === latest);
  const ex = dashboardExtras();
  /* Biểu đồ ngày: 14 ngày liên tục kết thúc ở ngày dữ liệu mới nhất (hoặc hôm nay nếu mới hơn),
     ngày không bán hiện 0 — đơn nợ cũ cách xa không bị nối thành xu hướng giả. */
  const latestAll = uniq([...DB.sales.map((s) => s.date), ...DB.purchases.map((s) => s.date), ...DB.dayCosts.map((d) => d.date)].filter((d) => d <= todayISO())).slice(-1)[0] || todayISO();
  const rangeEnd = period.kind === "today" ? (todayISO() > latestAll ? todayISO() : latestAll) : period.to;
  const rangeStart = period.kind === "today" ? addDaysISO(rangeEnd, -13) : period.from;
  const chartDays = Math.min(732, Math.round((new Date(rangeEnd + "T00:00:00") - new Date(rangeStart + "T00:00:00")) / 86400000) + 1);
  const dailyRows = Array.from({ length: chartDays }, (_, i) => {
    const date = addDaysISO(rangeStart, i);
    const f = dayFigures(date);
    const orders = DB.sales.filter((x) => x.date === date).length;
    const noCost = f.revenue > 0 && f.importCost === 0;
    return { label: dmy(date), shortLabel: dmy(date).slice(0, 5), revenue: f.revenue, profit: noCost ? 0 : f.profit, orders, noCost,
      note: noCost ? "Chưa ghi tiền nhập/chi phí ngày này nên lãi chưa đúng" : (orders === 0 ? "Không có đơn bán ngày này" : "") };
  });
  const customers = allCustomers();
  /* Xếp hạng theo tháng hiện tại (theo dữ liệu mới nhất) để quyết định nhập hàng / chăm khách */
  const periodLabel = period.label;
  const periodShort = period.label;
  const monthSales = fig.sales;
  const monthRevenue = sum(monthSales, saleTotal);
  const revenueByCustomer = customers.map((c) => {
      const rows = monthSales.filter((x) => nameKeyOf(x.customer) === nameKeyOf(c.name));
      const value = sum(rows, saleTotal);
      const risk = debtRisk(c);
      return { label: c.name, value, text: money(value), valueText: fmtAxis(value), color: "#f2b705",
        orders: rows.length, share: pctText(value, monthRevenue), debt: c.debt, risk: risk.level === "safe" ? "" : risk.level, riskLabel: risk.label };
    })
    .filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const stockMap = Object.fromEntries(stockRows().map((r) => [r.product, r]));
  const byProduct = {};
  for (const x of monthSales) {
    if (isLump(x)) continue; /* hoá đơn tổng không vào mặt hàng bán chạy */
    if (!byProduct[x.product]) byProduct[x.product] = { kgSold: 0, revenue: 0 };
    const kgSold = kgRealOf(x); if (!(kgSold > 0)) continue; /* thùng/bó/quả không tính kg bán chạy */
    byProduct[x.product].kgSold += kgSold;
    byProduct[x.product].revenue += saleTotal(x);
  }
  const monthKg = sum(Object.values(byProduct), (r) => r.kgSold);
  const topProducts = Object.entries(byProduct).filter(([, r]) => r.kgSold > 0).sort((a, b) => b[1].kgSold - a[1].kgSold).slice(0, 6)
    .map(([label, r]) => {
      const stock = stockMap[label] ? stockMap[label].stock : 0;
      return { label, value: Math.round(r.kgSold * 10) / 10, text: kg(r.kgSold),
        valueText: kg(r.kgSold),
        share: pctText(r.kgSold, monthKg), revenue: r.revenue, stock,
        flag: stock < 0 ? "tồn âm" : "" };
    });

  return `
  ${dashFilterHTML()}
  <div class="kpi-rows">
    <div class="grid kpis kpis-primary">
      <div class="card kpi kpi-main kpi-money" style="--accent:#22a35a"><div class="label">${sectionIcon("sales", "kpi-icon")}<span class="kpi-label-text">Doanh thu ${esc(period.short)}</span></div><div class="value">${money(fig.revenue)}</div><div class="hint" title="${fig.orders} đơn · ${esc(compareShort)} so với ${esc(period.prevLabel)}">${fig.orders} đơn · ${esc(compareShort)}</div></div>
      <div class="card kpi kpi-main kpi-money" style="--accent:#2e9e6b"><div class="label">${sectionIcon("debt", "kpi-icon")}<span class="kpi-label-text">Tiền đã thu</span></div><div class="value">${money(collectedPeriod.amount)}</div><div class="hint">${collectedPeriod.count} lượt · tiền mặt</div></div>
      ${profitCardHTML(fig, period.short)}
      <div class="card kpi kpi-main kpi-debt" style="--accent:#e07a2f"><div class="label">${sectionIcon("debt", "kpi-icon")}<span class="kpi-label-text">Tổng còn nợ</span></div><div class="value debt-value">${money(totalDebt)}</div><div class="hint">Hiện tại · ${warns.length} khách chú ý</div></div>
    </div>
    <div class="grid kpis kpis-secondary">
      <div class="card kpi kpi-sub kpi-due" style="--accent:#d95d39"><div class="label">${sectionIcon("debt", "kpi-icon")}<span class="kpi-label-text">Nợ đến hạn</span></div><div class="value debt-value">${money(ex.dueAmount)}</div><div class="hint">Hiện tại · ${ex.dueCustomers} khách</div></div>
      <div class="card kpi kpi-sub kpi-delivery" style="--accent:#3b82c4"><div class="label">${sectionIcon("delivery", "kpi-icon")}<span class="kpi-label-text">Tổng đơn giao</span></div><div class="value">${ex.todaySales.length} đơn · ${kg(sum(ex.todaySales, kgRealOf))}</div><div class="hint">Hiện tại · kg cân thực</div></div>
      <div class="card kpi kpi-sub kpi-undelivered" style="--accent:#64748b"><div class="label">${sectionIcon("delivery", "kpi-icon")}<span class="kpi-label-text">Chưa giao</span></div><div class="value">${ex.undeliveredCount}/${ex.todaySales.length} đơn</div><div class="hint">Hiện tại · ${kg(ex.undeliveredKg)} · ${ex.undeliveredCustomers} khách</div></div>
    </div>
  </div>
  ${(warns.length || negativeStock.length) ? `<div class="card" style="margin-top:14px"><h3>Cần chú ý ngay</h3><div class="alert-list">${warns.map((w) => `<div class="alert-row ${w.level}"><span class="alert-icon">⚠</span><span class="alert-text"><b>${esc(w.customer)}:</b> còn nợ ${money(w.debt)}&nbsp;&nbsp;<span class="alert-reason">${esc(w.shortReasons.join(" · "))}</span></span></div>`).join("")}${negativeStockAlertHTML(negativeStock)}</div></div>` : ""}
  <div class="grid two" style="margin-top:14px">
    <div class="card chart-card"><h3>Doanh thu &amp; lãi theo ngày</h3><p class="chart-sub">${period.kind === "today" ? "14 ngày gần nhất" : esc(period.label)}</p>${revenueProfitChart(dailyRows, { emptyText: "Chưa có doanh thu/lãi trong kỳ này. Ghi đơn bán ở mục Bán sỉ để biểu đồ hiện số." })}</div>
    <div class="card chart-card"><h3>Loại rau bán chạy</h3><p class="chart-sub">${esc(periodShort)} · kg cân thực</p>${hBarChart(topProducts, { emptyText: "Chưa có loại rau nào bán trong kỳ này. Ghi đơn bán ở mục Bán sỉ để xem rau bán chạy.", color: "#35c759", ariaLabel: "Biểu đồ loại rau bán chạy theo kg cân thực", unit: "kg", fmtTick: (v) => String(Math.round(v)), tip: (r) => `${r.label} — ${periodLabel}\nĐã bán: ${kg(r.value)} (${r.share} tổng kg)\nDoanh thu loại này: ${money(r.revenue)}\nTồn hiện tại: ${kg(r.stock)}${r.stock < 0 ? " ⚠ tồn âm, kiểm tra phiếu nhập" : ""}` })}</div>
    <div class="card chart-card"><h3>Còn nợ theo khách</h3>${debtPairChart(customers)}</div>
    <div class="card chart-card"><h3>Doanh thu theo khách</h3><p class="chart-sub">${esc(periodShort)}</p>${hBarChart(revenueByCustomer, { emptyText: "Chưa có doanh thu theo khách trong kỳ này. Ghi đơn bán ở mục Bán sỉ để xem khách mua nhiều nhất.", color: "#f2b705", ariaLabel: "Biểu đồ doanh thu theo khách", tip: (r) => `${r.label} — ${periodLabel}\nDoanh thu: ${money(r.value)} (${r.share} tổng kỳ)\nSố đơn: ${r.orders}\nCòn nợ hiện tại: ${money(Math.max(0, r.debt))}${r.risk ? ` ⚠ ${r.riskLabel}` : ""}` })}</div>
  </div>
  <details class="card dash-collapse" style="margin-top:14px"><summary>Doanh thu theo tháng</summary>${monthlyChartCard(monthlyFigures())}</details>
  <details class="card today-full dash-collapse" style="margin-top:14px"><summary>Việc hôm nay</summary>
      <p>1. Nhập hàng buổi sáng ở mục <span class="jump-wrap"><button class="jump" data-go="purchases">Nhập hàng</button>.</span></p>
      <p>2. Khách đặt hàng thì ghi ở <span class="jump-wrap"><button class="jump" data-go="sales">Bán sỉ</button>,</span> cân xong sửa kg cân thực.</p>
      <p>3. Soạn hàng theo mục <span class="jump-wrap"><button class="jump" data-go="delivery">Giao hàng hôm nay</button>.</span></p>
      <p>4. Cuối ngày nhập chi phí ở <button class="jump" data-go="profit">Lãi lỗ theo ngày</button> để xem lãi thật.</p>
  </details>`;
}

/* ---------- Báo giá theo bảng ---------- */
const normName = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/* Khoá so khớp nhóm hàng: bỏ dấu, thường hoá, gọn khoảng trắng. */
function normGroupKey(v) {
  return String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .trim().toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
/* Tên nhóm chuẩn: trùng nhóm sẵn có (theo khoá trên) thì lấy đúng tên sẵn có. */
function canonicalQuoteGroup(bookId, group, excludeId) {
  const typed = String(group ?? "").trim().replace(/\s+/g, " ");
  if (!typed) return "";
  const items = (DB.quoteItems || []).filter((i) => i.bookId === bookId && i.id !== excludeId)
    .slice().sort((a, b) => num(a.sort) - num(b.sort));
  const found = items.find((i) => normGroupKey(i.group) === normGroupKey(typed));
  return found ? String(found.group).trim() : typed;
}
/* Số thứ tự để mặt hàng nằm cuối nhóm của nó (số thập phân chen giữa hai nhóm
   kề nhau, lưu bền vững trong cột STT; STT hiển thị/xuất tự đánh lại 1..n). */
function quoteItemSortAtGroupEnd(bookId, group, excludeId) {
  const items = orderedQuoteItems((DB.quoteItems || []).filter((i) => i.bookId === bookId && i.id !== excludeId));
  const maxSort = Math.max(0, ...items.map((i) => num(i.sort)));
  const key = normGroupKey(group);
  if (!key) return maxSort + 1;
  const groupItems = items.filter((i) => normGroupKey(i.group) === key);
  if (!groupItems.length) return maxSort + 1; /* nhóm mới: cuối bảng */
  const last = groupItems[groupItems.length - 1];
  const idx = items.indexOf(last);
  const next = items[idx + 1];
  if (!next) return num(last.sort) + 1;
  if (num(next.sort) > num(last.sort)) return (num(last.sort) + num(next.sort)) / 2;
  return num(last.sort) + 0.001;
}
/* Thứ tự hiển thị/xuất: theo nhóm (nhóm xuất hiện trước đứng trước),
   trong nhóm theo số thứ tự đã lưu. Tên nhóm trùng khác hoa/dấu được gộp
   về tên nhóm gặp đầu tiên, nên dữ liệu cũ cũng tự ngay ngắn lại. */
function orderedQuoteItems(items) {
  const base = (items || []).map((item, idx) => ({ item, idx, sort: num(item.sort) || idx + 1 }))
    .sort((a, b) => a.sort - b.sort || a.idx - b.idx);
  const groupOrder = new Map();
  const groupName = new Map();
  for (const { item } of base) {
    const key = normGroupKey(item.group);
    if (!groupOrder.has(key)) {
      groupOrder.set(key, groupOrder.size);
      groupName.set(key, String(item.group || "").trim());
    }
  }
  return base
    .sort((a, b) => (groupOrder.get(normGroupKey(a.item.group)) - groupOrder.get(normGroupKey(b.item.group))) || a.sort - b.sort || a.idx - b.idx)
    .map(({ item }, i) => ({ ...item, group: groupName.get(normGroupKey(item.group)), stt: i + 1 }));
}
function quoteBookStatus(book) {
  if (!book) return { key: "draft", label: "Bản nháp", level: "grey" };
  if (book.status === "draft") return { key: "draft", label: "Bản nháp", level: "grey" };
  const today = todayISO();
  if (book.to && book.to < today) return { key: "expired", label: "Đã hết hạn", level: "orange" };
  if (book.from && book.from > today) return { key: "upcoming", label: "Sắp áp dụng", level: "grey" };
  return { key: "active", label: "Đang áp dụng", level: "green" };
}
function quoteItemsOf(book) {
  if (!book) return [];
  if (book.legacy) return orderedQuoteItems(book.items || []);
  return orderedQuoteItems((DB.quoteItems || []).filter((i) => i.bookId === book.bookId));
}
/* Báo giá cũ (từng dòng trong mục quotes) gom thành bảng theo khách + thời gian
   để vẫn xem/xuất/nhân bản được, không mất dữ liệu cũ. */
function legacyQuoteBooks() {
  const groups = new Map();
  for (const q of DB.quotes || []) {
    const key = [q.customer, q.from, q.to].join("|");
    if (!groups.has(key)) {
      groups.set(key, {
        id: "legacy:" + key, bookId: "legacy:" + key, legacy: true,
        customer: q.customer, from: q.from, to: q.to, supplier: "", status: "active", note: "", items: []
      });
    }
    const book = groups.get(key);
    book.items.push({
      id: q.id, bookId: book.bookId, sort: book.items.length + 1, code: "", name: q.product,
      group: "", unit: "Kg", price: num(q.price), note: q.note || "", internalPrice: "", internalStatus: ""
    });
  }
  return [...groups.values()];
}
function allQuoteBooks() {
  const real = (DB.quoteBooks || []).map((b) => ({ ...b }));
  const books = [...real, ...legacyQuoteBooks()];
  const rank = { active: 0, upcoming: 1, draft: 2, expired: 3 };
  return books.sort((a, b) =>
    (rank[quoteBookStatus(a).key] - rank[quoteBookStatus(b).key]) ||
    ((a.legacy ? 1 : 0) - (b.legacy ? 1 : 0)) ||
    String(b.from || "").localeCompare(String(a.from || "")) ||
    String(a.customer).localeCompare(String(b.customer), "vi"));
}
function findQuoteBook(bookId) {
  return allQuoteBooks().find((b) => b.bookId === bookId) || null;
}
/* Giá gợi ý khi ghi đơn bán theo ngày bán/giao: ưu tiên bảng báo giá
   của đúng khách chứa ngày đó, cuối cùng giá trong Danh mục & Giá. */
function suggestedSalePrice(customer, product, dateISO) {
  const c = nameKeyOf(customer), p = nameKeyOf(product);
  if (!p) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(dateISO || "")) ? dateISO : todayISO();
  /* Bảng báo giá áp dụng theo ngày bán/giao của đơn (from <= ngày <= to),
     không theo hôm nay; bảng nháp không gợi ý. Trùng khoảng thì bảng
     bắt đầu muộn nhất thắng. */
  const books = allQuoteBooks()
    .filter((b) => nameKeyOf(b.customer) === c && b.status !== "draft" &&
      (!b.from || b.from <= date) && (!b.to || b.to >= date))
    .sort((a, b) => String(b.from || "").localeCompare(String(a.from || "")));
  for (const book of books) {
    const item = quoteItemsOf(book).find((i) => nameKeyOf(i.name) === p && num(i.price) > 0);
    if (item) return { price: num(item.price), source: `bảng báo giá của ${book.customer}` };
  }
  const cat = (DB.catalog || []).find((x) => nameKeyOf(x.name) === p && num(x.price) > 0);
  if (cat) return { price: num(cat.price), source: "Danh mục & Giá" };
  return null;
}
function bindSalePriceSuggestion(existing) {
  const customerEl = document.getElementById("f-customer");
  const productEl = document.getElementById("f-product");
  const priceEl = document.getElementById("f-price");
  const dateEl = document.getElementById("f-date");
  if (!customerEl || !productEl || !priceEl) return;
  let lastSuggested = "";
  const apply = () => {
    const found = suggestedSalePrice(customerEl.value, productEl.value,
      dateEl ? (parseDMY(dateEl.value) || todayISO()) : todayISO());
    if (!found) return;
    const current = priceEl.value.trim();
    /* Chỉ tự điền khi ô giá trống hoặc đang là giá gợi ý lần trước,
       không ghi đè giá người dùng đã tự sửa. Đơn cũ đang sửa cũng không tự đổi giá. */
    if (existing && current && current !== lastSuggested) return;
    if (!current || current === lastSuggested) {
      priceEl.value = found.price;
      lastSuggested = String(found.price);
      priceEl.dispatchEvent(new Event("input", { bubbles: true }));
      const box = $("#formPreview");
      if (box) box.innerHTML += ` · Giá gợi ý từ ${esc(found.source)}`;
    }
  };
  customerEl.addEventListener("change", apply);
  productEl.addEventListener("change", apply);
  if (dateEl) dateEl.addEventListener("change", apply);
}

/* --- Đọc / ghi Excel (tải thư viện khi cần, trang thường không phải chờ) --- */
let excelJsPromise = null;
function loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!excelJsPromise) {
    excelJsPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
      script.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error("Không tải được bộ đọc Excel."));
      script.onerror = () => { excelJsPromise = null; reject(new Error("Không tải được bộ đọc Excel, kiểm tra kết nối mạng rồi thử lại.")); };
      document.head.appendChild(script);
    });
  }
  return excelJsPromise;
}
const cellText = (v) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text || "").join("");
    if (v.result !== undefined) return cellText(v.result);
    if (v.text !== undefined) return String(v.text);
    if (v instanceof Date) return dmy(normalizeDateValue(v));
    return "";
  }
  return String(v).normalize("NFC").trim();
};
const cellNumber = (v) => {
  if (typeof v === "number") return v;
  if (v && typeof v === "object" && v.result !== undefined) return cellNumber(v.result);
  let t = cellText(v).replace(/\s/g, "").replace(/(đ|vnd|vnđ)$/i, "");
  if (!t) return 0;
  const neg = t.startsWith("-") || /^\(.*\)$/.test(t);
  t = t.replace(/[()]/g, "").replace(/^-/, "").replace(/[^\d.,]/g, "");
  if (!t) return 0;
  /* Giá dạng chữ kiểu Việt/quốc tế: 30.000 / 30,000 / 1.500.000 là ngăn nghìn;
     30.000,5 và 30,000.5 có thập phân; 30,5 / 30.5 là thập phân. */
  const grouped = (sep) => new RegExp("^\\d{1,3}(" + (sep === "." ? "\\." : ",") + "\\d{3})+$").test(t);
  let out;
  if (t.includes(".") && t.includes(",")) {
    const dec = t.lastIndexOf(",") > t.lastIndexOf(".") ? "," : ".";
    const thou = dec === "," ? "." : ",";
    out = Number(t.split(thou).join("").replace(dec, "."));
  } else if (grouped(".") || grouped(",")) {
    out = Number(t.replace(/[.,]/g, ""));
  } else {
    out = Number(t.replace(",", "."));
  }
  return isFinite(out) ? (neg ? -out : out) : 0;
};
/* Đọc một sheet báo giá theo mẫu khách gửi. Trả về thông tin bảng + mặt hàng,
   hoặc null nếu sheet không có cột TÊN HÀNG/ĐƠN GIÁ. */
function parseQuoteSheet(rows, sheetName) {
  const grid = (rows || []).map((r) => (r || []).map(cellText));
  let headerRow = -1, col = {};
  for (let i = 0; i < Math.min(grid.length, 15); i++) {
    const upper = grid[i].map((c) => c.toUpperCase());
    const nameIdx = upper.findIndex((c) => c.includes("TÊN HÀNG") || c.includes("TEN HANG"));
    const priceIdx = upper.findIndex((c) => c.includes("ĐƠN GIÁ") || c.includes("DON GIA"));
    if (nameIdx >= 0 && priceIdx >= 0) {
      headerRow = i;
      col = {
        stt: upper.findIndex((c) => c === "STT"),
        code: upper.findIndex((c) => c.includes("MÃ HH") || c.includes("MA HH") || c === "MÃ"),
        name: nameIdx,
        unit: upper.findIndex((c) => c === "ĐVT" || c === "DVT" || c.includes("ĐƠN VỊ")),
        price: priceIdx,
        note: upper.findIndex((c) => c.includes("GHI CHÚ") || c.includes("GHI CHU")),
        internalPrice: upper.findIndex((c) => c.includes("GIÁ ĐN") || c.includes("GIA DN") || c.includes("GIÁ ĐỀ NGHỊ") || c.includes("GIA DE NGHI")),
        internalStatus: upper.findIndex((c) => c.includes("GIÁ CHỐT") || c.includes("GIA CHOT"))
      };
      /* File mẫu để tiêu đề GIÁ CHỐT ở hàng ngay trên hàng tiêu đề chính. */
      if ((col.internalPrice < 0 || col.internalStatus < 0) && i > 0) {
        const above = grid[i - 1].map((c) => c.toUpperCase());
        if (col.internalPrice < 0) col.internalPrice = above.findIndex((c) => c.includes("GIÁ ĐN") || c.includes("GIA DN") || c.includes("GIÁ ĐỀ NGHỊ") || c.includes("GIA DE NGHI"));
        if (col.internalStatus < 0) col.internalStatus = above.findIndex((c) => c.includes("GIÁ CHỐT") || c.includes("GIA CHOT"));
      }
      break;
    }
  }
  if (headerRow < 0) return null;
  let customer = "", supplier = "", from = "", to = "";
  for (let i = 0; i < headerRow; i++) {
    for (const cell of grid[i]) {
      if (!cell) continue;
      const buyer = cell.match(/Đơn vị mua\s*:\s*(.+)/i);
      if (buyer) customer = buyer[1].trim();
      const seller = cell.match(/Nhà cung cấp\s*:\s*(.+)/i);
      if (seller) supplier = seller[1].trim();
      const period = cell.match(/từ\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (period) {
        const y2 = Number(period[6]);
        const y1 = period[3] ? Number(period[3]) : (Number(period[2]) > Number(period[5]) ? y2 - 1 : y2);
        from = isoFromParts(y1, Number(period[2]), Number(period[1]));
        to = isoFromParts(y2, Number(period[5]), Number(period[4]));
      }
    }
  }
  const items = [];
  let group = "";
  const rawRows = rows || [];
  for (let i = headerRow + 1; i < grid.length; i++) {
    const cells = grid[i];
    const name = (cells[col.name] || "").trim();
    if (!name) continue;
    const code = col.code >= 0 ? (cells[col.code] || "").trim() : "";
    const priceRaw = rawRows[i] ? rawRows[i][col.price] : "";
    const price = cellNumber(priceRaw);
    const isGroup = /^nhóm\b/i.test(name) || (!code && !(price > 0) && col.unit >= 0 && !(cells[col.unit] || "").trim() && cellText(priceRaw) === "");
    if (isGroup) { group = name; continue; }
    const stt = col.stt >= 0 ? cellNumber(rawRows[i] ? rawRows[i][col.stt] : "") : 0;
    items.push({
      sort: stt > 0 ? stt : items.length + 1,
      code, name, group,
      unit: col.unit >= 0 ? (cells[col.unit] || "").trim() || "Kg" : "Kg",
      price,
      note: col.note >= 0 ? (cells[col.note] || "").trim() : "",
      internalPrice: col.internalPrice >= 0 && cellText(rawRows[i] ? rawRows[i][col.internalPrice] : "") !== ""
        ? cellNumber(rawRows[i][col.internalPrice]) : "",
      internalStatus: col.internalStatus >= 0 ? (cells[col.internalStatus] || "").trim() : ""
    });
  }
  if (!items.length) return null;
  const groups = uniq(items.map((i) => i.group).filter(Boolean));
  return { sheetName, customer, supplier, from, to, items, groups };
}
async function readQuoteWorkbook(file) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheets = [];
  wb.eachSheet((ws) => {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row) => {
      const values = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => { values[colNumber - 1] = cell.value; });
      rows[row.number - 1] = values;
    });
    const parsed = parseQuoteSheet(rows, ws.name);
    if (parsed) sheets.push(parsed);
  });
  return sheets;
}
/* Xuất Excel đúng mẫu khách gửi: đủ cột Giá đề nghị và Giá chốt. */
async function buildQuoteWorkbook(book, items) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Báo giá");
  const from = book.from || todayISO(), to = book.to || from;
  const month = Number(String(from).slice(5, 7)) || 1;
  const year = String(from).slice(0, 4);
  const shortDate = (iso, withYear) => {
    const [y, m, d] = String(iso).split("-");
    return `${Number(d)}/${Number(m)}${withYear ? "/" + y : ""}`;
  };
  ws.columns = [
    { width: 6 }, { width: 11 }, { width: 34 }, { width: 10 }, { width: 14 }, { width: 28 }, { width: 15 }, { width: 13 }
  ];
  const titleFont = { name: "Times New Roman", size: 15, bold: true };
  const subFont = { name: "Times New Roman", size: 14, bold: true, italic: true };
  const headFont = { name: "Times New Roman", size: 13, bold: true };
  const bodyFont = { name: "Times New Roman", size: 12 };
  const groupFont = { name: "Times New Roman", size: 12, bold: true };
  const thin = { style: "thin", color: { argb: "FFBFBFBF" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = `BẢNG BÁO GIÁ RAU CỦ QUẢ - THÁNG ${month}.${year}`;
  ws.getCell("A1").font = titleFont;
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 22;
  ws.mergeCells("A2:E2");
  ws.getCell("A2").value = `(Bảng báo giá được áp dụng từ ${shortDate(from, false)} - ${shortDate(to, true)})`;
  ws.getCell("A2").font = subFont;
  ws.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(2).height = 20;
  ws.getCell("A3").value = `Đơn vị mua: ${book.customer || ""}`;
  ws.getCell("A3").font = headFont;
  ws.mergeCells("A3:H3");
  ws.getCell("A4").value = `Nhà cung cấp : ${book.supplier || ""}`;
  ws.getCell("A4").font = headFont;
  ws.mergeCells("A4:H4");
  const headers = ["STT", "MÃ HH", "TÊN HÀNG", "ĐVT", "ĐƠN GIÁ", "GHI CHÚ", "GIÁ ĐN", "GIÁ CHỐT"];
  const headerRow = ws.getRow(5);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Times New Roman", size: 12, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = border;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2EFDA" } };
  });
  headerRow.height = 20;
  let r = 6;
  let lastGroup = null;
  const sorted = orderedQuoteItems(items);
  for (const item of sorted) {
    if (item.group && item.group !== lastGroup) {
      lastGroup = item.group;
      ws.mergeCells(r, 1, r, 8);
      const cell = ws.getCell(r, 1);
      cell.value = item.group;
      cell.font = groupFont;
      cell.alignment = { horizontal: "left", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
      for (let c = 1; c <= 8; c++) ws.getCell(r, c).border = border;
      r++;
    }
    const row = ws.getRow(r);
    const finalRaw = item.internalStatus === undefined || item.internalStatus === null ? "" : String(item.internalStatus).trim();
    const finalValue = /^\d+(\.\d+)?$/.test(finalRaw) ? Number(finalRaw) : finalRaw;
    const values = [item.stt, item.code || "", item.name || "", item.unit || "Kg", num(item.price), item.note || "",
      item.internalPrice === "" || item.internalPrice === undefined || item.internalPrice === null ? "" : num(item.internalPrice), finalValue];
    values.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.font = bodyFont;
      cell.border = border;
      cell.alignment = { vertical: "middle", wrapText: i === 2 || i === 5, horizontal: i === 0 || i === 1 || i === 3 ? "center" : i >= 4 && i !== 5 ? "right" : "left" };
      if ((i === 4 || i === 6 || i === 7) && typeof v === "number") cell.numFmt = '#,##0';
    });
    r++;
  }
  ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.pageMargins = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };
  ws.printTitleRows = "1:5";
  return wb;
}
async function exportQuoteBook(book) {
  try {
    toast("Đang tạo file Excel…");
    const items = quoteItemsOf(book);
    const wb = await buildQuoteWorkbook(book, items);
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const safe = String(book.customer || "khach").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
    const period = `${dmy(book.from).replace(/\//g, "-")}_${dmy(book.to).replace(/\//g, "-")}`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Bao gia - ${safe} - ${period}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Đã xuất Excel báo giá cho ${book.customer}.`);
  } catch (e) {
    toast("Chưa xuất được Excel: " + e.message);
  }
}


/* --- Excel cho Danh mục & Giá: xuất nhanh, tải lên nhập hàng loạt, file mẫu --- */
const CATALOG_HEADERS = ["Loại rau củ", "Đơn vị", "Giá đề nghị (đ/kg)", "Đơn giá (đ/kg)", "Ghi chú"];
async function buildCatalogWorkbook(rows, isTemplate) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh mục & Giá");
  ws.columns = [{ width: 34 }, { width: 12 }, { width: 24 }, { width: 24 }, { width: 32 }];
  const thin = { style: "thin", color: { argb: "FFBFBFBF" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = isTemplate ? "FILE MẪU DANH MỤC & GIÁ RAU CỦ" : "DANH MỤC & GIÁ RAU CỦ";
  ws.getCell("A1").font = { name: "Times New Roman", size: 15, bold: true };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 22;
  ws.mergeCells("A2:E2");
  ws.getCell("A2").value = isTemplate
    ? "Điền mỗi mặt hàng một dòng rồi tải file này lên ở mục Danh mục & Giá. Xoá 2 dòng ví dụ trước khi tải lên."
    : `Xuất ngày ${dmy(todayISO())} · ${rows.length} mặt hàng`;
  ws.getCell("A2").font = { name: "Times New Roman", size: 12, italic: true };
  ws.getCell("A2").alignment = { horizontal: "center", vertical: "middle" };
  const headerRow = ws.getRow(3);
  CATALOG_HEADERS.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Times New Roman", size: 12, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = border;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2EFDA" } };
  });
  headerRow.height = 30;
  rows.forEach((c, idx) => {
    const row = ws.getRow(4 + idx);
    [c.name || "", c.unit || "kg", num(c.importPrice), num(c.price), c.note || ""].forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.font = { name: "Times New Roman", size: 12 };
      cell.border = border;
      cell.alignment = { vertical: "middle", wrapText: i === 0 || i === 4, horizontal: i === 1 ? "center" : i >= 2 && i <= 3 ? "right" : "left" };
      if (i >= 2 && i <= 3) cell.numFmt = "#,##0";
    });
  });
  ws.freezePane = { xSplit: 0, ySplit: 3 };
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: 5 } };
  ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  ws.pageMargins = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };
  ws.printTitleRows = "1:3";
  return wb;
}
async function downloadWorkbook(wb, filename, okMsg) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(okMsg);
}
async function exportCatalogExcel() {
  try {
    toast("Đang tạo file Excel…");
    const rows = DB.catalog.slice().sort((a, b) => a.name.localeCompare(b.name, "vi"));
    const wb = await buildCatalogWorkbook(rows, false);
    await downloadWorkbook(wb, `Danh muc va gia - ${dmy(todayISO()).replace(/\//g, "-")}.xlsx`,
      `Đã xuất Excel danh mục ${rows.length} mặt hàng.`);
  } catch (e) { toast("Chưa xuất được Excel: " + e.message); }
}
async function downloadCatalogTemplate() {
  try {
    const wb = await buildCatalogWorkbook([
      { name: "Cải ngọt (ví dụ)", unit: "kg", importPrice: 8000, price: 12000, note: "Xoá dòng ví dụ này" },
      { name: "Cà chua (ví dụ)", unit: "kg", importPrice: 12000, price: 18000, note: "Xoá dòng ví dụ này" }
    ], true);
    await downloadWorkbook(wb, "File mau danh muc va gia.xlsx", "Đã tải file mẫu danh mục.");
  } catch (e) { toast("Chưa tải được file mẫu: " + e.message); }
}
/* Đọc sheet danh mục: tìm dòng tiêu đề có cột loại rau/tên hàng, các cột còn lại theo tên. */
function parseCatalogSheet(rows) {
  const grid = (rows || []).map((r) => (r || []).map(cellText));
  let headerRow = -1, col = {};
  for (let i = 0; i < Math.min(grid.length, 15); i++) {
    const upper = grid[i].map((c) => c.toUpperCase());
    const nameIdx = upper.findIndex((c) => c.length <= 30 && /^(LOẠI RAU|LOAI RAU|TÊN HÀNG|TEN HANG|TÊN MẶT HÀNG|MẶT HÀNG|MAT HANG)/.test(c.trim()));
    if (nameIdx < 0) continue;
    headerRow = i;
    col = {
      name: nameIdx,
      unit: upper.findIndex((c) => c === "ĐVT" || c === "DVT" || c.includes("ĐƠN VỊ") || c.includes("DON VI")),
      importPrice: upper.findIndex((c) => c.includes("GIÁ ĐN") || c.includes("GIA DN") || c.includes("GIÁ ĐỀ NGHỊ") || c.includes("GIA DE NGHI") || c.includes("GIÁ NHẬP") || c.includes("GIA NHAP")),
      price: upper.findIndex((c) => (c.includes("GIÁ BÁN") || c.includes("GIA BAN") || c.includes("ĐƠN GIÁ") || c.includes("DON GIA")) && !c.includes("VIP")),
      note: upper.findIndex((c) => c.includes("GHI CHÚ") || c.includes("GHI CHU"))
    };
    break;
  }
  if (headerRow < 0) return null;
  const byKey = new Map();
  for (let i = headerRow + 1; i < grid.length; i++) {
    const cells = grid[i];
    const name = (cells[col.name] || "").trim();
    if (!name || /^nhóm\b/i.test(name)) continue;
    const raw = rows[i] || [];
    const rec = {
      name,
      unit: col.unit >= 0 ? (cells[col.unit] || "").trim() || "kg" : "kg",
      importPrice: col.importPrice >= 0 ? Math.round(cellNumber(raw[col.importPrice])) : 0,
      price: col.price >= 0 ? Math.round(cellNumber(raw[col.price])) : 0,
      note: col.note >= 0 ? (cells[col.note] || "").trim() : ""
    };
    byKey.set(normGroupKey(name), rec); /* trùng tên trong file: dòng sau thắng, không tạo trùng */
  }
  const items = [...byKey.values()];
  return items.length ? items : null;
}
let catalogImportItems = [];
function openImportCatalog() {
  catalogImportItems = [];
  openQuoteModal("Nhập danh mục từ Excel", `
    <div class="form-grid">
      ${quoteField("Chọn file Excel danh mục (.xlsx)", `<input type="file" id="catalogFile" accept=".xlsx,.xls">`, true)}
    </div>
    <div id="catalogImportPreview"><p class="empty">Chọn file để xem trước. Mặt hàng đã có sẽ được cập nhật giá theo file, mặt hàng mới sẽ được thêm vào, không tạo trùng tên.</p></div>
  `, "Lưu danh mục", saveImportedCatalog);
  $("#catalogFile").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const box = $("#catalogImportPreview");
    box.innerHTML = `<p class="empty">Đang đọc file…</p>`;
    try {
      const ExcelJS = await loadExcelJS();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      let items = null;
      wb.eachSheet((ws) => {
        if (items) return;
        const rows = [];
        ws.eachRow({ includeEmpty: true }, (row) => {
          const values = [];
          row.eachCell({ includeEmpty: true }, (cell, colNumber) => { values[colNumber - 1] = cell.value; });
          rows[row.number - 1] = values;
        });
        items = parseCatalogSheet(rows);
      });
      if (!items) throw new Error("Không đọc được danh mục trong file. File cần có cột Loại rau củ (hoặc Tên hàng) và các cột giá.");
      catalogImportItems = items;
      const existingKeys = new Set(DB.catalog.map((c) => normGroupKey(c.name)));
      const newCount = items.filter((i) => !existingKeys.has(normGroupKey(i.name))).length;
      const preview = items.slice(0, 20).map((i) => `<tr>
        <td>${esc(i.name)}${existingKeys.has(normGroupKey(i.name)) ? "" : ` <span class="pill green">Mới</span>`}</td>
        <td>${esc(i.unit)}</td><td class="num">${money(i.importPrice)}</td>
        <td class="num"><b>${money(i.price)}</b></td>
        <td>${esc(i.note)}</td></tr>`).join("");
      box.innerHTML = `<p><b>${items.length} mặt hàng</b> trong file: ${newCount} mặt hàng mới, ${items.length - newCount} mặt hàng đã có sẽ cập nhật giá.${items.length > 20 ? " Xem trước 20 dòng đầu:" : ""}</p>
        <div class="table-wrap"><table><thead><tr><th>Loại rau củ</th><th>Đơn vị</th><th class="num">Giá đề nghị</th><th class="num">Đơn giá</th><th>Ghi chú</th></tr></thead>
        <tbody>${preview}</tbody></table></div>`;
    } catch (e) {
      catalogImportItems = [];
      box.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
    }
  });
}
function saveImportedCatalog() {
  if (!catalogImportItems.length) throw new Error("Hãy chọn file Excel danh mục trước.");
  const ops = [];
  const additions = [];
  let updated = 0;
  for (const item of catalogImportItems) {
    const existing = DB.catalog.find((c) => normGroupKey(c.name) === normGroupKey(item.name));
    if (existing) {
      ops.push({ type: "edit", collection: "catalog", record: { ...existing, ...item, name: existing.name }, original: { ...existing } });
      updated++;
    } else {
      additions.push({ id: uid(), ...item });
    }
  }
  if (additions.length) ops.push({ type: "bulkAdd", collection: "catalog", records: additions });
  saveBulk(ops, `Đã lưu danh mục: thêm ${additions.length} mặt hàng mới, cập nhật ${updated} mặt hàng.`,
    { longRunning: catalogImportItems.length > 30 });
  catalogImportItems = [];
}

/* ---------- Trí nhớ AI của vựa (chủ vựa xem/xoá) ----------
   Hệ thống chỉ ghi nhớ cách sửa sau khi đơn nháp được rà soát và lưu
   thành công; trí nhớ tách riêng từng vựa trên máy chủ. Nhân viên không
   xem/xoá được, bản demo không có máy chủ AI nên không hiện mục này. */
let aiMemoryState = null;
function aiMemoryCardHTML() {
  if (typeof DEMO !== "undefined" && DEMO) return "";
  if (!isOwner()) return "";
  return `<div class="card ai-memory-card" id="aiMemoryCard">
    <div class="ai-memory-head"><div class="ai-memory-title"><img class="ai-memory-mascot" src="https://nexflow.pro.vn/sot-rau-app/assets/sup-lo-glasses.png?v=1" alt="" aria-hidden="true" width="148" height="156"><h3>Trí nhớ Súp Lơ AI của vựa</h3></div>
      <button type="button" class="btn ghost small" id="aiMemoryClear" hidden>Xoá hết</button></div>
    <p class="cell-note ai-memory-note">Khi bạn sửa tên hoặc đơn vị ở đơn nháp đọc từ ảnh rồi bấm Lưu đơn, Súp Lơ AI ghi nhớ cách hiểu đó cho riêng vựa này để lần sau đọc đúng hơn. Chỉ học từ đơn đã lưu, gồm tên viết tắt, đơn vị, mẫu bố cục ảnh và thống kê độ chính xác. Bạn xoá được bất cứ lúc nào.</p>
    <div id="aiMemoryStats"></div>
    <div id="aiMemoryBody"><p class="cell-note">Đang tải trí nhớ đã học…</p></div>
  </div>`;
}
async function loadAiMemoryCard() {
  const body = $("#aiMemoryBody");
  if (!body) return;
  try {
    const data = await apiFetch("/api/ai/memory");
    aiMemoryState = data.items || [];
    aiMemoryState.layouts = data.layouts || [];
    aiMemoryState.stats = data.stats || null;
  } catch (e) {
    body.innerHTML = `<p class="form-error">Chưa tải được trí nhớ AI (${esc(e.message)}).</p>`;
    return;
  }
  const clearBtn = $("#aiMemoryClear");
  const layouts = aiMemoryState.layouts || [], stats = aiMemoryState.stats;
  if (clearBtn) clearBtn.hidden = !(aiMemoryState.length || layouts.length || (stats && stats.images));
  const statsEl = $("#aiMemoryStats");
  if (statsEl) {
    const docLabel = { hoa_don_tinh_tien: "Hoá đơn tính tiền", bang_dat_hang: "Bảng đặt hàng", ghi_chu_dat_hang: "Ghi chú đặt hàng" };
    const ruleLabel = { so_tran_gam: "số trần là gam", so_tran_bo: "số trần là bó", so_tran_kg: "số trần là kg", tien_nghin_dong: "tiền theo nghìn đồng", goi_hang: "chỉ lấy GỌI HÀNG" };
    statsEl.innerHTML = (!stats || !stats.images)
      ? `<p class="cell-note ai-memory-stats">Chưa có thống kê độ chính xác. Đọc một ảnh, rà soát rồi lưu đơn, Súp Lơ sẽ bắt đầu đếm dòng phải sửa và dòng giữ nguyên.</p>`
      : `<div class="ai-memory-stats">
          <span><b>${stats.images}</b> ảnh đã lưu</span>
          <span><b>${stats.unchangedRate === null ? "—" : String(stats.unchangedRate).replace(".", ",") + "%"}</b> dòng không phải sửa (${stats.unchangedRows}/${stats.totalRows})</span>
          ${stats.recentImages >= 3 && stats.recentRate !== null ? `<span>Gần đây <b>${String(stats.recentRate).replace(".", ",")}%</b> (${stats.recentImages} ảnh mới nhất)</span>` : ""}
          <span class="cell-note">Đã sửa: tên ${stats.editedName} · số lượng ${stats.editedQty} · đơn vị ${stats.editedUnit} · giá ${stats.editedPrice}</span>
        </div>
        ${layouts.length ? `<div class="ai-memory-layouts"><b>Mẫu bố cục đã nhớ</b>${layouts.map((l) => `<div class="cell-note">${esc(docLabel[l.documentType] || l.documentType)}${l.customer ? ` · khách ${esc(l.customer)}` : ""}${(l.columns || []).length ? ` · cột ${esc(l.columns.join(" | "))}` : ""}${(l.numberRules || []).length ? ` · ${esc(l.numberRules.map((r) => ruleLabel[r] || r).join(", "))}` : ""} · đã xác nhận ${l.count} lần</div>`).join("")}</div>` : ""}`;
  }
  if (!aiMemoryState.length) {
    body.innerHTML = `<p class="cell-note">Chưa có tên viết tắt nào được nhớ. Sửa một dòng ở đơn nháp đọc từ ảnh rồi lưu đơn, cách sửa sẽ hiện tại đây.</p>`;
    return;
  }
  body.innerHTML = `<div class="ai-memory-list">${aiMemoryState.map((m) => `
    <div class="ai-memory-row">
      <span class="ai-memory-main"><b>${esc(m.alias)}</b> → <b>${esc(m.product)}</b>${m.unit ? ` · ${esc(m.unit)}` : ""}
        <span class="cell-note">đã xác nhận ${m.count} lần${m.lastConfirmedAt ? ` · gần nhất ${esc(m.lastConfirmedAt)}` : ""}</span></span>
      <button type="button" class="btn small del" data-ai-memory-del="${m.id}" aria-label="Xoá mục ${esc(m.alias)}">Xoá</button>
    </div>`).join("")}</div>`;
  body.querySelectorAll("[data-ai-memory-del]").forEach((b) => b.addEventListener("click", async () => {
    const item = aiMemoryState.find((x) => String(x.id) === b.dataset.aiMemoryDel);
    if (!await appConfirm({ title: "Xoá mục trí nhớ AI?",
      body: `Xoá cách hiểu <b>${esc(item ? item.alias : "")} → ${esc(item ? item.product : "")}</b>? Lần sau AI sẽ không áp dụng mục này nữa.`,
      confirmText: "Xoá hẳn", danger: true })) return;
    try {
      await apiFetch("/api/ai/memory/" + b.dataset.aiMemoryDel, { method: "DELETE" });
      toast("Đã xoá mục trí nhớ AI.", "success");
      loadAiMemoryCard();
    } catch (e) { toast("Chưa xoá được: " + e.message, "error"); }
  }));
}
function bindAiMemoryCard() {
  const clearBtn = $("#aiMemoryClear");
  if (!$("#aiMemoryCard")) return;
  if (clearBtn) clearBtn.addEventListener("click", async () => {
    if (!await appConfirm({ title: "Xoá hết trí nhớ AI của vựa?",
      body: "Toàn bộ tên viết tắt, đơn vị, mẫu bố cục ảnh và thống kê độ chính xác đã học sẽ bị xoá. Đơn hàng và danh mục của vựa không bị ảnh hưởng.",
      confirmText: "Xoá hết", danger: true })) return;
    try {
      await apiFetch("/api/ai/memory", { method: "DELETE" });
      toast("Đã xoá hết trí nhớ AI của vựa.", "success");
      loadAiMemoryCard();
    } catch (e) { toast("Chưa xoá được: " + e.message, "error"); }
  });
  loadAiMemoryCard();
}

function bindCatalogActions(root) {
  const exportBtn = $("#catalogExportBtn");
  if (exportBtn) exportBtn.addEventListener("click", exportCatalogExcel);
  const importBtn = $("#catalogImportBtn");
  if (importBtn) importBtn.addEventListener("click", openImportCatalog);
  const templateBtn = $("#catalogTemplateBtn");
  if (templateBtn) templateBtn.addEventListener("click", downloadCatalogTemplate);
  bindAiMemoryCard();
}

/* --- Hộp thoại dùng chung cho tải Excel lên / nhân bản --- */
function ensureQuoteModal() {
  let wrap = $("#quoteModalWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.id = "quoteModalWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal quote-modal" role="dialog" aria-modal="true" aria-labelledby="quoteModalTitle">
      <div class="modal-head"><h2 id="quoteModalTitle"></h2>
        <button class="icon-btn" id="quoteModalClose" aria-label="Đóng">✕</button></div>
      <div id="quoteModalBody"></div>
      <p id="quoteModalError" class="form-error" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="btn ghost" id="quoteModalCancel">Huỷ</button>
        <button type="button" class="btn primary" id="quoteModalSave">Lưu</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.hidden = true; };
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  $("#quoteModalClose").addEventListener("click", close);
  $("#quoteModalCancel").addEventListener("click", close);
  return wrap;
}
function openQuoteModal(title, bodyHTML, saveLabel, onSave) {
  const wrap = ensureQuoteModal();
  $("#quoteModalTitle").textContent = title;
  $("#quoteModalBody").innerHTML = bodyHTML;
  $("#quoteModalError").textContent = "";
  const saveBtn = $("#quoteModalSave");
  saveBtn.textContent = saveLabel;
  saveBtn.disabled = false;
  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    try {
      const ok = await onSave();
      if (ok !== false) wrap.hidden = true;
    } catch (e) {
      $("#quoteModalError").textContent = e.message;
    } finally {
      saveBtn.disabled = false;
    }
  };
  wrap.hidden = false;
  return wrap;
}
const quoteField = (label, inner, full) =>
  `<div class="field${full ? " full" : ""}"><label>${esc(label)}</label>${inner}</div>`;

/* Tải file Excel báo giá lên: xem trước rồi lưu thành bảng mới, không ghi đè bảng cũ. */
let importSheets = [];
function openImportQuote() {
  importSheets = [];
  openQuoteModal("Tải file Excel báo giá lên", `
    <div class="form-grid">
      ${quoteField("Chọn file Excel báo giá (.xlsx)", `<input type="file" id="quoteFile" accept=".xlsx,.xls">`, true)}
    </div>
    <div id="quoteImportPreview"><p class="empty">Chọn file để xem trước. File có nhiều bảng (mỗi bảng một tuần) thì chọn tuần cần lấy ở bước sau.</p></div>
  `, "Lưu bảng báo giá", saveImportedQuote);
  $("#quoteFile").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const preview = $("#quoteImportPreview");
    preview.innerHTML = `<p class="empty">Đang đọc file…</p>`;
    try {
      importSheets = await readQuoteWorkbook(file);
      if (!importSheets.length) {
        preview.innerHTML = `<p class="empty">Không đọc được bảng báo giá trong file. File cần có cột TÊN HÀNG và ĐƠN GIÁ như mẫu báo giá thường dùng.</p>`;
        return;
      }
      renderImportPreview(0);
    } catch (e) {
      preview.innerHTML = `<p class="empty">Chưa đọc được file: ${esc(e.message)}</p>`;
    }
  });
}
function renderImportPreview(sheetIndex) {
  const sheet = importSheets[sheetIndex];
  if (!sheet) return;
  const customers = customerOptions();
  const previewRows = sheet.items.slice(0, 12).map((i) => `<tr>
      <td>${esc(i.sort)}</td><td>${esc(i.code)}</td><td class="wrap">${esc(i.name)}</td>
      <td>${esc(i.unit)}</td><td class="num"><b>${money(i.price)}</b></td><td class="wrap">${esc(i.note)}</td>
      <td class="num">${i.internalPrice === "" || i.internalPrice === undefined || i.internalPrice === null ? "—" : money(i.internalPrice)}</td>
      <td class="num">${i.internalStatus === "" || i.internalStatus === undefined || i.internalStatus === null ? "—" : (/^\d+([.,]\d+)?$/.test(String(i.internalStatus).trim()) ? money(i.internalStatus) : esc(i.internalStatus))}</td></tr>`).join("");
  $("#quoteImportPreview").innerHTML = `
    <div class="form-grid" style="margin-top:12px">
      ${quoteField("Tuần trong file", pickHTML("impSheet", sheetIndex, importSheets.map((s, i) =>
        [i, `Sheet ${s.sheetName}${s.from ? ` · ${dmy(s.from)} – ${dmy(s.to)}` : ""} · ${s.items.length} mặt hàng`]), { label: "Tuần trong file" }), true)}
      ${quoteField("Khách áp dụng (Đơn vị mua)", comboboxHTML("impCustomer", sheet.customer, customers, { placeholder: "Tên khách, có thể nhập khách mới", label: "Khách áp dụng" }))}
      ${quoteField("Nhà cung cấp", `<input id="impSupplier" type="text" value="${esc(sheet.supplier)}">`)}
      ${quoteField("Áp dụng từ ngày", dateInputHTML("impFrom", sheet.from || todayISO()))}
      ${quoteField("Đến ngày", dateInputHTML("impTo", sheet.to || addDaysISO(todayISO(), 6)))}
      ${quoteField("Trạng thái khi lưu", pickHTML("impStatus", "active", [["active", "Đang áp dụng"], ["draft", "Bản nháp (chỉnh giá rồi mới dùng)"]], { label: "Trạng thái khi lưu" }))}
      <div class="field full"><label class="check-label"><input type="checkbox" id="impCatalog" checked>
        Thêm mặt hàng mới vào Danh mục &amp; Giá để lần sau chọn nhanh (không xoá mặt hàng cũ, không đổi giá mặt hàng đã có)</label></div>
    </div>
    <p class="quote-import-summary">Đọc được <b>${sheet.items.length} mặt hàng</b>${sheet.groups.length ? `, ${sheet.groups.length} nhóm: ${esc(sheet.groups.join(" · "))}` : ""}.
      Bảng cũ vẫn được giữ làm lịch sử, bảng này lưu thành bảng mới.</p>
    <div class="table-wrap quote-preview-wrap"><table>
      <thead><tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th>Đơn vị</th><th class="num">Đơn giá</th><th>Ghi chú</th><th class="num">Giá đề nghị</th><th class="num">Giá chốt</th></tr></thead>
      <tbody>${previewRows}</tbody></table></div>
    ${sheet.items.length > 12 ? `<p class="chart-note">Đang xem trước 12 mặt hàng đầu, khi lưu sẽ lấy đủ ${sheet.items.length} mặt hàng.</p>` : ""}`;
  $("#impSheet").addEventListener("change", (ev) => renderImportPreview(Number(ev.target.value)));
  document.querySelectorAll("#quoteImportPreview .combobox").forEach((box) => bindCombobox(box));
  bindPicks($("#quoteImportPreview"));
  ["impFrom", "impTo"].forEach((id) => bindDateInput(document.getElementById(id)));
}
function saveImportedQuote() {
  const sheetSelect = $("#impSheet");
  if (!sheetSelect) throw new Error("Hãy chọn file Excel trước.");
  const sheet = importSheets[Number(sheetSelect.value)];
  const customer = $("#impCustomer").value.trim();
  const supplier = $("#impSupplier").value.trim();
  const from = parseDMY($("#impFrom").value);
  const to = parseDMY($("#impTo").value);
  if (!customer) throw new Error("Vui lòng nhập khách áp dụng (Đơn vị mua).");
  if (!from || !to) throw new Error("Ngày áp dụng chưa đúng, nhập theo ngày/tháng/năm.");
  if (to < from) throw new Error("Ngày kết thúc đang trước ngày bắt đầu.");
  const bookId = uid();
  const book = { id: uid(), bookId, customer, supplier, from, to, status: $("#impStatus").value, note: "", createdAt: todayISO() };
  const dedup = new Map(); for (const i of sheet.items) dedup.set(normGroupKey(i.name), i);
  const items = [...dedup.values()].map((i) => ({ id: uid(), bookId, ...i }));
  const ops = [
    { type: "add", collection: "quoteBooks", record: book },
    { type: "bulkAdd", collection: "quoteItems", records: items }
  ];
  if (!DB.customers.some((c) => normName(c.name) === normName(customer))) {
    ops.push({ type: "add", collection: "customers", record: { id: uid(), name: customer, limit: 0, creditDays: "", note: "" } });
  }
  if ($("#impCatalog").checked) {
    const existing = new Set((DB.catalog || []).map((c) => normName(c.name)));
    const additions = [];
    for (const item of items) {
      const key = normName(item.name);
      if (!key || existing.has(key)) continue;
      existing.add(key);
      additions.push({ id: uid(), name: item.name, unit: String(item.unit || "Kg").toLowerCase(), importPrice: item.internalPrice === "" ? 0 : num(item.internalPrice), price: num(item.price), note: item.code ? `Mã ${item.code}` : "" });
    }
    if (additions.length) ops.push({ type: "bulkAdd", collection: "catalog", records: additions });
  }
  selectedQuoteBookId = bookId;
  saveBulk(ops, `Đã lưu bảng báo giá ${items.length} mặt hàng cho ${customer}.`,
    { longRunning: items.length > 30 });
  return true;
}

/* Nhân bản bảng cho một hoặc nhiều khách khác, trạng thái bản nháp để chỉnh giá. */
function openCopyQuote(book) {
  const others = customerOptions().filter((c) => normName(c) !== normName(book.customer));
  openQuoteModal(`Nhân bản báo giá cho khách khác`, `
    <p class="quote-import-summary">Sao chép nguyên ${quoteItemsOf(book).length} mặt hàng và giá của <b>${esc(book.customer)}</b>
      (${dmy(book.from)} – ${dmy(book.to)}) thành bảng riêng cho từng khách được chọn, ở trạng thái <b>bản nháp</b> để chỉnh giá trước khi xuất Excel.</p>
    <div class="form-grid">
      <div class="field full"><label>Chọn khách đã có</label>
        <div class="check-list">${others.length ? others.map((c) =>
          `<label class="check-label"><input type="checkbox" class="copy-customer" value="${esc(c)}"> ${esc(c)}</label>`).join("")
          : `<span class="chart-note">Chưa có khách nào khác, nhập tên khách mới ở ô dưới.</span>`}</div></div>
      ${quoteField("Khách mới (mỗi dòng một khách)", `<textarea id="copyNewCustomers" rows="3" placeholder="Ví dụ: Nhà hàng A&#10;Quán cơm B"></textarea>`, true)}
      ${quoteField("Áp dụng từ ngày", dateInputHTML("copyFrom", book.from || todayISO()))}
      ${quoteField("Đến ngày", dateInputHTML("copyTo", book.to || addDaysISO(todayISO(), 6)))}
      ${quoteField("Nhà cung cấp", `<input id="copySupplier" type="text" value="${esc(book.supplier || "")}">`, true)}
    </div>
  `, "Tạo bảng cho khách đã chọn", () => {
    const chosen = [...document.querySelectorAll(".copy-customer:checked")].map((el) => el.value);
    const fresh = $("#copyNewCustomers").value.split(/\n|;/).map((x) => x.trim()).filter(Boolean);
    const targets = uniq([...chosen, ...fresh]);
    if (!targets.length) throw new Error("Hãy chọn ít nhất một khách, hoặc nhập tên khách mới.");
    const from = parseDMY($("#copyFrom").value), to = parseDMY($("#copyTo").value);
    if (!from || !to || to < from) throw new Error("Thời gian áp dụng chưa đúng.");
    const supplier = $("#copySupplier").value.trim();
    const sourceItems = quoteItemsOf(book);
    const ops = [];
    for (const customer of targets) {
      const bookId = uid();
      ops.push({ type: "add", collection: "quoteBooks",
        record: { id: uid(), bookId, customer, supplier, from, to, status: "draft", note: "", createdAt: todayISO() } });
      ops.push({ type: "bulkAdd", collection: "quoteItems",
        records: sourceItems.map((i) => ({ id: uid(), bookId, sort: num(i.sort), code: i.code || "", name: i.name, group: i.group || "", unit: i.unit || "Kg", price: num(i.price), note: i.note || "", internalPrice: i.internalPrice ?? "", internalStatus: i.internalStatus || "" })) });
      if (!DB.customers.some((c) => normName(c.name) === normName(customer))) {
        ops.push({ type: "add", collection: "customers", record: { id: uid(), name: customer, limit: 0, creditDays: "", note: "" } });
      }
    }
    saveBulk(ops, `Đã nhân bản báo giá cho ${targets.length} khách (bản nháp).`,
      { longRunning: targets.length * sourceItems.length > 30 });
    return true;
  });
  ["copyFrom", "copyTo"].forEach((id) => bindDateInput(document.getElementById(id)));
}

/* Xoá bảng báo giá (mọi trạng thái, để dọn bảng test/lịch sử):
   xoá cả bảng và mặt hàng trong bảng, hỏi xác nhận rõ ràng. */
function confirmDeleteQuoteBook(book) {
  const items = quoteItemsOf(book);
  const st = quoteBookStatus(book);
  const wrap = ensureDeleteModal();
  $("#deleteTitle").textContent = "Bạn có chắc muốn xoá không?";
  $("#deleteConfirm").textContent = "Xoá hẳn";
  $("#deleteBody").innerHTML =
    `Bạn có chắc muốn xoá bảng báo giá của <b>${esc(book.customer)}</b> (${dmy(book.from)} – ${dmy(book.to)}, ${esc(st.label.toLowerCase())}) không?<br>` +
    `Toàn bộ <b>${items.length} mặt hàng</b> trong bảng này sẽ bị xoá theo và <b>không khôi phục được</b>.`;
  wrap.hidden = false;
  $("#deleteCancel").focus();
  pendingDelete = { onConfirm: () => {
    let ops;
    if (book.legacy) {
      /* Bảng cũ gom từ báo giá từng dòng: xoá đúng các dòng gốc của bảng đó. */
      const rows = (DB.quotes || []).filter((q) =>
        q.customer === book.customer && q.from === book.from && q.to === book.to);
      ops = rows.map((record) => ({ type: "delete", collection: "quotes", record, original: { ...record } }));
    } else {
      ops = items.map((record) => ({ type: "delete", collection: "quoteItems", record, original: { ...record } }));
      ops.push({ type: "delete", collection: "quoteBooks", record: book, original: { ...book } });
    }
    if (selectedQuoteBookId === book.bookId) selectedQuoteBookId = "";
    const delOp = { type: "deleteQuoteBook", legacy: !!book.legacy,
      bookId: book.bookId || "", customer: book.customer, from: book.from, to: book.to,
      fallbackOps: ops, successMsg: "Đã xoá bảng báo giá." };
    enqueueOp(delOp);
  } };
}

/* Menu ba chấm dọc cho mỗi dòng bảng báo giá: Nhân bản / Sửa / Xoá.
   Menu gắn vào body với position:fixed để không bị khung bảng cắt mất. */
let quoteMenuEl = null;
function closeQuoteMenu() {
  if (quoteMenuEl) { quoteMenuEl.remove(); quoteMenuEl = null; }
  document.querySelectorAll("[data-quote-menu][aria-expanded='true']")
    .forEach((b) => b.setAttribute("aria-expanded", "false"));
}
function openQuoteMenu(btn, book) {
  const wasOpen = quoteMenuEl && quoteMenuEl.dataset.bookId === book.bookId;
  closeQuoteMenu();
  if (typeof closeRowMenu === "function") closeRowMenu();
  if (wasOpen) return;
  const menu = document.createElement("div");
  menu.className = "quote-menu";
  menu.dataset.bookId = book.bookId;
  menu.setAttribute("role", "menu");
  menu.innerHTML = `
    <button type="button" role="menuitem" data-menu-copy>Nhân bản</button>
    ${book.legacy ? "" : `<button type="button" role="menuitem" data-menu-edit>Sửa thông tin bảng</button>`}
    <button type="button" role="menuitem" class="danger" data-menu-delete>Xoá bảng</button>`;
  document.body.appendChild(menu);
  quoteMenuEl = menu;
  btn.setAttribute("aria-expanded", "true");
  const r = btn.getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8));
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
  menu.style.left = left + "px";
  menu.style.top = top + "px";
  menu.querySelector("[data-menu-copy]").addEventListener("click", () => { closeQuoteMenu(); openCopyQuote(book); });
  const editBtn = menu.querySelector("[data-menu-edit]");
  if (editBtn) editBtn.addEventListener("click", () => {
    closeQuoteMenu();
    const real = (DB.quoteBooks || []).find((x) => x.id === book.id);
    if (real) openForm("quoteBooks", real);
  });
  menu.querySelector("[data-menu-delete]").addEventListener("click", () => { closeQuoteMenu(); confirmDeleteQuoteBook(book); });
  const first = menu.querySelector("button");
  if (first) first.focus();
}
document.addEventListener("click", (ev) => {
  if (quoteMenuEl && !quoteMenuEl.contains(ev.target) && !ev.target.closest("[data-quote-menu]")) closeQuoteMenu();
});
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeQuoteMenu(); });
window.addEventListener("resize", closeQuoteMenu);
window.addEventListener("scroll", closeQuoteMenu, true);

function viewQuotes() {
  const books = allQuoteBooks();
  const customers = uniq(books.map((b) => b.customer));
  const filtered = books.filter((b) => {
    if (quoteCustomerFilter && normName(b.customer) !== normName(quoteCustomerFilter)) return false;
    if (quoteStatusFilter !== "all" && quoteBookStatus(b).key !== quoteStatusFilter) return false;
    if (searchText) {
      const hay = b.customer + " " + (b.supplier || "") + " " + quoteItemsOf(b).map((i) => i.name + " " + (i.code || "")).join(" ");
      if (!searchMatchText(hay, searchText)) return false;
    }
    return true;
  });
  if (!filtered.some((b) => b.bookId === selectedQuoteBookId)) {
    selectedQuoteBookId = filtered.length ? filtered[0].bookId : "";
  }
  const selected = filtered.find((b) => b.bookId === selectedQuoteBookId) || null;
  const rows = filtered.map((b) => {
    const st = quoteBookStatus(b);
    const count = quoteItemsOf(b).length;
    return `<tr class="${b.bookId === selectedQuoteBookId ? "quote-selected" : ""}">${cells([
      { label: "Khách sỉ", html: `<b>${esc(b.customer)}</b>${b.legacy ? ` <span class="pill grey">Bảng cũ</span>` : ""}`, wrap: true, pri: 1 },
      { label: "Thời gian áp dụng", html: `${dmy(b.from)} – ${dmy(b.to)}`, pri: 2 },
      { label: "Trạng thái", html: `<span class="pill ${st.level}">${esc(st.label)}</span>`, pri: 3 },
      { label: "Mặt hàng", num: true, html: `${count} món<div class="cell-note">${esc(b.supplier || "")}</div>`, pri: 4 }
    ])}<td class="actions-cell"><div class="actions quote-actions">
      <button class="btn small edit" data-quote-view="${esc(b.bookId)}">Xem</button>
      <button class="btn small ghost quote-menu-btn" data-quote-menu="${esc(b.bookId)}" aria-haspopup="menu" aria-expanded="false" aria-label="Thêm tác vụ cho bảng báo giá của ${esc(b.customer)}" title="Thêm tác vụ">⋮</button>
    </div></td></tr>`;
  }).join("");
  let detail = "";
  if (selected) {
    const st = quoteBookStatus(selected);
    const allItems = quoteItemsOf(selected);
    const items = allItems.filter((i) => !quoteItemSearch ||
      searchMatchText(i.name + " " + (i.code || "") + " " + (i.group || ""), quoteItemSearch));
    let lastGroup = null;
    let lastGroupCard = null;
    const itemRows = [];
    const itemCards = [];
    items.forEach((i) => {
      let groupRow = "";
      if (i.group && i.group !== lastGroup) {
        lastGroup = i.group;
        groupRow = `<tr class="quote-group-row"><td colspan="${selected.legacy ? 5 : 6}"><b>${esc(i.group)}</b></td></tr>`;
      }
      let groupCard = "";
      if (i.group && i.group !== lastGroupCard) {
        lastGroupCard = i.group;
        groupCard = `<div class="qi-group">${esc(i.group)}</div>`;
      }
      const finalText = /^\d+$/.test(String(i.internalStatus || "").trim())
        ? fmtPrice(i.internalStatus) : String(i.internalStatus || "");
      const priceCell = selected.legacy
        ? `<b>${money(i.price)}</b>`
        : `<span class="quote-price-edit"><input type="text" inputmode="numeric" autocomplete="off" value="${fmtPrice(i.price)}" data-item-price="${esc(i.id)}" data-item-field="price" aria-label="Đơn giá ${esc(i.name)}"><span>đ</span></span>`;
      const suggestedCell = selected.legacy
        ? (i.internalPrice === "" || i.internalPrice === undefined ? "—" : money(i.internalPrice))
        : `<span class="quote-price-edit"><input type="text" inputmode="numeric" autocomplete="off" value="${fmtPrice(i.internalPrice)}" placeholder="—" data-item-price="${esc(i.id)}" data-item-field="internalPrice" aria-label="Giá đề nghị ${esc(i.name)}"><span>đ</span></span>`;
      const finalCell = selected.legacy
        ? esc(finalText || "—")
        : `<span class="quote-price-edit"><input type="text" autocomplete="off" value="${esc(finalText)}" placeholder="—" data-item-price="${esc(i.id)}" data-item-field="internalStatus" aria-label="Giá chốt ${esc(i.name)}"></span>`;
      itemRows.push(groupRow + `<tr>${cells([
        { label: "STT / Mã", num: true, html: `${esc(i.stt)}<div class="cell-note">${esc(i.code || "")}</div>` },
        { label: "Tên hàng", html: `<b>${esc(i.name)}</b><div class="cell-note">${esc(i.unit || "Kg")}${i.note ? " · " + esc(i.note) : ""}</div>`, wrap: true, pri: 1 },
        { label: "Đơn giá", num: true, html: priceCell, pri: 2 },
        { label: "Giá đề nghị", num: true, html: suggestedCell, pri: 3 },
        { label: "Giá chốt", num: true, html: finalCell, pri: 4 }
      ])}${selected.legacy ? "" : rowActions("quoteItems", i.id)}</tr>`);
      /* Thẻ điện thoại: tên + mã/đơn vị một hàng, ba ô giá một hàng 3 cột */
      const meta = [i.stt, i.code, i.unit || "Kg"].filter((x) => x !== "" && x !== undefined && x !== null).join(" · ");
      itemCards.push(groupCard + `<article class="qi-card">
        <div class="qi-head">
          <div class="qi-title"><b>${esc(i.name)}</b> <span class="qi-meta">${esc(meta)}</span></div>
          ${selected.legacy ? "" : `<button type="button" class="btn small ghost row-menu-btn qi-menu" data-row-menu data-menu-collection="quoteItems" data-menu-id="${esc(i.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Thêm tác vụ cho ${esc(i.name)}" title="Thêm tác vụ">⋮</button>`}
        </div>
        ${i.note ? `<p class="qi-note">${esc(i.note)}</p>` : ""}
        <div class="qi-prices">
          <label class="qi-price"><span>Đơn giá</span>${priceCell}</label>
          <label class="qi-price"><span>Giá đề nghị</span>${suggestedCell}</label>
          <label class="qi-price"><span>Giá chốt</span>${finalCell}</label>
        </div>
      </article>`);
    });
    const itemRowsHTML = itemRows.join("");
    const itemCardsHTML = itemCards.join("");
    detail = `<div class="card quote-detail" style="margin-top:14px">
      <div class="section-head quote-detail-head">
        <h2>Bảng giá của ${esc(selected.customer)}</h2>
        <span class="pill ${st.level}">${esc(st.label)}</span>
      </div>
      <div class="toolbar">
        <input type="search" id="quoteItemSearchBox" placeholder="Tìm mặt hàng, mã hàng…" value="${esc(quoteItemSearch)}" aria-label="Tìm mặt hàng trong bảng">
        ${selected.legacy ? `<span class="chart-note">Bảng cũ gom từ báo giá từng dòng, chỉ xem / xuất Excel / nhân bản. Nhân bản thành bảng mới để sửa giá.</span>`
          : `<button class="btn" id="quoteAddItem" style="--accent:${accentOf("quotes")}">+ Thêm mặt hàng</button>`}
        <button class="btn ghost btn-export" data-quote-export="${esc(selected.bookId)}">Xuất Excel gửi khách</button>
        <button class="btn ghost btn-copy" data-quote-copy="${esc(selected.bookId)}">Nhân bản cho khách khác</button>
      </div>
      ${items.length ? `<div class="table-wrap quote-items-desktop"><table><thead><tr>
        <th class="num">STT / Mã</th><th>Tên hàng</th><th class="num">Đơn giá</th><th class="num">Giá đề nghị</th><th class="num">Giá chốt</th>${selected.legacy ? "" : `<th class="actions-head">Thao tác</th>`}
        </tr></thead><tbody>${itemRowsHTML}</tbody></table></div>
        <div class="quote-items-mobile">${itemCardsHTML}</div>
        <p class="chart-note">Sửa Đơn giá, Giá đề nghị và Giá chốt ngay trong ô rồi bấm ra ngoài là tự lưu. Giá chốt nhập số tiền hoặc chữ như ok. Cả ba cột giá đều có trên file Excel xuất ra.</p>`
        : `<p class="empty">${allItems.length ? "Không có mặt hàng nào khớp tìm kiếm trong bảng này. Xoá từ khoá để xem đủ mặt hàng." : "Bảng báo giá này chưa có mặt hàng nào. Bấm + Thêm mặt hàng để nhập món đầu tiên."}</p>`}
    </div>`;
  }
  return `    <div class="toolbar">
      <input type="search" id="searchBox" placeholder="Tìm khách, mặt hàng…" value="${esc(searchText)}" aria-label="Tìm kiếm">
      ${pickHTML("quoteCustomerFilter", customers.find((c) => normName(c) === normName(quoteCustomerFilter)) || "",
        [["", "Tất cả khách"], ...customers.map((c) => [c, c])], { label: "Lọc theo khách" })}
      ${pickHTML("quoteStatusFilter", quoteStatusFilter,
        [["all", "Mọi trạng thái"], ["active", "Đang áp dụng"], ["upcoming", "Sắp áp dụng"], ["draft", "Bản nháp"], ["expired", "Đã hết hạn"]],
        { label: "Lọc theo trạng thái" })}
      <button class="btn btn-import" id="quoteImportBtn" style="--accent:${accentOf("quotes")}">Tải file Excel báo giá lên</button>
      <button class="btn ghost" data-add="quoteBooks">+ Thêm bảng trống</button>
    </div>
    ${filtered.length ? `<div class="table-wrap quote-list"><table><thead><tr>
      <th>Khách sỉ</th><th>Áp dụng</th><th>Trạng thái</th><th class="num">Mặt hàng</th><th class="actions-head">Thao tác</th>
      </tr></thead><tbody>${rows}</tbody></table></div>`
      : `<p class="empty">${books.length ? "Không có bảng báo giá nào khớp tìm kiếm/lọc. Xoá từ khoá hoặc đổi bộ lọc khách/trạng thái ở trên." : "Chưa có bảng báo giá nào. Bấm “Tải file Excel báo giá lên” để lấy bảng giá có sẵn, hoặc bấm + Thêm bảng trống rồi nhập mặt hàng."}</p>`}
    ${detail}`;
}
function bindQuoteActions(root) {
  const importBtn = $("#quoteImportBtn");
  if (importBtn) importBtn.addEventListener("click", openImportQuote);
  const custFilter = $("#quoteCustomerFilter");
  if (custFilter) custFilter.addEventListener("change", () => { quoteCustomerFilter = custFilter.value; renderPreserving(); });
  const statusFilter = $("#quoteStatusFilter");
  if (statusFilter) statusFilter.addEventListener("change", () => { quoteStatusFilter = statusFilter.value; renderPreserving(); });
  root.querySelectorAll("[data-quote-view]").forEach((b) => b.addEventListener("click", () => {
    selectedQuoteBookId = b.dataset.quoteView; quoteItemSearch = ""; renderPreserving();
    const detail = $(".quote-detail");
    if (detail) detail.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  root.querySelectorAll("[data-quote-export]").forEach((b) => b.addEventListener("click", () => {
    const book = findQuoteBook(b.dataset.quoteExport);
    if (book) exportQuoteBook(book);
  }));
  root.querySelectorAll("[data-quote-copy]").forEach((b) => b.addEventListener("click", () => {
    const book = findQuoteBook(b.dataset.quoteCopy);
    if (book) openCopyQuote(book);
  }));
  root.querySelectorAll("[data-quote-menu]").forEach((b) => b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const book = findQuoteBook(b.dataset.quoteMenu);
    if (book) openQuoteMenu(b, book);
  }));
  const addItem = $("#quoteAddItem");
  if (addItem) addItem.addEventListener("click", () => openForm("quoteItems", null));
  const itemSearch = $("#quoteItemSearchBox");
  if (itemSearch) {
    const applyItemSearch = () => {
      const current = $("#quoteItemSearchBox");
      if (!current) return;
      quoteItemSearch = current.value;
      const wasFocused = document.activeElement === current;
      const pos = current.selectionStart;
      renderPreserving();
      if (!wasFocused) return;
      const again = $("#quoteItemSearchBox");
      if (again) { again.focus({ preventScroll: true }); try { again.setSelectionRange(pos, pos); } catch (e) { /* bỏ qua */ } }
    };
    const debouncedItemSearch = debounceSearch(applyItemSearch);
    itemSearch.addEventListener("input", (ev) => {
      if (ev.isComposing) return;
      quoteItemSearch = itemSearch.value;
      debouncedItemSearch();
    });
    itemSearch.addEventListener("compositionend", () => { quoteItemSearch = itemSearch.value; debouncedItemSearch(); });
    itemSearch.addEventListener("keydown", (ev) => { if (ev.key === "Enter") debouncedItemSearch.flush(); });
  }
  root.querySelectorAll("[data-item-price]").forEach((input) => {
    input.addEventListener("change", () => {
      const item = (DB.quoteItems || []).find((i) => i.id === input.dataset.itemPrice);
      if (!item) return;
      const field = input.dataset.itemField || "price";
      let value;
      /* Ô giá hiện dấu chấm ngăn nghìn (30.000) nên khi lưu chỉ lấy chữ số */
      const digits = input.value.replace(/[^\d]/g, "");
      if (field === "internalStatus") value = /^[\d.]+$/.test(input.value.trim()) ? digits : input.value.trim();
      else if (field === "internalPrice") value = digits === "" ? "" : Number(digits);
      else value = digits === "" ? 0 : Number(digits);
      if (String(item[field] ?? "") === String(value)) return;
      saveRecord("quoteItems", { ...item, [field]: value }, false);
    });
    input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") input.blur(); });
    /* Bấm vào sửa thì bỏ dấu chấm cho dễ gõ, bấm ra ngoài hiện lại 30.000 */
    input.addEventListener("focus", () => {
      if (/^[\d.]+$/.test(input.value.trim())) input.value = input.value.replace(/[^\d]/g, "");
    });
    input.addEventListener("blur", () => {
      if (/^\d+$/.test(input.value.trim())) input.value = fmtPrice(input.value.trim());
    });
  });
}

/* Nhập hàng */
function viewPurchases() {
  const staff = isStaffUser();
  const rows = DB.purchases.filter(matchSearch).sort((a, b) => b.date.localeCompare(a.date));
  const body = rows.map((p) => `<tr${bulkRowClass("purchases", p)}>${bulkSelectCell("purchases", p)}${cells([
    { label: "Ngày", html: dmy(p.date) },
    { label: "Loại rau củ", html: productCell(p), pri: 1, wrap: true },
    { label: "Nhà cung cấp", html: esc(p.supplier), wrap: true, pri: 2 },
    { label: "Kg nhận", num: true, pri: 5, html: isLump(p) ? "—" : `${kg(p.kgReal)}<div class="cell-note">đặt ${kg(p.kgOrder)}</div>` },
    { label: "Giá vốn", num: true, html: isLump(p) ? "—" : money(p.price) },
    { label: "Thành tiền", num: true, pri: 3, html: `<b>${money(buyTotal(p))}</b>` },
    ...(staff ? [] : [{ label: "Đã trả", num: true, html: money(p.paid) }]),
    ...(staff ? [] : [{ label: "Còn nợ NCC", num: true, pri: 4, html: buyDebt(p) > 0 ? `<span class="debt">${money(buyDebt(p))}</span>` : `<span class="pill green">Đã trả đủ</span>` }])
  ])}${rowActions("purchases", p.id)}</tr>`).join("");
  const total = rows.length ? `<tr class="total-row">${bulkSelectEmptyCell("purchases")}${cells([
    { label: "Tổng", html: "Tổng" }, { label: "", html: "" }, { label: "", html: "" },
    { label: "Kg nhận", num: true, html: `${kg(sum(rows, kgRealOf))}<div class="cell-note">đặt ${kg(sum(rows, kgOrderOf))}</div>` },
    { label: "", html: "" },
    { label: "Thành tiền", num: true, html: money(sum(rows, buyTotal)) },
    ...(staff ? [] : [{ label: "Đã trả", num: true, html: money(sum(rows, (p) => num(p.paid))) }]),
    ...(staff ? [] : [{ label: "Còn nợ NCC", num: true, html: money(sum(rows, buyDebt)) }])
  ])}<td class="actions-cell"></td></tr>` : "";
  return `    ${toolbarHTML("purchases", "Thêm đơn nhập", "Tìm loại rau, nhà cung cấp, ngày…", bulkDeleteButtonHTML("purchases", rows))}
    ${bulkDeleteBarHTML("purchases", rows)}
    ${tableHTML([{ label: "Ngày" }, { label: "Loại rau củ" }, { label: "Nhà cung cấp" }, { label: "Kg nhận", num: true }, { label: "Giá vốn", num: true }, { label: "Thành tiền", num: true }, ...(staff ? [] : [{ label: "Đã trả", num: true }, { label: "Còn nợ NCC", num: true }])], body, total, { select: isBulkSelecting("purchases"), className: "product-table" + (isBulkSelecting("purchases") ? " bulk-selecting" : ""), emptyText: searchText ? "Không có đơn nhập nào khớp tìm kiếm. Xoá từ khoá hoặc tìm theo loại rau, nhà cung cấp, ngày khác." : "Chưa có đơn nhập hàng nào. Bấm + Thêm đơn nhập để ghi hàng vừa nhập về vựa." })}`;
}

/* ---------- Mục 5: Đọc đơn từ tin nhắn Zalo (dán chữ / ảnh chụp) ----------
   Khách chỉ có Zalo thường nên không đọc tự động từ Zalo cá nhân.
   Cách dùng: sao chép tin nhắn khách gửi, dán vào đây, web tách từng món,
   đối chiếu Danh mục & Giá + bảng báo giá đang áp dụng của khách,
   người dùng kiểm tra đơn nháp rồi mới bấm Lưu đơn. */
// [msg-parser-start]
const MSG_UNIT_WORDS = ["kg", "ki", "ky", "g", "gam", "gram", "lang", "yen", "ta", "goi", "thung", "bo", "cay", "trai", "qua", "hop", "tui", "bao", "cu", "bap", "la"];
const MSG_ALIASES = {
  "bap cai": "bap su", "cai bap": "bap su", "ba ro": "ba ro lot sach",
  "ca rot": "ca rot da lat", "hanh la": "hanh la", "rau cai": "cai",
  "bap non": "bap baby", "bap bao": "bap bao", "ot": "ot chuong",
  "ria xanh": "xa lach ria xanh", "ca ria xanh": "xa lach ria xanh",
  "xa lach ria": "xa lach ria xanh", "su tim": "bap cai tim",
  "su trang": "bap cai trang", "sim do": "ot xiem do", "sim xanh": "ot xiem xanh",
  "xiem do": "ot xiem do", "xiem xanh": "ot xiem xanh",
  "dau cove": "dau co ve", "dau co ve": "dau co ve", "he": "he",
  "khoai tay cu lon": "khoai tay", "ca rot cu lon": "ca rot da lat",
  "dua leo baby": "dua leo baby", "nam kim cham": "nam kim cham",
  "ot da lat 3 mau": "ot chuong", "ot da lat": "ot chuong",
  "xa lach bup": "xa lach bup", "xa lach carol": "xa lach carol",
  "rau thom": "rau thom", "cai mam": "cai mam", "bun nho": "bun nho"
};
function msgNorm(s) { return normGroupKey(String(s ?? "").replace(/[.,;:!?]+$/g, "")); }
function msgQtyValue(raw) {
  const s = String(raw).trim();
  if (s.includes("/")) { const [a, b] = s.split("/").map((x) => num(x)); return b ? a / b : 0; }
  return num(s.replace(",", "."));
}
function parseOrderSegment(seg) {
  let s = " " + String(seg || "").normalize("NFC").trim() + " ";
  if (!s.trim()) return null;
  let note = "";
  s = s.replace(/\(([^)]*)\)/g, (_, n) => { note = (note ? note + "; " : "") + n.trim(); return " "; });
  let priceHint = 0;
  s = s.replace(/gi[aá]\s*(\d+(?:[.,]\d+)?)\s*(k|ngh[iì]n|000)?/i, (_, n, k) => {
    priceHint = msgQtyValue(n) * (k ? 1000 : 1); return " ";
  });
  /* Bỏ lời chào / từ đặt hàng ở đầu đoạn */
  s = s.replace(/^\s*(anh|chi|chị|em|co|cô|chu|chú|oi|ơi|cho|lay|lấy|dat|đặt|mua|giao|ship|them|thêm|voi|với|va|và|nhe|nhé|a|ạ|oi|ơi)[\s,]+/gi, " ");
  const qtyRe = /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(kg|ki|ký|ky|kí|g|gam|gram|lạng|lang|yến|yen|tạ|ta|gói|goi|thùng|thung|bó|bo|cây|cay|trái|trai|quả|qua|hộp|hop|túi|tui|bao|củ|cu|bắp|bap|lá|la|chai|bì|bi|bịch|bich|lon|vỉ|vi|tá|chục|chuc|can|xô|xo|khay|hũ|hu|lọ|lo|kiện|kien|sọt|sot|rổ|ro|bánh|banh|lít|lit|mớ|mo|nắm|nam|con|ổ|o|cái|cai|chiếc|chiec|bộ|viên|vien|cuộn|cuon|tấm|tam|miếng|mieng|suất|suat)?(?=\s|$|,)/gi;
  let best = null, m;
  while ((m = qtyRe.exec(s)) !== null) {
    const unitRaw = msgNorm(m[2] || "");
    const atStart = s.slice(0, m.index).trim().length === 0;
    const atEnd = s.slice(m.index + m[0].length).trim().length === 0;
    const score = (unitRaw ? 3 : 0) + (atStart || atEnd ? 2 : 0);
    if (!best || score > best.score) best = { qty: msgQtyValue(m[1]), unitRaw, index: m.index, len: m[0].length, score };
  }
  let qty = 0, unit = "kg", qtyMissing = false; /* thiếu số lượng để 0, không tự thành 1kg */
  if (best && best.qty > 0) {
    qty = best.qty;
    const u = best.unitRaw;
    if (["g", "gam", "gram"].includes(u)) { qty = qty / 1000; unit = "kg"; }
    else if (u === "lang") { qty = qty / 10; unit = "kg"; }
    else if (u === "yen") { qty = qty * 10; unit = "kg"; }
    else if (u === "ta") { qty = qty * 100; unit = "kg"; }
    else if (["kg", "ki", "ky", ""].includes(u)) unit = "kg";
    else unit = { goi:"gói",thung:"thùng",bo:"bó",cay:"cây",trai:"trái",qua:"quả",hop:"hộp",tui:"túi",bao:"bao",cu:"củ",bap:"bắp",la:"lá",chai:"chai",bi:"bì",bich:"bịch",lon:"lon",vi:"vỉ",ta:"tá",chuc:"chục",can:"can",xo:"xô",khay:"khay",hu:"hũ",lo:"lọ",kien:"kiện",sot:"sọt",ro:"rổ",banh:"bánh",lit:"lít",mo:"mớ",nam:"nắm",con:"con",o:"ổ",cai:"cái",chiec:"chiếc",bo2:"bộ",vien:"viên",cuon:"cuộn",tam:"tấm",mieng:"miếng",suat:"suất" }[u] || u;
    s = s.slice(0, best.index) + " " + s.slice(best.index + best.len);
  } else qtyMissing = true;
  let name = s.replace(/^[\s\-–—•*+x×:;,.]+|[\s\-–—•*+x×:;,.]+$/g, "").replace(/\s+/g, " ").trim();
  name = name.replace(/^(cho|lay|lấy|dat|đặt|mua|giao|them|thêm)\s+/i, "").trim();
  if (!name || /^(ok|oke|da|dạ|vang|vâng|cam on|cảm ơn|thanks?)$/i.test(msgNorm(name))) return null;
  /* Dòng chào hỏi / mở đầu không có số lượng thì bỏ, không thành một món */
  if (qtyMissing && /^(anh|chi|em|co|chu|oi|cho|dat|mua|giao|lay|them|voi|va|nhe|a)(\s+(anh|chi|em|co|chu|oi|cho|dat|mua|giao|lay|them|voi|va|nhe|a))*$/.test(msgNorm(name))) return null;
  return { raw: String(seg).trim(), name, qty: Math.round(qty * 1000) / 1000, unit, note, priceHint, qtyMissing };
}
function parseOrderMessage(text) {
  const cleaned = String(text || "").replace(/\r/g, "\n")
    .replace(/^\s*(đơn hàng|don hang|đặt hàng|dat hang|order)\s*[:\-]?\s*$/gim, "")
    .replace(/^\s*\d+\s*[.)]\s*/gm, "");
  const protectedText = cleaned.replace(/(\d),(\d)/g, "$1.$2"); /* 5,5kg là số thập phân, không phải dấu ngăn món */
  const parts = protectedText.split(/\n|;|•|\s\+\s|,(?=\s*\d|\s*[a-zA-ZÀ-ỹ])|\s+và\s+|\s+va\s+/i);
  const rows = [];
  for (const part of parts) {
    const row = parseOrderSegment(part);
    if (row) rows.push(row);
  }
  return rows;
}
function msgMatchScore(query, candidate) {
  const q = msgNorm(query), c = msgNorm(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1;
  if (MSG_ALIASES[q] && msgNorm(MSG_ALIASES[q]) === c) return 0.97;
  const qt = q.split(" "), ct = c.split(" ");
  if (ct.slice(0, qt.length).join(" ") === q) return 0.93;
  if (qt.slice(0, ct.length).join(" ") === c) return 0.9;
  const hit = qt.filter((t) => ct.includes(t)).length;
  const overlap = hit / Math.max(qt.length, ct.length);
  const contain = (" " + c + " ").includes(" " + q + " ") || (" " + q + " ").includes(" " + c + " ") ? 0.85 : 0;
  /* OCR hay sai một ký tự (ria/ri a, xiem/sim): cho điểm gần đúng theo
     từng từ để vẫn gợi ý được, nhưng điểm thấp hơn khớp rõ nên dòng
     sẽ bị đánh dấu kiểm tra thay vì tự chốt. */
  const edit1 = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, diff = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; }
      else { diff++; if (diff > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    }
    return diff + (a.length - i) + (b.length - j) <= 1;
  };
  const fuzzyHit = qt.filter((t) => ct.some((u) => t === u || (t.length >= 2 && edit1(t, u)))).length;
  const fuzzy = fuzzyHit ? (fuzzyHit / Math.max(qt.length, ct.length)) * 0.82 : 0;
  return Math.max(overlap, contain, fuzzy);
}
function orderCandidates(customer) {
  const map = new Map();
  for (const c of DB.catalog || []) {
    map.set(msgNorm(c.name), { name: c.name, unit: c.unit || "kg", price: num(c.price), source: "Danh mục & Giá" });
  }
  const today = todayISO();
  const books = allQuoteBooks().filter((b) => normName(b.customer) === normName(customer) &&
    quoteBookStatus(b).key === "active" && (!b.from || b.from <= today) && (!b.to || b.to >= today));
  for (const book of books) {
    for (const item of quoteItemsOf(book)) {
      if (num(item.price) > 0) map.set(msgNorm(item.name),
        { name: item.name, unit: item.unit || "kg", price: num(item.price), source: "bảng báo giá của khách" });
    }
  }
  return [...map.values()];
}
/* Tên rau củ chuẩn thường gặp: OCR đọc rõ một tên trong danh sách này thì
   giữ nguyên tên đó, không tự đổi sang tên gần giống trong danh mục
   (Rau ngót không thành Rau ngổ). Tên gần giống chỉ hiện thành gợi ý. */
const OCR_KNOWN_NAMES = new Set(("bun nho|ca chua|ca chua bi|ca rot|ca rot cu lon|cai mam|dau cove|dua leo|dua leo baby|gung|hanh la|hanh tay|hanh tim|he|hung dui|khoai tay|khoai tay cu lon|mang tay|nam kim cham|ngo ri|ngo tay|ngo gai|ot chuong|ot sung|ot xiem do|ot xiem xanh|rau thom|su tim|su trang|tieu xanh|toi lot|xa lach|xa lach bup|xa lach carol|xa lach ria xanh|dau mieng|bac ha|chanh|su su|gia|sim do|sim xanh|dau hanh|cai ngot|cai xanh|mong toi|rau muong|rau muong bao|cai thao|la giang|rau mau|thi la|can tay|ngo|e trang|khoai tim|sa cay|sa xay|bap chuoi|bap coi|thom|kho qua|bap su|xoai xanh|rau ram|rau ngot|cai muoi dua|ca phao muoi|mam nem|mam tom|bap cai|bap baby|ca tim|bi do|bi xanh|muop|dau que|dau bap|khoai lang|khoai mon|cu cai trang|cu den|nam rom|nam bao ngu|ot da lat 3 mau").split("|"));
function matchOrderRow(row, customer) {
  const scored = orderCandidates(customer)
    .map((c) => ({ ...c, score: msgMatchScore(row.name, c.name) }))
    .filter((c) => c.score >= 0.45)
    .sort((a, b) => (b.score + (msgNorm(b.name).split(" ").length === msgNorm(row.name).split(" ").length ? 0.05 : 0)) -
      (a.score + (msgNorm(a.name).split(" ").length === msgNorm(row.name).split(" ").length ? 0.05 : 0)));
  const top = scored[0], second = scored[1];
  /* Không tự đổi tên ngắn thành biến thể dài hơn: "Đậu cove" không tự
     thành "Đậu cove trắng", "Cà chua bi" không tự rút thành "Cà chua".
     Chỉ chốt khi trùng đúng tên, trùng tên gọi quen thuộc đã khai báo,
     hoặc gần đúng mà số từ bằng nhau và cách biệt rõ với ứng viên thứ hai.
     Còn lại giữ nguyên tên đọc được và đưa ứng viên thành gợi ý kiểm tra. */
  const sameWords = top && msgNorm(row.name).split(" ").length === msgNorm(top.name).split(" ").length;
  /* Tên đọc sai một ký tự (Xò lách, Rau ngổ) mà mọi từ còn lại khớp đúng
     và ứng viên cách biệt rõ: lấy tên chuẩn trong danh mục nhưng tô vàng
     để người dùng xác nhận, không chốt xanh và không đổi biến thể. */
  const edit1w = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, diff = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; }
      else { diff++; if (diff > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    }
    return diff + (a.length - i) + (b.length - j) <= 1;
  };
  const qt2 = msgNorm(row.name).split(" "), ct2 = top ? msgNorm(top.name).split(" ") : [];
  const exactKnown = row.ocrWarnings !== undefined && OCR_KNOWN_NAMES.has(msgNorm(row.name)) &&
    (!top || msgNorm(top.name) !== msgNorm(row.name));
  const typoFix = !exactKnown && !!(top && sameWords && top.score >= 0.8 && top.score < 0.97 &&
    (!second || top.score - second.score >= 0.08 || msgNorm(second.name).split(" ").length !== qt2.length) &&
    qt2.every((t, i) => t === ct2[i] || edit1w(t, ct2[i])) &&
    qt2.some((t, i) => t === ct2[i] && t.length >= 3));
  const clear = !exactKnown && !!(top && (top.score >= 0.97 || typoFix ||
    (sameWords && top.score >= 0.85 && (!second || top.score - second.score >= 0.08))));
  const price = row.priceHint || (clear ? top.price : 0);
  const typoWarning = exactKnown && top && top.score >= 0.45
    ? [`Tên trên phiếu: ${row.name} · Có phải ${top.name}?`]
    : (typoFix && row.ocrWarnings !== undefined
      ? [`Tên đọc: ${row.name} · Đang hiểu: ${top.name} · kiểm tra lại`] : []);
  return {
    ...row,
    product: clear ? top.name : row.name,
    price,
    priceSource: row.priceHint ? "giá trong tin nhắn" : (clear ? top.source : ""),
    status: clear && !(row.ocrWarnings || []).length && !typoWarning.length ? "ok" : "check",
    matchScore: top ? top.score : 0,
    suggestions: scored.slice(0, 3).map((c) => c.name),
    ocrWarnings: [...(row.ocrWarnings || []), ...typoWarning],
    reviewed: !!row.reviewed,
    confirmedNew: false
  };
}
// [msg-parser-end]

let msgOrderState = null;
function ensureMsgOrderModal() {
  let wrap = $("#msgOrderWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.id = "msgOrderWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal msg-order-modal" role="dialog" aria-modal="true" aria-labelledby="msgOrderTitle">
      <div class="modal-head"><h2 id="msgOrderTitle">Nhập đơn từ Zalo / ảnh</h2>
        <button type="button" class="icon-btn" id="msgOrderClose" aria-label="Đóng">✕</button></div>
      <div id="msgOrderBody"></div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) closeMsgOrder(); });
  $("#msgOrderClose").addEventListener("click", closeMsgOrder);
  return wrap;
}
function closeMsgOrder() {
  const wrap = $("#msgOrderWrap");
  if (wrap) wrap.hidden = true;
  if (msgOrderState) for (const img of msgOrderState.images || []) URL.revokeObjectURL(img.url);
  msgOrderState = null;
}
function openMsgOrder() {
  const last = localStorage.getItem("vua-si-last-customer") || "";
  msgOrderState = { step: 1, customer: last, text: "", rows: [], date: todayISO(), creditDays: "", note: "", images: [], ocrBusy: false };
  ensureMsgOrderModal().hidden = false;
  renderMsgOrder();
}
/* Đơn vị đóng gói ghi rõ (chai, hộp, thùng, gói...) là chốt chắc chắn:
   bỏ cảnh báo mơ hồ bó/kg/gam. Chỉ kg/bó/gam mới là vùng dễ nhầm
   "1 bó" viết tay trông như 160/1kg nên vẫn giữ cảnh báo kiểm tra. */
const MSG_CLEAR_UNITS = ["chai","hộp","thùng","gói","bì","bịch","quả","trái","củ","cây","lít","lon","túi","khay","vỉ","bánh","hũ","lọ","can","xô","sọt","rổ","bao","kiện","tá","chục","mớ","nắm","buồng","nải","con","ổ","cái","chiếc","đôi","cặp","bộ","viên","ống","tuýp","cuộn","tấm","miếng","phần","suất","bắp","lá"];
function msgCanonUnit(u) {
  const k = normGroupKey(String(u || "").replace(/[.]+$/g, ""));
  const first = k.split(" ")[0];
  const map = { ki:"kg", ky:"kg", kilogram:"kg", gam:"g", gram:"g" };
  if (map[k]) return map[k];
  const hit = MSG_CLEAR_UNITS.find((x) => normGroupKey(x) === k || normGroupKey(x) === first);
  return hit || String(u || "").trim().toLowerCase().replace(/[.]+$/g, "");
}
function msgClearUnitAmbiguity(r) {
  if (!r) return false;
  r.unit = msgCanonUnit(r.unit);
  if (!MSG_CLEAR_UNITS.includes(r.unit)) return false;
  r.unitAmbiguous = false;
  r.unitOptions = [];
  r.ocrWarnings = (r.ocrWarnings || [])
    .map((w) => String(w).replace(/Đơn vị chưa (rõ|chắc)[^.]*\.?/gi, "").replace(/^[.\s]+|[.\s]+$/g, "").trim())
    .filter(Boolean);
  if (!r.ocrWarnings.length && r.status === "check") { r.status = "ok"; r.reviewed = true; }
  return true;
}
function renderMsgOrder() {
  const st = msgOrderState;
  if (!st) return;
  const body = $("#msgOrderBody");
  if (st.step === 1) {
    body.innerHTML = `
      <p class="msg-order-intro">Dán tin Zalo hoặc tải ảnh đặt hàng. Dòng chưa chắc sẽ <strong>tô vàng</strong> để kiểm tra. Chưa bấm <strong>Lưu đơn</strong> thì chưa ghi vào hệ thống. Cách sửa tên/đơn vị ở đơn đã lưu được Súp Lơ AI ghi nhớ riêng cho vựa để lần sau đọc đúng hơn.</p>
      <div class="form-grid">
        <div class="field full"><label for="msgCustomer">Khách sỉ đặt hàng</label>
          ${comboboxHTML("msgCustomer", st.customer, customerOptions(), { placeholder: "Chọn hoặc gõ tên khách", label: "Khách sỉ" })}</div>
        <div class="field full"><label for="msgText">Tin nhắn của khách</label>
          <textarea id="msgText" rows="7" placeholder="Ví dụ: 10kg bắp sú, 5 kg cà rốt, cải xanh 20kg, 2 thùng bắp baby, ba rô 3kg">${esc(st.text)}</textarea>
          <span class="field-hint">Mỗi món một dòng hoặc cách nhau bằng dấu phẩy đều được. Không dấu, viết tắt vẫn đọc được.</span></div>
      </div>
      <div class="msg-order-tools">
        <label class="btn ghost small msg-photo-btn">Tải ảnh đặt hàng
          <input type="file" id="msgPhoto" accept="image/*" multiple hidden></label>
        <span class="field-hint">Ảnh bảng in sẵn, chữ viết tay hoặc ghi chú điện thoại; tải được nhiều ảnh.</span>
        <span id="msgOcrStatus" class="msg-read-status" role="status" hidden></span>
      </div>
      ${st.images.length ? `<div class="msg-photo-list">${st.images.map((img, i) => `
        <figure class="msg-photo-thumb"><img src="${img.url}" alt="Ảnh đặt hàng ${i + 1}">
          <figcaption>Ảnh ${i + 1}</figcaption>
          <button type="button" class="msg-photo-remove" data-i="${i}" aria-label="Bỏ ảnh ${i + 1}">✕</button>
        </figure>`).join("")}</div>` : ""}
      <p class="form-error" id="msgOrderError" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="btn ghost" id="msgCancel">Huỷ</button>
        <button type="button" class="btn primary" id="msgRead">Đọc đơn</button>
      </div>`;
    body.querySelectorAll(".combobox").forEach((box) => bindCombobox(box));
    $("#msgCancel").addEventListener("click", closeMsgOrder);
    $("#msgRead").addEventListener("click", async () => {
      if (st.ocrBusy) return;
      st.customer = $("#msgCustomer").value.trim();
      st.text = $("#msgText").value;
      if (!st.customer) { $("#msgOrderError").textContent = "Vui lòng chọn khách sỉ đặt hàng."; $("#msgCustomer").focus(); return; }
      const parsed = parseOrderMessage(st.text);
      if (!parsed.length && !st.images.length) { $("#msgOrderError").textContent = "Chưa đọc được món nào. Hãy dán tin nhắn có tên rau và số lượng, ví dụ: cải xanh 20kg, hoặc tải ảnh đặt hàng."; $("#msgText").focus(); return; }
      localStorage.setItem("vua-si-last-customer", st.customer);
      let rows = parsed.map((r) => matchOrderRow(r, st.customer));
      if (st.images.length) {
        const status = $("#msgOcrStatus"), btn = $("#msgRead");
        st.ocrBusy = true; btn.disabled = true; btn.textContent = "Đang đọc ảnh…";
        try {
          const photoRows = await readOrderImagesSmart(st.images, st.customer, (msg, kind) => {
            status.hidden = false;
            if (kind === "ai") status.innerHTML = `<img class="msg-read-mascot" src="https://nexflow.pro.vn/sot-rau-app/assets/sup-lo-focus.png?v=2" alt="" aria-hidden="true"><span class="msg-read-bubble">${esc(msg)}<span class="msg-read-dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span></span>`;
            else status.textContent = msg;
            status.className = "msg-read-status " + (kind === "ai" ? "is-ai" : "is-ocr");
            btn.textContent = kind === "ai" ? "AI đang đọc…" : "Đang đọc ảnh…";
          });
          st.readSource = photoRows.readSource || null;
          st.invoiceSummaries = photoRows.invoiceSummaries || [];
          st.aiImages = photoRows.aiImages || [];
          rows = rows.concat(photoRows);
          if (!photoRows.length) rows.push({ raw: "", name: "", product: "", qty: 0, unit: "kg", price: 0, note: "", priceSource: "", status: "check", suggestions: [], confirmedNew: false, qtyMissing: true,
            ocrWarnings: ["Chưa đọc chắc dòng nào · thêm tay dòng có số lượng"], reviewed: false });
        } catch (e) {
          $("#msgOrderError").textContent = "Chưa đọc được ảnh (" + e.message + "). Ảnh vẫn giữ ở đây; kiểm tra mạng rồi bấm Đọc đơn lại, hoặc dán chữ vào ô trên.";
          st.ocrBusy = false; btn.disabled = false; btn.textContent = "Đọc đơn";
          return;
        }
        st.ocrBusy = false;
      }
      st.rows = rows;
      st.step = 2;
      renderMsgOrder();
    });
    body.querySelectorAll(".msg-photo-remove").forEach((b) => b.addEventListener("click", () => {
      st.customer = $("#msgCustomer").value.trim(); st.text = $("#msgText").value;
      const [gone] = st.images.splice(Number(b.dataset.i), 1);
      if (gone) URL.revokeObjectURL(gone.url);
      renderMsgOrder();
    }));
    $("#msgPhoto").addEventListener("change", (ev) => {
      st.customer = $("#msgCustomer").value.trim(); st.text = $("#msgText").value;
      for (const file of ev.target.files || []) st.images.push({ file, url: URL.createObjectURL(file), name: file.name });
      ev.target.value = "";
      renderMsgOrder();
    });
    const ta = $("#msgText");
    if (st.customer) ta.focus(); else $("#msgCustomer").focus();
    return;
  }
  const total = sum(st.rows, (r) => Math.round(num(r.qty) * num(r.price)));
  const needCheck = st.rows.filter((r) => (r.status === "check" && !r.confirmedNew) || ((r.ocrWarnings || []).length && !r.reviewed)).length;
  body.innerHTML = `
    <p class="msg-order-intro">Đơn của <b>${esc(st.customer)}</b> — kiểm tra từng món, sửa số lượng hoặc giá nếu chưa đúng, rồi bấm <b>Lưu đơn</b>.</p>
    ${st.images.length && st.readSource ? (st.readSource.ai && !st.readSource.ocr
      ? `<p class="msg-source-badge is-ai"><img class="msg-source-mascot" src="https://nexflow.pro.vn/sot-rau-app/assets/sup-lo.png?v=2" alt="" aria-hidden="true"><span class="msg-source-bubble">Súp Lơ AI đã đọc xong</span></p>`
      : st.readSource.ai
        ? `<p class="msg-source-badge is-mixed"><img class="msg-source-mascot" src="https://nexflow.pro.vn/sot-rau-app/assets/sup-lo.png?v=2" alt="" aria-hidden="true"><span class="msg-source-bubble">Súp Lơ AI đọc ${st.readSource.ai} trang · OCR dự phòng ${st.readSource.ocr} trang${st.readSource.reason ? " (" + esc(st.readSource.reason) + ")" : ""}</span></p>`
        : `<p class="msg-source-badge is-ocr"><img class="msg-source-mascot" src="https://nexflow.pro.vn/sot-rau-app/assets/sup-lo.png?v=2" alt="" aria-hidden="true"><span class="msg-source-bubble">Đọc bằng OCR dự phòng${st.readSource.reason ? " — " + esc(st.readSource.reason) : ""}</span></p>`) : ""}
    ${(st.invoiceSummaries || []).map((x) => `<p class="msg-invoice-total${x.mismatch ? " is-mismatch" : ""}">${x.mismatch ? "⚠ " : ""}${esc(x.text)}</p>`).join("")}
    ${needCheck ? `<p class="msg-order-warn">⚠ ${needCheck} dòng vàng cần kiểm tra · chưa kiểm tra hết chưa lưu được</p>` : ""}
    ${st.images.length ? `<div class="msg-review-layout"><aside class="msg-review-photos">
      <b>Ảnh gốc để đối chiếu</b>
      ${st.images.map((img, i) => `<figure><img src="${img.url}" alt="Ảnh đặt hàng gốc ${i + 1}"><figcaption>Ảnh ${i + 1} · bấm ảnh để phóng to</figcaption></figure>`).join("")}
    </aside><div class="msg-review-rows">` : ""}
    <div class="msg-draft-head">
      <div class="field"><label for="msgDate">Ngày giao</label>${dateInputHTML("msgDate", st.date)}</div>
      <div class="field"><label for="msgCredit">Số ngày được nợ</label>
        <input id="msgCredit" type="number" min="0" step="1" value="${esc(st.creditDays)}" placeholder="Để trống = hạn chung">
        <span class="field-hint">Nhập tại đây sẽ lưu làm hạn nợ của khách ở Công nợ; để trống thì giữ hạn đã đặt</span></div>
    </div>
    <div class="msg-draft-list">
      ${st.rows.map((r, i) => `
      <div class="msg-draft-row${(r.status === "check" && !r.confirmedNew) || ((r.ocrWarnings || []).length && !r.reviewed) ? " need-check" : ""}" data-row="${i}">
        <div class="msg-draft-main">
          <span class="combobox msg-product-box"><input type="text" class="msg-product" data-i="${i}" value="${esc(r.product)}" autocomplete="off" aria-label="Tên mặt hàng">
            <button type="button" class="combobox-btn" aria-label="Hiện danh sách mặt hàng">▾</button>
            <span class="combobox-menu" hidden>${productOptions().map((o) => `<button type="button" class="combobox-option" data-combobox-value="${esc(o)}" title="${esc(o)}">${esc(o)}</button>`).join("")}</span></span>
          <button type="button" class="btn small del msg-del" data-i="${i}" aria-label="Xoá dòng này">Xoá</button>
        </div>
        <div class="msg-draft-nums">
          <label>Số lượng<input type="number" class="msg-qty" data-i="${i}" min="0" step="0.1" value="${esc(r.qty)}"></label>
          <label>Đơn vị<input type="text" class="msg-unit" data-i="${i}" value="${esc(r.unit)}"></label>
          <label>Giá (đ)<input type="number" class="msg-price" data-i="${i}" min="0" step="500" value="${esc(r.price)}"></label>
          <div class="msg-line-total"><span>Thành tiền</span><b>${money(num(r.qty) * num(r.price))}</b></div>
        </div>
        ${r.raw ? `<div class="cell-note msg-raw">Đọc từ ảnh${r.sourceImage ? " " + r.sourceImage : ""}: ${esc(r.raw)}</div>` : ""}
        ${[...new Set(r.ocrWarnings || [])].filter((w, wi, arr) => !w.includes("Có phải") || arr.findIndex((x) => x.includes("Có phải")) === wi).map((w) => `<div class="cell-note msg-warn-text">⚠ ${esc(w)}</div>`).join("")}
        ${r.unitAmbiguous ? `<div class="msg-suggest"><span>Đơn vị đúng là:</span>${(r.unitOptions || ["bó", "kg", "g"]).map((u) => `<button type="button" class="btn small ghost msg-unit-pick" data-i="${i}" data-unit="${esc(u)}">${u === "g" ? "160g = 0,16kg" : `${esc(r.qty)} ${esc(u)}`}</button>`).join("")}</div>` : ""}
        ${(r.ocrWarnings || []).length && !r.reviewed ? `<button type="button" class="btn small ghost msg-reviewed" data-i="${i}">Đã kiểm tra dòng này</button>` : ""}
        ${r.note ? `<div class="cell-note">Ghi chú trong tin: ${esc(r.note)}</div>` : ""}
        ${r.qtyMissing ? `<div class="cell-note msg-warn-text">Chưa rõ số lượng · nhập tay</div>` : ""}
        ${r.priceSource ? `<div class="cell-note">Giá lấy từ ${esc(r.priceSource)}</div>` : ""}
        ${r.status === "check" && !r.confirmedNew ? `<div class="msg-suggest">
          <span>Có phải món này không?</span>
          ${r.suggestions.map((s) => `<button type="button" class="btn small ghost msg-pick" data-i="${i}" data-name="${esc(s)}">${esc(s)}</button>`).join("")}
          <button type="button" class="btn small ghost msg-new" data-i="${i}">Mặt hàng mới: ${esc(r.product || r.name)}</button>
        </div>` : ""}
        ${r.confirmedNew ? `<div class="cell-note">Mặt hàng mới, sẽ thêm vào Danh mục &amp; Giá khi lưu.</div>` : ""}
      </div>`).join("")}
    </div>
    <button type="button" class="btn ghost small" id="msgAddRow">+ Thêm món${st.images.length ? " còn sót" : ""}</button>
    ${st.images.length ? `</div></div>` : ""}
    <div class="msg-draft-total">Tổng tiền đơn: <b>${money(total)}</b> · ${st.rows.length} món</div>
    <p class="form-error" id="msgOrderError" role="alert"></p>
    <div class="modal-actions">
      <button type="button" class="btn ghost" id="msgBack">Quay lại sửa tin nhắn</button>
      <button type="button" class="btn primary" id="msgSave">Lưu đơn</button>
    </div>`;
  bindDateInput($("#msgDate"), (iso) => {
    const oldDate = st.date;
    syncNums();
    st.date = iso;
    /* Đổi ngày giao: cập nhật giá các dòng đang dùng giá gợi ý của ngày cũ,
       không đụng giá ghi trên phiếu/tin nhắn hay giá đã sửa tay. */
    let changed = false;
    for (const r of st.rows) {
      if (!r.priceSource || r.priceHint || !String(r.product || "").trim()) continue;
      const oldFound = suggestedSalePrice(st.customer, r.product, oldDate);
      const newFound = suggestedSalePrice(st.customer, r.product, iso);
      if (oldFound && newFound && num(r.price) === oldFound.price && newFound.price !== num(r.price)) {
        r.price = newFound.price; r.priceSource = newFound.source; changed = true;
      }
    }
    if (changed) renderMsgOrder();
  });
  body.querySelectorAll(".combobox").forEach((box) => bindCombobox(box, () => {
    const input = box.querySelector(".msg-product");
    if (input) { const v = input.value; syncNums(); applyMsgProduct(Number(input.dataset.i), v); }
  }));
  const syncNums = () => {
    /* Tên sửa tay là chốt cuối: đồng bộ ô tên vào dữ liệu dòng trước mọi
       thao tác vẽ lại/kiểm tra/lưu, không để gợi ý danh mục ghi đè. Tên
       không có trong danh mục thì coi là mặt hàng mới, thêm khi lưu. */
    body.querySelectorAll(".msg-product").forEach((el) => {
      const r = st.rows[Number(el.dataset.i)];
      const typed = el.value.trim();
      if (!r || !typed || typed === r.product) return;
      r.product = typed;
      r.manualName = true;
      const canon = productOptions().filter((o) => msgNorm(o) === msgNorm(typed));
      if (canon.length === 1) { r.product = canon[0]; }
      const inCatalog = canon.length > 0;
      r.confirmedNew = !inCatalog;
      r.status = "ok";
      r.ocrWarnings = (r.ocrWarnings || []).filter((w) => !w.includes("Có phải"));
    });
    body.querySelectorAll(".msg-qty").forEach((el) => { st.rows[Number(el.dataset.i)].qty = num(el.value); });
    body.querySelectorAll(".msg-unit").forEach((el) => {
      const r = st.rows[Number(el.dataset.i)];
      r.unit = msgCanonUnit(el.value.trim()) || "kg";
      msgClearUnitAmbiguity(r);
    });
    body.querySelectorAll(".msg-price").forEach((el) => { const r = st.rows[Number(el.dataset.i)]; const v = num(el.value); if (v !== num(r.price)) r.manualPrice = true; r.price = v; });
    st.creditDays = $("#msgCredit").value.trim();
    const iso = parseDMY($("#msgDate").value);
    if (iso) st.date = iso;
  };
  body.querySelectorAll(".msg-qty,.msg-price").forEach((el) => el.addEventListener("input", () => { syncNums(); renderMsgOrderTotals(); }));
  body.querySelectorAll(".msg-del").forEach((b) => b.addEventListener("click", () => {
    syncNums(); st.rows.splice(Number(b.dataset.i), 1); renderMsgOrder();
  }));
  body.querySelectorAll(".msg-pick").forEach((b) => b.addEventListener("click", () => {
    syncNums(); applyMsgProduct(Number(b.dataset.i), b.dataset.name); renderMsgOrder();
  }));
  body.querySelectorAll(".msg-new").forEach((b) => b.addEventListener("click", () => {
    syncNums();
    const r = st.rows[Number(b.dataset.i)];
    r.product = r.product || r.name; r.confirmedNew = true; r.status = "ok";
    renderMsgOrder();
  }));
  body.querySelectorAll(".msg-unit-pick").forEach((b) => b.addEventListener("click", () => {
    syncNums();
    const r = st.rows[Number(b.dataset.i)];
    if (b.dataset.unit === "g") { r.qty = 0.16; r.unit = "kg"; }
    else r.unit = b.dataset.unit;
    r.unitAmbiguous = false;
    r.ocrWarnings = (r.ocrWarnings || []).filter((w) => !w.includes("Đơn vị chưa rõ"));
    if (!r.ocrWarnings.length) r.reviewed = true;
    renderMsgOrder();
  }));
  body.querySelectorAll(".msg-reviewed").forEach((b) => b.addEventListener("click", () => {
    syncNums();
    const r = st.rows[Number(b.dataset.i)];
    if (!String(r.product || "").trim() || !(num(r.qty) > 0)) { $("#msgOrderError").textContent = "Dòng này cần có tên mặt hàng và số lượng lớn hơn 0 trước khi đánh dấu đã kiểm tra."; return; }
    r.reviewed = true; r.qtyMissing = false;
    if (r.status === "check" && !r.confirmedNew && r.suggestions.length && !r.suggestions.includes(r.product)) {
      /* Người dùng giữ tên tự gõ sau khi đối chiếu: coi như mặt hàng mới. */
      r.confirmedNew = true; r.status = "ok";
    }
    renderMsgOrder();
  }));
  body.querySelectorAll(".msg-review-photos img").forEach((img) => img.addEventListener("click", () => img.classList.toggle("zoomed")));
  $("#msgAddRow").addEventListener("click", () => {
    syncNums();
    st.rows.push({ raw: "", name: "", product: "", qty: 0, unit: "kg", price: 0, note: "", priceSource: "", status: "check", suggestions: [], confirmedNew: false, qtyMissing: false, ocrWarnings: [], reviewed: true });
    renderMsgOrder();
  });
  $("#msgBack").addEventListener("click", () => { syncNums(); st.step = 1; renderMsgOrder(); });
  $("#msgSave").addEventListener("click", () => { syncNums(); saveMsgOrder(); });
}
function renderMsgOrderTotals() {
  const st = msgOrderState;
  if (!st) return;
  document.querySelectorAll(".msg-draft-row").forEach((rowEl, i) => {
    const r = st.rows[i];
    const el = rowEl.querySelector(".msg-line-total b");
    if (el && r) el.textContent = money(Math.round(num(r.qty) * num(r.price)));
  });
  const totalEl = document.querySelector(".msg-draft-total");
  if (totalEl) totalEl.innerHTML = `Tổng tiền đơn: <b>${money(sum(st.rows, (r) => Math.round(num(r.qty) * num(r.price))))}</b> · ${st.rows.length} món`;
}
function applyMsgProduct(i, name) {
  const st = msgOrderState;
  const r = st && st.rows[i];
  if (!r || !name.trim()) return;
  r.product = name.trim();
  r.status = "ok";
  r.confirmedNew = false;
  const found = suggestedSalePrice(st.customer, r.product, st.date);
  if (found) { r.price = found.price; r.priceSource = found.source; }
  renderMsgOrder();
}
async function saveMsgOrder() {
  const st = msgOrderState;
  if (!st) return;
  const err = $("#msgOrderError");
  const rows = st.rows.filter((r) => String(r.product || "").trim());
  if (!rows.length) { err.textContent = "Đơn chưa có món nào để lưu."; return; }
  const unchecked = st.rows.filter((r) => (r.status === "check" && !r.confirmedNew) || ((r.ocrWarnings || []).length && !r.reviewed));
  if (unchecked.length) { err.textContent = "Còn dòng vàng chưa kiểm tra · bấm “Đã kiểm tra dòng này” trước khi lưu"; return; }
  const bad = rows.find((r) => !(num(r.qty) > 0));
  if (bad) { err.textContent = `Món “${bad.product}” chưa có số lượng lớn hơn 0 · nhập tay trước khi lưu.`; return; }
  const negPrice = rows.find((r) => num(r.price) < 0);
  if (negPrice) { err.textContent = `Món “${negPrice.product}” có giá âm · sửa lại trước khi lưu.`; return; }
  const zeroPrice = rows.filter((r) => !(num(r.price) > 0));
  const mismatch = (st.invoiceSummaries || []).some((x) => x.mismatch);
  if (zeroPrice.length || mismatch) {
    const parts = [];
    if (zeroPrice.length) parts.push(`${zeroPrice.length} món đang giá 0đ (${zeroPrice.map((r) => r.product).join(", ")})`);
    if (mismatch) parts.push("tổng các dòng đang lệch tổng ghi trên phiếu");
    const ok = await appConfirm({ title: "Kiểm tra trước khi lưu",
      body: `Đơn có ${parts.join(" và ")}. Bạn đã đối chiếu và vẫn muốn lưu không?`,
      confirmText: "Vẫn lưu đơn", danger: true });
    if (!ok) { err.textContent = "Chưa lưu · sửa giá hoặc đối chiếu lại tổng phiếu rồi bấm Lưu đơn."; return; }
  }
  const ops = [];
  const existingNames = new Set((DB.catalog || []).map((c) => msgNorm(c.name)));
  const newItems = [];
  for (const r of rows) {
    if (!existingNames.has(msgNorm(r.product))) {
      existingNames.add(msgNorm(r.product));
      newItems.push({ id: uid(), name: r.product, unit: String(r.unit || "kg").toLowerCase(), importPrice: 0, price: num(r.price), note: "" });
    }
  }
  if (newItems.length) ops.push({ type: "bulkAdd", collection: "catalog", records: newItems });
  /* Cùng khách, cùng mặt hàng, cùng đơn vị, cùng giá thì cộng gộp một
     dòng (kể cả dòng đã lưu cùng ngày), không tách hai dòng. Khác đơn vị
     (kg với trái) giữ riêng và ghi rõ đơn vị trong ghi chú. */
  const mergedRows = [];
  for (const r of rows) {
    const unit = String(r.unit || "kg").trim().toLowerCase();
    const dup = mergedRows.find((x) => msgNorm(x.product) === msgNorm(r.product) &&
      msgNorm(x.unit) === msgNorm(unit) && num(x.price) === num(r.price));
    if (dup) dup.qty = Math.round((num(dup.qty) + num(r.qty)) * 1000) / 1000;
    else mergedRows.push({ ...r, qty: num(r.qty), unit });
  }
  const multiUnit = new Set(mergedRows.filter((r, i, a) =>
    a.some((x, j) => j !== i && msgNorm(x.product) === msgNorm(r.product) && msgNorm(x.unit) !== msgNorm(r.unit)))
    .map((r) => msgNorm(r.product)));
  const records = [];
  let total = 0;
  for (const r of mergedRows) {
    total += Math.round(num(r.qty) * num(r.price));
    const date = st.date || todayISO();
    const existing = (DB.sales || []).find((x) => x.date === date &&
      msgNorm(x.customer) === msgNorm(st.customer) && msgNorm(x.product) === msgNorm(r.product) &&
      msgNorm(x.unit || "kg") === msgNorm(r.unit) && num(x.price) === num(r.price) &&
      x.orderType !== "lump" && (typeof staffCanEditRecord !== "function" || staffCanEditRecord("sales", x)));
    if (existing) {
      ops.push({ type: "edit", collection: "sales", id: existing.id, original: existing,
        record: { ...existing,
          kgOrder: Math.round((num(existing.kgOrder) + num(r.qty)) * 1000) / 1000,
          kgReal: Math.round((num(existing.kgReal) + num(r.qty)) * 1000) / 1000,
          unit: r.unit,
          creditDays: st.creditDays === "" ? existing.creditDays : Math.max(0, Math.round(num(st.creditDays))) } });
    } else {
      records.push({
        id: uid(), date, customer: st.customer, product: r.product,
        kgOrder: num(r.qty), kgReal: num(r.qty), unit: r.unit, price: num(r.price),
        packFee: 0, shipFee: 0, paid: 0,
        creditDays: st.creditDays === "" ? "" : Math.max(0, Math.round(num(st.creditDays))),
        note: [msgNorm(r.unit) !== "kg" || multiUnit.has(msgNorm(r.product)) ? `${r.qty} ${r.unit}` : "", r.note || "", r.sourceImage ? "Đơn từ ảnh đặt hàng" : "Đơn từ tin nhắn"].filter(Boolean).join(" · ")
      });
    }
  }
  if (records.length) ops.push({ type: "bulkAdd", collection: "sales", records });
  const aiMemory = rows.filter((r) => r.sourceImage).map((r) => ({
    readName: String(r.name || r.product || "").trim(), product: r.product,
    unit: String(r.unit || "kg").trim().toLowerCase() }));
  /* Giai đoạn 2: so bản AI trả ra với bản người dùng chốt để đếm dòng
     phải sửa, kèm mẫu bố cục của từng ảnh. Chỉ gửi khi lưu đơn. */
  const aiImages = (st.aiImages || []).map((meta) => {
    const imgRows = rows.filter((r) => r.sourceImage === meta.sourceImage && r.aiOriginal);
    if (!imgRows.length) return null;
    let unchanged = 0, eName = 0, eQty = 0, eUnit = 0, ePrice = 0;
    const rules = new Set();
    for (const r of imgRows) {
      const o = r.aiOriginal;
      const dName = msgNorm(r.product) !== msgNorm(o.product);
      const dQty = Math.abs(num(r.qty) - num(o.qty)) > 0.0005;
      const dUnit = String(r.unit || "kg").toLowerCase() !== String(o.unit || "kg").toLowerCase();
      const dPrice = o.price > 0 && Math.abs(num(r.price) - o.price) > 0.5;
      if (dName) eName++; if (dQty) eQty++; if (dUnit) eUnit++; if (dPrice) ePrice++;
      if (!dName && !dQty && !dUnit && !dPrice) unchanged++;
      if (o.convertedGrams) rules.add("so_tran_gam");
      if (String(r.unit || "").toLowerCase() === "bó") rules.add("so_tran_bo");
      if (meta.documentType === "hoa_don_tinh_tien") rules.add("tien_nghin_dong");
      if ((meta.columns || []).some((c) => /gọi hàng|goi hang/i.test(c))) rules.add("goi_hang");
    }
    return { documentType: meta.documentType, columns: meta.columns || [],
      customer: st.customer || meta.customer || "", numberRules: [...rules],
      rowsTotal: imgRows.length, rowsUnchanged: unchanged,
      editedName: eName, editedQty: eQty, editedUnit: eUnit, editedPrice: ePrice };
  }).filter(Boolean);
  const aiLearning = aiImages.length ? { images: aiImages } : null;
  closeMsgOrder();
  saveBulk(ops, `Đã lưu đơn ${mergedRows.length} món cho ${st.customer}, tổng ${money(total)}.`,
    { ...(aiMemory.length ? { aiMemory } : {}), ...(aiLearning ? { aiLearning } : {}) });
  syncCustomerCreditDays(st.customer, st.creditDays);
}
/* Đọc ảnh đặt hàng ngay trong trình duyệt (thư viện miễn phí, tải khi cần).
   Khách hay gửi bảng danh mục in sẵn ghi số viết tay, hoặc ảnh ghi chú
   điện thoại nền đen. Đọc một lượt rất dễ sót/nhầm số viết tay nên:
   - tiền xử lý nhiều bản (màu, tương phản, đen trắng, đảo màu nền đen),
     ảnh hai trang cắt trái/phải, ảnh dài cắt trên/dưới;
   - đọc hai kiểu bố cục (bảng và chữ rời) rồi ghép từ theo toạ độ;
   - chỉ lấy dòng có số lượng ở cột gọi hàng, bỏ cột tồn cuối ngày;
   - quét mực viết tay trong ô số lượng: có nét mà chưa đọc ra số thì
     vẫn đưa dòng lên tô vàng để người dùng nhập tay, không bỏ sót lặng;
   - mọi dòng chưa chắc đều cảnh báo, người dùng đối chiếu ảnh gốc,
     sửa và bấm Đã kiểm tra rồi mới lưu được. Không tự lưu đơn. */
let tesseractPromise = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractPromise) {
    tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error("không tải được bộ đọc ảnh"));
      script.onerror = () => { tesseractPromise = null; reject(new Error("kiểm tra kết nối mạng")); };
      document.head.appendChild(script);
    });
  }
  return tesseractPromise;
}
function ocrLoadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("ảnh không mở được")); };
    img.src = url;
  });
}
function ocrCanvas(img, crop, mode) {
  const sw = crop.w, sh = crop.h;
  const scale = Math.min(3, Math.max(1.6, 2200 / Math.max(sw, sh)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale); canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, crop.x, crop.y, sw, sh, 0, 0, canvas.width, canvas.height);
  if (mode === "color") return canvas;
  if (mode === "lines") {
    /* Xoá đường kẻ bảng dài: OCR tên hàng in sẵn tốt hơn hẳn khi không
       còn khung bảng, số viết tay vẫn giữ vì nét ngắn. */
    const data0 = ctx.getImageData(0, 0, canvas.width, canvas.height), px0 = data0.data;
    const gray0 = new Uint8Array(canvas.width * canvas.height);
    let sum0 = 0;
    for (let i = 0, j = 0; i < px0.length; i += 4, j++) { gray0[j] = 0.299 * px0[i] + 0.587 * px0[i + 1] + 0.114 * px0[i + 2]; sum0 += gray0[j]; }
    const dark0 = sum0 / gray0.length < 112;
    const ink0 = (x, y) => dark0 ? gray0[y * canvas.width + x] > 150 : gray0[y * canvas.width + x] < 165;
    const erase = new Uint8Array(gray0.length);
    for (let y = 0; y < canvas.height; y++) {
      let run = 0;
      for (let x = 0; x < canvas.width; x++) {
        run = ink0(x, y) ? run + 1 : 0;
        if (run > canvas.width * 0.18) for (let xx = x - run + 1; xx <= x; xx++) erase[y * canvas.width + xx] = 1;
      }
    }
    for (let x = 0; x < canvas.width; x++) {
      let run = 0;
      for (let y = 0; y < canvas.height; y++) {
        run = ink0(x, y) ? run + 1 : 0;
        if (run > canvas.height * 0.10) for (let yy = y - run + 1; yy <= y; yy++) erase[yy * canvas.width + x] = 1;
      }
    }
    for (let i = 0, j = 0; i < px0.length; i += 4, j++) {
      const g = erase[j] ? 255 : (dark0 ? 255 - gray0[j] : gray0[j]);
      px0[i] = px0[i + 1] = px0[i + 2] = g; px0[i + 3] = 255;
    }
    ctx.putImageData(data0, 0, 0);
    return canvas;
  }
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 16) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const darkBg = sum / (px.length / 16) < 112;
  for (let i = 0; i < px.length; i += 4) {
    let g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    if (darkBg) g = 255 - g;
    if (mode === "threshold") g = g > 168 ? 255 : 0;
    else g = Math.max(0, Math.min(255, (g - 128) * 1.55 + 128));
    px[i] = px[i + 1] = px[i + 2] = g; px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}
function ocrCrops(w, h) {
  /* Ảnh hai trang phải đọc từng trang riêng: gộp cả ảnh sẽ trộn hai
     trang cùng hàng, số thứ tự trang phải thành số lượng trang trái. */
  if (w / h > 1.12) {
    const half = Math.round(w * 0.54);
    return [{ x: 0, y: 0, w: half, h, label: "trang trái" },
            { x: w - half, y: 0, w: half, h, label: "trang phải" }];
  }
  if (h / w > 1.65 && w < 700) {
    const half = Math.round(h * 0.55);
    return [{ x: 0, y: 0, w, h: half, label: "nửa trên" },
            { x: 0, y: h - half, w, h: half, label: "nửa dưới" }];
  }
  return [{ x: 0, y: 0, w, h, label: "toàn ảnh" }];
}
function ocrQtyToken(raw) {
  let t = String(raw || "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, "")
    .replace(/[()[\]{}:;]+$/g, "").replace(/^[()[\]{}:;]+/g, "");
  if (!t) return null;
  /* Chữ viết tay hay bị đọc thành chữ cái: 1 -> l/I/|, 0 -> O. Chỉ sửa
     khi cả token trông như số để không biến tên rau thành số lượng. */
  if (!/^(\d+(?:[.,]\d+)?(?:\/\d+)?)(kg|ki|ky|g|gam|gram|lang|bo|qua|trai|hop|bi|thung|goi|cu|cay)?$/.test(t) &&
      /^[0-9loi|.,/]+(kg|ky|g|gam|gram|lang|bo|qua|trai|hop|bi|thung|goi|cu|cay)?$/.test(t))
    t = t.replace(/l|i|\|/g, "1").replace(/o/g, "0");
  const m = t.match(/^(\d+(?:[.,]\d+)?(?:\/\d+)?)(kg|ki|ky|g|gam|gram|lang|bo|qua|trai|hop|bi|thung|goi|cu|cay)?$/);
  if (!m) return null;
  let qty = msgQtyValue(m[1]);
  if (!(qty > 0)) return null;
  const u = m[2] || "";
  const warnings = [];
  let unit = "kg";
  if (["g", "gam", "gram"].includes(u)) qty /= 1000;
  else if (u === "lang") qty /= 10;
  else if (u && !["kg", "ki", "ky"].includes(u))
    unit = { bo: "bó", qua: "quả", trai: "trái", hop: "hộp", bi: "bì", thung: "thùng", goi: "gói", cu: "củ", cay: "cây" }[u] || u;
  else if (!u && Number.isInteger(qty) && qty >= 50 && qty <= 2000) {
    /* Bảng ghi chú hay ghi 100, 200, 300, 500 nghĩa là gram. Hiểu thành
       kg sẽ sai gấp nghìn lần nên đổi sang kg và bắt kiểm tra. */
    warnings.push(`${qty}g = ${String(qty / 1000).replace(".", ",")}kg · kiểm tra lại`);
    qty /= 1000;
  }
  return { qty: Math.round(qty * 1000) / 1000, unit, raw: String(raw).trim(), warnings };
}
function ocrMergeWords(all) {
  const merged = [];
  for (const w of all) {
    const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2;
    const hit = merged.find((m) => {
      const mx = (m.x0 + m.x1) / 2, my = (m.y0 + m.y1) / 2;
      return Math.abs(cx - mx) < Math.max(w.x1 - w.x0, m.x1 - m.x0) * 0.65 &&
             Math.abs(cy - my) < Math.max(w.y1 - w.y0, m.y1 - m.y0) * 0.8;
    });
    if (!hit) { merged.push({ ...w, alternatives: [w.text], votes: 1 }); continue; }
    hit.votes = (hit.votes || 1) + 1;
    if (!hit.alternatives.includes(w.text)) hit.alternatives.push(w.text);
    if (w.confidence > hit.confidence) Object.assign(hit, w, { alternatives: hit.alternatives, votes: hit.votes });
  }
  /* Từ rác chỉ xuất hiện một lượt và độ tin thấp là nguồn dòng sai;
     giữ từ được nhiều lượt đồng ý, từ tin cậy cao, hoặc token số lượng. */
  return merged.filter((w) => (w.votes || 1) >= 2 || w.confidence >= 56 ||
    (ocrQtyToken(w.text) && w.confidence >= 32));
}
function ocrInkRatio(gray, W, H, darkBg, x0, x1, y0, y1) {
  const xa = Math.max(0, Math.floor(x0 * W)), xb = Math.min(W - 1, Math.ceil(x1 * W));
  const ya = Math.max(0, Math.floor(y0 * H)), yb = Math.min(H - 1, Math.ceil(y1 * H));
  if (xb <= xa || yb <= ya) return 0;
  const ink = (x, y) => darkBg ? gray[y * W + x] > 150 : gray[y * W + x] < 150;
  /* Bỏ đường kẻ bảng: hàng/cột gần như toàn mực là đường kẻ, không phải chữ. */
  const badRow = new Set(), badCol = new Set();
  for (let y = ya; y <= yb; y++) { let n = 0; for (let x = xa; x <= xb; x += 2) if (ink(x, y)) n++; if (n > (xb - xa) / 2 * 0.82) badRow.add(y); }
  for (let x = xa; x <= xb; x++) { let n = 0; for (let y = ya; y <= yb; y += 2) if (ink(x, y)) n++; if (n > (yb - ya) / 2 * 0.82) badCol.add(x); }
  let n = 0, total = 0;
  for (let y = ya; y <= yb; y++) {
    if (badRow.has(y)) continue;
    for (let x = xa; x <= xb; x++) {
      if (badCol.has(x)) continue;
      total++; if (ink(x, y)) n++;
    }
  }
  return total ? n / total : 0;
}

/* ===== Đọc bảng đặt hàng theo ô (sửa triệt để lệch dòng) =====
   Nguyên tắc: chỉ dòng có nét số lượng trong cột gọi hàng mới hiện;
   nét viết tay gán cho dòng chứa đỉnh nét (số hay viết tràn xuống dòng
   dưới); tên in sẵn đọc theo từng ô và đối chiếu danh mục nhưng không
   tự đổi thành biến thể khác; số viết tay đọc bằng nhiều nguồn độc lập
   (Tesseract, mô hình OCR Latin PP-OCRv5 chạy ngay trong trình duyệt,
   bộ nhận diện chữ số riêng và hình dạng nét) — nguồn không thống nhất
   thì tô vàng kèm các khả năng, không chốt xanh số đoán. */
const OCR_DIGIT_WEIGHTS = {"W1": {"s": 0.028377570505217303, "d": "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", "shape": [196, 128]}, "b1": {"s": 0.006296750128738524, "d": "CSlBEXUFNQwBHRA2f0QJGw4RQxku9ljtARr2CjhaHVIu6hcv8ykDOiX9CAURGRpaDVIfEQwV/0/+KgsyMgr0DhdI8H/4FTELHf8jSA4QFTAL+kxVEDL6P1RP//37NfkDN+cMFyJODFM08AYI3BAiD/4VAx3NDvsjB+zyCkQ7D1c=", "shape": [128]}, "W2": {"s": 0.014218076946228508, "d": "qcPOOxE7uNgQLdYpwuMMMSu+8Ojr5QAABf8A9ggM9NP9DecFHuYj8fQjHxuyBSnTyP7urzEb6An/6RD5wB86NhIwtPyhAR/7Ah7IChK1Ica/IAroDw3a/zP75jEYAAsGgxbt8hzdJBbPx8QTAvcHRiUc9cbG8O0FFTwP7hzzNfvCmRzzius7ILxHvRzhAAQr4ibQy8EiD/UWG6MH6eUZ/xHK6bQfE0La/AQu4iMLu8za/xQP5AbVvy7dzCkRCtBH5RdKpRMA1r8KPhTdIsEPM6/UEWXJSds4B+TQvQnt7foWAwTyAvzyAsPe6mRAwCDsoAHVTsk2qvXRORoPybjRDjD86dvIJr34KhnaJPAQtUVVw/rEyxYZAwnb8gUo/vry3RIpSxn8B/UbLoy0vCP3Cw32yAkO9g7dywzsEAADFPrx/wEBCRMV7Q////QeDgEx2BXH/SkRDtEB6CzlCdPtBxLwENUAGychAx4Mz0PEJUrb4Qa74QLuHSj7AwK7VfnFMdTFRdQMJQYYzNsINeHt7P0uOAHe+d5GyurfFvD6uTQhCfwF7A8HE+QIrRQG0YcF7DvpRgKkItiv5QgG+c0b6joYyLcE/0IFyAfLIxz3GtDI6BsGFMzbQhwQlAy/Mfn0/LoPHYEW6yITCpwvuyQQKcL2t0gQ3w3s6AAbtB0hJyQruQO9uSPVH/r5Jb8T2iwH9NMe1YwdAEUtEQX6Hu4WDdka7fHpJgjh//QO8gjvDv8sBR0LxhIeuA/YFCH+tgEZGusIr+z877kiJ+fUMvoZBiAKpRApshWrBwfHwSUWDrwSEfmxBt5I/AcI3SDYOvwSTcoAFezFPPQZ1fqxJwYm/7Isve08AC78/AXOASQRreGLQNHA4yMxym/I6QXCDuoavCUpGpglshTGGhMTBsvjEQwexg8TERUZEfcJytYSTzHI9Pb93KgC6yI94+fxHPOy+/D3EskeMbIV9PYWC/0n7PgCDgFC8SYPxOuzEPIF7+T9AhkHIAUW/ygQLRLTpeAA4R2+Lw8qAqLBEgQMICb7LAIIA8j+wTsyC+LdGho2ufAQ1tG8Bx4n2Q0b6AYKDTPZEgqrCwPpEA70DAT7GgG/Dirt9tMFMB3UnQ3U2kDeszXaM4olzLtA75wzwjrXuhIx1xL25h0WDBep4Qbw6g7hNAEO5tLvAb8cHgrIOCDOJdcvGN2fBwjcxT0JOe790vkZJdojtqwd2x7qw9wEuEEZGwHzJI8S3Sbj+ifJHwwWtOkALwkX3ekI7s4N9gLvDPAXTQo3Db7QvzPA3/EiKPcap7Md6QkmILYB/vQe2ewZAvQX5gngA9kWCiPwwLg+RFmUzr0n9dEp2i4W3+bkFMsa8gca3A/8CzYkyqrxMD+v+hf14Pnu+fAT3RwiqRZQRe3kARHmj8jixhcRF+vgMQsMq/cfjh7HQP7r5w/p3+EmLAzc5wv76wPvELUUDhDWAAb/AA6p7zsVCyUFpAz7FB0B5M65/+9sBPbtzSKQLTzo07JCFke38uasKAwe5QMDExbj+QyXI8IX+hoS9hIL/dkENOMeEgsf1PHo7gvZPe8v6ePpMyEd3/AGzvHpFRAGmxkq8ipF5ffO+tr7EAYC/hKjI/b9DuIjAMC6IDMoyuoNDhclHfC4/gHs/RmRuyT4H//xBRsJ9AAY0fWMNw0hEd4NKRDyIS/k0yfY+AHfCAv1DA8=", "shape": [128, 10]}, "b2": {"s": 0.004256712170097772, "d": "HIHF+Szj+ap9NQ==", "shape": [10]}};
const OCR_PADDLE_DICT = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z", "À", "Á", "Â", "Ã", "Ä", "Å", "Æ", "Ç", "È", "É", "Ê", "Ë", "Ì", "Í", "Î", "Ï", "Ð", "Ñ", "Ò", "Ó", "Ô", "Õ", "Ö", "×", "Ø", "Ù", "Ú", "Û", "Ü", "Ý", "Þ", "ß", "à", "á", "â", "ã", "ä", "å", "æ", "ç", "è", "é", "ê", "ë", "ì", "í", "î", "ï", "ð", "ñ", "ò", "ó", "ô", "õ", "ö", "÷", "ø", "ù", "ú", "û", "ü", "ý", "þ", "ÿ", "Ā", "ā", "Ă", "ă", "Ą", "ą", "Ć", "ć", "Ĉ", "ĉ", "Ċ", "ċ", "Č", "č", "Ď", "ď", "Đ", "đ", "Ē", "ē", "Ĕ", "ĕ", "Ė", "ė", "Ę", "ę", "Ě", "ě", "Ĝ", "ĝ", "Ğ", "ğ", "Ġ", "ġ", "Ģ", "ģ", "Ĥ", "ĥ", "Ħ", "ħ", "Ĩ", "ĩ", "Ī", "ī", "Ĭ", "ĭ", "Į", "į", "İ", "ı", "Ĳ", "ĳ", "Ĵ", "ĵ", "Ķ", "ķ", "ĸ", "Ĺ", "ĺ", "Ļ", "ļ", "Ľ", "ľ", "Ŀ", "ŀ", "Ł", "ł", "Ń", "ń", "Ņ", "ņ", "Ň", "ň", "ŉ", "Ŋ", "ŋ", "Ō", "ō", "Ŏ", "ŏ", "Ő", "ő", "Œ", "œ", "Ŕ", "ŕ", "Ŗ", "ŗ", "Ř", "ř", "Ś", "ś", "Ŝ", "ŝ", "Ş", "ş", "Š", "š", "Ţ", "ţ", "Ť", "ť", "Ŧ", "ŧ", "Ũ", "ũ", "Ū", "ū", "Ŭ", "ŭ", "Ů", "ů", "Ű", "ű", "Ų", "ų", "Ŵ", "ŵ", "Ŷ", "ŷ", "Ÿ", "Ź", "ź", "Ż", "ż", "Ž", "ž", "ſ", "ƀ", "Ɓ", "Ƃ", "ƃ", "Ƅ", "ƅ", "Ɔ", "Ƈ", "ƈ", "Ɖ", "Ɗ", "Ƌ", "ƌ", "ƍ", "Ǝ", "Ə", "Ɛ", "Ƒ", "ƒ", "Ɠ", "Ɣ", "ƕ", "Ɩ", "Ɨ", "Ƙ", "ƙ", "ƚ", "ƛ", "Ɯ", "Ɲ", "ƞ", "Ɵ", "Ơ", "ơ", "Ƣ", "ƣ", "Ƥ", "ƥ", "Ʀ", "Ƨ", "ƨ", "Ʃ", "ƪ", "ƫ", "Ƭ", "ƭ", "Ʈ", "Ư", "ư", "Ʊ", "Ʋ", "Ƴ", "ƴ", "Ƶ", "ƶ", "Ʒ", "Ƹ", "ƹ", "ƺ", "ƻ", "Ƽ", "ƽ", "ƾ", "ƿ", "ǀ", "ǁ", "ǂ", "ǃ", "Ǆ", "ǅ", "ǆ", "Ǉ", "ǈ", "ǉ", "Ǌ", "ǋ", "ǌ", "Ǎ", "ǎ", "Ǐ", "ǐ", "Ǒ", "ǒ", "Ǔ", "ǔ", "Ǖ", "ǖ", "Ǘ", "ǘ", "Ǚ", "ǚ", "Ǜ", "ǜ", "ǝ", "Ǟ", "ǟ", "Ǡ", "ǡ", "Ǣ", "ǣ", "Ǥ", "ǥ", "Ǧ", "ǧ", "Ǩ", "ǩ", "Ǫ", "ǫ", "Ǭ", "ǭ", "Ǯ", "ǯ", "ǰ", "Ǳ", "ǲ", "ǳ", "Ǵ", "ǵ", "Ƕ", "Ƿ", "Ǹ", "ǹ", "Ǻ", "ǻ", "Ǽ", "ǽ", "Ǿ", "ǿ", "Ȁ", "ȁ", "Ȃ", "ȃ", "Ȅ", "ȅ", "Ȇ", "ȇ", "Ȉ", "ȉ", "Ȋ", "ȋ", "Ȍ", "ȍ", "Ȏ", "ȏ", "Ȑ", "ȑ", "Ȓ", "ȓ", "Ȕ", "ȕ", "Ȗ", "ȗ", "Ș", "ș", "Ț", "ț", "Ȝ", "ȝ", "Ȟ", "ȟ", "Ƞ", "ȡ", "Ȣ", "ȣ", "Ȥ", "ȥ", "Ȧ", "ȧ", "Ȩ", "ȩ", "Ȫ", "ȫ", "Ȭ", "ȭ", "Ȯ", "ȯ", "Ȱ", "ȱ", "Ȳ", "ȳ", "ȴ", "ȵ", "ȶ", "ȷ", "ȸ", "ȹ", "Ⱥ", "Ȼ", "ȼ", "Ƚ", "Ⱦ", "ȿ", "ɀ", "Ɂ", "ɂ", "Ƀ", "Ʉ", "Ʌ", "Ɇ", "ɇ", "Ɉ", "ɉ", "Ɋ", "ɋ", "Ɍ", "ɍ", "Ɏ", "ɏ", "!", "\"", "#", "$", "%", "&", "'", "(", ")", "*", "+", ",", "-", ".", "/", ":", ";", "<", "=", ">", "?", "@", "[", "\\", "]", "_", "`", "{", "|", "}", "^", "~", "©", "®", "℉", "№", "Ω", "℮", "™", "∆", "✓", "✔", "✗", "✘", "✕", "☑", "☒", "●", "▪", "▫", "◼", "▶", "◀", "⬆", "¤", "¦", "§", "¨", "ª", "«", "¬", "¯", "°", "²", "³", "´", "µ", "¶", "¸", "¹", "º", "»", "¼", "½", "¾", "¿", "×", "‐", "‑", "‒", "—", "―", "‖", "‗", "‘", "’", "‚", "‛", "“", "”", "„", "‟", "†", "‡", "‣", "․", "…", "‧", "‰", "‴", "‵", "‶", "‷", "‸", "‹", "›", "※", "‼", "‽", "‾", "−", "₤", "₡", "₹", "₽", "₴", "₿", "¢", "€", "£", "¥", "Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ", "Ⅺ", "Ⅻ", "ⅰ", "ⅱ", "ⅲ", "ⅳ", "ⅴ", "ⅵ", "ⅶ", "ⅷ", "ⅸ", "ⅹ", "ⅺ", "ⅻ", "➀", "➁", "➂", "➃", "➄", "➅", "➆", "➇", "➈", "➉", "➊", "➋", "➌", "➍", "➎", "➏", "➐", "➑", "➒", "➓", "❶", "❷", "❸", "❹", "❺", "❻", "❼", "❽", "❾", "❿", "①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "↑", "→", "↓", "↕", "←", "↔", "⇒", "⇐", "⇔", "∀", "∃", "∄", "∴", "∵", "∝", "∞", "∩", "∪", "∂", "∫", "∬", "∭", "∮", "∯", "∰", "∑", "∏", "√", "∛", "∜", "∱", "∲", "∳", "∶", "∷", "∼", "∖", "∗", "≈", "≠", "≡", "≤", "≥", "⊂", "⊃", "⊥", "⊾", "⊿", "□", "∥", "∋", "ƒ", "′", "″", "À", "Á", "Â", "Ã", "Ä", "Å", "Æ", "Ç", "È", "É", "Ê", "Ë", "Ì", "Í", "Î", "Ï", "Ð", "Ñ", "Ò", "Ó", "Ô", "Õ", "Ö", "Ø", "Ù", "Ú", "Û", "Ü", "Ý", "Þ", "à", "á", "â", "ã", "ä", "å", "æ", "ç", "è", "é", "ê", "ë", "ì", "í", "î", "ï", "ð", "ñ", "ò", "ó", "ô", "õ", "ö", "ø", "ù", "ú", "û", "ü", "ý", "þ", "ÿ", "Α", "Β", "Γ", "Δ", "Ε", "Ζ", "Η", "Θ", "Ι", "Κ", "Λ", "Μ", "Ν", "Ξ", "Ο", "Π", "Ρ", "Σ", "Τ", "Υ", "Φ", "Χ", "Ψ", "Ω", "α", "β", "γ", "δ", "ε", "ζ", "η", "θ", "ι", "κ", "λ", "μ", "ν", "ξ", "ο", "π", "ρ", "σ", "ς", "τ", "υ", "φ", "χ", "ψ", "ω", "Å", "ℏ", "⌀", "⍺", "⍵", "𝑢", "𝜓", "०", "‥", "︽", "﹥", "•", "÷", "∕", "∙", "⋅", "·", "±", "∓", "∟", "∠", "∡", "∢", "℧", "☺"];
let ocrDigitModel = null;
function ocrDigitLoad() {
  if (ocrDigitModel) return ocrDigitModel;
  const dec = (o) => {
    const bin = atob(o.d), arr = new Float32Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = (bin.charCodeAt(i) > 127 ? bin.charCodeAt(i) - 256 : bin.charCodeAt(i)) * o.s;
    return arr;
  };
  ocrDigitModel = { W1: dec(OCR_DIGIT_WEIGHTS.W1), b1: dec(OCR_DIGIT_WEIGHTS.b1),
    W2: dec(OCR_DIGIT_WEIGHTS.W2), b2: dec(OCR_DIGIT_WEIGHTS.b2) };
  return ocrDigitModel;
}
function ocrDigitClassify(mask, W, comp) {
  const w = comp.x1 - comp.x0 + 1, h = comp.y1 - comp.y0 + 1;
  if (w < 2 || h < 2) return [];
  const scale = Math.min(11 / w, 11 / h);
  const nw = Math.max(1, Math.round(w * scale)), nh = Math.max(1, Math.round(h * scale));
  const input = new Float32Array(196);
  const ox = Math.floor((14 - nw) / 2), oy = Math.floor((14 - nh) / 2);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx = comp.x0 + Math.min(w - 1, Math.floor((x + 0.5) * w / nw));
    const sy = comp.y0 + Math.min(h - 1, Math.floor((y + 0.5) * h / nh));
    input[(oy + y) * 14 + ox + x] = mask[sy * W + sx] ? 1 : 0;
  }
  const m = ocrDigitLoad(), hidden = new Float32Array(128), out = new Float32Array(10);
  for (let j = 0; j < 128; j++) {
    let s = m.b1[j];
    for (let i = 0; i < 196; i++) if (input[i]) s += input[i] * m.W1[i * 128 + j];
    hidden[j] = Math.max(0, s);
  }
  let mx = -1e9;
  for (let k = 0; k < 10; k++) {
    let s = m.b2[k];
    for (let j = 0; j < 128; j++) s += hidden[j] * m.W2[j * 10 + k];
    out[k] = s; if (s > mx) mx = s;
  }
  let sum = 0; const p = [...out].map((v) => { const e = Math.exp(v - mx); sum += e; return e; });
  return p.map((v, d) => ({ d, p: v / sum })).sort((a, b) => b.p - a.p);
}
let ocrPaddlePromise = null;
function ocrLoadPaddle() {
  if (ocrPaddlePromise) return ocrPaddlePromise;
  ocrPaddlePromise = (async () => {
    if (!window.ort) await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/ort.wasm.min.js";
      s.onload = resolve; s.onerror = () => reject(new Error("không tải được bộ đọc chữ viết tay"));
      document.head.appendChild(s);
    });
    window.ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.2/dist/";
    window.ort.env.wasm.numThreads = 1;
    const session = await window.ort.InferenceSession.create(
      "https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx/resolve/main/inference.onnx",
      { executionProviders: ["wasm"] });
    return session;
  })().catch((e) => { ocrPaddlePromise = null; throw e; });
  return ocrPaddlePromise;
}
async function ocrPaddleRecognize(canvas) {
  const session = await ocrLoadPaddle();
  const h = 48, w = Math.max(32, Math.min(960, Math.round(canvas.width * h / canvas.height)));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(canvas, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data, data = new Float32Array(3 * w * h);
  for (let i = 0; i < w * h; i++) for (let ch = 0; ch < 3; ch++)
    data[ch * w * h + i] = (px[i * 4 + (2 - ch)] / 255 - 0.5) / 0.5;
  const input = new window.ort.Tensor("float32", data, [1, 3, h, w]);
  const out = await session.run({ [session.inputNames[0]]: input });
  const o = out[session.outputNames[0]], seq = o.dims[1], classes = o.dims[2];
  let text = "", prev = -1; const scores = [];
  for (let t = 0; t < seq; t++) {
    let best = 0, bv = -1e9;
    for (let k = 0; k < classes; k++) { const v = o.data[t * classes + k]; if (v > bv) { bv = v; best = k; } }
    if (best !== 0 && best !== prev) {
      text += best <= OCR_PADDLE_DICT.length ? OCR_PADDLE_DICT[best - 1] : " ";
      scores.push(bv);
    }
    prev = best;
  }
  return { text: text.trim(), score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0 };
}
function ocrPeaks(proj, th, minDist) {
  const groups = []; let s = -1, p = -1;
  for (let i = 0; i < proj.length; i++) {
    if (proj[i] > th) { if (s < 0) s = i; p = i; }
    else if (s >= 0 && i - p > 3) { groups.push(Math.round((s + p) / 2)); s = -1; }
  }
  if (s >= 0) groups.push(Math.round((s + p) / 2));
  const out = [];
  for (const g of groups) {
    if (!out.length || g - out[out.length - 1] >= minDist) out.push(g);
    else if (proj[g] > proj[out[out.length - 1]]) out[out.length - 1] = g;
  }
  return out;
}
function ocrRegularLines(lines, H) {
  const diffs = [];
  for (let i = 1; i < lines.length; i++) { const d = lines[i] - lines[i - 1]; if (d > H * 0.012 && d < H * 0.085) diffs.push(d); }
  if (lines.length < 6 || diffs.length < 4) return lines;
  diffs.sort((a, b) => a - b);
  const med = diffs[Math.floor(diffs.length / 2)];
  let best = null;
  for (const a of lines) {
    let score = 0;
    for (const x of lines) {
      const r = ((x - a) % med + med * 1.5) % med - med / 2;
      if (Math.abs(r) < med * 0.24) score++;
    }
    if (!best || score > best.score) best = { score, a };
  }
  /* Khớp đường thẳng y = a + b*i để nhịp dòng không trôi ở cuối trang */
  const pts = [];
  for (const x of lines) {
    const i = Math.round((x - best.a) / med);
    if (Math.abs(x - (best.a + i * med)) < med * 0.3) pts.push([i, x]);
  }
  let a0 = best.a, b0 = med;
  if (pts.length >= 4) {
    const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0);
    const sxx = pts.reduce((s, p) => s + p[0] * p[0], 0), sxy = pts.reduce((s, p) => s + p[0] * p[1], 0);
    const den = n * sxx - sx * sx;
    if (den) { b0 = (n * sxy - sx * sy) / den; a0 = (sy - b0 * sx) / n; }
  }
  if (!(b0 > H * 0.012 && b0 < H * 0.085)) { a0 = best.a; b0 = med; }
  const out = [];
  let i = Math.floor((-a0) / b0);
  for (; a0 + i * b0 < H + b0 * 0.45; i++) {
    const y = Math.round(a0 + i * b0);
    if (y >= -2) out.push(y);
  }
  return out;
}
function ocrInkMask(grayInfo, hLines, vLines) {
  const { gray, W, H, darkBg } = grayInfo;
  const ink = new Uint8Array(W * H);
  if (darkBg) {
    for (let i = 0; i < gray.length; i++) ink[i] = gray[i] > 90 ? 1 : 0;
  } else {
    /* Ngưỡng theo nền cục bộ: ảnh chụp giấy có bóng, loá nhựa vẫn tách nét */
    const r = 18, ii = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) { row += gray[y * W + x]; ii[(y + 1) * (W + 1) + x + 1] = ii[y * (W + 1) + x + 1] + row; }
    }
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const bg = (ii[y1 * (W + 1) + x1] - ii[y0 * (W + 1) + x1] - ii[y1 * (W + 1) + x0] + ii[y0 * (W + 1) + x0]) / ((y1 - y0) * (x1 - x0));
        ink[y * W + x] = gray[y * W + x] < bg - 32 ? 1 : 0;
      }
    }
  }
  const erase = new Uint8Array(W * H);
  for (const y of hLines) for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 2); yy++)
    for (let x = 0; x < W; x++) erase[yy * W + x] = 1;
  for (const x of vLines) for (let xx = Math.max(0, x - 2); xx <= Math.min(W - 1, x + 2); xx++)
    for (let y = 0; y < H; y++) erase[y * W + xx] = 1;
  /* Xoá đoạn kẻ dài còn sót do đường kẻ nghiêng */
  for (let y = 0; y < H; y++) {
    let run = 0;
    for (let x = 0; x < W; x++) {
      run = ink[y * W + x] ? run + 1 : 0;
      if (run > Math.max(36, W * 0.12)) for (let xx = x - run + 1; xx <= x; xx++) erase[y * W + xx] = 1;
    }
  }
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y < H; y++) {
      run = ink[y * W + x] ? run + 1 : 0;
      if (run > Math.max(28, H * 0.055)) for (let yy = y - run + 1; yy <= y; yy++) erase[yy * W + x] = 1;
    }
  }
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = ink[i] && !erase[i] ? 1 : 0;
  return mask;
}
function ocrComponents(mask, W, H, x0, x1) {
  const seen = new Uint8Array(W * H), out = [];
  for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) {
    if (!mask[y * W + x] || seen[y * W + x]) continue;
    const stack = [[y, x]]; seen[y * W + x] = 1;
    let minX = x, maxX = x, minY = y, maxY = y, area = 0;
    const pts = [];
    while (stack.length) {
      const [cy, cx] = stack.pop(); area++; pts.push(cy * W + cx);
      if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny = cy + dy, nx = cx + dx;
        if (ny < 0 || ny >= H || nx < x0 || nx >= x1 || seen[ny * W + nx] || !mask[ny * W + nx]) continue;
        seen[ny * W + nx] = 1; stack.push([ny, nx]);
      }
    }
    out.push({ x0: minX, x1: maxX, y0: minY, y1: maxY, area, pts });
  }
  return out;
}
function ocrQtyTextCandidates(text, weight, context) {
  const out = [];
  const raw = String(text || "").trim();
  if (!raw) return out;
  let t = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, "");
  let unit = "";
  /* Chữ kg viết tay hay bị đọc thành by/bg/bq (k thành b, g thành y/q):
     đuôi chữ như vậy là kg, không phải bó. Ngược lại bo/be/ba sau số
     thường là bó bị đọc sai dấu. */
  const kgLike = /(?:kg|ky|ki|by|bg|bq|kq|ay|ag|ly|lg)$/.test(t) && /[0-9ail|]/.test(t.slice(0, -2));
  const bunchLike = /(?:bo|be|ba)$/.test(t) && /[0-9ail|]/.test(t.slice(0, -2));
  const um = t.match(/(kg|ky|ki|by|bg|bq|kq|ay|ag|ly|lg|gam|gram|bo|be|ba|qua|trai|hop|bi|thung|goi|g)$/);
  if (um) { unit = kgLike ? "kg" : bunchLike ? "bo" : um[1]; t = t.slice(0, -um[1].length); }
  /* Chữ số viết tay hay bị đọc thành chữ cái gần hình dạng */
  const mapped = t.replace(/[@oec]/g, "0").replace(/s/g, "5").replace(/[ail|!\/]/g, "1")
    .replace(/z/g, "2").replace(/[gq]/g, "9").replace(/b/g, "6");
  const seqs = mapped.match(/\d+(?:[.,]\d+)?/g) || [];
  for (const seq of seqs) {
    const add = (qty, w, note) => {
      if (!(qty > 0) || qty > 5000) return;
      /* Số suy từ chữ cái đọc sai (Phe3, 16eir, 4boy) kém tin hơn hẳn
         số đọc thẳng; hạ trọng số để không thắng ứng viên đúng. */
      if (/[dfhjkmnprtuvwx y]/.test(t.replace(/\s/g, ""))) w *= 0.45;
      let q = qty, u = "kg"; const warnings = [];
      if (["g", "gam", "gram"].includes(unit)) q /= 1000;
      else if (unit && !["kg", "ky", "ki", "by", "bg", "bq", "kq", "ay", "ag", "ly", "lg"].includes(unit))
        u = { bo: "bó", be: "bó", ba: "bó", qua: "quả", trai: "trái", hop: "hộp", bi: "bì", thung: "thùng", goi: "gói" }[unit] || unit;
      else if (!unit && !(context && context.printedUnit && context.printedUnit !== "kg") && Number.isInteger(q) && q >= 50 && q <= 2000 && q % 50 === 0) {
        warnings.push(`${q}g = ${String(q / 1000).replace(".", ",")}kg · kiểm tra lại`);
        q /= 1000;
      }
      out.push({ qty: Math.round(q * 1000) / 1000, unit: u, weight: w, raw, warnings, note: note || "" });
    };
    if (/[.,]/.test(seq)) add(msgQtyValue(seq), weight);
    else {
      const n = Number(seq);
      const comps = context ? context.digitComps || 0 : 0;
      /* Cụm nét có 3 thành phần thường là số thập phân (0,5 / 1,5):
         OCR đọc mất dấu phẩy thành 15/12 thì ưu tiên cách hiểu thập phân,
         không chốt 15kg hay 12kg. Cụm một nét mà OCR đọc 203 (dính số
         dòng dưới) thì ưu tiên chữ số đầu. */
      const wide = context && context.widthRatio > 2.3 && context.digitComps === 1 && !context.descender && !/[ykg]/.test(t.replace(/^[^a-z]*/, "").slice(1));
      if (!unit && /^[1-9]00$/.test(seq) && !(context && context.printedUnit && context.printedUnit !== "kg")) {
        /* Số trần 100/200/300/500 ở cột gọi hàng là gram. Phải xét trước
           quy tắc "dính số dòng dưới", nếu không 100 thành 1kg. */
        add(n, weight * 1.25, "số gram trần");
        if (seq === "300") add(0.1, weight * 0.72, "1 bị đọc thành 3");
        add(Number(seq[0]), weight * 0.28, "có thể chỉ là chữ số đầu");
      } else if (/^16[0o]?$/.test(seq) && comps >= 1) {
        /* "1 bó" và "1kg" viết tay đều có thể bị đọc thành 16 / 160.
           Ưu tiên theo đơn vị danh mục và mặt hàng thường bán theo bó,
           nhưng luôn cảnh báo vì hai cách hiểu rất giống nhau. */
        const bunchLikely = !!(context && (context.catalogUnit === "bó" || context.bunchLikely));
        const kgLikely = !!(context && context.catalogUnit === "kg" && !context.bunchLikely);
        const warn = "Đơn vị chưa chắc kg hay bó · kiểm tra lại";
        if (context && context.printedUnit && context.printedUnit !== "kg")
          out.push({ qty: 1, unit: context.printedUnit, weight: weight * 1.2, raw, warnings: [warn], note: "đơn vị in sẵn" });
        out.push({ qty: 1, unit: "bó", weight: weight * (bunchLikely ? 1.35 : kgLikely ? 0.72 : 1.05), raw, warnings: [warn], note: "1 bó bị đọc thành 16" });
        out.push({ qty: 1, unit: "kg", weight: weight * (kgLikely ? 1.25 : bunchLikely ? 0.62 : 0.9), raw, warnings: [warn], note: "1kg bị đọc thành 16" });
        add(n, weight * 0.2);
      } else if (wide && /^[1235]$/.test(seq)) {
        /* Cụm nét rộng mà OCR chỉ đọc một chữ số: thường là 100/200/500 */
        add(seq === "3" ? 0.1 : Number(seq) / 10, weight * 1.3, "có thể là số gram");
        add(n, weight * 0.45);
      } else if (context && context.widthRatio > 1.9 && /^(41|11|71)$/.test(seq)) {
        add(1, weight * 1.2, "1kg bị đọc dính");
        add(n, weight * 0.4);
      } else if (seq === "4" && ["kg", "ky", "ki", "by", "bg", "bq", "kq", "ay", "ag", "ly", "lg"].includes(unit)) {
        /* "1kg" viết dính hay bị đọc thành 4ly: nét 1 và k nhập thành 4 */
        add(1, weight * 1.08, "1kg bị đọc thành 4ly");
        add(4, weight * 0.55);
      } else if (comps >= 2 && /^\d[235]$/.test(seq)) {
        add(Number(seq[0]) + Number(seq[1]) / 10, weight * 1.18, "dấu phẩy bị mờ");
        if (seq[0] === "1") add(Number(seq[1]) / 10, weight * 1.05, "0 bị đọc thành 1");
        add(n, weight * 0.32);
      } else if (comps >= 2 && /^[09]1[235]$/.test(seq)) {
        add(Number(seq[2]) / 10, weight * 1.2, "0 và dấu phẩy bị đọc sai");
        add(n, weight * 0.25);
      } else if (comps === 1 && /^\d0\d$/.test(seq) && !(context && context.widthRatio > 2)) {
        add(Number(seq[0]), weight * 1.15, "dính số dòng dưới");
        add(n, weight * 0.3);
      } else if (/^300$/.test(seq) && context && context.widthRatio > 2.3) {
        add(0.3, weight);
        add(0.1, weight * 0.82, "1 bị đọc thành 3");
      } else if (/^[1-9]\d00$/.test(seq)) {
        add(Number(seq[1]) / 10, weight * 1.1, "số gram bị đọc dính");
        add(n, weight * 0.25);
      } else add(n, comps >= 2 && seq.length === 1 && !unit ? weight * 0.45 : weight);
      /* Dấu phẩy thập phân hay bị đọc thành 1 hoặc mất hẳn: 015/105 = 0,5; 03 = 0,3; 15 = 1,5 */
      if (/^0\d$/.test(seq)) add(Number(seq[1]) / 10, weight * 0.92, "dấu phẩy bị mờ");
      if (/^01[235]$/.test(seq)) add(Number(seq[2]) / 10, weight * 0.95, "dấu phẩy bị đọc thành 1");
      if (/^10[235]$/.test(seq)) add(Number(seq[2]) / 10, weight * 0.9, "dấu phẩy bị đọc thành 1");
      if (seq === "10" && context && context.bunchLikely)
        out.push({ qty: 1, unit: "bó", weight: weight * 1.25, raw, warnings: ["Đơn vị chưa chắc kg hay bó · kiểm tra lại"], note: "1 bó bị đọc thành 10" });
      if (seq === "4" && !unit && comps <= 2) add(1, weight * 1.05, "1kg viết dính bị đọc thành 4");
      if (/^1[235]$/.test(seq) && comps < 3) add(1 + Number(seq[1]) / 10, weight * 0.72, "có thể là số thập phân");
      if (/^1[235]$/.test(seq)) add(Number(seq[1]) / 10, weight * (comps >= 2 ? 0.95 : 0.45), "0 bị đọc thành 1");
    }
  }
  return out;
}
function ocrCleanName(text) {
  let s = String(text || "").replace(/[|_[\]{}<>]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^[^a-zA-ZÀ-ỹ]+/, "").trim();
  s = s.replace(/^\d{1,3}[.)]?\s+/, "").replace(/\s+(kg|hộp|hop|bì|bi|bó|bo)$/i, "").trim();
  /* Số thứ tự bị cắt một phần có thể thành tiền tố chữ+số như L3, L26
     dính trước tên hàng; bỏ mọi token đầu có chứa chữ số. */
  while (/^[^\s]*\d[^\s]*\s+/.test(s) && s.split(" ").length > 1)
    s = s.replace(/^[^\s]*\d[^\s]*\s+/, "").trim();
  /* Loại dấu hiệu lạ, biểu tượng giao diện và số thứ tự lẫn vào tên:
     token không có chữ cái, hoặc một chữ cái kèm dấu gạch (Q—, O—). */
  const words = s.split(" ").filter((w) => (w === "3" || /[a-zA-ZÀ-ỹ]/.test(w)) &&
    !/^[a-zA-ZÀ-ỹ][-–—=~]+$/.test(w) && !/^\d{1,3}[.)]?$/.test(w) &&
    (!/\d/.test(w) || w === "3"));
  const dedup = [];
  for (const w of words) if (!dedup.length || msgNorm(dedup[dedup.length - 1]) !== msgNorm(w)) dedup.push(w);
  return dedup.join(" ");
}
async function ocrTableRows(passes, grayInfo, customer, sourceImage, img, crop, onProgress) {
  const { gray, W, H, darkBg } = grayInfo;
  const gridAt = (x, y) => darkBg ? gray[y * W + x] > 18 : gray[y * W + x] < 165;
  const rowProj = new Float32Array(H), colProj = new Float32Array(W);
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (gridAt(x, y)) n++; rowProj[y] = n / W; }
  for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (gridAt(x, y)) n++; colProj[x] = n / H; }
  const hLines = ocrRegularLines(ocrPeaks(rowProj, 0.2, 10), H);
  const vLines = ocrPeaks(colProj, 0.25, 10);
  if (hLines.length < 7 || vLines.length < 3) return null;
  const rowH = (hLines[hLines.length - 1] - hLines[0]) / Math.max(1, hLines.length - 1);
  if (!(rowH > H * 0.012 && rowH < H * 0.09)) return null;
  const allWords = passes.flatMap((words, pi) => words.map((w) => ({ ...w, pass: pi })));
  const norm = (w) => msgNorm(w.text);
  /* Xác định cột gọi hàng: tiêu đề GỌI HÀNG thắng; cột TỒN không bao giờ lấy.
     Không có tiêu đề thì dựa vào cột đơn vị in sẵn (kg/hộp/bì) hoặc vị trí số. */
  const goi = allWords.filter((w) => norm(w) === "goi").sort((a, b) => b.confidence - a.confidence)[0];
  const ton = allWords.filter((w) => norm(w) === "ton").sort((a, b) => b.confidence - a.confidence)[0];
  const unitWords = allWords.filter((w) => ["kg", "hop", "bi"].includes(norm(w)) && w.confidence > 45);
  let qtyLeft, nameRight, stockLeft = -1;
  if (goi) {
    qtyLeft = Math.max(0.4, goi.x0 - 0.012);
    stockLeft = ton && ton.x0 < goi.x0 ? ton.x0 - 0.012 : qtyLeft - 0.18;
    nameRight = stockLeft;
  } else if (unitWords.length >= 4) {
    const xs = unitWords.map((w) => (w.x0 + w.x1) / 2).sort((a, b) => a - b);
    const unitCx = xs[Math.floor(xs.length / 2)];
    qtyLeft = Math.min(0.72, unitCx + 0.055);
    nameRight = Math.max(0.3, unitCx - 0.055);
  } else {
    qtyLeft = 0.66; nameRight = 0.66;
  }
  if (!goi && darkBg) {
    /* Ảnh ghi chú: cột số lượng bắt đầu ở vạch dọc ngay trái các token số
       (500, 1kg, 1quả, 1bó). Lấy vạch đó làm mép trái để không cắt mất
       chữ số đầu khi đọc lại ô số lượng. */
    const qtyToks = allWords.filter((w) => w.confidence > 40 && w.x0 > 0.45 && w.y0 > 0.08 && ocrQtyToken(w.text));
    if (qtyToks.length >= 3) {
      const qxs = qtyToks.map((w) => w.x0).sort((a, b) => a - b);
      const qx = qxs[Math.floor(qxs.length * 0.25)];
      const bounds = vLines.map((x) => x / W).filter((x) => x > 0.45 && x < qx - 0.005).sort((a, b) => b - a);
      if (bounds.length) qtyLeft = Math.min(qtyLeft, bounds[0] + 0.004);
      else qtyLeft = Math.min(qtyLeft, Math.max(0.4, qx - 0.02));
      nameRight = Math.min(nameRight, qtyLeft);
    }
  }
  const qtyRightLine = vLines.map((x) => x / W).filter((x) => x > qtyLeft + 0.07).sort((a, b) => a - b)[0];
  const qtyRight = Math.min(0.985, qtyRightLine || 0.985);
  const mask = ocrInkMask(grayInfo, hLines, vLines);
  const comps = ocrComponents(mask, W, H, Math.floor(qtyLeft * W), Math.ceil(qtyRight * W))
    .filter((c) => c.area >= Math.max(5, W * H / 120000) &&
      (c.y1 - c.y0 > rowH * 0.16 || c.x1 - c.x0 > W * 0.012));
  /* Gộp mảnh nét bị đường kẻ cắt (chỉ khi chồng x và cách nhau vài điểm ảnh) */
  const merged = [];
  for (const c of comps.slice().sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const hit = merged.find((k) => Math.min(c.x1, k.x1) - Math.max(c.x0, k.x0) > 0 &&
      c.y0 - k.y1 < Math.max(3, H * 0.004) && k.y0 - c.y1 < Math.max(3, H * 0.004));
    if (hit) {
      hit.x0 = Math.min(hit.x0, c.x0); hit.x1 = Math.max(hit.x1, c.x1);
      hit.y0 = Math.min(hit.y0, c.y0); hit.y1 = Math.max(hit.y1, c.y1); hit.area += c.area;
      hit.pts = hit.pts.concat(c.pts || []);
      hit.parts.push(c);
    } else merged.push({ ...c, parts: [c] });
  }
  /* Gán cụm nét cho dòng theo lượng mực trong từng dải dòng. Hai số
     viết tay ở hai dòng kề nhau hay chạm nhau thành một cụm (1 bó Cải
     ngọt dính 1 bó Cải xanh, 1kg Xoài xanh dính 200 Gừng): cụm trải
     qua nhiều dải thì tách theo dải, đuôi nét tràn xuống dòng dưới
     chỉ là mảnh nhỏ nên bị loại, không thành món thừa ở dòng trống. */
  const clustersByRow = new Map();
  const pushCluster = (ri, c) => {
    if (!clustersByRow.has(ri)) clustersByRow.set(ri, []);
    clustersByRow.get(ri).push(c);
  };
  for (const c of merged) {
    if (c.y1 - c.y0 < rowH * 0.2 && c.area < W * rowH * 0.004) continue;
    if (!darkBg && c.y1 - c.y0 < rowH * 0.35) continue;
    const bands = [];
    for (let i = 0; i < hLines.length - 1; i++) {
      const by0 = Math.max(c.y0, hLines[i]), by1 = Math.min(c.y1, hLines[i + 1]);
      if (by1 < by0) continue;
      let ink = 0, bx0 = c.x1, bx1 = c.x0;
      for (const p of c.pts || []) {
        const py = Math.floor(p / W);
        if (py >= by0 && py <= by1) { ink++; const px = p - py * W; if (px < bx0) bx0 = px; if (px > bx1) bx1 = px; }
      }
      if (ink > 0) bands.push({ ri: i, ink, y0: by0, y1: by1, x0: bx0, x1: bx1 });
    }
    if (!bands.length) continue;
    const totalInk = bands.reduce((s, b) => s + b.ink, 0);
    const top = bands.slice().sort((a, b) => b.ink - a.ink)[0];
    const second = bands.slice().sort((a, b) => b.ink - a.ink)[1];
    /* Số viết tay thường nằm thấp trong ô nên phần mực lớn nhất có thể
       rơi sang dải dưới; cụm thường gán theo đỉnh nét như cũ. Chỉ tách
       khi cụm cao bất thường và hai dải đều có mực đáng kể, tức hai
       số của hai dòng dính nhau. */
    const split = !darkBg && bands.length > 1 && c.y1 - c.y0 > rowH * 1.55 &&
      second && second.ink / totalInk >= 0.3 && top.ink / totalInk < 0.72;
    if (!split) {
      const yy = c.y0 + 0.15 * (c.y1 - c.y0);
      let ri = top.ri;
      for (let i = 0; i < hLines.length - 1; i++) if (yy >= hLines[i] - 2 && yy < hLines[i + 1] - 2) { ri = i; break; }
      pushCluster(ri, c); continue;
    }
    for (const b of bands) {
      if (b.ink / totalInk < 0.2) continue; /* đuôi nét tràn */
      if (b.y1 - b.y0 < rowH * 0.45) continue;
      pushCluster(b.ri, { ...c, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, area: b.ink });
    }
  }
  /* Mảnh nét tràn xuống dòng trống ngay dưới (cùng vị trí x, thấp hơn hẳn
     dòng trên) không thành món thừa; số thật ở dòng dưới thường lệch x. */
  for (const ri of [...clustersByRow.keys()].sort((a, b) => a - b)) {
    const prev = clustersByRow.get(ri - 1), cur = clustersByRow.get(ri);
    if (!prev || !cur) continue;
    const prevH = Math.max(...prev.map((c) => c.y1 - c.y0));
    const curH = Math.max(...cur.map((c) => c.y1 - c.y0));
    const prevX = Math.min(...prev.map((c) => c.x0)), curX = Math.min(...cur.map((c) => c.x0));
    if (prevH > rowH * 0.7 && curH < rowH * 0.55 && Math.abs(curX - prevX) < W * 0.045)
      clustersByRow.delete(ri);
  }
  /* Số viết thấp tràn qua đường kẻ: cụm bắt đầu ở dòng trên đang trống
     thì thuộc dòng trên (1kg Xoài xanh bị gán sang dòng Gừng), không
     gộp với số của dòng dưới. */
  for (const ri of [...clustersByRow.keys()].sort((a, b) => a - b)) {
    if (ri <= 0 || clustersByRow.has(ri - 1)) continue;
    const cur = clustersByRow.get(ri);
    let upper = cur.filter((c) => c.y0 < hLines[ri] - rowH * 0.05);
    if (!upper.length && cur.length > 1) {
      const sorted = cur.slice().sort((a, b) => a.y0 - b.y0);
      let maxY1 = sorted[0].y1;
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].y0 > maxY1 - rowH * 0.2 && maxY1 < hLines[ri] + rowH * 0.45) { upper = sorted.slice(0, i); break; }
        maxY1 = Math.max(maxY1, sorted[i].y1);
      }
    }
    if (!upper.length || upper.length === cur.length && upper.every((c) => c.y1 > hLines[ri] + rowH * 0.6)) continue;
    clustersByRow.set(ri - 1, upper);
    const rest = cur.filter((c) => !upper.includes(c));
    if (rest.length) clustersByRow.set(ri, rest); else clustersByRow.delete(ri);
  }
  if (!clustersByRow.size) return null;
  const candidates = orderCandidates(customer);
  const nameScore = (name) => candidates.reduce((best, c) => Math.max(best, msgMatchScore(name, c.name)), 0);
  const rows = [];
  const rowIndexes = [...clustersByRow.keys()].sort((a, b) => a - b);
  for (const ri of rowIndexes) {
    const y0 = hLines[ri] / H, y1 = hLines[ri + 1] / H;
    const compsRow = clustersByRow.get(ri).slice().sort((a, b) => a.x0 - b.x0);
    /* Tên hàng: đọc theo từng lượt OCR trong đúng ô dòng, chọn ứng viên
       khớp danh mục nhất; không ghép từ của nhiều lượt thành tên rác. */
    let bestName = "", bestNameScore = -1, bestNameConf = 0;
    for (let pi = 0; pi < passes.length; pi++) {
      const ws = passes[pi].filter((w) => {
        const cy = (w.y0 + w.y1) / 2, cx = (w.x0 + w.x1) / 2;
        return cy >= y0 - 0.004 && cy < y1 + 0.004 && cx > 0.055 && cx < nameRight &&
          w.confidence > 35 && !/^\d{1,3}$/.test(w.text.trim()) &&
          !["kg", "hop", "bi", "stt", "ten", "hang", "ton", "cuoi", "goi", "ngay"].includes(norm(w));
      }).sort((a, b) => a.x0 - b.x0);
      if (!ws.length) continue;
      const name = ocrCleanName(ws.map((w) => w.text).join(" "));
      if (!name || name.length < 2) continue;
      const conf = ws.reduce((s, w) => s + w.confidence, 0) / ws.length;
      const penalty = (name.match(/[^a-zA-ZÀ-ỹ0-9 ]/g) || []).length * 6 +
        (/\d/.test(name) && !/\d\s*(màu|mau)/i.test(name) ? 12 : 0);
      const score = nameScore(name) * 100 + conf * 0.28 - (nameScore(name) >= 0.97 ? 0 : penalty);
      if (score > bestNameScore) { bestNameScore = score; bestName = name; bestNameConf = conf; }
    }
    /* Tên bị lẫn chữ cuối dòng trên (LA RAU MAU): bỏ token đầu nếu phần
       còn lại là tên hàng chuẩn mà cả cụm thì không. */
    if (bestName && bestName.includes(" ") && !OCR_KNOWN_NAMES.has(msgNorm(bestName))) {
      const rest = bestName.split(" ").slice(1).join(" ");
      if (OCR_KNOWN_NAMES.has(msgNorm(rest)) || candidates.some((c) => msgNorm(c.name) === msgNorm(rest)))
        bestName = rest;
    }
    /* Đơn vị in sẵn trong dòng (kg/hộp/bì) */
    const printedUnitWord = allWords.filter((w) => {
      const cy = (w.y0 + w.y1) / 2, cx = (w.x0 + w.x1) / 2;
      return cy >= y0 - 0.004 && cy < y1 + 0.004 && cx >= nameRight && cx < qtyLeft + 0.02 &&
        ["kg", "hop", "bi", "bo"].includes(norm(w));
    }).sort((a, b) => b.confidence - a.confidence)[0];
    const printedUnit = printedUnitWord ? { kg: "kg", hop: "hộp", bi: "bì", bo: "bó" }[norm(printedUnitWord)] : "";
    /* Ứng viên số lượng từ mọi nguồn */
    const qtyVotes = new Map();
    const vote = (cand, source) => {
      if (!cand || !(cand.qty > 0)) return;
      const key = cand.qty + "|" + cand.unit;
      const cur = qtyVotes.get(key) || { ...cand, weight: 0, sources: new Set(), sourceWeights: {}, warnings: [] };
      /* Mỗi nguồn chỉ tính một lần theo trọng số cao nhất của nguồn đó:
         bốn lượt Tesseract cùng đọc sai một số không thành bốn phiếu. */
      if (source === "digit" && darkBg) cand = { ...cand, weight: cand.weight * 0.15 };
      if (cand.unit && cand.unit !== "kg") cand = { ...cand, weight: cand.weight * 1.1 };
      if (cand.unit === "bì" && qtyContext.catalogUnit !== "bì") cand = { ...cand, weight: cand.weight * 0.45 };
      if (cand.unit === "kg" && cand.qty > 30) cand = { ...cand, weight: cand.weight * 0.3 };
      if (cand.unit === "kg" && cand.qty >= 10 && bunchLikely) cand = { ...cand, weight: cand.weight * 0.4 };
      if (cand.weight > (cur.sourceWeights[source] || 0)) {
        cur.weight += cand.weight - (cur.sourceWeights[source] || 0);
        cur.sourceWeights[source] = cand.weight;
      }
      cur.sources.add(source);
      for (const w of cand.warnings || []) if (!cur.warnings.includes(w)) cur.warnings.push(w);
      qtyVotes.set(key, cur);
    };
    const digitCompsRaw = compsRow.filter((c) => c.y1 - c.y0 > rowH * 0.3 || c.area > W * rowH * 0.006);
    const digitComps = [];
    for (const c of digitCompsRaw) {
      const prev = digitComps[digitComps.length - 1];
      const yOverlap = prev ? Math.min(prev.y1, c.y1) - Math.max(prev.y0, c.y0) : 0;
      if (!darkBg && prev && c.x0 - prev.x1 < Math.max(5, W * 0.012) && yOverlap > rowH * 0.3 &&
          Math.min(prev.x1 - prev.x0, c.x1 - c.x0) < rowH * 0.5) {
        prev.x1 = Math.max(prev.x1, c.x1); prev.y0 = Math.min(prev.y0, c.y0);
        prev.y1 = Math.max(prev.y1, c.y1); prev.area += c.area;
      } else digitComps.push({ ...c });
    }
    /* Cụm nét quá nhỏ, không thành chữ số: là bóng/kẻ sót, không hiện dòng */
    if (!digitComps.length && !darkBg) continue;
    const exactCandidate = candidates.find((c) => msgNorm(c.name) === msgNorm(bestName));
    const bunchLikely = /^(cai ngot|cai xanh|rau muong|rau ngot|mong toi|cai thao|rau thom|hung dui|ngo ri|ngo tay|ngo gai|la giang|rau ram|thi la|can tay|he|hanh la|dau hanh)$/.test(msgNorm(bestName));
    const qtyContext = { digitComps: digitComps.length, printedUnit,
      catalogUnit: exactCandidate ? exactCandidate.unit : "", bunchLikely,
      widthRatio: compsRow.length ? (Math.max(...compsRow.map((c) => c.x1)) - Math.min(...compsRow.map((c) => c.x0))) / rowH : 0,
      descender: compsRow.some((c) => c.y1 > hLines[ri + 1] + rowH * 0.12) };
    for (let pi = 0; pi < passes.length; pi++) {
      const qws = passes[pi].filter((w) => {
        const cx = (w.x0 + w.x1) / 2;
        return cx >= qtyLeft - 0.02 && cx <= qtyRight + 0.02 &&
          w.y0 >= y0 - 0.01 && (w.y0 + w.y1) / 2 < y1 + rowH / H * 0.22;
      }).sort((a, b) => a.x0 - b.x0);
      const grouped = [];
      for (const w of qws) {
        const prev = grouped[grouped.length - 1];
        if (prev && w.x0 - prev.x1 < 0.035 &&
            Math.min(prev.y1, w.y1) - Math.max(prev.y0, w.y0) > 0.35 * Math.min(prev.y1 - prev.y0, w.y1 - w.y0)) {
          prev.text += w.text; prev.x1 = w.x1; prev.confidence = Math.max(prev.confidence, w.confidence);
        } else grouped.push({ ...w });
      }
      for (const w of grouped)
        for (const cand of ocrQtyTextCandidates(w.text, 0.55 + w.confidence / 130, qtyContext)) vote(cand, "tesseract");
    }
    /* Hình dạng + bộ nhận diện chữ số trên từng thành phần nét */
    const classified = digitComps.map((c) => ({ comp: c, top: ocrDigitClassify(mask, W, c) }));
    const slashLike = digitComps.length === 1 && (() => {
      const c = digitComps[0], w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      return w > h * 0.75 && w < rowH * 2.1 && c.area / (w * h) < 0.34;
    })();
    if (slashLike) vote({ qty: 1, unit: printedUnit || "kg", weight: 1.15, raw: "/", warnings: [] }, "shape");
    if (classified.length === 1 && !slashLike) {
      for (const t of classified[0].top.slice(0, 3)) {
        if (t.d > 0) vote({ qty: t.d, unit: printedUnit || "kg", weight: t.p * 1.25, raw: String(t.d), warnings: [] }, "digit");
        if (t.d === 4) vote({ qty: 1, unit: printedUnit || "kg", weight: t.p * 1.4, raw: "4", warnings: [] }, "digit");
      }
    } else if (classified.length >= 2) {
      const parts = classified.slice(0, 4);
      const smallMid = parts.length >= 3 && (parts[1].comp.y1 - parts[1].comp.y0) < rowH * 0.42;
      const digitAt = (idx, alt) => {
        const top = parts[idx] ? parts[idx].top : [];
        return top[alt || 0] || { d: 0, p: 0 };
      };
      if (smallMid) {
        for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
          const d0 = digitAt(0, a), d1 = digitAt(2, b);
          if (d0.d > 1) continue;
          vote({ qty: d0.d + d1.d / 10, unit: printedUnit || "kg",
            weight: (d0.p + d1.p) * 1.05, raw: d0.d + "," + d1.d, warnings: [] }, "digit");
        }
      } else if (parts.length === 2) {
        for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) {
          const d0 = digitAt(0, a), d1 = digitAt(1, b);
          if (d0.d <= 1) vote({ qty: d0.d + d1.d / 10, unit: printedUnit || "kg",
            weight: (d0.p + d1.p) * 0.85, raw: d0.d + "," + d1.d, warnings: [] }, "digit");
          vote({ qty: d0.d * 10 + d1.d, unit: printedUnit || "kg",
            weight: (d0.p + d1.p) * 0.4, raw: "" + d0.d + d1.d, warnings: [] }, "digit");
        }
      } else {
        const ds = parts.slice(0, 3).map((p) => p.top[0] || { d: 0, p: 0 });
        const grams = ds[0].d * 100 + ds[1].d * 10 + ds[2].d;
        if (grams >= 50) vote({ qty: grams / 1000, unit: "kg", weight: ds.reduce((s, d) => s + d.p, 0) * 0.55,
          raw: String(grams), warnings: [`${grams}g = ${String(grams / 1000).replace(".", ",")}kg · kiểm tra lại`] }, "digit");
      }
    }
    /* Tên chưa khớp đúng danh mục: đọc riêng ô tên bằng mô hình Latin */
    if (img && crop && nameScore(bestName) < 0.97) {
      try {
        const nx = crop.x + 0.055 * crop.w;
        const ny = crop.y + Math.max(0, y0 - 0.002) * crop.h, nh = (y1 - y0) * crop.h * 1.08;
        for (const [mode, right] of darkBg ? [["contrast", nameRight], ["contrast", Math.min(nameRight, 0.44)]] : [["color", nameRight], ["color", Math.min(nameRight, 0.36)], ["contrast", nameRight]]) {
          const nw = (right - 0.055) * crop.w;
          const r = await ocrPaddleRecognize(ocrCanvas(img, { x: nx, y: ny, w: nw, h: nh }, mode));
          const name = ocrCleanName(r.text);
          if (!name || name.length < 2) continue;
          const score = nameScore(name) * 100 + r.score * 22;
          if (score > bestNameScore) { bestNameScore = score; bestName = name; bestNameConf = 55 + r.score * 40; }
        }
      } catch (e) { /* giữ tên Tesseract, dòng vẫn tô vàng nếu chưa chắc */ }
    }
    /* Mô hình OCR Latin đọc ô số lượng (cả cột, gồm phần tràn xuống dưới) */
    if (img && crop) {
      try {
        if (onProgress) onProgress("Đang đọc số lượng…");
        let sx = crop.x + qtyLeft * crop.w, sw = (qtyRight - qtyLeft) * crop.w;
        const sy = crop.y + Math.max(0, y0 - 0.004) * crop.h;
        if (darkBg && compsRow.length) {
          const minX = Math.min(...compsRow.map((c) => c.x0)) / W;
          const maxX = Math.max(...compsRow.map((c) => c.x1)) / W;
          sx = crop.x + Math.max(qtyLeft, minX - 0.025) * crop.w;
          sw = (Math.min(qtyRight, maxX + 0.025) - Math.max(qtyLeft, minX - 0.025)) * crop.w;
        }
        for (const [mode, exp] of darkBg ? [["color", 1.02], ["contrast", 1.02]] : [["color", 1.15], ["color", 1.45], ["contrast", 1.45]]) {
          const sh = Math.min(crop.h, (y1 - y0) * crop.h * exp);
          const canvas = ocrCanvas(img, { x: sx, y: sy, w: sw, h: sh }, mode);
          const r = await ocrPaddleRecognize(canvas);
          for (const cand of ocrQtyTextCandidates(r.text, 0.75 + r.score, qtyContext)) vote(cand, "paddle");
        }
      } catch (e) { /* mô hình phụ không tải được: vẫn còn các nguồn khác, dòng sẽ tô vàng */ }
    }
    if ([...qtyVotes.values()].some((cur) => cur.unit !== "kg" && cur.qty <= 5))
      for (const cur of qtyVotes.values()) if (cur.unit === "kg" && cur.qty >= 10) cur.weight *= 0.35;
    if (slashLike) for (const cur of qtyVotes.values())
      if (cur.qty !== 1 && Number.isInteger(cur.qty) && cur.qty < 10) cur.weight *= 0.55;
    const ranked = [...qtyVotes.values()].sort((a, b) => b.weight - a.weight);
    const topQty = ranked[0], secondQty = ranked[1];
    const warnings = [];
    let qty = 0, unit = printedUnit || "kg", qtyMissing = false;
    if (topQty) {
      qty = topQty.qty; unit = printedUnit && topQty.unit === "kg" ? printedUnit : topQty.unit;
      const explicitUnit = topQty.sources.size >= 2 &&
        ((unit === "bó" && /bo|bó/i.test(topQty.raw)) || (unit === "kg" && /kg|ky|by|bg/i.test(topQty.raw)));
      warnings.push(...topQty.warnings.filter((w) => !explicitUnit || !w.includes("chưa chắc là kg hay bó")));
      const agree = topQty.sources.size >= 2;
      const margin = topQty.weight - (secondQty ? secondQty.weight : 0);
      const typed = darkBg && ((topQty.sources.has("tesseract") && (topQty.weight >= 1.15 || topQty.sources.has("paddle") || topQty.unit !== "kg")) || (topQty.sources.has("paddle") && topQty.unit !== "kg"));
      if (!typed && !(agree && margin >= 0.55 && topQty.weight >= 1.9)) {
        const alts = ranked.slice(0, 3).map((r) => String(r.qty).replace(".", ",") + (r.unit !== "kg" ? " " + r.unit : ""));
        warnings.push(`Số lượng chưa chắc${alts.length > 1 ? " (" + alts.join(" hay ") + ")" : ""} · kiểm tra lại`);
      }
      if (unit === "kg" && qty > 30) warnings.push("Số lượng lớn bất thường · kiểm tra lại");
    } else {
      qtyMissing = true;
      warnings.push("Chưa đọc ra số lượng · nhập tay");
    }
    if (!bestName) warnings.push("Chưa đọc được tên hàng · nhập tay");
    else if (bestNameConf < 62 && nameScore(bestName) < 0.85)
      warnings.push("Tên hàng chưa chắc · xem gợi ý");
    const raw = [bestName, topQty ? topQty.raw : ""].filter(Boolean).join(" ");
    const matched = matchOrderRow({ raw, name: bestName, qty, unit, note: "", priceHint: 0,
      qtyMissing, ocrWarnings: warnings }, customer);
    matched.sourceImage = sourceImage;
    matched.ocrY = (y0 + y1) / 2;
    if (crop) { matched.ocrAbsX = crop.x; matched.ocrAbsY = crop.y + matched.ocrY * crop.h; matched.ocrImgH = crop.h; }
    if (matched.status === "check" && matched.suggestions.length && bestName &&
        msgNorm(matched.suggestions[0]) !== msgNorm(matched.product) &&
        !warnings.some((w) => w.includes(matched.suggestions[0])))
      matched.ocrWarnings = [...warnings, `Có phải “${matched.suggestions[0]}” không?`];
    /* Dòng tiêu đề / biểu tượng điện thoại: không có tên hàng khớp danh mục
       và nằm ngoài vùng bảng thì bỏ, không thành món thừa. */
    if (!bestName && matched.matchScore < 0.45) continue;
    if (/^(ghi chu|00|\d{1,2}:\d{2}|ten han|ten hang|ton cuoi|goi hang)/.test(msgNorm(bestName))) continue;
    if (nameScore(bestName) < 0.45 && (bestNameConf < 55 || bestName.replace(/[^a-zA-ZÀ-ỹ]/g, "").length < 5 ||
        bestName.split(" ").every((w) => w.replace(/[^a-zA-ZÀ-ỹ]/g, "").length <= 2))) continue;
    if (darkBg && nameScore(bestName) < 0.3 && compsRow.every((c) => c.x0 > W * 0.85)) continue;
    /* Thanh trạng thái / biểu tượng ghi chú ở đầu ảnh: tên rác một token
       dài không khớp danh mục thì bỏ, không thành món thừa. */
    if (nameScore(bestName) < 0.45 && !bestName.includes(" ") && bestName.length > 9) continue;
    if (darkBg && y0 < 0.08 && nameScore(bestName) < 0.6) continue;
    rows.push(matched);
  }
  return rows.length ? rows : null;
}

function ocrRowsFromWords(words, grayInfo, customer, sourceImage, qtyHint) {
  const clean = words.filter((w) => w.text.trim() && w.confidence > 18);
  const norm = (w) => msgNorm(w.text);
  /* Xác định cột: có tiêu đề Tồn cuối ngày / Gọi hàng thì chỉ lấy số ở
     cột gọi hàng; số ở cột tồn tuyệt đối không thành đơn. */
  let qtyLeft = 0.5, headerY = -1;
  const goi = clean.find((w) => norm(w) === "goi");
  const ton = clean.find((w) => norm(w) === "ton");
  if (goi) { qtyLeft = Math.max(0.42, goi.x0 - 0.035); headerY = goi.y1; }
  if (goi && ton && ton.x0 < goi.x0) qtyLeft = (ton.x1 + goi.x0) / 2;
  if (qtyHint) qtyLeft = Math.max(qtyLeft, qtyHint);
  const body = clean.filter((w) => w.y0 > headerY - 0.01 &&
    !["ngay", "stt", "ten", "hang", "ton", "cuoi", "goi", "ghi", "chu"].includes(norm(w)) &&
    !/^\d{1,2}:\d{2}$/.test(w.text.trim()));
  const heights = body.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
  const medH = heights.length ? heights[Math.floor(heights.length / 2)] : 0.02;
  const lines = [];
  for (const w of body.slice().sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1) || a.x0 - b.x0)) {
    const cy = (w.y0 + w.y1) / 2;
    let line = lines.find((l) => Math.abs(l.cy - cy) < Math.max(medH * 0.72, 0.011));
    if (!line) { line = { cy, words: [] }; lines.push(line); }
    line.words.push(w);
    line.cy = line.words.reduce((s, x) => s + (x.y0 + x.y1) / 2, 0) / line.words.length;
  }
  const sortedLines = lines.sort((a, b) => a.cy - b.cy);
  const lineInk = sortedLines.map((line) => {
    if (!grayInfo) return 0;
    const y0 = Math.min(...line.words.map((w) => w.y0)) - medH * 0.25;
    const y1 = Math.max(...line.words.map((w) => w.y1)) + medH * 0.25;
    return ocrInkRatio(grayInfo.gray, grayInfo.W, grayInfo.H, grayInfo.darkBg, qtyLeft + 0.01, 0.995, y0, y1);
  });
  const inkSorted = lineInk.slice().sort((a, b) => a - b);
  const inkMedian = inkSorted.length ? inkSorted[Math.floor(inkSorted.length / 2)] : 0;
  const rows = [];
  for (let lineIdx = 0; lineIdx < sortedLines.length; lineIdx++) {
    const line = sortedLines[lineIdx];
    const ws = line.words.slice().sort((a, b) => a.x0 - b.x0);
    const qtyWords = ws.filter((w) => (w.x0 + w.x1) / 2 >= qtyLeft && ocrQtyToken(w.text) &&
      !/^[|!\/]+$/.test(w.text.trim()) &&
      !(/^[lI]$/.test(w.text.trim()) && w.confidence < 45 && (w.votes || 1) < 2));
    const qtyX = qtyWords.length ? Math.min(...qtyWords.map((w) => w.x0)) : qtyLeft;
    const nameWords = ws.filter((w) => w.x1 <= qtyX + 0.01 && !qtyWords.includes(w) &&
      !((w.x0 + w.x1) / 2 >= qtyLeft - 0.18 && ocrQtyToken(w.text)));
    let name = nameWords.map((w) => w.text).join(" ")
      .replace(/^\s*\d{1,3}\s+/, "")
      .replace(/\s+(kg|hop|hộp|bi|bì|bo|bó)(?=\s|$)/gi, " ")
      .replace(/[|_]+/g, " ").replace(/\s+/g, " ").trim();
    const printedUnit = (nameWords.map((w) => msgNorm(w.text)).filter((t) => ["hop", "bi", "bo"].includes(t)).pop() || "");
    const y0 = Math.min(...ws.map((w) => w.y0)) - medH * 0.25;
    const y1 = Math.max(...ws.map((w) => w.y1)) + medH * 0.25;
    const ink = lineInk[lineIdx] || 0;
    if (!qtyWords.length && ink < (sortedLines.length >= 8 ? Math.max(0.02, inkMedian * 1.45) : 0.012)) continue; /* dòng trống: không hiện */
    if (!name && !qtyWords.length) continue;
    if (line.cy < 0.10 && !matchOrderRow({ raw: ws.map((w) => w.text).join(" "), name, qty: 1, unit: "kg", note: "", priceHint: 0 }, customer).suggestions.length) continue;
    const warnings = [];
    let qty = 0, unit = printedUnit ? { hop: "hộp", bi: "bì", bo: "bó" }[printedUnit] : "kg", qtyMissing = false;
    if (qtyWords.length) {
      const chosen = qtyWords.slice().sort((a, b) => b.x0 - a.x0 || b.confidence - a.confidence)[0];
      const parsed = ocrQtyToken(chosen.text);
      qty = parsed.qty; unit = parsed.unit === "kg" && printedUnit ? unit : parsed.unit;
      const unitWord = ws.find((w) => w.x0 > chosen.x0 && ["bo", "qua", "hop", "bi", "thung", "goi"].includes(msgNorm(w.text)));
      if (unitWord && parsed.unit === "kg") unit = { bo: "bó", qua: "quả", hop: "hộp", bi: "bì", thung: "thùng", goi: "gói" }[msgNorm(unitWord.text)];
      warnings.push(...parsed.warnings);
      if (qtyWords.length > 1) warnings.push("Có hơn một số lượng · đang lấy số bên phải");
      const altQtys = [...new Set((chosen.alternatives || []).map((t) => ocrQtyToken(t)).filter(Boolean).map((q) => q.qty))];
      if (altQtys.length > 1) warnings.push(`Số lượng chưa chắc (${altQtys.map((q) => String(q).replace(".", ",")).join(" hay ")}) · kiểm tra lại`);
      if (chosen.confidence < 68) warnings.push("Số lượng chưa chắc · kiểm tra lại");
      if (unit === "kg" && qty > 10) warnings.push("Số lượng lớn bất thường · kiểm tra lại");
    } else {
      qtyMissing = true;
      warnings.push("Chưa đọc ra số lượng · nhập tay");
    }
    const nameConf = nameWords.length ? Math.min(...nameWords.map((w) => w.confidence)) : 0;
    if (name && nameConf < 62) warnings.push("Tên hàng chưa chắc · xem gợi ý");
    if (!name) warnings.push("Chưa đọc được tên hàng · nhập tay");
    name = ocrCleanName(name);
    const raw = ws.map((w) => w.text).join(" ");
    const matched = matchOrderRow({ raw, name: name || "", qty, unit, note: "", priceHint: 0, qtyMissing, ocrWarnings: warnings }, customer);
    /* Dòng rác từ biểu tượng/dấu lạ (Q— O—): tên không khớp danh mục,
       ít chữ cái hoặc toàn từ một-hai chữ cái thì bỏ hẳn. */
    if (matched.matchScore < 0.45 && (name.replace(/[^a-zA-ZÀ-ỹ]/g, "").length < 5 ||
        name.split(" ").filter(Boolean).every((w) => w.replace(/[^a-zA-ZÀ-ỹ]/g, "").length <= 2))) continue;
    if (line.cy > 0.86 && matched.matchScore < 0.62) continue; /* biểu tượng ghi chú/chữ ký cuối ảnh */
    matched.sourceImage = sourceImage;
    matched.ocrY = line.cy;
    if (matched.status === "check" && matched.suggestions.length && name &&
        msgNorm(matched.suggestions[0]) !== msgNorm(matched.product))
      matched.ocrWarnings = [...warnings, `Có phải “${matched.suggestions[0]}” không?`];
    rows.push(matched);
  }
  /* Ảnh hai trang cắt chồng mép: bỏ dòng trùng tên + số + vị trí gần nhau. */
  const dedup = [];
  for (const r of rows) {
    const dup = dedup.find((d) => msgNorm(d.product) === msgNorm(r.product) && num(d.qty) === num(r.qty) &&
      d.unit === r.unit && Math.abs((d.ocrY || 0) - (r.ocrY || 0)) < 0.035);
    if (!dup) dedup.push(r);
  }
  return dedup;
}

/* Đọc ảnh bằng AI (Google Gemini qua máy chủ): ảnh nén nhỏ rồi gửi máy chủ,
   AI trả dòng nháp kèm độ chắc chắn; dòng không chắc, tên không khớp danh
   mục, hoặc số lượng × đơn giá lệch thành tiền đều tô vàng để rà soát,
   không tự lưu. AI chưa bật/hết hạn mức/lỗi thì tự quay về OCR trong
   trình duyệt và báo nhẹ. Bản demo không có máy chủ nên giữ OCR. */
function aiImageDataUrl(file) {
  return ocrLoadImage(file).then(({ img, url }) => {
    try {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.82);
    } finally { URL.revokeObjectURL(url); }
  });
}
function aiRowsToDraft(ai, customer, sourceImage) {
  const rows = [];
  let sumAmount = 0, hasAmount = false;
  const columnText = (ai.columns || []).join(" | ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const isInvoice = /don gia|thanh tien|tong cong|tong tien/.test(columnText) ||
    (ai.documentType === "hoa_don_tinh_tien" && !(ai.columns || []).length);
  for (const r of ai.rows || []) {
    const warnings = [];
    let qty = num(r.qty);
    let unit = String(r.unit || "").trim().toLowerCase();
    let price = r.priceThousand !== null && r.priceThousand !== undefined ? Math.round(num(r.priceThousand) * 1000) : 0;
    let amount = r.amountThousand !== null && r.amountThousand !== undefined ? Math.round(num(r.amountThousand) * 1000) : null;
    let convertedGrams = r.convertedGrams ? num(r.convertedGrams) : null;
    /* Lớp phòng thủ ở giao diện: đơn vị g, hoặc số trần 50-1000 ở ảnh đặt
       hàng, luôn đổi sang kg trước khi nhân giá kg. Không bao giờ để
       100 (gam) × 35.000đ/kg thành 3.500.000đ. */
    if (["g", "gam", "gram"].includes(unit) && qty > 0) {
      convertedGrams = qty; qty = Math.round(qty) / 1000; unit = "kg";
    } else if (!isInvoice && !price && (!unit || ["g","gam","gram"].includes(unit)) && amount !== null && (qty === 0 || qty === 1) &&
               Number.isInteger(amount / 1000) && amount / 1000 >= 50 && amount / 1000 <= 1000) {
      convertedGrams = amount / 1000; qty = convertedGrams / 1000; unit = "kg"; amount = null;
    } else if (!isInvoice && !price && (!unit || ["g","gam","gram"].includes(unit)) && Number.isInteger(qty) && qty >= 50 && qty <= 1000) {
      convertedGrams = qty; qty = qty / 1000; unit = "kg";
      if (amount === convertedGrams * 1000) amount = null;
    }
    qty = Math.round(qty * 1000) / 1000;
    if (convertedGrams) {
      const conversion = `${convertedGrams}g = ${String(qty).replace(".", ",")}kg · kiểm tra lại`;
      if (!warnings.includes(conversion) && !(r.note || "").includes(conversion)) warnings.push(conversion);
    }
    if (amount !== null) { sumAmount += amount; hasAmount = true; }
    if (!price && amount !== null && qty > 0) {
      price = Math.round(amount / qty);
      warnings.push("Giá suy từ thành tiền · kiểm tra lại");
    }
    if (price > 0 && amount !== null && qty > 0 && Math.abs(qty * price - amount) > Math.max(1000, amount * 0.02))
      warnings.push(`Lệch tiền: SL × giá = ${money(qty * price)} · phiếu ghi ${money(amount)}`);
    if (r.confidence && r.confidence !== "cao")
      warnings.push(r.note ? r.note.replace(/^AI chưa chắc( dòng này)?[:\s—-]*/i, "").replace(/, kiểm tra lại/g, " · kiểm tra lại") : "AI chưa chắc · đối chiếu ảnh gốc");
    else if (r.note && !convertedGrams) warnings.push(r.note);
    if (!unit && qty > 0) warnings.push("Đơn vị chưa rõ · chọn ở dưới");
    const matched = matchOrderRow({ raw: r.rawText || `${r.name} ${qty || ""}${unit || ""}`.trim(), name: r.name,
      qty: qty > 0 ? qty : 0, unit: unit || "kg", note: "", priceHint: price,
      qtyMissing: !(qty > 0), ocrWarnings: warnings }, customer);
    if (matched.status === "check" && r.suggestion && !matched.suggestions.includes(r.suggestion))
      matched.suggestions = [r.suggestion, ...matched.suggestions].slice(0, 3);
    if (matched.status === "check" && matched.suggestions.length &&
        msgNorm(matched.suggestions[0]) !== msgNorm(matched.product) &&
        !matched.ocrWarnings.some((w) => w.includes("Có phải")))
      matched.ocrWarnings = [...matched.ocrWarnings, `Tên trên phiếu: ${r.name} · Có phải ${matched.suggestions[0]}?`];
    if (r.learned && r.learned.product) {
      matched.learned = r.learned;
      if (!productOptions().some((o) => normName(o) === normName(r.name))) matched.product = r.learned.product;
      if (r.learned.unit && (matched.unitAmbiguous || !matched.unit)) matched.unit = msgCanonUnit(r.learned.unit);
      matched.ocrWarnings = (matched.ocrWarnings || []).filter((w) => !w.includes("Có phải"));
      if (r.learned.trusted || (!r.learned.shared && r.learned.count >= 2)) {
        matched.ocrWarnings = matched.ocrWarnings.filter((w) =>
          !/^AI chưa chắc/.test(w) && w !== r.note);
        if (!matched.ocrWarnings.length) matched.status = "ok";
      } else {
        matched.ocrWarnings = [...matched.ocrWarnings, r.learned.shared
          ? "Đã nhớ từ kho học chung · kiểm tra lại"
          : "Đã nhớ từ lần sửa trước · kiểm tra lại"];
        matched.status = "check";
      }
      if (!num(matched.price)) {
        const found = suggestedSalePrice(customer, matched.product, todayISO());
        if (found) { matched.price = found.price; matched.priceSource = found.source; }
      }
    }
    if (price > 0) matched.priceSource = "giá trên phiếu";
    matched.aiOriginal = { product: matched.product, qty: num(matched.qty),
      unit: String(matched.unit || unit || "kg").toLowerCase(),
      price: price > 0 ? price : 0, convertedGrams: convertedGrams || null };
    matched.sourceImage = sourceImage;
    /* Phiếu ghi rõ kg thì giữ kg, không để đơn vị mặc định danh mục hay
       trí nhớ đã học (vd Dưa leo mặc định trái) nhảy sang trái. */
    if (/\bkg\b|\d\s*kg/i.test(String(r.rawText || "")) && msgNorm(matched.unit) !== "kg") {
      matched.unit = "kg";
      matched.ocrWarnings = (matched.ocrWarnings || []).filter((w) => !w.includes("Đơn vị chưa rõ"));
      r.unitAmbiguous = false;
    }
    matched.unitAmbiguous = !!r.unitAmbiguous;
    matched.unitOptions = Array.isArray(r.unitOptions) ? r.unitOptions : [];
    msgClearUnitAmbiguity(matched);
    if (matched.unitAmbiguous && !matched.unitOptions.length) matched.unitOptions = ["bó", "kg", "g"];
    rows.push(matched);
  }
  const total = ai.totalThousand !== null && ai.totalThousand !== undefined ? Math.round(num(ai.totalThousand) * 1000) : null;
  /* Lưu ý tổng toàn phiếu là tóm tắt ở đầu màn hình rà soát, không gắn
     vào thẻ một mặt hàng. Khớp thì báo khớp, lệch thì tô vàng kiểm tra. */
  if (rows.length && total !== null && hasAmount) {
    const mismatch = Math.abs(sumAmount - total) > Math.max(1000, total * 0.02);
    rows.invoiceSummary = { mismatch, text: mismatch
      ? `Tổng phiếu ${money(total)} · các dòng cộng ${money(sumAmount)} · kiểm tra lại`
      : `Tổng phiếu ${money(total)} · khớp các dòng` };
  } else if (rows.length && ai.generalNote) {
    rows.invoiceSummary = { mismatch: false, text: `Lưu ý: ${ai.generalNote}` };
  }
  return rows;
}
async function readOrderImagesSmart(images, customer, onProgress) {
  const canUseAi = typeof apiFetch === "function" && !(typeof DEMO !== "undefined" && DEMO);
  if (!canUseAi) {
    if (onProgress) onProgress("Đang đọc ảnh bằng OCR trong trình duyệt…", "ocr");
    const rows = await ocrOrderImages(images, customer, (m) => onProgress && onProgress(m, "ocr"));
    rows.readSource = { ai: 0, ocr: images.length, reason: "Bản demo đọc bằng OCR trong trình duyệt" };
    return rows;
  }
  const allRows = [], ocrImages = [], invoiceSummaries = [], aiImages = [];
  let aiNotice = "", aiCount = 0, ocrReason = "";
  for (let idx = 0; idx < images.length; idx++) {
    try {
      if (onProgress) onProgress(`Chờ chút, Súp Lơ AI đang xử lý ảnh ${idx + 1}/${images.length} trang`, "ai");
      const image = await aiImageDataUrl(images[idx].file);
      const ai = await apiFetch("/api/ai/read-order", { method: "POST", body: { image, customer } });
      const rows = aiRowsToDraft(ai, customer, idx + 1);
      if (!rows.length) throw new Error("AI chưa đọc ra dòng nào");
      aiCount++;
      aiImages.push({ sourceImage: idx + 1, documentType: ai.documentType || "ghi_chu_dat_hang",
        columns: ai.columns || [], customer: customer || ai.customer || "" });
      if (rows.invoiceSummary) invoiceSummaries.push(rows.invoiceSummary);
      allRows.push(...rows);
    } catch (e) {
      ocrImages.push(images[idx]);
      ocrReason = e && e.code === "ai_quota" ? "đã hết lượt đọc ảnh bằng AI hôm nay"
        : e && e.code === "ai_not_configured" ? "AI chưa được bật trên máy chủ"
        : "AI chưa đọc được ảnh này";
      aiNotice = `Đang đọc bằng OCR dự phòng (${ocrReason})…`;
    }
  }
  if (ocrImages.length) {
    if (onProgress && aiNotice) onProgress(aiNotice, "ocr");
    allRows.push(...await ocrOrderImages(ocrImages, customer, (m) => onProgress && onProgress(m, "ocr")));
  }
  allRows.readSource = { ai: aiCount, ocr: ocrImages.length, reason: ocrReason };
  allRows.invoiceSummaries = invoiceSummaries;
  allRows.aiImages = aiImages;
  return allRows;
}

async function ocrOrderImages(images, customer, onProgress) {
  const Tesseract = await loadTesseract();
  const worker = await Tesseract.createWorker("vie+eng", 1, {
    logger: (m) => { if (m.status === "recognizing text" && onProgress) onProgress(`Đang đọc ảnh… ${Math.round(m.progress * 100)}%`); }
  });
  const allRows = [];
  try {
    for (let idx = 0; idx < images.length; idx++) {
      const { img, url } = await ocrLoadImage(images[idx].file);
      try {
        const W = img.naturalWidth, H = img.naturalHeight;
        const crops = ocrCrops(W, H);
        for (const crop of crops) {
          const words = [];
          const passWords = [];
          const passes = [["color", "11"], ["contrast", "11"], ["lines", "11"], ["lines", "6"]];
          for (let pass = 0; pass < passes.length; pass++) {
            const [mode, psm] = passes[pass];
            if (onProgress) onProgress(`Đang đọc ảnh ${idx + 1}/${images.length} (${crop.label}, lượt ${pass + 1}/${passes.length})…`);
            await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: "1" });
            const canvas = ocrCanvas(img, crop, mode);
            const { data } = await worker.recognize(canvas);
            const thisPass = [];
            for (const w of data.words || []) {
              const word = { text: w.text, confidence: w.confidence,
                x0: w.bbox.x0 / canvas.width, x1: w.bbox.x1 / canvas.width,
                y0: w.bbox.y0 / canvas.height, y1: w.bbox.y1 / canvas.height };
              words.push(word); thisPass.push(word);
            }
            passWords.push(thisPass);
          }
          const gw = Math.min(1200, crop.w), gh = Math.round(crop.h * gw / crop.w);
          const gCanvas = document.createElement("canvas"); gCanvas.width = gw; gCanvas.height = gh;
          const gCtx = gCanvas.getContext("2d", { willReadFrequently: true });
          gCtx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, gw, gh);
          const px = gCtx.getImageData(0, 0, gw, gh).data;
          const gray = new Uint8Array(gw * gh);
          let sum = 0;
          for (let i = 0, j = 0; i < px.length; i += 4, j++) { gray[j] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; sum += gray[j]; }
          const grayInfo = { gray, W: gw, H: gh, darkBg: sum / gray.length < 112 };
          const tableRows = await ocrTableRows(passWords, grayInfo, customer, idx + 1, img, crop, onProgress);
          const cropRows = tableRows && tableRows.length ? tableRows
            : ocrRowsFromWords(ocrMergeWords(words), grayInfo, customer, idx + 1, crops.length > 1 && W / H > 1.12 ? (crop.label === "trang phải" ? 0.68 : 0.62) : 0);
          for (const r of cropRows) {
            if (r.ocrAbsY === undefined) { r.ocrAbsX = crop.x; r.ocrAbsY = crop.y + (r.ocrY || 0) * crop.h; r.ocrImgH = H; }
            /* Hai nửa ảnh chồng mép: cùng món, cùng số, cùng vị trí thật
               thì chỉ giữ một dòng. */
            const dup = allRows.find((d) => d.sourceImage === r.sourceImage &&
              msgNorm(d.product) === msgNorm(r.product) && num(d.qty) === num(r.qty) && d.unit === r.unit &&
              Math.abs((d.ocrAbsX || 0) - (r.ocrAbsX || 0)) < W * 0.05 &&
              Math.abs((d.ocrAbsY || 0) - (r.ocrAbsY || 0)) < H * 0.03);
            if (!dup) allRows.push(r);
          }
        }
      } finally { URL.revokeObjectURL(url); }
    }
  } finally { await worker.terminate(); }
  return allRows;
}
/* Bán sỉ: bảng phẳng, mỗi món một dòng như bố cục cũ. */
function viewSales() {
  const rows = DB.sales.filter(matchSearch).slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) ||
      String(a.customer || "").localeCompare(String(b.customer || ""), "vi"));
  const body = rows.map((s) => {
    const debt = saleDebt(s);
    const credit = hasCreditDays(s.creditDays)
      ? `<div class="cell-note">Hạn riêng: ${Math.max(0, Math.round(Number(s.creditDays)))} ngày</div>` : "";
    return `<tr${bulkRowClass("sales", s)}>${bulkSelectCell("sales", s)}${cells([
      { label: "Ngày", html: dmy(s.date) },
      { label: "Khách sỉ", html: `<b>${esc(s.customer)}</b>${s.date > todayISO() ? `<div class="cell-note">Đơn ngày tương lai · chưa tính công nợ</div>` : ""}`, wrap: true, pri: 2 },
      { label: "Loại rau củ", html: `${productCell(s)}${credit}`, wrap: true, pri: 1 },
      { label: "Kg cân", num: true, pri: 5, html: isLump(s) ? "—" : `${qtyTextOf(s, "kgReal")}<div class="cell-note">đặt ${qtyTextOf(s, "kgOrder")}</div>` },
      { label: "Giá/kg", num: true, html: isLump(s) ? "—" : money(s.price) },
      { label: "Bao bì", num: true, html: isLump(s) ? "—" : money(num(s.packFee)) },
      { label: "Vận chuyển", num: true, html: isLump(s) ? "—" : money(num(s.shipFee)) },
      { label: "Tổng", num: true, pri: 3, html: `<b>${money(saleTotal(s))}</b>` },
      { label: "Đã thu", num: true, html: money(s.paid) },
      { label: "Còn nợ", num: true, pri: 4, html: debt > 0 ? `<span class="debt">${money(debt)}</span>` : `<span class="pill green">Đã trả đủ</span>` }
    ])}${rowActions("sales", s.id)}</tr>`;
  }).join("");
  const total = rows.length ? `<tr class="total-row">${bulkSelectEmptyCell("sales")}${cells([
    { label: "Tổng", html: "Tổng" }, { label: "", html: "" }, { label: "", html: "" },
    { label: "Kg cân", num: true, html: `${kg(sum(rows, kgRealOf))}<div class="cell-note">đặt ${kg(sum(rows, kgOrderOf))}</div>` },
    { label: "", html: "" },
    { label: "Bao bì", num: true, html: money(sum(rows, (s) => num(s.packFee))) },
    { label: "Vận chuyển", num: true, html: money(sum(rows, (s) => num(s.shipFee))) },
    { label: "Tổng", num: true, html: money(sum(rows, saleTotal)) },
    { label: "Đã thu", num: true, html: money(sum(rows, (s) => num(s.paid))) },
    { label: "Còn nợ", num: true, html: money(sum(rows, saleDebt)) }
  ])}<td class="actions-cell"></td></tr>` : "";
  return `    <div class="toolbar">
      <input type="search" id="searchBox" placeholder="Tìm khách, loại rau, ngày…" value="${esc(searchText)}" aria-label="Tìm kiếm">
      <button class="btn msg-order-btn" id="msgOrderBtn" type="button">Nhập đơn từ Zalo / ảnh</button>
      ${bulkDeleteButtonHTML("sales", rows)}
      <button class="btn" data-add="sales" style="--accent:${accentOf(section)}">+ Thêm đơn bán</button>
    </div>
    ${bulkDeleteBarHTML("sales", rows)}
    ${rows.length ? tableHTML([
      { label: "Ngày" }, { label: "Khách sỉ" }, { label: "Loại rau củ" },
      { label: "Kg cân", num: true }, { label: "Giá/kg", num: true },
      { label: "Bao bì", num: true }, { label: "Vận chuyển", num: true }, { label: "Tổng", num: true }, { label: "Đã thu", num: true },
      { label: "Còn nợ", num: true }
    ], body, total, {
      select: isBulkSelecting("sales"), actionsLabel: "",
      className: "product-table sales-table" + (isBulkSelecting("sales") ? " bulk-selecting" : "")
    }) : `<p class="empty">${searchText ? "Không có đơn bán nào khớp tìm kiếm. Xoá từ khoá hoặc tìm theo khách, loại rau, ngày khác." : "Chưa có đơn bán nào. Bấm + Thêm đơn bán, hoặc Nhập đơn từ Zalo / ảnh để ghi đơn từ tin Zalo của khách."}</p>`}`;
}

/* Giao hàng hôm nay: thứ tự giao + phiếu in
   Thứ tự giao xếp theo KHÁCH (mọi mặt hàng của một khách đi cùng nhau,
   đúng cách soạn/giao thật của vựa gia đình). Thứ tự lưu trên máy này
   theo từng ngày giao cho hiện ngay, đồng thời đồng bộ lên máy chủ để
   các máy khác thấy cùng thứ tự; khách mới thêm sau tự xếp cuối. */
const DELIVERY_ORDER_KEY = "vua-si-delivery-order.v1";
function readDeliveryOrders() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DELIVERY_ORDER_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) { return {}; }
}
function saveDeliveryOrder(date, names) {
  try {
    const all = readDeliveryOrders();
    all[date] = names;
    /* Chỉ giữ 60 ngày gần nhất cho nhẹ máy */
    const keys = Object.keys(all).sort();
    while (keys.length > 60) delete all[keys.shift()];
    localStorage.setItem(DELIVERY_ORDER_KEY, JSON.stringify(all));
  } catch (e) { /* máy chặn lưu trữ: thứ tự vẫn áp dụng trong phiên này */ }
}
function deliveryGroups(rows, date) {
  const map = new Map();
  for (const s of rows) {
    const name = String(s.customer || "").trim() || "Khách chưa đặt tên";
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(s);
  }
  const saved = readDeliveryOrders()[date];
  const names = [...map.keys()];
  if (Array.isArray(saved)) {
    names.sort((a, b) => {
      const ia = saved.indexOf(a), ib = saved.indexOf(b);
      if (ia < 0 && ib < 0) return 0;
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    });
  }
  return names.map((name) => ({ name, rows: map.get(name) }));
}
function deliveryOrderNamesFromDOM(root) {
  const names = [];
  root.querySelectorAll("[data-delivery-customer]").forEach((el) => {
    const name = el.dataset.deliveryCustomer;
    if (name && !names.includes(name)) names.push(name);
  });
  return names;
}
function applyDeliveryOrder(names) {
  const date = deliveryDate;
  saveDeliveryOrder(date, names);
  if (DB) { DB.deliveryOrder = DB.deliveryOrder || {}; DB.deliveryOrder[date] = names; }
  renderPreserving();
  toast("Đã lưu thứ tự giao.", "success");
  /* Đồng bộ nền lên máy chủ; lỗi chỉ báo nhẹ, thứ tự trên máy này vẫn giữ. */
  pendingDeliverySync.add(date);
  apiFetch("/api/delivery-order", { method: "PUT", body: { date, customers: names } })
    .then(() => {
      if (serverDB) { serverDB.deliveryOrder = serverDB.deliveryOrder || {}; serverDB.deliveryOrder[date] = names; }
    })
    .catch(() => toast("Thứ tự giao đã lưu trên máy này nhưng chưa đồng bộ được sang các máy khác — bạn kiểm tra mạng nhé.", "info"))
    .finally(() => pendingDeliverySync.delete(date));
}
function moveDeliveryCustomer(root, name, delta) {
  const names = deliveryOrderNamesFromDOM(root);
  const i = names.indexOf(name);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= names.length) return;
  [names[i], names[j]] = [names[j], names[i]];
  applyDeliveryOrder(names);
}

/* Ba bước buổi sáng: Dự trù nhập -> Soạn hàng -> Đi giao.
   Dự trù tính mọi đơn của ngày giao để biết cần nhập bao nhiêu.
   Tích chọn khách để gom chuyến chỉ áp dụng cho phiếu in và hàng soạn. */
let deliveryTab = "forecast";
const deliverySelection = {}; /* { ngày: Set tên khách đã chọn } — vắng mặt = chọn tất cả */
function deliverySelectedNames(date, groups) {
  const all = groups.map((g) => g.name);
  const sel = deliverySelection[date];
  if (!sel) return new Set(all);
  return new Set(all.filter((n) => sel.has(n)));
}
const DELIVERY_STATUS = {
  cho_can: { label: "Chờ cân", next: "chot_can", nextLabel: "Chốt cân", cls: "orange" },
  chot_can: { label: "Đã chốt cân", next: "can_giao", nextLabel: "Bắt đầu giao", cls: "blue" },
  can_giao: { label: "Đang giao", next: "da_giao", nextLabel: "Đã giao xong", cls: "purple" },
  da_giao: { label: "Đã giao", next: "", nextLabel: "", cls: "green" }
};
function deliveryStatusOf(group, date) {
  const saved = DB.deliveryStatus && DB.deliveryStatus[date] && DB.deliveryStatus[date][group.name];
  if (saved && DELIVERY_STATUS[saved]) return saved;
  /* Chưa bấm trạng thái: món thường chưa có kg cân thực là chờ cân,
     đã cân đủ (hoặc hoá đơn tổng) coi như đã chốt cân. */
  const waiting = group.rows.some((r) => !isLump(r) && num(r.kgReal) <= 0);
  return waiting ? "cho_can" : "chot_can";
}
function setDeliveryStatus(name, status) {
  const date = deliveryDate;
  DB.deliveryStatus = DB.deliveryStatus || {};
  DB.deliveryStatus[date] = DB.deliveryStatus[date] || {};
  const before = DB.deliveryStatus[date][name];
  DB.deliveryStatus[date][name] = status;
  if (serverDB) { serverDB.deliveryStatus = serverDB.deliveryStatus || {}; serverDB.deliveryStatus[date] = { ...(serverDB.deliveryStatus[date] || {}), [name]: status }; }
  writeCache();
  renderPreserving();
  toast(`Đã lưu: ${name} — ${DELIVERY_STATUS[status].label}.`, "success");
  apiFetch("/api/delivery-status", { method: "PUT", body: { date, customer: name, status } })
    .catch(() => {
      if (before) DB.deliveryStatus[date][name] = before; else delete DB.deliveryStatus[date][name];
      if (serverDB && serverDB.deliveryStatus && serverDB.deliveryStatus[date]) {
        if (before) serverDB.deliveryStatus[date][name] = before; else delete serverDB.deliveryStatus[date][name];
      }
      writeCache(); renderPreserving();
      toast("Chưa lưu được trạng thái giao, bạn kiểm tra mạng rồi bấm lại nhé.", "error");
    });
}
function customerPhone(name) {
  const master = (DB.customers || []).find((c) => nameKeyOf(c.name) === nameKeyOf(name));
  return String((master && master.phone) || "").replace(/[^\d+]/g, "");
}
/* Hàng cần soạn theo loại cho các khách đã chọn, kèm chia theo khách
   và đối chiếu tồn: còn trong vựa = nhập - hỏng - đã bán ngoài chuyến này.
   Cần soạn tính kg cân thực, món chưa cân tính kg đặt để chuẩn bị trước. */
function deliveryPackRows(groups) {
  const selectedIds = new Set(groups.flatMap((g) => g.rows.map((r) => r.id)));
  const byProduct = new Map();
  for (const g of groups) for (const r of g.rows) {
    if (isLump(r)) continue;
    const pkey = r.product + "|" + unitLabelOf(r);
    if (!byProduct.has(pkey)) byProduct.set(pkey, { product: r.product, unit: unitLabelOf(r), orders: 0, kgOrder: 0, kgReal: 0, need: 0, byCustomer: [] });
    const v = byProduct.get(pkey);
    v.orders++; v.kgOrder += num(r.kgOrder); v.kgReal += num(r.kgReal);
    const need = num(r.kgReal) > 0 ? num(r.kgReal) : num(r.kgOrder);
    v.need += need;
    const cust = v.byCustomer.find((c) => c.name === g.name);
    if (cust) { cust.need = Math.round((cust.need + need) * 1000) / 1000; cust.weighed = cust.weighed && num(r.kgReal) > 0; }
    else v.byCustomer.push({ name: g.name, need, weighed: num(r.kgReal) > 0 });
  }
  return [...byProduct.values()].map((v) => {
    const isKg = v.unit === "kg";
    const packDate = typeof deliveryDate !== "undefined" && deliveryDate ? deliveryDate : todayISO();
    const bought = isKg ? sum(DB.purchases.filter((x) => x.product === v.product && !isLump(x) && x.date <= packDate), (x) => num(x.kgReal)) : 0;
    const damaged = isKg ? sum(DB.spoilage.filter((x) => x.product === v.product), (x) => num(x.damaged)) : 0;
    const soldOther = isKg ? sum(DB.sales.filter((x) => x.product === v.product && !isLump(x) && !selectedIds.has(x.id) && x.date <= packDate), kgRealOf) : 0;
    const available = isKg ? Math.round((bought - damaged - soldOther) * 1000) / 1000 : null;
    const need = Math.round(v.need * 1000) / 1000;
    return { ...v, need, available, shortage: isKg ? Math.max(0, Math.round((need - available) * 1000) / 1000) : 0 };
  }).sort((a, b) => b.shortage - a.shortage || a.product.localeCompare(b.product, "vi"));
}
/* Dự trù nhập hàng theo từng ngày giao riêng, tách hai con số để
   kiểm tra trước khi trừ hàng: (1) tổng cần giao = cộng kg khách đặt
   của mọi đơn trong ngày; (2) cần nhập sau khi trừ tồn. Tồn hệ thống
   = hàng đã nhập tới ngày giao - bán các ngày trước - hao hụt; đơn của
   chính ngày giao chưa trừ vì đó là nhu cầu đang dự trù. Buổi sáng
   kiểm tra thấy hàng hư, tồn thật ít hơn hệ thống thì nhập tồn kiểm
   tra theo từng loại: số này chỉ lưu trên máy đang dùng để tính dự
   trù, không đổi tồn gốc. Không cộng dự phòng tự động. */
/* Tồn kiểm tra bản cũ đọc/ghi trên máy chủ (DB.stockChecks từ
   /api/data, ghi qua PUT /api/stock-check), không còn lưu riêng trên máy.
   Mỗi mục {qty, baseline}: baseline do máy chủ tính lúc kiểm tra, dự trù
   tính tồn hiệu dụng = qty + (tồn hệ thống hiện tại - baseline). */
function forecastStockCheckEntry(date, product) {
  const byDate = DB && DB.stockChecks ? DB.stockChecks[date] : null;
  if (!byDate || typeof byDate !== "object") return null;
  const key = Object.keys(byDate).find((n) => nameKeyOf(n) === nameKeyOf(product));
  if (key === undefined) return null;
  const entry = byDate[key];
  const qty = entry && typeof entry === "object" ? Number(entry.qty) : Number(entry);
  if (!isFinite(qty) || qty < 0) return null;
  const baseline = entry && typeof entry === "object" && entry.baseline !== null &&
    entry.baseline !== undefined && isFinite(Number(entry.baseline)) ? Number(entry.baseline) : null;
  return { qty: Math.round(qty * 1000) / 1000, baseline };
}
function forecastStockCheck(date, product) {
  const entry = forecastStockCheckEntry(date, product);
  return entry ? entry.qty : null;
}
const stockCheckTimers = new Map();
const stockCheckSeq = new Map();
const stockCheckOriginal = new Map();
const stockCheckPending = new Map();
function applyStockCheckLocal(date, product, entry) {
  if (!DB) return;
  DB.stockChecks = DB.stockChecks || {};
  const byDate = DB.stockChecks[date] = DB.stockChecks[date] || {};
  for (const n of Object.keys(byDate)) {
    if (nameKeyOf(n) === nameKeyOf(product)) delete byDate[n];
  }
  if (entry) byDate[product] = entry;
  if (!Object.keys(byDate).length) delete DB.stockChecks[date];
}
async function putStockCheck(date, product, value, baseline, seq) {
  try {
    const data = await apiFetch("/api/stock-check", { method: "PUT", body: { date, product, qty: value } });
    if (serverDB) serverDB.stockChecks = normalize({ stockChecks: data.stockChecks }).stockChecks;
    writeCache(serverDB);
    if (stockCheckSeq.get(date + "|" + nameKeyOf(product)) === seq) {
      const byDate = serverDB && serverDB.stockChecks ? serverDB.stockChecks[date] : null;
      const respKey = byDate ? Object.keys(byDate).find((n) => nameKeyOf(n) === nameKeyOf(product)) : undefined;
      applyStockCheckLocal(date, respKey || product, respKey ? byDate[respKey] : null);
    }
  } catch (e) {
    if (stockCheckSeq.get(date + "|" + nameKeyOf(product)) !== seq) return;
    /* Hoàn tác số kiểm tra vừa nhập, giữ nguyên dữ liệu còn lại. */
    applyStockCheckLocal(date, product, baseline && baseline.previous ? baseline.previous : null);
    renderPreserving();
    toast("Chưa lưu được tồn kiểm tra: " + friendlySaveError(e), "error");
  }
}
function saveForecastStockCheck(date, product, value, baseline, opts = {}) {
  const key = date + "|" + nameKeyOf(product);
  if (!stockCheckTimers.has(key) && !stockCheckPending.has(key)) {
    stockCheckOriginal.set(key, forecastStockCheckEntry(date, product));
  }
  const previous = stockCheckOriginal.get(key) || null;
  const entry = value === null ? null : {
    qty: Math.round(Math.max(0, num(value)) * 1000) / 1000,
    baseline: isFinite(Number(baseline)) ? Math.round(Number(baseline) * 1000) / 1000 : null
  };
  applyStockCheckLocal(date, product, entry);
  const seq = (stockCheckSeq.get(key) || 0) + 1;
  stockCheckSeq.set(key, seq);
  const send = () => {
    stockCheckPending.set(key, putStockCheck(date, product, value === null ? null : entry.qty, { previous }, seq)
      .finally(() => { stockCheckPending.delete(key); stockCheckOriginal.delete(key); }));
  };
  if (opts.immediate) { clearTimeout(stockCheckTimers.get(key)); stockCheckTimers.delete(key); send(); return; }
  /* Gõ từng ký tự chỉ cập nhật số trên màn hình, ngừng gõ mới ghi máy chủ. */
  clearTimeout(stockCheckTimers.get(key));
  stockCheckTimers.set(key, setTimeout(() => { stockCheckTimers.delete(key); send(); }, 600));
}
function flushForecastStockCheck(date, product) {
  const key = date + "|" + nameKeyOf(product);
  const timer = stockCheckTimers.get(key);
  if (!timer) return;
  clearTimeout(timer);
  stockCheckTimers.delete(key);
  const entry = forecastStockCheckEntry(date, product);
  const previous = stockCheckOriginal.get(key) || null;
  const seq = stockCheckSeq.get(key) || 0;
  stockCheckPending.set(key, putStockCheck(date, product, entry ? entry.qty : null, { previous }, seq)
    .finally(() => { stockCheckPending.delete(key); stockCheckOriginal.delete(key); }));
}
function clearForecastStockChecks(date) {
  const byDate = DB && DB.stockChecks ? DB.stockChecks[date] : null;
  const products = byDate ? Object.keys(byDate) : [];
  const previous = byDate ? JSON.parse(JSON.stringify(byDate)) : null;
  if (DB && DB.stockChecks) delete DB.stockChecks[date];
  (async () => {
    try {
      for (const product of products) {
        const key = date + "|" + nameKeyOf(product);
        clearTimeout(stockCheckTimers.get(key));
        stockCheckTimers.delete(key);
        stockCheckSeq.set(key, (stockCheckSeq.get(key) || 0) + 1);
        const data = await apiFetch("/api/stock-check", { method: "PUT", body: { date, product, qty: null } });
        if (serverDB) serverDB.stockChecks = normalize({ stockChecks: data.stockChecks }).stockChecks;
      }
      writeCache(serverDB);
    } catch (e) {
      if (DB && previous) { DB.stockChecks = DB.stockChecks || {}; DB.stockChecks[date] = previous; }
      renderPreserving();
      toast("Chưa bỏ được tồn kiểm tra: " + friendlySaveError(e), "error");
    }
  })();
}
function deliveryForecastRows(groups, date) {
  const byProduct = new Map();
  for (const g of groups) for (const r of g.rows) {
    if (isLump(r)) continue;
    const fkey = r.product + "|" + unitLabelOf(r);
    if (!byProduct.has(fkey)) {
      byProduct.set(fkey, { product: r.product, unit: unitLabelOf(r), orders: 0, ordered: 0, customers: new Map() });
    }
    const v = byProduct.get(fkey);
    const ordered = num(r.kgOrder) > 0 ? num(r.kgOrder) : num(r.kgReal);
    v.orders++;
    v.ordered += ordered;
    v.customers.set(g.name, (v.customers.get(g.name) || 0) + ordered);
  }
  return [...byProduct.values()].map((v) => {
    const isKg = v.unit === "kg";
    const bought = isKg ? sum(DB.purchases.filter((x) => x.product === v.product && !isLump(x) && x.date <= date),
      (x) => num(x.kgReal)) : 0;
    const damaged = isKg ? sum(DB.spoilage.filter((x) => x.product === v.product), (x) => num(x.damaged)) : 0;
    const soldBefore = isKg ? sum(DB.sales.filter((x) => x.product === v.product && !isLump(x) && x.date < date),
      kgRealOf) : 0;
    const ordered = Math.round(v.ordered * 1000) / 1000;
    const available = isKg ? Math.round((bought - damaged - soldBefore) * 1000) / 1000 : null;
    const checkEntry = isKg ? forecastStockCheckEntry(date, v.product) : null;
    const checked = checkEntry ? checkEntry.qty : null;
    const baseline = checkEntry ? checkEntry.baseline : null;
    /* Tồn hiệu dụng: số kiểm tra cộng phần tồn hệ thống đã đổi kể từ lúc kiểm tra. */
    const effectiveAvailable = checked === null ? available
      : Math.round((baseline === null ? checked : checked + (available - baseline)) * 1000) / 1000;
    const shortage = isKg ? Math.max(0, Math.round((ordered - effectiveAvailable) * 1000) / 1000) : 0;
    return {
      product: v.product, unit: v.unit,
      orders: v.orders,
      ordered,
      available,
      checked,
      baseline,
      effectiveAvailable,
      shortage,
      surplus: isKg ? Math.max(0, Math.round((effectiveAvailable - ordered) * 1000) / 1000) : 0,
      byCustomer: [...v.customers.entries()].map(([name, qty]) => ({ name, qty: Math.round(qty * 10) / 10 }))
    };
  }).sort((a, b) => b.shortage - a.shortage || a.product.localeCompare(b.product, "vi"));
}
/* Kéo thả bằng Pointer Events: dùng chung chuột máy tính và cảm ứng
   điện thoại. Chỉ kéo bằng tay cầm ⠿ để không cản cuộn trang; nút
   lên/xuống là đường dự phòng cho người không quen kéo. */
function bindDeliveryOrder(root) {
  root.querySelectorAll("[data-delivery-move]").forEach((b) => {
    b.addEventListener("click", () => moveDeliveryCustomer(root, b.dataset.deliveryCustomer, Number(b.dataset.deliveryMove)));
  });
  /* Kéo cả khối khách theo con trỏ: khối đang giữ nổi nhẹ, các khối
     còn lại trượt nhường chỗ ngay trong lúc kéo, thả xuống mới lưu
     thứ tự lên máy chủ. Tay cầm giữ pointer capture và touch-action
     none nên điện thoại kéo không cuộn trang ngoài ý muốn; kéo gần
     mép trên/dưới thì trang tự cuộn chậm để tới khách ở xa. */
  const deliveryGroupRows = (name) => [...root.querySelectorAll("[data-delivery-group]")]
    .filter((el) => el.dataset.deliveryGroup === name);
  root.querySelectorAll("[data-delivery-drag]").forEach((handle) => {
    const hoverName = handle.dataset.deliveryCustomer;
    handle.addEventListener("pointerenter", () => deliveryGroupRows(hoverName)
      .forEach((tr) => tr.classList.add("delivery-hover")));
    handle.addEventListener("pointerleave", () => deliveryGroupRows(hoverName)
      .forEach((tr) => tr.classList.remove("delivery-hover")));
    handle.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      const name = handle.dataset.deliveryCustomer;
      const names = deliveryOrderNamesFromDOM(root);
      if (names.length < 2) return;
      const list = handle.closest(".delivery-ship-list");
      if (!list) return;
      ev.preventDefault();
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const settleMs = reducedMotion ? 0 : 230;
      const scroller = window.innerWidth > 760 ? document.querySelector(".main") : null;
      const scrollOf = () => scroller ? scroller.scrollTop : window.scrollY;
      const startY = ev.clientY;
      const startScroll = scrollOf();
      const from = names.indexOf(name);
      let target = from;
      let delta = 0;
      let active = false;
      let settling = false;
      let lastClientY = ev.clientY;
      let raf = 0;
      const groups = names.map((n) => {
        const rows = deliveryGroupRows(n);
        const rects = rows.map((tr) => tr.getBoundingClientRect());
        const top = Math.min(...rects.map((r) => r.top));
        const bottom = Math.max(...rects.map((r) => r.bottom));
        return { name: n, rows, top, bottom, height: bottom - top, slot: bottom - top };
      });
      /* Chỗ trống phải đúng chiều cao khối đang kéo cộng khe giữa hai
         khối, kể cả khi khối đang kéo nằm cuối danh sách. */
      const listGap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
      groups.forEach((g) => { g.slot = g.height + listGap; });
      const dragged = groups[from];
      const minDelta = groups[0].top - dragged.top;
      const maxDelta = groups[groups.length - 1].bottom - dragged.bottom;

      const paint = () => {
        /* Không lấy tâm khối làm mốc: khối nhiều món rất cao, kéo xuống
           hết mức tâm của nó vẫn chưa qua tâm khối ngắn phía dưới nên
           khối dưới không bao giờ nhường chỗ. Lấy mép đang dẫn hướng:
           kéo xuống xét mép dưới, kéo lên xét mép trên; mép qua nửa
           khối kề bên là khối đó trượt nhường đúng một chỗ trống. */
        const edge = delta >= 0 ? dragged.bottom + delta : dragged.top + delta;
        target = groups.filter((g, i) => i !== from && edge > g.top + g.height / 2).length;
        groups.forEach((g, i) => {
          if (i === from) return;
          let shift = 0;
          if (from < target && i > from && i <= target) shift = -dragged.slot;
          if (from > target && i >= target && i < from) shift = dragged.slot;
          g.rows.forEach((tr) => {
            tr.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : "";
          });
        });
        dragged.rows.forEach((tr) => {
          tr.style.transform = `translate3d(0, ${delta}px, 0) scale(${reducedMotion ? 1 : 1.006})`;
        });
      };
      const updateFromPointer = () => {
        delta = Math.max(minDelta, Math.min(maxDelta,
          lastClientY - startY + (scrollOf() - startScroll)));
        paint();
      };
      const autoScroll = () => {
        raf = 0;
        if (!active || settling) return;
        const edge = 72;
        let step = 0;
        if (lastClientY < edge) step = -Math.ceil((edge - lastClientY) / 6);
        else if (lastClientY > window.innerHeight - edge) {
          step = Math.ceil((lastClientY - (window.innerHeight - edge)) / 6);
        }
        if (step) {
          if (scroller) scroller.scrollTop += step;
          else window.scrollBy(0, step);
          updateFromPointer();
        }
        raf = requestAnimationFrame(autoScroll);
      };
      const activate = () => {
        active = true;
        list.classList.add("delivery-drag-list");
        document.body.classList.add("delivery-drag-active");
        handle.classList.add("is-dragging");
        handle.setAttribute("aria-grabbed", "true");
        groups.forEach((g, i) => g.rows.forEach((tr) => {
          tr.classList.toggle("delivery-dragging", i === from);
          tr.classList.toggle("delivery-shift", i !== from);
          tr.classList.remove("delivery-hover");
        }));
        paint();
        raf = requestAnimationFrame(autoScroll);
      };
      const cleanup = () => {
        if (raf) cancelAnimationFrame(raf);
        list.classList.remove("delivery-drag-list");
        document.body.classList.remove("delivery-drag-active");
        handle.classList.remove("is-dragging");
        handle.removeAttribute("aria-grabbed");
        groups.forEach((g) => g.rows.forEach((tr) => {
          tr.classList.remove("delivery-dragging", "delivery-shift", "delivery-settling");
          tr.style.transform = "";
        }));
      };
      const finish = (commit) => {
        if (settling) return;
        if (!active) { cleanup(); return; }
        settling = true;
        if (raf) cancelAnimationFrame(raf);
        let settleDelta = 0;
        if (commit && target > from) {
          settleDelta = groups.slice(from + 1, target + 1).reduce((sum, g) => sum + g.slot, 0);
        } else if (commit && target < from) {
          settleDelta = -groups.slice(target, from).reduce((sum, g) => sum + g.slot, 0);
        }
        dragged.rows.forEach((tr) => {
          tr.classList.add("delivery-settling");
          tr.style.transform = `translate3d(0, ${settleDelta}px, 0) scale(1)`;
        });
        window.setTimeout(() => {
          const next = names.filter((n) => n !== name);
          next.splice(target, 0, name);
          cleanup();
          if (commit && next.join("\u0001") !== names.join("\u0001")) applyDeliveryOrder(next);
        }, settleMs);
      };
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* trình duyệt cũ: vẫn nghe trên document */ }
      const onMove = (e2) => {
        if (e2.pointerId !== ev.pointerId || settling) return;
        lastClientY = e2.clientY;
        if (!active && Math.abs(e2.clientY - startY) <= 4) return;
        e2.preventDefault();
        if (!active) activate();
        updateFromPointer();
      };
      const onUp = (e2) => {
        if (e2.pointerId !== ev.pointerId) return;
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        document.removeEventListener("pointercancel", onCancel);
        finish(true);
      };
      const onCancel = (e2) => {
        if (e2.pointerId !== ev.pointerId) return;
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        document.removeEventListener("pointercancel", onCancel);
        finish(false);
      };
      handle.addEventListener("pointermove", onMove, { passive: false });
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onCancel);
      document.addEventListener("pointermove", onMove, { passive: false });
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onCancel);
    });
  });
  const printBtn = root.querySelector("#deliveryPrintBtn");
  if (printBtn) printBtn.addEventListener("click", () => openDeliveryPrint());
  const tomorrowBtn = root.querySelector("#deliveryTomorrow");
  if (tomorrowBtn) tomorrowBtn.addEventListener("click", () => { deliveryDate = addDaysISO(todayISO(), 1); render(); });
  root.querySelectorAll("[data-delivery-tab]").forEach((b) => b.addEventListener("click", () => { deliveryTab = b.dataset.deliveryTab; renderPreserving(); }));
  const allNames = () => deliveryGroups(DB.sales.filter((x) => x.date === deliveryDate), deliveryDate).map((g) => g.name);
  const selectAll = root.querySelector("#deliverySelectAll");
  if (selectAll) selectAll.addEventListener("click", () => { delete deliverySelection[deliveryDate]; renderPreserving(); });
  const selectNone = root.querySelector("#deliverySelectNone");
  if (selectNone) selectNone.addEventListener("click", () => { deliverySelection[deliveryDate] = new Set(); renderPreserving(); });
  root.querySelectorAll("[data-delivery-select]").forEach((box) => box.addEventListener("change", () => {
    const names = allNames();
    const sel = deliverySelectedNames(deliveryDate, names.map((name) => ({ name })));
    if (box.checked) sel.add(box.dataset.deliverySelect); else sel.delete(box.dataset.deliverySelect);
    if (sel.size === names.length) delete deliverySelection[deliveryDate];
    else deliverySelection[deliveryDate] = sel;
    renderPreserving();
  }));
  root.querySelectorAll("[data-delivery-status-next]").forEach((b) => b.addEventListener("click", () =>
    setDeliveryStatus(b.dataset.deliveryCustomer, b.dataset.deliveryStatusNext)));
  root.querySelectorAll("[data-delivery-print-one]").forEach((b) => b.addEventListener("click", () =>
    openDeliveryPrint(b.dataset.deliveryPrintOne)));
  /* Sửa tồn kiểm tra sáng nay: tính lại ngay trên dòng và hai thẻ tổng
     mà không vẽ lại cả trang (giữ con trỏ đang gõ). Số kiểm tra chỉ
     lưu trên máy này, không ghi vào dữ liệu tồn gốc. */
  const forecastNeedHTML = (ordered, effectiveAvailable) => {
    const shortage = Math.max(0, Math.round((ordered - effectiveAvailable) * 10) / 10);
    const surplus = Math.max(0, Math.round((effectiveAvailable - ordered) * 10) / 10);
    return shortage > 0
      ? `<b class="delivery-import-kg">${kg(shortage)}</b>`
      : `<span class="pill green">Đủ hàng</span>${surplus > 0 ? `<div class="cell-note">Dư ${kg(surplus)}</div>` : ""}`;
  };
  const refreshForecastSummary = () => {
    let needTotal = 0, needKinds = 0;
    root.querySelectorAll("[data-forecast-row]").forEach((row) => {
      const ordered = num(row.dataset.forecastOrdered);
      const input = row.querySelector("[data-forecast-stock-check]");
      const raw = input ? input.value.trim() : "";
      const system = num(row.dataset.forecastSystem);
      const baselineRaw = row.dataset.forecastBaseline;
      const effective = raw === "" ? system
        : baselineRaw === "" || baselineRaw === undefined ? Math.max(0, num(raw))
        : Math.max(0, num(raw)) + (system - num(baselineRaw));
      const shortage = Math.max(0, Math.round((ordered - effective) * 10) / 10);
      needTotal += shortage;
      if (shortage > 0) needKinds++;
    });
    const totalEl = root.querySelector("#forecastNeedTotal");
    if (totalEl) totalEl.textContent = kg(Math.round(needTotal * 10) / 10);
    const noteEl = root.querySelector("#forecastNeedNote");
    if (noteEl) noteEl.textContent = needKinds ? `${needKinds} loại cần nhập` : "Đủ hàng, không cần nhập thêm";
    const copy = root.querySelector("#deliveryCopyForecast");
    if (copy) copy.disabled = !needKinds;
    const badge = root.querySelector("[data-delivery-tab='forecast'] .delivery-tab-badge");
    if (badge) { badge.textContent = needKinds; badge.hidden = !needKinds; }
  };
  root.querySelectorAll("[data-forecast-stock-check]").forEach((input) => {
    input.addEventListener("change", () => flushForecastStockCheck(deliveryDate, input.dataset.forecastStockCheck));
    input.addEventListener("input", () => {
      const row = input.closest("[data-forecast-row]");
      if (!row) return;
      const product = input.dataset.forecastStockCheck;
      const raw = input.value.trim();
      const valid = raw === "" || /^\d*(?:[.,]\d*)?$/.test(raw);
      input.classList.toggle("forecast-stock-invalid", !valid);
      input.setAttribute("aria-invalid", valid ? "false" : "true");
      if (!valid) return;
      const checked = raw === "" ? null : Math.round(Math.max(0, num(raw)) * 10) / 10;
      saveForecastStockCheck(deliveryDate, product, checked, num(row.dataset.forecastSystem));
      const system = num(row.dataset.forecastSystem);
      const ordered = num(row.dataset.forecastOrdered);
      /* Vừa sửa số kiểm tra: mốc baseline là tồn hệ thống hiện tại. */
      if (checked !== null) row.dataset.forecastBaseline = String(system);
      const effective = checked === null ? system : checked;
      const needCell = row.querySelector("[data-forecast-need]");
      if (needCell) needCell.innerHTML = forecastNeedHTML(ordered, effective);
      row.classList.toggle("delivery-short-row", ordered > effective);
      const diffEl = row.querySelector("[data-forecast-stock-diff]");
      if (diffEl) {
        if (checked === null) diffEl.textContent = "Chưa kiểm tra: tính theo tồn hệ thống";
        else if (checked === system) diffEl.textContent = "Khớp tồn hệ thống";
        else diffEl.textContent = `Lệch ${kg(Math.abs(Math.round((checked - system) * 10) / 10))} so với hệ thống`;
      }
      const resetBtn = row.querySelector("[data-forecast-stock-reset]");
      if (resetBtn) resetBtn.hidden = checked === null;
      const clearBtn = root.querySelector("#deliveryClearForecastChecks");
      if (clearBtn) clearBtn.hidden = ![...root.querySelectorAll("[data-forecast-stock-check]")].some((x) => x.value.trim() !== "");
      refreshForecastSummary();
    });
  });
  root.querySelectorAll("[data-forecast-stock-reset]").forEach((btn) => btn.addEventListener("click", () => {
    saveForecastStockCheck(deliveryDate, btn.dataset.forecastStockReset, null, null, { immediate: true });
    renderPreserving();
  }));
  const clearForecastBtn = root.querySelector("#deliveryClearForecastChecks");
  if (clearForecastBtn) clearForecastBtn.addEventListener("click", () => {
    clearForecastStockChecks(deliveryDate);
    renderPreserving();
    toast("Đã dùng lại tồn hệ thống để tính dự trù.", "success");
  });
  const copyBtn = root.querySelector("#deliveryCopyForecast");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    const groups = deliveryGroups(DB.sales.filter((x) => x.date === deliveryDate), deliveryDate);
    const forecastRows = deliveryForecastRows(groups, deliveryDate);
    const needImport = forecastRows.filter((r) => r.shortage > 0);
    const text = `Dự trù nhập hàng ngày ${dmy(deliveryDate)}:\n` +
      `Tổng cần giao (kg): ${kg(sum(forecastRows.filter((r) => r.unit === "kg"), (r) => r.ordered))} · Cần nhập sau trừ tồn: ${kg(sum(needImport, (r) => r.shortage))}\n` +
      needImport.map((r) => `- ${r.product}: cần giao ${kg(r.ordered)}, tồn hệ thống ${kg(r.available)}${r.checked === null ? "" : `, tồn kiểm tra ${kg(r.checked)}`}, cần nhập ${kg(r.shortage)}`).join("\n");
    try { await navigator.clipboard.writeText(text); toast("Đã sao chép danh sách cần nhập, dán gửi nhà cung cấp là được.", "success"); }
    catch (e) { toast("Chưa sao chép được, bạn chụp màn hình danh sách này nhé.", "error"); }
  });
}

/* Phiếu giao hàng in A4: một tờ nhiều khách theo thứ tự giao đã xếp,
   ô tích từng món khi soạn, hoá đơn tổng/ghi chú tô nổi bật. */
const DP_DEFAULTS = { cols: "auto", money: true, debt: true, contact: true, check: true, sign: false, noteHighlight: true };
let deliveryPrintOpts = (() => {
  try { return { ...DP_DEFAULTS, ...(JSON.parse(localStorage.getItem("vuaSiDeliveryPrintOpts") || "{}")) }; }
  catch (e) { return { ...DP_DEFAULTS }; }
})();
function saveDeliveryPrintOpts() {
  try { localStorage.setItem("vuaSiDeliveryPrintOpts", JSON.stringify(deliveryPrintOpts)); } catch (e) {}
}
function deliveryAutoCols(count) {
  // Giấy ngang A4: tận dụng bề ngang để nhìn tổng quan nhiều khách một màn
  if (count <= 1) return 1;
  if (count <= 2) return 2;
  if (count <= 6) return 3;
  return 4;
}
const DP_SHEET_W = 1123; // A4 ngang 297mm ở 96dpi
let deliveryPrintZoom = "fit"; // "fit" = vừa khung, hoặc hệ số phóng to
function fitDeliveryPrintPreview() {
  const wrap = $("#deliveryPrintWrap");
  if (!wrap) return;
  const scroll = wrap.querySelector(".dp-preview-scroll");
  const scaleBox = wrap.querySelector(".dp-sheet-scale");
  const sheet = wrap.querySelector(".dp-sheet");
  if (!scroll || !scaleBox || !sheet) return;
  const avail = Math.max(240, scroll.clientWidth - 28);
  const fitScale = Math.min(1, avail / DP_SHEET_W);
  const scale = deliveryPrintZoom === "fit" ? fitScale : deliveryPrintZoom;
  sheet.style.transform = `scale(${scale})`;
  scaleBox.style.width = `${DP_SHEET_W * scale}px`;
  scaleBox.style.height = `${sheet.offsetHeight * scale}px`;
  const label = wrap.querySelector("#deliveryPrintZoomLabel");
  if (label) label.textContent = deliveryPrintZoom === "fit" ? `Vừa khung · ${Math.round(scale * 100)}%` : `${Math.round(scale * 100)}%`;
}
function deliveryPrintSheetHTML(groups, date, cols, opts) {
  const allRows = groups.flatMap((g) => g.rows);
  const blocks = groups.map((g, gi) => {
    const total = sum(g.rows, saleTotal);
    const debt = sum(g.rows, saleDebt);
    const master = (DB.customers || []).find((c) => c.name === g.name) || {};
    const contact = opts.contact
      ? [master.phone, master.address].filter((x) => String(x || "").trim()).map((x) => esc(x)).join(" · ") : "";
    const items = g.rows.map((s) => {
      const special = opts.noteHighlight && (isLump(s) || String(s.note || "").trim());
      const qty = isLump(s)
        ? (opts.money ? money(saleTotal(s)) : "Hoá đơn tổng")
        : `${kg(s.kgReal)}<span class="dp-order">đặt ${kg(s.kgOrder)}</span>`;
      const name = isLump(s) ? `<span class="dp-lump">Hoá đơn tổng</span>` : esc(s.product);
      const note = String(s.note || "").trim() ? `<div class="dp-note">Lưu ý: ${esc(s.note)}</div>` : "";
      return `<li class="${special ? "dp-special" : ""}">
        ${opts.check ? `<span class="dp-check" aria-hidden="true"></span>` : ""}
        <span class="dp-item-main"><span class="dp-item-name">${name}</span>${note}</span>
        <span class="dp-qty">${qty}</span>
      </li>`;
    }).join("");
    const footParts = [];
    if (opts.money) footParts.push(`<span>Tổng phải thu <b>${money(total)}</b></span>`);
    if (opts.debt) footParts.push(`<span>${debt > 0 ? `Còn nợ <b class="dp-debt">${money(debt)}</b>` : `<b class="dp-paid">Đã trả đủ</b>`}</span>`);
    const foot = footParts.length ? `<div class="dp-foot">${footParts.join("")}</div>` : "";
    const sign = opts.sign ? `<div class="dp-receive">Ký nhận: ______________&emsp;Giờ giao: ______</div>` : "";
    return `<section class="dp-block" data-dp-customer="${esc(g.name)}">
      <header>${groups.length > 1 ? `<button type="button" class="dp-drag-handle" data-dp-drag aria-label="Kéo để đổi thứ tự giao của ${esc(g.name)}" title="Giữ và kéo để đổi thứ tự giao">⠿</button>` : ""}<span class="dp-seq">${gi + 1}</span><span class="dp-customer"><b>${esc(g.name)}</b>${contact ? `<small>${contact}</small>` : ""}</span><span class="dp-count">${g.rows.length} món</span></header>
      <ul>${items}</ul>${foot}${sign}
    </section>`;
  }).join("");
  return `<div class="dp-head">
      <div><h2>PHIẾU GIAO HÀNG</h2><p>Ngày giao ${dmy(date)}</p></div>
      <p class="dp-summary">${groups.length} khách · ${allRows.length} đơn · ${kg(sum(allRows, kgRealOf))} cân thực</p>
    </div>
    <div class="dp-grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${blocks}</div>
    <p class="dp-sign">Người soạn ký: ____________________&emsp;Người giao ký: ____________________</p>`;
}
let deliveryPrintOnly = "";
/* Kéo khối khách ngay trong xem trước phiếu: phiếu đang thu nhỏ theo
   khung nên quãng kéo phải chia cho tỉ lệ zoom để khối đi đúng theo
   con trỏ/ngón tay ở mọi mức phóng. Các khối còn lại trượt sang ô
   trống, số thứ tự đổi ngay; thả xuống mới lưu thứ tự lên máy chủ,
   đồng bộ với bước Đi giao. Chỉ kéo bằng tay cầm ⠿ để không xung đột
   cuộn xem phiếu; tay cầm không hiện trên bản in/PDF. */
function commitDeliveryPrintOrder(displayedNames) {
  const allNames = deliveryGroups(DB.sales.filter((s) => s.date === deliveryDate), deliveryDate)
    .map((g) => g.name);
  const displayed = new Set(displayedNames);
  let i = 0;
  /* Phiếu chỉ gồm khách đã gom: giữ nguyên vị trí khách chưa gom,
     chỉ đổi thứ tự tương đối của khách đang hiện trên phiếu. */
  const fullNames = allNames.map((name) => displayed.has(name) ? displayedNames[i++] : name);
  if (fullNames.join("\u0001") === allNames.join("\u0001")) return false;
  applyDeliveryOrder(fullNames);
  renderDeliveryPrintPreview();
  return true;
}
function bindDeliveryPrintDrag(wrap) {
  const grid = wrap.querySelector(".dp-grid");
  const sheet = wrap.querySelector(".dp-sheet");
  const scroller = wrap.querySelector(".dp-preview-scroll");
  if (!grid || !sheet || !scroller) return;
  grid.querySelectorAll("[data-dp-drag]").forEach((handle) => {
    const block = handle.closest(".dp-block");
    const name = block && block.dataset.dpCustomer;
    handle.addEventListener("keydown", (ev) => {
      const delta = (ev.key === "ArrowLeft" || ev.key === "ArrowUp") ? -1
        : (ev.key === "ArrowRight" || ev.key === "ArrowDown") ? 1 : 0;
      if (!delta) return;
      ev.preventDefault();
      const names = [...grid.querySelectorAll(".dp-block")].map((el) => el.dataset.dpCustomer);
      const from = names.indexOf(name);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= names.length) return;
      [names[from], names[to]] = [names[to], names[from]];
      if (commitDeliveryPrintOrder(names)) {
        const again = wrap.querySelector(`[data-dp-customer="${CSS.escape(name)}"] [data-dp-drag]`);
        if (again) again.focus({ preventScroll: true });
      }
    });
    handle.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      const blocks = [...grid.querySelectorAll(".dp-block")];
      const names = blocks.map((el) => el.dataset.dpCustomer);
      const from = names.indexOf(name);
      if (from < 0 || blocks.length < 2) return;
      ev.preventDefault();
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const settleMs = reducedMotion ? 0 : 230;
      const scale = sheet.offsetWidth ? sheet.getBoundingClientRect().width / sheet.offsetWidth : 1;
      const gridRect = grid.getBoundingClientRect();
      const slots = blocks.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          left: (r.left - gridRect.left) / scale,
          top: (r.top - gridRect.top) / scale,
          width: r.width / scale,
          height: r.height / scale
        };
      });
      const gridW = gridRect.width / scale;
      const gridH = gridRect.height / scale;
      const draggedSlot = slots[from];
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startScrollLeft = scroller.scrollLeft;
      const startScrollTop = scroller.scrollTop;
      let lastClientX = ev.clientX;
      let lastClientY = ev.clientY;
      let deltaX = 0;
      let deltaY = 0;
      let target = from;
      let active = false;
      let settling = false;
      let raf = 0;

      const paint = (forceTarget) => {
        if (forceTarget === undefined) {
          const cx = draggedSlot.left + draggedSlot.width / 2 + deltaX;
          const cy = draggedSlot.top + draggedSlot.height / 2 + deltaY;
          let best = Infinity;
          slots.forEach((slot, i) => {
            const dx = cx - (slot.left + slot.width / 2);
            const dy = cy - (slot.top + slot.height / 2);
            const dist = dx * dx + dy * dy;
            if (dist < best) { best = dist; target = i; }
          });
        } else target = forceTarget;
        const provisional = names.filter((n) => n !== name);
        provisional.splice(target, 0, name);
        blocks.forEach((el, i) => {
          const seq = el.querySelector(".dp-seq");
          if (seq) seq.textContent = provisional.indexOf(names[i]) + 1;
          if (i === from) return;
          const slot = slots[provisional.indexOf(names[i])];
          el.style.transform = `translate3d(${slot.left - slots[i].left}px, ${slot.top - slots[i].top}px, 0)`;
        });
        block.style.transform = `translate3d(${deltaX}px, ${deltaY}px, 0) scale(${reducedMotion ? 1 : 1.012})`;
      };
      const updateFromPointer = () => {
        deltaX = Math.max(-draggedSlot.left, Math.min(gridW - draggedSlot.left - draggedSlot.width,
          (lastClientX - startX + (scroller.scrollLeft - startScrollLeft)) / scale));
        deltaY = Math.max(-draggedSlot.top, Math.min(gridH - draggedSlot.top - draggedSlot.height,
          (lastClientY - startY + (scroller.scrollTop - startScrollTop)) / scale));
        paint();
      };
      const autoScroll = () => {
        raf = 0;
        if (!active || settling) return;
        const box = scroller.getBoundingClientRect();
        const edge = 44;
        let stepX = 0;
        let stepY = 0;
        if (lastClientX < box.left + edge) stepX = -Math.ceil((box.left + edge - lastClientX) / 5);
        else if (lastClientX > box.right - edge) stepX = Math.ceil((lastClientX - (box.right - edge)) / 5);
        if (lastClientY < box.top + edge) stepY = -Math.ceil((box.top + edge - lastClientY) / 5);
        else if (lastClientY > box.bottom - edge) stepY = Math.ceil((lastClientY - (box.bottom - edge)) / 5);
        if (stepX || stepY) {
          scroller.scrollLeft += stepX;
          scroller.scrollTop += stepY;
          updateFromPointer();
        }
        raf = requestAnimationFrame(autoScroll);
      };
      const activate = () => {
        active = true;
        grid.classList.add("dp-drag-grid");
        document.body.classList.add("delivery-drag-active");
        handle.classList.add("is-dragging");
        handle.setAttribute("aria-grabbed", "true");
        blocks.forEach((el, i) => {
          el.classList.toggle("dp-dragging", i === from);
          el.classList.toggle("dp-shift", i !== from);
        });
        paint();
        raf = requestAnimationFrame(autoScroll);
      };
      const cleanup = () => {
        if (raf) cancelAnimationFrame(raf);
        grid.classList.remove("dp-drag-grid");
        document.body.classList.remove("delivery-drag-active");
        handle.classList.remove("is-dragging");
        handle.removeAttribute("aria-grabbed");
        blocks.forEach((el, i) => {
          el.classList.remove("dp-dragging", "dp-shift", "dp-settling");
          el.style.transform = "";
          const seq = el.querySelector(".dp-seq");
          if (seq) seq.textContent = i + 1;
        });
      };
      const finish = (commit) => {
        if (settling) return;
        if (!active) { cleanup(); return; }
        settling = true;
        if (raf) cancelAnimationFrame(raf);
        if (!commit) paint(from);
        const slot = slots[commit ? target : from];
        block.classList.add("dp-settling");
        block.style.transform = `translate3d(${slot.left - draggedSlot.left}px, ${slot.top - draggedSlot.top}px, 0) scale(1)`;
        window.setTimeout(() => {
          const next = names.filter((n) => n !== name);
          next.splice(target, 0, name);
          cleanup();
          if (commit) commitDeliveryPrintOrder(next);
        }, settleMs);
      };
      try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* trình duyệt cũ: vẫn nghe trên document */ }
      const detach = () => {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onCancel);
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        document.removeEventListener("pointercancel", onCancel);
      };
      const onMove = (e2) => {
        if (e2.pointerId !== ev.pointerId || settling) return;
        lastClientX = e2.clientX;
        lastClientY = e2.clientY;
        if (!active && Math.hypot(e2.clientX - startX, e2.clientY - startY) <= 4) return;
        e2.preventDefault();
        if (!active) activate();
        updateFromPointer();
      };
      const onUp = (e2) => {
        if (e2.pointerId !== ev.pointerId) return;
        detach();
        finish(true);
      };
      const onCancel = (e2) => {
        if (e2.pointerId !== ev.pointerId) return;
        detach();
        finish(false);
      };
      handle.addEventListener("pointermove", onMove, { passive: false });
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onCancel);
      document.addEventListener("pointermove", onMove, { passive: false });
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onCancel);
    });
  });
}
function renderDeliveryPrintPreview() {
  const wrap = $("#deliveryPrintWrap");
  if (!wrap) return;
  const rows = DB.sales.filter((s) => s.date === deliveryDate);
  const allGroups = deliveryGroups(rows, deliveryDate);
  const selected = deliverySelectedNames(deliveryDate, allGroups);
  const groups = deliveryPrintOnly
    ? allGroups.filter((g) => g.name === deliveryPrintOnly)
    : allGroups.filter((g) => selected.has(g.name));
  const cols = deliveryPrintOpts.cols === "auto" ? deliveryAutoCols(groups.length)
    : Math.max(1, Math.min(4, Number(deliveryPrintOpts.cols) || 1));
  const sheet = wrap.querySelector(".dp-sheet");
  sheet.className = `dp-sheet dp-cols-${cols}`;
  sheet.innerHTML = deliveryPrintSheetHTML(groups, deliveryDate, cols, deliveryPrintOpts);
  bindDeliveryPrintDrag(wrap);
  const meta = wrap.querySelector("#deliveryPrintMeta");
  if (meta) meta.textContent = `${groups.length} khách đã gom · ${cols} cột · giấy ngang A4`;
  let pageStyle = $("#deliveryPageStyle");
  if (!pageStyle) {
    pageStyle = document.createElement("style");
    pageStyle.id = "deliveryPageStyle";
    document.head.appendChild(pageStyle);
  }
  pageStyle.textContent = `@media print { @page { size: A4 landscape; margin: 8mm; } }`;
  requestAnimationFrame(fitDeliveryPrintPreview);
}
function closeDeliveryPrint() {
  const wrap = $("#deliveryPrintWrap");
  if (wrap) wrap.remove();
  document.body.classList.remove("printing-delivery");
}
function openDeliveryPrint(onlyCustomer = "") {
  deliveryPrintOnly = onlyCustomer || "";
  deliveryPrintZoom = "fit";
  closeDeliveryPrint();
  const o = deliveryPrintOpts;
  const check = (key, label, hint = "") => `<label class="dp-opt"><input type="checkbox" data-dp-opt="${key}" ${o[key] ? "checked" : ""}><span><b>${label}</b>${hint ? `<small>${hint}</small>` : ""}</span></label>`;
  const wrap = document.createElement("div");
  wrap.id = "deliveryPrintWrap";
  wrap.className = "modal-wrap delivery-print-wrap";
  wrap.innerHTML = `<div class="modal delivery-print-modal" role="dialog" aria-modal="true" aria-labelledby="deliveryPrintTitle">
    <div class="modal-head"><div><h2 id="deliveryPrintTitle">In phiếu giao hàng${deliveryPrintOnly ? " — " + esc(deliveryPrintOnly) : ""}</h2>
      <p class="dp-meta" id="deliveryPrintMeta"></p></div>
      <button type="button" class="icon-btn" id="deliveryPrintClose" aria-label="Đóng">✕</button></div>
    <div class="dp-layout">
      <aside class="dp-panel" aria-label="Lựa chọn hiển thị trên phiếu">
        <h3>Hiện trên phiếu</h3>
        <label class="dp-cols-label">Số cột
          <select id="deliveryPrintCols">
            <option value="auto">Tự động</option><option value="1">1 cột</option>
            <option value="2">2 cột</option><option value="3">3 cột</option><option value="4">4 cột</option>
          </select>
        </label>
        ${check("money", "Tổng tiền từng khách")}
        ${check("debt", "Còn nợ / đã trả đủ")}
        ${check("contact", "Số điện thoại, địa chỉ", "Chỉ hiện khi khách đã nhập")}
        ${check("check", "Ô tích soạn từng món")}
        ${check("sign", "Ô ký nhận, giờ giao")}
        ${check("noteHighlight", "Ghi chú nổi bật", "Tô vàng hoá đơn tổng và lưu ý")}
        <p class="dp-hint">Tự nhớ lựa chọn cho lần in sau</p>
        <div class="dp-actions">
          <button type="button" class="btn dp-print-btn" id="deliveryPrintGo">In phiếu</button>
          <button type="button" class="btn ghost" id="deliveryPrintPdf">Lưu PDF</button>
          <button type="button" class="btn ghost" id="deliveryPrintCancel">Đóng</button>
        </div>
        <p class="dp-hint">Lưu PDF: trong hộp in chọn “Lưu dưới dạng PDF” để gửi Zalo. Phiếu in khổ ngang A4.</p>
      </aside>
      <div class="dp-preview-col">
        <div class="dp-zoom-bar">
          <span class="dp-zoom-title">Xem tổng quan giấy ngang · kéo ⠿ trên phiếu để đổi thứ tự</span>
          <span class="dp-zoom-btns">
            <button type="button" class="btn small ghost" id="deliveryPrintZoomOut" aria-label="Thu nhỏ phiếu">− Thu nhỏ</button>
            <button type="button" class="btn small ghost" id="deliveryPrintZoomFit">Vừa khung</button>
            <button type="button" class="btn small ghost" id="deliveryPrintZoomIn" aria-label="Phóng to phiếu">+ Phóng to</button>
            <b id="deliveryPrintZoomLabel"></b>
          </span>
        </div>
        <p class="dp-rotate-hint">Điện thoại: xoay ngang máy để xem tổng quan rõ hơn, hoặc bấm Phóng to rồi giữ tay cầm ⠿ kéo đổi thứ tự khách.</p>
        <div class="dp-preview-scroll"><div class="dp-sheet-scale"><div class="dp-sheet"></div></div></div>
      </div>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  const colsSel = wrap.querySelector("#deliveryPrintCols");
  colsSel.value = o.cols;
  colsSel.addEventListener("change", () => { deliveryPrintOpts.cols = colsSel.value; saveDeliveryPrintOpts(); renderDeliveryPrintPreview(); });
  wrap.querySelectorAll("[data-dp-opt]").forEach((box) => box.addEventListener("change", () => {
    deliveryPrintOpts[box.dataset.dpOpt] = box.checked;
    saveDeliveryPrintOpts();
    renderDeliveryPrintPreview();
  }));
  wrap.querySelector("#deliveryPrintClose").addEventListener("click", closeDeliveryPrint);
  wrap.querySelector("#deliveryPrintCancel").addEventListener("click", closeDeliveryPrint);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) closeDeliveryPrint(); });
  const doPrint = () => {
    document.body.classList.add("printing-delivery");
    const cleanup = () => {
      document.body.classList.remove("printing-delivery");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    setTimeout(() => window.print(), 60);
    setTimeout(cleanup, 4000);
  };
  wrap.querySelector("#deliveryPrintGo").addEventListener("click", doPrint);
  wrap.querySelector("#deliveryPrintPdf").addEventListener("click", doPrint);
  const currentScale = () => {
    const sheet = wrap.querySelector(".dp-sheet");
    const m = /scale\(([\d.]+)\)/.exec(sheet.style.transform || "");
    return m ? Number(m[1]) : 1;
  };
  wrap.querySelector("#deliveryPrintZoomFit").addEventListener("click", () => { deliveryPrintZoom = "fit"; fitDeliveryPrintPreview(); });
  wrap.querySelector("#deliveryPrintZoomIn").addEventListener("click", () => { deliveryPrintZoom = Math.min(2, currentScale() * 1.3); fitDeliveryPrintPreview(); });
  wrap.querySelector("#deliveryPrintZoomOut").addEventListener("click", () => { deliveryPrintZoom = Math.max(0.2, currentScale() / 1.3); fitDeliveryPrintPreview(); });
  renderDeliveryPrintPreview();
}
window.addEventListener("resize", () => { if (deliveryPrintZoom === "fit") fitDeliveryPrintPreview(); });

function viewDelivery() {
  if (!deliveryDate) deliveryDate = todayISO();
  const rows = DB.sales.filter((s) => s.date === deliveryDate);
  const groups = deliveryGroups(rows, deliveryDate);
  const selected = deliverySelectedNames(deliveryDate, groups);
  const selGroups = groups.filter((g) => selected.has(g.name));
  const selRows = selGroups.flatMap((g) => g.rows);
  const pack = deliveryPackRows(selGroups);
  const forecast = deliveryForecastRows(groups, deliveryDate);
  const needImport = forecast.filter((r) => r.shortage > 0);
  const lumpCount = selRows.filter(isLump).length;

  const packHTML = pack.length ? `<div class="card delivery-pack-card"><h3>Hàng cần lấy / soạn theo loại</h3>
    <p class="delivery-order-hint">Cần soạn tính kg cân thực, món chưa cân tính kg đặt. Tồn vựa đã trừ hàng bán ngoài chuyến này.</p>
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Cần soạn", num: true }, { label: "Tồn vựa", num: true }, { label: "Đủ / thiếu" }],
      pack.map((r) => `<tr class="${r.shortage > 0 ? "delivery-short-row" : ""}">${cells([
        { label: "Loại rau củ", html: `<div class="forecast-product-head"><b>${esc(r.product)}</b><span class="cell-note">${r.byCustomer.length} khách · ${r.orders} đơn</span></div><div class="forecast-customers">${r.byCustomer.map((c) => `<span class="delivery-chip">${esc(c.name)} · ${qtyUnitText(c.need, r.unit)}${c.weighed ? "" : " (chưa cân)"}</span>`).join(" ")}</div>`, wrap: true, pri: 1 },
        { label: "Cần soạn", num: true, pri: 2, html: `<b class="forecast-ordered-kg">${qtyUnitText(r.need, r.unit)}</b><div class="cell-note">cân ${qtyUnitText(r.kgReal, r.unit)} · đặt ${qtyUnitText(r.kgOrder, r.unit)}</div>` },
        { label: "Tồn vựa", num: true, pri: 3, html: r.available === null ? `<span class="cell-note pack-check-note">Kiểm tra<br>tồn tay</span>` : kg(Math.max(0, r.available)) },
        { label: "Đủ / thiếu", pri: 4, html: r.available === null ? `<span class="pill orange pack-check-pill" title="Kiểm tra tồn ${esc(r.unit)}">Kiểm tra<br>tồn</span>` : r.shortage > 0 ? `<span class="pill orange pack-short-pill">Thiếu ${kg(r.shortage)}</span>` : `<span class="pill green">Đủ hàng</span>` }
      ])}</tr>`).join(""), "", { noActions: true, className: "delivery-pack-table" })}
    ${lumpCount ? `<p class="delivery-order-hint" style="margin-top:10px">Có ${lumpCount} hoá đơn tổng trong chuyến này: xem ghi chú ở danh sách đi giao và trên phiếu in, không tính kg soạn.</p>` : ""}
  </div>` : `<div class="card"><p class="empty">Chưa chọn khách nào, hoặc chuyến này chỉ có hoá đơn tổng. Tích chọn khách ở bước Đi giao để xem hàng cần soạn.</p></div>`;

  const forecastCheckedCount = forecast.filter((r) => r.checked !== null).length;
  const forecastHTML = forecast.length ? `<div class="card delivery-forecast-card">
    <div class="delivery-forecast-head">
      <div>
        <h3>Dự trù nhập hàng ngày ${dmy(deliveryDate)}</h3>
        <p class="delivery-order-hint">Chỉ tính dự trù, không đổi tồn gốc, không cộng dự phòng.</p>
      </div>
      <button class="btn small ghost" id="deliveryClearForecastChecks" type="button" ${forecastCheckedCount ? "" : "hidden"}>Dùng lại tồn hệ thống</button>
    </div>
    <div class="forecast-summary" aria-label="Hai con số dự trù">
      <div class="forecast-summary-card forecast-total-card">
        <span>Tổng cần giao</span>
        <b>${kg(sum(forecast.filter((r) => r.unit === "kg"), (r) => r.ordered))}</b>
        <small>${forecast.length} loại · ${groups.length} khách</small>
      </div>
      <div class="forecast-summary-card forecast-need-card">
        <span>Cần nhập sau trừ tồn</span>
        <b id="forecastNeedTotal">${kg(sum(needImport, (r) => r.shortage))}</b>
        <small id="forecastNeedNote">${needImport.length ? `${needImport.length} loại cần nhập` : "Đủ hàng, không cần nhập thêm"}</small>
      </div>
    </div>
    ${forecast.some((r) => r.unit !== "kg") ? `<details class="forecast-nonkg"><summary><span>Ngoài kg: ${forecast.filter((r) => r.unit !== "kg").length} loại</span><span>Xem chi tiết</span></summary><div class="forecast-nonkg-list">${forecast.filter((r) => r.unit !== "kg").map((r) => `<span class="delivery-chip">${esc(r.product)} · ${qtyUnitText(r.ordered, r.unit)}</span>`).join("")}</div></details>` : ""}
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Cần giao", num: true }, { label: "Tồn hệ thống", num: true }, { label: "Tồn kiểm tra", num: true }, { label: "Cần nhập", num: true }],
      forecast.map((r) => `<tr class="${r.shortage > 0 ? "delivery-short-row" : ""}" data-forecast-row data-forecast-ordered="${r.ordered}" data-forecast-system="${r.available}" data-forecast-baseline="${r.baseline === null || r.baseline === undefined ? "" : r.baseline}">${cells([
        { label: "Loại rau củ", html: `<div class="forecast-product-head"><b>${esc(r.product)}</b><span class="cell-note">${r.byCustomer.length} khách · ${r.orders} đơn</span></div><div class="forecast-customers">${r.byCustomer.map((c) => `<span class="delivery-chip">${esc(c.name)} · ${qtyUnitText(c.qty, r.unit)}</span>`).join(" ")}</div>`, wrap: true, pri: 1 },
        { label: "Cần giao", num: true, pri: 2, html: `<b class="forecast-ordered-kg">${qtyUnitText(r.ordered, r.unit)}</b>` },
        { label: "Tồn hệ thống", num: true, pri: 3, html: r.available === null ? `<span class="cell-note">Không tính vào tồn kg</span>` : `${kg(r.available)}${r.available < 0 ? `<div class="cell-note">Tồn đang âm</div>` : ""}` },
        { label: "Tồn kiểm tra", num: true, pri: 4, html: r.available === null ? `<span class="cell-note pack-check-note">Kiểm tra tồn<br>${esc(r.unit)} bằng tay</span>` : `<span class="forecast-stock-check"><input type="text" inputmode="decimal" autocomplete="off" data-forecast-stock-check="${esc(r.product)}" value="${r.checked === null ? "" : String(r.checked).replace(".", ",")}" placeholder="${String(Math.max(0, r.available)).replace(".", ",")}" aria-label="Tồn kiểm tra sáng nay của ${esc(r.product)} tính bằng kg"><span>kg</span></span><div class="cell-note" data-forecast-stock-diff>${r.checked === null ? "Chưa kiểm tra: tính theo tồn hệ thống" : Math.round((r.effectiveAvailable - r.available) * 10) === 0 ? "Khớp tồn hệ thống" : `Lệch ${kg(Math.abs(Math.round((r.effectiveAvailable - r.available) * 10) / 10))} so với hệ thống`}</div><button class="forecast-stock-reset" type="button" data-forecast-stock-reset="${esc(r.product)}" ${r.checked === null ? "hidden" : ""}>Về tồn hệ thống</button>` },
        { label: "Cần nhập", num: true, pri: 5, html: r.available === null ? `<span class="pill orange pack-check-pill" title="Kiểm tra tồn ${esc(r.unit)}">Kiểm tra<br>tồn</span>` : `<span data-forecast-need>${r.shortage > 0
          ? `<b class="delivery-import-kg">${kg(r.shortage)}</b>`
          : `<span class="pill green">Đủ hàng</span>${r.surplus > 0 ? `<div class="cell-note">Dư ${kg(r.surplus)}</div>` : ""}`}</span>` }
      ])}</tr>`).join(""), "", { noActions: true, className: "delivery-forecast-table" })}
    <button class="btn delivery-copy-btn" id="deliveryCopyForecast" type="button" ${needImport.length ? "" : "disabled"}>Sao chép danh sách cần nhập</button>
    ${needImport.length ? "" : `<p class="delivery-ok" style="margin-top:14px">Đủ hàng cho ngày ${dmy(deliveryDate)}, không cần nhập thêm.</p>`}
    ${lumpCount ? `<p class="delivery-order-hint" style="margin-top:10px">Hoá đơn tổng không có kg nên không tính vào dự trù.</p>` : ""}
  </div>` : `<div class="card"><p class="empty">Chưa có đơn đặt hàng ngày ${dmy(deliveryDate)} để dự trù nhập. Ghi đơn bán đúng ngày giao ở mục Bán sỉ, hoặc chọn ngày giao khác ở trên.</p></div>`;
  const orders = groups.map((g, gi) => {
    const status = deliveryStatusOf(g, deliveryDate);
    const st = DELIVERY_STATUS[status];
    const phone = customerPhone(g.name);
    const checked = selected.has(g.name);
    const total = sum(g.rows, saleTotal);
    const debt = sum(g.rows, saleDebt);
    const kgReal = sum(g.rows, kgRealOf);
    const kgOrder = sum(g.rows, kgOrderOf);
    const items = g.rows.map((s) => `<div class="delivery-item">
        <div class="delivery-item-product">${productCell(s)}</div>
        <div class="delivery-item-kg">${isLump(s) ? "—" : `${qtyTextOf(s, "kgReal")}<span>đặt ${qtyTextOf(s, "kgOrder")}</span>`}</div>
        <div class="delivery-item-money"><span>Tổng</span><b>${money(saleTotal(s))}</b></div>
        <div class="delivery-item-debt"><span>Còn nợ</span>${saleDebt(s) > 0 ? `<b class="debt">${money(saleDebt(s))}</b>` : `<b class="delivery-paid">Đã trả đủ</b>`}</div>
        <div class="delivery-item-menu">${rowMenuBtn("sales", s.id)}</div>
      </div>`).join("");
    return `<article data-delivery-group="${esc(g.name)}" class="delivery-customer-card${checked ? "" : " delivery-unselected"}">
      <header class="delivery-customer-head">
        <span class="delivery-order" data-delivery-customer="${esc(g.name)}">
          <label class="delivery-select" title="Tích để gom khách này vào chuyến"><input type="checkbox" data-delivery-select="${esc(g.name)}" ${checked ? "checked" : ""} aria-label="Gom ${esc(g.name)} vào chuyến giao"></label>
          <button type="button" class="delivery-drag" data-delivery-drag data-delivery-customer="${esc(g.name)}" aria-label="Kéo để đổi thứ tự giao của ${esc(g.name)}" title="Kéo để đổi thứ tự giao">⠿</button>
          <span class="delivery-seq" aria-label="Thứ tự giao ${gi + 1}">${gi + 1}</span>
          <span class="delivery-move-btns">
            <button type="button" data-delivery-move="-1" data-delivery-customer="${esc(g.name)}" ${gi === 0 ? "disabled" : ""} aria-label="Đưa ${esc(g.name)} lên giao trước">↑</button>
            <button type="button" data-delivery-move="1" data-delivery-customer="${esc(g.name)}" ${gi === groups.length - 1 ? "disabled" : ""} aria-label="Đưa ${esc(g.name)} xuống giao sau">↓</button>
          </span>
        </span>
        <div class="delivery-customer-name">
          <b>${esc(g.name)}</b>
          <span>${g.rows.length} món · ${kg(kgReal)} cân thực${kgOrder ? ` · đặt ${kg(kgOrder)}` : ""}</span>
        </div>
        <div class="delivery-customer-summary">
          <span><small>Tổng phải thu</small><b>${money(total)}</b></span>
          <span><small>Còn nợ</small>${debt > 0 ? `<b class="debt">${money(debt)}</b>` : `<b class="delivery-paid">Đã trả đủ</b>`}</span>
        </div>
        <div class="delivery-customer-status">
          <span class="pill ${st.cls}">${st.label}</span>
          <span class="delivery-actions">
            ${st.next ? `<button type="button" class="btn small delivery-next-btn" data-delivery-status-next="${st.next}" data-delivery-customer="${esc(g.name)}">${st.nextLabel}</button>` : ""}
            ${phone ? `<a class="btn small ghost" href="tel:${esc(phone)}">Gọi</a><a class="btn small ghost" href="https://zalo.me/${esc(phone.replace(/^\+84/, "0"))}" target="_blank" rel="noopener">Zalo</a>` : ""}
            <button type="button" class="btn small ghost" data-delivery-print-one="${esc(g.name)}">In phiếu</button>
          </span>
        </div>
      </header>
      <div class="delivery-items" aria-label="Các món của ${esc(g.name)}">${items}</div>
    </article>`;
  }).join("");

  const shipHTML = `<div class="card delivery-ship-card">
      <div class="delivery-ship-head">
        <div class="delivery-ship-title">
          <h3>Danh sách đi giao ngày ${dmy(deliveryDate)}</h3>
          <p class="delivery-order-hint">Tích khách để gom chuyến. Kéo ⠿ để sắp thứ tự giao. Bấm nút xanh để chuyển Chờ cân → Đã chốt cân → Đang giao → Đã giao.</p>
        </div>
        <div class="delivery-select-actions" aria-label="Chọn khách gom chuyến">
          <button type="button" class="btn small ghost" id="deliverySelectAll" ${groups.length && selGroups.length < groups.length ? "" : "disabled"}>Tích tất cả</button>
          <button type="button" class="btn small ghost" id="deliverySelectNone" ${selGroups.length ? "" : "disabled"}>Bỏ tích hết</button>
        </div>
      </div>
      <div class="delivery-ship-list">${orders}</div>
    </div>`;

  const tabBtn = (key, label, badge = "") =>
    `<button type="button" class="delivery-tab${deliveryTab === key ? " active" : ""}" data-delivery-tab="${key}">${label}${badge}</button>`;
  return `<div class="toolbar">
      <label for="deliveryDate"><b>Ngày giao</b></label>
      ${dateInputHTML("deliveryDate", deliveryDate)}
      <button class="btn today-btn" id="deliveryToday">Hôm nay</button>
      <button class="btn ghost" id="deliveryTomorrow">Ngày mai</button>
      <span class="pill green">Đã gom ${selGroups.length}/${groups.length} khách · ${selRows.length} đơn · ${kg(sum(selRows, kgRealOf))} cân thực</span>
      <button class="btn delivery-print-open" id="deliveryPrintBtn" type="button" ${selRows.length ? "" : "disabled"}>In phiếu giao hàng</button>
    </div>
    <div class="delivery-tabs-row">
      <div class="delivery-tabs" role="tablist">
        ${tabBtn("forecast", "1 · Dự trù nhập", ` <span class="delivery-tab-badge" ${needImport.length ? "" : "hidden"}>${needImport.length}</span>`)}
        ${tabBtn("pack", "2 · Soạn hàng")}
        ${tabBtn("ship", "3 · Đi giao")}
      </div>
    </div>
    ${rows.length ? (deliveryTab === "forecast" ? forecastHTML : deliveryTab === "ship" ? shipHTML : packHTML)
      : `<div class="card"><p class="empty">Chưa có đơn giao ngày ${dmy(deliveryDate)}. Ghi đơn ở mục Bán sỉ đúng ngày giao, hoặc chọn ngày khác ở trên.</p></div>`}`;
}

/* Thẻ "Việc cần làm tiếp theo" cạnh biểu đồ nửa chiều ngang: chốt việc từ dữ liệu thật */
function nextActionsCard(title, summaryHTML, itemsHTML, buttonHTML = "") {
  return `<div class="card next-actions"><h3>${esc(title)}</h3>
    <p class="next-summary">${summaryHTML}</p>
    <ul class="next-list">${itemsHTML}</ul>
    ${buttonHTML}</div>`;
}
const nextItem = (level, name, text) =>
  `<li class="next-item ${level}"><span class="next-dot" aria-hidden="true"></span><span><b>${esc(name)}:</b> ${text}</span></li>`;

function debtNextActionsHTML() {
  const customers = allCustomers().filter((c) => c.debt > 0);
  const totalDebt = sum(customers, (c) => c.debt);
  const scored = customers.map((c) => {
    const st = c.status || {};
    const score = (st.key === "overdue" ? 120 + Math.min(30, st.overdueDays) : 0)
      + (st.key === "due" ? 110 : 0)
      + (st.key === "soon" ? 80 : 0)
      + (st.key === "unset" && c.age >= 45 ? 90 : st.key === "unset" && c.age >= 30 ? 70 : 0);
    return { ...c, score };
  }).sort((a, b) => b.score - a.score || b.debt - a.debt);
  const needRemind = scored.filter((c) => c.score > 0);
  let items;
  if (needRemind.length) {
    items = needRemind.slice(0, 4).map((c) => {
      const st = c.status || {};
      if (st.key === "overdue") return nextItem("red", c.name,
        `nợ ${money(c.debt)}, quá hạn trả ${st.overdueDays} ngày (đến hạn ${dmy(st.dueDate)}) — cần nhắc bên mua thanh toán ngay.`);
      if (st.key === "due") return nextItem("red", c.name,
        `nợ ${money(c.debt)}, đến hạn trả hôm nay — nhắc thu tiền.`);
      if (st.key === "soon") return nextItem("orange", c.name,
        `nợ ${money(c.debt)}, sắp đến hạn trả còn ${st.daysLeft} ngày (${dmy(st.dueDate)}) — nhắc trước.`);
      if (st.key === "unset" && c.age >= 30) return nextItem(c.age >= 45 ? "red" : "orange", c.name,
        `nợ ${money(c.debt)}, đã ${c.age} ngày và chưa đặt hạn nợ — nhắc nợ, đặt số ngày được nợ cho khách này.`);
      return nextItem("orange", c.name,
        `nợ ${money(c.debt)} — theo dõi hạn trả.`);
    }).join("");
    const shown = needRemind.slice(0, 4).map((c) => c.name);
    const nextLargest = [...customers].sort((a, b) => b.debt - a.debt).find((c) => !shown.includes(c.name));
    if (nextLargest) {
      items += nextItem("blue", nextLargest.name, `còn nợ ${money(nextLargest.debt)} — theo dõi hạn trả, chưa cần nhắc gấp.`);
    }
  } else if (customers.length) {
    const largest = [...customers].sort((a, b) => b.debt - a.debt)[0];
    items = nextItem("green", "Chưa có khách quá hạn", "tiếp tục theo dõi hạn trả của từng khách.")
      + nextItem("blue", largest.name, `nợ nhiều nhất ${money(largest.debt)}${largest.dueDate ? `, đến hạn ${dmy(largest.dueDate)}` : ""} — theo dõi sát.`);
  } else {
    items = nextItem("green", "Không còn khách nợ", "tiếp tục theo dõi số ngày nợ khi bán chịu.");
  }
  const summary = `Tổng còn nợ <b>${money(totalDebt)}</b> · <b>${needRemind.length}</b> khách cần nhắc`;
  const button = `<button class="btn small ghost next-btn" data-scroll="debtTable">Xem bảng công nợ</button>`;
  return nextActionsCard("Việc cần làm tiếp theo", summary, items, button);
}

function stockNextActionsHTML(rows) {
  const all = stockRows();
  const totalStock = sum(all, (r) => Math.max(0, r.stock));
  const totalDamaged = sum(all, (r) => r.damaged);
  const items = [];
  for (const r of all.filter((r) => r.stock < 0).sort((a, b) => a.stock - b.stock).slice(0, 2)) {
    items.push(nextItem("red", r.product, `tồn âm ${kg(r.stock)} — kiểm tra lại phiếu nhập hoặc đơn bán.`));
  }
  const worst = [...all].filter((r) => r.damaged > 0).sort((a, b) => b.lossPct - a.lossPct)[0];
  if (worst) items.push(nextItem("orange", worst.product,
    `hao hụt ${kg(worst.damaged)} (${worst.lossPct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% lượng nhập) — ghi hao hụt cuối ngày để số tồn đúng.`));
  const most = [...all].filter((r) => r.stock > 0).sort((a, b) => b.stock - a.stock)[0];
  if (most) items.push(nextItem("blue", most.product, `còn tồn nhiều nhất ${kg(most.stock)} — ưu tiên bán trước.`));
  if (!items.length) items.push(nextItem("green", "Tồn kho ổn", "cuối ngày ghi hàng hỏng/héo nếu có."));
  const summary = `Tổng tồn <b>${kg(totalStock)}</b> · đã ghi hao hụt <b>${kg(totalDamaged)}</b>`;
  return nextActionsCard("Việc cần làm tiếp theo", summary, items.slice(0, 4).join(""));
}

function profitNextActionsHTML() {
  const dates = uniq([...DB.dayCosts.map((d) => d.date), ...DB.sales.map((s) => s.date), ...DB.purchases.map((p) => p.date)].filter((d) => d <= todayISO())).sort();
  const items = [];
  const missingCost = dates.filter((d) => DB.sales.some((s) => s.date === d) && !DB.dayCosts.some((c) => c.date === d));
  if (missingCost.length) {
    items.push(nextItem("orange", "Thiếu chi phí ngày",
      `${missingCost.length} ngày có bán chưa nhập chi phí (${missingCost.slice(-3).map(dmy).join(", ")}) — nhập bổ sung để lãi đúng.`));
  }
  const lossDays = dates.filter((d) => dayFigures(d).profit < 0);
  if (lossDays.length) {
    const worst = [...lossDays].sort((a, b) => dayFigures(a).profit - dayFigures(b).profit)[0];
    items.push(nextItem("red", `Ngày ${dmy(worst)}`, `lỗ ${money(Math.abs(dayFigures(worst).profit))} — xem lại tiền nhập và chi phí ngày này.`));
  }
  const months = monthlyFigures();
  const cur = months[months.length - 1];
  if (cur) items.push(nextItem(cur.profit < 0 ? "orange" : "green", `Tháng ${cur.label}`,
    `doanh thu ${money(cur.revenue)}, ${cur.profit < 0 ? "lỗ" : "lãi"} ${money(Math.abs(cur.profit))}.`));
  if (!items.length) items.push(nextItem("green", "Lãi lỗ ổn", "cuối ngày nhớ nhập chi phí."));
  const totalProfit = sum(dates, (d) => dayFigures(d).profit);
  const summary = `Lãi/lỗ cộng dồn <b>${money(totalProfit)}</b> · ${lossDays.length} ngày lỗ`;
  return nextActionsCard("Việc cần làm tiếp theo", summary, items.slice(0, 4).join(""));
}

/* Công nợ khách */
function debtFilterMatch(c) {
  if (debtFilter === "all") return true;
  if (debtFilter === "paid") return c.debt <= 0;
  if (debtFilter === "attention") return ["overdue", "due", "soon"].includes((c.status || {}).key);
  return c.debt > 0; // owing (mặc định)
}
function viewDebt() {
  const all = allCustomers();
  const counts = {
    owing: all.filter((c) => c.debt > 0).length,
    all: all.length,
    paid: all.filter((c) => c.debt <= 0).length,
    attention: all.filter((c) => ["overdue", "due", "soon"].includes((c.status || {}).key)).length
  };
  const filterTabs = [["owing", "Còn nợ"], ["attention", "Cần nhắc"], ["paid", "Đã trả đủ"], ["all", "Tất cả"]]
    .map(([key, label]) => `<button type="button" class="debt-filter-btn${debtFilter === key ? " active" : ""}" data-debt-filter="${key}" aria-pressed="${debtFilter === key}">${label} <span class="debt-filter-count">${counts[key]}</span></button>`).join("");
  const customers = all.filter((c) => debtFilterMatch(c) && matchSearch(c))
    .sort((a, b) => {
      const rank = { overdue: 0, due: 1, soon: 2, unset: 3, normal: 4, paid: 5 };
      return ((rank[(a.status || {}).key] ?? 4) - (rank[(b.status || {}).key] ?? 4)) || b.debt - a.debt;
    });
  const body = customers.map((c) => {
    const st = c.status || { key: "paid", label: "Đã trả đủ", level: "green" };
    const warn = `<span class="debt-status"><span class="pill debt-status-pill ${st.key} ${st.level}">${esc(st.label)}</span>${st.note ? `<span class="cell-note debt-status-note ${st.key} ${st.level}">${esc(st.note)}</span>` : ""}</span>`;
    const collectBtn = c.debt > 0 ? `<button type="button" class="btn small collect" data-collect="${esc(c.name)}">Thu tiền</button>` : "";
    /* Thao tác gọn: còn nợ thì Thu tiền, kèm ba chấm. Chưa đặt hạn thì
       chữ "Đặt hạn ngay" ở cột Hạn nợ bấm được + mục Đặt hạn nợ trong ba chấm,
       không thêm nút riêng. Không quyền sửa công nợ thì không ba chấm. */
    const canEditDebt = typeof canSeeDebtUI !== "function" || canSeeDebtUI();
    const unset = !hasCreditDays(c.creditDays);
    /* Đã trả đủ thì không cần gợi ý đặt hạn nữa: chỉ còn nợ mới nhắc đặt. */
    const suggestSetDays = unset && c.debt > 0;
    const debtAction = (canEditDebt && c.id)
      ? rowMenuBtn("customers", c.id, suggestSetDays ? `data-debt-unset="1" data-debt-name="${esc(c.name)}"` : "")
      : "";
    const actions = `<td class="actions-cell"><div class="actions">${collectBtn}${debtAction}</div></td>`;
    return `<tr>${cells([
      { label: "Khách sỉ", html: `<b>${esc(c.name)}</b>`, wrap: true, pri: 1 },
      { label: "Hạn nợ", num: true, html: unset ? (canEditDebt && suggestSetDays ? `<button type="button" class="debt-days-link" data-debt-days="${esc(c.name)}" title="Bấm để đặt hạn nợ">Đặt hạn ngay</button>` : "Chưa đặt") : (num(c.creditDays) === 0 ? "Trả ngay" : `${num(c.creditDays)} ngày`), pri: 5 },
      { label: "Tổng", num: true, html: money(c.total) },
      { label: "Đã thu", num: true, html: money(c.paid) },
      { label: "Còn nợ", num: true, pri: 2, html: (c.debt > 0 ? `<span class="debt${st.key === "overdue" || st.key === "due" ? " over" : ""}">${money(c.debt)}</span>` : `<span class="pill green">Không còn nợ</span>`) + (c.futureCount ? `<div class="cell-note">${c.futureCount} đơn ngày tương lai (${money(c.futureDebt)}) chưa tính nợ</div>` : "") },
      { label: "Đến hạn", html: c.debt > 0 && c.dueDate ? `<b class="debt-due-date">${dmy(c.dueDate)}</b><div class="cell-note debt-age-note"><span class="nowrap">nợ từ ${c.oldest ? dmy(c.oldest) : "—"}</span> · <span class="nowrap">${c.age} ngày</span></div>` : (c.debt > 0 && c.oldest ? `<b class="debt-due-date">${dmy(c.oldest)}</b><div class="cell-note debt-age-note"><span class="nowrap">nợ cũ nhất</span> · <span class="nowrap">${c.age} ngày</span></div>` : "—"), pri: 4 },
      { label: "Trạng thái", html: warn, pri: 3 }
    ])}${actions}</tr>`;
  }).join("");
  const totalDebt = sum(all, (c) => Math.max(0, c.debt));
  const emptyText = searchText ? "Không có khách nào khớp tìm kiếm trong nhóm công nợ này. Xoá từ khoá hoặc bấm Tất cả để xem toàn bộ khách."
    : debtFilter === "paid" ? "Chưa có khách nào đã trả đủ. Bấm Còn nợ để xem khách cần thu tiền."
    : debtFilter === "attention" ? "Không có khách nào quá hạn hoặc sắp đến hạn. Bấm Còn nợ để xem toàn bộ khách đang nợ."
    : debtFilter === "owing" ? "Không còn khách nào đang nợ. Bấm Tất cả để xem khách đã trả đủ."
    : "Chưa có khách nào trong công nợ. Bấm Thêm khách / hạn nợ để nhập khách đầu tiên.";
  return `    ${toolbarHTML("customers", "Thêm khách / hạn nợ", "Tìm khách…")}
    <div class="debt-filter" role="group" aria-label="Lọc công nợ theo trạng thái">${filterTabs}</div>
    <p><b>Tổng khách còn nợ: ${money(totalDebt)}</b></p>
    <div id="debtTable">${body ? tableHTML([{ label: "Khách sỉ" }, { label: "Hạn nợ", num: true }, { label: "Tổng", num: true }, { label: "Đã thu", num: true }, { label: "Còn nợ", num: true }, { label: "Đến hạn" }, { label: "Trạng thái" }], body, "", { className: "debt-table" }) : `<p class="empty">${emptyText}</p>`}</div>
    <div class="chart-next-grid">
      <div class="card chart-card chart-card-half"><h3>Còn nợ theo khách</h3>
        ${debtPairChart(allCustomers())}
      </div>
      ${debtNextActionsHTML()}
    </div>`;
}

/* Ghi hao hụt nhiều món một lần (30/12/2026): bảng nhập nhanh nhiều dòng,
   lưu một lượt bulkAdd vào spoilage; tồn và dự trù nhập tính lại ngay
   từ DB.spoilage như ghi từng món. */
let spoilageMultiSeq = 0;
function spoilageMultiRowHTML() {
  spoilageMultiSeq += 1;
  const id = "spoilage-multi-product-" + spoilageMultiSeq;
  return `<div class="spoilage-multi-row">
    <div class="field spoilage-multi-product">${comboboxHTML(id, "", productOptions(), { placeholder: "Chọn loại rau…", label: "Loại rau củ" })}</div>
    <input class="spoilage-multi-kg" type="number" min="0" step="0.1" inputmode="decimal" placeholder="Kg hỏng" aria-label="Kg hỏng / héo">
    <button type="button" class="icon-btn spoilage-multi-remove" aria-label="Xoá dòng này" title="Xoá dòng">✕</button>
  </div>`;
}
function ensureSpoilageMultiModal() {
  let wrap = $("#spoilageMultiWrap");
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.id = "spoilageMultiWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal spoilage-multi-modal" role="dialog" aria-modal="true" aria-labelledby="spoilageMultiTitle">
      <div class="modal-head"><h2 id="spoilageMultiTitle">Ghi hao hụt nhiều món</h2>
        <button type="button" class="icon-btn" id="spoilageMultiClose" aria-label="Đóng">✕</button></div>
      <p class="spoilage-multi-hint">Cuối ngày rà hàng hỏng, héo thì ghi một lượt. Lưu xong tồn kho trừ ngay, dự trù nhập tính theo tồn mới.</p>
      <div class="spoilage-multi-head" aria-hidden="true"><span>Loại rau củ</span><span>Kg hỏng / héo</span><span></span></div>
      <div id="spoilageMultiRows"></div>
      <div class="spoilage-multi-foot">
        <button type="button" class="btn ghost small" id="spoilageMultiAdd">+ Thêm dòng</button>
        <b id="spoilageMultiTotal">Tổng hao hụt: 0,0 kg · 0 món</b>
      </div>
      <p class="form-error" id="spoilageMultiError" role="alert"></p>
      <div class="modal-actions">
        <button type="button" class="btn ghost" id="spoilageMultiCancel">Huỷ</button>
        <button type="button" class="btn primary" id="spoilageMultiSave">Lưu hao hụt</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.hidden = true; };
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  wrap.querySelector("#spoilageMultiClose").addEventListener("click", close);
  wrap.querySelector("#spoilageMultiCancel").addEventListener("click", close);
  wrap.querySelector("#spoilageMultiAdd").addEventListener("click", () => {
    const rows = wrap.querySelector("#spoilageMultiRows");
    if (rows.children.length >= 30) { wrap.querySelector("#spoilageMultiError").textContent = "Tối đa 30 món một lần, lưu xong ghi tiếp lượt nữa nhé."; return; }
    addSpoilageMultiRow(true);
  });
  wrap.querySelector("#spoilageMultiSave").addEventListener("click", saveSpoilageMulti);
  wrap.addEventListener("input", updateSpoilageMultiTotal);
  return wrap;
}
function addSpoilageMultiRow(focus) {
  const wrap = ensureSpoilageMultiModal();
  const rows = wrap.querySelector("#spoilageMultiRows");
  const holder = document.createElement("div");
  holder.innerHTML = spoilageMultiRowHTML();
  const row = holder.firstElementChild;
  rows.appendChild(row);
  row.querySelectorAll(".combobox").forEach((box) => bindCombobox(box, updateSpoilageMultiTotal));
  row.querySelector(".spoilage-multi-remove").addEventListener("click", () => {
    if (rows.children.length > 1) row.remove();
    else { row.querySelector(".spoilage-multi-product input").value = ""; row.querySelector(".spoilage-multi-kg").value = ""; }
    updateSpoilageMultiTotal();
  });
  updateSpoilageMultiTotal();
  if (focus) row.querySelector(".spoilage-multi-product input").focus();
  return row;
}
function spoilageMultiEntries() {
  const wrap = ensureSpoilageMultiModal();
  return [...wrap.querySelectorAll(".spoilage-multi-row")].map((row) => ({
    row,
    product: row.querySelector(".spoilage-multi-product input").value.trim(),
    kgRaw: row.querySelector(".spoilage-multi-kg").value.trim(),
    damaged: num(row.querySelector(".spoilage-multi-kg").value)
  }));
}
function updateSpoilageMultiTotal() {
  const wrap = $("#spoilageMultiWrap");
  if (!wrap) return;
  const entries = spoilageMultiEntries().filter((e) => e.product && e.damaged > 0);
  const total = entries.reduce((s, e) => s + e.damaged, 0);
  wrap.querySelector("#spoilageMultiTotal").textContent =
    `Tổng hao hụt: ${kg(Math.round(total * 1000) / 1000)} · ${entries.length} món`;
}
function openSpoilageMulti() {
  const wrap = ensureSpoilageMultiModal();
  wrap.querySelector("#spoilageMultiRows").innerHTML = "";
  wrap.querySelector("#spoilageMultiError").textContent = "";
  addSpoilageMultiRow(false);
  addSpoilageMultiRow(false);
  addSpoilageMultiRow(false);
  wrap.hidden = false;
  const first = wrap.querySelector(".spoilage-multi-product input");
  if (first) first.focus();
}
function saveSpoilageMulti() {
  const wrap = ensureSpoilageMultiModal();
  const error = wrap.querySelector("#spoilageMultiError");
  const all = spoilageMultiEntries();
  all.forEach((e) => e.row.classList.remove("invalid"));
  const fail = (msg, entries) => {
    error.textContent = msg;
    (entries || []).forEach((e) => e.row.classList.add("invalid"));
    const first = (entries || [])[0];
    if (first) (first.product ? first.row.querySelector(".spoilage-multi-kg") : first.row.querySelector(".spoilage-multi-product input")).focus();
  };
  const filled = all.filter((e) => e.product || e.kgRaw);
  if (!filled.length) { fail("Hãy nhập ít nhất một loại rau và số kg hỏng/héo.", all.slice(0, 1)); return; }
  const incomplete = filled.filter((e) => !e.product || !e.kgRaw);
  if (incomplete.length) { fail("Có dòng chưa đủ loại rau hoặc kg hỏng/héo, bạn bổ sung hoặc xoá dòng đó nhé.", incomplete); return; }
  const badKg = filled.filter((e) => !(e.damaged > 0));
  if (badKg.length) { fail("Kg hỏng/héo phải lớn hơn 0, không nhập số âm nhé.", badKg); return; }
  const seen = new Map();
  const dup = [];
  for (const e of filled) {
    const key = nameKeyOf(e.product);
    if (seen.has(key)) dup.push(seen.get(key), e);
    else seen.set(key, e);
  }
  if (dup.length) { fail(`Loại rau “${dup[0].product}” đang bị trùng ở hai dòng. Hãy gộp số kg vào một dòng để tránh ghi nhầm.`, dup); return; }
  error.textContent = "";
  const records = filled.map((e) => ({
    id: uid(),
    product: productOptions().find((name) => nameKeyOf(name) === nameKeyOf(e.product)) || e.product.replace(/\s+/g, " "),
    damaged: Math.round(e.damaged * 1000) / 1000,
    note: ""
  }));
  const total = records.reduce((s, r) => s + r.damaged, 0);
  saveBulk([{ type: "bulkAdd", collection: "spoilage", records }],
    `Đã ghi hao hụt ${records.length} món · tổng ${kg(Math.round(total * 1000) / 1000)}.`);
  wrap.hidden = true;
}

/* Tồn & hao hụt */
function viewStock() {
  const rows = stockRows().filter((r) => matchSearch(r));
  const body = rows.map((r) => {
    const actions = r.id ? rowActions("spoilage", r.id)
      : `<td class="actions-cell"><div class="actions"><button class="btn small edit" data-add="spoilage">Ghi hao hụt</button></div></td>`;
    return `<tr>${cells([
      { label: "Loại rau củ", html: `<b>${esc(r.product)}</b>`, pri: 1 },
      { label: "Nhập / bán", num: true, html: `${kg(r.bought)}<div class="cell-note">bán ${kg(r.sold)}${r.nonKgSold && r.nonKgSold.length ? ` · ngoài kg: ${esc(r.nonKgSold.join(", "))} (không trừ tồn kg)` : ""}</div>` },
      { label: "Hỏng/héo", num: true, pri: 3, html: `${kg(r.damaged)}<div class="cell-note">${r.lossPct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%</div>` },
      { label: "Tồn", num: true, pri: 2, html: r.stock < 0 ? `<span class="neg">${kg(r.stock)}</span> <span class="pill red">Tồn âm</span>` : `<b>${kg(r.stock)}</b>` }
    ])}${actions}</tr>`;
  }).join("");
  return `    ${toolbarHTML("spoilage", "Ghi hao hụt", "Tìm loại rau…", `<button type="button" class="btn ghost" data-spoilage-multi>Ghi hao hụt nhiều món</button>`)}
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Nhập / bán", num: true }, { label: "Hỏng/héo", num: true }, { label: "Tồn", num: true }], body, "", { emptyText: searchText ? "Không có loại rau nào khớp tìm kiếm trong tồn kho. Xoá từ khoá để xem toàn bộ tồn." : "Tồn kho chưa có mặt hàng nào. Ghi đơn ở mục Nhập hàng, hàng nhập về sẽ tự vào tồn." })}
    <div class="chart-next-grid">
      <div class="card chart-card chart-card-half"><h3>Hao hụt theo loại (kg)</h3>
        ${hBarChart(rows.filter((r) => r.damaged > 0).sort((a, b) => b.damaged - a.damaged).map((r) => ({ label: r.product, value: r.damaged, text: kg(r.damaged), valueText: kg(r.damaged), color: "#b5c65c", stock: r.stock, lossPct: r.lossPct })), { emptyText: "Chưa ghi hao hụt loại nào. Bấm Ghi hao hụt khi có hàng hỏng/héo để theo dõi.", color: "#b5c65c", ariaLabel: "Biểu đồ hao hụt theo loại rau", fmtTick: (v) => v.toLocaleString("vi-VN", { maximumFractionDigits: 1 }), tip: (r) => `${r.label}\nHao hụt: ${kg(r.value)} (${r.lossPct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% lượng nhập)\nTồn hiện tại: ${kg(r.stock)}` })}
      </div>
      ${stockNextActionsHTML(rows)}
    </div>`;
}

/* Lãi lỗ theo ngày */
function viewProfit() {
  const dates = uniq([...DB.dayCosts.map((d) => d.date), ...DB.sales.map((s) => s.date), ...DB.purchases.map((p) => p.date)]
    .filter((d) => d <= todayISO())).sort().reverse()
    .filter((d) => matchSearch({ date: d, text: dmy(d) }));
  const body = dates.map((date) => {
    const f = dayFigures(date);
    const cost = DB.dayCosts.find((d) => d.date === date);
    const actions = cost ? rowActions("dayCosts", cost.id)
      : `<td class="actions-cell"><div class="actions"><button class="btn small edit" data-add="dayCosts">Nhập chi phí</button></div></td>`;
    return `<tr>${cells([
      { label: "Ngày", html: `<b>${dmy(date)}</b>`, pri: 1 },
      { label: "Doanh thu", num: true, pri: 3, html: money(f.revenue) },
      { label: "Tiền nhập", num: true, html: money(f.importCost) },
      { label: "Bao bì", num: true, html: money(f.pack) },
      { label: "Chi khác", num: true, html: `${money(f.ship + f.staff + f.other)}<div class="cell-note">Vận chuyển ${money(f.ship)} · nhân viên ${money(f.staff)} · chợ ${money(f.other)}</div>` },
      { label: "Lãi ngày", num: true, pri: 2, html: `<b class="${f.profit < 0 ? "neg" : "pos"}">${money(f.profit)}</b><div class="cell-note">tổng chi ${money(f.costs)}</div>` }
    ])}${actions}</tr>`;
  }).join("");
  const profitEnd = uniq([...DB.sales.map((x) => x.date), ...DB.dayCosts.map((x) => x.date), ...DB.purchases.map((x) => x.date)].filter((d) => d <= todayISO())).slice(-1)[0] || todayISO();
  const chartRows = Array.from({ length: 7 }, (_, i) => {
    const d = addDaysISO(profitEnd, i - 6);
    const f = dayFigures(d);
    const orders = DB.sales.filter((x) => x.date === d).length;
    const noCost = f.revenue > 0 && f.importCost === 0;
    return { label: dmy(d), value: f.profit, text: money(f.profit),
      tip: `${dmy(d)}\nDoanh thu: ${money(f.revenue)}\n${f.profit < 0 ? "Lỗ" : "Lãi"}: ${money(f.profit)}${f.revenue > 0 ? `\nTỷ lệ lãi: ${pctText(f.profit, f.revenue)}` : ""}\nSố đơn: ${orders}${noCost ? "\nChưa ghi tiền nhập/chi phí ngày này" : ""}` };
  });
  return `    ${toolbarHTML("dayCosts", "Nhập chi phí ngày", "Tìm theo ngày…")}
    ${tableHTML([{ label: "Ngày" }, { label: "Doanh thu", num: true }, { label: "Tiền nhập", num: true }, { label: "Bao bì", num: true }, { label: "Chi khác", num: true }, { label: "Lãi ngày", num: true }], body, "", { emptyText: searchText ? "Không có ngày nào khớp tìm kiếm trong lãi lỗ. Xoá từ khoá để xem các ngày gần nhất." : "Chưa có số liệu lãi lỗ theo ngày. Ghi đơn bán/nhập, rồi bấm Nhập chi phí ngày để xem lãi thật từng ngày." })}
    <div class="chart-next-grid">
      <div class="card chart-card chart-card-half"><h3>Lãi 7 ngày gần nhất</h3>${profitColumnChart(chartRows, { emptyText: "Chưa có số liệu lãi lỗ 7 ngày gần nhất. Ghi đơn bán/nhập hoặc nhập chi phí ngày để xem lãi." })}</div>
      ${profitNextActionsHTML()}
    </div>
    <div class="card" style="margin-top:14px"><h3>Tổng hợp theo tháng</h3>${monthlySummaryHTML(monthlyFigures())}</div>`;
}

/* Danh mục & Giá */
function viewCatalog() {
  const rows = DB.catalog.filter(matchSearch).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const body = rows.map((c) => `<tr>${cells([
    { label: "Loại rau củ", html: `<b>${esc(c.name)}</b><div class="cell-note">${esc(c.unit || "kg")}${c.note ? " · " + esc(c.note) : ""}</div>`, pri: 1, wrap: true },
    { label: "Giá đề nghị", num: true, pri: 3, html: money(c.importPrice) },
    { label: "Đơn giá", num: true, pri: 2, html: `<b>${money(c.price)}</b>` }
  ])}${rowActions("catalog", c.id)}</tr>`).join("");
  return `<div class="toolbar">
      <input type="search" id="searchBox" placeholder="Tìm loại rau…" value="${esc(searchText)}" aria-label="Tìm kiếm">
      <button class="btn btn-export" id="catalogExportBtn" style="--accent:${accentOf("catalog")}">Xuất danh mục</button>
      <button class="btn btn-import" id="catalogImportBtn">Nhập từ Excel</button>
      <button class="btn ghost btn-template" id="catalogTemplateBtn">Tải file mẫu</button>
      <button class="btn ghost" data-add="catalog">+ Thêm mặt hàng</button>
    </div>
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Giá đề nghị", num: true }, { label: "Đơn giá", num: true }], body, "", { emptyText: searchText ? "Không có loại rau nào khớp tìm kiếm trong danh mục. Xoá từ khoá, hoặc bấm + Thêm mặt hàng nếu chưa có món này." : "Danh mục chưa có loại rau củ nào. Bấm + Thêm mặt hàng, hoặc Nhập từ Excel để nhập cả danh mục một lần." })}
    ${aiMemoryCardHTML()}`;
}

/* Hướng dẫn — bố cục y hệt bản Muse */
function viewGuide() {
  const nav = [
    ["g-start", "Bắt đầu nhanh"], ["g-day", "Quy trình một ngày"], ["g-sections", "Cách dùng từng mục"],
    ["g-edit", "Thêm / sửa / xoá"], ["g-notes", "Lưu ý quan trọng"], ["g-faq", "Câu hỏi thường gặp"]
  ];
  const step = (n, lead, text) => `<li><span class="step-num">${n}</span><span><b>${lead}</b> ${text}</span></li>`;
  const item = (lead, text) => `<li><span class="guide-dot"></span><span><b>${lead}</b> ${text}</span></li>`;
  return `<div class="guide">
    <div class="guide-head">
      <div class="guide-head-text">
        <h2 class="guide-title"><span class="guide-bar" aria-hidden="true"></span>Hướng dẫn sử dụng</h2>
        <p>Dành cho người mới. Chỉ cần nhớ một vòng lặp: <b>nhập hàng → bán sỉ → giao hàng → cuối ngày nhập chi phí</b>. Mọi thứ còn lại web tự tính.</p>
      </div>
      <button class="btn quick-sale" id="quickSaleBtn" type="button">${sectionIcon("sales", "quick-icon")}Ghi đơn bán nhanh</button>
    </div>
    <div class="guide-nav">
      ${nav.map(([id, label], i) => `<a class="guide-nav-card" href="#${id}"><span class="step-num small">${i + 1}</span><span>${label}</span></a>`).join("")}
    </div>

    <section class="card guide-card" id="g-start">
      <h3>1. Bắt đầu nhanh — lần đầu dùng</h3>
      <ol class="guide-steps">
        ${step(1, "Đăng nhập.", "Đăng nhập bằng tài khoản được cấp. Lần đầu đăng nhập, hệ thống sẽ yêu cầu đổi mật khẩu: nhập mật khẩu hiện tại, đặt mật khẩu mới rồi bấm Đổi mật khẩu. Từ lần sau dùng mật khẩu mới. Dùng máy chung thì nhớ bấm Đăng xuất khi xong việc.")}
        ${step(2, "Thêm mặt hàng.", "Vào Danh mục & Giá, bấm “Thêm mặt hàng”, nhập tên, giá ĐN và đơn giá.")}
        ${step(3, "Thêm khách sỉ.", "Vào Công nợ khách, bấm “Thêm khách”, nhập tên khách và số ngày được nợ (ví dụ 30 ngày, 0 là trả ngay).")}
        ${step(4, "Chốt báo giá tuần (nếu có).", "Vào Báo giá tuần, bấm “Tải file Excel báo giá lên” để lấy bảng giá có sẵn, hoặc nhân bản bảng của khách này cho khách khác.")}
        ${step(5, "Nhập hàng.", "Vào Nhập hàng, ghi số kg nhận thực và giá vốn của buổi sáng.")}
        ${step(6, "Bán hàng.", "Vào Bán sỉ, bấm “Thêm đơn bán” cho mỗi đơn. Cuối ngày vào Lãi lỗ theo ngày để nhập chi phí.")}
      </ol>
    </section>

    <section class="card guide-card" id="g-day">
      <h3>2. Quy trình một ngày</h3>
      <ol class="guide-steps">
        ${step(1, "Buổi sáng — Nhập hàng.", "Hàng về bao nhiêu kg, giá vốn bao nhiêu, đã trả nhà cung cấp bao nhiêu thì ghi vào.")}
        ${step(2, "Trong ngày — Bán sỉ.", "Mỗi đơn giao cho khách ghi một dòng: kg đặt, kg cân thực, giá bán, phí bao bì và phí vận chuyển vựa chịu (tính vào lãi lỗ, không cộng vào tiền khách trả), đã thu.")}
        ${step(3, "Trước giờ giao — Giao hàng hôm nay.", "Chọn Hôm nay hoặc Ngày mai, xem Dự trù nhập: tổng cần giao tách riêng với số cần nhập sau trừ tồn, kiểm tra tồn thật buổi sáng trước khi nhập hàng, tích khách gom chuyến, xem Soạn hàng, sắp thứ tự giao rồi in phiếu cầm đi soạn, tránh sót đơn.")}
        ${step(4, "Khách trả tiền.", "Sửa đơn bán, cập nhật số tiền đã thu để công nợ giảm đúng.")}
        ${step(5, "Cuối ngày — Tồn & hao hụt, Lãi lỗ.", "Ghi hàng hỏng/héo, nhập chi phí ngày (vận chuyển khác chưa ghi trên đơn, nhân viên thuê theo ngày, bốc xếp và phí chợ; bao bì và vận chuyển trên đơn bán tự cộng vào) rồi xem lãi thật.")}
      </ol>
    </section>

    <section class="card guide-card" id="g-sections">
      <h3>3. Cách dùng từng mục</h3>
      <div class="guide-section-grid">
        ${[
          ["dashboard", "Tổng quan", "Xem nhanh doanh thu, lãi ngày gần nhất, tổng khách còn nợ và đơn giao.", "Khách nào cần chú ý sẽ hiện cảnh báo ở đây. Bấm vào cảnh báo để xem chi tiết."],
          ["quotes", "Báo giá tuần", "Mỗi khách một bảng báo giá trọn vẹn theo tuần.", "Tải file Excel báo giá lên, nhân bản cho khách khác, sửa giá rồi xuất Excel gửi khách. Khi ghi đơn bán, giá trong bảng đang áp dụng được tự gợi ý."],
          ["purchases", "Nhập hàng", "Ghi mỗi lần nhập: loại rau, nhà cung cấp, kg đặt, kg nhận thực, giá vốn.", "Món lẻ lặt vặt chỉ biết tổng tiền thì chọn Hoá đơn tổng, ghi chi tiết các món vào ghi chú. Hoá đơn tổng không tính vào tồn kho, vẫn tính tiền nhập và lãi lỗ."],
          ["sales", "Bán sỉ", "Ghi mỗi đơn bán cho khách. Tiền tính theo kg cân thực, không theo kg đặt.", "Đơn món lẻ chỉ biết tổng tiền thì chọn Hoá đơn tổng: vẫn tính doanh thu, lãi lỗ, công nợ và hiện ở Giao hàng hôm nay, không tính vào tồn kho."],
          ["delivery", "Giao hàng hôm nay", "Chọn ngày giao để xem tổng hàng cần soạn theo từng loại rau.", "Ba bước Dự trù nhập, Soạn hàng, Đi giao. Dự trù hiện riêng tổng cần giao và số cần nhập sau trừ tồn; tồn hệ thống để đối chiếu, tồn kiểm tra sáng nay sửa được từng loại mà không đổi tồn gốc. Tích chọn khách để gom chuyến; kéo ⠿ hoặc bấm ↑ ↓ sắp thứ tự; bấm nút trạng thái Chờ cân, Đã chốt cân, Đang giao, Đã giao; in phiếu một tờ nhiều khách hoặc in riêng từng khách."],
          ["debt", "Công nợ khách", "Xem mỗi khách còn nợ bao nhiêu và số ngày được nợ.", "Sắp đến hạn (còn 3 ngày), đến hạn hôm nay, quá hạn sẽ hiện cảnh báo rõ để nhắc bên mua thanh toán. Đơn nào đặt hạn riêng ngay trên đơn bán thì tính theo hạn riêng đó, để trống thì theo hạn chung của khách."],
          ["stock", "Tồn & hao hụt", "Tồn ước tính = tổng nhập - tổng bán - kg hỏng/héo.", "Bấm “Ghi hao hụt” khi có hàng hỏng, héo để số tồn đúng hơn."],
          ["profit", "Lãi lỗ theo ngày", "Cuối ngày bấm “Thêm chi phí ngày”: vận chuyển khác chưa ghi trên đơn, số nhân viên thuê theo ngày + tiền công, bốc xếp và phí chợ. Bao bì và vận chuyển ghi trên đơn bán tự cộng vào chi phí.", "Lãi ngày = doanh thu - tiền nhập hàng - chi phí ngày."],
          ["catalog", "Danh mục & Giá", "Danh sách loại rau củ và bảng giá: giá ĐN và đơn giá.", "Thêm mặt hàng mới ở đây để lần sau chọn nhanh khi nhập và bán."]
        ].map(([key, label, line1, line2]) => `
        <div class="guide-section-card">
          <h4 style="--accent:${accentOf(key)}">${sectionIcon(key, "guide-section-icon")}${label}</h4>
          <p>${line1}</p>
          <p>${line2}</p>
          <button class="guide-open-btn" type="button" data-go="${key}">Mở mục ${label}</button>
        </div>`).join("")}
      </div>
    </section>

    <section class="card guide-card" id="g-edit">
      <h3>4. Thêm, sửa, xoá và tự lưu</h3>
      <ol class="guide-steps">
        ${step(1, "Thêm mới:", "bấm nút “Thêm…” ở đầu mỗi mục, điền thông tin rồi bấm Lưu.")}
        ${step(2, "Sửa:", "bấm nút ⋮ ở dòng cần sửa rồi chọn “Sửa”, chỉnh lại rồi bấm Lưu.")}
        ${step(3, "Xoá:", "bấm nút ⋮ ở dòng đó, chọn “Xoá”, rồi xác nhận “Xoá hẳn”. Muốn xoá nhiều đơn bán hoặc phiếu nhập cùng lúc: bấm “Chọn để xoá”, mọi dòng được tích sẵn, bỏ tích dòng muốn giữ rồi bấm nút xoá các mục đã chọn.")}
      </ol>
      <p class="guide-para">Dữ liệu <b>tự lưu ngay</b> sau khi bấm Lưu, thông báo “Đã lưu” hiện luôn, không cần bấm nút đồng bộ nào. Mở web lên là dữ liệu mới nhất tự tải về.</p>
      <div class="guide-status-list">
        <p><span class="status-chip ok">Đã lưu</span> Thông báo hiện ngay khi thêm, sửa, thu tiền hoặc xoá; cứ làm tiếp việc khác.</p>
        <p><span class="status-chip busy">Đang xử lý...</span> Chỉ hiện khi nhập file Excel lớn hoặc nhân bản báo giá nhiều mặt hàng, chờ thông báo “Đã lưu” rồi hãy tắt trang.</p>
        <p><span class="status-chip error">Chưa lưu được — Thử lại</span> Kiểm tra kết nối mạng rồi bấm “Thử lại” ở góc màn hình.</p>
      </div>
    </section>

    <section class="card guide-card" id="g-notes">
      <h3>5. Lưu ý quan trọng</h3>
      <ul class="guide-warn-list">
        <li><span class="warn-icon">⚠</span><span>Nhập đúng ngày bán / ngày nhập, vì lãi lỗ và tuổi nợ đều tính theo ngày.</span></li>
        <li><span class="warn-icon">⚠</span><span>Khách trả tiền: vào Công nợ khách, bấm Thu tiền ở khách đó, nhập số tiền khách trả (hoặc bấm Trả đủ). Hệ thống tự trừ vào đơn nợ cũ nhất trước, đơn bán và doanh thu giữ nguyên, không xoá đơn. Danh sách mặc định chỉ hiện khách còn nợ; bấm Tất cả hoặc Đã trả đủ để xem khách đã hết nợ.</span></li>
        <li><span class="warn-icon">⚠</span><span>Xoá là xoá hẳn, không khôi phục được. Kiểm tra kỹ trước khi xác nhận xoá.</span></li>
        <li><span class="warn-icon">⚠</span><span>Trước khi giao thêm cho khách đang nợ nhiều, xem trạng thái ở Công nợ khách (sắp đến hạn, quá hạn).</span></li>
        <li><span class="warn-icon">⚠</span><span>Tiền bán tính theo kg cân thực. Cân xong mới ghi đơn là chuẩn nhất.</span></li>
        <li><span class="warn-icon">⚠</span><span>Phí bao bì và phí vận chuyển vựa chịu ghi trên từng đơn bán sẽ tự cộng vào Lãi lỗ theo ngày, không cộng vào tiền khách trả; đừng ghi lại vào chi phí ngày kẻo tính hai lần. Vận chuyển chưa ghi trên đơn mới ghi ở chi phí ngày.</span></li>
      </ul>
    </section>

    <section class="card guide-card" id="g-faq">
      <h3>6. Câu hỏi thường gặp</h3>
      <div class="guide-faq">
        ${[
          ["Đăng nhập bằng tài khoản nào? Quên mật khẩu thì sao?", "Đăng nhập bằng tài khoản được cấp riêng cho vựa. Lần đầu đăng nhập hệ thống sẽ yêu cầu đổi mật khẩu, từ lần sau dùng mật khẩu mới. Quên mật khẩu thì liên hệ người quản trị để được cấp lại, đừng dùng chung tài khoản với người lạ."],
          ["Khách hoặc loại rau chưa có trong danh sách?", "Thêm khách ở mục Công nợ khách, thêm loại rau ở mục Danh mục & Giá, rồi quay lại ghi đơn. Lần sau tên sẽ có sẵn để chọn nhanh."],
          ["Nhập sai số thì sửa thế nào?", "Bấm nút ⋮ ở dòng đó, chọn “Sửa”, chỉnh lại số đúng rồi bấm Lưu. Tổng tiền, còn nợ và lãi sẽ tự tính lại."],
          ["Khách trả một phần tiền thì ghi ở đâu?", "Vào Công nợ khách, bấm Thu tiền ở khách đó rồi nhập số tiền khách trả. Hệ thống tự trừ vào các đơn nợ cũ nhất trước, phần còn lại vẫn là công nợ. Khách trả đủ thì bấm Trả đủ, không cần xoá đơn bán."],
          ["Vì sao lãi ngày chưa đúng?", "Thường do chưa nhập chi phí ngày, hoặc tiền nhập hàng tính vào ngày mua nên ngày nhập nhiều lãi âm, ngày sau bán tiếp lãi cao. Hãy xem nhiều ngày liên tiếp và kiểm tra đã nhập đủ chi phí chưa."],
          ["Xoá nhầm có khôi phục được không?", "Không. Xoá là xoá hẳn dòng đó. Nếu lỡ xoá, hãy nhập lại dòng đó bằng nút Thêm."]
        ].map(([q, a]) => `<details class="faq-item"><summary><span>${q}</span></summary><p>${a}</p></details>`).join("")}
      </div>
      <p class="guide-footer">Thêm, sửa hay xoá trên web là tự lưu ngay, không cần bấm thêm nút nào.</p>
    </section>
  </div>`;
}

const VIEWS = {
  dashboard: viewDashboard, quotes: viewQuotes, purchases: viewPurchases, sales: viewSales,
  delivery: viewDelivery, debt: viewDebt, stock: viewStock, profit: viewProfit,
  catalog: viewCatalog, guide: viewGuide
};

/* Giải thích từng mục: nút i góc trên bên phải, thay khung hướng dẫn vàng cũ */
const SECTION_INFO = {
  dashboard: {
    title: "Tổng quan dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Xem nhanh tình hình vựa trong ngày: <b>doanh thu, lãi, tổng tiền khách còn nợ và số đơn cần giao</b>, kèm biểu đồ doanh thu, lãi và công nợ.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Mở web lên là thấy ngay các con số chính, không cần nhập gì ở mục này.</li>
        <li>Xem mục <b>Cần chú ý ngay</b>: khách sắp đến hạn, quá hạn nợ hoặc tồn kho âm sẽ hiện ở đây.</li>
        <li>Bấm vào cảnh báo hoặc thẻ việc cần làm để đi thẳng tới mục liên quan xử lý.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Số liệu ở đây tự tính từ Nhập hàng, Bán sỉ, Công nợ và Lãi lỗ. Muốn số đúng thì ghi đủ đơn và chi phí mỗi ngày.</li>
        <li>Chạm hoặc đưa chuột lên cột biểu đồ để xem số chi tiết.</li>
      </ul>`
  },
  delivery: {
    title: "Giao hàng hôm nay dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Tổng hợp các đơn bán trong ngày để <b>soạn hàng và giao hàng không sót đơn</b>: cần soạn bao nhiêu kg mỗi loại và giao cho những khách nào.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Chọn <b>Ngày giao</b>, hoặc bấm <b>Hôm nay</b> / <b>Ngày mai</b>. Tích chọn khách để gom chuyến, phiếu in và hàng soạn chỉ tính khách đã tích.</li>
        <li>Bước <b>1 · Dự trù nhập</b>: xem hai con số tách riêng, <b>Tổng cần giao</b> và <b>Cần nhập sau trừ tồn</b>. Ví dụ khoai tây tổng cần giao 30 kg, tồn hệ thống 5 kg thì cần nhập 25 kg. Sáng kiểm tra hàng hư, tồn thật chỉ còn 3 kg thì nhập 3 vào ô <b>Tồn kiểm tra sáng nay</b>, số cần nhập tự đổi thành 27 kg. Số kiểm tra chỉ để tính dự trù, chưa đổi tồn gốc; bấm Về tồn hệ thống để bỏ số kiểm tra. Bấm Sao chép danh sách cần nhập để gửi nhà cung cấp. Không cộng dự phòng tự động.</li>
        <li>Bước <b>2 · Soạn hàng</b>: hàng cần lấy theo loại, chia theo từng khách, còn trong vựa bao nhiêu.</li>
        <li>Bước <b>3 · Đi giao</b>: từng đơn giao kèm trạng thái. Bấm nút xanh để chuyển Chờ cân, Đã chốt cân, Đang giao, Đã giao. Có số điện thoại của khách thì bấm Gọi hoặc Zalo ngay tại dòng; thêm số ở Công nợ khách, sửa thông tin khách.</li>
        <li><b>Sắp thứ tự giao:</b> kéo tay cầm ⠿ ở cột Thứ tự giao (máy tính và điện thoại đều kéo được) hoặc bấm nút ↑ ↓, khách giao sớm xếp trước. Ngay trong xem trước in phiếu cũng kéo ⠿ trên từng khối khách để đổi thứ tự. Thứ tự tự lưu và đồng bộ sang các máy khác theo từng ngày giao.</li>
        <li><b>In phiếu giao hàng:</b> bấm nút In phiếu giao hàng để mở màn hình xem trước giấy ngang A4, bên trái chọn số cột, hiện tiền, còn nợ, số điện thoại địa chỉ, ô tích soạn, ô ký nhận, ghi chú nổi bật; phiếu bên phải đổi ngay theo lựa chọn, tự thu vừa khung để nhìn tổng quan nhiều khách, bấm Phóng to để xem chi tiết. Lựa chọn tự nhớ cho lần in sau. Bấm In phiếu, hoặc Lưu PDF rồi chọn “Lưu dưới dạng PDF” trong hộp in.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Danh sách này lấy từ đơn ở mục Bán sỉ theo ngày bán, nên ghi đơn bán đúng ngày giao.</li>
        <li><b>Hoá đơn tổng</b> hiện trong danh sách đơn giao kèm ghi chú, nhưng không cộng vào kg hàng cần soạn.</li>
      </ul>`
  },
  catalog: {
    title: "Danh mục & Giá dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Danh sách các loại rau củ vựa đang bán kèm giá: <b>giá ĐN và đơn giá</b>, để khi nhập hàng hay bán hàng chọn nhanh, khỏi gõ lại.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Bấm <b>Thêm mặt hàng</b>, nhập tên, đơn vị và các mức giá.</li>
        <li>Giá thay đổi theo tuần thì sửa đơn giá tại đây.</li>
        <li>Bấm <b>Xuất danh mục</b> để tải danh mục về, <b>Nhập từ Excel</b> để nhập/cập nhật hàng loạt (mặt hàng đã có cập nhật giá, chưa có thì thêm mới), chưa có file thì bấm <b>Tải file mẫu</b>.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Giá riêng cho từng khách nằm ở bảng báo giá của khách đó, giá ở đây là giá chung của vựa.</li>
        <li>Đặt tên loại rau thống nhất một cách viết để tồn kho và thống kê không bị tách thành hai loại.</li>
      </ul>`
  },
  guide: {
    title: "Hướng dẫn sử dụng dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Hướng dẫn đầy đủ cho người mới: bắt đầu từ đâu, quy trình một ngày, cách dùng từng mục và câu hỏi thường gặp.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Người mới đọc phần <b>Bắt đầu nhanh</b> và <b>Quy trình một ngày</b> trước.</li>
        <li>Chỉ cần nhớ vòng lặp: <b>nhập hàng, bán sỉ, giao hàng, cuối ngày nhập chi phí</b>. Mọi thứ còn lại web tự tính.</li>
        <li>Bấm các thẻ số ở đầu trang để nhảy nhanh tới phần cần xem, hoặc bấm biểu tượng <b>ⓘ</b> ở mỗi mục để xem giải thích ngắn của mục đó.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Thêm, sửa hay xoá trên web là <b>tự lưu ngay</b>, không cần bấm nút đồng bộ nào.</li>
        <li>Xoá là xoá hẳn, không khôi phục được, kiểm tra kỹ trước khi xác nhận.</li>
      </ul>`
  },
  quotes: {
    title: "Báo giá tuần dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Mỗi khách có một <b>bảng báo giá trọn vẹn</b> theo tuần, để báo giá cho khách và làm căn cứ tính giá khi bán.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Bấm <b>Tải file Excel báo giá lên</b> để đưa bảng giá có sẵn vào, khỏi nhập tay từng món.</li>
        <li>Chọn khách và thời gian áp dụng, xem trước rồi lưu.</li>
        <li>Muốn báo cho khách khác cùng bảng giá: bấm <b>Nhân bản</b>, chọn khách, chỉnh vài giá khác biệt nếu cần.</li>
        <li>Bấm <b>Xuất Excel gửi khách</b> để tải file đúng mẫu gửi cho khách, tên đơn vị mua tự thay theo khách.</li>
        <li>Sửa đơn giá ngay trong ô rồi bấm ra ngoài là tự lưu. Bấm nút <b>⋮</b> ở mỗi dòng để nhân bản, sửa thông tin hoặc xoá bảng.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Bảng cũ được giữ làm lịch sử để tra lại giá tuần trước.</li>
        <li><b>Giá đề nghị</b> và <b>Giá chốt</b> sửa trực tiếp trong bảng, giá chốt nhập số tiền hoặc chữ như ok, cả hai đều có trên file Excel xuất ra.</li>
      </ul>`
  },
  purchases: {
    title: "Nhập hàng dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Ghi lại hàng nhập về vựa mỗi ngày: nhập loại gì, của nhà cung cấp nào, bao nhiêu kg, giá vốn bao nhiêu và đã trả nhà cung cấp chưa. Số này dùng để tính <b>tồn kho</b> và <b>lãi lỗ</b>.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Bấm <b>Thêm đơn nhập</b>, chọn ngày, loại rau củ, nhà cung cấp.</li>
        <li>Nhập <b>kg nhận thực</b> và giá vốn, web tự tính thành tiền.</li>
        <li>Nhập số tiền đã trả; phần chưa trả sẽ hiện ở cột Còn nợ NCC.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Món lẻ lặt vặt chỉ biết tổng tiền thì chọn <b>Hoá đơn tổng</b> khi thêm đơn: không tính vào tồn kho, vẫn tính tiền nhập và lãi lỗ.</li>
        <li>Nhập đúng kg nhận thực thì tồn kho mới đúng.</li>
      </ul>`
  },
  sales: {
    title: "Bán sỉ dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Ghi đơn bán cho khách sỉ mỗi ngày. Tiền hàng tính theo <b>kg cân thực</b>, không tính theo kg đặt.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Khách nhắn tin đặt hàng qua Zalo: bấm <b>Nhập đơn từ Zalo / ảnh</b>, chọn khách, dán tin nhắn hoặc tải ảnh bảng đặt hàng, ảnh ghi chú. Web chỉ lấy dòng có ghi số lượng ở cột gọi hàng, không lấy cột tồn cuối ngày và không hiện mặt hàng để trống; tên hàng đọc rõ thì giữ nguyên (Rau ngót không tự thành Rau ngổ), tên gần giống trong danh mục chỉ là gợi ý; chỉ sửa dấu/sai một ký tự khi tên đọc chưa phải tên rau chuẩn (Xò lách thành Xà lách, kèm cảnh báo kiểm tra) và không tự đổi sang biến thể khác (ví dụ Đậu cove không tự thành Đậu cove trắng); đơn vị kg, bó, quả, bì, hộp, thùng, gói đọc kèm số lượng, dấu lạ, số thứ tự và biểu tượng ghi chú bị loại bỏ; số trần 100, 200, 300, 500 ở cột gọi hàng được hiểu là gram và tô vàng kiểm tra, chữ 1kg viết tay bị đọc thành 1by vẫn hiểu là kg, còn trường hợp chưa chắc kg hay bó sẽ cảnh báo; số viết tràn qua đường kẻ hoặc hai số của hai dòng dính nhau được tách theo dòng, đuôi nét tràn xuống dòng trống không thành món thừa. Số viết tay đọc chưa chắc sẽ tô vàng kèm các khả năng để chọn, không chốt xanh số đoán. Đối chiếu ảnh gốc cạnh đơn nháp, thêm tay dòng sót, bấm Đã kiểm tra từng dòng vàng rồi mới bấm <b>Lưu đơn</b>.</li>
        <li>Nhập tay từng đơn: bấm <b>Thêm đơn bán</b>, chọn khách và loại rau củ, giá đã chốt trong bảng báo giá sẽ tự gợi ý.</li>
        <li>Nhập kg đặt và <b>kg cân thực</b> khi giao, web tự tính tổng phải thu.</li>
        <li>Nhập số tiền đã thu; phần chưa thu thành công nợ của khách.</li>
        <li>Mỗi món là một dòng trong bảng; bấm nút ⋮ ở cuối dòng để sửa hoặc xoá đơn.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li><b>Phí bao bì và vận chuyển do vựa chịu</b>: khách chỉ trả tiền hàng, bao bì và vận chuyển không cộng vào hoá đơn khách mà tự cộng vào chi phí ở Lãi lỗ theo ngày. Ví dụ bán 900.000đ, nhập 630.000đ, bao bì 20.000đ, vận chuyển 50.000đ thì khách trả 900.000đ, lãi thực 200.000đ. Đừng ghi lại các khoản đã ghi trên đơn vào chi phí ngày kẻo tính hai lần.</li>
        <li>Món lẻ chỉ biết tổng tiền thì chọn <b>Hoá đơn tổng</b> khi thêm đơn: không tính tồn kho, vẫn tính doanh thu, lãi lỗ và công nợ.</li>
        <li>Đơn nào cho nợ khác hạn chung của khách thì nhập <b>Số ngày được nợ (đơn này)</b> ngay trên đơn đó, ví dụ đơn 12/12 cho nợ 20 ngày còn đơn 14/12 cho nợ 15 ngày. Để trống thì đơn theo hạn chung của khách ở mục Công nợ.</li>
      </ul>`
  },
  debt: {
    title: "Công nợ khách dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Theo dõi mỗi khách còn nợ bao nhiêu, nợ từ khi nào và đã đến hạn trả chưa, để nhắc thu tiền kịp thời. Khách trả tiền thì bấm <b>Thu tiền</b> ở khách đó: nhập số tiền trả hoặc bấm Trả đủ, hệ thống tự trừ vào đơn nợ cũ nhất trước, đơn bán và doanh thu giữ nguyên.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Bấm <b>Thêm khách / hạn nợ</b>, đặt <b>số ngày được nợ</b> riêng cho từng khách, ví dụ 30 ngày. Để 0 là trả ngay, để trống là chưa đặt.</li>
        <li>Khi khách trả tiền, sửa số <b>Đã thu</b> trong đơn bán; tiền thu trừ vào đơn nợ cũ nhất trước.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li>Ngày đến hạn = ngày bán + số ngày được nợ, hiện rõ ở cột Ngày đến hạn. Còn <b>3 ngày</b> nữa web báo <b>Sắp đến hạn</b>, đúng ngày báo <b>Đến hạn hôm nay</b>, qua ngày mà chưa trả báo <b>Quá hạn</b> kèm dòng nhắc thanh toán.</li>
        <li>Đơn nào có <b>hạn riêng</b> đặt ngay trên đơn bán thì tính theo hạn riêng đó, không bị hạn chung của khách ghi đè. Ví dụ cùng một khách: đơn 12/12 hạn riêng 20 ngày đến hạn 01/01, đơn 14/12 hạn riêng 15 ngày đến hạn 29/12. Tiền khách trả trừ vào khoản nợ cũ nhất trước.</li>
        <li>Cảnh báo hiện tại đây và ở Tổng quan khi mở web, web chưa tự gửi tin nhắn cho khách.</li>
      </ul>`
  },
  stock: {
    title: "Tồn & hao hụt dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Ước tính hàng còn trong vựa: <b>tồn = tổng nhập − tổng bán − kg hỏng, héo</b>.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Cuối ngày hàng nào hỏng, héo thì bấm <b>Ghi hao hụt</b> và nhập số kg.</li>
        <li>Xem cột Tồn ước tính để biết còn bao nhiêu hàng mà quyết định nhập thêm hay bán tiếp.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li><b>Tồn âm màu đỏ</b> nghĩa là lượng bán đang nhiều hơn lượng nhập đã ghi, cần kiểm tra lại phiếu nhập hoặc đơn bán.</li>
        <li>Tỷ lệ hao hụt là kg hỏng, héo chia cho tổng kg nhập.</li>
      </ul>`
  },
  profit: {
    title: "Lãi lỗ theo ngày dùng để làm gì?",
    html: `<h3>Mục này để làm gì</h3>
      <p>Tính lãi từng ngày: <b>doanh thu bán sỉ − tiền nhập hàng − bao bì, vận chuyển, nhân viên thuê theo ngày, bốc xếp và phí chợ</b>.</p>
      <h3>Cách sử dụng</h3>
      <ol>
        <li>Mỗi ngày bấm <b>Nhập chi phí ngày</b> và ghi vận chuyển khác chưa ghi trên đơn, số nhân viên thuê, tiền công và phí chợ. Bao bì và vận chuyển đã ghi trên từng đơn bán tự cộng vào chi phí; chỉ ghi thêm phần chưa ghi trên đơn ở ô “Bao bì khác” và “Vận chuyển khác”.</li>
        <li>Doanh thu và tiền nhập web tự lấy từ đơn bán và đơn nhập trong ngày.</li>
      </ol>
      <h3>Lưu ý</h3>
      <ul>
        <li><b>Tiền nhập tính vào ngày mua</b> nên ngày nhập nhiều hàng lãi có thể âm, ngày sau bán tiếp lại lãi cao. Hãy xem nhiều ngày liên tiếp, đừng nhìn một ngày.</li>
        <li>Nhớ nhập chi phí mỗi ngày thì số lãi mới đúng.</li>
      </ul>`
  }
};
function openSectionInfo() {
  const info = SECTION_INFO[section];
  if (!info) return;
  $("#infoModalTitle").textContent = info.title;
  $("#infoModalBody").innerHTML = info.html;
  $("#infoModalWrap").hidden = false;
}
function closeSectionInfo() { $("#infoModalWrap").hidden = true; }

function render(animateEnter = false) {
  const meta = SECTIONS.find((s) => s.key === section);
  $("#pageTitle").textContent = meta.label;
  $("#pageSub").textContent = meta.sub;
  const mobileSection = $("#mobileSection");
  if (mobileSection) mobileSection.textContent = meta.label;
  renderNav();
  const infoBtn = $("#sectionInfoBtn");
  if (infoBtn) {
    infoBtn.hidden = !SECTION_INFO[section];
    infoBtn.setAttribute("aria-label", "Giải thích mục " + meta.label);
    infoBtn.removeAttribute("title");
  }
  const content = $("#content");
  content.dataset.section = section;
  if (!DB) return; /* giữ skeleton tĩnh trong lúc chờ dữ liệu thật */
  content.removeAttribute("aria-busy");
  /* Chỉ chuyển mục mới chạy hiệu ứng hiện hình; lọc tìm kiếm/cập nhật nền
     vẽ lại không hiệu ứng để không nháy màn hình mỗi phím gõ. */
  content.classList.toggle("no-enter-anim", !animateEnter);
  content.innerHTML = VIEWS[section]();
  bindRowActions(content);
  bindBulkDelete(content);
  bindPicks(content);
  if (section === "quotes") bindQuoteActions(content);
  if (section === "catalog") bindCatalogActions(content);
  if (section === "delivery") bindDeliveryOrder(content);
  if (section === "debt") content.querySelectorAll("[data-debt-filter]").forEach((b) => b.addEventListener("click", () => { debtFilter = b.dataset.debtFilter; render(); }));
  bindChartTips(content);
  if (section === "dashboard") bindDashFilter(content);
  bindSearch();
  const msgBtn = $("#msgOrderBtn");
  if (msgBtn) msgBtn.addEventListener("click", openMsgOrder);
  const quickSale = $("#quickSaleBtn");
  if (quickSale) quickSale.addEventListener("click", () => { go("sales"); openForm("sales", null); });
  const dateInput = $("#deliveryDate");
  if (dateInput) bindDateInput(dateInput, (iso) => { if (iso !== deliveryDate) { deliveryDate = iso; render(); } });
  const todayBtn = $("#deliveryToday");
  if (todayBtn) todayBtn.addEventListener("click", () => { deliveryDate = todayISO(); render(); });
}

/* Xoay điện thoại / đổi cỡ cửa sổ qua mốc 600px: vẽ lại để biểu đồ
   đổi bố cục điện thoại <-> máy tính, không giữ bố cục cũ ríu chữ. */
let chartNarrowState = narrowChart(), chartResizeTimer = 0;
window.addEventListener("resize", () => {
  clearTimeout(chartResizeTimer);
  chartResizeTimer = setTimeout(() => {
    if (narrowChart() !== chartNarrowState) { chartNarrowState = narrowChart(); render(); }
  }, 200);
});


/* ---------- Trợ lý Súp Lơ giai đoạn 1 + 2 ----------
   Súp Lơ nhỏ ở góc phải dưới: chào theo giờ + tên, nhắc một việc quan
   trọng nhất từ dữ liệu thật, tự tắt sau 5 giây hoặc bấm để tắt. Trạng
   thái nhắc lưu theo tài khoản/ngày (bản chính + bản cũ ở máy chủ; demo
   ở trình duyệt) nên không nhắc lại cùng loại trong ngày. Khoảng tuần
   một lần hỏi góp ý; góp ý bản chính/bản cũ gửi về Admin, demo không gửi. */
const ASSISTANT_CONFIG = { mode: "server", assetBase: "https://nexflow.pro.vn/sot-rau-app/assets/", demo: false, hideWhenOff: false };
const assistantStateCache = { loaded: false, enabled: true, shownTypes: [], feedbackDue: false, date: "" };
let assistantBubbleTimer = null;
let assistantCurrentType = "";
let assistantInitStarted = false;
function assistantAsset(name) { return ASSISTANT_CONFIG.assetBase + name; }
function assistantUserName() {
  const full = typeof currentUser !== "undefined" && currentUser
    ? String(currentUser.fullName || currentUser.username || "").trim() : "";
  const words = full.split(/\s+/).filter(Boolean);
  return words.length > 2 ? words.slice(-2).join(" ") : full;
}
function assistantGreetingPrefix() {
  const h = new Date().getHours();
  const part = h < 4 ? "Khuya rồi" : h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
  const name = assistantUserName();
  return name ? `${part}, ${name}!` : `${part}!`;
}
function assistantCanSeeDebt() {
  return typeof canSeeDebtUI !== "function" || canSeeDebtUI();
}
function assistantCandidate() {
  const prefix = assistantGreetingPrefix();
  const daysLeft = typeof currentUser !== "undefined" && currentUser && currentUser.subscription
    ? currentUser.subscription.daysLeft : null;
  const expiry = (daysLeft !== null && daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 7) ? {
    type: "expiry", mood: "focus",
    text: `${prefix} Gói Sọt Rau ${daysLeft === 0 ? "hết hạn hôm nay" : `còn ${daysLeft} ngày nữa là hết hạn`} rồi. Nhắn Zalo 0943 338 398 để gia hạn nhé, dữ liệu vẫn được giữ nguyên.`,
    actionLabel: "Nhắn Zalo gia hạn", actionHref: "https://zalo.me/0943338398"
  } : null;
  if (expiry && daysLeft <= 3) return expiry;
  let ex = null;
  try { ex = dashboardExtras(); } catch (e) { ex = null; }
  if (ex && assistantCanSeeDebt() && ex.dueCustomers > 0 && ex.dueAmount > 0) {
    return { type: "debt", mood: "focus",
      text: `${prefix} Có ${ex.dueCustomers} khách nợ đến hạn hoặc quá hạn, tổng ${money(ex.dueAmount)}. Mình nhắc thu tiền trước nhé.`,
      actionLabel: "Xem công nợ", section: "debt" };
  }
  if (ex && ex.undeliveredCount > 0) {
    return { type: "delivery", mood: "focus",
      text: `${prefix} Hôm nay còn ${ex.undeliveredCount} đơn chưa giao cho ${ex.undeliveredCustomers} khách (${kg(ex.undeliveredKg)}). Soạn hàng rồi mình đi giao nhé.`,
      actionLabel: "Xem giao hàng", section: "delivery" };
  }
  let negative = [];
  try { negative = stockRows().filter((r) => r.stock < 0).sort((a, b) => a.stock - b.stock); } catch (e) { negative = []; }
  if (negative.length) {
    return { type: "stock", mood: "focus",
      text: `${prefix} Có ${negative.length} mặt hàng đang tồn âm, nặng nhất là ${negative[0].product} ${kg(negative[0].stock)}. Kiểm tra lại phiếu nhập hoặc đơn bán nhé.`,
      actionLabel: "Xem tồn kho", section: "stock" };
  }
  if (expiry) return expiry;
  if (assistantStateCache.feedbackDue) {
    return { type: "feedback", mood: "glasses", alsoRecord: ["greeting"],
      text: `${prefix} Dùng Sọt Rau có chỗ nào chưa ưng, hay muốn thêm tính năng gì không? Kể Súp Lơ nghe nhé.`,
      actionLabel: "Góp ý ngay", feedback: true };
  }
  const cheer = [
    "Hôm nay mình soạn đúng, giao đủ, thu đúng nhé!",
    "Một ngày mới ở vựa bắt đầu rồi, Súp Lơ ở góc này cổ vũ nhé!",
    "Chúc vựa hôm nay đơn đều, hàng tươi, tiền về gọn nhé!",
    "Mình bắt đầu nhẹ nhàng thôi: xem đơn, soạn hàng, rồi giao thật chuẩn nhé!"
  ];
  const daySeed = Number(todayISO().replace(/-/g, "")) || 0;
  return { type: "greeting", mood: "happy", text: `${prefix} ${cheer[daySeed % cheer.length]}` };
}
function assistantDemoRead() {
  try {
    const raw = JSON.parse(localStorage.getItem("sotrau-demo-assistant.v1") || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch (e) { return {}; }
}
function assistantDemoWrite(next) {
  try { localStorage.setItem("sotrau-demo-assistant.v1", JSON.stringify(next)); } catch (e) { /* bỏ qua */ }
}
async function assistantLoadState() {
  if (ASSISTANT_CONFIG.demo) {
    const saved = assistantDemoRead();
    const today = todayISO();
    const shown = saved.shown && Array.isArray(saved.shown[today]) ? saved.shown[today] : [];
    const last = saved.lastFeedbackPromptAt ? new Date(saved.lastFeedbackPromptAt) : null;
    Object.assign(assistantStateCache, {
      loaded: true, enabled: saved.enabled !== false, shownTypes: shown, date: today,
      feedbackDue: !last || isNaN(last) || Date.now() - last.getTime() >= 7 * 86400000
    });
    return assistantStateCache;
  }
  const data = await apiFetch("/api/assistant/state");
  Object.assign(assistantStateCache, { loaded: true }, data.assistant || {});
  return assistantStateCache;
}
async function assistantRecord(type) {
  if (!assistantStateCache.shownTypes.includes(type)) assistantStateCache.shownTypes.push(type);
  if (type === "feedback") assistantStateCache.feedbackDue = false;
  if (ASSISTANT_CONFIG.demo) {
    const saved = assistantDemoRead();
    const today = todayISO();
    saved.shown = saved.shown && typeof saved.shown === "object" ? saved.shown : {};
    saved.shown[today] = [...new Set([...(saved.shown[today] || []), type])];
    if (type === "feedback") saved.lastFeedbackPromptAt = new Date().toISOString();
    assistantDemoWrite(saved);
    return;
  }
  await apiFetch("/api/assistant/reminders", { method: "POST", body: { type } });
}
async function assistantSetEnabled(enabled) {
  assistantStateCache.enabled = !!enabled;
  if (typeof currentUser !== "undefined" && currentUser) currentUser.assistantEnabled = !!enabled;
  if (ASSISTANT_CONFIG.demo) {
    const saved = assistantDemoRead(); saved.enabled = !!enabled; assistantDemoWrite(saved);
  } else {
    const data = await apiFetch("/api/assistant/settings", { method: "PUT", body: { enabled: !!enabled } });
    if (data.assistant) Object.assign(assistantStateCache, data.assistant);
  }
  assistantRenderVisibility();
  assistantSyncAccountToggle();
}
function assistantMascotSrc(mood) {
  if (mood === "focus") return assistantAsset("sup-lo-focus.png?v=2");
  if (mood === "glasses") return assistantAsset("sup-lo-glasses.png?v=1");
  return assistantAsset("sup-lo.png?v=2");
}

/* ---------- Trợ lý Súp Lơ giai đoạn 2: hỏi đáp cách dùng ----------
   Kho câu trả lời soạn sẵn chạy trước để nhanh, đúng và không tốn API.
   Câu ngoài kho mới gửi máy chủ gọi AI với ngữ cảnh hướng dẫn Sọt Rau;
   demo không có máy chủ AI nên chỉ dùng kho soạn sẵn. Lịch sử và câu
   đang gõ nằm trong DOM/bộ nhớ phiên, đóng mở hộp không mất. */
const assistantChatState = { messages: [], busy: false, mood: "happy", greeted: false, asked: false, suggestionsOpen: true };
const ASSISTANT_KNOWLEDGE = [
  { access: "debt", keys: ["thu tien", "khach tra tien", "tra mot phan", "tra du", "ghi tien khach tra"],
    answer: "Vào Công nợ khách, tìm khách rồi bấm Thu tiền. Nhập số tiền khách trả hoặc bấm Trả đủ; hệ thống tự trừ vào đơn nợ cũ nhất trước, doanh thu và đơn bán giữ nguyên, không cần xoá đơn.",
    section: "debt", actionLabel: "Mở Công nợ khách" },
  { access: "debt", keys: ["han no", "dat han", "so ngay duoc no", "den han", "qua han", "nhac no"],
    answer: "Hạn nợ lấy hồ sơ khách làm nguồn duy nhất. Vào Công nợ khách, bấm chữ Đặt hạn ngay hoặc menu ba chấm để đặt/sửa số ngày được nợ; sửa hạn sẽ áp dụng cho mọi đơn còn nợ của khách đó. Khách đã trả đủ thì không cần đặt hạn.",
    section: "debt", actionLabel: "Mở Công nợ khách" },
  { access: "all", keys: ["ton am", "am ton", "ban nhieu hon nhap", "sao ton", "ton kho sai"],
    answer: "Tồn âm thường do bán nhiều hơn số đã nhập, thiếu phiếu nhập, ghi sai kg nhận thực hoặc chưa ghi hao hụt. Kiểm tra Nhập hàng và đơn bán của mặt hàng đó trước; đừng xoá đơn bán để chữa tồn vì sẽ sai doanh thu và công nợ.",
    section: "stock", actionLabel: "Mở Tồn & hao hụt" },
  { access: "all", keys: ["doc anh", "tai anh", "anh don", "anh hoa don", "dan tin", "zalo", "don nhap", "ocr", "sup lo ai doc"],
    answer: "Vào Bán sỉ, bấm Nhập đơn từ Zalo / ảnh, chọn khách rồi dán tin Zalo hoặc tải ảnh. Súp Lơ AI tạo đơn nháp, dòng chưa chắc tô vàng để bạn đối chiếu ảnh gốc và sửa tay; chưa bấm Lưu đơn thì chưa ghi vào hệ thống. Số trần như 200, 500 thường hiểu là gam rồi đổi thành 0,2kg, 0,5kg.",
    section: "sales", actionLabel: "Mở Bán sỉ" },
  { access: "owner", keys: ["gia han", "het han goi", "nang goi", "doi goi", "goi cuoc", "phi phan mem", "gia phan mem"],
    answer: "Khi gần hết hạn, Súp Lơ sẽ nhắc còn mấy ngày. Bạn nhắn Zalo 0943 338 398 để gia hạn; gia hạn cộng tiếp từ hạn cũ nếu chưa hết hạn nên không mất ngày còn lại, dữ liệu vựa vẫn được giữ nguyên.",
    actionLabel: "Nhắn Zalo gia hạn", actionHref: "https://zalo.me/0943338398" },
  { access: "owner", keys: ["them nhan vien", "tao nhan vien", "tai khoan nhan vien", "phan quyen", "khoa nhan vien", "mat khau nhan vien"],
    answer: "Chủ vựa vào Tài khoản nhân viên để tự tạo tài khoản, chọn mức Bán và giao hàng hoặc Thêm công nợ, đặt mật khẩu tạm và khoá/mở khi cần. Nhân viên bán/giao không xem công nợ và lãi lỗ; nhân viên thêm công nợ xem/thu nợ được nhưng vẫn không xem lãi lỗ.",
    section: "staff", actionLabel: "Mở Tài khoản nhân viên" },
  { access: "all", keys: ["bao gia", "bang gia tuan", "gia rieng tung khach", "xuat excel bao gia", "nhan ban bao gia"],
    answer: "Vào Báo giá tuần để tải Excel báo giá lên, nhân bản bảng cho khách khác, sửa giá và bấm Xuất Excel gửi khách. Khi ghi đơn bán, giá trong bảng đang áp dụng theo ngày giao sẽ được gợi ý.",
    section: "quotes", actionLabel: "Mở Báo giá tuần" },
  { access: "all", keys: ["nhap hang", "phieu nhap", "kg nhan thuc", "gia von", "nha cung cap"],
    answer: "Vào Nhập hàng, bấm Thêm đơn nhập rồi ghi ngày, mặt hàng, nhà cung cấp, kg nhận thực và giá vốn. Món lẻ chỉ biết tổng tiền thì chọn Hoá đơn tổng; hoá đơn tổng tính tiền nhập và lãi lỗ nhưng không tính tồn kho.",
    section: "purchases", actionLabel: "Mở Nhập hàng" },
  { access: "owner", keys: ["no nha cung cap", "tra nha cung cap", "con no ncc"],
    answer: "Tiền đã trả và còn nợ nhà cung cấp xem ở Nhập hàng. Nhân viên không xem được phần này; chủ vựa kiểm tra từng phiếu nhập để biết còn nợ bao nhiêu.",
    section: "purchases", actionLabel: "Mở Nhập hàng" },
  { access: "all", keys: ["ghi don ban", "them don", "ban si", "kg can thuc", "hoa don tong"],
    answer: "Vào Bán sỉ để thêm đơn bán hoặc dán tin nhắn/tải ảnh thành đơn nháp. Tiền hàng tính theo kg cân thực; cân xong sửa kg cân thực rồi lưu. Hoá đơn tổng dùng cho món lẻ chỉ biết tổng tiền, vẫn tính doanh thu/công nợ nhưng không tính tồn kho.",
    section: "sales", actionLabel: "Mở Bán sỉ" },
  { access: "all", keys: ["giao hang", "soan hang", "du tru nhap", "in phieu", "di giao", "chua giao"],
    answer: "Vào Giao hàng hôm nay theo ba bước: 1 Dự trù nhập, 2 Soạn hàng, 3 Đi giao. Dự trù tách tổng cần giao và số cần nhập sau trừ tồn; soạn xong in phiếu, giao xong chuyển trạng thái Đã giao.",
    section: "delivery", actionLabel: "Mở Giao hàng hôm nay" },
  { access: "all", keys: ["hao hut", "hang hong", "hang heo", "ghi hao hut"],
    answer: "Vào Tồn & hao hụt, bấm Ghi hao hụt và nhập kg hỏng/héo của mặt hàng. Hao hụt sẽ trừ vào tồn để số còn lại đúng hơn.",
    section: "stock", actionLabel: "Mở Tồn & hao hụt" },
  { access: "profit", keys: ["lai lo", "lai ngay", "chua tinh duoc lai", "chi phi ngay", "loi nhuan"],
    answer: "Lãi ngày bằng doanh thu trừ tiền nhập trong kỳ và chi phí ngày. Nếu có doanh thu mà chưa ghi tiền nhập, hệ thống hiện Chưa tính được lãi để tránh lãi ảo. Cuối ngày vào Lãi lỗ theo ngày nhập chi phí chưa ghi trên đơn.",
    section: "profit", actionLabel: "Mở Lãi lỗ theo ngày" },
  { access: "all", keys: ["danh muc", "them loai rau", "them mat hang", "tai file mau", "excel danh muc", "gia de nghi"],
    answer: "Vào Danh mục & Giá để thêm mặt hàng, đơn vị và giá. Muốn nhập hàng loạt thì bấm Tải file mẫu, điền Excel rồi Nhập từ Excel; mặt hàng đã có sẽ cập nhật giá, chưa có sẽ thêm mới.",
    section: "catalog", actionLabel: "Mở Danh mục & Giá" },
  { access: "all", keys: ["them khach", "khach moi", "ho so khach"],
    answer: "Thêm khách ở Công nợ khách, hoặc thêm ngay khi ghi đơn bán nếu form có nút thêm khách. Nhập tên khách và số ngày được nợ nếu khách mua chịu.",
    section: "debt", actionLabel: "Mở Công nợ khách", debtSection: true },
  { access: "all", keys: ["tong quan", "bo loc ngay", "tuan nay", "thang nay", "tien da thu hom nay"],
    answer: "Tổng quan có bộ lọc Hôm nay, Tuần này, Tháng này và Tùy chọn cho doanh thu, lãi và tiền đã thu. Tổng còn nợ, nợ đến hạn và đơn chưa giao luôn là trạng thái hiện tại.",
    section: "dashboard", actionLabel: "Mở Tổng quan" },
  { access: "all", keys: ["xoa nham", "khoi phuc", "xoa co lay lai", "sua don", "sua sai"],
    answer: "Sửa thì bấm menu ba chấm ở dòng cần sửa rồi chọn Sửa. Xoá là xoá hẳn, không có nút khôi phục trong phần mềm, nên kiểm tra kỹ trước khi xác nhận; lỡ xoá thì nhập lại dòng đó.",
    section: "guide", actionLabel: "Mở Hướng dẫn" },
  { access: "all", keys: ["mat khau", "doi mat khau", "quen mat khau"],
    answer: "Đổi mật khẩu trong Thông tin tài khoản ở cuối thanh menu. Nếu quên mật khẩu nhân viên, chủ vựa đặt lại mật khẩu tạm trong Tài khoản nhân viên; chủ vựa quên thì nhắn Zalo 0943 338 398 để được hỗ trợ.",
    actionLabel: "Nhắn Zalo hỗ trợ", actionHref: "https://zalo.me/0943338398" },
  { access: "owner", keys: ["tri nho sup lo", "ai hoc", "hoc chung", "xoa tri nho"],
    answer: "Trí nhớ Súp Lơ AI nằm cuối Danh mục & Giá. Súp Lơ học tên viết tắt, đơn vị và mẫu ảnh từ đơn đã lưu của riêng vựa; xoá một mục chỉ bỏ cách hiểu đã học đó, AI vẫn đọc bằng tiêu chí gốc. Học chung do Admin bật/tắt cho từng vựa.",
    section: "catalog", actionLabel: "Mở Danh mục & Giá" },
  { access: "all", keys: ["gop y", "phan nan", "chua ung", "muon them tinh nang", "bao loi"],
    answer: "Bạn kể Súp Lơ nghe chỗ chưa ưng hoặc tính năng muốn thêm nhé. Bấm nút Gửi góp ý, nội dung sẽ tới Admin để xem xét.",
    feedback: true, actionLabel: "Gửi góp ý" },
  { access: "all", keys: ["tat tro ly", "bat tro ly", "tat sup lo", "khong nhac nua"],
    answer: "Bạn tắt/bật nhắc việc của Súp Lơ trong Thông tin tài khoản, hoặc bấm nút Tắt nhắc việc ở cuối hộp trò chuyện này. Tắt nhắc việc không xoá dữ liệu của vựa.",
    actionLabel: "Tắt nhắc việc", toggleAssistant: true },
  { access: "all", keys: ["huong dan", "cach dung", "bat dau", "nguoi moi", "quy trinh mot ngay"],
    answer: "Vòng lặp một ngày là nhập hàng → bán sỉ → giao hàng → thu tiền → cuối ngày ghi hao hụt và chi phí. Mục Hướng dẫn sử dụng có quy trình đầy đủ và nút Xem lại hướng dẫn.",
    section: "guide", actionLabel: "Mở Hướng dẫn" },
  { access: "all", keys: ["xin chao", "chao sup lo", "hello", "hi sup lo"],
    answer: "Chào bạn, Súp Lơ đây. Bạn hỏi mình cách thu tiền, đặt hạn nợ, đọc ảnh đơn, soạn hàng hay chỗ nào chưa rõ trong Sọt Rau nhé.",
    mood: "happy" }
];
function assistantNormalizeText(value) {
  return String(value || "").normalize("NFC").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function assistantRole() {
  if (ASSISTANT_CONFIG.demo) return "owner";
  if (typeof currentUser === "undefined" || !currentUser) return "owner";
  if (currentUser.role === "owner") return "owner";
  return currentUser.permissionLevel === "debt" ? "debt" : "sales";
}
function assistantAccessAllowed(access) {
  const role = assistantRole();
  if (!access || access === "all") return true;
  if (access === "debt") return role === "owner" || role === "debt";
  if (access === "profit" || access === "owner") return role === "owner";
  return false;
}
function assistantFindKnowledge(question) {
  const q = " " + assistantNormalizeText(question) + " ";
  let best = null;
  for (const item of ASSISTANT_KNOWLEDGE) {
    let score = 0;
    for (const key of item.keys) {
      const k = assistantNormalizeText(key);
      if (k && q.includes(k)) score += k.split(" ").length * 3 + Math.min(k.length, 24);
    }
    if (score && (!best || score > best.score)) best = { item, score };
  }
  return best && best.score >= 6 ? best.item : null;
}
function assistantSuggestions() {
  const role = assistantRole();
  const base = ["Còn bao nhiêu đơn chưa giao?", "Rau nào bán chạy nhất tuần này?",
    "Đọc ảnh đơn thế nào?", "Sao tồn bị âm?"];
  if (role === "owner" || role === "debt") base.unshift("Hôm nay thu bao nhiêu?", "Khách nào nợ nhiều nhất?");
  if (role === "owner") base.push("Tháng này lãi bao nhiêu?");
  return base.slice(0, 7);
}

/* ---------- Trợ lý Súp Lơ giai đoạn 3: hỏi số liệu vựa ----------
   Nhận diện ý định tại giao diện; số tính trực tiếp từ dữ liệu vựa
   bằng logic Tổng quan đã kiểm chứng, AI không bịa số. Bản chính và
   bản cũ gửi ý định lên máy chủ tính và chặn quyền ở máy chủ; demo
   tính tại chỗ từ dữ liệu mẫu. Câu tự do không nhận diện được mới
   nhờ AI phân loại ý định ở máy chủ rồi hệ thống lấy số thật. */
const ASSISTANT_DATA_INTENTS = {
  collected: { access: "debt", section: "debt", actionLabel: "Mở Công nợ khách" },
  revenue: { access: "all", section: "dashboard", actionLabel: "Mở Tổng quan" },
  profit: { access: "profit", section: "profit", actionLabel: "Mở Lãi lỗ theo ngày" },
  debtTotal: { access: "debt", section: "debt", actionLabel: "Mở Công nợ khách" },
  debtTop: { access: "debt", section: "debt", actionLabel: "Mở Công nợ khách" },
  debtDue: { access: "debt", section: "debt", actionLabel: "Mở Công nợ khách" },
  supplierDebt: { access: "owner", section: "purchases", actionLabel: "Mở Nhập hàng" },
  undelivered: { access: "all", section: "delivery", actionLabel: "Mở Giao hàng hôm nay" },
  deliveryToday: { access: "all", section: "delivery", actionLabel: "Mở Giao hàng hôm nay" },
  topProduct: { access: "all", section: "dashboard", actionLabel: "Mở Tổng quan" },
  negativeStock: { access: "all", section: "stock", actionLabel: "Mở Tồn & hao hụt" }
};
function assistantDataPeriod(q) {
  if (/hom qua/.test(q)) return "yesterday";
  if (/tuan truoc/.test(q)) return "lastWeek";
  if (/thang truoc/.test(q)) return "lastMonth";
  if (/tuan/.test(q)) return "week";
  if (/thang/.test(q)) return "month";
  return "today";
}
function assistantDataIntent(question) {
  const q = " " + assistantNormalizeText(question) + " ";
  const has = (...keys) => keys.some((k) => q.includes(k));
  const howTo = has(" o dau", " the nao", " cach ", " lam sao", " huong dan", " sao ton", " vi sao", " tai sao");
  const strongMark = has("bao nhieu", "khach nao", "mon nao", "mat hang nao", "con may", "nhieu nhat", "lau nhat");
  if (howTo && !strongMark) return null;
  const dataMark = strongMark || has("tong", "hom nay", "tuan", "thang", "chua giao", "ban chay", "con no", "den han", "qua han");
  if (!dataMark) return null;
  let intent = "";
  if (has("no nha cung cap", "no ncc", "con no ncc")) intent = "supplierDebt";
  else if (has("chua giao")) intent = "undelivered";
  else if (has("ban chay", "ban nhieu nhat", "rau nao ban")) intent = "topProduct";
  else if (has("ton am") && has("mon nao", "mat hang nao", "bao nhieu", "danh sach", "co ton am", "nao dang")) intent = "negativeStock";
  else if (has("no nhieu nhat", "no lau nhat", "khach nao no")) intent = "debtTop";
  else if (has("den han", "qua han") && has("bao nhieu", "khach nao", "tong", "hom nay", "may khach")) intent = "debtDue";
  else if (has("thu duoc", "thu bao nhieu", "tien da thu", "da thu", "thu tien") &&
    has("bao nhieu", "duoc", "tong", "hom nay", "tuan", "thang")) intent = "collected";
  else if (has("lai", "loi nhuan", "lo bao nhieu") && has("bao nhieu", "hom nay", "tuan", "thang", "tong")) intent = "profit";
  else if (has("doanh thu", "ban duoc", "tien ban")) intent = "revenue";
  else if (has("tong con no", "con no bao nhieu", "khach con no", "tong no", "no tong")) intent = "debtTotal";
  else if (has("don giao", "giao bao nhieu", "giao may don", "tong don")) intent = "deliveryToday";
  if (!intent) return null;
  return { intent, period: assistantDataPeriod(q) };
}
function assistantPeriodRange(period) {
  const today = todayISO();
  if (period === "yesterday") { const d = addDaysISO(today, -1); return { from: d, to: d, label: "Hôm qua" }; }
  if (period === "week" || period === "lastWeek") {
    const dow = (new Date(today + "T00:00:00").getDay() + 6) % 7;
    const monday = addDaysISO(today, -dow);
    if (period === "week") return { from: monday, to: today, label: "Tuần này" };
    return { from: addDaysISO(monday, -7), to: addDaysISO(monday, -1), label: "Tuần trước" };
  }
  if (period === "month" || period === "lastMonth") {
    const first = today.slice(0, 8) + "01";
    if (period === "month") return { from: first, to: today, label: "Tháng này" };
    const prevEnd = addDaysISO(first, -1);
    return { from: prevEnd.slice(0, 8) + "01", to: prevEnd, label: "Tháng trước" };
  }
  return { from: today, to: today, label: "Hôm nay" };
}
function assistantDataAnswerLocal(intent, period) {
  const meta = ASSISTANT_DATA_INTENTS[intent];
  const range = assistantPeriodRange(period);
  const ex = dashboardExtras();
  let answer = "";
  if (intent === "collected") {
    const c = periodCollected(range.from, range.to);
    answer = `${range.label} vựa đã thu ${money(c.amount)} qua ${c.count} lượt thu. Đây là tiền khách trả thật trong kỳ, tách khỏi doanh thu ghi nhận khi bán.`;
  } else if (intent === "revenue") {
    const f = periodFigures(range.from, range.to);
    answer = `${range.label} doanh thu ${money(f.revenue)} từ ${f.orders} đơn bán. Doanh thu ghi nhận ngay khi ghi đơn, khách chưa trả thì phần còn lại nằm ở Công nợ khách.`;
  } else if (intent === "profit") {
    const f = periodFigures(range.from, range.to);
    if (f.revenue > 0 && f.importCost === 0) {
      answer = `${range.label} chưa tính được lãi vì có doanh thu ${money(f.revenue)} nhưng chưa ghi tiền nhập. Bạn ghi phiếu nhập rồi Súp Lơ tính lại nhé.`;
    } else {
      const word = f.profit < 0 ? `lỗ ${money(-f.profit)}` : `lãi ${money(f.profit)}`;
      answer = `${range.label} ${word}: doanh thu ${money(f.revenue)} trừ tiền nhập ${money(f.importCost)} và chi phí ${money(f.costs)}.`;
    }
  } else if (intent === "debtTotal" || intent === "debtTop" || intent === "debtDue") {
    const customers = allCustomers().filter((c) => c.debt > 0);
    const total = sum(customers, (c) => c.debt);
    if (intent === "debtTotal") {
      answer = customers.length
        ? `Hiện tại khách còn nợ tổng ${money(total)} ở ${customers.length} khách. Nợ đến hạn hoặc quá hạn là ${money(ex.dueAmount)} của ${ex.dueCustomers} khách.`
        : "Hiện tại không khách nào còn nợ, vựa thu đủ rồi nhé.";
    } else if (intent === "debtTop") {
      if (!customers.length) answer = "Hiện tại không khách nào còn nợ nhé.";
      else {
        const top = [...customers].sort((a, b) => b.debt - a.debt)[0];
        const oldest = [...customers].sort((a, b) => b.age - a.age)[0];
        answer = `Khách nợ nhiều nhất là ${top.name} với ${money(top.debt)}. Nợ lâu nhất là ${oldest.name}, khoản cũ nhất ${oldest.age} ngày, còn nợ ${money(oldest.debt)}.`;
      }
    } else {
      answer = ex.dueAmount > 0
        ? `Hiện tại có ${money(ex.dueAmount)} nợ đến hạn hoặc quá hạn của ${ex.dueCustomers} khách. Bạn vào Công nợ khách bấm Thu tiền để nhắc thu trước nhé.`
        : "Hiện tại chưa có khoản nợ nào đến hạn hoặc quá hạn nhé.";
    }
  } else if (intent === "supplierDebt") {
    const today = todayISO();
    const rows = DB.purchases.filter((p) => p.date <= today);
    const owing = rows.filter((p) => buyTotal(p) - Math.round(num(p.paid)) > 0);
    const total = sum(owing, (p) => buyTotal(p) - Math.round(num(p.paid)));
    const suppliers = new Set(owing.map((p) => String(p.supplier || "").trim()).filter(Boolean));
    answer = total > 0
      ? `Hiện tại vựa còn nợ nhà cung cấp ${money(total)}${suppliers.size ? ` ở ${suppliers.size} nhà cung cấp` : ""}, tính từ các phiếu nhập chưa trả đủ.`
      : "Hiện tại vựa không còn nợ nhà cung cấp trên các phiếu nhập đã ghi nhé.";
  } else if (intent === "undelivered") {
    answer = ex.todaySales.length
      ? `Hôm nay còn ${ex.undeliveredCount}/${ex.todaySales.length} đơn chưa giao, ${kg(ex.undeliveredKg)} cho ${ex.undeliveredCustomers} khách.`
      : "Hôm nay chưa có đơn giao nào được ghi nhé.";
  } else if (intent === "deliveryToday") {
    answer = ex.todaySales.length
      ? `Hôm nay có ${ex.todaySales.length} đơn giao, tổng ${kg(sum(ex.todaySales, kgRealOf))} cân thực, trong đó còn ${ex.undeliveredCount} đơn chưa giao.`
      : "Hôm nay chưa có đơn giao nào được ghi nhé.";
  } else if (intent === "topProduct") {
    const by = {};
    for (const s of DB.sales.filter((x) => x.date >= range.from && x.date <= range.to && !isLump(x))) {
      const k = kgRealOf(s); if (!(k > 0)) continue;
      by[s.product] = (by[s.product] || 0) + k;
    }
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3);
    answer = top.length
      ? `${range.label} bán chạy nhất là ${top[0][0]} với ${kg(top[0][1])}${top.length > 1 ? `, tiếp theo ${top.slice(1).map(([n, v]) => `${n} ${kg(v)}`).join(", ")}` : ""}. Chỉ tính kg cân thực, không tính thùng/bó/quả.`
      : `${range.label} chưa có mặt hàng kg nào bán ra để xếp hạng nhé.`;
  } else if (intent === "negativeStock") {
    const neg = stockRows().filter((r) => r.stock < 0).sort((a, b) => a.stock - b.stock);
    answer = neg.length
      ? `Có ${neg.length} mặt hàng tồn âm: ${neg.slice(0, 5).map((r) => `${r.product} ${kg(r.stock)}`).join(", ")}${neg.length > 5 ? ` và ${neg.length - 5} mặt hàng nữa` : ""}. Thường do thiếu phiếu nhập hoặc ghi sai kg nhận thực.`
      : "Hiện tại không mặt hàng nào tồn âm nhé.";
  }
  return { answer, section: meta.section, actionLabel: meta.actionLabel, mood: "glasses" };
}
function assistantSetMood(mood) {
  assistantChatState.mood = mood || "happy";
  const img = document.querySelector("#supLoMascotImg");
  if (img) img.src = assistantMascotSrc(assistantChatState.mood);
  const head = document.querySelector("#supLoChatMascot");
  if (head) head.src = assistantMascotSrc(assistantChatState.mood);
}
function assistantChatScroll() {
  const box = document.querySelector("#supLoChatMessages");
  if (box) box.scrollTop = box.scrollHeight;
}
/* Highlight nhẹ cụm từ chính trong câu trả lời Súp Lơ: tên màn hình,
   nút bấm và số liệu quan trọng, tối đa 4 cụm mỗi câu. Chỉ tạo text
   node và span bằng DOM nên câu AI trả về không chèn được mã. */
const ASSISTANT_HIGHLIGHT_TERMS = [
  "Nhập đơn từ Zalo / ảnh", "Trí nhớ Súp Lơ AI", "Xuất Excel gửi khách",
  "Giao hàng hôm nay", "Tài khoản nhân viên", "Thông tin tài khoản",
  "Nhập từ Excel", "Xuất danh mục", "Thêm mặt hàng", "Chưa tính được lãi", "Lãi lỗ theo ngày",
  "Danh mục & Giá", "Hướng dẫn sử dụng", "Công nợ khách",
  "Báo giá tuần", "Tồn & hao hụt", "Thêm đơn nhập", "Hoá đơn tổng",
  "Tải file mẫu", "Dự trù nhập", "Đặt hạn ngay", "Gửi góp ý",
  "Tắt nhắc việc", "Soạn hàng", "Ghi hao hụt", "kg cân thực",
  "kg nhận thực", "Nhập hàng", "Đi giao", "Đã giao", "Thu tiền",
  "Trả đủ", "Lưu đơn", "tô vàng", "Bán sỉ", "Tổng quan",
  "hạn nợ", "tồn âm", "đơn nháp"
];
function assistantHighlightRanges(text) {
  const lower = text.toLowerCase();
  const candidates = [];
  for (const term of ASSISTANT_HIGHLIGHT_TERMS) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx >= 0) candidates.push({ start: idx, end: idx + term.length, prio: 0 });
  }
  const numRe = /0943 338 398|\b\d{1,3}(?:[.,]\d{3})+(?:đ|kg)?|\b\d+(?:[.,]\d+)?\s?(?:kg|%|ngày|đơn|đ)/g;
  let m;
  while ((m = numRe.exec(text)) !== null) {
    candidates.push({ start: m.index, end: m.index + m[0].length, prio: 1 });
  }
  candidates.sort((a, b) => a.prio - b.prio || a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= 4) break;
    if (picked.some((p) => c.start < p.end && c.end > p.start)) continue;
    picked.push(c);
  }
  return picked.sort((a, b) => a.start - b.start);
}
function assistantRenderAnswerText(p, text, shownLen) {
  const full = String(text || "");
  const limit = shownLen == null ? full.length : Math.min(shownLen, full.length);
  p.textContent = "";
  let pos = 0;
  for (const r of assistantHighlightRanges(full)) {
    if (r.start >= limit) break;
    if (r.start > pos) p.appendChild(document.createTextNode(full.slice(pos, Math.min(r.start, limit))));
    const span = document.createElement("span");
    span.className = "sup-lo-hl";
    span.textContent = full.slice(r.start, Math.min(r.end, limit));
    p.appendChild(span);
    pos = Math.min(r.end, limit);
    if (pos >= limit) break;
  }
  if (pos < limit) p.appendChild(document.createTextNode(full.slice(pos, limit)));
}
function assistantAppendMessage(role, text, options = {}) {
  const box = document.querySelector("#supLoChatMessages");
  if (!box) return null;
  const row = document.createElement("div");
  row.className = "sup-lo-chat-row " + (role === "user" ? "is-user" : "is-bot");
  if (role !== "user") {
    const img = document.createElement("img");
    img.className = "sup-lo-chat-avatar";
    img.src = assistantMascotSrc(options.mood || "glasses");
    img.alt = ""; img.setAttribute("aria-hidden", "true");
    row.appendChild(img);
  }
  const bubble = document.createElement("div");
  bubble.className = "sup-lo-chat-bubble";
  const p = document.createElement("p");
  if (role === "user") p.textContent = text; else assistantRenderAnswerText(p, text);
  bubble.appendChild(p);
  row.appendChild(bubble);
  box.appendChild(row);
  if (!options.deferActions) assistantAppendChatActions(bubble, options);
  assistantChatScroll();
  return row;
}
function assistantAppendChatActions(bubble, options = {}) {
  const actions = [];
  if (options.actionLabel && (options.section || options.actionHref || options.feedback || options.toggleAssistant)) {
    const action = options.actionHref ? document.createElement("a") : document.createElement("button");
    action.className = "sup-lo-chat-action";
    action.textContent = options.actionLabel;
    if (options.actionHref) {
      action.href = options.actionHref; action.target = "_blank"; action.rel = "noopener";
    } else {
      action.type = "button";
      action.addEventListener("click", async () => {
        if (options.feedback) { assistantCloseChat(); openAssistantFeedback(options.feedbackText || ""); }
        else if (options.toggleAssistant) {
          try {
            await assistantSetEnabled(!assistantStateCache.enabled);
            assistantSyncChatToggle();
            toast(assistantStateCache.enabled ? "Đã bật lại nhắc việc của Súp Lơ." : "Đã tắt nhắc việc của Súp Lơ.", "success");
          } catch (e) { toast(e.message || "Chưa đổi được cài đặt trợ lý.", "error"); }
        } else if (options.section && typeof go === "function") {
          if (typeof sectionAllowed === "function" && !sectionAllowed(options.section)) {
            toast("Tài khoản của bạn chưa có quyền vào mục này, bạn nhờ chủ vựa giúp nhé.", "info");
            return;
          }
          assistantCloseChat(); go(options.section);
        }
      });
    }
    actions.push(action);
  }
  if (options.feedback && options.actionLabel !== "Gửi góp ý") {
    const fb = document.createElement("button");
    fb.type = "button"; fb.className = "sup-lo-chat-action is-ghost"; fb.textContent = "Gửi câu hỏi cho Admin";
    fb.addEventListener("click", () => { assistantCloseChat(); openAssistantFeedback(options.feedbackText || ""); });
    actions.push(fb);
  }
  if (actions.length) {
    const wrap = document.createElement("div");
    wrap.className = "sup-lo-chat-actions";
    actions.forEach((a) => wrap.appendChild(a));
    bubble.appendChild(wrap);
  }
  assistantChatScroll();
}

/* Hiệu ứng Súp Lơ đang gõ: ba chấm động trước, rồi chữ hiện dần theo
   cụm từ, nút hành động hiện sau khi chữ xong. Tổng chờ tối đa ~3 giây;
   câu gọi AI đã chờ thật thì không cộng thêm trễ thừa. Giảm chuyển
   động thì hiện ngay. Đóng/mở hộp không mất trạng thái vì bong bóng
   và bộ hẹn giờ vẫn nằm trong DOM. */
function assistantReducedMotion() {
  return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}
function assistantWait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function assistantAppendTyping(mood) {
  const box = document.querySelector("#supLoChatMessages");
  if (!box) return null;
  const row = document.createElement("div");
  row.className = "sup-lo-chat-row is-bot is-typing";
  row.setAttribute("aria-label", "Súp Lơ đang gõ");
  row.setAttribute("aria-busy", "true");
  const img = document.createElement("img");
  img.className = "sup-lo-chat-avatar";
  img.src = assistantMascotSrc(mood || "focus");
  img.alt = ""; img.setAttribute("aria-hidden", "true");
  row.appendChild(img);
  const bubble = document.createElement("div");
  bubble.className = "sup-lo-chat-bubble sup-lo-typing-bubble";
  const dots = document.createElement("span");
  dots.className = "sup-lo-typing-dots";
  dots.setAttribute("aria-hidden", "true");
  dots.innerHTML = "<i></i><i></i><i></i>";
  bubble.appendChild(dots);
  row.appendChild(bubble);
  box.appendChild(row);
  assistantChatScroll();
  return row;
}
async function assistantRevealAnswer(text, options = {}, typingRow = null, startedAt = 0) {
  const answer = String(text || "");
  if (assistantReducedMotion()) {
    if (typingRow) typingRow.remove();
    return assistantAppendMessage("bot", answer, options);
  }
  const row = typingRow || assistantAppendTyping(options.mood || "glasses");
  if (!row) return assistantAppendMessage("bot", answer, options);
  const bubble = row.querySelector(".sup-lo-chat-bubble");
  const avatar = row.querySelector(".sup-lo-chat-avatar");
  if (avatar) avatar.src = assistantMascotSrc(options.mood || "glasses");
  // Ba chấm: câu soạn sẵn chờ nhẹ theo độ dài; câu AI đã chờ thật
  // (startedAt) thì chỉ bù phần còn thiếu tới mức tối thiểu tự nhiên.
  const dotsMs = Math.max(800, Math.min(1500, 700 + answer.length * 3));
  const elapsed = startedAt ? Date.now() - startedAt : 0;
  if (elapsed < dotsMs) await assistantWait(dotsMs - elapsed);
  // Chữ hiện dần theo cụm từ; đã chờ lâu thì hiện nhanh hơn.
  const typeMs = elapsed > 2000
    ? Math.max(250, Math.min(600, answer.length * 3))
    : Math.max(500, Math.min(1500, answer.length * 11));
  bubble.classList.remove("sup-lo-typing-bubble");
  bubble.textContent = "";
  const p = document.createElement("p");
  p.className = "is-typing-text";
  bubble.appendChild(p);
  row.setAttribute("aria-label", "Súp Lơ đang trả lời");
  const chunks = answer.match(/\S+\s*/g) || [answer];
  const steps = Math.max(4, Math.min(chunks.length, Math.round(typeMs / 55)));
  const perStep = Math.ceil(chunks.length / steps);
  let shown = "";
  for (let i = 0; i < chunks.length; i += perStep) {
    shown += chunks.slice(i, i + perStep).join("");
    assistantRenderAnswerText(p, answer, shown.length);
    assistantChatScroll();
    if (i + perStep < chunks.length) await assistantWait(Math.max(30, typeMs / steps));
  }
  assistantRenderAnswerText(p, answer);
  p.classList.remove("is-typing-text");
  row.classList.remove("is-typing");
  row.removeAttribute("aria-label");
  row.removeAttribute("aria-busy");
  assistantAppendChatActions(bubble, options);
  assistantChatScroll();
  return row;
}

function assistantUpdateSuggestionScroll() {
  const wrap = document.querySelector("#supLoChatSuggestions");
  const outer = document.querySelector("#supLoChatSuggestWrap");
  if (!wrap || !outer) return;
  const max = wrap.scrollWidth - wrap.clientWidth;
  outer.classList.toggle("can-left", wrap.scrollLeft > 4);
  outer.classList.toggle("can-right", max > 4 && wrap.scrollLeft < max - 4);
}
function assistantInitSuggestionScroll() {
  const wrap = document.querySelector("#supLoChatSuggestions");
  if (!wrap || wrap.dataset.scrollReady) return;
  wrap.dataset.scrollReady = "1";
  let down = false, startX = 0, startScroll = 0, moved = false, suppressClick = false;
  wrap.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    down = true; moved = false; startX = e.clientX; startScroll = wrap.scrollLeft;
  });
  wrap.addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 5) {
      moved = true; wrap.classList.add("is-dragging");
      try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
    }
    if (moved) { wrap.scrollLeft = startScroll - dx; e.preventDefault(); }
  });
  const endDrag = () => {
    if (!down) return;
    down = false; wrap.classList.remove("is-dragging");
    if (moved) { suppressClick = true; setTimeout(() => { suppressClick = false; }, 80); }
    assistantUpdateSuggestionScroll();
  };
  wrap.addEventListener("pointerup", endDrag);
  wrap.addEventListener("pointercancel", endDrag);
  wrap.addEventListener("click", (e) => {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
  }, true);
  wrap.addEventListener("wheel", (e) => {
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : e.deltaY);
    const max = wrap.scrollWidth - wrap.clientWidth;
    if (max <= 0 || !delta) return;
    const next = Math.max(0, Math.min(max, wrap.scrollLeft + delta));
    if (next !== wrap.scrollLeft) { wrap.scrollLeft = next; e.preventDefault(); }
  }, { passive: false });
  wrap.addEventListener("scroll", assistantUpdateSuggestionScroll, { passive: true });
  document.querySelectorAll(".sup-lo-suggest-arrow").forEach((btn) => {
    btn.addEventListener("click", () => {
      wrap.scrollBy({ left: Number(btn.dataset.dir || 1) * Math.max(160, wrap.clientWidth * .65),
        behavior: assistantReducedMotion() ? "auto" : "smooth" });
    });
  });
  if (window.ResizeObserver) new ResizeObserver(assistantUpdateSuggestionScroll).observe(wrap);
  assistantUpdateSuggestionScroll();
}
function assistantSetSuggestions(open) {
  assistantChatState.suggestionsOpen = !!open;
  const outer = document.querySelector("#supLoChatSuggestWrap");
  if (outer) outer.hidden = !assistantChatState.suggestionsOpen;
  assistantUpdateSuggestionScroll();
  const btn = document.querySelector("#supLoChatSuggestBtn");
  if (btn) btn.textContent = assistantChatState.suggestionsOpen ? "Ẩn gợi ý" : "Câu hỏi gợi ý";
}
function assistantRenderSuggestions() {
  const wrap = document.querySelector("#supLoChatSuggestions");
  if (!wrap) return;
  const outer = document.querySelector("#supLoChatSuggestWrap");
  if (outer) outer.hidden = !assistantChatState.suggestionsOpen;
  wrap.textContent = "";
  for (const text of assistantSuggestions()) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "sup-lo-chat-chip"; btn.textContent = text;
    btn.addEventListener("click", () => assistantAsk(text));
    wrap.appendChild(btn);
  }
  assistantInitSuggestionScroll();
  requestAnimationFrame(assistantUpdateSuggestionScroll);
}
function assistantSyncChatToggle() {
  const btn = document.querySelector("#supLoChatToggleBtn");
  if (btn) btn.textContent = assistantStateCache.enabled ? "Tắt nhắc việc" : "Bật nhắc việc";
}
function assistantSyncViewport() {
  const root = document.querySelector("#supLoAssistant");
  const panel = document.querySelector("#supLoChat");
  if (!root || !panel || panel.hidden || !window.visualViewport) return;
  const vv = window.visualViewport;
  const keyboard = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
  const edgeGap = window.innerWidth <= 760 ? 18 : 30;
  root.style.bottom = (keyboard + edgeGap) + "px";
  panel.style.maxHeight = Math.max(320, Math.min(720, vv.height - (window.innerWidth <= 760 ? 140 : 160))) + "px";
}
function assistantReducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function assistantPopMascot() {
  const btn = document.querySelector("#supLoMascotBtn");
  if (!btn || assistantReducedMotion()) return;
  btn.classList.remove("is-tapped");
  void btn.offsetWidth;
  btn.classList.add("is-tapped");
  setTimeout(() => btn.classList.remove("is-tapped"), 380);
}
function assistantOpenChat() {
  assistantEnsureDom();
  assistantHideBubble();
  assistantCloseMenu();
  const panel = document.querySelector("#supLoChat");
  clearTimeout(assistantChatState.closeTimer);
  panel.classList.remove("is-closing");
  const wasHidden = panel.hidden;
  panel.hidden = false;
  if (wasHidden && !assistantReducedMotion()) {
    panel.classList.remove("is-opening");
    void panel.offsetWidth;
    panel.classList.add("is-opening");
    setTimeout(() => panel.classList.remove("is-opening"), 400);
  }
  assistantPopMascot();
  document.querySelector("#supLoMascotBtn").setAttribute("aria-expanded", "true");
  assistantSetMood("glasses");
  assistantRenderSuggestions();
  assistantSyncChatToggle();
  if (!assistantChatState.greeted) {
    assistantChatState.greeted = true;
    const name = assistantUserName();
    const greetExamples = assistantRole() === "sales"
      ? "ví dụ còn bao nhiêu đơn chưa giao, rau nào bán chạy nhất tuần này, hay đọc ảnh đơn thế nào"
      : "ví dụ hôm nay thu bao nhiêu, khách nào nợ nhiều nhất, hay thu tiền ở đâu";
    assistantAppendMessage("bot",
      `${name ? "Chào " + name + ", " : "Chào bạn, "}Súp Lơ đây. Bạn có thể hỏi mình cách dùng Sọt Rau hoặc số liệu của vựa nhé, ${greetExamples}.`,
      { mood: "happy" });
  }
  assistantSyncViewport();
  assistantChatScroll();
  setTimeout(() => {
    if (!panel.hidden) document.querySelector("#supLoChatInput")?.focus({ preventScroll: true });
  }, assistantReducedMotion() ? 40 : 300);
}
function assistantCloseChat() {
  const panel = document.querySelector("#supLoChat");
  if (!panel || panel.hidden || panel.classList.contains("is-closing")) return;
  const root = document.querySelector("#supLoAssistant");
  const btn = document.querySelector("#supLoMascotBtn");
  if (btn) btn.setAttribute("aria-expanded", "false");
  assistantPopMascot();
  panel.classList.remove("is-opening");
  if (assistantReducedMotion()) {
    panel.hidden = true;
    if (root) root.style.bottom = "";
    return;
  }
  panel.classList.add("is-closing");
  clearTimeout(assistantChatState.closeTimer);
  assistantChatState.closeTimer = setTimeout(() => {
    panel.hidden = true;
    panel.classList.remove("is-closing");
    if (root) root.style.bottom = "";
  }, 250);
}
function assistantToggleChat() {
  const panel = document.querySelector("#supLoChat");
  if (panel && !panel.hidden && !panel.classList.contains("is-closing")) assistantCloseChat(); else assistantOpenChat();
}
async function assistantAsk(rawQuestion) {
  const input = document.querySelector("#supLoChatInput");
  const question = String(rawQuestion || (input ? input.value : "")).trim();
  if (!question || assistantChatState.busy) return;
  if (input && input.value.trim() === question) input.value = "";
  assistantChatState.messages.push({ role: "user", text: question });
  assistantAppendMessage("user", question);
  if (!assistantChatState.asked) { assistantChatState.asked = true; assistantSetSuggestions(false); }
  assistantSetMood("glasses");
  assistantChatState.busy = true;
  const sendBtn = document.querySelector("#supLoChatSend");
  if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "Đang gõ…"; }
  const startedAt = Date.now();
  const typing = assistantReducedMotion() ? null : assistantAppendTyping("focus");
  try {
    const dataAsk = assistantDataIntent(question);
    if (dataAsk) {
      const meta = ASSISTANT_DATA_INTENTS[dataAsk.intent];
      const deniedText = "Phần số liệu này tài khoản của bạn chưa có quyền xem, nên Súp Lơ không trả lời ở đây. Bạn nhờ chủ vựa kiểm tra giúp nhé.";
      if (!assistantAccessAllowed(meta.access)) {
        assistantChatState.messages.push({ role: "bot", text: deniedText });
        await assistantRevealAnswer(deniedText, { mood: "focus" }, typing, 0);
        return;
      }
      let result = null;
      if (!ASSISTANT_CONFIG.demo) {
        try {
          const data = await apiFetch("/api/assistant/data", { method: "POST", body: dataAsk });
          if (data.denied) {
            const text = data.answer || deniedText;
            assistantChatState.messages.push({ role: "bot", text });
            await assistantRevealAnswer(text, { mood: "focus" }, typing, startedAt);
            return;
          }
          if (data.answer) result = data;
        } catch (e) { result = null; }
      }
      if (!result) result = assistantDataAnswerLocal(dataAsk.intent, dataAsk.period);
      assistantChatState.messages.push({ role: "bot", text: result.answer });
      await assistantRevealAnswer(result.answer, {
        mood: "glasses", section: result.section || meta.section,
        actionLabel: result.actionLabel || meta.actionLabel
      }, typing, startedAt);
      return;
    }
    const found = assistantFindKnowledge(question);
    if (found) {
      if (!assistantAccessAllowed(found.access)) {
        const text = "Phần này tài khoản của bạn chưa có quyền xem hoặc thao tác, nên Súp Lơ không hướng dẫn chi tiết ở đây. Bạn nhờ chủ vựa kiểm tra giúp nhé.";
        assistantChatState.messages.push({ role: "bot", text });
        await assistantRevealAnswer(text, { mood: "focus" }, typing, 0);
        return;
      }
      const section = found.debtSection && !assistantAccessAllowed("debt") ? "sales" : found.section;
      assistantChatState.messages.push({ role: "bot", text: found.answer });
      await assistantRevealAnswer(found.answer, {
        mood: found.mood || "glasses", section,
        actionLabel: found.actionLabel, actionHref: found.actionHref,
        feedback: found.feedback, toggleAssistant: found.toggleAssistant,
        feedbackText: found.feedback ? question : ""
      }, typing, 0);
      return;
    }
    if (ASSISTANT_CONFIG.demo) {
      const text = "Câu này Súp Lơ chưa chắc trong bản demo. Bạn thử hỏi cách thu tiền, đặt hạn nợ, đọc ảnh đơn, tồn âm hoặc soạn hàng nhé; ở bản chính, câu ngoài kho sẽ được AI hỗ trợ thêm.";
      assistantChatState.messages.push({ role: "bot", text });
      await assistantRevealAnswer(text, { mood: "glasses", feedback: true, feedbackText: "Câu hỏi cho Súp Lơ: " + question }, typing, 0);
      return;
    }
    try {
      const history = assistantChatState.messages.slice(-7, -1).map((m) => ({ role: m.role, text: m.text.slice(0, 500) }));
      const data = await apiFetch("/api/assistant/chat", { method: "POST", body: { question: question.slice(0, 500), history } });
      const answer = String(data.answer || "").trim() ||
        "Câu này Súp Lơ chưa chắc. Bạn gửi câu hỏi cho Admin để được hỗ trợ đúng nhất nhé.";
      assistantChatState.messages.push({ role: "bot", text: answer });
      await assistantRevealAnswer(answer, {
        mood: data.uncertain ? "focus" : "glasses",
        section: data.section || "", actionLabel: data.actionLabel || "",
        feedback: !!data.uncertain, feedbackText: "Câu hỏi cho Súp Lơ: " + question
      }, typing, startedAt);
    } catch (e) {
      const text = "Súp Lơ chưa trả lời chắc câu này lúc này. Bạn gửi câu hỏi cho Admin, hoặc thử hỏi ngắn hơn về một màn hình cụ thể nhé.";
      assistantChatState.messages.push({ role: "bot", text });
      await assistantRevealAnswer(text, { mood: "focus", feedback: true, feedbackText: "Câu hỏi cho Súp Lơ: " + question }, typing, startedAt);
    }
  } finally {
    assistantChatState.busy = false;
    if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = "Gửi"; }
    assistantChatScroll();
  }
}

function assistantEnsureDom() {
  if (document.querySelector("#supLoAssistant")) return;
  const root = document.createElement("div");
  root.id = "supLoAssistant";
  root.className = "sup-lo-assistant";
  root.hidden = true;
  root.innerHTML = `
    <div class="sup-lo-bubble" id="supLoBubble" role="status" aria-live="polite" hidden>
      <p id="supLoBubbleText"></p>
      <div class="sup-lo-bubble-actions" id="supLoBubbleActions"></div>
    </div>
    <section class="sup-lo-chat" id="supLoChat" role="dialog" aria-label="Hỏi trợ lý Súp Lơ" hidden>
      <div class="sup-lo-chat-head">
        <img id="supLoChatMascot" src="${assistantMascotSrc("glasses")}" alt="" aria-hidden="true">
        <div><b>Trợ lý Súp Lơ</b><small>Hỏi cách dùng hoặc số liệu vựa</small></div>
        <button type="button" class="sup-lo-chat-close" id="supLoChatClose" aria-label="Đóng hộp trò chuyện">✕</button>
      </div>
      <div class="sup-lo-chat-messages" id="supLoChatMessages" aria-live="polite"></div>
      <div class="sup-lo-chat-suggest-wrap" id="supLoChatSuggestWrap">
        <div class="sup-lo-chat-suggestions" id="supLoChatSuggestions" aria-label="Câu hỏi gợi ý, kéo ngang để xem thêm"></div>
        <button type="button" class="sup-lo-suggest-arrow is-left" data-dir="-1" aria-label="Xem gợi ý phía trước">‹</button>
        <button type="button" class="sup-lo-suggest-arrow is-right" data-dir="1" aria-label="Xem thêm gợi ý">›</button>
      </div>
      <form class="sup-lo-chat-form" id="supLoChatForm">
        <input id="supLoChatInput" type="text" maxlength="500" autocomplete="off"
          placeholder="Hỏi Súp Lơ, ví dụ: Thu tiền ở đâu?" aria-label="Câu hỏi cho Súp Lơ">
        <button type="submit" class="sup-lo-chat-send" id="supLoChatSend">Gửi</button>
      </form>
      <div class="sup-lo-chat-foot">
        <button type="button" id="supLoChatFeedbackBtn">Gửi góp ý</button>
        <button type="button" id="supLoChatSuggestBtn">Ẩn gợi ý</button>
        <button type="button" id="supLoChatToggleBtn">Tắt nhắc việc</button>
      </div>
    </section>
    <div class="sup-lo-menu" id="supLoMenu" role="menu" hidden>
      <button type="button" role="menuitem" id="supLoChatBtn">Hỏi Súp Lơ</button>
      <button type="button" role="menuitem" id="supLoFeedbackBtn">Gửi góp ý</button>
      <button type="button" role="menuitem" id="supLoToggleBtn">Tắt trợ lý Súp Lơ</button>
    </div>
    <button type="button" class="sup-lo-mascot-btn" id="supLoMascotBtn" aria-label="Mở trợ lý Súp Lơ" aria-haspopup="menu" aria-expanded="false">
      <img id="supLoMascotImg" src="${assistantMascotSrc("happy")}" alt="" aria-hidden="true">
      <span class="sup-lo-mascot-label" aria-hidden="true">Trợ lý Súp Lơ</span>
    </button>`;
  document.body.appendChild(root);

  const wrap = document.createElement("div");
  wrap.className = "modal-wrap assistant-feedback-wrap";
  wrap.id = "assistantFeedbackWrap";
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="modal assistant-feedback-modal" role="dialog" aria-modal="true" aria-labelledby="assistantFeedbackTitle">
      <div class="modal-head">
        <h2 id="assistantFeedbackTitle">Góp ý cho Sọt Rau</h2>
        <button type="button" class="icon-btn" id="assistantFeedbackClose" aria-label="Đóng">✕</button>
      </div>
      <div class="assistant-feedback-head">
        <img src="${assistantMascotSrc("glasses")}" alt="" aria-hidden="true">
        <p>${ASSISTANT_CONFIG.demo
          ? "Bản demo chỉ để xem thử hộp góp ý, nội dung bạn nhập <b>không được gửi đi</b>."
          : "Bạn muốn Sọt Rau thêm gì, hay có chỗ nào dùng chưa ưng không? Cứ viết thoải mái nhé, Súp Lơ sẽ gửi tới Admin."}</p>
      </div>
      <form id="assistantFeedbackForm" novalidate>
        <label class="assistant-feedback-label" for="assistantFeedbackText">Mong muốn hoặc điều chưa ưng</label>
        <textarea id="assistantFeedbackText" rows="5" maxlength="2000" placeholder="Ví dụ: Tôi muốn nút in phiếu giao hàng to hơn trên điện thoại…"></textarea>
        <div class="assistant-feedback-meta"><span id="assistantFeedbackError" role="alert"></span><span id="assistantFeedbackCount">0/2.000</span></div>
        <div class="modal-actions">
          <button type="button" class="btn ghost" id="assistantFeedbackCancel">Để sau</button>
          <button type="submit" class="btn primary" id="assistantFeedbackSend">${ASSISTANT_CONFIG.demo ? "Xem thử gửi" : "Gửi góp ý"}</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(wrap);

  const bubble = root.querySelector("#supLoBubble");
  bubble.addEventListener("click", (e) => {
    if (!e.target.closest("button,a")) assistantHideBubble();
  });
  bubble.addEventListener("mouseenter", assistantPauseBubbleTimer);
  bubble.addEventListener("mouseleave", assistantResumeBubbleTimer);
  bubble.addEventListener("focusin", assistantPauseBubbleTimer);
  bubble.addEventListener("focusout", assistantResumeBubbleTimer);
  root.querySelector("#supLoMascotBtn").addEventListener("click", () => {
    assistantToggleChat();
  });
  root.querySelector("#supLoChatBtn").addEventListener("click", () => {
    assistantCloseMenu();
    assistantOpenChat();
  });
  root.querySelector("#supLoChatClose").addEventListener("click", assistantCloseChat);
  root.querySelector("#supLoChatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    assistantAsk();
  });
  root.querySelector("#supLoChatSuggestBtn").addEventListener("click", () => assistantSetSuggestions(!assistantChatState.suggestionsOpen));
  root.querySelector("#supLoChatFeedbackBtn").addEventListener("click", () => {
    assistantCloseChat();
    openAssistantFeedback();
  });
  root.querySelector("#supLoChatToggleBtn").addEventListener("click", async () => {
    const next = !assistantStateCache.enabled;
    try {
      await assistantSetEnabled(next);
      assistantSyncChatToggle();
      toast(next ? "Đã bật lại nhắc việc của Súp Lơ." : "Đã tắt nhắc việc của Súp Lơ.", "success");
    } catch (e) {
      assistantStateCache.enabled = !next;
      assistantRenderVisibility();
      toast(e.message || "Chưa đổi được cài đặt trợ lý.", "error");
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", assistantSyncViewport);
    window.visualViewport.addEventListener("scroll", assistantSyncViewport);
  }
  root.querySelector("#supLoFeedbackBtn").addEventListener("click", () => {
    assistantCloseMenu();
    openAssistantFeedback();
  });
  root.querySelector("#supLoToggleBtn").addEventListener("click", async () => {
    const next = !assistantStateCache.enabled;
    assistantCloseMenu();
    try {
      await assistantSetEnabled(next);
      toast(next ? "Đã bật lại trợ lý Súp Lơ." : "Đã tắt nhắc việc của trợ lý Súp Lơ.", "success");
    } catch (e) {
      assistantStateCache.enabled = !next;
      assistantRenderVisibility();
      toast(e.message || "Chưa đổi được cài đặt trợ lý.", "error");
    }
  });
  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) assistantCloseMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!wrap.hidden) closeAssistantFeedback();
    else if (!root.querySelector("#supLoChat").hidden) assistantCloseChat();
    else if (!root.querySelector("#supLoMenu").hidden) assistantCloseMenu();
    else if (!bubble.hidden) assistantHideBubble();
  });
  wrap.addEventListener("click", (e) => { if (e.target === wrap) closeAssistantFeedback(); });
  wrap.querySelector("#assistantFeedbackClose").addEventListener("click", closeAssistantFeedback);
  wrap.querySelector("#assistantFeedbackCancel").addEventListener("click", closeAssistantFeedback);
  const text = wrap.querySelector("#assistantFeedbackText");
  text.addEventListener("input", () => {
    wrap.querySelector("#assistantFeedbackCount").textContent =
      text.value.length.toLocaleString("vi-VN") + "/2.000";
    wrap.querySelector("#assistantFeedbackError").textContent = "";
  });
  wrap.querySelector("#assistantFeedbackForm").addEventListener("submit", submitAssistantFeedback);
}
function assistantCloseMenu() {
  const root = document.querySelector("#supLoAssistant");
  if (!root) return;
  root.querySelector("#supLoMenu").hidden = true;
  root.querySelector("#supLoMascotBtn").setAttribute("aria-expanded", "false");
}
function assistantRenderVisibility() {
  assistantEnsureDom();
  const root = document.querySelector("#supLoAssistant");
  const app = document.querySelector("#appLayout");
  const inApp = !app || !app.hidden;
  /* Bản chính tắt hẳn thì ẩn Súp Lơ, bật lại trong Thông tin tài khoản.
     Demo/bản cũ không có hộp tài khoản nên giữ Súp Lơ nhỏ để bật lại/góp ý,
     nhưng không tự hiện bong bóng nhắc khi đang tắt. */
  root.hidden = !inApp || (!assistantStateCache.enabled && ASSISTANT_CONFIG.hideWhenOff);
  root.classList.toggle("is-off", !assistantStateCache.enabled);
  root.querySelector("#supLoToggleBtn").textContent =
    assistantStateCache.enabled ? "Tắt trợ lý Súp Lơ" : "Bật lại trợ lý Súp Lơ";
  assistantSyncChatToggle();
  if (!assistantStateCache.enabled) { assistantHideBubble(); assistantCloseMenu(); }
}
function assistantSyncAccountToggle() {
  const toggle = document.querySelector("#acctAssistantToggle");
  if (toggle) toggle.checked = !!assistantStateCache.enabled;
}
function assistantPauseBubbleTimer() {
  if (assistantBubbleTimer) { clearTimeout(assistantBubbleTimer); assistantBubbleTimer = null; }
}
function assistantResumeBubbleTimer() {
  const bubble = document.querySelector("#supLoBubble");
  if (!bubble || bubble.hidden) return;
  assistantPauseBubbleTimer();
  assistantBubbleTimer = setTimeout(assistantHideBubble, 5000);
}
function assistantHideBubble() {
  assistantPauseBubbleTimer();
  const bubble = document.querySelector("#supLoBubble");
  if (bubble) bubble.hidden = true;
  assistantCurrentType = "";
}
async function assistantShowCandidate(candidate) {
  assistantEnsureDom();
  const root = document.querySelector("#supLoAssistant");
  const bubble = root.querySelector("#supLoBubble");
  const actions = root.querySelector("#supLoBubbleActions");
  assistantSetMood(candidate.mood);
  root.querySelector("#supLoBubbleText").textContent = candidate.text;
  actions.textContent = "";
  if (candidate.actionLabel) {
    const action = candidate.actionHref ? document.createElement("a") : document.createElement("button");
    action.className = "sup-lo-action";
    action.textContent = candidate.actionLabel;
    if (candidate.actionHref) {
      action.href = candidate.actionHref;
      action.target = "_blank";
      action.rel = "noopener";
      action.addEventListener("click", assistantHideBubble);
    } else {
      action.type = "button";
      action.addEventListener("click", () => {
        assistantHideBubble();
        if (candidate.feedback) openAssistantFeedback();
        else if (candidate.section && typeof go === "function") go(candidate.section);
      });
    }
    actions.appendChild(action);
  }
  const later = document.createElement("button");
  later.type = "button";
  later.className = "sup-lo-later";
  later.textContent = candidate.feedback ? "Để sau" : "Đã rõ";
  later.addEventListener("click", assistantHideBubble);
  actions.appendChild(later);
  assistantCurrentType = candidate.type;
  bubble.hidden = false;
  assistantResumeBubbleTimer();
}
function openAssistantFeedback(prefill = "") {
  assistantEnsureDom();
  assistantHideBubble();
  assistantCloseMenu();
  const wrap = document.querySelector("#assistantFeedbackWrap");
  wrap.querySelector("#assistantFeedbackError").textContent = "";
  const textEl = wrap.querySelector("#assistantFeedbackText");
  if (prefill && !textEl.value.trim()) {
    textEl.value = String(prefill).slice(0, 2000);
    wrap.querySelector("#assistantFeedbackCount").textContent =
      textEl.value.length.toLocaleString("vi-VN") + "/2.000";
  }
  wrap.hidden = false;
  setTimeout(() => wrap.querySelector("#assistantFeedbackText").focus({ preventScroll: true }), 40);
}
function closeAssistantFeedback() {
  const wrap = document.querySelector("#assistantFeedbackWrap");
  if (wrap) wrap.hidden = true;
}
async function submitAssistantFeedback(e) {
  e.preventDefault();
  const wrap = document.querySelector("#assistantFeedbackWrap");
  const textEl = wrap.querySelector("#assistantFeedbackText");
  const errorEl = wrap.querySelector("#assistantFeedbackError");
  const sendBtn = wrap.querySelector("#assistantFeedbackSend");
  const message = textEl.value.trim();
  if (message.length < 3) {
    errorEl.textContent = "Bạn viết rõ hơn một chút nhé (ít nhất 3 ký tự).";
    textEl.focus();
    return;
  }
  sendBtn.disabled = true;
  sendBtn.textContent = ASSISTANT_CONFIG.demo ? "Đang xem thử…" : "Đang gửi…";
  try {
    if (ASSISTANT_CONFIG.demo) {
      await assistantRecord("feedback");
      closeAssistantFeedback();
      textEl.value = "";
      wrap.querySelector("#assistantFeedbackCount").textContent = "0/2.000";
      toast("Bản demo không gửi góp ý đi. Ở bản chính, góp ý sẽ tới Admin.", "info");
    } else {
      await apiFetch("/api/assistant/feedback", { method: "POST", body: { message } });
      assistantStateCache.feedbackDue = false;
      if (!assistantStateCache.shownTypes.includes("feedback")) assistantStateCache.shownTypes.push("feedback");
      closeAssistantFeedback();
      textEl.value = "";
      wrap.querySelector("#assistantFeedbackCount").textContent = "0/2.000";
      toast("Súp Lơ đã gửi góp ý của bạn tới Admin rồi nhé.", "success");
    }
  } catch (err) {
    errorEl.textContent = err.message || "Chưa gửi được góp ý, bạn thử lại nhé.";
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = ASSISTANT_CONFIG.demo ? "Xem thử gửi" : "Gửi góp ý";
  }
}
async function initAssistant() {
  if (assistantInitStarted) return;
  assistantInitStarted = true;
  assistantEnsureDom();
  try {
    await assistantLoadState();
  } catch (e) {
    /* Trợ lý lỗi không được chặn việc chính; vẫn cho mở hộp góp ý/tắt bật. */
    assistantStateCache.loaded = true;
    assistantStateCache.enabled = typeof currentUser === "undefined" || !currentUser || currentUser.assistantEnabled !== false;
  }
  assistantRenderVisibility();
  assistantSyncAccountToggle();
  if (!assistantStateCache.enabled) return;
  /* Không chồng lên tour chào mừng lần đầu: chờ tour xong mới chào/nhắc,
     và chỉ ghi nhận đã nhắc khi bong bóng thật sự hiện. */
  for (let i = 0; i < 600; i++) {
    const tourOpen = !!document.querySelector("#tourWrap");
    const firstTourPending = typeof currentUser !== "undefined" && currentUser &&
      currentUser.onboardingSeen === false && !tourOpen && i < 4;
    if (!tourOpen && !firstTourPending) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (!assistantStateCache.enabled) return;
  }
  if (!DB) return;
  const candidate = assistantCandidate();
  if (assistantStateCache.shownTypes.includes(candidate.type)) return;
  try {
    await assistantRecord(candidate.type);
    for (const extra of candidate.alsoRecord || []) await assistantRecord(extra);
  } catch (e) { /* vẫn hiện một lần trong phiên này */ }
  if (assistantStateCache.enabled) await assistantShowCandidate(candidate);
}


/* ---------- Khởi động ---------- */
$("#burger").addEventListener("click", () => {
  $("#sidebar").classList.add("open"); $("#scrim").classList.add("show");
});
$("#scrim").addEventListener("click", () => {
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
});
$("#saveRetry").addEventListener("click", async () => {
  if (!retryAction) return;
  const action = retryAction;
  try { await action(); } catch (e) { /* setStatus trong action đã hiện lại nút thử lại */ }
});
$("#sectionInfoBtn").addEventListener("click", openSectionInfo);
$("#infoModalClose").addEventListener("click", closeSectionInfo);
$("#infoModalOk").addEventListener("click", closeSectionInfo);
$("#infoModalWrap").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeSectionInfo(); });
$("#modalClose").addEventListener("click", closeForm);
$("#modalCancel").addEventListener("click", closeForm);
$("#modalWrap").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeForm(); });
$("#modalForm").addEventListener("submit", submitForm);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#infoModalWrap").hidden) closeSectionInfo();
  else if (pendingDelete) closeDeleteModal();
  else closeForm();
});


/* ---------- Đăng nhập thật ----------
   Tài khoản được cấp riêng cho từng vựa; phiên do máy chủ giữ (cookie),
   mã trang không chứa tài khoản/mật khẩu nào. Mở trang hỏi /api/auth/me
   để biết đã đăng nhập chưa; lần đầu đăng nhập (mustChangePassword)
   bắt đổi mật khẩu trước khi vào làm việc. */
let currentUser = null;
let pendingCurrentPassword = ""; /* mật khẩu vừa nhập lúc đăng nhập, chỉ giữ trong bộ nhớ để điền sẵn ô đổi mật khẩu */
function meFrom(data) {
  if (!data || typeof data !== "object") return null;
  if ("user" in data && !data.user) return null;
  const me = data.user || data.data || data;
  if (!me || typeof me !== "object") return null;
  const must = me.mustChangePassword ?? data.mustChangePassword;
  return { ...me, mustChangePassword: !!must };
}
async function fetchMe() {
  return meFrom(await apiFetch("/api/auth/me"));
}
function showLogin(errorMsg) {
  $("#appLayout").hidden = true;
  $("#changePassScreen").hidden = true;
  $("#loginScreen").hidden = false;
  const err = $("#loginError");
  if (errorMsg) { err.textContent = errorMsg; err.hidden = false; }
  setTimeout(() => { const el = $("#loginUser").value ? $("#loginPass") : $("#loginUser"); el.focus(); }, 60);
}
function showChangePassword() {
  $("#appLayout").hidden = true;
  $("#loginScreen").hidden = true;
  $("#changePassScreen").hidden = false;
  const cur = $("#changeCurrentPass");
  if (pendingCurrentPassword && !cur.value) cur.value = pendingCurrentPassword;
  setTimeout(() => { (cur.value ? $("#changeNewPass") : cur).focus(); }, 60);
}
function enterApp() {
  $("#loginScreen").hidden = true;
  $("#changePassScreen").hidden = true;
  $("#appLayout").hidden = false;
  startApp();
}
function shakeCard(form) {
  form.classList.remove("login-shake"); void form.offsetWidth; form.classList.add("login-shake");
}
/* Nút Hiện/Ẩn mật khẩu dùng chung cho mọi ô mật khẩu */
document.querySelectorAll("[data-toggle-pass]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const pass = document.getElementById(btn.dataset.togglePass);
    if (!pass) return;
    const show = pass.type === "password";
    pass.type = show ? "text" : "password";
    btn.textContent = show ? "Ẩn" : "Hiện";
    btn.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    pass.focus();
  });
});
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const user = $("#loginUser").value.trim();
  const pass = $("#loginPass").value;
  const err = $("#loginError");
  const btn = $("#loginBtn");
  if (!user || !pass) {
    err.textContent = "Bạn nhập đủ tài khoản và mật khẩu nhé.";
    err.hidden = false;
    shakeCard($("#loginForm"));
    return;
  }
  btn.disabled = true;
  btn.textContent = "Đang đăng nhập…";
  try {
    const data = await apiFetch("/api/auth/login", { method: "POST", body: { username: user, password: pass } });
    pendingCurrentPassword = pass;
    err.hidden = true;
    $("#loginPass").value = "";
    let me = meFrom(data);
    try { me = (await fetchMe()) || me; } catch (e2) { /* dùng thông tin từ lần đăng nhập */ }
    currentUser = me;
    if (me && me.mustChangePassword) showChangePassword();
    else { pendingCurrentPassword = ""; enterApp(); }
  } catch (e2) {
    err.textContent = e2.status === 401
      ? "Tài khoản hoặc mật khẩu chưa đúng, bạn kiểm tra lại nhé."
      : e2.message;
    err.hidden = false;
    shakeCard($("#loginForm"));
    $("#loginPass").select();
  } finally {
    btn.disabled = false;
    btn.textContent = "Đăng nhập";
  }
});
$("#changePassForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const currentPassword = $("#changeCurrentPass").value;
  const newPassword = $("#changeNewPass").value;
  const confirmPassword = $("#changeConfirmPass").value;
  const err = $("#changePassError");
  const btn = $("#changePassBtn");
  const fail = (msg, focusEl) => {
    err.textContent = msg;
    err.hidden = false;
    shakeCard($("#changePassForm"));
    if (focusEl) focusEl.select();
  };
  if (!currentPassword || !newPassword || !confirmPassword) return fail("Bạn nhập đủ mật khẩu hiện tại và mật khẩu mới nhé.");
  if (newPassword.length < 8) return fail("Mật khẩu mới cần ít nhất 8 ký tự nhé.", $("#changeNewPass"));
  if (newPassword === currentPassword) return fail("Mật khẩu mới cần khác mật khẩu hiện tại nhé.", $("#changeNewPass"));
  if (newPassword !== confirmPassword) return fail("Hai ô mật khẩu mới chưa giống nhau, bạn kiểm tra lại nhé.", $("#changeConfirmPass"));
  btn.disabled = true;
  btn.textContent = "Đang đổi mật khẩu…";
  try {
    await apiFetch("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
    pendingCurrentPassword = "";
    err.hidden = true;
    $("#changeCurrentPass").value = "";
    $("#changeNewPass").value = "";
    $("#changeConfirmPass").value = "";
    enterApp();
    toast("Đã đổi mật khẩu. Từ giờ bạn đăng nhập bằng mật khẩu mới nhé.", "success");
  } catch (e2) {
    fail(e2.status === 401 ? "Mật khẩu hiện tại chưa đúng, bạn kiểm tra lại nhé." : e2.message, $("#changeCurrentPass"));
  } finally {
    btn.disabled = false;
    btn.textContent = "Đổi mật khẩu";
  }
});
$("#logoutBtn").addEventListener("click", async () => {
  const btn = $("#logoutBtn");
  btn.disabled = true;
  try { await apiFetch("/api/auth/logout", { method: "POST", body: {} }); } catch (e) { /* vẫn đăng xuất trên máy này */ }
  try { localStorage.removeItem(LS_CACHE_KEY); } catch (e) { /* bỏ qua */ }
  location.reload(); /* tải lại để chắc chắn không còn dữ liệu trên màn hình */
});

async function startApp() {
  render(); /* khung giao diện + menu hiện ngay, skeleton/cache trong vùng nội dung */
  try {
    const changed = await loadData();
    if (!changed && !DB) render();
  } catch (e) {
    if (!DB) { DB = normalize(null); serverDB = DB; render(); }
    setStatus("Chưa tải được dữ liệu — Thử lại", "error", async () => { await loadData(); });
    toast(DB && Object.values(DB).some((rows) => Array.isArray(rows) && rows.length)
      ? "Chưa cập nhật được dữ liệu mới, đang hiện dữ liệu lần trước."
      : "Chưa tải được dữ liệu: " + e.message);
  }
  initAssistant();
  /* Tự làm mới khi quay lại tab; dữ liệu giống hệt thì loadData
     không vẽ lại, tránh nhấp nháy. */
  let lastLoad = Date.now();
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || Date.now() - lastLoad < 60000 || editing || pendingOps.length) return;
    lastLoad = Date.now();
    try { await loadData(); } catch (e) { setStatus("Chưa cập nhật được — Thử lại", "error", async () => { await loadData(); }); }
  });
}

/* Mở trang: hỏi máy chủ xem phiên còn đăng nhập không. */
(async function bootAuth() {
  try {
    const me = await fetchMe();
    currentUser = me;
    if (!me) showLogin();
    else if (me.mustChangePassword) showChangePassword();
    else enterApp();
  } catch (e) {
    /* 401 = chưa đăng nhập, hiện màn hình đăng nhập bình thường;
       lỗi mạng/máy chủ thì báo rõ để người dùng biết mà thử lại. */
    showLogin(e.status === 401 ? "" : e.message);
  }
})();

/* Nút lưu: trạng thái đang lưu -> dấu tích nhẹ (30/12/2026) */
document.addEventListener("click", (e) => {
  const b = e.target.closest(".modal-actions .btn.primary, #msgSave, #quoteModalSave");
  if (!b || b.disabled || b.dataset.saving) return;
  b.dataset.saving = "1";
  setTimeout(() => {
    delete b.dataset.saving;
    if (document.contains(b)) {
      b.dataset.saved = "1";
      setTimeout(() => delete b.dataset.saved, 900);
    }
  }, 650);
}, true);
