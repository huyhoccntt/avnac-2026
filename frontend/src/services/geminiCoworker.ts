import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const GEMINI_KEY_STORAGE = 'ancav_gemini_api_key_v1';
const DEFAULT_GEMINI_MODEL = 'gemini-helium';

export interface BoardAiContext {
  roomId: string;
  userName: string;
  strokeCount: number;
  textSamples: string[];
  shapeCount: number;
  imageCount: number;
  onlineCount: number;
}

export interface GeminiTurnResult {
  text: string;
  interactionId?: string;
  mode: 'live-gemini' | 'offline-helper';
  modelLabel: string;
}

export function getSavedGeminiApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = key.trim();
    if (!trimmed) {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    } else {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

function buildSystemInstruction(ctx: BoardAiContext): string {
  const samplePreview =
    ctx.textSamples.length > 0
      ? `Các khung chữ hiện có trên bảng: ${ctx.textSamples.slice(0, 8).join(' | ')}`
      : 'Hiện chưa có khung chữ nào trên bảng.';

  return [
    'Bạn là Gemini AI — trợ lý đồng hành làm việc trực tiếp cùng người dùng trong ANCAV World (bảng trắng 2.5D kích thước 5000x5000 có nhân vật Chibi).',
    'Luôn trả lời ngắn gọn, rõ ràng, thân thiện bằng tiếng Việt (trừ khi người dùng hỏi bằng tiếng Anh), trình bày theo gạch đầu dòng dễ ghim lên bảng trắng.',
    `Bối cảnh phòng hiện tại: Phòng ${ctx.roomId}, người dùng ${ctx.userName}, đang có ${ctx.onlineCount} người online, ${ctx.strokeCount} nét vẽ, ${ctx.shapeCount} hình khối, ${ctx.imageCount} ảnh.`,
    samplePreview,
  ].join('\n');
}

function buildOfflineReply(prompt: string, ctx: BoardAiContext): string {
  const lower = prompt.toLowerCase();

  if (lower.includes('sơ đồ') || lower.includes('ý tưởng') || lower.includes('brainstorm')) {
    return `Khung sơ đồ ý tưởng nhanh cho ${ctx.userName}:\n1. Mục tiêu chính: Xác định 1 kết quả rõ ràng nhất\n2. 3 nhánh triển khai: Ý tưởng → Thiết kế → Kiểm thử\n3. Hành động ngay: Dán 3 khối chữ xung quanh tâm bảng và nối bằng mũi tên\n• Bấm "Ghim lên bảng" để thả khung này lên bảng trắng luôn nhé!`;
  }

  if (lower.includes('màu') || lower.includes('bố cục') || lower.includes('palette')) {
    return `Gợi ý bảng màu & bố cục sạch cho ANCAV World:\n• Chủ đạo: Xanh điện (#2563EB) + Nền sáng (#F8FAFC) + Chữ than (#0F172A)\n• Điểm nhấn: Vàng nắng (#FACC15) hoặc Hồng phấn (#EC4899)\n• Bố cục: Đặt tiêu đề cỡ lớn ở trên cùng, chia 3 cột đều nhau và dùng Kết giới bảo vệ vùng vẽ chính.`;
  }

  if (lower.includes('ôn tập') || lower.includes('lịch') || lower.includes('học')) {
    return `Lịch ôn tập ngắt quãng 7 ngày (Ebbinghaus):\n• Ngày 1: Đọc hiểu & vẽ sơ đồ tư duy ngay trên bảng ANCAV\n• Ngày 3: Ôn nhanh lại các khung chữ chính (15 phút)\n• Ngày 7: Tự kiểm tra không nhìn tài liệu & đánh dấu màu phần hay quên`;
  }

  if (lower.includes('tóm tắt') || lower.includes('summary') || lower.includes('bảng')) {
    if (ctx.textSamples.length === 0) {
      return `Hiện bảng phòng ${ctx.roomId} có ${ctx.strokeCount} nét vẽ, ${ctx.shapeCount} hình khối và ${ctx.imageCount} ảnh (chưa có khung chữ nào).\n• Mẹo: Chọn công cụ Chữ (T) bên trái, bấm vào bảng để ghi ý chính rồi nhờ mình tóm tắt lại nhé!`;
    }
    return `Tóm tắt nhanh các nội dung chữ trên bảng (${ctx.textSamples.length} mục):\n${ctx.textSamples
      .slice(0, 6)
      .map((s, i) => `${i + 1}. ${s}`)
      .join('\n')}\n• Bấm "Ghim lên bảng" để dán bản tóm tắt này ngay cạnh nhân vật của bạn!`;
  }

  return `Chào ${ctx.userName}! Mình là trợ lý Gemini AI của ANCAV World.\n• Bạn đang ở chế độ Trợ lý nhanh (Offline).\n• Đăng nhập tài khoản Supabase (khi admin gắn GEMINI_API_KEY trên Edge Function) hoặc bấm 🔑 để nhập API Key cá nhân để dùng Gemini trực tiếp!`;
}

export async function askGeminiCoworker(
  prompt: string,
  ctx: BoardAiContext,
  previousInteractionId?: string
): Promise<GeminiTurnResult> {
  const systemInstruction = buildSystemInstruction(ctx);

  // 1. Prefer secure server-side Supabase Edge Function (`ancav-gemini`) when signed in
  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        const { data, error } = await supabase.functions.invoke<{
          text?: string;
          interactionId?: string;
          model?: string;
          error?: string;
        }>('ancav-gemini', {
          body: {
            prompt,
            systemInstruction,
            previousInteractionId,
          },
        });

        if (!error && data?.text) {
          return {
            text: data.text.trim(),
            interactionId: data.interactionId,
            mode: 'live-gemini',
            modelLabel: `${data.model || DEFAULT_GEMINI_MODEL} (Cloud Edge)`,
          };
        }
        if (data?.error === 'rate_limited') {
          return {
            text: 'Bạn gửi hơi nhanh (giới hạn 12 lượt/phút). Vui lòng chờ vài giây rồi thử lại nhé!',
            mode: 'offline-helper',
            modelLabel: 'Giới hạn tốc độ',
          };
        }
      }
    } catch {
      // Fall through to optional local key or offline helper
    }
  }

  // 2. Optional user-supplied personal API key (dynamically imports @google/genai to keep initial bundle small)
  const apiKey = getSavedGeminiApiKey();
  if (apiKey) {
    const { GoogleGenAI } = await import('@google/genai');
    const client = new GoogleGenAI({ apiKey });
    const interaction = await client.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      input: prompt,
      system_instruction: systemInstruction,
      previous_interaction_id: previousInteractionId,
    });

    const text = (interaction.output_text || '').trim();
    return {
      text: text || 'Gemini đã xử lý xong nhưng chưa trả về nội dung chữ.',
      interactionId: interaction.id,
      mode: 'live-gemini',
      modelLabel: DEFAULT_GEMINI_MODEL,
    };
  }

  // 3. Offline instant helper fallback
  return {
    text: buildOfflineReply(prompt, ctx),
    mode: 'offline-helper',
    modelLabel: 'Trợ lý nhanh (Offline)',
  };
}
