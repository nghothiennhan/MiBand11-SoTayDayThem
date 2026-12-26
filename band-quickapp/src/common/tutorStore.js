import storage from '@system.storage'
import {
  CLASSES_STORAGE_KEY,
  RECORDS_STORAGE_KEY,
  ACTIVE_SESSION_KEY,
  DEFAULT_CLASSES,
  normalizeClassList,
  sortRecordsNewestFirst,
  upsertRecord,
  deleteRecordById,
  markRecordsSynced
} from './tutorCore'

export function loadClasses() {
  return new Promise(resolve => {
    storage.get({
      key: CLASSES_STORAGE_KEY,
      default: '',
      success: raw => {
        if (!raw) {
          resolve(DEFAULT_CLASSES.slice())
          return
        }
        try {
          const parsed = JSON.parse(raw)
          const normalized = normalizeClassList(parsed)
          resolve(normalized.length > 0 ? normalized : DEFAULT_CLASSES.slice())
        } catch (e) {
          resolve(DEFAULT_CLASSES.slice())
        }
      },
      fail: () => resolve(DEFAULT_CLASSES.slice())
    })
  })
}

export function loadRecords() {
  return new Promise(resolve => {
    storage.get({
      key: RECORDS_STORAGE_KEY,
      default: '[]',
      success: raw => {
        try {
          const parsed = JSON.parse(raw || '[]')
          resolve(sortRecordsNewestFirst(parsed))
        } catch (e) {
          resolve([])
        }
      },
      fail: () => resolve([])
    })
  })
}

export function saveRecords(list) {
  const sorted = sortRecordsNewestFirst(list)
  return new Promise(resolve => {
    storage.set({
      key: RECORDS_STORAGE_KEY,
      value: JSON.stringify(sorted),
      success: () => resolve(sorted),
      fail: () => resolve(sorted)
    })
  })
}

export function addOrUpdateRecord(rec) {
  return loadRecords().then(existing => {
    const next = upsertRecord(existing, rec)
    return saveRecords(next)
  })
}

export function removeRecord(id) {
  return loadRecords().then(existing => {
    const next = deleteRecordById(existing, id)
    return saveRecords(next)
  })
}

export function setRecordsSynced(ids, syncedVal) {
  return loadRecords().then(existing => {
    const next = markRecordsSynced(existing, ids, syncedVal)
    return saveRecords(next)
  })
}

export function findRecordById(id) {
  const target = String(id || '')
  return loadRecords().then(list => {
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].id) === target) return list[i]
    }
    return null
  })
}

export function loadActiveSession() {
  return new Promise(resolve => {
    storage.get({
      key: ACTIVE_SESSION_KEY,
      default: '',
      success: raw => {
        if (!raw) {
          resolve(null)
          return
        }
        try {
          const parsed = JSON.parse(raw)
          if (parsed && parsed.classId && parsed.startTs) {
            resolve(parsed)
          } else {
            resolve(null)
          }
        } catch (e) {
          resolve(null)
        }
      },
      fail: () => resolve(null)
    })
  })
}

export function saveActiveSession(session) {
  return new Promise(resolve => {
    storage.set({
      key: ACTIVE_SESSION_KEY,
      value: session ? JSON.stringify(session) : '',
      success: () => resolve(session),
      fail: () => resolve(session)
    })
  })
}

export function clearActiveSession() {
  return saveActiveSession(null)
}
