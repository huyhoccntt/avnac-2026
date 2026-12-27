# Hướng dẫn triển khai Hybrid Firebase Auth + Database VPS cho Anva World (`anvaworld.io.vn`)

Hệ thống sử dụng mô hình **Hybrid**:
- **Firebase Authentication (miễn phí):** Xử lý nút **Đăng nhập bằng Google** (1 chạm) và cấp `Firebase ID Token`. Firestore được khóa hoàn toàn (`allow read, write: if false`).
- **Database SQLite trên VPS (`node:sqlite`, chế độ WAL):** Lưu toàn bộ tài khoản (`users`), phiên đăng nhập (`sessions`), hồ sơ nhân vật và bảng vẽ (`saved_boards`), không bị giới hạn 1 MB/tài liệu hay hạn mức đọc/ghi của Firestore. Hỗ trợ song song cả **Google Sign-In (Firebase)** và **tài khoản VPS riêng (Username/Password)**.

---

## 1. Cấu trúc dữ liệu trên VPS

Khi khởi động `server.ts`, backend sẽ tự động tạo file database SQLite (mặc định tại `./data/anva-world.db`) với 3 bảng (xem chi tiết tại `vps-database/schema.sql`):

- `users`: Tài khoản (`username`, `email`, mật khẩu băm `scrypt` hoặc `firebase-managed`, mã `firebase_uid` liên kết Google, tên hiển thị `display_name`, nhân vật `avatar_id`, vai trò `role`).
- `sessions`: Phiên đăng nhập VPS cục bộ (chỉ lưu mã băm HMAC-SHA256 của token, tự hết hạn sau 7 ngày và thu hồi ngay khi đăng xuất).
- `saved_boards`: Các bảng trắng người dùng lưu từ web, tách biệt hoàn toàn theo `owner_id`.

---

## 2. Yêu cầu trên VPS (Ubuntu / Debian)

- **Node.js 22.14+** (bắt buộc để dùng `node:sqlite` tích hợp sẵn không cần biên dịch C++):
  ```bash
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
  node -v   # Kiểm tra >= v22.14.0
  ```
- **PM2** (giữ server chạy liên tục 24/7):
  ```bash
  sudo npm install -g pm2
  ```
- **Nginx + Certbot** (cấp HTTPS/WSS cho domain VPS của bạn).

---

## 3. Cấu hình biến môi trường (`.env`) trên VPS

Tạo file `.env` trong thư mục dự án trên VPS (sao chép từ `.env.example`):

```env
NODE_ENV=production
PORT=3000

# Đường dẫn file SQLite trên ổ cứng VPS (nên đặt ngoài thư mục dist để dễ sao lưu)
VPS_DB_PATH=/var/lib/anva-world/anva-world.db

# Mã dự án Firebase để VPS tự xác thực Firebase ID Token bằng khóa công khai Google
# (KHÔNG cần file JSON Service Account riêng tư!)
FIREBASE_PROJECT_ID=gen-lang-client-0651775039

# Chuỗi bí mật ký phiên đăng nhập VPS cục bộ (tạo bằng: openssl rand -hex 32)
VPS_AUTH_SECRET=THAY_BANG_CHUOI_NGU_NHIEN_64_KY_TU_TU_OPENSSL

# Danh sách domain frontend được phép gọi API & Socket.IO (phân cách bằng dấu phẩy, KHÔNG dùng *)
VPS_ALLOWED_ORIGINS=https://anvaworld.io.vn,https://www.anvaworld.io.vn
```

> **Lưu ý khi dùng tên miền `anvaworld.io.vn` với Google Sign-In:** Vào Firebase Console → **Authentication → Settings → Authorized domains** và thêm `anvaworld.io.vn` cùng `www.anvaworld.io.vn` để popup đăng nhập Google hoạt động.

> **Tạo thư mục lưu database trước khi chạy:**
> ```bash
> sudo mkdir -p /var/lib/anva-world
> sudo chown -R $USER:$USER /var/lib/anva-world
> ```

---

## 4. Cài đặt & chạy Backend + Database trên VPS

```bash
npm ci
npm run build
pm2 start "npm start" --name anva-vps
pm2 save
pm2 startup
```

Kiểm tra backend & database đã hoạt động:
```bash
curl -s http://127.0.0.1:3000/api/health
curl -s http://127.0.0.1:3000/api/vps/status
```
Kết quả mẫu:
```json
{"ok":true,"engine":"sqlite","dbFile":"anva-world.db","firebaseAuth":true,"firebaseProjectId":"gen-lang-client-0651775039","tables":["users","sessions","saved_boards"]}
```

---

## 5. Cấu hình DNS & Nginx cho tên miền `anvaworld.io.vn` (HTTPS + WebSocket Socket.IO)

1. **Trỏ DNS tại nhà cung cấp tên miền (`anvaworld.io.vn`):**
   - Bản ghi `A` cho `@` → `<IP_VPS_CỦA_BẠN>`
   - Bản ghi `A` cho `www` → `<IP_VPS_CỦA_BẠN>`
2. **Sao chép file cấu hình Nginx đã chuẩn bị sẵn (`vps-database/nginx-anvaworld.conf`):**
```bash
sudo cp vps-database/nginx-anvaworld.conf /etc/nginx/sites-available/anvaworld.io.vn
sudo ln -s /etc/nginx/sites-available/anvaworld.io.vn /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d anvaworld.io.vn -d www.anvaworld.io.vn
```

---

## 6. Kết nối Web Frontend với Backend VPS

### Trường hợp A — Chạy chung Web & API trên cùng 1 VPS tại `https://anvaworld.io.vn` (khuyên dùng)
- **Không cần đặt** `VITE_VPS_API_URL` hay `VITE_VPS_SOCKET_URL` (để trống).
- Web tự gọi `/api/*` và Socket.IO cùng tên miền `https://anvaworld.io.vn`.

### Trường hợp B — Host Web riêng (Vercel / Cloudflare Pages) cho `anvaworld.io.vn` và trỏ API về `api.anvaworld.io.vn`
Thêm 2 biến môi trường khi build Web Frontend:
```env
VITE_VPS_API_URL=https://api.anvaworld.io.vn
VITE_VPS_SOCKET_URL=https://api.anvaworld.io.vn
```
Sau đó chạy lại `npm run build` để gói web trỏ toàn bộ đăng nhập, đồng bộ nhân vật, lưu bảng vẽ và phòng thời gian thực về VPS của bạn.

> Đảm bảo domain của Web Frontend đã có trong `VPS_ALLOWED_ORIGINS` của file `.env` trên VPS!

---

## 7. Danh sách REST API trên Backend VPS

| Method | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Kiểm tra sức khỏe server & số phòng đang hoạt động |
| `GET` | `/api/vps/status` | Trạng thái SQLite DB & xác thực Firebase Hybrid |
| `POST` | `/api/auth/firebase` | Xác thực `Firebase ID Token` (Google Sign-In) & đồng bộ người dùng vào VPS SQLite |
| `POST` | `/api/auth/register` | Đăng ký tài khoản VPS cục bộ (`username`, `email`, `password`) |
| `POST` | `/api/auth/login` | Đăng nhập VPS cục bộ bằng `identifier` + `password` |
| `GET` | `/api/auth/me` | Lấy thông tin người dùng hiện tại (chấp nhận cả `Firebase ID Token` lẫn `VPS Bearer Token`) |
| `PUT` | `/api/auth/profile` | Cập nhật `displayName` và `avatarId` lên VPS |
| `POST` | `/api/auth/logout` | Thu hồi phiên đăng nhập hiện tại |
| `GET` | `/api/boards` | Lấy danh sách bảng vẽ đã lưu của chính tài khoản đăng nhập |
| `POST` | `/api/boards` | Lưu mới hoặc cập nhật bảng vẽ hiện tại lên VPS |
| `GET` | `/api/boards/:id` | Tải chi tiết bảng vẽ (chỉ chủ sở hữu truy cập được) |
| `DELETE` | `/api/boards/:id` | Xóa bảng vẽ khỏi VPS (chỉ chủ sở hữu xóa được) |

---

## 8. Sao lưu Database định kỳ (Cron)

Vì SQLite chạy chế độ WAL, hãy dùng lệnh `.backup` để sao lưu an toàn không cần tắt server:
```bash
sqlite3 /var/lib/anva-world/anva-world.db ".backup '/var/backups/anva-$(date +%F).db'"
```
