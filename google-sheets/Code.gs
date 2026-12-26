/**
 * Sổ Tay Dạy Thêm — Google Apps Script đồng bộ Mã vạch Code-128 & QR từ Xiaomi Smart Band 11 (v1.5)
 *
 * Hỗ trợ CẢ 2 CÁCH quét:
 * 1. Quét Mã vạch Code-128 (18 chữ số 88...) hoặc mã QR bằng Web Scanner → gửi JSON qua doPost().
 * 2. Quét trực tiếp bằng Camera mặc định của iPhone/Android (chế độ link ?p=88... hoặc ?p=STB1!...)
 *    → doGet() tự động giải mã, ghi ngay vào Google Sheet và hiện trang xác nhận + ô thêm ghi chú!
 */

const SECRET_TOKEN = ''; // Để trống nếu không đặt mật khẩu; nếu đặt phải khớp với Web Scanner
const TIMEZONE = 'Asia/Ho_Chi_Minh';

const SHEET_LOG = 'SoDayThem';
const SHEET_SUMMARY = 'TongHopThang';
const SHEET_CLASSES = 'DanhMucLop';

const LOG_HEADERS = [
  'Record ID',
  'Tháng',
  'Ngày',
  'Thứ',
  'Mã lớp',
  'Tên lớp',
  'Giờ vào',
  'Giờ ra',
  'Chuẩn (phút)',
  'Thực dạy (phút)',
  'Cộng thêm (phút)',
  'Tổng tính (phút)',
  'Nhãn Band',
  'Ghi chú chi tiết',
  'Học phí CB (VNĐ)',
  'Phụ thu cộng giờ (VNĐ)',
  'Tổng học phí (VNĐ)',
  'Nguồn',
  'Đồng bộ lúc'
];

const CLASS_HEADERS = [
  'Mã lớp',
  'Tên lớp',
  'Thời lượng chuẩn (phút)',
  'Học phí / buổi (VNĐ)',
  'Phụ thu cộng giờ (đ/phút)'
];

const DEFAULT_CLASS_ROWS = [
  ['T8NY', 'Toán 8 - Nhất Ý', 120, 200000, 2000]
];

const NOTE_TAGS = [
  '',
  'Dạy lố giờ',
  'Bù giờ buổi trước',
  'Ôn thi / Kiểm tra',
  'Chữa bài tập thêm',
  'HS đến muộn / dạy bù',
  'Phụ đạo thêm'
];

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const qrPayload = String(params.p || '').trim();

  if (!qrPayload) {
    const logSheet = ensureLogSheet();
    ensureClassSheet();
    ensureSummarySheet();
    return jsonResponse({
      ok: true,
      service: 'Sổ Tay Dạy Thêm — Mi Band 11 QR Sync',
      sheetName: logSheet.getName(),
      rowCount: Math.max(0, logSheet.getLastRow() - 1)
    });
  }

  if (SECRET_TOKEN && String(params.t || '') !== SECRET_TOKEN) {
    return HtmlService.createHtmlOutput(renderDirectResultHtml(false, 'Thiếu hoặc sai mã bí mật (?t=...).', []))
      .setTitle('Lỗi xác thực — Sổ Tay Dạy Thêm')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  const decoded = decodeQrPayload(qrPayload);
  if (decoded.length === 0) {
    return HtmlService.createHtmlOutput(renderDirectResultHtml(false, 'Mã QR không hợp lệ hoặc bị cắt thiếu dữ liệu.', []))
      .setTitle('Lỗi mã QR — Sổ Tay Dạy Thêm')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }

  const result = upsertRecordsLocked(decoded, 'Mi Band 11 QR Link');
  const title = result.ok ? 'Đã đồng bộ — Sổ Tay Dạy Thêm' : 'Lỗi đồng bộ — Sổ Tay Dạy Thêm';
  return HtmlService.createHtmlOutput(renderDirectResultHtml(result.ok, result.message || result.error, result.savedRecords || []))
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (SECRET_TOKEN && String(payload.secret || '') !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: 'Sai mã bí mật (SECRET_TOKEN).' });
    }

    const action = String(payload.action || 'sync_records');

    if (action === 'ping') {
      const logSheet = ensureLogSheet();
      ensureClassSheet();
      ensureSummarySheet();
      return jsonResponse({
        ok: true,
        sheetName: logSheet.getName(),
        rowCount: Math.max(0, logSheet.getLastRow() - 1),
        message: 'Kết nối Google Sheets thành công!'
      });
    }

    if (action === 'update_note') {
      const updated = updateDetailNoteLocked(payload.id, payload.detailNote, payload.extraMin);
      return jsonResponse(updated);
    }

    const incoming = Array.isArray(payload.records) ? payload.records : [];
    const result = upsertRecordsLocked(incoming, 'Mi Band 11 QR');
    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
}

function saveDetailNoteFromWeb(recordId, detailNote, extraMinStr) {
  const extraParsed = extraMinStr !== '' && extraMinStr !== null && extraMinStr !== undefined
    ? Number(extraMinStr)
    : null;
  return updateDetailNoteLocked(recordId, detailNote, isNaN(extraParsed) ? null : extraParsed);
}

function upsertRecordsLocked(incoming, defaultSource) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(12000);

    const logSheet = ensureLogSheet();
    const classMap = readClassCatalogMap();
    ensureSummarySheet();

    const list = Array.isArray(incoming) ? incoming : [];
    if (list.length === 0) {
      return { ok: true, inserted: 0, updated: 0, duplicates: 0, savedRecords: [], message: 'Không có buổi học nào.' };
    }

    const lastRow = logSheet.getLastRow();
    const existingRowById = {};
    if (lastRow >= 2) {
      const idValues = logSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < idValues.length; i++) {
        const rid = String(idValues[i][0] || '').trim();
        if (rid) existingRowById[rid] = i + 2;
      }
    }

    const nowFormatted = Utilities.formatDate(new Date(), TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
    let inserted = 0;
    let updated = 0;
    let duplicates = 0;
    const rowsToAppend = [];
    const savedRecords = [];

    for (let i = 0; i < list.length; i++) {
      const r = normalizeIncomingRecord(list[i], classMap, defaultSource);
      if (!r || !r.id) continue;

      const rowValues = [
        r.id,
        r.monthKey,
        r.date,
        r.weekday,
        r.classId,
        r.className,
        r.startTime,
        r.endTime,
        r.baseMin,
        r.actualMin,
        r.extraMin,
        r.totalMin,
        r.bandNote,
        r.detailNote,
        r.baseFee,
        r.extraFee,
        r.totalFee,
        r.source,
        nowFormatted
      ];

      savedRecords.push(r);

      if (existingRowById[r.id] && existingRowById[r.id] > 0) {
        const rowNum = existingRowById[r.id];
        const cur = logSheet.getRange(rowNum, 1, 1, LOG_HEADERS.length).getValues()[0];
        if (!rowValues[13] && cur[13]) {
          rowValues[13] = String(cur[13]);
        }
        const changed =
          Number(cur[10]) !== Number(rowValues[10]) ||
          Number(cur[11]) !== Number(rowValues[11]) ||
          String(cur[12]) !== String(rowValues[12]) ||
          String(cur[13]) !== String(rowValues[13]) ||
          Number(cur[16]) !== Number(rowValues[16]);

        if (changed) {
          logSheet.getRange(rowNum, 1, 1, LOG_HEADERS.length).setValues([rowValues]);
          applyRowStyling(logSheet, rowNum, r.extraMin);
          updated++;
        } else {
          duplicates++;
        }
      } else {
        rowsToAppend.push({ rowValues, extraMin: r.extraMin });
        existingRowById[r.id] = -1;
        inserted++;
      }
    }

    if (rowsToAppend.length > 0) {
      const startRow = logSheet.getLastRow() + 1;
      const values2D = rowsToAppend.map(x => x.rowValues);
      logSheet.getRange(startRow, 1, values2D.length, LOG_HEADERS.length).setValues(values2D);
      logSheet.getRange(startRow, 11, values2D.length, 1).setNumberFormat('+0;-0;0');
      logSheet.getRange(startRow, 15, values2D.length, 3).setNumberFormat('#,##0');
      for (let i = 0; i < rowsToAppend.length; i++) {
        applyRowStyling(logSheet, startRow + i, rowsToAppend[i].extraMin);
      }
    }

    return {
      ok: true,
      inserted,
      updated,
      duplicates,
      savedRecords,
      message: `Thêm mới ${inserted}, cập nhật ${updated}, bỏ qua trùng ${duplicates}.`
    };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function updateDetailNoteLocked(recordId, detailNote, extraMinOpt) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const id = String(recordId || '').trim();
    if (!id) return { ok: false, error: 'Thiếu Record ID.' };

    const logSheet = ensureLogSheet();
    const classMap = readClassCatalogMap();
    const lastRow = logSheet.getLastRow();
    if (lastRow < 2) return { ok: false, error: 'Chưa có dữ liệu.' };

    const ids = logSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || '').trim() === id) {
        const rowNum = i + 2;
        const row = logSheet.getRange(rowNum, 1, 1, LOG_HEADERS.length).getValues()[0];
        row[13] = String(detailNote || '').trim();

        if (extraMinOpt !== null && extraMinOpt !== undefined && !isNaN(Number(extraMinOpt))) {
          const extra = Math.round(Number(extraMinOpt));
          const baseMin = Number(row[8] || 120);
          const cat = classMap[String(row[4] || '').toUpperCase()] || null;
          const baseFee = Number(row[14]) || (cat ? cat.feePerSession : 0);
          const rate = cat ? cat.extraRatePerMin : 0;
          const extraFee = Math.round(extra * rate);
          row[10] = extra;
          row[11] = Math.max(0, baseMin + extra);
          row[15] = extraFee;
          row[16] = Math.max(0, baseFee + extraFee);
        }

        row[18] = Utilities.formatDate(new Date(), TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
        logSheet.getRange(rowNum, 1, 1, LOG_HEADERS.length).setValues([row]);
        applyRowStyling(logSheet, rowNum, Number(row[10]));
        return { ok: true, message: 'Đã lưu cập nhật ghi chú & cộng thêm phút!' };
      }
    }
    return { ok: false, error: 'Không tìm thấy buổi học để cập nhật.' };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function normalizeIncomingRecord(raw, classMap, defaultSource) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  if (!id) return null;

  const classId = String(raw.classId || 'KHAC').trim().toUpperCase();
  const cat = classMap[classId] || null;
  const className = String(raw.className || (cat ? cat.name : classId)).trim();

  const startTs = Number(raw.startTs || 0);
  const startDateObj = startTs > 0 ? new Date(startTs * 1000) : new Date();
  const dateStr = String(raw.date || Utilities.formatDate(startDateObj, TIMEZONE, 'dd/MM/yyyy'));
  const monthKey = extractMonthKey(dateStr, startDateObj);
  const weekday = String(raw.weekday || formatViWeekday(startDateObj));
  const startTime = String(raw.startTime || Utilities.formatDate(startDateObj, TIMEZONE, 'HH:mm'));

  const baseMin = Math.max(0, Math.round(Number(raw.baseMin || (cat ? cat.durationMin : 120))));
  const extraMin = Math.round(Number(raw.extraMin || 0));
  const actualMin = Math.max(0, Math.round(Number(raw.actualMin !== undefined ? raw.actualMin : (baseMin + extraMin))));
  const totalMin = Math.max(0, Math.round(Number(raw.totalMin !== undefined ? raw.totalMin : (baseMin + extraMin))));

  const endTs = Number(raw.endTs || (startTs > 0 ? startTs + actualMin * 60 : 0));
  const endDateObj = endTs > 0 ? new Date(endTs * 1000) : startDateObj;
  const endTime = String(raw.endTime || Utilities.formatDate(endDateObj, TIMEZONE, 'HH:mm'));

  const baseFee = raw.baseFee !== undefined && Number(raw.baseFee) > 0
    ? Number(raw.baseFee)
    : (cat ? cat.feePerSession : 0);
  const extraFee = raw.extraFee !== undefined && raw.baseFee !== undefined
    ? Number(raw.extraFee)
    : Math.round(extraMin * (cat ? cat.extraRatePerMin : 0));
  const totalFee = Math.max(0, raw.totalFee !== undefined && Number(raw.totalFee) > 0
    ? Number(raw.totalFee)
    : (baseFee + extraFee));

  return {
    id,
    monthKey,
    date: dateStr,
    weekday,
    classId,
    className,
    startTime,
    endTime,
    baseMin,
    actualMin,
    extraMin,
    totalMin,
    bandNote: String(raw.bandNote || ''),
    detailNote: String(raw.detailNote || ''),
    baseFee,
    extraFee,
    totalFee,
    source: String(raw.source || defaultSource || 'Mi Band 11 QR')
  };
}

function decodeBarcode18(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!/^88\d{16}$/.test(raw)) return null;
  const yy = parseInt(raw.slice(2, 4), 10);
  const mo = parseInt(raw.slice(4, 6), 10);
  const dd = parseInt(raw.slice(6, 8), 10);
  const hh = parseInt(raw.slice(8, 10), 10);
  const mi = parseInt(raw.slice(10, 12), 10);
  const eee = parseInt(raw.slice(12, 15), 10);
  const noteIdx = Math.max(0, Math.min(NOTE_TAGS.length - 1, parseInt(raw.slice(15, 16), 10) || 0));
  const aa = parseInt(raw.slice(16, 18), 10);
  if (mo < 1 || mo > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59) return null;

  const dt = new Date(2000 + yy, mo - 1, dd, hh, mi, 0, 0);
  const startTs = Math.floor(dt.getTime() / 1000);
  const cls = DEFAULT_CLASS_ROWS[0] || ['T8NY', 'Toán 8 - Nhất Ý', 120, 200000, 2000];
  const baseMin = Number(cls[2] || 120);
  const extraMin = Math.max(-60, Math.min(180, eee - 100));
  const actualMin = Math.max(5, aa * 5);

  return {
    id: 'bc_' + raw.slice(2, 12),
    classId: cls[0],
    className: cls[1],
    startTs: startTs,
    endTs: startTs + actualMin * 60,
    baseMin: baseMin,
    actualMin: actualMin,
    extraMin: extraMin,
    totalMin: Math.max(0, baseMin + extraMin),
    bandNote: NOTE_TAGS[noteIdx] || '',
    detailNote: ''
  };
}

function decodeQrPayload(rawInput) {
  const raw = String(rawInput || '').trim();
  if (/^88\d{16}$/.test(raw)) {
    const rec = decodeBarcode18(raw);
    return rec ? [rec] : [];
  }
  if (raw.indexOf('ST1~') === 0) {
    const rec = decodeRecordBody(raw.slice(4));
    return rec ? [rec] : [];
  }
  if (raw.indexOf('STB1!') === 0) {
    return raw.slice(5).split('!').map(decodeRecordBody).filter(Boolean);
  }
  return [];
}

function decodeRecordBody(body) {
  const parts = String(body || '').split('~');
  if (parts.length < 8) return null;
  const id = parts[0];
  const classId = parts[1] || 'KHAC';
  const startTs = parseInt(parts[2], 36);
  if (!id || isNaN(startTs) || startTs <= 0) return null;

  const baseMin = parseInt(parts[3], 10) || 120;
  const actualMin = isNaN(parseInt(parts[4], 10)) ? baseMin : parseInt(parts[4], 10);
  const extraMin = parseInt(parts[5], 10) || 0;
  const noteIdx = Math.max(0, Math.min(NOTE_TAGS.length - 1, parseInt(parts[7], 10) || 0));
  const className = parts[8] ? base64UrlToUtf8(parts[8]) : classId;

  return {
    id,
    classId,
    className: className || classId,
    startTs,
    endTs: startTs + Math.max(0, actualMin) * 60,
    baseMin,
    actualMin,
    extraMin,
    totalMin: Math.max(0, baseMin + extraMin),
    bandNote: NOTE_TAGS[noteIdx] || '',
    detailNote: ''
  };
}

function base64UrlToUtf8(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9\-_]/g, '');
  if (!clean) return '';
  const bytes = [];
  let i = 0;
  while (i < clean.length) {
    const c0 = B64_CHARS.indexOf(clean[i++]);
    const c1 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1;
    const c2 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1;
    const c3 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1;
    if (c0 < 0 || c1 < 0) break;
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
  }
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

function ensureLogSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_LOG);
  if (!sheet) sheet = ss.insertSheet(SHEET_LOG);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
    const headerRange = sheet.getRange(1, 1, 1, LOG_HEADERS.length);
    headerRange.setBackground('#065f46');
    headerRange.setFontColor('#ffffff');
    headerRange.setFontWeight('bold');
    headerRange.setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 120);
    sheet.setColumnWidth(3, 98);
    sheet.setColumnWidth(6, 150);
    sheet.setColumnWidth(11, 115);
    sheet.setColumnWidth(13, 155);
    sheet.setColumnWidth(14, 220);
    sheet.setColumnWidth(17, 135);
  }
  return sheet;
}

function ensureClassSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CLASSES);
  if (!sheet) sheet = ss.insertSheet(SHEET_CLASSES);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, CLASS_HEADERS.length).setValues([CLASS_HEADERS]);
    const hdr = sheet.getRange(1, 1, 1, CLASS_HEADERS.length);
    hdr.setBackground('#0f766e');
    hdr.setFontColor('#ffffff');
    hdr.setFontWeight('bold');
    sheet.setFrozenRows(1);

    sheet.getRange(2, 1, DEFAULT_CLASS_ROWS.length, CLASS_HEADERS.length).setValues(DEFAULT_CLASS_ROWS);
    sheet.getRange(2, 4, DEFAULT_CLASS_ROWS.length, 2).setNumberFormat('#,##0');
    sheet.setColumnWidth(2, 160);
    sheet.setColumnWidth(4, 145);
    sheet.setColumnWidth(5, 165);
  }
  return sheet;
}

function readClassCatalogMap() {
  const sheet = ensureClassSheet();
  const map = {};
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return map;
  const rows = sheet.getRange(2, 1, lastRow - 1, CLASS_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    const code = String(rows[i][0] || '').trim().toUpperCase();
    if (!code) continue;
    map[code] = {
      id: code,
      name: String(rows[i][1] || code).trim(),
      durationMin: Number(rows[i][2] || 120),
      feePerSession: Number(rows[i][3] || 0),
      extraRatePerMin: Number(rows[i][4] || 0)
    };
  }
  return map;
}

function ensureSummarySheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_SUMMARY);
  if (sheet) return sheet;

  sheet = ss.insertSheet(SHEET_SUMMARY);
  sheet.getRange('A1').setValue('TỔNG HỢP THEO THÁNG & TỪNG LỚP (TỰ ĐỘNG)').setFontWeight('bold').setFontSize(12);
  sheet.getRange('A2').setFormula(
    `=IFERROR(QUERY(${SHEET_LOG}!A2:S, "SELECT B, F, COUNT(A), SUM(K), SUM(L)/60, SUM(Q) WHERE A IS NOT NULL GROUP BY B, F ORDER BY B DESC, F ASC LABEL B 'Tháng', F 'Tên lớp', COUNT(A) 'Số buổi', SUM(K) 'Tổng cộng thêm (p)', SUM(L)/60 'Tổng giờ', SUM(Q) 'Tổng học phí (VNĐ)'", 0), "Chưa có dữ liệu")`
  );

  sheet.getRange('H1').setValue('TỔNG THU NHẬP & PHÚT CỘNG THÊM THEO THÁNG').setFontWeight('bold').setFontSize(12);
  sheet.getRange('H2').setFormula(
    `=IFERROR(QUERY(${SHEET_LOG}!A2:S, "SELECT B, COUNT(A), SUM(K), SUM(L)/60, SUM(Q) WHERE A IS NOT NULL GROUP BY B ORDER BY B DESC LABEL B 'Tháng', COUNT(A) 'Tổng buổi', SUM(K) 'Cộng thêm (p)', SUM(L)/60 'Tổng giờ', SUM(Q) 'Tổng thu nhập (VNĐ)'", 0), "Chưa có dữ liệu")`
  );

  sheet.getRange('D3:D200').setNumberFormat('+0;-0;0');
  sheet.getRange('E3:E200').setNumberFormat('0.0');
  sheet.getRange('F3:F200').setNumberFormat('#,##0');
  sheet.getRange('J3:J200').setNumberFormat('+0;-0;0');
  sheet.getRange('K3:K200').setNumberFormat('0.0');
  sheet.getRange('L3:L200').setNumberFormat('#,##0');
  sheet.setColumnWidth(2, 150);
  sheet.setColumnWidth(6, 150);
  sheet.setColumnWidth(12, 160);
  return sheet;
}

function applyRowStyling(sheet, rowNum, extraMin) {
  const rowRange = sheet.getRange(rowNum, 1, 1, LOG_HEADERS.length);
  if (Number(extraMin || 0) > 0) {
    rowRange.setBackground('#fffbeb');
  } else {
    rowRange.setBackground('#ffffff');
  }
}

function renderDirectResultHtml(ok, message, records) {
  const cards = (records || []).map(function (r) {
    const extraTxt = r.extraMin > 0 ? `+${r.extraMin} phút` : `${r.extraMin} phút`;
    return `
      <div class="card">
        <div class="row"><strong>${escapeHtml(r.className)}</strong><span class="tag">${r.totalMin} phút</span></div>
        <div class="meta">${escapeHtml(r.weekday)}, ${escapeHtml(r.date)} • ${escapeHtml(r.startTime)}–${escapeHtml(r.endTime)}</div>
        <div class="meta">Chuẩn: ${r.baseMin}p • Cộng thêm: <strong style="color:#fbbf24;">${extraTxt}</strong></div>
        ${r.bandNote ? `<div class="meta">Nhãn Band: <strong>${escapeHtml(r.bandNote)}</strong></div>` : ''}
        <div class="meta">Học phí tạm tính: <strong style="color:#34d399;">${Number(r.totalFee || 0).toLocaleString('vi-VN')}đ</strong></div>
        <div class="form">
          <label>Bổ sung ghi chú chi tiết / chỉnh phút cộng thêm:</label>
          <input id="note_${escapeHtml(r.id)}" type="text" placeholder="VD: Dạy thêm 15p giải đề kiểm tra...">
          <input id="extra_${escapeHtml(r.id)}" type="number" step="5" value="${r.extraMin}">
          <button onclick="saveNote('${escapeHtml(r.id)}')">Lưu cập nhật lên Google Sheet</button>
          <div id="msg_${escapeHtml(r.id)}" class="submsg"></div>
        </div>
      </div>`;
  }).join('');

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><style>
    body{margin:0;padding:18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#090d16;color:#f1f5f9;}
    .wrap{max-width:460px;margin:0 auto;}
    .hero{padding:16px;border-radius:16px;background:${ok ? '#064e3b' : '#7f1d1d'};margin-bottom:14px;text-align:center;}
    .hero h2{margin:0 0 6px;font-size:18px;}
    .hero p{margin:0;font-size:13px;opacity:.92;}
    .card{background:#121927;border:1px solid #27344d;border-radius:14px;padding:14px;margin-bottom:12px;}
    .row{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:16px;}
    .tag{font-size:11px;padding:3px 8px;border-radius:8px;background:#1e293b;color:#38bdf8;font-weight:700;}
    .meta{font-size:13px;color:#cbd5e1;margin-bottom:4px;}
    .form{margin-top:10px;padding-top:10px;border-top:1px solid #27344d;}
    label{display:block;font-size:12px;color:#94a3b8;margin-bottom:6px;}
    input{width:100%;box-sizing:border-box;margin-bottom:8px;padding:9px 10px;border-radius:9px;border:1px solid #334155;background:#1e293b;color:#fff;font-size:13px;}
    button{width:100%;padding:10px;border:none;border-radius:10px;background:#10b981;color:#052e16;font-weight:700;font-size:13px;cursor:pointer;}
    .submsg{margin-top:6px;font-size:12px;color:#34d399;font-weight:600;}
  </style></head><body><div class="wrap">
    <div class="hero">
      <h2>${ok ? 'Đã đồng bộ Google Sheet!' : 'Đồng bộ thất bại'}</h2>
      <p>${escapeHtml(message || '')}</p>
    </div>
    ${cards}
  </div><script>
    function saveNote(id){
      var n=document.getElementById('note_'+id).value;
      var ex=document.getElementById('extra_'+id).value;
      var el=document.getElementById('msg_'+id);
      el.textContent='Đang lưu...';
      google.script.run.withSuccessHandler(function(res){
        el.textContent=(res&&res.ok)?res.message:('Lỗi: '+(res&&res.error));
      }).withFailureHandler(function(err){
        el.textContent='Lỗi: '+err;
      }).saveDetailNoteFromWeb(id,n,ex);
    }
  </script></body></html>`;
}

function formatViWeekday(d) {
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const idx = Number(Utilities.formatDate(d, TIMEZONE, 'u')) % 7;
  return days[idx];
}

function extractMonthKey(ddmmyyyy, fallbackDate) {
  const parts = String(ddmmyyyy || '').split('/');
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}`;
  }
  return Utilities.formatDate(fallbackDate || new Date(), TIMEZONE, 'yyyy-MM');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
