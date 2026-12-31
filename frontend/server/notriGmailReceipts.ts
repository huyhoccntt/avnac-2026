import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { AccountDatabase, AccountUserRecord } from './accountDatabase.ts';
import { bankConfig } from './notriPayments.ts';
import type { PublishNotice } from '../src/types/notification.ts';
import type { StoredGmailReceipt } from './notriGmailStore.ts';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const VCB_SENDER = 'vcbdigibank@info.vietcombank.com.vn';
const CODE_PATTERN = /\bANVA[A-F0-9]{12}\b/gi;
const POLL_INTERVAL_MS = 60_000;
const STATE_TTL_MS = 10 * 60_000;

type GmailReceiptConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  expectedEmail: string;
  encryptionKey: Buffer;
  autoApprove: boolean;
};

type GoogleTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
};

type GmailMessageList = { messages?: Array<{ id?: string }> };
type GmailHeader = { name?: string; value?: string };
type GmailBody = { data?: string; parts?: GmailBody[]; mimeType?: string };
type GmailMessage = {
  id?: string;
  internalDate?: string;
  payload?: { headers?: GmailHeader[]; body?: GmailBody; parts?: GmailBody[] };
};

export interface ParsedVcbReceipt {
  sender: string;
  subject: string;
  receivedAt: number;
  bookedAt: number;
  amount: number;
  beneficiaryAccount: string;
  description: string;
  transactionId: string;
  authPass: boolean;
}

function resolveConfig(env: NodeJS.ProcessEnv): GmailReceiptConfig | null {
  const clientId = env.GMAIL_OAUTH_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.GMAIL_OAUTH_CLIENT_SECRET?.trim() ?? '';
  const redirectUri = env.GMAIL_OAUTH_REDIRECT_URI?.trim() ?? '';
  const expectedEmail = (env.GMAIL_EXPECTED_USER?.trim() ?? '').toLowerCase();
  const key = env.GMAIL_TOKEN_ENCRYPTION_KEY?.trim() ?? '';
  if (!clientId || !clientSecret || !redirectUri || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expectedEmail) || !/^[a-f\d]{64}$/i.test(key)) {
    return null;
  }
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return null;
  } catch {
    return null;
  }
  const autoApprove = !['false', '0', 'no', 'off'].includes((env.GMAIL_AUTO_APPROVE ?? '').trim().toLowerCase());
  return { clientId, clientSecret, redirectUri, expectedEmail, encryptionKey: Buffer.from(key, 'hex'), autoApprove };
}

export function encryptGmailRefreshToken(token: string, key: Buffer) {
  if (key.length !== 32 || token.length < 20 || token.length > 4096) throw new Error('Invalid Gmail token configuration.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function decryptGmailRefreshToken(ciphertext: string, iv: string, tag: string, key: Buffer): string {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function cleanHtml(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/tr|\/td|\/th|\/li)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[\t\r ]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim();
}

function collectBody(body?: GmailBody): string {
  if (!body) return '';
  const own = body.data ? decodeBase64Url(body.data) : '';
  return [own, ...(body.parts ?? []).map(collectBody)].filter(Boolean).join('\n');
}

function normalizedText(message: GmailMessage): string {
  const payload = message.payload;
  const allParts = [...(payload?.parts ?? []), ...(payload?.body ? [payload.body] : [])];
  const html = allParts.map(collectBody).join('\n');
  return cleanHtml(html);
}

function findRowValue(text: string, labels: string[]): string | null {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const normalizedLabels = labels.map(label => label.toLocaleLowerCase('vi-VN'));
  for (let index = 0; index < lines.length; index++) {
    const current = lines[index].toLocaleLowerCase('vi-VN');
    if (!normalizedLabels.some(label => current.includes(label))) continue;
    for (let next = index + 1; next < Math.min(lines.length, index + 4); next++) {
      const candidate = lines[next];
      const normalizedCandidate = candidate.toLocaleLowerCase('vi-VN');
      if (normalizedLabels.some(label => normalizedCandidate === label || normalizedCandidate.startsWith(label + ' '))) continue;
      if (candidate) return candidate;
    }
  }
  return null;
}

function parseAmount(value: string | null): number | null {
  if (!value) return null;
  const digits = value.match(/\d[\d.,\s]*/)?.[0]?.replace(/\D/g, '') ?? '';
  const amount = Number(digits);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function parseBookedAt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const match = value.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?[^\d]*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!match) return fallback;
  const [, hour, minute, second = '00', day, month, year] = match;
  const timestamp = Date.parse(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute}:${second}+07:00`);
  return Number.isFinite(timestamp) ? timestamp : fallback;
}

export function parseVcbReceipt(message: GmailMessage): ParsedVcbReceipt | null {
  const id = message.id?.trim() ?? '';
  const payload = message.payload;
  if (!id || !payload) return null;
  const headers = new Map((payload.headers ?? []).map(header => [(header.name ?? '').toLowerCase(), header.value ?? '']));
  const senderHeader = headers.get('from') ?? '';
  const sender = senderHeader.match(/<([^<>]+)>/)?.[1]?.trim().toLowerCase() ?? senderHeader.trim().toLowerCase();
  if (sender !== VCB_SENDER) return null;
  const subject = (headers.get('subject') ?? '').slice(0, 256);
  const authResults = headers.get('authentication-results') ?? '';
  const text = normalizedText(message);
  const amount = parseAmount(findRowValue(text, ['Số tiền', 'Amount']));
  const beneficiaryAccount = (findRowValue(text, ['Tài khoản người hưởng', 'Credit Account']) ?? '').replace(/\D/g, '');
  const description = findRowValue(text, ['Nội dung chuyển tiền', 'Details of Payment']) ?? '';
  const bankReference = findRowValue(text, ['Số lệnh giao dịch', 'Order Number']) ?? '';
  const transactionDate = findRowValue(text, ['Ngày, giờ giao dịch', 'Trans. Date, Time']) ?? '';
  const codes = description.toUpperCase().match(CODE_PATTERN) ?? [];
  const receivedAt = Number(message.internalDate);
  if (amount === null || !Number.isSafeInteger(amount) || amount <= 0 || !beneficiaryAccount || !description || codes.length !== 1 ||
      !Number.isFinite(receivedAt) || receivedAt <= 0) return null;
  const reference = bankReference.replace(/[^A-Za-z0-9._:/-]/g, '').slice(0, 100);
  return {
    sender,
    subject,
    receivedAt,
    bookedAt: parseBookedAt(transactionDate, receivedAt),
    amount,
    beneficiaryAccount,
    description: description.slice(0, 1024),
    transactionId: reference || `gmail-${id}`,
    authPass: /(?:^|[;\s])dkim=pass(?:[;\s]|$)/i.test(authResults) && /(?:^|[;\s])spf=pass(?:[;\s]|$)/i.test(authResults),
  };
}

export class NotriGmailReceiptService {
  private readonly states = new Map<string, { adminId: string; expiresAt: number }>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private lastPollState: 'idle' | 'ok' | 'reauth' | 'error' = 'idle';
  private cachedAccessToken = '';
  private accessTokenExpiresAt = 0;

  constructor(
    private readonly db: AccountDatabase,
    private readonly publish: PublishNotice,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private config() { return resolveConfig(this.env); }

  status() {
    const config = this.config();
    const connection = this.db.notriGmail.connection();
    const bankReady = Boolean(bankConfig(this.env));
    return {
      configured: Boolean(config),
      connected: Boolean(config && connection),
      email: config && connection ? connection.email : null,
      lastCheckedAt: connection?.lastCheckedAt ?? null,
      pollIntervalSeconds: POLL_INTERVAL_MS / 1000,
      autoApprove: config?.autoApprove ?? false,
      state: !config ? 'needs-server-config' : !connection ? 'disconnected' : !bankReady ? 'needs-payment-config' : this.lastPollState,
    };
  }

  beginAuthorization(adminId: string): string | null {
    const config = this.config();
    if (!config) return null;
    const now = Date.now();
    for (const [state, item] of this.states) if (item.expiresAt <= now) this.states.delete(state);
    const state = randomBytes(32).toString('base64url');
    this.states.set(state, { adminId, expiresAt: now + STATE_TTL_MS });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', GMAIL_SCOPE);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set('login_hint', config.expectedEmail);
    url.searchParams.set('state', state);
    return url.toString();
  }

  async completeAuthorization(state: string, code: string): Promise<{ email: string; adminId: string }> {
    const config = this.config();
    const pending = this.states.get(state);
    this.states.delete(state);
    if (!config || !pending || pending.expiresAt < Date.now() || !this.db.getUserById(pending.adminId)?.isAdmin ||
        !/^[\w./~+-]{8,2048}$/.test(code)) {
      throw new Error('OAuth request expired or is invalid.');
    }
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, code,
        redirect_uri: config.redirectUri, grant_type: 'authorization_code' }),
    });
    const token = await response.json() as GoogleTokenResponse;
    if (!response.ok || !token.access_token || !token.refresh_token) throw new Error('Google did not return a usable offline authorization.');
    const profileResponse = await this.request('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = await profileResponse.json() as { emailAddress?: string };
    const email = profile.emailAddress?.trim().toLowerCase() ?? '';
    if (!profileResponse.ok || email !== config.expectedEmail) throw new Error('The connected Google account is not the configured mailbox.');
    const encrypted = encryptGmailRefreshToken(token.refresh_token, config.encryptionKey);
    this.db.notriGmail.saveConnection({
      email, refreshTokenCiphertext: encrypted.ciphertext, refreshTokenIv: encrypted.iv,
      refreshTokenTag: encrypted.tag, connectedAt: Date.now(),
    });
    this.cachedAccessToken = token.access_token;
    this.accessTokenExpiresAt = Date.now() + Math.max(60, token.expires_in ?? 3600) * 1000;
    this.lastPollState = 'idle';
    return { email, adminId: pending.adminId };
  }

  async disconnect(): Promise<void> {
    const config = this.config();
    const connection = this.db.notriGmail.connection();
    if (config && connection) {
      try {
        const refreshToken = decryptGmailRefreshToken(connection.refreshTokenCiphertext,
          connection.refreshTokenIv, connection.refreshTokenTag, config.encryptionKey);
        await this.request('https://oauth2.googleapis.com/revoke', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: refreshToken }),
        });
      } catch {
        // Local access is removed even when Google's revoke endpoint is unavailable.
      }
    }
    this.db.notriGmail.disconnect();
    this.cachedAccessToken = '';
    this.accessTokenExpiresAt = 0;
    this.lastPollState = 'idle';
  }

  start(): void {
    if (this.interval) return;
    this.interval = setInterval(() => { void this.pollOnce(); }, POLL_INTERVAL_MS);
    this.interval.unref?.();
    void this.pollOnce();
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  async pollOnce(): Promise<number> {
    const config = this.config();
    const connection = this.db.notriGmail.connection();
    const bank = bankConfig(this.env);
    if (!config || !connection || !bank || this.polling) return 0;
    this.polling = true;
    try {
      const accessToken = await this.getAccessToken(config, connection);
      if (!accessToken) return 0;
      const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
      listUrl.searchParams.set('q', `from:${VCB_SENDER} newer_than:7d`);
      listUrl.searchParams.set('maxResults', '50');
      const listResponse = await this.request(listUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
      const list = await listResponse.json() as GmailMessageList;
      if (!listResponse.ok) throw new Error('Gmail message list failed.');
      const threshold = Math.max(connection.connectedAt, (connection.lastCheckedAt ?? connection.connectedAt) - 120_000);
      let added = 0;
      for (const item of list.messages ?? []) {
        const id = item.id?.trim();
        if (!id || id.length > 256 || this.db.notriGmail.hasReceipt(id)) continue;
        const messageUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
        const messageResponse = await this.request(messageUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!messageResponse.ok) continue;
        const message = await messageResponse.json() as GmailMessage;
        const parsed = parseVcbReceipt(message);
        if (!parsed || parsed.receivedAt < threshold || parsed.beneficiaryAccount !== bank.accountNumber) continue;
        const code = parsed.description.toUpperCase().match(CODE_PATTERN)?.[0];
        if (!code) continue;
        const receipt: StoredGmailReceipt = {
          messageId: id,
          transactionId: parsed.transactionId,
          sender: parsed.sender,
          subject: parsed.subject,
          receivedAt: parsed.receivedAt,
          bookedAt: parsed.bookedAt,
          amount: parsed.amount,
          description: parsed.description,
          orderCode: code,
          authPass: parsed.authPass,
        };
        if (!this.db.notriGmail.queueReceipt(receipt, bank.destination)) continue;
        added += 1;
        if (config.autoApprove && parsed.authPass && !parsed.transactionId.startsWith('gmail-')) {
          const result = this.review(id, true);
          if (result.outcome === 'paid') {
            if (result.user) this.publish(result.user.id, 'notri', 'Thanh toán thành công. NÔTRI đã kích hoạt.');
            for (const adminId of this.db.notriCoupons.adminUserIds()) {
              this.publish(adminId, 'notri', `Đã tự xác nhận thanh toán ${parsed.amount.toLocaleString('vi-VN')} ₫ · đơn ${code}.`);
            }
            continue;
          }
          if (result.outcome === 'duplicate') continue;
        }
        for (const adminId of this.db.notriCoupons.adminUserIds()) {
          this.publish(adminId, 'notri', `Có giao dịch cần đối chiếu: ${parsed.amount.toLocaleString('vi-VN')} ₫ · đơn ${code}.`);
        }
      }
      this.db.notriGmail.setLastCheckedAt(Date.now());
      this.lastPollState = 'ok';
      return added;
    } catch {
      this.lastPollState = 'error';
      return 0;
    } finally {
      this.polling = false;
    }
  }

  private async getAccessToken(config: GmailReceiptConfig, connection: NonNullable<ReturnType<AccountDatabase['notriGmail']['connection']>>): Promise<string | null> {
    if (this.cachedAccessToken && this.accessTokenExpiresAt > Date.now() + 60_000) return this.cachedAccessToken;
    const refreshToken = decryptGmailRefreshToken(connection.refreshTokenCiphertext,
      connection.refreshTokenIv, connection.refreshTokenTag, config.encryptionKey);
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret,
        refresh_token: refreshToken, grant_type: 'refresh_token' }),
    });
    const token = await response.json() as GoogleTokenResponse;
    if (!response.ok || !token.access_token) {
      this.lastPollState = token.error === 'invalid_grant' ? 'reauth' : 'error';
      return null;
    }
    this.cachedAccessToken = token.access_token;
    this.accessTokenExpiresAt = Date.now() + Math.max(60, token.expires_in ?? 3600) * 1000;
    return token.access_token;
  }

  private request(input: RequestInfo | URL, init: RequestInit = {}) {
    return this.fetcher(input, { ...init, signal: AbortSignal.timeout(15_000) });
  }

  review(messageId: string, approve: boolean): { outcome: string; user?: AccountUserRecord } {
    const bank = bankConfig(this.env);
    if (!bank) return { outcome: 'disabled' };
    const receipt = this.db.notriGmail.pendingById(messageId);
    if (!receipt) return { outcome: 'missing' };
    if (!approve) {
      return { outcome: this.db.notriGmail.markReviewed(messageId, 'dismissed') ? 'dismissed' : 'missing' };
    }
    if (receipt.amount !== receipt.expectedAmount) {
      return { outcome: 'receipt-mismatch' };
    }
    if (receipt.receivedAt < receipt.orderCreatedAt) return { outcome: 'outside-window' };
    const bookedAt = receipt.bookedAt < receipt.orderCreatedAt &&
      receipt.bookedAt >= receipt.orderCreatedAt - 60_000
      ? receipt.orderCreatedAt
      : receipt.bookedAt;
    const settled = this.db.notriPayments.settle(bank, {
      transactionId: `vcb-email:${receipt.transactionId}`.slice(0, 128),
      bin: bank.bin,
      accountNumber: bank.accountNumber,
      direction: 'credit',
      status: 'booked',
      currency: 'VND',
      amount: receipt.amount,
      description: receipt.description,
      bookedAt,
    });
    if (settled.outcome !== 'paid' && settled.outcome !== 'duplicate') return { outcome: settled.outcome };
    this.db.notriGmail.markReviewed(messageId, 'approved');
    const user = settled.userId ? this.db.getUserById(settled.userId) ?? undefined : undefined;
    return { outcome: settled.outcome, user };
  }
}
