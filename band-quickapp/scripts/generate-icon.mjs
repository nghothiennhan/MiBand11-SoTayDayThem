import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT_PATH = path.resolve(__dirname, '../src/common/logo.png')

const W = 192
const H = 192
const rgba = Buffer.alloc(W * H * 4)

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= W || y >= H) return
  const idx = (y * W + x) * 4
  if (a >= 255) {
    rgba[idx] = r
    rgba[idx + 1] = g
    rgba[idx + 2] = b
    rgba[idx + 3] = 255
    return
  }
  const alpha = a / 255
  const inv = 1 - alpha
  rgba[idx] = Math.round(r * alpha + rgba[idx] * inv)
  rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv)
  rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv)
  rgba[idx + 3] = Math.min(255, Math.round(a + rgba[idx + 3] * inv))
}

function insideRoundedRect(x, y, rx, ry, rw, rh, rad) {
  const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad))
  const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad))
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= rad * rad
}

function fillRoundedRect(rx, ry, rw, rh, rad, r, g, b, a = 255) {
  for (let y = Math.floor(ry); y < Math.ceil(ry + rh); y++) {
    for (let x = Math.floor(rx); x < Math.ceil(rx + rw); x++) {
      if (insideRoundedRect(x, y, rx, ry, rw, rh, rad)) {
        setPixel(x, y, r, g, b, a)
      }
    }
  }
}

function fillCircle(cx, cy, rad, r, g, b, a = 255) {
  const r2 = rad * rad
  for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
    for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x - cx
      const dy = y - cy
      if (dx * dx + dy * dy <= r2) setPixel(x, y, r, g, b, a)
    }
  }
}

function drawThickLine(x0, y0, x1, y1, thickness, r, g, b) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2
  const rad = thickness / 2
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps
    fillCircle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, r, g, b, 255)
  }
}

// 1. Emerald gradient rounded squircle background
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (insideRoundedRect(x, y, 4, 4, W - 8, H - 8, 44)) {
      const t = (x * 0.4 + y * 0.6) / W
      const r = Math.round(6 + 8 * t)
      const g = Math.round(148 - 55 * t)
      const b = Math.round(115 - 32 * t)
      setPixel(x, y, r, g, b, 255)
    }
  }
}

// 2. White tutoring notebook card
fillRoundedRect(34, 28, 108, 134, 16, 248, 250, 252, 255)
// Notebook binding spine accent (deep emerald)
fillRoundedRect(34, 28, 18, 134, 8, 16, 185, 129, 255)

// Notebook ruled lines
fillRoundedRect(64, 52, 62, 10, 5, 15, 118, 110, 255)
fillRoundedRect(64, 74, 50, 8, 4, 148, 163, 184, 255)
fillRoundedRect(64, 92, 42, 8, 4, 148, 163, 184, 255)

// Mini "+15" golden highlight pill on notebook
fillRoundedRect(64, 114, 46, 24, 10, 245, 158, 11, 255)
// Plus symbol inside pill
fillRoundedRect(74, 124, 12, 4, 2, 15, 23, 42, 255)
fillRoundedRect(78, 120, 4, 12, 2, 15, 23, 42, 255)
// Dot bars representing minutes
fillRoundedRect(92, 122, 10, 8, 3, 15, 23, 42, 255)

// 3. Bottom-right dark badge with crisp QR + check visual
fillRoundedRect(104, 104, 66, 66, 16, 15, 23, 42, 255)
fillRoundedRect(110, 110, 54, 54, 11, 255, 255, 255, 255)

// Crisp QR finder patterns inside badge
// Top-left finder
fillRoundedRect(116, 116, 16, 16, 2, 15, 23, 42, 255)
fillRoundedRect(120, 120, 8, 8, 1, 255, 255, 255, 255)
fillRoundedRect(122, 122, 4, 4, 1, 15, 23, 42, 255)
// Top-right finder
fillRoundedRect(142, 116, 16, 16, 2, 15, 23, 42, 255)
fillRoundedRect(146, 120, 8, 8, 1, 255, 255, 255, 255)
fillRoundedRect(148, 122, 4, 4, 1, 15, 23, 42, 255)
// Bottom-left finder
fillRoundedRect(116, 142, 16, 16, 2, 15, 23, 42, 255)
fillRoundedRect(120, 146, 8, 8, 1, 255, 255, 255, 255)
fillRoundedRect(122, 148, 4, 4, 1, 15, 23, 42, 255)
// Data modules
fillRoundedRect(136, 136, 6, 6, 1, 16, 185, 129, 255)
fillRoundedRect(146, 138, 6, 6, 1, 15, 23, 42, 255)
fillRoundedRect(138, 148, 6, 6, 1, 15, 23, 42, 255)
fillRoundedRect(150, 150, 8, 8, 1, 16, 185, 129, 255)

// Top-right green check circle
fillCircle(146, 52, 22, 16, 185, 129, 255)
drawThickLine(136, 52, 144, 60, 6, 255, 255, 255)
drawThickLine(144, 60, 158, 44, 6, 255, 255, 255)

// Encode RGBA buffer as standard PNG
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

const rawRows = Buffer.alloc((W * 4 + 1) * H)
for (let y = 0; y < H; y++) {
  const rowStart = y * (W * 4 + 1)
  rawRows[rowStart] = 0 // Filter type 0 (None)
  rgba.copy(rawRows, rowStart + 1, y * W * 4, (y + 1) * W * 4)
}

const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(W, 0)
ihdr.writeUInt32BE(H, 4)
ihdr[8] = 8 // bit depth
ihdr[9] = 6 // RGBA
ihdr[10] = 0
ihdr[11] = 0
ihdr[12] = 0

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', zlib.deflateSync(rawRows, { level: 9 })),
  pngChunk('IEND', Buffer.alloc(0))
])

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
fs.writeFileSync(OUT_PATH, png)
console.log(`Generated ${OUT_PATH} (${png.length} bytes)`)
