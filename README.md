# Sổ Tay Dạy Thêm — Xiaomi Smart Band 11 + Mã vạch Code-128 / QR + Google Sheets (v1.5)

Ứng dụng **Sổ Tay Dạy Thêm** thiết kế tối giản theo chuẩn **UI/UX Pro Max** cho **Xiaomi Smart Band 11 (Xiaomi Vela OS / HyperOS 4)** — cấu hình sẵn lớp **`Toán 8 - Nhất Ý`** (chuẩn **120 phút/buổi**):

- **Màn hình chính 2 nút lớn siêu gọn:** **`Check-in`** *(tự chuyển thành **`Check-out`** kèm đồng hồ đếm giờ khi đang dạy)* và **`Số buổi dạy`**.
- **Check-in siêu tiết kiệm pin:** Lưu mốc giờ vào (`startTs`) bền vững vào `@system.storage`, hỗ trợ **`Thoát tiết kiệm pin`** (`app.terminate()`) hoặc tắt màn hình AMOLED (0% hao pin nền). Chỉ chốt buổi khi bấm **`CHECK-OUT`**.
- **Ghi chú cộng thêm phút:** Màn hình riêng thoáng rộng với 2 nút `-5p / +5p` lớn, tự gợi ý số phút dạy lố so với chuẩn `120p`, và chọn nhanh nhãn ghi chú (*Dạy lố, Bù giờ, Ôn thi, Chữa bài, HS muộn, Phụ đạo*).
- **Xuất Mã vạch Code-128 dọc siêu nét (mặc định v1.5) + đổi sang QR gộp:** Trong **`Số buổi dạy`** bấm **`XUẤT MÃ ĐỒNG BỘ`** để hiển thị **Mã vạch Code-128 dọc** (18 chữ số nén chuẩn Code-128C chạy dọc theo chiều cao 520px AMOLED, giảm sáng chống lóa 150/255 để camera bắt cực nhanh, có kèm 18 số bên dưới làm phương án nhập tay dự phòng và nút đổi sang **QR gộp**).
- **Web Scanner di động (UI Pro PWA) & Google Sheets:** Quét trực tiếp cả **Mã vạch Code-128** lẫn **QR** bằng Camera iPhone/Android (hỗ trợ native `BarcodeDetector`, zoom `1×/2×/3×`, tự động lấy nét liên tục, đổi ống kính, chống trùng lặp theo `Record ID`), tự tính học phí + phụ thu cộng giờ và tổng hợp theo tháng trong 3 trang tính **`SoDayThem`**, **`TongHopThang`**, **`DanhMucLop`**.

---

## Liên kết nhanh
- **Web Scanner (GitHub Pages HTTPS):** `https://nghothiennhan.github.io/MiBand11-SoTayDayThem/`
- **Tải file `.rpk` mới nhất:** Vào tab **Releases → latest** để tải `SoTayDayThem-MiBand11.rpk`.
- **Mô phỏng giao diện Mi Band 11 offline:** Mở file [`simulator/index.html`](simulator/index.html) trực tiếp trên trình duyệt.

---

## Cấu trúc dự án

```text
MiBand11-SoTayDayThem/
├── band-quickapp/                    # App Xiaomi Vela QuickApp (.rpk) cho Mi Band 11
│   ├── package.json                  # Build bằng aiot-toolkit ^2.0.5
│   ├── src/
│   │   ├── manifest.json             # com.band11.sotaydaythem (v1.5.0)
│   │   ├── common/                   # appConfig, tutorCore, qrCodec (Code-128 + QR), tutorStore, hapticHelper, screenProfile
│   │   └── pages/                    # home, session, finish, qr (Mã vạch dọc + QR), history, detail
│   └── tests/quickapp.test.js        # 9 unit tests (kiểm tra chéo Band ↔ Web ↔ Apps Script ↔ Simulator)
├── web-scanner/                      # Web App Quét QR di động (UI Pro PWA, Sáng/Tối, 100% SVG)
│   ├── index.html
│   ├── manifest.webmanifest
│   └── icon.svg
├── simulator/                        # Trang HTML mô phỏng Mi Band 11 (212×520) offline
│   ├── index.html
│   └── qrcode.min.js
├── google-sheets/
│   └── Code.gs                       # Google Apps Script (doPost + doGet QR Link + 3 sheet tự động)
├── design-system/
│   └── MASTER.md                     # Quy chuẩn thiết kế UI/UX Pro Max
└── .github/workflows/
    └── build-and-pages.yml           # Tự động test, build .rpk Release & deploy Web Scanner lên GitHub Pages
```

---

## Hướng dẫn cài đặt nhanh (3 bước)

### 1. Thiết lập Google Sheets (2 phút)
1. Tạo 1 file Google Sheets mới → **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Dán toàn bộ nội dung [`google-sheets/Code.gs`](google-sheets/Code.gs) vào và bấm **Lưu**.
3. Bấm **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)**:
   - Loại: **Ứng dụng web (Web app)**
   - Thực thi dưới tư cách: **Tôi (Me)**
   - Ai có quyền truy cập: **Bất kỳ ai (Anyone)**
4. Sao chép URL `/exec` dạng `https://script.google.com/macros/s/.../exec`.

### 2. Mở Web Scanner trên điện thoại
1. Truy cập `https://nghothiennhan.github.io/MiBand11-SoTayDayThem/` bằng Safari (iPhone) hoặc Chrome (Android).
2. Vào tab **Cài đặt** → dán URL `/exec` → bấm **Lưu cài đặt** → **Kiểm tra kết nối**.
3. Chỉnh lại mức học phí / phụ thu nếu cần → bấm **Thêm vào Màn hình chính** để dùng như app riêng.

### 3. Cài file `.rpk` lên Mi Band 11
- Tải **`SoTayDayThem-MiBand11.rpk`** từ mục **Releases → latest** (hoặc build local bằng `cd band-quickapp && npm install && npm run build`).
- Cài file `.rpk` sang Mi Band 11 qua **AstroBox** / **Notify for Xiaomi** / **Mi Fitness Debug**.
