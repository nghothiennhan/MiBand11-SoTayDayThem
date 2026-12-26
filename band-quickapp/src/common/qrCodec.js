// Pure JS QR payload codec (ST1 single / STB1 batch)
// 100% pure ASCII output (Base64URL UTF-8 for class names) -> immune to UTF-8/Latin-1 mojibake
// on Mi Band 11 LVGL QR renderer and safe inside URL query strings without double-encoding!

import {
  DEFAULT_CLASSES,
  statusCode,
  statusFromCode,
  normalizeNoteCode,
  clampExtraMin,
  createLessonRecord,
  pad2
} from './tutorCore.js'

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const MAX_BATCH_QR_ITEMS = 3
export const MAX_BATCH_QR_CHARS = 168
export const BARCODE_PREFIX = '88'

export function utf8ToBase64Url(str) {
  const text = String(str || '')
  const bytes = []
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000
        i++
      }
    }
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }

  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const has1 = i + 1 < bytes.length
    const has2 = i + 2 < bytes.length
    const b1 = has1 ? bytes[i + 1] : 0
    const b2 = has2 ? bytes[i + 2] : 0

    out += B64_CHARS[b0 >> 2]
    out += B64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)]
    if (has1) out += B64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)]
    if (has2) out += B64_CHARS[b2 & 0x3f]
  }
  return out
}

export function base64UrlToUtf8(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9\-_]/g, '')
  if (!clean) return ''
  const bytes = []
  let i = 0
  while (i < clean.length) {
    const c0 = B64_CHARS.indexOf(clean[i++])
    const c1 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1
    const c2 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1
    const c3 = i < clean.length ? B64_CHARS.indexOf(clean[i++]) : -1
    if (c0 < 0 || c1 < 0) break
    bytes.push((c0 << 2) | (c1 >> 4))
    if (c2 >= 0) bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2))
    if (c3 >= 0) bytes.push(((c2 & 0x03) << 6) | c3)
  }

  let out = ''
  let j = 0
  while (j < bytes.length) {
    const b0 = bytes[j++]
    if (b0 < 0x80) {
      out += String.fromCharCode(b0)
    } else if ((b0 & 0xe0) === 0xc0 && j < bytes.length) {
      const b1 = bytes[j++]
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f))
    } else if ((b0 & 0xf0) === 0xe0 && j + 1 < bytes.length) {
      const b1 = bytes[j++]
      const b2 = bytes[j++]
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f))
    } else if ((b0 & 0xf8) === 0xf0 && j + 2 < bytes.length) {
      const b1 = bytes[j++]
      const b2 = bytes[j++]
      const b3 = bytes[j++]
      const cp = (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
    }
  }
  return out
}

export function encodeRecordBody(rec) {
  const id = String(rec.id || '').replace(/[^A-Za-z0-9_-]/g, '')
  const classId = String(rec.classId || 'KHAC').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12)
  const startTs = Math.max(0, Math.floor(Number(rec.startTs || 0)))
  const startTs36 = startTs.toString(36)
  const baseMin = Math.max(0, Math.round(Number(rec.baseMin || 90)))
  const actualMin = Math.max(0, Math.round(Number(rec.actualMin || 0)))
  const extraMin = clampExtraMin(rec.extraMin || 0)
  const stCode = statusCode(rec.status)
  const nCode = normalizeNoteCode(rec.noteCode || 0)
  const nameB64 = utf8ToBase64Url(String(rec.className || '').slice(0, 28))
  return `${id}~${classId}~${startTs36}~${baseMin}~${actualMin}~${extraMin}~${stCode}~${nCode}~${nameB64}`
}

export function encodeSingleQr(rec) {
  return `ST1~${encodeRecordBody(rec)}`
}

export function encodeBatchQr(records) {
  const list = Array.isArray(records) ? records.filter(Boolean) : []
  if (list.length === 0) return ''
  if (list.length === 1) return encodeSingleQr(list[0])
  const bodies = list.map(r => encodeRecordBody(r))
  return `STB1!${bodies.join('!')}`
}

export function chunkRecordsForQr(records, maxItems, maxChars) {
  const limitItems = maxItems || MAX_BATCH_QR_ITEMS
  const limitChars = maxChars || MAX_BATCH_QR_CHARS
  const list = Array.isArray(records) ? records.filter(Boolean) : []
  if (list.length === 0) return []

  const pages = []
  let current = []

  for (let i = 0; i < list.length; i++) {
    const candidate = current.concat([list[i]])
    const encoded = encodeBatchQr(candidate)
    if (current.length > 0 && (candidate.length > limitItems || encoded.length > limitChars)) {
      pages.push(current)
      current = [list[i]]
    } else {
      current = candidate
    }
  }
  if (current.length > 0) {
    pages.push(current)
  }
  return pages
}

export function buildQrContent(records, mode, baseUrl) {
  const payload = encodeBatchQr(records)
  if (!payload) return ''
  const trimmedUrl = String(baseUrl || '').trim()
  if (mode === 'url' && trimmedUrl) {
    const sep = trimmedUrl.indexOf('?') >= 0 ? '&' : '?'
    return `${trimmedUrl}${sep}p=${payload}`
  }
  return payload
}

export function decodeRecordBody(body) {
  const parts = String(body || '').split('~')
  if (parts.length < 8) return null
  const id = parts[0]
  const classId = parts[1] || 'KHAC'
  const startTs = parseInt(parts[2], 36)
  if (!id || isNaN(startTs) || startTs <= 0) return null
  const baseMin = parseInt(parts[3], 10)
  const actualMin = parseInt(parts[4], 10)
  const extraMin = parseInt(parts[5], 10)
  const status = statusFromCode(parts[6])
  const noteCode = normalizeNoteCode(parseInt(parts[7], 10))
  const className = parts[8] ? base64UrlToUtf8(parts[8]) : classId

  return createLessonRecord({
    id,
    classId,
    className: className || classId,
    startTs,
    endTs: status === 'absent' ? startTs : startTs + Math.max(0, isNaN(actualMin) ? baseMin : actualMin) * 60,
    baseMin: isNaN(baseMin) ? 90 : baseMin,
    actualMin: isNaN(actualMin) ? 0 : actualMin,
    extraMin: isNaN(extraMin) ? 0 : extraMin,
    status,
    noteCode,
    synced: 0
  })
}

export function encodeBarcode18(rec) {
  const startTs = Math.max(0, Math.floor(Number(rec.startTs || 0)))
  const d = new Date(startTs * 1000)
  const yy = pad2(d.getFullYear() % 100)
  const mm = pad2(d.getMonth() + 1)
  const dd = pad2(d.getDate())
  const hh = pad2(d.getHours())
  const mi = pad2(d.getMinutes())
  const extraShifted = Math.max(0, Math.min(999, clampExtraMin(rec.extraMin || 0) + 100))
  const eee = ('000' + String(extraShifted)).slice(-3)
  const n = String(normalizeNoteCode(rec.noteCode || 0))
  const actual5 = Math.max(0, Math.min(99, Math.round(Number(rec.actualMin || rec.baseMin || 120) / 5)))
  const aa = pad2(actual5)
  // 18 pure digits (<= 20 bytes limit of Xiaomi Vela <barcode>, packs into 9 Code-128C digit pairs!)
  return `${BARCODE_PREFIX}${yy}${mm}${dd}${hh}${mi}${eee}${n}${aa}`
}

export function decodeBarcode18(rawInput, defaultClass) {
  const raw = String(rawInput || '').trim()
  if (!/^88\d{16}$/.test(raw)) return null
  const yy = parseInt(raw.slice(2, 4), 10)
  const mo = parseInt(raw.slice(4, 6), 10)
  const dd = parseInt(raw.slice(6, 8), 10)
  const hh = parseInt(raw.slice(8, 10), 10)
  const mi = parseInt(raw.slice(10, 12), 10)
  const eee = parseInt(raw.slice(12, 15), 10)
  const noteCode = normalizeNoteCode(parseInt(raw.slice(15, 16), 10))
  const aa = parseInt(raw.slice(16, 18), 10)
  if (mo < 1 || mo > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59) return null

  const dt = new Date(2000 + yy, mo - 1, dd, hh, mi, 0, 0)
  const startTs = Math.floor(dt.getTime() / 1000)
  const cls = defaultClass || DEFAULT_CLASSES[0]
  const baseMin = Number(cls.durationMin || 120)
  const extraMin = clampExtraMin(eee - 100)
  const actualMin = Math.max(5, aa * 5)
  const id = `bc_${raw.slice(2, 12)}`

  return createLessonRecord({
    id,
    classId: cls.id,
    className: cls.name,
    startTs,
    endTs: startTs + actualMin * 60,
    baseMin,
    actualMin,
    extraMin,
    status: 'normal',
    noteCode,
    synced: 0
  })
}

export function decodeQrContent(rawInput) {
  let raw = String(rawInput || '').trim()
  if (!raw) return []

  if (/^88\d{16}$/.test(raw)) {
    const rec = decodeBarcode18(raw)
    return rec ? [rec] : []
  }

  // Extract ?p=... if scanned from QR Link mode
  if (raw.indexOf('http://') === 0 || raw.indexOf('https://') === 0) {
    const match = raw.match(/[?&]p=([^&#]+)/)
    if (match && match[1]) {
      try {
        raw = decodeURIComponent(match[1])
      } catch (e) {
        raw = match[1]
      }
    }
  }

  if (raw.indexOf('ST1~') === 0) {
    const rec = decodeRecordBody(raw.slice(4))
    return rec ? [rec] : []
  }

  if (raw.indexOf('STB1!') === 0) {
    const items = raw.slice(5).split('!')
    const out = []
    for (let i = 0; i < items.length; i++) {
      const rec = decodeRecordBody(items[i])
      if (rec) out.push(rec)
    }
    return out
  }

  return []
}
