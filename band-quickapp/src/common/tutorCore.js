// Pure JS domain logic for Sổ Tay Dạy Thêm (zero @system.* imports for full Node.js unit testing).

import { DEFAULT_CLASSES } from './appConfig.js'

export const CLASSES_STORAGE_KEY = 'sotay_classes_v3'
export const RECORDS_STORAGE_KEY = 'sotay_records_v1'
export const ACTIVE_SESSION_KEY = 'sotay_active_v1'
export const MAX_RECORDS = 100
export const MIN_EXTRA_MIN = -60
export const MAX_EXTRA_MIN = 180

export const NOTE_TAGS = [
  { code: 0, short: 'Không', label: '' },
  { code: 1, short: 'Dạy lố', label: 'Dạy lố giờ' },
  { code: 2, short: 'Bù giờ', label: 'Bù giờ buổi trước' },
  { code: 3, short: 'Ôn thi', label: 'Ôn thi / Kiểm tra' },
  { code: 4, short: 'Chữa bài', label: 'Chữa bài tập thêm' },
  { code: 5, short: 'HS muộn', label: 'HS đến muộn / dạy bù' },
  { code: 6, short: 'Phụ đạo', label: 'Phụ đạo thêm' }
]

export { DEFAULT_CLASSES }

export function normalizeStatus(status) {
  const s = String(status || 'normal').toLowerCase().trim()
  if (s === 'makeup' || s === 'bu' || s === 'm' || s === 'dạy bù') return 'makeup'
  if (s === 'absent' || s === 'nghi' || s === 'a' || s === 'nghỉ') return 'absent'
  return 'normal'
}

export function statusCode(status) {
  const s = normalizeStatus(status)
  if (s === 'makeup') return 'M'
  if (s === 'absent') return 'A'
  return 'N'
}

export function statusFromCode(code) {
  const c = String(code || 'N').toUpperCase().trim()
  if (c === 'M') return 'makeup'
  if (c === 'A') return 'absent'
  return 'normal'
}

export function statusLabel(status) {
  const s = normalizeStatus(status)
  if (s === 'makeup') return 'Dạy bù'
  if (s === 'absent') return 'Nghỉ'
  return 'Bình thường'
}

export function statusShortLabel(status) {
  const s = normalizeStatus(status)
  if (s === 'makeup') return 'Bù'
  if (s === 'absent') return 'Nghỉ'
  return 'Đủ'
}

export function normalizeNoteCode(code) {
  const n = Math.floor(Number(code))
  if (isNaN(n) || n < 0 || n >= NOTE_TAGS.length) return 0
  return n
}

export function getNoteTag(code) {
  const idx = normalizeNoteCode(code)
  return NOTE_TAGS[idx] || NOTE_TAGS[0]
}

export function nextNoteCode(currentCode) {
  const idx = normalizeNoteCode(currentCode)
  return (idx + 1) % NOTE_TAGS.length
}

export function clampExtraMin(val) {
  const n = Math.round(Number(val || 0))
  if (isNaN(n)) return 0
  if (n < MIN_EXTRA_MIN) return MIN_EXTRA_MIN
  if (n > MAX_EXTRA_MIN) return MAX_EXTRA_MIN
  return n
}

export function formatExtraMin(extraMin) {
  const n = clampExtraMin(extraMin)
  if (n > 0) return `+${n}p`
  if (n < 0) return `${n}p`
  return '0p'
}

export function normalizeClassItem(raw, fallbackIdx) {
  if (!raw || typeof raw !== 'object') return null
  const hasExplicitId = raw.id !== undefined && raw.id !== null
  const idRaw = hasExplicitId
    ? String(raw.id).trim()
    : (fallbackIdx !== undefined ? `L${fallbackIdx + 1}` : '')
  const id = idRaw.replace(/[~!]/g, '').slice(0, 16)
  const name = String(raw.name !== undefined ? raw.name : (raw.n || '')).trim().slice(0, 32)
  if (!id || !name) return null
  const schedule = String(raw.schedule !== undefined ? raw.schedule : (raw.s || '')).trim()
  const durRaw = Number(raw.durationMin !== undefined ? raw.durationMin : (raw.d || 90))
  const durationMin = !isNaN(durRaw) && durRaw >= 15 && durRaw <= 480 ? Math.round(durRaw) : 90
  const accent = String(raw.accent || '#10b981')
  return { id, name, schedule, durationMin, accent }
}

export function normalizeClassList(list) {
  const arr = Array.isArray(list) ? list : []
  const out = []
  const seen = {}
  for (let i = 0; i < arr.length; i++) {
    const item = normalizeClassItem(arr[i], i)
    if (item && !seen[item.id]) {
      seen[item.id] = true
      out.push(item)
    }
  }
  return out
}

export function generateRecordId(startTs, randomSeed) {
  const ts = Math.max(0, Math.floor(Number(startTs || Date.now() / 1000)))
  const ts36 = ts.toString(36)
  const rand = randomSeed !== undefined
    ? Math.abs(Math.floor(Number(randomSeed))) % 46656
    : Math.floor(Math.random() * 46656)
  const suffix = ('000' + rand.toString(36)).slice(-3)
  return `${ts36}${suffix}`
}

export function createLessonRecord(opts) {
  const nowSec = Math.floor(Date.now() / 1000)
  const startTs = Math.max(0, Math.floor(Number(opts.startTs || nowSec)))
  const endTs = Math.max(startTs, Math.floor(Number(opts.endTs || nowSec)))
  const status = normalizeStatus(opts.status)
  const baseRaw = Number(opts.baseMin !== undefined ? opts.baseMin : (opts.durationMin || 90))
  const baseMin = !isNaN(baseRaw) && baseRaw >= 15 && baseRaw <= 480 ? Math.round(baseRaw) : 90
  const extraMin = status === 'absent' ? 0 : clampExtraMin(opts.extraMin || 0)

  let actualMin = Number(opts.actualMin)
  if (status === 'absent') {
    actualMin = 0
  } else if (isNaN(actualMin) || actualMin <= 0) {
    const measured = Math.round((endTs - startTs) / 60)
    actualMin = measured > 0 ? measured : Math.max(1, baseMin + extraMin)
  } else {
    actualMin = Math.round(actualMin)
  }

  const totalMin = status === 'absent' ? 0 : Math.max(0, baseMin + extraMin)
  const noteCode = normalizeNoteCode(opts.noteCode !== undefined ? opts.noteCode : (extraMin > 0 ? 1 : 0))
  const id = String(opts.id || generateRecordId(startTs, opts.randomSeed)).replace(/[~!]/g, '')

  return {
    id,
    classId: String(opts.classId || 'KHAC').replace(/[~!]/g, ''),
    className: String(opts.className || 'Lớp dạy thêm').trim(),
    startTs,
    endTs: status === 'absent' ? startTs : Math.max(endTs, startTs + actualMin * 60),
    baseMin,
    actualMin,
    extraMin,
    totalMin,
    status,
    noteCode,
    synced: opts.synced ? 1 : 0
  }
}

export function updateRecordFields(rec, patch) {
  if (!rec) return null
  const status = patch.status !== undefined ? normalizeStatus(patch.status) : normalizeStatus(rec.status)
  const baseMin = patch.baseMin !== undefined ? Math.max(15, Math.round(Number(patch.baseMin))) : Number(rec.baseMin || 90)
  const extraMin = status === 'absent'
    ? 0
    : clampExtraMin(patch.extraMin !== undefined ? patch.extraMin : rec.extraMin)
  const actualMin = status === 'absent'
    ? 0
    : (patch.actualMin !== undefined ? Math.max(0, Math.round(Number(patch.actualMin))) : Number(rec.actualMin || baseMin))
  const totalMin = status === 'absent' ? 0 : Math.max(0, baseMin + extraMin)
  const noteCode = patch.noteCode !== undefined ? normalizeNoteCode(patch.noteCode) : normalizeNoteCode(rec.noteCode)
  const synced = patch.synced !== undefined ? (patch.synced ? 1 : 0) : (rec.synced ? 1 : 0)

  return {
    id: rec.id,
    classId: rec.classId,
    className: rec.className,
    startTs: rec.startTs,
    endTs: rec.endTs,
    baseMin,
    actualMin,
    extraMin,
    totalMin,
    status,
    noteCode,
    synced
  }
}

export function sortRecordsNewestFirst(records) {
  const arr = Array.isArray(records) ? records.slice() : []
  arr.sort((a, b) => {
    const diff = Number(b.startTs || 0) - Number(a.startTs || 0)
    if (diff !== 0) return diff
    return String(a.id || '') < String(b.id || '') ? 1 : -1
  })
  return arr
}

export function upsertRecord(records, rec) {
  if (!rec || !rec.id) return sortRecordsNewestFirst(records)
  const arr = Array.isArray(records) ? records.slice() : []
  let replaced = false
  for (let i = 0; i < arr.length; i++) {
    if (arr[i].id === rec.id) {
      arr[i] = rec
      replaced = true
      break
    }
  }
  if (!replaced) {
    arr.push(rec)
  }
  const sorted = sortRecordsNewestFirst(arr)
  if (sorted.length <= MAX_RECORDS) {
    return sorted
  }
  // Keep unsynced records first so nothing is lost before QR scan
  const unsynced = []
  const synced = []
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].synced) {
      synced.push(sorted[i])
    } else {
      unsynced.push(sorted[i])
    }
  }
  const keepSynced = synced.slice(0, Math.max(0, MAX_RECORDS - unsynced.length))
  return sortRecordsNewestFirst(unsynced.concat(keepSynced))
}

export function deleteRecordById(records, id) {
  const target = String(id || '')
  const arr = Array.isArray(records) ? records : []
  return arr.filter(r => String(r.id) !== target)
}

export function markRecordsSynced(records, ids, syncedVal) {
  const flag = syncedVal === undefined ? 1 : (syncedVal ? 1 : 0)
  const idSet = {}
  const idList = Array.isArray(ids) ? ids : []
  for (let i = 0; i < idList.length; i++) {
    idSet[String(idList[i])] = true
  }
  const arr = Array.isArray(records) ? records : []
  return arr.map(item => {
    if (idSet[String(item.id)]) {
      return updateRecordFields(item, { synced: flag })
    }
    return item
  })
}

export function getPendingRecords(records) {
  const arr = Array.isArray(records) ? records : []
  const pending = arr.filter(r => !r.synced)
  pending.sort((a, b) => Number(a.startTs || 0) - Number(b.startTs || 0))
  return pending
}

export function pad2(n) {
  const v = Math.floor(Math.abs(Number(n || 0)))
  return v < 10 ? `0${v}` : `${v}`
}

export function formatClock(tsSec) {
  if (!tsSec) return '--:--'
  const d = new Date(Number(tsSec) * 1000)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function formatDateShort(tsSec) {
  if (!tsSec) return '--/--'
  const d = new Date(Number(tsSec) * 1000)
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`
}

export function formatDateFull(tsSec) {
  if (!tsSec) return '--/--/----'
  const d = new Date(Number(tsSec) * 1000)
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

export function formatElapsed(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds || 0)))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`
}

export function suggestOvertimeMinutes(elapsedSec, baseMin) {
  const baseSec = Math.max(0, Number(baseMin || 90)) * 60
  const overSec = Math.max(0, Math.floor(Number(elapsedSec || 0)) - baseSec)
  const rawMin = Math.floor(overSec / 60)
  if (rawMin < 3) return 0
  // Round to nearest 5 minutes (minimum +5p once >= 3 minutes overtime)
  const rounded = Math.max(5, Math.round(rawMin / 5) * 5)
  return clampExtraMin(rounded)
}

export function computeMonthlyStats(records, nowSec) {
  const ref = new Date(Number(nowSec || Math.floor(Date.now() / 1000)) * 1000)
  const y = ref.getFullYear()
  const m = ref.getMonth()
  const arr = Array.isArray(records) ? records : []
  let monthTaught = 0
  let monthAbsent = 0
  let monthExtraMin = 0
  let monthTotalMin = 0
  let pendingCount = 0
  const byClass = {}

  for (let i = 0; i < arr.length; i++) {
    const r = arr[i]
    if (!r.synced) pendingCount++
    const d = new Date(Number(r.startTs || 0) * 1000)
    if (d.getFullYear() === y && d.getMonth() === m) {
      if (normalizeStatus(r.status) === 'absent') {
        monthAbsent++
      } else {
        monthTaught++
        monthExtraMin += clampExtraMin(r.extraMin || 0)
        monthTotalMin += Number(r.totalMin || r.baseMin || 0)
        const cid = String(r.classId || '')
        byClass[cid] = (byClass[cid] || 0) + 1
      }
    }
  }
  return {
    totalRecords: arr.length,
    monthTaught,
    monthAbsent,
    monthExtraMin,
    monthTotalMin,
    pendingCount,
    byClass
  }
}

export function classifyScreenMode(info) {
  if (!info || typeof info !== 'object') return 'pill'
  const shape = String(info.screenShape || '').toLowerCase()
  if (shape === 'circle' || shape === 'round') return 'circle'
  const w = Number(info.windowWidth || info.screenWidth || 0)
  const h = Number(info.windowHeight || info.screenHeight || 0)
  if (w > 0 && h > 0) {
    const aspect = h / w
    if (aspect < 1.15) return 'circle'
    if (aspect < 1.7) return 'rect'
  }
  return 'pill'
}
