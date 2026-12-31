export const NOTRI_PRICE_VND = 19_000;
export const NOTRI_DAYS = 30;
export const NOTRI_PRO_PRICE_VND = 109_000;
export const NOTRI_PRO_DAYS = 365;
export type NotriPlan = 'notri' | 'notri_pro';

export interface NotriOrderInfo {
  code: string;
  amount: number;
  tier: NotriPlan;
  durationDays: number;
  expiresAt: number;
  serverTime: number;
}

export type NotriOrderStatus = NotriOrderInfo & (
  | { status: 'pending' }
  | { status: 'paid'; validUntil: string }
  | { status: 'expired' | 'review' }
);

export type NotriOrder = NotriOrderStatus & {
  transfer?: { bankName: string; accountNumber: string; accountName: string; qrImage: string };
};
