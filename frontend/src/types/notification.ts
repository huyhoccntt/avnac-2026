export type NoticeKind = 'system' | 'friends' | 'notri' | 'room';

export interface WorldNotice {
  id: string;
  kind: NoticeKind;
  message: string;
  createdAt: number;
}

export interface NoticeDelivery {
  recipientId: string | null;
  items: WorldNotice[];
  live: boolean;
}

export type PublishNotice = (recipientId: string | null, kind: NoticeKind, message: string) => void;
export const INBOX_LIMIT = 30;
