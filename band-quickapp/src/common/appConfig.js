// Cấu hình Sổ Tay Dạy Thêm trên Xiaomi Smart Band 11.
// Hiện tại cấu hình 1 lớp duy nhất: Toán 8 - Nhất Ý (chuẩn 120 phút/buổi).
// Nếu sau này có thêm lớp mới, chỉ cần thêm dòng vào DEFAULT_CLASSES rồi chạy `npm run build`.

export const SYNC_BASE_URL = 'https://nghothiennhan.github.io/MiBand11-SoTayDayThem/'
export const DEFAULT_QR_MODE = 'compact'

export const DEFAULT_CLASSES = [
  { id: 'T8NY', name: 'Toán 8 - Nhất Ý', schedule: 'Toán 8', durationMin: 120, accent: '#10b981' }
]
