import type { InfoCenterLayout, InfoCenterNotice } from '../types/board.ts';

export const INFO_CENTER_LIMITS = {
  stationLabel: 28,
  leftTitle: 60,
  leftBodyTwoCol: 140,
  leftBodyBanner: 260,
  rightTitle: 48,
  rightBody: 140,
  tickerItem: 160,
  maxTickerItems: 6,
  updatedByName: 32,
} as const;

function stripControlChars(raw: unknown, allowNewlines: boolean): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (allowNewlines) {
    // Strip ASCII control characters except \n and \t
    text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    // Collapse 3+ consecutive newlines to 2
    text = text.replace(/\n{3,}/g, '\n\n');
  } else {
    text = text.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ');
  }
  return text.trim();
}

function cleanField(raw: unknown, maxLen: number, allowNewlines = false): string {
  const cleaned = stripControlChars(raw, allowNewlines);
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

/**
 * Returns true if the InfoCenterNotice contains any non-empty custom field.
 */
export function hasCustomInfoCenterContent(
  notice: InfoCenterNotice | null | undefined
): notice is InfoCenterNotice {
  if (!notice) return false;
  return Boolean(
    notice.stationLabel?.trim() ||
      notice.leftTitle?.trim() ||
      notice.leftBody?.trim() ||
      notice.rightTitle?.trim() ||
      notice.rightBody?.trim() ||
      (Array.isArray(notice.tickerItems) && notice.tickerItems.some((item) => item.trim().length > 0))
  );
}

/**
 * Sanitizes and normalizes an untrusted InfoCenterNotice payload (client, Socket.IO, Supabase, or file import).
 * Returns `null` when the payload resets the billboard to its built-in defaults (all custom fields empty).
 */
export function sanitizeInfoCenterNotice(
  raw: unknown,
  meta?: { updatedByName?: string; updatedAt?: number }
): InfoCenterNotice | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const layout: InfoCenterLayout = obj.layout === 'banner' ? 'banner' : 'two-column';
  const stationLabel = cleanField(obj.stationLabel, INFO_CENTER_LIMITS.stationLabel, false);
  const leftTitle = cleanField(obj.leftTitle, INFO_CENTER_LIMITS.leftTitle, false);
  const leftBodyMax =
    layout === 'banner' ? INFO_CENTER_LIMITS.leftBodyBanner : INFO_CENTER_LIMITS.leftBodyTwoCol;
  const leftBody = cleanField(obj.leftBody, leftBodyMax, true);
  const rightTitle =
    layout === 'two-column' ? cleanField(obj.rightTitle, INFO_CENTER_LIMITS.rightTitle, false) : '';
  const rightBody =
    layout === 'two-column' ? cleanField(obj.rightBody, INFO_CENTER_LIMITS.rightBody, true) : '';

  const tickerItems: string[] = [];
  if (Array.isArray(obj.tickerItems)) {
    for (const entry of obj.tickerItems) {
      if (tickerItems.length >= INFO_CENTER_LIMITS.maxTickerItems) break;
      const cleaned = cleanField(entry, INFO_CENTER_LIMITS.tickerItem, false);
      if (cleaned) tickerItems.push(cleaned);
    }
  }

  const candidate: InfoCenterNotice = {
    layout,
    ...(stationLabel ? { stationLabel } : {}),
    ...(leftTitle ? { leftTitle } : {}),
    ...(leftBody ? { leftBody } : {}),
    ...(rightTitle ? { rightTitle } : {}),
    ...(rightBody ? { rightBody } : {}),
    ...(tickerItems.length > 0 ? { tickerItems } : {}),
  };

  if (!hasCustomInfoCenterContent(candidate)) {
    return null;
  }

  const rawUpdatedBy = meta?.updatedByName ?? obj.updatedByName;
  const updatedByName = cleanField(rawUpdatedBy, INFO_CENTER_LIMITS.updatedByName, false);
  if (updatedByName) {
    candidate.updatedByName = updatedByName;
  }

  const rawUpdatedAt = meta?.updatedAt ?? obj.updatedAt;
  if (typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0) {
    candidate.updatedAt = Math.floor(rawUpdatedAt);
  }

  return candidate;
}

export interface InfoCenterPreset {
  id: string;
  labelVi: string;
  labelEn: string;
  notice: InfoCenterNotice;
}

export const INFO_CENTER_PRESETS: InfoCenterPreset[] = [
  {
    id: 'classroom',
    labelVi: 'Thông báo lớp học',
    labelEn: 'Class Notice',
    notice: {
      layout: 'two-column',
      stationLabel: 'PHÒNG HỌC NHÓM',
      leftTitle: 'Mục tiêu buổi học',
      leftBody: 'Hoàn thành bài tập chương hiện tại và ghi chú câu hỏi trực tiếp lên bảng trắng.',
      rightTitle: 'Nội quy tương tác',
      rightBody: 'Giữ trật tự khi thảo luận, dùng Emoji hoặc Chat để giơ tay phát biểu.',
      tickerItems: [
        'Nhắc nhở: Nghỉ giải lao 5 phút sau mỗi 25 phút tập trung (Pomodoro).',
        'Mẹo: Bấm phím V để chọn/chỉnh sửa ghi chú, phím B để viết nhanh lên bảng.',
      ],
    },
  },
  {
    id: 'study-chill',
    labelVi: 'Study With Me',
    labelEn: 'Study With Me',
    notice: {
      layout: 'banner',
      stationLabel: 'STUDY WITH ME',
      leftTitle: 'Chào mừng tới không gian tự học tập trung!',
      leftBody:
        'Chọn một góc bảng yên tĩnh, viết mục tiêu 45 phút của bạn lên Sticky Note và bật nhạc Lo-Fi cùng mọi người nhé.',
      tickerItems: [
        'Focus Session: Hạn chế vẽ đè lên khu vực ghi chép của bạn học khác.',
        'Đừng quên uống nước và thả tim khích lệ những bài ghi chép đẹp trên bảng!',
      ],
    },
  },
  {
    id: 'event',
    labelVi: 'Sự kiện / Thông báo',
    labelEn: 'Announcement',
    notice: {
      layout: 'banner',
      stationLabel: 'THÔNG BÁO MỚI',
      leftTitle: 'Thông báo quan trọng từ Quản trị viên',
      leftBody:
        'Phòng đang diễn ra hoạt động giao lưu vẽ & học nhóm. Mọi người tập trung trước sảnh INFO CENTER để nhận hướng dẫn chi tiết.',
      tickerItems: [
        'Sự kiện đang diễn ra — hãy chụp lại tác phẩm của bạn trước khi rời phòng!',
      ],
    },
  },
];
