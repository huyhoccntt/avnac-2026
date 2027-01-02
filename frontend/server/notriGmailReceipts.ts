import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { AccountDatabase, AccountUserRecord } from './accountDatabase.ts';
import { bankConfig } from './notriPayments.ts';
import type { PublishNotice } from '../src/types/notification.ts';
import type { StoredGmailReceipt } from './notriGmailStore.ts';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const CAKE_SENDER = 'no-reply@cake.vn';
const VCB_SENDERS = [
  'vcbdigibank@info.vietcombank.com.vn',
  'vcbbanking@info.vietcombank.com.vn',
];
const DEFAULT_BANK_SENDERS = [CAKE_SENDER, ...VCB_SENDERS];
const CODE_PATTERN = /\bANVA[A-F0-9]{12}\b/gi;
const POLL_INTERVAL_MS = 60_000;
const STATE_TTL_MS = 10 * 60_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function resolveAllowedVcbSenders(env: NodeJS.ProcessEnv = process.env): string[] {
  const bin = env.NOTRI_BANK_BIN?.trim() ?? '';
  const baseSenders = bin === '546034'
    ? [CAKE_SENDER]
    : bin === '970436'
      ? VCB_SENDERS
      : DEFAULT_BANK_SENDERS;
  const extra = [env.GMAIL_BANK_SENDERS ?? '', env.GMAIL_VCB_SENDERS ?? '']
    .join(',')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(item => EMAIL_PATTERN.test(item));
  return Array.from(new Set([...baseSenders, ...extra]));
}

export const resolveAllowedBankSenders = resolveAllowedVcbSenders;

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
type GmailBody = { data?: string; size?: number };
type GmailPart = {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: GmailBody;
  parts?: GmailPart[];
  data?: string;
};
type GmailMessage = {
  id?: string;
  internalDate?: string;
  payload?: GmailPart;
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

function stripZeroWidth(value: string): string {
  return value.replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function cleanHtml(value: string): string {
  return stripZeroWidth(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/\r?\n/g, ' ')
      .replace(/<(?:br|\/p|\/div|\/tr|\/td|\/th|\/li)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&shy;/gi, '')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'"),
  )
    .replace(/[\t\r ]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim();
}

function cleanPlainText(value: string): string {
  return stripZeroWidth(value.replace(/\r\n?/g, '\n'))
    .replace(/[\t ]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim();
}

function cleanPart(part?: GmailPart): string {
  if (!part) return '';
  const segments: string[] = [];
  const encoded = part.body?.data ?? part.data;
  if (encoded) {
    const raw = decodeBase64Url(encoded);
    const isHtml = (part.mimeType ?? '').toLowerCase().includes('html') ||
      /<(?:html|body|table|tr|td|div|p|br)\b/i.test(raw);
    const cleaned = isHtml ? cleanHtml(raw) : cleanPlainText(raw);
    if (cleaned) segments.push(cleaned);
  }
  for (const child of part.parts ?? []) {
    const cleanedChild = cleanPart(child);
    if (cleanedChild) segments.push(cleanedChild);
  }
  return segments.join('\n');
}

function normalizedText(message: GmailMessage): string {
  return cleanPart(message.payload).trim();
}

function findRowValue(text: string, labels: string[]): string | null {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const normalizedLabels = labels.map(label => label.toLocaleLowerCase('vi-VN'));
  const isLabelOnly = (candidate: string) => {
    const lower = candidate.toLocaleLowerCase('vi-VN');
    return normalizedLabels.some(label => lower === label || lower.startsWith(label + ' ') || lower.startsWith(label + '/'));
  };
  for (const matched of normalizedLabels) {
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const current = line.toLocaleLowerCase('vi-VN');
      const matchIdx = current.indexOf(matched);
      if (matchIdx === -1) continue;
      const afterMatch = line.slice(matchIdx + matched.length);
      const inlineMatch = afterMatch.match(/^(?:\s*\/\s*[^:]+)?\s*[:–—-]\s*(.+)$/);
      if (inlineMatch) {
        const inlineValue = inlineMatch[1].trim();
        if (inlineValue && !isLabelOnly(inlineValue)) return inlineValue;
      }
      for (let next = index + 1; next < Math.min(lines.length, index + 4); next++) {
        const candidate = lines[next];
        if (isLabelOnly(candidate)) continue;
        if (candidate) return candidate;
      }
    }
  }
  return null;
}

function parseAmount(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^[-−]/.test(trimmed)) return null;
  const digits = trimmed.match(/\d[\d.,\s]*/)?.[0]?.replace(/\D/g, '') ?? '';
  const amount = Number(digits);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function parseBookedAt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const timeFirst = value.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?[^\d]*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (timeFirst) {
    const [, hour, minute, second = '00', day, month, year] = timeFirst;
    const timestamp = Date.parse(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute}:${second}+07:00`);
    return Number.isFinite(timestamp) ? timestamp : fallback;
  }
  const dateFirst = value.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})[^\d]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (dateFirst) {
    const [, day, month, year, hour, minute, second = '00'] = dateFirst;
    const timestamp = Date.parse(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hour.padStart(2, '0')}:${minute}:${second}+07:00`);
    return Number.isFinite(timestamp) ? timestamp : fallback;
  }
  return fallback;
}

export function parseVcbReceipt(message: GmailMessage, allowedSenders: string[] = DEFAULT_BANK_SENDERS): ParsedVcbReceipt | null {
  const id = message.id?.trim() ?? '';
  const payload = message.payload;
  if (!id || !payload) return null;
  const rawHeaders = payload.headers ?? [];
  const getHeader = (name: string) => rawHeaders.find(header => (header.name ?? '').toLowerCase() === name)?.value ?? '';
  const authResults = rawHeaders
    .filter(header => (header.name ?? '').toLowerCase() === 'authentication-results')
    .map(header => header.value ?? '')
    .join('\n');
  const senderHeader = getHeader('from');
  const sender = senderHeader.match(/<([^<>]+)>/)?.[1]?.trim().toLowerCase() ?? senderHeader.trim().toLowerCase();
  const allowed = new Set(allowedSenders.map(item => item.trim().toLowerCase()));
  if (!allowed.has(sender)) return null;
  const subject = getHeader('subject').slice(0, 256);
  const text = normalizedText(message);
  const structuredAmount = findRowValue(text, ['Số tiền ghi có', 'Số tiền giao dịch', 'Số tiền', 'Credit Amount', 'Amount']);
  const creditFallback = text.match(/\+\s*(\d[\d.,]*)\s*(?:VND|VNĐ|đ)\b/i)?.[1] ?? null;
  const amount = structuredAmount !== null ? parseAmount(structuredAmount) : parseAmount(creditFallback);
  const structuredAccount = findRowValue(text, [
    'Tài khoản người hưởng',
    'Tài khoản ghi có',
    'Tài khoản nhận tiền',
    'Tài khoản nhận',
    'Tài khoản thụ hưởng',
    'Tài khoản đích',
    'Số tài khoản nhận',
    'Số tài khoản',
    'Credit Account',
    'Account Number',
  ]);
  const accountFallback = text.match(/(?:TK\s*VCB|Tài\s*khoản(?:\s*ghi\s*có|\s*nhận(?:\s*tiền)?)?)\s*[:#]?\s*(\d{6,19})/i)?.[1] ?? '';
  const rawAccount = structuredAccount ?? accountFallback;
  const beneficiaryAccount = rawAccount.match(/\d{6,19}/)?.[0] ?? rawAccount.replace(/\D/g, '');
  let description = findRowValue(text, [
    'Nội dung chuyển tiền',
    'Nội dung giao dịch',
    'Nội dung',
    'Lời nhắn',
    'Details of Payment',
    'Description',
    'Remark',
  ]) ?? '';
  if (!description) {
    const fullCodes = text.toUpperCase().match(CODE_PATTERN) ?? [];
    if (fullCodes.length === 1) {
      const targetCode = fullCodes[0];
      description = text.split(/\n+/).map(line => line.trim()).find(line => line.toUpperCase().includes(targetCode)) ?? '';
    }
  }
  const structuredRef = findRowValue(text, ['Số lệnh giao dịch', 'Mã giao dịch', 'Số tham chiếu', 'Order Number', 'Transaction ID', 'Reference Number']) ?? '';
  const refFallback = text.match(/\b(?:Ref|MBVCB|FT)[.\s:/-]*([A-Za-z0-9._:/-]{4,64})/i)?.[1] ?? '';
  const bankReference = structuredRef || refFallback;
  const structuredDate = findRowValue(text, [
    'Ngày, giờ giao dịch',
    'Ngày giờ giao dịch',
    'Thời gian giao dịch',
    'Ngày giao dịch',
    'Trans. Date, Time',
    'Transaction Date',
  ]);
  const dateFallback = structuredDate ?? text;
  const codes = description.toUpperCase().match(CODE_PATTERN) ?? [];
  const receivedAt = Number(message.internalDate);
  if (amount === null || !Number.isSafeInteger(amount) || amount <= 0 || !beneficiaryAccount || !description || codes.length !== 1 ||
      !Number.isFinite(receivedAt) || receivedAt <= 0) return null;
  const reference = bankReference.replace(/[^A-Za-z0-9._:/-]/g, '').slice(0, 100);
  return {
    sender,
    subject,
    receivedAt,
    bookedAt: parseBookedAt(dateFallback, receivedAt),
    amount,
    beneficiaryAccount,
    description: description.slice(0, 1024),
    transactionId: reference || `gmail-${id}`,
    authPass: /(?:^|[;\s])dkim=pass(?:[;\s]|$)/i.test(authResults) && /(?:^|[;\s])spf=pass(?:[;\s]|$)/i.test(authResults),
  };
}

export const parseBankReceipt = parseVcbReceipt;

export class NotriGmailReceiptService {
  private readonly states = new Map<string, { adminId: string; expiresAt: number }>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private lastPollAt = 0;
  private activePollPromise: Promise<number> | null = null;
  private lastPollState: 'idle' | 'ok' | 'reauth' | 'error' = 'idle';
  private lastPollSummary: string | null = null;
  private cachedAccessToken = '';
  private accessTokenExpiresAt = 0;
  private readonly db: AccountDatabase;
  private readonly publish: PublishNotice;
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher: typeof fetch;
  private readonly onPaid?: (user: AccountUserRecord) => void;

  constructor(
    db: AccountDatabase,
    publish: PublishNotice,
    env: NodeJS.ProcessEnv = process.env,
    fetcher: typeof fetch = fetch,
    onPaid?: (user: AccountUserRecord) => void,
  ) {
    this.db = db;
    this.publish = publish;
    this.env = env;
    this.fetcher = fetcher;
    this.onPaid = onPaid;
  }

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
      lastPollSummary: this.lastPollSummary,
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
    url.searchParams.set('prompt', 'select_account consent');
    url.searchParams.set('login_hint', config.expectedEmail);
    url.searchParams.set('state', state);
    return url.toString();
  }

  async completeAuthorization(state: string, code: string): Promise<{ email: string; adminId: string }> {
    const config = this.config();
    const pending = this.states.get(state);
    this.states.delete(state);
    const fail = (message: string, logReason: string): never => {
      console.error(`[notri-gmail] oauth-callback failed: ${logReason}`);
      throw new Error(message);
    };
    if (!config) {
      fail('Thiếu cấu hình Google OAuth trên máy chủ.', 'missing-config');
    }
    if (!pending || pending.expiresAt < Date.now()) {
      fail(
        'Phiên kết nối đã hết hạn hoặc máy chủ vừa khởi động lại. Hãy quay lại Anva World và bấm kết nối lại.',
        'expired-or-unknown-state',
      );
    }
    if (!this.db.getUserById(pending!.adminId)?.isAdmin || !/^[\w./~+=-]{8,2048}$/.test(code)) {
      fail('Yêu cầu OAuth không hợp lệ.', 'invalid-admin-or-code');
    }
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: config!.clientId, client_secret: config!.clientSecret, code,
        redirect_uri: config!.redirectUri, grant_type: 'authorization_code' }),
    });
    const token = await response.json().catch(() => ({})) as GoogleTokenResponse;
    if (!response.ok) {
      const reason = token.error || `HTTP ${response.status}`;
      fail(
        `Google từ chối mã OAuth (${reason}). Kiểm tra GMAIL_OAUTH_CLIENT_ID, GMAIL_OAUTH_CLIENT_SECRET và GMAIL_OAUTH_REDIRECT_URI.`,
        `token-exchange-${reason}`,
      );
    }
    if (!token.access_token || !token.refresh_token) {
      fail(
        'Google không cấp refresh_token. Hãy gỡ quyền ứng dụng tại myaccount.google.com/permissions rồi kết nối lại.',
        `missing-refresh-token hasAccess=${Boolean(token.access_token)} hasRefresh=${Boolean(token.refresh_token)}`,
      );
    }
    const profileResponse = await this.request('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = await profileResponse.json().catch(() => ({})) as { emailAddress?: string };
    if (!profileResponse.ok) {
      fail(
        `Không gọi được Gmail API (HTTP ${profileResponse.status}). Hãy kiểm tra đã bật "Gmail API" trong Google Cloud Console chưa.`,
        `gmail-profile-http-${profileResponse.status}`,
      );
    }
    const email = profile.emailAddress?.trim().toLowerCase() ?? '';
    if (email !== config!.expectedEmail) {
      fail(
        `Tài khoản Google vừa chọn (${email || 'không rõ'}) không khớp với GMAIL_EXPECTED_USER đã cấu hình trên VPS.`,
        'mailbox-mismatch',
      );
    }
    const encrypted = encryptGmailRefreshToken(token.refresh_token!, config!.encryptionKey);
    this.db.notriGmail.saveConnection({
      email, refreshTokenCiphertext: encrypted.ciphertext, refreshTokenIv: encrypted.iv,
      refreshTokenTag: encrypted.tag, connectedAt: Date.now(),
    });
    this.cachedAccessToken = token.access_token!;
    this.accessTokenExpiresAt = Date.now() + Math.max(60, token.expires_in ?? 3600) * 1000;
    this.lastPollState = 'idle';
    void this.pollOnce();
    return { email, adminId: pending!.adminId };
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
    this.interval = setInterval(() => { void this.pollIfPendingOrders(); }, POLL_INTERVAL_MS);
    this.interval.unref?.();
    void this.pollIfPendingOrders();
  }

  async pollIfPendingOrders(): Promise<number> {
    const bank = bankConfig(this.env);
    if (!bank || !this.db.notriPayments.hasActivePendingOrder(bank.destination)) return 0;
    return this.pollOnce();
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  async pollNowIfStale(minIntervalMs = 10_000): Promise<{ scanned: number; throttled: boolean }> {
    if (this.activePollPromise) {
      const scanned = await this.activePollPromise;
      return { scanned, throttled: false };
    }
    if (this.lastPollAt > 0 && Date.now() - this.lastPollAt < minIntervalMs) {
      return { scanned: 0, throttled: true };
    }
    const scanned = await this.pollOnce();
    return { scanned, throttled: false };
  }

  async pollOnce(): Promise<number> {
    if (this.activePollPromise) return this.activePollPromise;
    const config = this.config();
    const connection = this.db.notriGmail.connection();
    const bank = bankConfig(this.env);
    if (!config || !connection || !bank || this.polling) return 0;
    this.polling = true;
    const run = (async () => {
      try {
        const accessToken = await this.getAccessToken(config, connection);
        if (!accessToken) return 0;
        const allowedSenders = resolveAllowedVcbSenders(this.env);
        const fromQuery = allowedSenders.length === 1
          ? `from:${allowedSenders[0]}`
          : `from:(${allowedSenders.join(' OR ')})`;
        const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
        listUrl.searchParams.set('q', `${fromQuery} newer_than:7d`);
        listUrl.searchParams.set('maxResults', '50');
        const listResponse = await this.request(listUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
        if (!listResponse.ok) {
          this.lastPollSummary = `Lỗi Gmail API (HTTP ${listResponse.status}) khi tải danh sách thư.`;
          throw new Error(`Gmail message list failed (${listResponse.status}).`);
        }
        const list = await listResponse.json() as GmailMessageList;
        const threshold = Math.max(connection.connectedAt - 15 * 60_000, (connection.lastCheckedAt ?? connection.connectedAt) - 60 * 60_000);
        let added = 0;
        let fetched = 0;
        let alreadySeen = 0;
        let unparsed = 0;
        let oldSkipped = 0;
        let accountMismatch = 0;
        let orderUnmatched = 0;
        let autoApproved = 0;
        let queuedForReview = 0;
        for (const item of list.messages ?? []) {
          const id = item.id?.trim();
          if (!id || id.length > 256) continue;
          if (this.db.notriGmail.hasReceipt(id)) { alreadySeen += 1; continue; }
          fetched += 1;
          const messageUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
          const messageResponse = await this.request(messageUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
          if (!messageResponse.ok) { unparsed += 1; continue; }
          const message = await messageResponse.json() as GmailMessage;
          const parsed = parseVcbReceipt(message, allowedSenders);
          if (!parsed) { unparsed += 1; continue; }
          if (parsed.receivedAt < threshold) { oldSkipped += 1; continue; }
          if (parsed.beneficiaryAccount !== bank.accountNumber) {
            accountMismatch += 1;
            console.log(`[notri-gmail] skipped bin=${bank.bin} reason=account-mismatch msg=${id.slice(0, 12)}`);
            continue;
          }
          const code = parsed.description.toUpperCase().match(CODE_PATTERN)?.[0];
          if (!code) { unparsed += 1; continue; }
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
          if (!this.db.notriGmail.queueReceipt(receipt, bank.destination)) {
            orderUnmatched += 1;
            console.log(`[notri-gmail] skipped bin=${bank.bin} order=${code} reason=order-unmatched`);
            continue;
          }
          added += 1;
          if (config.autoApprove && parsed.authPass) {
            const result = this.review(id, true);
            if (result.outcome === 'paid') {
              autoApproved += 1;
              console.log(`[notri-gmail] auto-approved bin=${bank.bin} order=${code}`);
              if (result.user) this.publish(result.user.id, 'notri', 'Thanh toán thành công. NOTRI đã kích hoạt.');
              for (const adminId of this.db.notriCoupons.adminUserIds()) {
                this.publish(adminId, 'notri', `Đã tự xác nhận thanh toán ${parsed.amount.toLocaleString('vi-VN')} ₫ · đơn ${code}.`);
              }
              continue;
            }
            if (result.outcome === 'duplicate') continue;
          }
          queuedForReview += 1;
          console.log(`[notri-gmail] queued-for-review bin=${bank.bin} order=${code} authPass=${parsed.authPass}`);
          for (const adminId of this.db.notriCoupons.adminUserIds()) {
            this.publish(adminId, 'notri', `Có giao dịch cần đối chiếu: ${parsed.amount.toLocaleString('vi-VN')} ₫ · đơn ${code}.`);
          }
        }
        const total = (list.messages ?? []).length;
        const details: string[] = [];
        if (autoApproved) details.push(`tự duyệt ${autoApproved}`);
        if (queuedForReview) details.push(`chờ duyệt ${queuedForReview}`);
        if (accountMismatch) details.push(`lệch STK ${accountMismatch}`);
        if (orderUnmatched) details.push(`không khớp đơn ${orderUnmatched}`);
        if (oldSkipped) details.push(`thư cũ ${oldSkipped}`);
        if (unparsed) details.push(`bỏ qua/không hợp lệ ${unparsed}`);
        this.lastPollSummary = total === 0
          ? `Không có thư mới từ ngân hàng (${bank.bankName}).`
          : `Quét ${total} thư (mới ${fetched}, đã xử lý ${alreadySeen})${details.length ? ' · ' + details.join(' · ') : ''}.`;
        if (fetched > 0) {
          console.log(`[notri-gmail] bin=${bank.bin} total=${total} fetched=${fetched} auto=${autoApproved} review=${queuedForReview} mismatch=${accountMismatch} unmatched=${orderUnmatched} old=${oldSkipped} unparsed=${unparsed}`);
        }
        this.db.notriGmail.setLastCheckedAt(Date.now());
        this.lastPollState = 'ok';
        return added;
      } catch (err) {
        this.lastPollState = 'error';
        if (!this.lastPollSummary?.startsWith('Lỗi Gmail API')) {
          this.lastPollSummary = `Lỗi khi quét Gmail: ${err instanceof Error ? err.message.slice(0, 120) : 'không rõ nguyên nhân'}`;
        }
        return 0;
      } finally {
        this.lastPollAt = Date.now();
        this.polling = false;
        this.activePollPromise = null;
      }
    })();
    this.activePollPromise = run;
    return run;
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
    if (receipt.receivedAt < receipt.orderCreatedAt - 60_000) return { outcome: 'outside-window' };
    const now = Date.now();
    let bookedAt = receipt.bookedAt < receipt.orderCreatedAt &&
      receipt.bookedAt >= receipt.orderCreatedAt - 60_000
      ? receipt.orderCreatedAt
      : receipt.bookedAt;
    if (bookedAt > now && bookedAt <= now + 120_000) bookedAt = now;
    const txPrefix = bank.bin === '546034' ? 'cake-email' : 'vcb-email';
    const settled = this.db.notriPayments.settle(bank, {
      transactionId: `${txPrefix}:${receipt.transactionId}`.slice(0, 128),
      bin: bank.bin,
      accountNumber: bank.accountNumber,
      direction: 'credit',
      status: 'booked',
      currency: 'VND',
      amount: receipt.amount,
      description: receipt.description,
      bookedAt,
    }, now);
    if (settled.outcome !== 'paid' && settled.outcome !== 'duplicate') return { outcome: settled.outcome };
    this.db.notriGmail.markReviewed(messageId, 'approved');
    const user = settled.userId ? this.db.getUserById(settled.userId) ?? undefined : undefined;
    if (settled.outcome === 'paid' && user) this.onPaid?.(user);
    return { outcome: settled.outcome, user };
  }
}
