import nodemailer from 'nodemailer';

export interface PasswordResetEmailPayload {
  to: string;
  username: string;
  code: string;
  expiresMinutes: number;
}

export type PasswordResetMailSenderFn = (
  payload: PasswordResetEmailPayload
) => Promise<{ sent: boolean; provider: 'smtp' | 'resend' | 'unconfigured' }>;

interface SmtpResolvedConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

function resolveSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpResolvedConfig | null {
  const user = (env.SMTP_USER || '').trim();
  const pass = (env.SMTP_PASS || '').trim();
  if (!user || !pass) return null;

  let host = (env.SMTP_HOST || '').trim();
  if (!host && user.toLowerCase().endsWith('@gmail.com')) {
    host = 'smtp.gmail.com';
  }
  if (!host) return null;

  const rawPort = Number(env.SMTP_PORT || '');
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 465;
  const secureRaw = (env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureRaw === 'true' || secureRaw === '1' ? true : secureRaw === 'false' || secureRaw === '0' ? false : port === 465;
  const from = (env.SMTP_FROM || '').trim() || `Anva World <${user}>`;

  return { host, port, secure, user, pass, from };
}

function resolveResendConfig(env: NodeJS.ProcessEnv = process.env): { apiKey: string; from: string } | null {
  const apiKey = (env.RESEND_API_KEY || '').trim();
  const from = (env.SMTP_FROM || env.RESEND_FROM || '').trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

export function isPasswordResetMailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(resolveSmtpConfig(env) || resolveResendConfig(env));
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildResetEmailContent(payload: PasswordResetEmailPayload): {
  subject: string;
  text: string;
  html: string;
} {
  const safeUser = escapeHtml(payload.username);
  const safeCode = escapeHtml(payload.code);
  const subject = `[Anva World] Mã xác nhận đặt lại mật khẩu: ${payload.code}`;
  const text = [
    `Xin chào @${payload.username},`,
    '',
    'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Anva World của bạn.',
    `Mã xác nhận 6 chữ số của bạn là: ${payload.code}`,
    `Mã có hiệu lực trong ${payload.expiresMinutes} phút và chỉ dùng được một lần.`,
    '',
    'Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này — mật khẩu của bạn vẫn an toàn.',
    '— Anva World',
  ].join('\n');

  const html = `<!doctype html>
<html lang="vi">
  <body style="margin:0;padding:24px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border:1px solid #CBD5E1;">
      <div style="height:5px;background:#111827;display:flex;">
        <div style="width:96px;background:#2563EB;"></div>
        <div style="width:32px;background:#FACC15;"></div>
      </div>
      <div style="padding:24px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;color:#2563EB;text-transform:uppercase;">
          ANVA WORLD // BẢO MẬT TÀI KHOẢN
        </div>
        <h1 style="margin:8px 0 12px;font-size:20px;font-weight:800;color:#111827;">
          Đặt lại mật khẩu
        </h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
          Xin chào <strong>@${safeUser}</strong>,<br/>
          Nhập mã xác nhận bên dưới vào khung <em>Quên mật khẩu</em> trên Anva World để tạo mật khẩu mới:
        </p>
        <div style="margin:18px 0;padding:16px;background:#EFF6FF;border:1px solid #93C5FD;text-align:center;">
          <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:0.32em;color:#1D4ED8;">
            ${safeCode}
          </span>
        </div>
        <p style="margin:0 0 12px;font-size:12px;color:#475569;line-height:1.5;">
          Mã có hiệu lực trong <strong>${payload.expiresMinutes} phút</strong> và chỉ sử dụng được một lần.
        </p>
        <p style="margin:0;font-size:12px;color:#64748B;line-height:1.5;border-top:1px solid #E2E8F0;padding-top:12px;">
          Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này. Tài khoản của bạn vẫn an toàn.
        </p>
      </div>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  payload: PasswordResetEmailPayload
): Promise<{ sent: boolean; provider: 'smtp' | 'resend' | 'unconfigured' }> {
  const { subject, text, html } = buildResetEmailContent(payload);

  const smtp = resolveSmtpConfig();
  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 12_000,
    });
    await transporter.sendMail({
      from: smtp.from,
      to: payload.to,
      subject,
      text,
      html,
    });
    return { sent: true, provider: 'smtp' };
  }

  const resend = resolveResendConfig();
  if (resend) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [payload.to],
          subject,
          text,
          html,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Resend HTTP ${res.status}: ${body.slice(0, 160)}`);
      }
      return { sent: true, provider: 'resend' };
    } finally {
      clearTimeout(timer);
    }
  }

  return { sent: false, provider: 'unconfigured' };
}
