import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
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

/**
 * Sends an email through SMTP. Without SMTP_HOST (local development) the email is
 * printed to the console instead, so you can copy links from the server log.
 * An object (not a bare function) so tests can spy on `mailer.send`.
 */
export const mailer = {
  async send(message: EmailMessage): Promise<void> {
    const t = getTransporter();
    if (!t) {
      if (env.NODE_ENV !== 'test') {
        logger.info(`[email not sent: SMTP_HOST is empty]\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`);
      }
      return;
    }
    await t.sendMail({ from: env.EMAIL_FROM, ...message });
  },
};
