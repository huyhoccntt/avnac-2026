import { assetUrl } from '../utils/assetUrl';

export interface WorldNpcGuideSection {
  title: string;
  desc: string;
}

export interface WorldNpcDefinition {
  id: string;
  name: string;
  subtitle: string;
  sprite: string;
  badgeColor: string;
  bubbleText: string;
  offsetX: number;
  offsetY: number;
  dialogs: string[];
  guideSections: WorldNpcGuideSection[];
}

export const WORLD_NPCS: WorldNpcDefinition[] = [
  {
    id: 'npc-huy-hoshino',
    name: 'Huy(Đẹp Gái)',
    subtitle: 'Trạm Dừng Chân · Takanashi Hoshino (Blue Archive)',
    sprite: assetUrl('/npcs/npc-huy-hoshino.jpg'),
    badgeColor: '#EC4899',
    bubbleText: 'nạp víp để mở tất cả các chức năng',
    offsetX: -245,
    offsetY: -12,
    dialogs: [
      'nạp víp để mở tất cả các chức năng',
      'nạp víp để mở tất cả các chức năng (đùa thôi, mọi chức năng đều đang mở sẵn cho bạn rồi đó ~)',
      'Uwaa~ Bấm vào nút Nhân vật ở thanh dưới để chọn Hoshino hoặc tự tải ảnh tạo Chibi riêng nhé!',
    ],
    guideSections: [
      {
        title: '1. Di chuyển & Tự tạo nhân vật Chibi',
        desc: 'Dùng WASD / phím mũi tên hoặc chế độ Bước chân để di chuyển. Mở bảng Nhân vật ở thanh dưới để chọn Nian, Dusk, Usagi, Hoshino hoặc bấm "Tạo nhân vật riêng" để tải ảnh của bạn lên.',
      },
      {
        title: '2. Vẽ Bút Cảm Ứng, Text & Hình khối',
        desc: 'Thanh công cụ bên trái hỗ trợ Bút cảm ứng lực (XP-Pen / Chuột), Tẩy, Chữ (bấm 1 lần để gõ ngay), Hình khối, Mũi tên, Ảnh và Kết giới bảo vệ vùng vẽ.',
      },
      {
        title: '3. Bản đồ nhỏ (Minimap) & Về Trạm nhanh',
        desc: 'Mở Minimap ở góc trên phải để xem toàn cảnh bản đồ 5000×5000, bấm vào bất kỳ điểm nào để dịch chuyển camera hoặc bấm "Về Trạm" để quay lại tâm bản đồ.',
      },
      {
        title: '4. Lưu & Xuất file Offline (JSON / PNG)',
        desc: 'Bấm nút Lưu JSON / Nhập JSON hoặc Chụp ảnh PNG trên thanh trên cùng để tải toàn bộ bảng trắng về máy bất cứ lúc nào mà không cần máy chủ.',
      },
    ],
  },
  {
    id: 'npc-nian-architect',
    name: 'Nian · Kiến trúc sư',
    subtitle: 'Trạm Mẹo Nhanh · Today Tips',
    sprite: assetUrl('/src/assets/images/nian_default_relaxed_1798380667533.jpg'),
    badgeColor: '#E85D4A',
    bubbleText: 'Bấm Space + kéo chuột để lướt bản đồ cực nhanh!',
    offsetX: 300,
    offsetY: 18,
    dialogs: [
      'Chào người mới! Giữ phím Space rồi kéo chuột (hoặc giữ chuột phải) để di chuyển góc nhìn mượt mà khắp 5000×5000 nhé!',
      'Mẹo chuyên nghiệp: Dùng Ctrl+Z / Ctrl+Y để hoàn tác nhanh, và kéo 4 góc khung chữ để phóng to cỡ chữ trực tiếp như Canva!',
      'Đừng quên thử bảng Minimap ở góc trên phải — bấm đâu là camera bay tới đó liền!',
    ],
    guideSections: [
      {
        title: 'Phím tắt nhanh trong ANCAV World',
        desc: 'W A S D / Mũi tên: Di chuyển nhân vật · Space + Kéo: Trượt bản đồ · Cuộn chuột: Phóng to / thu nhỏ · Delete: Xóa vật thể đang chọn · Esc: Thoát nhập chữ.',
      },
      {
        title: 'Chế độ trình bày & Layer',
        desc: 'Mọi hình khối, chữ và ảnh đều có thể đẩy lên trước/ra sau, đổi màu chuyển sắc (gradient), bo góc và đổ bóng ngay trên thanh công cụ nổi.',
      },
    ],
  },
  {
    id: 'npc-dusk-artist',
    name: 'Dusk · Họa sĩ Chibi',
    subtitle: 'Trụ định vị Tây · W-01',
    sprite: assetUrl('/src/assets/images/chibi_dusk_flat_1798140471937.jpg'),
    badgeColor: '#0D9488',
    bubbleText: 'Tự tải ảnh Chibi lên tạo nhân vật riêng được rồi đó ~',
    offsetX: -485,
    offsetY: 22,
    dialogs: [
      'Hmm... muốn hóa thân thành nhân vật yêu thích? Mở bảng chọn nhân vật rồi bấm "+ Tạo nhân vật riêng", hệ thống tự tách nền trắng cho bạn luôn.',
      'Nếu muốn vẽ mà không sợ ai đụng vào tranh của mình, hãy thử công cụ Kết giới (Barrier Zone) ở thanh bên trái.',
      'Vẽ xong nhớ bấm nút PNG hoặc JSON ở góc trên để lưu lại tác phẩm nhé.',
    ],
    guideSections: [
      {
        title: 'Tự tạo nhân vật Chibi riêng',
        desc: 'Chọn ảnh PNG/JPG rõ nét trên nền trắng hoặc nền trong suốt → đặt tên & chọn màu thẻ → bấm "Lưu & Chọn nhân vật" để điều khiển ngay.',
      },
      {
        title: 'Bút cảm ứng lực & Kết giới',
        desc: 'Bút vẽ tự nhận diện lực nhấn trên bảng vẽ XP-Pen / Wacom / Apple Pencil, cho nét thanh nét đậm tự nhiên chuẩn vector SVG.',
      },
    ],
  },
];
