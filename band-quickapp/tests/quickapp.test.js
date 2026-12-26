import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import {
  MAX_RECORDS,
  createLessonRecord,
  updateRecordFields,
  upsertRecord,
  deleteRecordById,
  markRecordsSynced,
  getPendingRecords,
  suggestOvertimeMinutes,
  computeMonthlyStats,
  classifyScreenMode,
  formatExtraMin,
  getNoteTag
} from '../src/common/tutorCore.js'
import {
  utf8ToBase64Url,
  base64UrlToUtf8,
  encodeSingleQr,
  encodeBatchQr,
  encodeBarcode18,
  decodeBarcode18,
  chunkRecordsForQr,
  buildQrContent,
  decodeQrContent,
  MAX_BATCH_QR_CHARS
} from '../src/common/qrCodec.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

test('createLessonRecord computes base, actual, extra, and total minutes accurately', () => {
  const rec = createLessonRecord({
    classId: 'T9A',
    className: 'Toán 9A',
    startTs: 1798369200,
    endTs: 1798375500, // 105 phút
    baseMin: 90,
    extraMin: 15,
    status: 'normal',
    noteCode: 1,
    randomSeed: 42
  })

  assert.equal(rec.baseMin, 90)
  assert.equal(rec.actualMin, 105)
  assert.equal(rec.extraMin, 15)
  assert.equal(rec.totalMin, 105)
  assert.equal(rec.noteCode, 1)
  assert.equal(getNoteTag(rec.noteCode).label, 'Dạy lố giờ')
  assert.equal(formatExtraMin(rec.extraMin), '+15p')

  const absent = createLessonRecord({
    classId: 'T9A',
    className: 'Toán 9A',
    startTs: 1798369200,
    endTs: 1798369200,
    baseMin: 90,
    extraMin: 30,
    status: 'absent'
  })
  assert.equal(absent.actualMin, 0)
  assert.equal(absent.extraMin, 0)
  assert.equal(absent.totalMin, 0)
})

test('suggestOvertimeMinutes rounds overtime to 5-minute steps', () => {
  assert.equal(suggestOvertimeMinutes(90 * 60, 90), 0)
  assert.equal(suggestOvertimeMinutes(92 * 60, 90), 0)
  assert.equal(suggestOvertimeMinutes(93 * 60, 90), 5)
  assert.equal(suggestOvertimeMinutes(104 * 60, 90), 15)
  assert.equal(suggestOvertimeMinutes(122 * 60, 90), 30)
})

test('upsertRecord trims synced history first while preserving unsynced queue', () => {
  let records = []
  for (let i = 0; i < MAX_RECORDS + 10; i++) {
    const rec = createLessonRecord({
      id: `r${i}`,
      classId: 'T12',
      className: 'Toán 12',
      startTs: 1790000000 + i * 600,
      endTs: 1790005400 + i * 600,
      baseMin: 90,
      extraMin: i % 2 === 0 ? 15 : 0,
      synced: i < 4 ? 0 : 1
    })
    records = upsertRecord(records, rec)
  }
  assert.equal(records.length, MAX_RECORDS)
  const pending = getPendingRecords(records)
  assert.equal(pending.length, 4)
  assert.equal(pending[0].id, 'r0')
  assert.equal(pending[3].id, 'r3')

  const afterDel = deleteRecordById(records, 'r0')
  assert.equal(afterDel.length, MAX_RECORDS - 1)
})

test('updateRecordFields, markRecordsSynced, computeMonthlyStats, and classifyScreenMode', () => {
  const dec1 = Math.floor(new Date(2026, 11, 5, 18, 0, 0).getTime() / 1000)
  const dec2 = Math.floor(new Date(2026, 11, 12, 18, 0, 0).getTime() / 1000)
  const r1 = createLessonRecord({
    id: 'rec1',
    classId: 'T9A',
    className: 'Toán 9A',
    startTs: dec1,
    endTs: dec1 + 6300,
    baseMin: 90,
    extraMin: 15,
    status: 'normal',
    noteCode: 1
  })
  const r1Edited = updateRecordFields(r1, { extraMin: 30, noteCode: 2 })
  assert.equal(r1Edited.extraMin, 30)
  assert.equal(r1Edited.totalMin, 120)

  const r2 = createLessonRecord({
    id: 'rec2',
    classId: 'GS1',
    className: 'Gia sư 1-1',
    startTs: dec2,
    endTs: dec2 + 7200,
    baseMin: 120,
    extraMin: -15,
    status: 'makeup',
    noteCode: 0
  })

  const syncedList = markRecordsSynced([r1Edited, r2], ['rec1'], 1)
  const stats = computeMonthlyStats(syncedList, dec2)
  assert.equal(stats.monthTaught, 2)
  assert.equal(stats.monthExtraMin, 15) // +30 - 15
  assert.equal(stats.pendingCount, 1)
  assert.equal(stats.byClass.T9A, 1)

  assert.equal(classifyScreenMode({ windowWidth: 212, windowHeight: 520 }), 'pill')
  assert.equal(classifyScreenMode({ screenShape: 'circle', windowWidth: 466, windowHeight: 466 }), 'circle')
})

test('Base64URL UTF-8 and ST1 single QR round-trip remain pure ASCII and compact', () => {
  const samples = ['Toán 9A', 'Ôn thi ĐH — K2026', 'Gia sư 1-1 (Vũ)', 'Lý & Hóa 11B']
  for (const s of samples) {
    const enc = utf8ToBase64Url(s)
    assert.match(enc, /^[A-Za-z0-9\-_]+$/, `Not pure Base64URL ASCII: ${enc}`)
    assert.equal(base64UrlToUtf8(enc), s)
  }

  const rec = createLessonRecord({
    id: 's6m5g0k9z',
    classId: 'OTD',
    className: 'Ôn thi ĐH',
    startTs: 1798369200,
    endTs: 1798377300,
    baseMin: 120,
    actualMin: 135,
    extraMin: 15,
    status: 'makeup',
    noteCode: 3
  })

  const qr = encodeSingleQr(rec)
  assert.match(qr, /^ST1~[A-Za-z0-9~_\-]+$/, `QR must be pure ASCII: ${qr}`)
  assert.ok(qr.length <= 75, `Single QR too long for 212px screen: ${qr.length}`)

  const decoded = decodeQrContent(qr)
  assert.equal(decoded.length, 1)
  assert.equal(decoded[0].id, rec.id)
  assert.equal(decoded[0].classId, 'OTD')
  assert.equal(decoded[0].className, 'Ôn thi ĐH')
  assert.equal(decoded[0].startTs, rec.startTs)
  assert.equal(decoded[0].baseMin, 120)
  assert.equal(decoded[0].actualMin, 135)
  assert.equal(decoded[0].extraMin, 15)
  assert.equal(decoded[0].totalMin, 135)
  assert.equal(decoded[0].status, 'makeup')
  assert.equal(decoded[0].noteCode, 3)
})

test('STB1 batch chunking & QR Link URL mode decode accurately', () => {
  const recs = []
  for (let i = 0; i < 5; i++) {
    recs.push(createLessonRecord({
      id: `id${i}abc`,
      classId: `L${i + 1}`,
      className: `Toán lớp ${i + 8}`,
      startTs: 1798300000 + i * 7200,
      baseMin: 90,
      actualMin: 105,
      extraMin: 15,
      status: i === 2 ? 'makeup' : 'normal',
      noteCode: i % 6
    }))
  }

  const pages = chunkRecordsForQr(recs)
  assert.ok(pages.length >= 2, '5 records should split into at least 2 scannable QR pages')
  const roundTripped = []
  for (const page of pages) {
    const encoded = encodeBatchQr(page)
    assert.ok(encoded.length <= MAX_BATCH_QR_CHARS, `Batch QR exceeded ${MAX_BATCH_QR_CHARS} chars: ${encoded.length}`)
    const dec = decodeQrContent(encoded)
    assert.equal(dec.length, page.length)
    roundTripped.push(...dec)
  }
  assert.equal(roundTripped.length, 5)
  assert.equal(roundTripped[4].className, 'Toán lớp 12')

  const urlQr = buildQrContent([recs[0]], 'url', 'https://teacher.github.io/sotay/')
  assert.ok(urlQr.startsWith('https://teacher.github.io/sotay/?p=ST1~'))
  const fromUrl = decodeQrContent(urlQr)
  assert.equal(fromUrl.length, 1)
  assert.equal(fromUrl[0].id, recs[0].id)
  assert.equal(fromUrl[0].className, recs[0].className)
})

test('Google Apps Script Code.gs decoder stays 100% compatible with Mi Band 11 qrCodec', () => {
  const gsPath = path.resolve(__dirname, '../../google-sheets/Code.gs')
  const gsCode = fs.readFileSync(gsPath, 'utf8')

  const sandbox = {
    Utilities: {
      newBlob(bytes) {
        return {
          getDataAsString() {
            return Buffer.from(bytes).toString('utf8')
          }
        }
      }
    }
  }
  vm.runInNewContext(gsCode, sandbox)

  const rec = createLessonRecord({
    id: 'gas99x',
    classId: 'T9A',
    className: 'Toán 9A (Chuyên)',
    startTs: 1798369200,
    baseMin: 90,
    actualMin: 110,
    extraMin: 20,
    status: 'normal',
    noteCode: 2
  })
  const qr = encodeSingleQr(rec)
  const decodedByGas = sandbox.decodeQrPayload(qr)
  assert.equal(decodedByGas.length, 1)
  assert.equal(decodedByGas[0].id, 'gas99x')
  assert.equal(decodedByGas[0].classId, 'T9A')
  assert.equal(decodedByGas[0].className, 'Toán 9A (Chuyên)')
  assert.equal(decodedByGas[0].extraMin, 20)
  assert.equal(decodedByGas[0].totalMin, 110)
  assert.equal(decodedByGas[0].bandNote, 'Bù giờ buổi trước')
})

test('Web Scanner index.html JS parses cleanly and decodes ST1 + STB1 accurately', () => {
  const htmlPath = path.resolve(__dirname, '../../web-scanner/index.html')
  const html = fs.readFileSync(htmlPath, 'utf8')
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  assert.ok(scripts.length >= 1, 'Expected inline script block in web-scanner/index.html')
  const jsCode = scripts[scripts.length - 1][1]

  const storage = new Map()
  const dummyEl = () => ({
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    href: '',
    className: '',
    style: {},
    classList: { add() {}, remove() {} }
  })
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Map,
    JSON,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    window: { location: { protocol: 'https:', origin: 'https://demo.github.io', pathname: '/sotay/', search: '' }, history: { replaceState() {} } },
    document: {
      title: 'Test',
      documentElement: {
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v },
        getAttribute(k) { return this.attrs[k] || 'light' }
      },
      getElementById: () => dummyEl(),
      querySelector: () => dummyEl(),
      querySelectorAll: () => []
    }
  }
  vm.runInNewContext(jsCode, sandbox)

  const r1 = createLessonRecord({
    id: 'web001',
    classId: 'T8NY',
    className: 'Toán 8 - Nhất Ý',
    startTs: 1798369200,
    baseMin: 120,
    actualMin: 135,
    extraMin: 15,
    status: 'normal',
    noteCode: 1
  })
  const r2 = createLessonRecord({
    id: 'web002',
    classId: 'T8NY',
    className: 'Toán 8 - Nhất Ý',
    startTs: 1798380000,
    baseMin: 120,
    actualMin: 150,
    extraMin: 30,
    status: 'normal',
    noteCode: 2
  })

  const batchQr = encodeBatchQr([r1, r2])
  const decoded = sandbox.decodeQrContent(batchQr)
  assert.equal(decoded.length, 2)
  assert.equal(decoded[0].className, 'Toán 8 - Nhất Ý')
  assert.equal(decoded[0].extraMin, 15)
  assert.equal(decoded[0].baseFee, 200000)
  assert.equal(decoded[0].extraFee, 30000) // 15 * 2000
  assert.equal(decoded[0].totalFee, 230000)
  assert.equal(decoded[1].className, 'Toán 8 - Nhất Ý')
  assert.equal(decoded[1].extraMin, 30)
  assert.equal(decoded[1].totalFee, 260000) // 200000 + 30 * 2000

  // Cross-check 18-digit Code-128 barcode decoding in Web Scanner
  const bc1 = encodeBarcode18(r1)
  assert.match(bc1, /^88\d{16}$/)
  const decBc = sandbox.decodeQrContent(bc1)
  assert.equal(decBc.length, 1)
  assert.equal(decBc[0].classId, 'T8NY')
  assert.equal(decBc[0].className, 'Toán 8 - Nhất Ý')
  assert.equal(decBc[0].baseMin, 120)
  assert.equal(decBc[0].extraMin, 15)
  assert.equal(decBc[0].totalMin, 135)
  assert.equal(decBc[0].totalFee, 230000)
  assert.equal(decBc[0].bandNote, 'Dạy lố giờ')
})

test('Code-128 18-digit barcode codec stays 100% compatible across Band, Apps Script, and Simulator', () => {
  const dt1 = new Date(2026, 11, 27, 18, 30, 0, 0)
  const startTs1 = Math.floor(dt1.getTime() / 1000)
  const recPos = createLessonRecord({
    id: 'orig1',
    classId: 'T8NY',
    className: 'Toán 8 - Nhất Ý',
    startTs: startTs1,
    baseMin: 120,
    actualMin: 135,
    extraMin: 15,
    status: 'normal',
    noteCode: 3
  })

  const bcPos = encodeBarcode18(recPos)
  assert.equal(bcPos, '882612271830115327')
  assert.ok(bcPos.length <= 20, 'Xiaomi Vela <barcode> requires <= 20 bytes')

  const decCore = decodeBarcode18(bcPos)
  assert.equal(decCore.id, 'bc_2612271830')
  assert.equal(decCore.classId, 'T8NY')
  assert.equal(decCore.className, 'Toán 8 - Nhất Ý')
  assert.equal(decCore.startTs, startTs1)
  assert.equal(decCore.baseMin, 120)
  assert.equal(decCore.actualMin, 135)
  assert.equal(decCore.extraMin, 15)
  assert.equal(decCore.totalMin, 135)
  assert.equal(decCore.noteCode, 3)

  // Negative extra minutes (-15p -> eee = 085)
  const recNeg = createLessonRecord({
    id: 'orig2',
    classId: 'T8NY',
    className: 'Toán 8 - Nhất Ý',
    startTs: startTs1,
    baseMin: 120,
    actualMin: 105,
    extraMin: -15,
    status: 'normal',
    noteCode: 0
  })
  const bcNeg = encodeBarcode18(recNeg)
  assert.equal(bcNeg, '882612271830085021')
  const decNeg = decodeQrContent(bcNeg)
  assert.equal(decNeg.length, 1)
  assert.equal(decNeg[0].extraMin, -15)
  assert.equal(decNeg[0].totalMin, 105)
  assert.equal(decNeg[0].actualMin, 105)

  // Verify Google Apps Script Code.gs decodes the exact same 18-digit barcode
  const gsPath = path.resolve(__dirname, '../../google-sheets/Code.gs')
  const gsCode = fs.readFileSync(gsPath, 'utf8')
  const gsSandbox = {
    Utilities: {
      newBlob(bytes) {
        return { getDataAsString: () => Buffer.from(bytes).toString('utf8') }
      }
    }
  }
  vm.runInNewContext(gsCode, gsSandbox)
  const decGas = gsSandbox.decodeQrPayload(bcPos)
  assert.equal(decGas.length, 1)
  assert.equal(decGas[0].id, 'bc_2612271830')
  assert.equal(decGas[0].classId, 'T8NY')
  assert.equal(decGas[0].className, 'Toán 8 - Nhất Ý')
  assert.equal(decGas[0].extraMin, 15)
  assert.equal(decGas[0].totalMin, 135)
  assert.equal(decGas[0].bandNote, 'Ôn thi / Kiểm tra')

  // Verify Simulator Code-128C ISO/IEC 15417 pattern table integrity (107 entries, parity & uniqueness)
  const simHtml = fs.readFileSync(path.resolve(__dirname, '../../simulator/index.html'), 'utf8')
  const patMatch = simHtml.match(/const CODE128_PATTERNS = \[([\s\S]*?)\];/)
  assert.ok(patMatch, 'Expected CODE128_PATTERNS table in simulator/index.html')
  const patterns = [...patMatch[1].matchAll(/'(\d+)'/g)].map(m => m[1])
  assert.equal(patterns.length, 107)
  const uniq = new Set(patterns)
  assert.equal(uniq.size, 107, 'All 107 Code-128 patterns must be unique')
  for (let i = 0; i < 106; i++) {
    const p = patterns[i]
    assert.equal(p.length, 6, `Pattern ${i} must have 6 elements`)
    const nums = [...p].map(Number)
    assert.equal(nums.reduce((a, b) => a + b, 0), 11, `Pattern ${i} must total 11 modules`)
    assert.equal((nums[0] + nums[2] + nums[4]) % 2, 0, `Pattern ${i} bar parity must be even`)
  }
  assert.equal(patterns[106], '2331112')
})
