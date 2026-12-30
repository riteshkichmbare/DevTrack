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

export function invitationEmail(
  to: string,
  inviterName: string,
  organizationName: string,
  roleLabel: string,
  link: string,
): EmailMessage {
  const safeInviter = escapeHtml(inviterName);
  const safeOrg = escapeHtml(organizationName);
  return {
    to,
    subject: `${inviterName} invited you to ${organizationName} on DevTrack`,
    text: `Hi,\n\n${inviterName} invited you to join ${organizationName} on DevTrack as ${roleLabel}.\n\nOpen this link to accept or decline. It expires in 7 days:\n${link}\n\nIf you were not expecting this, you can ignore this email.`,
    html: `<p>Hi,</p>
<p><strong>${safeInviter}</strong> invited you to join <strong>${safeOrg}</strong> on DevTrack as <strong>${roleLabel}</strong>.</p>
<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">View invitation</a></p>
<p style="color:#666;font-size:13px">The link expires in <strong>7 days</strong>. Or paste it into your browser:<br>${link}</p>
<p style="color:#666;font-size:13px">If you were not expecting this, you can ignore this email.</p>`,
  };
}

/** A notification ("Priya assigned you WEB-12: Fix the navbar") as an email. */
export function notificationEmail(
  to: string,
  name: string,
  message: string,
  options: { detail?: string | null; link?: string | null; settingsLink: string },
): EmailMessage {
  const { detail, link, settingsLink } = options;
  const safeName = escapeHtml(name);
  const textParts = [`Hi ${name},`, message, detail ? `"${detail}"` : null, link ? `Open it in DevTrack:\n${link}` : null];
  return {
    to,
    subject: message.length > 120 ? `${message.slice(0, 117)}...` : message,
    text: `${textParts.filter(Boolean).join('\n\n')}\n\nTo stop these emails, change your email notifications in Profile settings:\n${settingsLink}`,
    html: `<p>Hi ${safeName},</p>
<p>${escapeHtml(message)}</p>
${detail ? `<blockquote style="margin:0 0 16px;padding:8px 12px;border-left:3px solid #ddd;color:#444">${escapeHtml(detail)}</blockquote>` : ''}
${link ? `<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">Open in DevTrack</a></p>` : ''}
<p style="color:#666;font-size:13px">To stop these emails, change your <a href="${settingsLink}">email notifications</a> in Profile settings.</p>`,
  };
}

/** An announcement to a whole organization or project, with the full message. */
export function announcementEmail(
  to: string,
  name: string,
  options: {
    authorName: string;
    authorEmail: string;
    audience: string; // "Acme Labs" or "Website"
    subject: string;
    body: string;
    link: string | null;
    settingsLink: string;
  },
): EmailMessage {
  const { authorName, authorEmail, audience, subject, body, link, settingsLink } = options;
  const htmlBody = escapeHtml(body).replace(/\r?\n/g, '<br>');
  return {
    to,
    subject: `[${audience}] ${subject}`,
    fromName: `${authorName} via DevTrack`,
    replyTo: authorEmail,
    text: `Hi ${name},\n\n${authorName} sent an announcement to ${audience}:\n\n${subject}\n\n${body}\n\n${link ? `Open DevTrack:\n${link}\n\n` : ''}Reply to this email to answer ${authorName}.\n\nTo stop announcement emails, change your email notifications in Profile settings:\n${settingsLink}`,
    html: `<p>Hi ${escapeHtml(name)},</p>
<p><strong>${escapeHtml(authorName)}</strong> sent an announcement to <strong>${escapeHtml(audience)}</strong>:</p>
<h2 style="font-size:18px;margin:16px 0 8px">${escapeHtml(subject)}</h2>
<div style="margin:0 0 16px;line-height:1.5">${htmlBody}</div>
${link ? `<p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;border-radius:6px;text-decoration:none">Open DevTrack</a></p>` : ''}
<p style="color:#666;font-size:13px">Reply to this email to answer ${escapeHtml(authorName)}. To stop announcement emails, change your <a href="${settingsLink}">email notifications</a> in Profile settings.</p>`,
  };
}
