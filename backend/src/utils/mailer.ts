import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Display name instead of the one in EMAIL_FROM ("Priya Mehta via DevTrack"). The address never changes. */
  fromName?: string;
  /** Where replies go, e.g. the person who sent an announcement. */
  replyTo?: string;
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return transporter;
}

/** "DevTrack <no-reply@example.com>" -> { name: 'DevTrack', email: 'no-reply@example.com' } */
export function parseSender(from: string): { name?: string; email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim() };
  return { ...(match[1] && { name: match[1].replace(/^"|"$/g, '') }), email: match[2]!.trim() };
}

/** Brevo's web API: works where SMTP ports are blocked (Render's free tier). */
async function sendWithBrevo(apiKey: string, message: EmailMessage) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { ...parseSender(env.EMAIL_FROM), ...(message.fromName && { name: message.fromName }) },
      ...(message.replyTo && { replyTo: { email: message.replyTo } }),
      to: [{ email: message.to }],
      subject: message.subject,
      htmlContent: message.html,
      textContent: message.text,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Brevo API answered ${res.status}: ${detail.slice(0, 200)}`);
  }
}

/** Which way emails go, from the settings: Brevo web API, then SMTP, else the console. */
export function emailTransport(): 'brevo' | 'smtp' | 'console' {
  if (process.env.BREVO_API_KEY?.trim()) return 'brevo';
  if (env.SMTP_HOST) return 'smtp';
  return 'console';
}

/**
 * Sends an email. With BREVO_API_KEY it goes through Brevo's web API, with SMTP_HOST through SMTP.
 * With neither (local development) it is printed to the console, so you can copy links from the log.
 * An object (not a bare function) so tests can spy on `mailer.send`.
 */
export const mailer = {
  async send(message: EmailMessage): Promise<void> {
    const transport = emailTransport();
    if (transport === 'brevo') return sendWithBrevo(process.env.BREVO_API_KEY!.trim(), message);

    const t = transport === 'smtp' ? getTransporter() : null;
    if (!t) {
      if (env.NODE_ENV !== 'test') {
        logger.info(`[email not sent: no BREVO_API_KEY or SMTP_HOST]\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`);
      }
      return;
    }
    const { fromName, replyTo, ...content } = message;
    const sender = parseSender(env.EMAIL_FROM);
    await t.sendMail({
      // nodemailer quotes the name itself, so names with quotes or <> cannot break the header.
      from: fromName ? { name: fromName, address: sender.email } : env.EMAIL_FROM,
      ...(replyTo && { replyTo }),
      ...content,
    });
  },
};
