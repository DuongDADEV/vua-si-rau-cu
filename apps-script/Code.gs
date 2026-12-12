/**
 * Quản lý vựa sỉ rau củ — cầu nối Google Apps Script Web App.
 *
 * Cách dùng (chi tiết trong README.md):
 * 1. Mở Google Sheet "Ô Tính - Quản lý vựa sỉ rau củ" > Tiện ích mở rộng > Apps Script.
 * 2. Xoá code mẫu, dán toàn bộ file này vào, lưu lại.
 * 3. Cài đặt dự án > Thuộc tính tập lệnh: thêm APP_TOKEN = một chuỗi bí mật tự đặt.
 * 4. Triển khai > Triển khai mới > Ứng dụng web:
 *    - Thực thi với tư cách: Tôi
 *    - Ai có quyền truy cập: Bất kỳ ai
 * 5. Sao chép URL Web App dán vào config.js (GAS_URL) và token vào APP_TOKEN.
 *
 * API:
 * - GET  ?action=list&token=...           -> { ok:true, data:{...} }
 * - POST { token, action:"append"|"update"|"delete", collection, record }
 * - POST { token, action:"bulkAppend", groups:[{ collection, records:[...] }] }
 * - POST { token, action:"bulk", operations:[{ action, collection, record|records }] }
 *   Xoá là xoá hẳn hàng trong Sheet, các dòng sau tự dồn lên.
 */

var TZ = "Asia/Ho_Chi_Minh";

/* Ánh xạ: collection -> tab + cột [khóa, tiêu đề cột trong Sheet, kiểu] */
var COLLECTIONS = {
  catalog: {
    sheet: "Danh mục & Giá",
    columns: [
      ["name", "Loại rau củ", "text"],
      ["unit", "Đơn vị", "text"],
      ["importPrice", "Giá nhập tham khảo", "num"],
      ["price", "Giá bán tuần này", "num"],
      ["vipPrice", "Giá khách VIP", "num"],
      ["note", "Ghi chú", "text"]
    ]
  },
  quotes: {
    sheet: "Báo giá tuần",
    columns: [
      ["from", "Tuần từ", "date"],
      ["to", "Tuần đến", "date"],
      ["customer", "Khách sỉ", "text"],
      ["product", "Loại rau củ", "text"],
      ["prevPrice", "Giá tuần trước", "num"],
      ["price", "Giá tuần này", "num"],
      ["diff", "Chênh lệch (đ)", "num"],
      ["diffPct", "Chênh lệch %", "num"],
      ["trend", "Xu hướng", "text"],
      ["note", "Ghi chú", "text"]
    ]
  },
  quoteBooks: {
    sheet: "Bảng báo giá",
    createIfMissing: true,
    columns: [
      ["bookId", "Mã bảng", "text"],
      ["customer", "Khách sỉ", "text"],
      ["from", "Từ ngày", "date"],
      ["to", "Đến ngày", "date"],
      ["supplier", "Nhà cung cấp", "text"],
      ["status", "Trạng thái", "text"],
      ["note", "Ghi chú", "text"],
      ["createdAt", "Ngày tạo", "text"]
    ]
  },
  quoteItems: {
    sheet: "Chi tiết báo giá",
    createIfMissing: true,
    columns: [
      ["bookId", "Mã bảng", "text"],
      ["sort", "STT", "num"],
      ["code", "Mã HH", "text"],
      ["name", "Tên hàng", "text"],
      ["group", "Nhóm hàng", "text"],
      ["unit", "ĐVT", "text"],
      ["price", "Đơn giá", "num"],
      ["note", "Ghi chú", "text"],
      ["internalPrice", "Giá đề nghị", "numOrBlank"],
      ["internalStatus", "Giá chốt", "text"]
    ]
  },
  purchases: {
    sheet: "Nhập hàng",
    columns: [
      ["date", "Ngày", "date"],
      ["product", "Loại rau củ", "text"],
      ["supplier", "Nhà cung cấp", "text"],
      ["kgOrder", "Kg đặt", "num"],
      ["kgReal", "Kg nhận thực", "num"],
      ["price", "Giá vốn/kg", "num"],
      ["total", "Thành tiền", "num"],
      ["paid", "Đã trả NCC", "num"],
      ["debt", "Còn nợ NCC", "num"],
      ["note", "Ghi chú", "text"]
    ]
  },
  sales: {
    sheet: "Bán sỉ",
    columns: [
      ["date", "Ngày", "date"],
      ["customer", "Khách sỉ", "text"],
      ["product", "Loại rau củ", "text"],
      ["kgOrder", "Kg đặt", "num"],
      ["kgReal", "Kg cân thực", "num"],
      ["price", "Giá bán/kg", "num"],
      ["goods", "Thành tiền", "num"],
      ["packFee", "Phí bao bì (vựa chịu)", "num"],
      ["shipFee", "Phí vận chuyển thu khách", "num"],
      ["total", "Tổng phải thu", "num"],
      ["paid", "Đã thu", "num"],
      ["debt", "Còn nợ", "num"],
      ["warning", "Cảnh báo hạn mức", "text"],
      ["note", "Ghi chú", "text"],
      ["creditDays", "Số ngày được nợ (đơn này)", "numOrBlank"]
    ]
  },
  customers: {
    sheet: "Công nợ khách",
    partial: true, /* chỉ ghi tên + hạn mức + số ngày được nợ, các cột còn lại là công thức tổng hợp */
    columns: [
      ["name", "Khách sỉ", "text"],
      ["limit", "Hạn mức nợ", "num"],
      ["creditDays", "Số ngày được nợ", "numOrBlank"]
    ]
  },
  spoilage: {
    sheet: "Tồn & hao hụt",
    partial: true, /* chỉ ghi loại + kg hỏng/héo, các cột còn lại là công thức */
    columns: [
      ["product", "Loại rau củ", "text"],
      ["damaged", "Kg hỏng/héo", "num"]
    ]
  },
  dayCosts: {
    sheet: "Lãi lỗ theo ngày",
    columns: [
      ["date", "Ngày", "date"],
      ["revenue", "Doanh thu", "num"],
      ["importCost", "Tiền nhập", "num"],
      ["packCost", "Bao bì khác (chưa ghi trên đơn)", "num"],
      ["shipCost", "Vận chuyển (vựa chịu)", "num"],
      ["staffCount", "Số nhân viên thuê theo ngày", "num"],
      ["staffWage", "Tiền công/người/ngày", "num"],
      ["staffTotal", "Tổng tiền nhân viên", "num"],
      ["otherCost", "Bốc xếp & phí chợ", "num"],
      ["totalCost", "Tổng chi phí", "num"],
      ["profit", "Lãi ngày", "num"]
    ]
  }
};

function doGet(e) {
  try {
    checkToken_(e && e.parameter ? e.parameter.token : "");
    var action = e && e.parameter ? e.parameter.action : "";
    if (action !== "list") return json_({ ok: false, error: "Thao tác không hợp lệ" });
    return json_({ ok: true, data: listAll_() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse(e.postData.contents || "{}");
    checkToken_(body.token);
    if (body.action === "bulkAppend") {
      var groups = body.groups || [{ collection: body.collection, records: body.records || [] }];
      groups.forEach(function (g) {
        var gcfg = COLLECTIONS[g.collection];
        if (!gcfg) throw new Error("Mục dữ liệu không hợp lệ: " + g.collection);
        appendRecords_(getSheetFor_(g.collection), gcfg, g.collection, g.records || []);
      });
    } else if (body.action === "bulk") {
      /* Nhiều thao tác trong một lần gửi (nhập Excel, nhân bản, xoá bản nháp):
         xoá được gom lại và xoá từ dưới lên để số dòng không bị lệch. */
      var deletes = {};
      (body.operations || []).forEach(function (op) {
        var ocfg = COLLECTIONS[op.collection];
        if (!ocfg) throw new Error("Mục dữ liệu không hợp lệ: " + op.collection);
        var osheet = getSheetFor_(op.collection);
        if (op.action === "append") {
          appendRecords_(osheet, ocfg, op.collection, [op.record || {}]);
        } else if (op.action === "bulkAppend") {
          appendRecords_(osheet, ocfg, op.collection, op.records || []);
        } else if (op.action === "update") {
          var urow = Number((op.record || {}).sheetRow);
          if (!urow || urow < 2 || urow > osheet.getLastRow()) throw new Error("Không tìm thấy dòng cần sửa, hãy tải lại trang.");
          writeRecord_(osheet, ocfg, op.collection, op.record || {}, urow);
        } else if (op.action === "delete") {
          (deletes[op.collection] = deletes[op.collection] || []).push(op.record || {});
        } else {
          throw new Error("Thao tác không hợp lệ: " + op.action);
        }
      });
      Object.keys(deletes).forEach(function (collection) {
        deleteRecords_(getSheetFor_(collection), COLLECTIONS[collection], collection, deletes[collection]);
      });
    } else {
      var cfg = COLLECTIONS[body.collection];
      if (!cfg) throw new Error("Mục dữ liệu không hợp lệ: " + body.collection);
      var sheet = getSheetFor_(body.collection);
      var record = body.record || {};
      if (body.action === "append") {
        appendRecords_(sheet, cfg, body.collection, [record]);
      } else if (body.action === "update") {
        var row = Number(record.sheetRow);
        if (!row || row < 2 || row > sheet.getLastRow()) throw new Error("Không tìm thấy dòng cần sửa, hãy tải lại trang.");
        writeRecord_(sheet, cfg, body.collection, record, row);
      } else if (body.action === "delete") {
        deleteRecords_(sheet, cfg, body.collection, [record]);
      } else {
        throw new Error("Thao tác không hợp lệ: " + body.action);
      }
    }
    return json_({ ok: true, data: listAll_() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function deleteRecords_(sheet, cfg, collection, records) {
  var rows = records.map(function (record) {
    var row = Number(record.sheetRow);
    if (!row || row < 2 || row > sheet.getLastRow()) throw new Error("Không tìm thấy dòng cần xoá, hãy tải lại trang.");
    verifyRowIdentity_(sheet, cfg, record, row);
    return row;
  }).sort(function (a, b) { return b - a; });
  rows.forEach(function (row) {
    if (collection === "spoilage") {
      /* Tab Tồn & hao hụt mỗi hàng là một loại rau có công thức tồn kho:
         xoá hao hụt chỉ đưa kg hỏng/héo về 0, không xoá hàng của loại rau. */
      var dmgCol = columnIndex_(sheet, cfg).damaged;
      sheet.getRange(row, dmgCol).setValue(0);
    } else {
      sheet.deleteRow(row); /* xoá hẳn hàng, các dòng sau dồn lên */
    }
  });
}

function checkToken_(token) {
  var expected = PropertiesService.getScriptProperties().getProperty("APP_TOKEN");
  if (!expected) throw new Error("Chưa đặt APP_TOKEN trong Thuộc tính tập lệnh (Script Properties).");
  if (!token || token !== expected) throw new Error("Token không đúng.");
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheet_(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error("Không thấy tab: " + name);
  return sheet;
}

/* Lấy tab của một collection, tự tạo tab + tiêu đề cho bảng báo giá nếu chưa có,
   và tự thêm cột hạn nợ vào CUỐI tab Công nợ khách / Bán sỉ nếu thiếu
   (không chèn giữa để không phá các cột công thức cũ). */
function getSheetFor_(collection) {
  var cfg = COLLECTIONS[collection];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(cfg.sheet);
  if (!sheet) {
    if (!cfg.createIfMissing) throw new Error("Không thấy tab: " + cfg.sheet);
    sheet = ss.insertSheet(cfg.sheet);
  }
  if (cfg.createIfMissing) {
    if (collection === "quoteItems" && sheet.getLastColumn() > 0) {
      /* Đổi tên cột cũ tại chỗ để dữ liệu giá cũ thành Giá đề nghị/Giá chốt,
         không thêm cột trùng ở cuối làm mất dữ liệu hiển thị. */
      var renameMap = { "Giá nội bộ": "Giá đề nghị", "Giá chốt nội bộ": "Giá chốt" };
      var headRange = sheet.getRange(1, 1, 1, sheet.getLastColumn());
      var headValues = headRange.getValues()[0];
      var renamed = false;
      headValues = headValues.map(function (h) {
        var key = String(h || "").trim();
        if (renameMap[key]) { renamed = true; return renameMap[key]; }
        return h;
      });
      if (renamed) headRange.setValues([headValues]);
    }
    var headers = cfg.columns.map(function (c) { return c[1]; });
    var current = sheet.getLastColumn() > 0
      ? sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getValues()[0]
      : [];
    var missing = headers.some(function (h) { return current.indexOf(h) < 0; });
    if (sheet.getLastRow() === 0 || missing && sheet.getLastRow() <= 1) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
      sheet.setFrozenRows(1);
    } else if (missing) {
      /* Tab đã có dữ liệu mà thiếu cột: thêm cột thiếu vào cuối, không ghi đè. */
      headers.forEach(function (h) {
        if (current.indexOf(h) < 0) {
          sheet.getRange(1, sheet.getLastColumn() + 1).setValue(h).setFontWeight("bold");
          current.push(h);
        }
      });
    }
  }
  if (collection === "customers" || collection === "sales") {
    /* Tự thêm cột hạn nợ vào CUỐI tab nếu thiếu: "Số ngày được nợ" ở
       Công nợ khách, "Số ngày được nợ (đơn này)" ở Bán sỉ (hạn riêng
       từng đơn, để trống là theo hạn chung của khách). */
    var wantHeader = collection === "customers" ? "Số ngày được nợ" : "Số ngày được nợ (đơn này)";
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var headersNow = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || "").trim();
    });
    if (headersNow.indexOf(wantHeader) < 0) {
      sheet.getRange(1, lastCol + 1).setValue(wantHeader).setFontWeight("bold");
    }
  }
  return sheet;
}

/* Vị trí cột (1-based) theo tiêu đề hàng 1; không thấy thì dùng thứ tự khai báo. */
function columnIndex_(sheet, cfg) {
  var lastCol = Math.max(sheet.getLastColumn(), cfg.columns.length);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || "").trim();
  });
  var map = {};
  cfg.columns.forEach(function (col, i) {
    var idx = headers.indexOf(col[1]);
    map[col[0]] = idx >= 0 ? idx + 1 : i + 1;
  });
  return map;
}

function listAll_() {
  var out = {};
  Object.keys(COLLECTIONS).forEach(function (key) {
    out[key] = listCollection_(key);
  });
  return out;
}

function listCollection_(key) {
  var cfg = COLLECTIONS[key];
  var sheet = getSheetFor_(key);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var colIdx = columnIndex_(sheet, cfg);
  var width = Math.max(sheet.getLastColumn(), cfg.columns.length);
  var values = sheet.getRange(2, 1, lastRow - 1, width).getValues();
  var rows = [];
  values.forEach(function (cells, i) {
    var record = { id: key + ":" + (i + 2), sheetRow: i + 2 };
    var hasData = false;
    cfg.columns.forEach(function (col) {
      var raw = cells[colIdx[col[0]] - 1];
      var val = readCell_(raw, col[2]);
      record[col[0]] = val;
      if (val !== "" && val !== 0 && val !== null) hasData = true;
    });
    /* Bỏ hàng trống và hàng công thức sẵn (ví dụ Lãi lỗ có sẵn công thức nhiều hàng):
       chỉ lấy hàng có dữ liệu nhập thật ở cột đầu tiên. */
    var firstVal = record[cfg.columns[0][0]];
    if (hasData && firstVal !== "" && firstVal !== 0) rows.push(record);
  });
  return rows;
}

function readCell_(raw, type) {
  if (raw === "" || raw === null || raw === undefined) return type === "num" ? 0 : "";
  if (type === "date") {
    if (Object.prototype.toString.call(raw) === "[object Date]") {
      return Utilities.formatDate(raw, TZ, "yyyy-MM-dd");
    }
    var s = String(raw).trim();
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return m[3] + "-" + pad_(m[2]) + "-" + pad_(m[1]);
    return s.slice(0, 10);
  }
  if (type === "num" || type === "numOrBlank") {
    if (type === "numOrBlank" && (raw === "" || raw === null || raw === undefined)) return "";
    var n = Number(raw);
    return isFinite(n) ? n : (type === "numOrBlank" ? "" : 0);
  }
  return String(raw);
}

function pad_(v) { return ("0" + v).slice(-2); }
function num_(v) { var n = Number(v); return isFinite(n) ? n : 0; }

/* Bổ sung các cột tính sẵn trước khi ghi, để Sheet xem trực tiếp cũng đúng số. */
function enrich_(collection, record) {
  var r = {};
  Object.keys(record).forEach(function (k) { r[k] = record[k]; });
  if (collection === "quotes") {
    r.diff = num_(r.price) - num_(r.prevPrice);
    r.diffPct = num_(r.prevPrice) ? Math.round(r.diff / num_(r.prevPrice) * 1000) / 10 : 0;
    r.trend = r.diff > 0 ? "Tăng" : r.diff < 0 ? "Giảm" : "Không đổi";
  } else if (collection === "purchases") {
    r.total = num_(r.kgReal) * num_(r.price);
    r.debt = r.total - num_(r.paid);
  } else if (collection === "sales") {
    r.goods = num_(r.kgReal) * num_(r.price);
    r.total = r.goods + num_(r.shipFee); /* bao bì vựa chịu KHÔNG trừ vào tiền khách trả, tính vào lãi lỗ */
    r.debt = r.total - num_(r.paid);
    if (r.warning === undefined) r.warning = "";
  } else if (collection === "dayCosts") {
    r.staffTotal = num_(r.staffCount) * num_(r.staffWage);
    /* Bao bì ghi trên từng đơn bán trong ngày tự cộng vào chi phí bao bì,
       cộng thêm bao bì khác nhập tay ở chi phí ngày (packCost). */
    var packFromSales = sumByDate_("sales", r.date, "packFee");
    r.totalCost = packFromSales + num_(r.packCost) + num_(r.shipCost) + r.staffTotal + num_(r.otherCost);
    r.revenue = sumByDate_("sales", r.date, "total");
    r.importCost = sumByDate_("purchases", r.date, "total");
    r.profit = r.revenue - r.importCost - r.totalCost;
  }
  return r;
}

function sumByDate_(collection, date, field) {
  return listCollection_(collection).reduce(function (sum, row) {
    return row.date === date ? sum + num_(row[field]) : sum;
  }, 0);
}

function writeValue_(value, type) {
  if (type === "date") {
    var m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return value || "";
  }
  if (type === "numOrBlank") {
    if (value === "" || value === null || value === undefined) return "";
    return num_(value);
  }
  if (type === "num") return num_(value);
  return value === undefined || value === null ? "" : String(value);
}

function appendRecords_(sheet, cfg, collection, records) {
  if (!records || !records.length) return;
  var colIdx = columnIndex_(sheet, cfg);
  var width = Math.max(sheet.getLastColumn(), cfg.columns.length);
  var rows = records.map(function (record) {
    var r = enrich_(collection, record);
    var row = [];
    for (var i = 0; i < width; i++) row.push("");
    cfg.columns.forEach(function (col) {
      row[colIdx[col[0]] - 1] = writeValue_(r[col[0]], col[2]);
    });
    return row;
  });
  /* Ghi cả loạt một lần (bảng giá 146 mặt hàng không gửi/ghi từng dòng).
     appendRow cho dòng đầu để Sheet tự tìm vùng dữ liệu, phần còn lại ghi nối tiếp. */
  sheet.appendRow(rows[0]);
  if (rows.length > 1) {
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rows.length - 1, width).setValues(rows.slice(1));
  }
}

function writeRecord_(sheet, cfg, collection, record, rowNum) {
  var r = enrich_(collection, record);
  var colIdx = columnIndex_(sheet, cfg);
  if (cfg.partial) {
    /* Chỉ ghi các cột được khai báo, giữ nguyên công thức ở cột còn lại. */
    cfg.columns.forEach(function (col) {
      sheet.getRange(rowNum, colIdx[col[0]]).setValue(writeValue_(r[col[0]], col[2]));
    });
    return;
  }
  var width = Math.max(sheet.getLastColumn(), cfg.columns.length);
  var existing = sheet.getRange(rowNum, 1, 1, width).getValues()[0];
  cfg.columns.forEach(function (col) {
    existing[colIdx[col[0]] - 1] = writeValue_(r[col[0]], col[2]);
  });
  sheet.getRange(rowNum, 1, 1, width).setValues([existing]);
}

/* Trước khi xoá, kiểm tra dòng trong Sheet còn đúng là bản ghi web đang giữ,
   tránh xoá nhầm khi dữ liệu đã bị dồn hàng bởi thao tác khác. */
function verifyRowIdentity_(sheet, cfg, record, rowNum) {
  var colIdx = columnIndex_(sheet, cfg);
  var identityKeys = ["bookId", "customer", "name", "product"];
  for (var i = 0; i < identityKeys.length; i++) {
    var key = identityKeys[i];
    var col = cfg.columns.filter(function (c) { return c[0] === key; })[0];
    if (!col || !record[key]) continue;
    var cell = sheet.getRange(rowNum, colIdx[key]).getValue();
    if (String(cell).trim() !== String(record[key]).trim()) {
      throw new Error("Dữ liệu đã thay đổi, hãy tải lại trang rồi xoá lại.");
    }
    return;
  }
}
