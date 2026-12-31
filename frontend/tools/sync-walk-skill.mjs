import { readFile, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';

// Run explicitly with --skill-dir to synchronize the local skill installation.
const i=process.argv.indexOf('--skill-dir'), root=process.argv[i+1];
if(i<0 || !root || path.basename(root)!=='2d-walk') throw Error('Supply --skill-dir <local 2d-walk directory>');
const skillPath=path.join(root,'SKILL.md');
let skill=await readFile(skillPath,'utf8');
const section=`### Mẫu đi bộ 3D dùng chung

- Mặc định cho mọi nhân vật mới là [khung 3D](assets/walk-3d.json), chiếu ra [mẫu 3/4](assets/walk-3q.json). Nguồn chuẩn trong Anva World là \`2d-walk-engine/walk-3d.json\`; chạy \`npm run pose-studio:build\` để xuất lại bản chiếu. Chỉ đổi góc nhìn hoặc pha đầu khi có yêu cầu riêng.
- Trong Pose Studio của 2d-walk-engine chọn 3/4, xem đủ tám khung và xuất JSON hoặc gói bản đồ. Mở \`http://127.0.0.1:5188/2d-walk-engine/pose-studio.html\` khi engine chạy ở cổng 5188. Chỉnh trên bản sao 3D để giữ hướng và độ sâu; xuất lại cả chuỗi khi thay đổi. Bản chiếu 2D dùng cho bản đồ, không thay thế dữ liệu 3D.
- Khung 1 chân phải tiếp đất, 2 nhận lực phải, 3 chân trái đi qua, 4 trái vươn tới. Khung 5 chân trái tiếp đất, 6 nhận lực trái, 7 chân phải đi qua, 8 phải vươn tới và nối về 1. Tay đối bên, vai và hông xoay nhẹ. Đối chiếu bên giải phẫu và lớp gần/xa trên ảnh thật.
- Giữ mặt, tóc, trang phục, phụ kiện và tỷ lệ theo ảnh nguồn. Thân nhún hai nhịp mỗi vòng; tóc và phần ngực đi theo thân với độ trễ rất nhỏ nếu phù hợp. Kiểm tra ảnh thật và vòng nối 8→1 trước khi tích hợp. Mẫu khớp không tự chứng minh ảnh đã đúng.

### Kiểm tra trước khi tạo ảnh

- Mở Pose Studio, chọn góc cần vẽ và mở ảnh gốc của nhân vật để đối chiếu. Chỉnh các thông số mặt, tóc, thân trên, hông và chân theo dáng gốc. Xem từng khung 1–8 cùng lúc ở ba bản đồ **Khớp**, **Độ sâu**, **Đường nét**. Bản đồ độ sâu phải có toàn thân, đúng lớp tay chân gần/xa, không khuyết thân hay chạm mép. Đường nét phải bao đúng khối đầu, thân, tay, chân, giày và trùng mép của bản đồ độ sâu.
- Sửa tất cả lỗi tự động trong mục **Kiểm tra 8 khung** trước khi xuất gói bản đồ. Kiểm tra chiều dài chi, chân dẫn ở 1 và 5, tay đánh chéo, chiều cao và khớp 4→5, 8→1. Xem cả ba góc khi tư thế sẽ được tái dùng ở góc khác.
- Bản đồ độ sâu và đường nét là hình khối ước lượng từ khớp 3D. So trực tiếp ảnh gốc để khóa tóc, khuôn mặt, ngực, quần áo, giày và phụ kiện. Không gọi bản đồ ước lượng là ảnh chi tiết thật. Chỉ tạo ảnh sau khi bản đồ và ảnh gốc được đối chiếu từng khung; sau khi tạo phải kiểm tra lại ảnh thật theo cùng tiêu chí.

`;
const start=skill.indexOf('### Mẫu đi bộ 3D dùng chung'), end=skill.indexOf('## 3. Phối hợp toàn thân',start);
if(start<0 || end<0) {
  if(!skill.includes('### Mẫu đi bộ 3D dùng chung')) throw Error('Unrecognized skill section');
  skill=skill.replace(/### Mẫu đi bộ 3D dùng chung[\s\S]*?(?=## 3\. Phối hợp toàn thân)/,section);
} else skill=skill.slice(0,start)+section+skill.slice(end);
skill=skill.replace('Dùng [mẫu 18 khớp](assets/walk-8.json) làm điểm xuất phát cho nhân vật mới.', 'Dùng [mẫu 3D](assets/walk-3d.json) và [bản chiếu 3/4](assets/walk-3q.json) làm điểm xuất phát cho nhân vật mới.');
await copyFile('2d-walk-engine/walk-3d.json',path.join(root,'assets','walk-3d.json'));
await copyFile('2d-walk-engine/pose-studio-default.json',path.join(root,'assets','walk-3q.json'));
await writeFile(skillPath,skill);
const workflowPath=path.join(root,'references','workflow.md');
let workflow=await readFile(workflowPath,'utf8');
workflow=workflow.replaceAll('assets/walk-8.json','assets/walk-3q.json')
  .replace('Mẫu đi sang trái, ô 256 px, gốc trên trái, Y tăng xuống dưới, đường đất `baselineY = 234`.','Mẫu mặc định chiếu 3/4 sang phải, ô 256 px, gốc trên trái, Y tăng xuống dưới, đường đất `baselineY = 246`.')
  .replace('Bộ kiểm tra dành cho tám pha đi bộ ngang theo thứ tự chuẩn bắt đầu từ Contact L.', 'Bộ kiểm tra cũ dành cho đi bộ ngang bắt đầu từ Contact L. Với mẫu 3D mặc định Contact R, chỉ dùng phép kiểm tra đó trên bản sao xoay bốn khung; kiểm tra riêng lớp gần/xa và vòng 8→1.')
  .replace(/Trong dự án, `npm run sprites:controlnet` chỉ xuất bản đồ\.[^\r\n]*/, 'Trong Anva World, Pose Studio đọc trực tiếp 2d-walk-engine/walk-3d.json. Dùng bản chiếu 3/4 từ mẫu này và đối chiếu tư thế trên ảnh thật trước khi đóng gói.');
await writeFile(workflowPath,workflow);
console.log('Local 2d-walk skill and its default pose assets synchronized.');
