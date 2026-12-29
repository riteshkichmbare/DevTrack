import { createHmac, timingSafeEqual } from 'node:crypto';

/** The X-Hub-Signature-256 value GitHub sends for `body`: "sha256=" + HMAC-SHA256 in hex. */
export function signGithubPayload(body: Buffer | string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/**
 * True if `header` is the correct signature of the exact raw `body`. Compared in constant time,
 * so the response time does not reveal how much of a guessed signature was right.
 */
export function verifyGithubSignature(body: Buffer, header: string | undefined, secret: string): boolean {
  if (!header) return false;
  const expected = Buffer.from(signGithubPayload(body, secret));
  const received = Buffer.from(header);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
