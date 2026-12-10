"use strict";
/* Quản lý vựa sỉ rau củ — bản dùng thử độc lập.
   - GAS_URL trống: chế độ demo, dữ liệu mẫu lưu trong localStorage của trình duyệt.
   - GAS_URL có giá trị: đọc/ghi qua Google Apps Script Web App (xem apps-script/Code.gs). */
const CFG = window.APP_CONFIG || { GAS_URL: "", APP_TOKEN: "" };
const DEMO = !CFG.GAS_URL;
const LS_KEY = "vua-si-rau-cu.v1";

/* ---------- Dữ liệu mẫu (chế độ demo) ---------- */
function seed() {
  return {
    catalog: [
      { id: "c1", name: "Cải ngọt", unit: "kg", importPrice: 8000, price: 12000, vipPrice: 11000, note: "" },
      { id: "c2", name: "Cà rốt Đà Lạt", unit: "kg", importPrice: 14000, price: 20000, vipPrice: 19000, note: "" },
      { id: "c3", name: "Bắp non", unit: "kg", importPrice: 18000, price: 26000, vipPrice: 24000, note: "" },
      { id: "c4", name: "Cà chua", unit: "kg", importPrice: 12000, price: 18000, vipPrice: 17000, note: "" },
      { id: "c5", name: "Khoai tây", unit: "kg", importPrice: 10000, price: 15000, vipPrice: 14000, note: "" },
      { id: "c6", name: "Hành lá", unit: "kg", importPrice: 16000, price: 24000, vipPrice: 22000, note: "" },
      { id: "c7", name: "Rau muống", unit: "kg", importPrice: 6000, price: 10000, vipPrice: 9000, note: "" },
      { id: "c8", name: "Bí đỏ", unit: "kg", importPrice: 9000, price: 14000, vipPrice: 13000, note: "" },
      { id: "c9", name: "Ớt chuông", unit: "kg", importPrice: 28000, price: 38000, vipPrice: 36000, note: "" },
      { id: "c10", name: "Dưa leo", unit: "kg", importPrice: 7000, price: 11000, vipPrice: 10000, note: "" }
    ],
    quotes: [
      { id: "q1", from: "2026-12-07", to: "2026-12-13", customer: "Nhà hàng Sen Vàng", product: "Cải ngọt", prevPrice: 11000, price: 12000, note: "" },
      { id: "q2", from: "2026-12-07", to: "2026-12-13", customer: "Nhà hàng Sen Vàng", product: "Cà rốt Đà Lạt", prevPrice: 21000, price: 20000, note: "" },
      { id: "q3", from: "2026-12-07", to: "2026-12-13", customer: "Nhà hàng Sen Vàng", product: "Cà chua", prevPrice: 18000, price: 18000, note: "" },
      { id: "q4", from: "2026-12-07", to: "2026-12-13", customer: "Nhà hàng Mạnh Hoạch", product: "Bắp non", prevPrice: 24000, price: 26000, note: "" },
      { id: "q5", from: "2026-12-07", to: "2026-12-13", customer: "Nhà hàng Mạnh Hoạch", product: "Cà rốt Đà Lạt", prevPrice: 20000, price: 20000, note: "" },
      { id: "q6", from: "2026-12-07", to: "2026-12-13", customer: "Sạp chợ Bà Hoa", product: "Rau muống", prevPrice: 9000, price: 10000, note: "" },
      { id: "q7", from: "2026-12-07", to: "2026-12-13", customer: "Tiểu thương Chị Lan", product: "Dưa leo", prevPrice: 12000, price: 11000, note: "" },
      { id: "q8", from: "2026-12-07", to: "2026-12-13", customer: "Quán cơm Anh Tuấn", product: "Khoai tây", prevPrice: 15000, price: 15000, note: "" }
    ],
    purchases: [
      { id: "p1", date: "2026-12-08", product: "Cải ngọt", supplier: "Vựa rau Hóc Môn", kgOrder: 60, kgReal: 58.5, price: 8000, paid: 468000, note: "" },
      { id: "p2", date: "2026-12-08", product: "Cà chua", supplier: "Chợ đầu mối Bình Điền", kgOrder: 40, kgReal: 39.2, price: 12000, paid: 300000, note: "" },
      { id: "p3", date: "2026-12-09", product: "Bắp non", supplier: "Vựa rau Hóc Môn", kgOrder: 30, kgReal: 29.4, price: 18000, paid: 529200, note: "" },
      { id: "p4", date: "2026-12-09", product: "Cà rốt Đà Lạt", supplier: "Nhà vườn Đà Lạt", kgOrder: 50, kgReal: 49.1, price: 14000, paid: 400000, note: "" },
      { id: "p5", date: "2026-12-09", product: "Rau muống", supplier: "Chợ đầu mối Bình Điền", kgOrder: 45, kgReal: 44.0, price: 6000, paid: 264000, note: "" },
      { id: "p6", date: "2026-12-10", product: "Cà rốt Đà Lạt", supplier: "Nhà vườn Đà Lạt", kgOrder: 25, kgReal: 24.6, price: 14000, paid: 344400, note: "" },
      { id: "p7", date: "2026-12-10", product: "Hành lá", supplier: "Vựa rau Hóc Môn", kgOrder: 15, kgReal: 14.8, price: 16000, paid: 200000, note: "" },
      { id: "p8", date: "2026-12-09", product: "Khoai tây", supplier: "Chợ đầu mối Bình Điền", kgOrder: 35, kgReal: 34.5, price: 10000, paid: 345000, note: "" },
      { id: "p9", date: "2026-12-08", product: "Bí đỏ", supplier: "Nhà vườn Đà Lạt", kgOrder: 28, kgReal: 27.9, price: 9000, paid: 251100, note: "" }
    ],
    sales: [
      { id: "s1", date: "2026-10-24", customer: "Sạp chợ Bà Hoa", product: "Cải ngọt", kgOrder: 28, kgReal: 26.2, price: 13000, packFee: 5100, shipFee: 5000, paid: 0, note: "Đơn nợ cũ" },
      { id: "s2", date: "2026-11-05", customer: "Tiểu thương Chị Lan", product: "Cà chua", kgOrder: 16, kgReal: 15, price: 18000, packFee: 1200, shipFee: 0, paid: 0, note: "Đơn nợ cũ" },
      { id: "s3", date: "2026-12-08", customer: "Nhà hàng Sen Vàng", product: "Cải ngọt", kgOrder: 30, kgReal: 29.4, price: 12000, packFee: 8000, shipFee: 15000, paid: 375800, note: "" },
      { id: "s4", date: "2026-12-08", customer: "Quán cơm Anh Tuấn", product: "Bí đỏ", kgOrder: 20, kgReal: 19.6, price: 14000, packFee: 5000, shipFee: 10000, paid: 200000, note: "" },
      { id: "s5", date: "2026-12-09", customer: "Nhà hàng Sen Vàng", product: "Bắp non", kgOrder: 15, kgReal: 14.7, price: 26000, packFee: 20000, shipFee: 25000, paid: 427200, note: "" },
      { id: "s6", date: "2026-12-09", customer: "Sạp chợ Bà Hoa", product: "Rau muống", kgOrder: 40, kgReal: 39.2, price: 10000, packFee: 10000, shipFee: 20000, paid: 422000, note: "" },
      { id: "s7", date: "2026-12-09", customer: "Tiểu thương Chị Lan", product: "Cà rốt Đà Lạt", kgOrder: 20, kgReal: 19.5, price: 20000, packFee: 6000, shipFee: 0, paid: 300000, note: "" },
      { id: "s8", date: "2026-12-09", customer: "Quán cơm Anh Tuấn", product: "Khoai tây", kgOrder: 25, kgReal: 24.4, price: 15000, packFee: 5000, shipFee: 12000, paid: 383000, note: "" },
      { id: "s9", date: "2026-12-09", customer: "Nhà hàng Mạnh Hoạch", product: "Cà chua", kgOrder: 18, kgReal: 17.6, price: 18000, packFee: 6000, shipFee: 15000, paid: 337800, note: "" },
      { id: "s10", date: "2026-12-10", customer: "Nhà hàng Mạnh Hoạch", product: "Cà rốt Đà Lạt", kgOrder: 23, kgReal: 21, price: 20000, packFee: 2000, shipFee: 2000, paid: 0, note: "" },
      { id: "s11", date: "2026-12-10", customer: "Nhà hàng Sen Vàng", product: "Hành lá", kgOrder: 10, kgReal: 9.8, price: 24000, packFee: 4000, shipFee: 10000, paid: 249200, note: "" },
      { id: "s12", date: "2026-12-10", customer: "Tiểu thương Chị Lan", product: "Cải ngọt", kgOrder: 22, kgReal: 21.5, price: 12000, packFee: 6000, shipFee: 0, paid: 150000, note: "" }
    ],
    customers: [
      { id: "u1", name: "Sạp chợ Bà Hoa", limit: 200000, note: "" },
      { id: "u2", name: "Tiểu thương Chị Lan", limit: 500000, note: "" },
      { id: "u3", name: "Nhà hàng Sen Vàng", limit: 2000000, note: "" },
      { id: "u4", name: "Nhà hàng Mạnh Hoạch", limit: 1500000, note: "" },
      { id: "u5", name: "Quán cơm Anh Tuấn", limit: 800000, note: "" }
    ],
    spoilage: [
      { id: "h1", product: "Cải ngọt", damaged: 3.5, note: "Héo cuối ngày" },
      { id: "h2", product: "Rau muống", damaged: 2.8, note: "" },
      { id: "h3", product: "Cà chua", damaged: 1.6, note: "Dập khi vận chuyển" },
      { id: "h4", product: "Hành lá", damaged: 0.9, note: "" }
    ],
    dayCosts: [
      { id: "d1", date: "2026-12-08", packCost: 25000, shipCost: 40000, staffCount: 2, staffWage: 250000, otherCost: 30000, note: "" },
      { id: "d2", date: "2026-12-09", packCost: 35000, shipCost: 60000, staffCount: 3, staffWage: 250000, otherCost: 45000, note: "" },
      { id: "d3", date: "2026-12-10", packCost: 20000, shipCost: 30000, staffCount: 2, staffWage: 250000, otherCost: 25000, note: "" }
    ]
  };
}

/* ---------- Trạng thái ---------- */
let DB = null;
let section = "dashboard";
let searchText = "";
let deliveryDate = "";
let editing = null; // {collection, id|null}

const SECTIONS = [
  { key: "dashboard", label: "Tổng quan", accent: "#35c759", sub: "Doanh thu, lãi, công nợ và đơn giao trong ngày" },
  { key: "quotes", label: "Báo giá tuần", accent: "#12a594", sub: "Giá chốt theo tuần cho từng khách, so sánh tuần trước" },
  { key: "purchases", label: "Nhập hàng", accent: "#e07b1a", sub: "Hàng nhập về vựa và tiền còn nợ nhà cung cấp" },
  { key: "sales", label: "Bán sỉ", accent: "#2e9e4f", sub: "Đơn bán cho khách sỉ, tính theo kg cân thực" },
  { key: "delivery", label: "Giao hàng hôm nay", accent: "#3b82c4", sub: "Tổng hợp đơn cần giao và hàng cần soạn" },
  { key: "debt", label: "Công nợ khách", accent: "#e64533", sub: "Khách còn nợ bao nhiêu, nợ bao lâu rồi" },
  { key: "stock", label: "Tồn & hao hụt", accent: "#8a9b34", sub: "Hàng còn trong vựa và phần hỏng, héo" },
  { key: "profit", label: "Lãi lỗ theo ngày", accent: "#d9a400", sub: "Doanh thu trừ tiền nhập và chi phí trong ngày" },
  { key: "catalog", label: "Danh mục & Giá", accent: "#8b6fc7", sub: "Loại rau củ và giá bán hiện tại" },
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
const num = (v) => {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  let s = String(v ?? "").trim().replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); /* 1.500.000,5 kiểu Việt */
  const n = Number(s); /* "9.5" từ ô nhập số là thập phân */
  return isFinite(n) ? n : 0;
};
const money = (v) => Math.round(num(v)).toLocaleString("vi-VN") + "đ";
const kg = (v) => num(v).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kg";
const dmy = (iso) => { if (!iso) return ""; const [y, m, d] = String(iso).slice(0, 10).split("-"); return d && m && y ? `${d}/${m}/${y}` : String(iso); };
const todayISO = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const uid = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));

function setStatus(text, kind) {
  const el = $("#saveStatusTop");
  if (!el) return;
  el.textContent = text;
  el.className = "save-status" + (kind ? " " + kind : "");
}
let toastTimer = null;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

/* ---------- Tính toán ---------- */
const saleGoods = (s) => num(s.kgReal) * num(s.price);
const saleTotal = (s) => saleGoods(s) + num(s.packFee) + num(s.shipFee);
const saleDebt = (s) => Math.round(saleTotal(s) - num(s.paid));
const buyTotal = (p) => num(p.kgReal) * num(p.price);
const buyDebt = (p) => Math.round(buyTotal(p) - num(p.paid));

function customerDebt(name) {
  const rows = DB.sales.filter((s) => s.customer === name);
  const total = Math.round(sum(rows, saleTotal)), paid = Math.round(sum(rows, (s) => num(s.paid))), debt = total - paid;
  const unpaid = rows.filter((s) => saleDebt(s) > 0).sort((a, b) => a.date.localeCompare(b.date));
  const oldest = unpaid.length ? unpaid[0].date : "";
  const age = oldest ? Math.max(0, daysBetween(oldest, todayISO())) : 0;
  const last = rows.length ? rows.map((s) => s.date).sort().slice(-1)[0] : "";
  return { total, paid, debt, oldest, age, last };
}
function allCustomers() {
  const names = uniq([...DB.customers.map((c) => c.name), ...DB.sales.map((s) => s.customer), ...DB.quotes.map((q) => q.customer)]);
  return names.map((name) => {
    const master = DB.customers.find((c) => c.name === name);
    return { id: master ? master.id : "", name, limit: master ? num(master.limit) : 0, note: master ? master.note : "", ...customerDebt(name) };
  });
}
function debtWarnings() {
  const out = [];
  for (const c of allCustomers()) {
    if (c.debt <= 0) continue;
    const reasons = [];
    const shortReasons = [];
    let level = "orange";
    if (c.age >= 45) {
      level = "red";
      reasons.push(`quá hạn 45 ngày (nợ cũ nhất ${dmy(c.oldest)}, ${c.age} ngày) — thông báo ngay`);
      shortReasons.push("QUÁ HẠN 45 NGÀY");
    } else if (c.age >= 30) {
      reasons.push(`đã ${c.age} ngày — cần nhắc nợ`);
      shortReasons.push(`Cần nhắc nợ (${c.age} ngày)`);
    }
    if (c.limit > 0 && c.debt > c.limit) {
      level = "red";
      reasons.push(`vượt hạn mức ${money(c.debt - c.limit)} (hạn mức ${money(c.limit)})`);
      shortReasons.push("VƯỢT HẠN MỨC");
    } else if (c.limit > 0 && c.debt > c.limit * 0.85) {
      reasons.push(`sắp chạm hạn mức ${money(c.limit)}`);
      shortReasons.push("Sắp chạm hạn mức");
    }
    if (reasons.length) {
      out.push({ level, customer: c.name, debt: c.debt, limit: c.limit, age: c.age, reasons, shortReasons, text: `${c.name} nợ ${money(c.debt)}: ${reasons.join("; ")}.` });
    }
  }
  return out;
}
function dayFigures(date) {
  const revenue = sum(DB.sales.filter((s) => s.date === date), saleTotal);
  const importCost = sum(DB.purchases.filter((p) => p.date === date), buyTotal);
  const c = DB.dayCosts.find((d) => d.date === date);
  const pack = c ? num(c.packCost) : 0, ship = c ? num(c.shipCost) : 0;
  const staff = c ? num(c.staffCount) * num(c.staffWage) : 0, other = c ? num(c.otherCost) : 0;
  const costs = pack + ship + staff + other;
  return { revenue, importCost, pack, ship, staff, other, costs, profit: revenue - importCost - costs };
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
    if (!byMonth.has(key)) byMonth.set(key, { key, label: monthLabel(key), revenue: 0, importCost: 0, costs: 0, profit: 0, orders: 0 });
    return byMonth.get(key);
  };
  for (const s of DB.sales) { const k = monthKeyOf(s.date); if (k) { const r = ensure(k); r.revenue += saleTotal(s); r.orders += 1; } }
  for (const p of DB.purchases) { const k = monthKeyOf(p.date); if (k) ensure(k).importCost += buyTotal(p); }
  for (const d of DB.dayCosts) {
    const k = monthKeyOf(d.date); if (!k) continue;
    ensure(k).costs += num(d.packCost) + num(d.shipCost) + num(d.staffCount) * num(d.staffWage) + num(d.otherCost);
  }
  for (const r of byMonth.values()) r.profit = r.revenue - r.importCost - r.costs;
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
  const products = uniq([...DB.catalog.map((c) => c.name), ...DB.purchases.map((p) => p.product), ...DB.sales.map((s) => s.product)]);
  return products.map((product) => {
    const bought = sum(DB.purchases.filter((p) => p.product === product), (p) => num(p.kgReal));
    const sold = sum(DB.sales.filter((s) => s.product === product), (s) => num(s.kgReal));
    const sp = DB.spoilage.find((h) => h.product === product);
    const damaged = sp ? num(sp.damaged) : 0;
    const stock = Math.round((bought - sold - damaged) * 10) / 10;
    return { id: sp ? sp.id : "", product, bought, sold, damaged, stock, lossPct: bought > 0 ? (damaged / bought) * 100 : 0, note: sp ? sp.note : "" };
  }).filter((r) => r.bought || r.sold || r.damaged);
}

/* ---------- Lưu trữ ---------- */
async function loadData() {
  setStatus("Đang tải dữ liệu…", "busy");
  if (DEMO) {
    try {
      const raw = localStorage.getItem(LS_KEY);
      DB = raw ? JSON.parse(raw) : seed();
    } catch (e) { DB = seed(); }
    persistDemo();
    setStatus("Đã lưu");
    return;
  }
  const res = await fetch(CFG.GAS_URL + "?action=list&token=" + encodeURIComponent(CFG.APP_TOKEN || ""));
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Không đọc được dữ liệu");
  DB = normalize(data.data);
  setStatus("Đã lưu");
}
function normalize(d) {
  const base = { catalog: [], quotes: [], purchases: [], sales: [], customers: [], spoilage: [], dayCosts: [] };
  for (const k of Object.keys(base)) if (Array.isArray(d && d[k])) base[k] = d[k];
  return base;
}
function persistDemo() { try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) { /* bỏ qua */ } }

async function gasPost(payload) {
  const res = await fetch(CFG.GAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ token: CFG.APP_TOKEN || "", ...payload })
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Lưu không thành công");
  return data;
}
/* Thêm/sửa/xoá một bản ghi. Xoá là xoá hẳn, các dòng sau dồn lên. */
async function saveRecord(collection, record, isNew) {
  setStatus("Đang lưu…", "busy");
  try {
    if (DEMO) {
      if (isNew) DB[collection].push(record);
      else DB[collection] = DB[collection].map((r) => (r.id === record.id ? record : r));
      persistDemo();
    } else {
      const data = await gasPost({ action: isNew ? "append" : "update", collection, record });
      DB = normalize(data.data);
    }
    setStatus("Đã lưu");
    toast("Đã lưu xong.");
  } catch (e) {
    setStatus("Chưa lưu được — thử lại", "error");
    toast("Chưa lưu được: " + e.message);
    throw e;
  }
}
async function deleteRecord(collection, record) {
  setStatus("Đang lưu…", "busy");
  try {
    if (DEMO) {
      DB[collection] = DB[collection].filter((r) => r.id !== record.id);
      persistDemo();
    } else {
      const data = await gasPost({ action: "delete", collection, record });
      DB = normalize(data.data);
    }
    setStatus("Đã lưu");
    toast("Đã xoá.");
  } catch (e) {
    setStatus("Chưa lưu được — thử lại", "error");
    toast("Chưa xoá được: " + e.message);
  }
}

/* ---------- Định nghĩa form ---------- */
const productOptions = () => uniq([...DB.catalog.map((c) => c.name), ...DB.sales.map((s) => s.product)]);
const customerOptions = () => uniq([...DB.customers.map((c) => c.name), ...DB.sales.map((s) => s.customer)]);
const supplierOptions = () => uniq(DB.purchases.map((p) => p.supplier));

const SCHEMAS = {
  catalog: {
    title: "loại rau củ",
    fields: [
      { key: "name", label: "Loại rau củ", type: "text", required: true },
      { key: "unit", label: "Đơn vị", type: "text", def: "kg" },
      { key: "importPrice", label: "Giá nhập tham khảo (đ/kg)", type: "number", min: 0 },
      { key: "price", label: "Giá bán tuần này (đ/kg)", type: "number", min: 0 },
      { key: "vipPrice", label: "Giá khách VIP (đ/kg)", type: "number", min: 0 },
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
  purchases: {
    title: "đơn nhập hàng",
    fields: [
      { key: "date", label: "Ngày nhập", type: "date", required: true },
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions },
      { key: "supplier", label: "Nhà cung cấp", type: "text", list: supplierOptions },
      { key: "kgOrder", label: "Kg đặt", type: "number", min: 0, step: "0.1" },
      { key: "kgReal", label: "Kg nhận thực", type: "number", min: 0, step: "0.1", required: true },
      { key: "price", label: "Giá vốn (đ/kg)", type: "number", min: 0, required: true },
      { key: "paid", label: "Đã trả nhà cung cấp (đ)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ],
    preview: (r) => `Thành tiền: <b>${money(buyTotal(r))}</b> · Còn nợ nhà cung cấp: <b>${money(buyDebt(r))}</b>`
  },
  sales: {
    title: "đơn bán sỉ",
    fields: [
      { key: "date", label: "Ngày bán", type: "date", required: true },
      { key: "customer", label: "Khách sỉ", type: "text", required: true, list: customerOptions, placeholder: "Ví dụ: Nhà hàng Sen Vàng" },
      { key: "product", label: "Loại rau củ", type: "text", required: true, list: productOptions, placeholder: "Ví dụ: Cải ngọt" },
      { key: "kgOrder", label: "Kg khách đặt", type: "number", min: 0, step: "0.1" },
      { key: "kgReal", label: "Kg cân thực", type: "number", min: 0, step: "0.1", required: true },
      { key: "price", label: "Giá bán (đ/kg)", type: "number", min: 0, required: true },
      { key: "packFee", label: "Phí bao bì thu khách (đ)", type: "number", min: 0 },
      { key: "shipFee", label: "Phí vận chuyển thu khách (đ)", type: "number", min: 0 },
      { key: "paid", label: "Khách đã trả (đ)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ],
    preview: (r) => `Tiền hàng: <b>${money(saleGoods(r))}</b> · Tổng phải thu: <b>${money(saleTotal(r))}</b> · Còn nợ: <b>${money(saleDebt(r))}</b>`
  },
  customers: {
    title: "khách sỉ",
    fields: [
      { key: "name", label: "Tên khách sỉ", type: "text", required: true },
      { key: "limit", label: "Hạn mức nợ (đ)", type: "number", min: 0 },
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
      { key: "packCost", label: "Bao bì vựa chịu (đ)", type: "number", min: 0 },
      { key: "shipCost", label: "Vận chuyển vựa chịu (đ)", type: "number", min: 0 },
      { key: "staffCount", label: "Số nhân viên thuê theo ngày", type: "number", min: 0, step: "1" },
      { key: "staffWage", label: "Tiền công / người / ngày (đ)", type: "number", min: 0 },
      { key: "otherCost", label: "Bốc xếp & phí chợ (đ)", type: "number", min: 0 },
      { key: "note", label: "Ghi chú", type: "text", full: true }
    ],
    preview: (r) => `Tổng tiền nhân viên: <b>${money(num(r.staffCount) * num(r.staffWage))}</b>`
  }
};

function openForm(collection, record) {
  const schema = SCHEMAS[collection];
  editing = { collection, id: record ? record.id : null, sheetRow: record ? record.sheetRow : undefined };
  $("#modalTitle").textContent = (record ? "Sửa " : "Thêm ") + schema.title;
  $("#formError").textContent = "";
  const wrap = $("#formFields");
  wrap.innerHTML = schema.fields.map((f) => {
    const val = record ? record[f.key] : (f.def ?? (f.type === "date" ? todayISO() : ""));
    const listId = f.list ? `list-${collection}-${f.key}` : "";
    const list = f.list ? `<datalist id="${listId}">${f.list().map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : "";
    return `<div class="field${f.full ? " full" : ""}">
      <label for="f-${f.key}">${esc(f.label)}${f.type === "date" ? " (ngày/tháng/năm)" : ""}${f.required ? " *" : ""}</label>
      <input id="f-${f.key}" name="${f.key}" type="${f.type}" value="${esc(val)}"
        ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.step ? `step="${f.step}"` : ""}
        ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}
        ${listId ? `list="${listId}"` : ""} ${f.required ? "required" : ""}>
      ${f.type === "date" ? `<small class="date-hint" data-date-hint="f-${f.key}">Ngày đã chọn: <b>${esc(dmy(val) || "—")}</b> (DD/MM/YYYY)</small>` : ""}
      ${list}
    </div>`;
  }).join("");
  const updatePreview = () => {
    const box = $("#formPreview");
    if (!schema.preview) { box.className = "form-preview"; box.innerHTML = ""; return; }
    box.className = "form-preview show";
    box.innerHTML = schema.preview(readForm(collection));
  };
  wrap.oninput = (ev) => {
    if (ev.target && ev.target.type === "date") {
      const hint = wrap.querySelector(`[data-date-hint="${ev.target.id}"]`);
      if (hint) hint.innerHTML = `Ngày đã chọn: <b>${esc(dmy(ev.target.value) || "—")}</b> (DD/MM/YYYY)`;
    }
    updatePreview();
  };
  updatePreview();
  $("#modalWrap").hidden = false;
  const first = wrap.querySelector("input"); if (first) first.focus();
}
function readForm(collection) {
  const out = {};
  for (const f of SCHEMAS[collection].fields) {
    const el = document.getElementById("f-" + f.key);
    out[f.key] = f.type === "number" ? num(el.value) : el.value.trim();
  }
  return out;
}
function closeForm() { $("#modalWrap").hidden = true; editing = null; }

async function submitForm(ev) {
  ev.preventDefault();
  if (!editing) return;
  const { collection, id, sheetRow } = editing;
  const values = readForm(collection);
  for (const f of SCHEMAS[collection].fields) {
    if (f.required && (values[f.key] === "" || values[f.key] === null || values[f.key] === undefined)) {
      $("#formError").textContent = "Vui lòng nhập: " + f.label; return;
    }
    if (f.type === "number" && num(values[f.key]) < 0) {
      $("#formError").textContent = f.label + " không được âm."; return;
    }
  }
  const record = { id: id || uid(), ...values };
  if (sheetRow !== undefined) record.sheetRow = sheetRow;
  try {
    await saveRecord(collection, record, !id);
    closeForm();
    render();
  } catch (e) {
    $("#formError").textContent = "Chưa lưu được: " + e.message;
  }
}
async function confirmDelete(collection, id) {
  const record = DB[collection].find((r) => r.id === id);
  if (!record) return;
  const label = record.name || record.product || record.customer || dmy(record.date) || "";
  if (!confirm(`Xoá hẳn dòng này (${label})? Các dòng sau sẽ dồn lên, không khôi phục được.`)) return;
  await deleteRecord(collection, record);
  render();
}

/* ---------- Hiển thị ---------- */
function renderNav() {
  const warnCount = debtWarnings().length;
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
  section = key; searchText = "";
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
  render();
  const content = $("#content");
  if (content) content.scrollTop = 0;
  window.scrollTo({ top: 0 });
}
function accentOf(key) { return (SECTIONS.find((s) => s.key === key) || {}).accent || "#2e9e4f"; }

function barChart(rows, accent, opts = {}) {
  if (!rows.length) return `<p class="empty">Chưa có dữ liệu.</p>`;
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  const diverging = !!opts.diverging;
  const body = rows.map((r) => {
    const width = Math.max(1.5, Math.abs(r.value) / max * (diverging ? 50 : 100));
    const fill = diverging
      ? `<span class="bar-fill diverging-fill ${r.value < 0 ? "neg left" : "pos right"}" style="width:${width}%;--accent:${r.color || accent}"></span>`
      : `<span class="bar-fill${r.value < 0 ? " neg" : ""}" style="display:block;width:${width}%;--accent:${r.color || accent}"></span>`;
    return `
    <div class="bar-row">
      <span class="bar-label" title="${esc(r.label)}">${esc(r.label)}</span>
      <span class="bar-track${diverging ? " diverging" : ""}">${diverging ? `<span class="zero-axis" aria-hidden="true"></span>` : ""}${fill}</span>
      <span class="bar-val ${r.value < 0 ? "neg" : ""}">${esc(r.text)}</span>
    </div>`;
  }).join("");
  return `<div class="chart">${body}</div>` +
    (diverging ? `<div class="chart-axis-note"><span>← Lỗ</span><span>0</span><span>Lãi →</span></div>` : "");
}

const fmtAxis = (v) => {
  const a = Math.abs(v);
  if (a >= 1000000) return (v / 1000000).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "tr";
  if (a >= 1000) return Math.round(v / 1000).toLocaleString("vi-VN") + "k";
  return String(Math.round(v));
};
/* Biểu đồ cột Doanh thu & lãi theo ngày (kiểu bản Muse: cột xanh lá, nhãn trục xám) */
function columnChart(rows, opts = {}) {
  if (!rows.length) return `<p class="empty">Chưa có dữ liệu.</p>`;
  const W = 560, H = 258, padL = 54, padR = 12, padT = 16, padB = 36;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  let maxV = Math.max(...rows.flatMap((r) => [r.revenue, r.profit]), 1);
  let minV = Math.min(...rows.map((r) => r.profit), 0);
  maxV *= 1.12; if (minV < 0) minV *= 1.12;
  const y = (v) => padT + (maxV - v) / (maxV - minV) * plotH;
  const ticks = [0, 1, 2, 3].map((i) => minV + (maxV - minV) * i / 3);
  const groupW = plotW / rows.length;
  const barW = Math.min(34, groupW * 0.32);
  const grid = ticks.map((t) => `
    <line class="grid-line" x1="${padL}" y1="${y(t).toFixed(1)}" x2="${W - padR}" y2="${y(t).toFixed(1)}"/>
    <text class="axis-label" x="${padL - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${fmtAxis(t)}</text>`).join("");
  const bars = rows.map((r, i) => {
    const cx = padL + groupW * i + groupW / 2;
    const revH = Math.max(2, y(0) - y(r.revenue));
    const profTop = r.profit >= 0 ? y(r.profit) : y(0);
    const profH = Math.max(2, Math.abs(y(r.profit) - y(0)));
    return `
    <rect class="col-bar" x="${(cx - barW - 2).toFixed(1)}" y="${y(r.revenue).toFixed(1)}" width="${barW.toFixed(1)}" height="${revH.toFixed(1)}" rx="5" fill="#35c759" style="animation-delay:${i * 60}ms"><title>${esc(r.label)} — Doanh thu ${money(r.revenue)}</title></rect>
    <rect class="col-bar${r.profit < 0 ? " down" : ""}" x="${(cx + 2).toFixed(1)}" y="${profTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${profH.toFixed(1)}" rx="5" fill="${r.profit < 0 ? "#ff6b57" : "#f2b705"}" style="animation-delay:${i * 60 + 40}ms"><title>${esc(r.label)} — ${r.profit < 0 ? "Lỗ" : "Lãi"} ${money(r.profit)}</title></rect>
    <text class="day-label" x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle">${esc(r.shortLabel)}</text>`;
  }).join("");
  return `<svg class="col-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.ariaLabel || "Biểu đồ doanh thu và lãi theo ngày")}">
    ${grid}
    <line class="zero-line" x1="${padL}" y1="${y(0).toFixed(1)}" x2="${W - padR}" y2="${y(0).toFixed(1)}"/>
    ${bars}
  </svg>
  <div class="chart-legend">
    <span><span class="dot-legend" style="background:#35c759"></span>Doanh thu</span>
    <span><span class="dot-legend" style="background:#f2b705"></span>Lãi</span>
    <span><span class="dot-legend" style="background:#ff6b57"></span>Lỗ</span>
  </div>`;
}
/* Biểu đồ + bảng tổng hợp doanh thu/lãi theo tháng */
function monthlySummaryHTML(months) {
  const rows = [...months].reverse().map((r) => `
    <div class="month-row">
      <span class="month-name">${esc(r.label)}</span>
      <span class="month-orders">${r.orders} đơn</span>
      <span class="month-revenue">${money(r.revenue)}</span>
      <span class="month-profit ${r.profit < 0 ? "neg" : "pos"}">${money(r.profit)}</span>
    </div>`).join("");
  return `<div class="month-summary" role="table" aria-label="Tổng hợp doanh thu và lãi theo tháng">
    <div class="month-row month-head" role="row"><span>Tháng</span><span>Số đơn</span><span>Doanh thu</span><span>Lãi/lỗ</span></div>
    ${rows}
  </div>`;
}
function monthlyChartCard(months) {
  return `<div class="card"><h3>Doanh thu theo tháng</h3>${columnChart(months.map((r) => ({ label: r.label, shortLabel: r.label, revenue: r.revenue, profit: r.profit })), { ariaLabel: "Biểu đồ doanh thu và lãi theo tháng" })}${monthlySummaryHTML(months)}<p class="chart-note">Doanh thu tháng là tổng phải thu bán sỉ; lãi tháng cộng lãi từng ngày trong tháng, tiền nhập tính vào ngày mua.</p></div>`;
}

function tableHTML(headers, rowsHTML, totalHTML) {
  if (!rowsHTML) return `<p class="empty">Chưa có dữ liệu. Bấm nút Thêm để nhập dòng đầu tiên.</p>`;
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th class="${h.num ? "num" : ""}">${esc(h.label)}</th>`).join("")}<th></th></tr></thead>
    <tbody>${rowsHTML}${totalHTML || ""}</tbody></table></div>`;
}
function cells(values) {
  return values.map((v) => {
    const classes = [v.num ? "num" : "", v.wrap ? "wrap" : "", v.pri ? `pri pri-${v.pri}` : "", v.hideEmpty ? "hide-empty" : ""].filter(Boolean).join(" ");
    const style = v.pri ? ` style="--mobile-order:${v.pri}"` : "";
    return `<td data-label="${esc(v.label)}" class="${classes}"${style}>${v.html}</td>`;
  }).join("");
}
function rowActions(collection, id) {
  return `<td class="actions-cell"><div class="actions">
    <button class="btn small edit" data-edit="${collection}:${esc(id)}">Sửa</button>
    <button class="btn small del" data-del="${collection}:${esc(id)}">Xoá</button>
  </div></td>`;
}
function bindRowActions(root) {
  root.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
    const [collection, id] = b.dataset.edit.split(":");
    const record = DB[collection].find((r) => r.id === id);
    if (record) openForm(collection, record);
  }));
  root.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
    const [collection, id] = b.dataset.del.split(":");
    confirmDelete(collection, id);
  }));
  root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => openForm(b.dataset.add, null)));
  root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
}
function toolbarHTML(collection, addLabel, placeholder) {
  return `<div class="toolbar">
    <input type="search" id="searchBox" placeholder="${esc(placeholder)}" value="${esc(searchText)}" aria-label="Tìm kiếm">
    <button class="btn" data-add="${collection}" style="--accent:${accentOf(section)}">+ ${esc(addLabel)}</button>
  </div>`;
}
function bindSearch(renderFn) {
  const box = $("#searchBox");
  if (!box) return;
  box.addEventListener("input", () => {
    searchText = box.value;
    const pos = box.selectionStart;
    renderFn();
    const again = $("#searchBox");
    if (again) { again.focus(); again.setSelectionRange(pos, pos); }
  });
}
const matchSearch = (obj) => !searchText || JSON.stringify(obj).toLowerCase().includes(searchText.toLowerCase());

/* Tổng quan */
function viewDashboard() {
  const dates = uniq(DB.sales.map((s) => s.date));
  const latest = dates.length ? dates[dates.length - 1] : todayISO();
  const fig = dayFigures(latest);
  const totalDebt = sum(allCustomers(), (c) => Math.max(0, c.debt));
  const warns = debtWarnings();
  const negativeStock = stockRows().filter((r) => r.stock < 0);
  const delivery = DB.sales.filter((s) => s.date === latest);
  const profitDates = uniq([...DB.sales.map((s) => s.date), ...DB.dayCosts.map((d) => d.date)]).slice(-7);
  const byCustomer = allCustomers().filter((c) => c.debt > 0).sort((a, b) => b.debt - a.debt)
    .map((c) => ({ label: c.name, value: c.debt, text: money(c.debt), color: "#ff6b57" }));
  const byProduct = {};
  for (const s of DB.sales) byProduct[s.product] = (byProduct[s.product] || 0) + num(s.kgReal);
  const topProducts = Object.entries(byProduct).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([label, value]) => ({ label, value, text: kg(value) }));

  return `
  <div class="grid kpis">
    <div class="card kpi" style="--accent:#35c759"><div class="label">${sectionIcon("sales", "kpi-icon")}Doanh thu ngày ${dmy(latest)}</div><div class="value">${money(fig.revenue)}</div><div class="hint">${delivery.length} đơn bán trong ngày</div></div>
    <div class="card kpi" style="--accent:#f2b705"><div class="label">${sectionIcon("profit", "kpi-icon")}Lãi ngày ${dmy(latest)}</div><div class="value ${fig.profit < 0 ? "neg" : "pos"}">${money(fig.profit)}</div><div class="hint">Sau tiền nhập và chi phí ngày</div></div>
    <div class="card kpi" style="--accent:#ff6b57"><div class="label">${sectionIcon("debt", "kpi-icon")}Tổng khách còn nợ</div><div class="value debt-value">${money(totalDebt)}</div><div class="hint">${warns.length} khách cần chú ý công nợ</div></div>
    <div class="card kpi" style="--accent:#5aa9e6"><div class="label">${sectionIcon("delivery", "kpi-icon")}Đơn giao ngày ${dmy(latest)}</div><div class="value">${delivery.length} đơn · ${kg(sum(delivery, (s) => num(s.kgReal)))}</div><div class="hint">Kg cân thực cần giao</div></div>
  </div>
  ${(warns.length || negativeStock.length) ? `<div class="card" style="margin-top:14px"><h3>Cần chú ý ngay</h3><div class="alert-list">${warns.map((w) => `<div class="alert-row ${w.level}"><span class="alert-icon">⚠</span><span class="alert-text"><b>${esc(w.customer)}:</b> còn nợ ${money(w.debt)}${w.limit ? ` / hạn mức ${money(w.limit)}` : ""}&nbsp;&nbsp;<span class="alert-reason">${esc(w.shortReasons.join(" · "))}</span></span></div>`).join("")}${negativeStock.map((r) => `<div class="alert-row red"><span class="alert-icon">⚠</span><span class="alert-text"><b>${esc(r.product)}:</b> tồn âm ${kg(r.stock)}&nbsp;&nbsp;<span class="alert-reason">Bán nhiều hơn nhập</span></span></div>`).join("")}</div></div>` : ""}
  <div class="grid two" style="margin-top:14px">
    <div class="card"><h3>Doanh thu &amp; lãi theo ngày</h3>${columnChart(profitDates.map((d) => { const f = dayFigures(d); return { label: dmy(d), shortLabel: dmy(d).slice(0, 5), revenue: f.revenue, profit: f.profit }; }))}<p class="chart-note">Tiền nhập tính vào ngày mua nên lãi từng ngày có thể dao động mạnh; xem nhiều ngày để đánh giá đúng hơn.</p></div>
    ${monthlyChartCard(monthlyFigures())}
    <div class="card"><h3>Khách còn nợ nhiều nhất</h3>${barChart(byCustomer, "#ff6b57")}</div>
    <div class="card"><h3>Rau củ bán chạy (kg cân thực)</h3>${barChart(topProducts, "#35c759")}</div>
    <div class="card"><h3>Việc hôm nay</h3>
      <p>1. Nhập hàng buổi sáng ở mục <button class="jump" data-go="purchases">Nhập hàng</button>.</p>
      <p>2. Khách đặt hàng thì ghi ở <button class="jump" data-go="sales">Bán sỉ</button>, cân xong sửa kg cân thực.</p>
      <p>3. Soạn hàng theo mục <button class="jump" data-go="delivery">Giao hàng hôm nay</button>.</p>
      <p>4. Cuối ngày nhập chi phí ở <button class="jump" data-go="profit">Lãi lỗ theo ngày</button> để xem lãi thật.</p>
    </div>
  </div>`;
}

/* Báo giá tuần */
function viewQuotes() {
  const rows = DB.quotes.filter(matchSearch).sort((a, b) => (b.from + a.customer).localeCompare(a.from + b.customer));
  const body = rows.map((q) => {
    const diff = num(q.price) - num(q.prevPrice);
    const pct = num(q.prevPrice) ? diff / num(q.prevPrice) * 100 : 0;
    const trend = diff > 0 ? `<span class="pill orange">▲ Tăng</span>` : diff < 0 ? `<span class="pill green">▼ Giảm</span>` : `<span class="pill grey">— Không đổi</span>`;
    return `<tr>${cells([
      { label: "Tuần", html: `${dmy(q.from)} – ${dmy(q.to)}` },
      { label: "Khách sỉ", html: `<b>${esc(q.customer)}</b>`, wrap: true, pri: 1 },
      { label: "Loại rau củ", html: esc(q.product), pri: 2 },
      { label: "Giá tuần trước (đ/kg)", num: true, pri: 5, html: money(q.prevPrice) },
      { label: "Giá tuần này (đ/kg)", num: true, pri: 3, html: `<b>${money(q.price)}</b>` },
      { label: "Chênh lệch", num: true, html: `<span class="${diff > 0 ? "neg" : diff < 0 ? "pos" : ""}">${diff > 0 ? "+" : ""}${money(diff)} (${pct > 0 ? "+" : ""}${pct.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%)</span>` },
      { label: "Xu hướng", html: trend, pri: 4 }
    ])}${rowActions("quotes", q.id)}</tr>`;
  }).join("");
  return `<div class="note">Báo giá chốt theo tuần cho từng khách. Giá tăng hiện màu cam, giá giảm màu xanh để dễ nhìn khi báo lại cho khách.</div>
    ${toolbarHTML("quotes", "Thêm báo giá", "Tìm khách, loại rau…")}
    ${tableHTML([{ label: "Tuần" }, { label: "Khách sỉ" }, { label: "Loại rau củ" }, { label: "Giá tuần trước (đ/kg)", num: true }, { label: "Giá tuần này (đ/kg)", num: true }, { label: "Chênh lệch", num: true }, { label: "Xu hướng" }], body)}`;
}

/* Nhập hàng */
function viewPurchases() {
  const rows = DB.purchases.filter(matchSearch).sort((a, b) => b.date.localeCompare(a.date));
  const body = rows.map((p) => `<tr>${cells([
    { label: "Ngày", html: dmy(p.date) },
    { label: "Loại rau củ", html: `<b>${esc(p.product)}</b>`, pri: 1 },
    { label: "Nhà cung cấp", html: esc(p.supplier), wrap: true, pri: 2 },
    { label: "Kg đặt", num: true, html: kg(p.kgOrder) },
    { label: "Kg nhận thực", num: true, pri: 5, html: kg(p.kgReal) },
    { label: "Giá vốn/kg", num: true, html: money(p.price) },
    { label: "Thành tiền", num: true, pri: 3, html: `<b>${money(buyTotal(p))}</b>` },
    { label: "Đã trả", num: true, html: money(p.paid) },
    { label: "Còn nợ NCC", num: true, pri: 4, html: buyDebt(p) > 0 ? `<span class="debt">${money(buyDebt(p))}</span>` : `<span class="pill green">Đã trả đủ</span>` }
  ])}${rowActions("purchases", p.id)}</tr>`).join("");
  const total = rows.length ? `<tr class="total-row">${cells([
    { label: "Tổng", html: "Tổng" }, { label: "", html: "" }, { label: "", html: "" },
    { label: "Kg đặt", num: true, html: kg(sum(rows, (p) => num(p.kgOrder))) },
    { label: "Kg nhận thực", num: true, html: kg(sum(rows, (p) => num(p.kgReal))) },
    { label: "", html: "" },
    { label: "Thành tiền", num: true, html: money(sum(rows, buyTotal)) },
    { label: "Đã trả", num: true, html: money(sum(rows, (p) => num(p.paid))) },
    { label: "Còn nợ NCC", num: true, html: money(sum(rows, buyDebt)) }
  ])}<td class="actions-cell"></td></tr>` : "";
  return `${toolbarHTML("purchases", "Thêm đơn nhập", "Tìm loại rau, nhà cung cấp, ngày…")}
    ${tableHTML([{ label: "Ngày" }, { label: "Loại rau củ" }, { label: "Nhà cung cấp" }, { label: "Kg đặt", num: true }, { label: "Kg nhận thực", num: true }, { label: "Giá vốn/kg", num: true }, { label: "Thành tiền", num: true }, { label: "Đã trả", num: true }, { label: "Còn nợ NCC", num: true }], body, total)}`;
}

/* Bán sỉ */
function viewSales() {
  const limits = {}; for (const c of allCustomers()) limits[c.name] = c;
  const rows = DB.sales.filter(matchSearch).sort((a, b) => b.date.localeCompare(a.date));
  const body = rows.map((s) => {
    const debt = saleDebt(s);
    const cust = limits[s.customer];
    const over = cust && cust.limit > 0 && cust.debt > cust.limit;
    return `<tr>${cells([
      { label: "Ngày", html: dmy(s.date), pri: 6 },
      { label: "Khách sỉ", html: `<b>${esc(s.customer)}</b>`, wrap: true, pri: 1 },
      { label: "Loại rau củ", html: esc(s.product), pri: 2 },
      { label: "Kg đặt", num: true, html: kg(s.kgOrder) },
      { label: "Kg cân thực", num: true, pri: 5, html: kg(s.kgReal) },
      { label: "Giá/kg", num: true, html: money(s.price) },
      { label: "Bao bì + VC", num: true, html: money(num(s.packFee) + num(s.shipFee)) },
      { label: "Tổng phải thu", num: true, pri: 4, html: `<b>${money(saleTotal(s))}</b>` },
      { label: "Đã thu", num: true, html: money(s.paid) },
      { label: "Còn nợ", num: true, pri: 3, html: debt > 0 ? `<span class="debt${over ? " over" : ""}">${money(debt)}</span>` : `<span class="pill green">Đã trả đủ</span>` }
    ])}${rowActions("sales", s.id)}</tr>`;
  }).join("");
  const total = rows.length ? `<tr class="total-row">${cells([
    { label: "Tổng", html: "Tổng" }, { label: "", html: "" }, { label: "", html: "" },
    { label: "Kg đặt", num: true, html: kg(sum(rows, (s) => num(s.kgOrder))) },
    { label: "Kg cân thực", num: true, html: kg(sum(rows, (s) => num(s.kgReal))) },
    { label: "", html: "" },
    { label: "Bao bì + VC", num: true, html: money(sum(rows, (s) => num(s.packFee) + num(s.shipFee))) },
    { label: "Tổng phải thu", num: true, html: money(sum(rows, saleTotal)) },
    { label: "Đã thu", num: true, html: money(sum(rows, (s) => num(s.paid))) },
    { label: "Còn nợ", num: true, html: money(sum(rows, saleDebt)) }
  ])}<td class="actions-cell"></td></tr>` : "";
  return `<div class="note">Tiền hàng tính theo <b>kg cân thực</b>. Bao bì và vận chuyển thu của khách cộng vào tổng phải thu; nếu vựa chịu thì để 0 và ghi vào chi phí ngày ở mục Lãi lỗ.</div>
    ${toolbarHTML("sales", "Thêm đơn bán", "Tìm khách, loại rau, ngày…")}
    ${tableHTML([{ label: "Ngày" }, { label: "Khách sỉ" }, { label: "Loại rau củ" }, { label: "Kg đặt", num: true }, { label: "Kg cân thực", num: true }, { label: "Giá/kg", num: true }, { label: "Bao bì + VC", num: true }, { label: "Tổng phải thu", num: true }, { label: "Đã thu", num: true }, { label: "Còn nợ", num: true }], body, total)}`;
}

/* Giao hàng hôm nay */
function viewDelivery() {
  if (!deliveryDate) {
    const dates = uniq(DB.sales.map((s) => s.date));
    deliveryDate = dates.length ? dates[dates.length - 1] : todayISO();
  }
  const rows = DB.sales.filter((s) => s.date === deliveryDate);
  const byProduct = {};
  for (const s of rows) {
    byProduct[s.product] = byProduct[s.product] || { orders: 0, kgOrder: 0, kgReal: 0 };
    byProduct[s.product].orders++; byProduct[s.product].kgOrder += num(s.kgOrder); byProduct[s.product].kgReal += num(s.kgReal);
  }
  const summary = Object.entries(byProduct).map(([product, v]) => `<tr>${cells([
    { label: "Loại rau củ", html: `<b>${esc(product)}</b>` },
    { label: "Số đơn", num: true, html: v.orders },
    { label: "Kg đặt", num: true, html: kg(v.kgOrder) },
    { label: "Kg cân thực", num: true, html: kg(v.kgReal) }
  ])}<td class="actions-cell"></td></tr>`).join("");
  const orders = rows.map((s) => `<tr>${cells([
    { label: "Khách sỉ", html: `<b>${esc(s.customer)}</b>`, wrap: true, pri: 1 },
    { label: "Loại rau củ", html: esc(s.product), pri: 2 },
    { label: "Kg đặt", num: true, html: kg(s.kgOrder) },
    { label: "Kg cân thực", num: true, pri: 5, html: kg(s.kgReal) },
    { label: "Tổng phải thu", num: true, pri: 4, html: money(saleTotal(s)) },
    { label: "Còn nợ", num: true, pri: 3, html: saleDebt(s) > 0 ? `<span class="debt">${money(saleDebt(s))}</span>` : `<span class="pill green">Đã trả đủ</span>` }
  ])}${rowActions("sales", s.id)}</tr>`).join("");
  return `<div class="toolbar">
      <label for="deliveryDate"><b>Ngày giao (ngày/tháng/năm)</b></label>
      <input type="date" id="deliveryDate" value="${esc(deliveryDate)}">
      <span class="date-display">Đang xem: <b>${dmy(deliveryDate)}</b></span>
      <button class="btn ghost" id="deliveryToday">Hôm nay</button>
      <span class="pill green">${rows.length} đơn · ${kg(sum(rows, (s) => num(s.kgReal)))} cân thực</span>
    </div>
    <div class="card" style="margin-bottom:14px"><h3>Hàng cần soạn theo loại</h3>
      ${tableHTML([{ label: "Loại rau củ" }, { label: "Số đơn", num: true }, { label: "Kg đặt", num: true }, { label: "Kg cân thực", num: true }], summary)}
    </div>
    <div class="card"><h3>Danh sách đơn giao ngày ${dmy(deliveryDate)}</h3>
      ${tableHTML([{ label: "Khách sỉ" }, { label: "Loại rau củ" }, { label: "Kg đặt", num: true }, { label: "Kg cân thực", num: true }, { label: "Tổng phải thu", num: true }, { label: "Còn nợ", num: true }], orders)}
    </div>`;
}

/* Công nợ khách */
function viewDebt() {
  const customers = allCustomers().filter((c) => matchSearch(c)).sort((a, b) => b.debt - a.debt);
  const body = customers.map((c) => {
    let warn = `<span class="pill green">Bình thường</span>`;
    if (c.debt > 0 && c.age >= 45) warn = `<span class="pill red">QUÁ HẠN 45 NGÀY</span>`;
    else if (c.debt > 0 && c.age >= 30) warn = `<span class="pill orange">Nhắc nợ 30 ngày</span>`;
    else if (c.limit > 0 && c.debt > c.limit) warn = `<span class="pill red">Vượt hạn mức</span>`;
    else if (c.limit > 0 && c.debt > c.limit * 0.85 && c.debt > 0) warn = `<span class="pill orange">Sắp chạm hạn mức</span>`;
    const actions = c.id ? rowActions("customers", c.id)
      : `<td class="actions-cell"><div class="actions"><button class="btn small edit" data-add="customers">Đặt hạn mức</button></div></td>`;
    return `<tr>${cells([
      { label: "Khách sỉ", html: `<b>${esc(c.name)}</b>`, wrap: true, pri: 1 },
      { label: "Hạn mức nợ", num: true, html: c.limit ? money(c.limit) : "—" },
      { label: "Tổng phải thu", num: true, html: money(c.total) },
      { label: "Đã thu", num: true, html: money(c.paid) },
      { label: "Còn nợ", num: true, pri: 2, html: c.debt > 0 ? `<span class="debt${c.limit && c.debt > c.limit ? " over" : ""}">${money(c.debt)}</span>` : `<span class="pill green">Không còn nợ</span>` },
      { label: "Còn được nợ thêm", num: true, pri: 4, html: !c.limit ? "—" : c.debt > c.limit ? `<span class="neg">Vượt hạn mức ${money(c.debt - c.limit)}</span>` : money(Math.max(0, c.limit - c.debt)) },
      { label: "Nợ cũ nhất", pri: 5, html: c.debt > 0 && c.oldest ? `${dmy(c.oldest)} (${c.age} ngày)` : "—" },
      { label: "Cảnh báo", html: warn, pri: 3 }
    ])}${actions}</tr>`;
  }).join("");
  const totalDebt = sum(customers, (c) => Math.max(0, c.debt));
  return `<div class="note">Khách nợ từ <b>30 ngày</b> cần nhắc, từ <b>45 ngày</b> là quá hạn. Cảnh báo hiện tại đây khi mở web, chưa tự gửi tin nhắn cho khách.</div>
    ${toolbarHTML("customers", "Thêm khách / hạn mức", "Tìm khách…")}
    <p><b>Tổng khách còn nợ: ${money(totalDebt)}</b></p>
    ${tableHTML([{ label: "Khách sỉ" }, { label: "Hạn mức nợ", num: true }, { label: "Tổng phải thu", num: true }, { label: "Đã thu", num: true }, { label: "Còn nợ", num: true }, { label: "Còn được nợ thêm", num: true }, { label: "Nợ cũ nhất" }, { label: "Cảnh báo" }], body)}
    <div class="card" style="margin-top:14px"><h3>Còn nợ theo khách</h3>
      ${barChart(customers.filter((c) => c.debt > 0).map((c) => ({ label: c.name, value: c.debt, text: money(c.debt), color: "#ff6b57" })), "#ff6b57")}
    </div>`;
}

/* Tồn & hao hụt */
function viewStock() {
  const rows = stockRows().filter((r) => matchSearch(r));
  const body = rows.map((r) => {
    const actions = r.id ? rowActions("spoilage", r.id)
      : `<td class="actions-cell"><div class="actions"><button class="btn small edit" data-add="spoilage">Ghi hao hụt</button></div></td>`;
    return `<tr>${cells([
      { label: "Loại rau củ", html: `<b>${esc(r.product)}</b>`, pri: 1 },
      { label: "Tổng nhập", num: true, html: kg(r.bought) },
      { label: "Tổng bán", num: true, html: kg(r.sold) },
      { label: "Kg hỏng/héo", num: true, pri: 3, html: kg(r.damaged) },
      { label: "Tồn ước tính", num: true, pri: 2, html: r.stock < 0 ? `<span class="neg">${kg(r.stock)}</span> <span class="pill red">Tồn âm — bán nhiều hơn nhập</span>` : `<b>${kg(r.stock)}</b>` },
      { label: "Hao hụt", num: true, html: r.lossPct.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" }
    ])}${actions}</tr>`;
  }).join("");
  return `<div class="note">Tồn ước tính = tổng nhập − tổng bán − kg hỏng/héo. Cuối ngày hàng nào hỏng, héo thì ghi vào đây để biết hao hụt thật. <b>Tồn âm (màu đỏ)</b> nghĩa là lượng bán đang nhiều hơn lượng nhập đã ghi, cần kiểm tra lại phiếu nhập hoặc đơn bán. Tỷ lệ hao hụt là kg hỏng/héo chia cho tổng kg nhập.</div>
    ${toolbarHTML("spoilage", "Ghi hao hụt", "Tìm loại rau…")}
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Tổng nhập", num: true }, { label: "Tổng bán", num: true }, { label: "Kg hỏng/héo", num: true }, { label: "Tồn ước tính", num: true }, { label: "Hao hụt", num: true }], body)}
    <div class="card" style="margin-top:14px"><h3>Hao hụt theo loại (kg)</h3>
      ${barChart(rows.filter((r) => r.damaged > 0).sort((a, b) => b.damaged - a.damaged).map((r) => ({ label: r.product, value: r.damaged, text: kg(r.damaged), color: "#b5c65c" })), "#b5c65c")}
    </div>`;
}

/* Lãi lỗ theo ngày */
function viewProfit() {
  const dates = uniq([...DB.dayCosts.map((d) => d.date), ...DB.sales.map((s) => s.date)]).sort().reverse()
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
      { label: "Vận chuyển", num: true, html: money(f.ship) },
      { label: "Nhân viên", num: true, html: money(f.staff) },
      { label: "Bốc xếp & phí chợ", num: true, html: money(f.other) },
      { label: "Tổng chi phí", num: true, html: money(f.costs) },
      { label: "Lãi ngày", num: true, pri: 2, html: `<b class="${f.profit < 0 ? "neg" : "pos"}">${money(f.profit)}</b>` }
    ])}${actions}</tr>`;
  }).join("");
  const chartRows = [...dates].sort().slice(-7).map((d) => { const f = dayFigures(d); return { label: dmy(d), value: f.profit, text: money(f.profit), color: "#f2b705" }; });
  return `<div class="note">Lãi ngày = doanh thu bán sỉ − tiền nhập hàng − bao bì, vận chuyển, nhân viên thuê theo ngày, bốc xếp và phí chợ. <b>Tiền nhập tính vào ngày mua</b> nên ngày nhập nhiều hàng lãi có thể âm, ngày sau bán tiếp lại lãi cao; hãy xem nhiều ngày liên tiếp. Nhớ nhập chi phí mỗi ngày thì số lãi mới đúng.</div>
    ${toolbarHTML("dayCosts", "Nhập chi phí ngày", "Tìm theo ngày…")}
    ${tableHTML([{ label: "Ngày" }, { label: "Doanh thu", num: true }, { label: "Tiền nhập", num: true }, { label: "Bao bì", num: true }, { label: "Vận chuyển", num: true }, { label: "Nhân viên", num: true }, { label: "Bốc xếp & phí chợ", num: true }, { label: "Tổng chi phí", num: true }, { label: "Lãi ngày", num: true }], body)}
    <div class="card" style="margin-top:14px"><h3>Lãi 7 ngày gần nhất</h3>${barChart(chartRows, "#f2b705", { diverging: true })}<p class="chart-note">Cột sang trái trục 0 là lỗ, sang phải là lãi. Tiền nhập tính vào ngày mua nên lãi từng ngày dao động mạnh.</p></div>
    <div class="card" style="margin-top:14px"><h3>Tổng hợp theo tháng</h3>${monthlySummaryHTML(monthlyFigures())}<p class="chart-note">Lãi tháng cộng lãi từng ngày trong tháng; biểu đồ doanh thu theo tháng ở mục Tổng quan.</p></div>`;
}

/* Danh mục & Giá */
function viewCatalog() {
  const rows = DB.catalog.filter(matchSearch).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const body = rows.map((c) => `<tr>${cells([
    { label: "Loại rau củ", html: `<b>${esc(c.name)}</b>`, pri: 1 },
    { label: "Đơn vị", html: esc(c.unit || "kg") },
    { label: "Giá nhập tham khảo (đ/kg)", num: true, pri: 3, html: money(c.importPrice) },
    { label: "Giá bán tuần này (đ/kg)", num: true, pri: 2, html: `<b>${money(c.price)}</b>` },
    { label: "Giá khách VIP (đ/kg)", num: true, pri: 4, html: money(c.vipPrice) },
    { label: "Ghi chú", html: esc(c.note || ""), wrap: true, hideEmpty: !c.note }
  ])}${rowActions("catalog", c.id)}</tr>`).join("");
  return `${toolbarHTML("catalog", "Thêm loại rau củ", "Tìm loại rau…")}
    ${tableHTML([{ label: "Loại rau củ" }, { label: "Đơn vị" }, { label: "Giá nhập tham khảo (đ/kg)", num: true }, { label: "Giá bán tuần này (đ/kg)", num: true }, { label: "Giá khách VIP (đ/kg)", num: true }, { label: "Ghi chú" }], body)}`;
}

/* Hướng dẫn */
function viewGuide() {
  const jump = (key, label) => `<button class="jump" data-go="${key}" style="--accent:${accentOf(key)}">${sectionIcon(key, "jump-icon")}${label}</button>`;
  return `<div class="card guide">
    <div class="guide-toc">
      <a href="#g-start">Bắt đầu nhanh</a><a href="#g-day">Quy trình một ngày</a><a href="#g-sections">Cách dùng từng mục</a>
      <a href="#g-edit">Thêm / sửa / xoá</a><a href="#g-notes">Lưu ý quan trọng</a><a href="#g-faq">Câu hỏi thường gặp</a>
    </div>
    <h3 id="g-start">1. Bắt đầu nhanh (5 bước)</h3>
    <ol>
      <li>Vào ${jump("catalog", "Danh mục & Giá")} kiểm tra các loại rau củ và giá bán.</li>
      <li>Vào ${jump("debt", "Công nợ khách")} thêm khách sỉ và hạn mức nợ cho từng khách.</li>
      <li>Đầu tuần, nhập giá chốt với khách ở ${jump("quotes", "Báo giá tuần")}.</li>
      <li>Hàng về thì ghi ở ${jump("purchases", "Nhập hàng")}, khách mua thì ghi ở ${jump("sales", "Bán sỉ")}.</li>
      <li>Cuối ngày nhập chi phí ở ${jump("profit", "Lãi lỗ theo ngày")} để xem lãi thật.</li>
    </ol>
    <h3 id="g-day">2. Quy trình một ngày</h3>
    <ol>
      <li><b>Sáng:</b> nhập hàng về vựa, ghi kg nhận thực và giá vốn.</li>
      <li><b>Trong ngày:</b> khách đặt hàng, ghi đơn bán sỉ; cân xong sửa lại kg cân thực cho đúng.</li>
      <li><b>Trước giờ giao:</b> mở ${jump("delivery", "Giao hàng hôm nay")} để soạn hàng, tránh sót đơn.</li>
      <li><b>Khách trả tiền:</b> sửa đơn bán, cập nhật số tiền đã thu để công nợ giảm đúng.</li>
      <li><b>Cuối ngày:</b> ghi hàng hỏng/héo ở ${jump("stock", "Tồn & hao hụt")}, nhập chi phí ngày và xem lãi.</li>
    </ol>
    <h3 id="g-sections">3. Cách dùng từng mục</h3>
    <ul>
      <li><b>Tổng quan:</b> xem nhanh doanh thu, lãi, tổng nợ và cảnh báo.</li>
      <li><b>Báo giá tuần:</b> giá chốt theo tuần cho từng khách, thấy ngay giá tăng hay giảm so với tuần trước.</li>
      <li><b>Nhập hàng:</b> hàng nhập về, tiền đã trả và còn nợ nhà cung cấp.</li>
      <li><b>Bán sỉ:</b> đơn bán tính theo kg cân thực, cộng bao bì và vận chuyển thu của khách.</li>
      <li><b>Giao hàng hôm nay:</b> tổng hợp đơn giao theo ngày và hàng cần soạn theo loại.</li>
      <li><b>Công nợ khách:</b> ai còn nợ bao nhiêu, nợ bao lâu, cảnh báo nhắc nợ 30 ngày và quá hạn 45 ngày.</li>
      <li><b>Tồn & hao hụt:</b> hàng còn ước tính và phần hỏng, héo.</li>
      <li><b>Lãi lỗ theo ngày:</b> lãi thật sau tiền nhập, bao bì, vận chuyển, nhân viên thuê theo ngày và phí chợ.</li>
      <li><b>Danh mục & Giá:</b> loại rau củ, giá nhập tham khảo, giá bán và giá VIP.</li>
    </ul>
    <h3 id="g-edit">4. Thêm / sửa / xoá và tự lưu</h3>
    <ul>
      <li>Bấm nút <b>+ Thêm…</b> ở mỗi mục để nhập dòng mới, bấm <b>Sửa</b> để chỉnh, <b>Xoá</b> để xoá hẳn dòng đó.</li>
      <li>Dữ liệu <b>tự lưu</b>, không cần bấm nút đồng bộ. Góc màn hình hiện “Đã lưu”, “Đang lưu…” hoặc “Chưa lưu được — thử lại” nếu mất mạng.</li>
      <li>Trên điện thoại, bấm nút <b>☰</b> ở góc trái để mở danh sách mục.</li>
    </ul>
    <h3 id="g-notes">5. Lưu ý quan trọng</h3>
    <ul>
      <li>Nhập đúng ngày, nhất là đơn bán chịu, vì tuổi nợ tính từ ngày bán.</li>
      <li>Khách trả tiền thì cập nhật ngay số đã thu, đừng để công nợ sai.</li>
      <li>Xoá là xoá hẳn, không khôi phục được, nên kiểm tra kỹ trước khi xoá.</li>
      <li>Cảnh báo nợ chỉ hiện trên web khi mở vào xem, web chưa tự gửi tin nhắn nhắc khách.</li>
    </ul>
    <h3 id="g-faq">6. Câu hỏi thường gặp</h3>
    <ul>
      <li><b>Giá tuần này khác tuần trước thì ghi ở đâu?</b> Ở Báo giá tuần, web tự tính chênh lệch.</li>
      <li><b>Khách đặt 20kg nhưng cân thực 19,5kg?</b> Ghi cả hai số, tiền tính theo 19,5kg cân thực.</li>
      <li><b>Bao bì, vận chuyển vựa chịu thì sao?</b> Ở đơn bán để 0, rồi ghi vào chi phí ngày ở mục Lãi lỗ.</li>
      <li><b>Khách trả một phần?</b> Ghi số đã trả, phần còn lại tự thành còn nợ.</li>
    </ul>
  </div>`;
}

const VIEWS = {
  dashboard: viewDashboard, quotes: viewQuotes, purchases: viewPurchases, sales: viewSales,
  delivery: viewDelivery, debt: viewDebt, stock: viewStock, profit: viewProfit,
  catalog: viewCatalog, guide: viewGuide
};

function render() {
  const meta = SECTIONS.find((s) => s.key === section);
  $("#pageTitle").textContent = meta.label;
  $("#pageSub").textContent = meta.sub;
  const mobileSection = $("#mobileSection");
  if (mobileSection) mobileSection.textContent = meta.label;
  renderNav();
  const content = $("#content");
  content.dataset.section = section;
  content.innerHTML = VIEWS[section]();
  bindRowActions(content);
  bindSearch(render);
  const dateInput = $("#deliveryDate");
  if (dateInput) dateInput.addEventListener("change", () => { deliveryDate = dateInput.value; render(); });
  const todayBtn = $("#deliveryToday");
  if (todayBtn) todayBtn.addEventListener("click", () => { deliveryDate = todayISO(); render(); });
}

/* ---------- Khởi động ---------- */
$("#burger").addEventListener("click", () => {
  $("#sidebar").classList.add("open"); $("#scrim").classList.add("show");
});
$("#scrim").addEventListener("click", () => {
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
});
$("#modalClose").addEventListener("click", closeForm);
$("#modalCancel").addEventListener("click", closeForm);
$("#modalWrap").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeForm(); });
$("#modalForm").addEventListener("submit", submitForm);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeForm(); });

(async function init() {
  try {
    await loadData();
  } catch (e) {
    DB = normalize(null);
    setStatus("Chưa tải được dữ liệu — thử lại", "error");
    toast("Chưa tải được dữ liệu: " + e.message);
  }
  if (DEMO) $("#brandSub").textContent = "Bản dùng thử — dữ liệu mẫu";
  render();
  /* Tự làm mới khi quay lại tab (chỉ khi đã nối dữ liệu thật) */
  if (!DEMO) {
    let lastLoad = Date.now();
    document.addEventListener("visibilitychange", async () => {
      if (document.visibilityState !== "visible" || Date.now() - lastLoad < 60000 || editing) return;
      lastLoad = Date.now();
      try { await loadData(); render(); } catch (e) { setStatus("Chưa tải được dữ liệu — thử lại", "error"); }
    });
  }
})();
