# Pose Studio

Mở `public/pose-studio/index.html` trực tiếp, hoặc chạy `npm run 2d-walk-engine -- 5188` rồi mở
http://127.0.0.1:5188/2d-walk-engine/pose-studio.html .

Mẫu tạo từ khớp 3D mới, chiếu trực giao ở 0°, 45° và 90°. Chỉnh từng trục của khớp ở từng khung, chọn lớp OpenPose, độ sâu hoặc đường nét. Xuất JSON 2D, dải bản đồ hoặc ZIP chứa ba bản đồ cho từng khung và manifest. Các chỉnh sửa trong phiên sẽ mất khi tải lại trang; hãy xuất dữ liệu trước khi đóng.

Mẫu mặc định cho nhân vật mới nằm trong `2d-walk-engine/walk-3d.json`. Khung 1 tiếp đất bằng chân phải, khung 5 bằng chân trái và khung 8 nối về khung 1. Pose Studio và bản chiếu 3/4 dùng cùng nguồn này. Dùng **Xuất khớp 3D** để giữ cả ba trục, sau đó dùng **Mở khớp 3D** để tiếp tục chỉnh. Xuất 2D chỉ giữ hình chiếu của góc đang chọn. Khi cập nhật mẫu mặc định, chạy `npm run pose-studio:build` và đồng bộ kỹ năng cục bộ bằng `node tools/sync-walk-skill.mjs --skill-dir <thư-mục-2d-walk>`.

## Kiểm tra trước khi tạo ảnh

Chọn góc cần vẽ và mở ảnh nhân vật trong bảng bên phải. Chỉnh mặt, tóc, thân trên, hông và chân để bản đồ gần dáng gốc. Từng khung hiển thị cùng lúc khớp, độ sâu và đường nét toàn thân. Chọn một cảnh báo để đến ngay khung tương ứng. Bộ kiểm tra đo chiều dài chi, chân dẫn ở hai lần tiếp đất, tay đối bên, khung chuyển 4→5 và 8→1, phần cơ thể chạm mép và mức khớp giữa đường bao độ sâu với đường nét. Lỗi sẽ chặn xuất bản đồ và gói đa lớp. Gói tạo ảnh còn yêu cầu mở ảnh gốc trong bảng đối chiếu.

Độ sâu và đường nét là hình khối dựng từ 18 khớp, có đầu, thân, tay, chân và giày. Chúng chưa suy ra đúng tóc, kính, ngực, trang phục hay phụ kiện từ ảnh. So sánh các chi tiết này với ảnh gốc trước khi tạo tranh và xem lại ảnh hoàn chỉnh sau khi tạo.

## ControlNetPlus

Ý tưởng nhiều điều kiện và mã loại điều khiển 0 (OpenPose), 1 (depth), 3 (lineart) tham khảo [ControlNetPlus](https://github.com/xinsir6/ControlNetPlus). Bản đồ độ sâu và đường nét là xấp xỉ từ khối người, chưa được kiểm chứng chất lượng với trọng số SDXL.

`tools/controlnet-plus-infer.py` là bộ nối dòng lệnh tùy chọn. Cần cài riêng môi trường tương thích với repo upstream, checkout ControlNetPlus, tải trọng số SDXL và ControlNet Union vào máy. Script chỉ đọc trọng số cục bộ. Ví dụ

```powershell
python tools/controlnet-plus-infer.py --repo F:/ControlNetPlus --base F:/sdxl-base --union F:/controlnet-union --bundle control-three-quarter.zip --prompt "adult anime character walking, full body" --output F:/pose-output --frame 1
```

Chưa kiểm thử suy luận với trọng số thật. GPU 6 GB có thể thiếu bộ nhớ. App dựng bản đồ không cần GPU.

Chạy `npm run pose-studio:build` để tái tạo bản HTML và mẫu 3/4.
