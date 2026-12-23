import type { EmailMessage } from './mailer.js';

/** User names go into HTML, so escape them (a name like "<script>" must not become markup). */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function passwordResetEmail(to: string, name: string, link: string): EmailMessage {
  const safeName = escapeHtml(name);
  return {
    to,
    subject: 'Reset your DevTrack password',
    text: `Hi ${name},\n\nUse this link to set a new password. It expires in 1 hour:\n${link}\n\nIf you did not ask for this, you can ignore this email. Your password will not change.`,
    html: `<p>Hi ${safeName},</p>
<p>Click the button below to set a new password. The link expires in <strong>1 hour</strong>.</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">Reset password</a></p>
<p style="color:#666;font-size:13px">Or paste this link into your browser:<br>${link}</p>
<p style="color:#666;font-size:13px">If you did not ask for this, you can ignore this email. Your password will not change.</p>`,
  };
}

export function passwordChangedEmail(to: string, name: string): EmailMessage {
  const safeName = escapeHtml(name);
  return {
    to,
    subject: 'Your DevTrack password was changed',
    text: `Hi ${name},\n\nThe password for your DevTrack account was just changed. If this was not you, reset your password right away.`,
    html: `<p>Hi ${safeName},</p><p>The password for your DevTrack account was just changed.</p><p>If this was not you, reset your password right away.</p>`,
  };
}
