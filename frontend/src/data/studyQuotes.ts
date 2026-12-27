export interface StudyQuoteItem {
  id: string;
  category: string;
  text: string;
}

/**
 * Default "Did you know" fact always starts with index 0 (user's exact requested fact),
 * and users can optionally cycle through additional online-learning psychology insights.
 */
export const DID_YOU_KNOW_FACTS: string[] = [
  'Bạn có biết: 90% người học trực tuyến thích dùng Emoji hơn là bật mic.',
  'Bạn có biết: Tương tác bằng biểu cảm giúp giảm tới 60% áp lực ngại phát biểu trong lớp online.',
  'Bạn có biết: Ghi chép kết hợp hình vẽ sơ đồ giúp não bộ ghi nhớ thông tin nhanh hơn gấp đôi.',
];

/**
 * Curated psychology-backed learning principles and motivational quotes displayed
 * randomly on the Endfield/Ananta street signage inside the whiteboard.
 */
export const MOTIVATION_PSYCHOLOGY_QUOTES: StudyQuoteItem[] = [
  {
    id: 'feynman',
    category: 'Tâm lý học · Hiệu ứng Feynman',
    text: 'Cách tốt nhất để kiểm tra xem bạn đã hiểu bài chưa là thử giải thích lại thật đơn giản cho một người bạn cùng phòng.',
  },
  {
    id: 'zeigarnik',
    category: 'Tâm lý học · Hiệu ứng Zeigarnik',
    text: 'Não bộ ghi nhớ rất lâu những nhiệm vụ mới bắt đầu được 2 phút — cứ đặt bút viết dòng đầu tiên, động lực sẽ tự theo sau.',
  },
  {
    id: 'active-recall',
    category: 'Khoa học học tập · Active Recall',
    text: 'Thay vì đọc đi đọc lại trang vở, hãy gấp sách lại và tự vẽ sơ đồ những gì bạn còn nhớ lên bảng trắng này.',
  },
  {
    id: 'pomodoro',
    category: 'Nhịp tập trung · Pomodoro',
    text: '25 phút học sâu kèm 5 phút thả lỏng cùng bạn học giúp duy trì sự tỉnh táo bền bỉ hơn nhiều so với học dồn 3 tiếng liền.',
  },
  {
    id: 'spaced-repetition',
    category: 'Trí nhớ dài hạn · Lặp lại giãn cách',
    text: 'Ôn lại kiến thức sau 1 ngày, 3 ngày và 7 ngày giúp đánh bại đường cong quên lãng của Ebbinghaus một cách nhẹ nhàng.',
  },
  {
    id: 'protege',
    category: 'Tâm lý học · Hiệu ứng Protégé',
    text: 'Khi bạn chuẩn bị để giảng lại một ý nhỏ cho nhóm học, bộ não tự động sắp xếp kiến thức mạch lạc và sâu sắc hơn.',
  },
  {
    id: 'dual-coding',
    category: 'Tâm lý học · Mã hóa kép',
    text: 'Kết hợp từ khóa ngắn gọn với hình vẽ mũi tên giúp kích hoạt đồng thời hai kênh trí nhớ ngôn ngữ và thị giác.',
  },
  {
    id: 'growth-mindset',
    category: 'Động lực học tập',
    text: 'Chưa làm được bài hôm nay chỉ có nghĩa là "chưa tới lúc" — mỗi lần nhấn nút Hỏi bài là một bước tiến thật sự.',
  },
  {
    id: 'body-doubling',
    category: 'Tâm lý học · Body Doubling',
    text: 'Chỉ cần nhìn thấy nhân vật của bạn bè đang cùng ngồi học bên cạnh trên bảng đã đủ tăng khả năng hoàn thành mục tiêu lên rõ rệt.',
  },
  {
    id: 'micro-wins',
    category: 'Động lực mỗi ngày',
    text: 'Chia bài lớn thành từng khối nhỏ hoàn thành được trong 15 phút: não bộ tiết dopamine sau mỗi cột mốc nhỏ sẽ giữ bạn đi đường dài.',
  },
];

export function pickRandomQuoteIndex(seed: number, excludeIndex = -1): number {
  const len = MOTIVATION_PSYCHOLOGY_QUOTES.length;
  if (len <= 1) return 0;
  let idx = Math.abs(Math.floor(seed)) % len;
  if (idx === excludeIndex) {
    idx = (idx + 1) % len;
  }
  return idx;
}
