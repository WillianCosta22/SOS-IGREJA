import nodemailer from 'nodemailer';
import type { Env } from '../config/env.js';

export type EmailPurpose = 'verify_email' | 'reset_password';
export type EmailProvider = 'brevo' | 'resend' | 'smtp' | 'log';

export interface EmailMessage {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendResult {
  delivered: boolean;
  provider: EmailProvider;
}

export interface CapturedEmail {
  to: string;
  purpose: EmailPurpose;
  code: string;
  subject: string;
  at: number;
}

// Captura em memória usada apenas por testes automatizados e desenvolvimento local.
// Nunca é preenchida em produção e nunca é exposta em respostas HTTP.
const capturedEmails: CapturedEmail[] = [];

function captureEnabled(env: Env): boolean {
  return env.NODE_ENV !== 'production';
}

export function getLastCapturedEmailCode(email: string, purpose?: EmailPurpose): string | null {
  const normalized = email.trim().toLowerCase();
  for (let i = capturedEmails.length - 1; i >= 0; i -= 1) {
    const item = capturedEmails[i]!;
    if (item.to === normalized && (!purpose || item.purpose === purpose)) return item.code;
  }
  return null;
}

export function clearCapturedEmails(): void {
  capturedEmails.length = 0;
}

export function resolveEmailProvider(env: Env): EmailProvider {
  const explicit = (env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'brevo' || explicit === 'resend' || explicit === 'smtp' || explicit === 'log') {
    return explicit;
  }
  if (env.BREVO_API_KEY) return 'brevo';
  if (env.RESEND_API_KEY) return 'resend';
  if (env.SMTP_HOST) return 'smtp';
  return 'log';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(title: string, intro: string, code: string, link: string, actionLabel: string, minutes: number): { html: string; text: string } {
  const safeLink = escapeHtml(link);
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="margin:0;padding:0;background:#F7F9FC;font-family:Arial,Helvetica,sans-serif;color:#0F172A;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F9FC;padding:24px 0;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
          <tr><td style="background:#102A4C;padding:20px 28px;color:#ffffff;font-size:20px;font-weight:bold;">SOS Igreja</td></tr>
          <tr><td style="padding:28px;">
            <h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;">${escapeHtml(title)}</h1>
            <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(intro)}</p>
            <div style="text-align:center;margin:0 0 20px;">
              <span style="display:inline-block;letter-spacing:8px;font-size:32px;font-weight:bold;color:#102A4C;background:#EAF2FC;border:1px solid #BFDBFE;border-radius:12px;padding:14px 22px;">${escapeHtml(code)}</span>
            </div>
            <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">Ou, se preferir, clique no botão abaixo:</p>
            <div style="text-align:center;margin:0 0 24px;">
              <a href="${safeLink}" style="display:inline-block;background:#102A4C;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:12px;">${escapeHtml(actionLabel)}</a>
            </div>
            <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#64748B;">O código vale por ${minutes} minutos e só pode ser usado uma vez.</p>
            <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#64748B;word-break:break-all;">Se o botão não funcionar, copie e cole este link no navegador:<br />${safeLink}</p>
            <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#64748B;">Se você não fez esta solicitação, pode ignorar este e-mail com segurança.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const text = [
    'SOS Igreja',
    '',
    title,
    '',
    intro,
    '',
    `Seu código: ${code}`,
    '',
    `${actionLabel}: ${link}`,
    '',
    `O código vale por ${minutes} minutos e só pode ser usado uma vez.`,
    'Se você não fez esta solicitação, pode ignorar este e-mail com segurança.',
  ].join('\n');
  return { html, text };
}

export function buildAuthEmail(params: {
  purpose: EmailPurpose;
  name?: string | null;
  email: string;
  code: string;
  appPublicUrl: string;
  minutes: number;
}): EmailMessage {
  const base = params.appPublicUrl.replace(/\/+$/, '');
  const query = `email=${encodeURIComponent(params.email)}&code=${encodeURIComponent(params.code)}`;
  const greeting = params.name ? `Olá, ${params.name}!` : 'Olá!';
  if (params.purpose === 'verify_email') {
    const link = `${base}/verificar-email?${query}`;
    const { html, text } = layout(
      'Confirme seu e-mail',
      `${greeting} Use o código abaixo para confirmar seu e-mail e ativar sua conta no SOS Igreja.`,
      params.code,
      link,
      'Confirmar meu e-mail',
      params.minutes,
    );
    return { to: params.email, toName: params.name ?? undefined, subject: `${params.code} é o seu código de confirmação — SOS Igreja`, html, text };
  }
  const link = `${base}/redefinir-senha?${query}`;
  const { html, text } = layout(
    'Redefinição de senha',
    `${greeting} Recebemos um pedido para redefinir a senha da sua conta no SOS Igreja. Use o código abaixo para criar uma nova senha.`,
    params.code,
    link,
    'Redefinir minha senha',
    params.minutes,
  );
  return { to: params.email, toName: params.name ?? undefined, subject: `${params.code} é o seu código de recuperação de senha — SOS Igreja`, html, text };
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Provedor de e-mail respondeu ${res.status}: ${detail.slice(0, 300)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEmail(env: Env, message: EmailMessage, log?: { info: (obj: unknown, msg?: string) => void; warn: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void }): Promise<SendResult> {
  const provider = resolveEmailProvider(env);
  const fromName = env.EMAIL_FROM_NAME || 'SOS Igreja';
  const from = env.EMAIL_FROM;

  try {
    if (provider === 'brevo') {
      if (!env.BREVO_API_KEY || !from) throw new Error('BREVO_API_KEY e EMAIL_FROM são obrigatórios para o provedor brevo.');
      await postJson(
        'https://api.brevo.com/v3/smtp/email',
        { 'api-key': env.BREVO_API_KEY },
        {
          sender: { name: fromName, email: from },
          to: [{ email: message.to, ...(message.toName ? { name: message.toName } : {}) }],
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
        },
      );
      return { delivered: true, provider };
    }

    if (provider === 'resend') {
      if (!env.RESEND_API_KEY || !from) throw new Error('RESEND_API_KEY e EMAIL_FROM são obrigatórios para o provedor resend.');
      await postJson(
        'https://api.resend.com/emails',
        { Authorization: `Bearer ${env.RESEND_API_KEY}` },
        {
          from: `${fromName} <${from}>`,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        },
      );
      return { delivered: true, provider };
    }

    if (provider === 'smtp') {
      if (!env.SMTP_HOST || !from) throw new Error('SMTP_HOST e EMAIL_FROM são obrigatórios para o provedor smtp.');
      const port = env.SMTP_PORT;
      const secure = env.SMTP_SECURE !== undefined ? env.SMTP_SECURE : port === 465;
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port,
        secure,
        ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
      });
      await transporter.sendMail({
        from: `"${fromName.replace(/"/g, '')}" <${from}>`,
        to: message.toName ? `"${message.toName.replace(/"/g, '')}" <${message.to}>` : message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return { delivered: true, provider };
    }

    // Fallback "log": nenhum provedor configurado (desenvolvimento local e testes).
    const note = `[mailer] Nenhum provedor de e-mail configurado; e-mail "${message.subject.replace(/\d{6}/, '******')}" para ${message.to} não foi enviado.`;
    if (log) log.warn({ provider }, note);
    else if (env.NODE_ENV !== 'test') console.warn(note);
    return { delivered: false, provider: 'log' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (log) log.error({ provider, err: msg }, '[mailer] Falha ao enviar e-mail.');
    else console.error('[mailer] Falha ao enviar e-mail:', msg);
    return { delivered: false, provider };
  }
}

export function captureEmailForTests(env: Env, to: string, purpose: EmailPurpose, code: string, subject: string): void {
  if (!captureEnabled(env)) return;
  capturedEmails.push({ to: to.trim().toLowerCase(), purpose, code, subject, at: Date.now() });
  if (capturedEmails.length > 500) capturedEmails.splice(0, capturedEmails.length - 500);
}
