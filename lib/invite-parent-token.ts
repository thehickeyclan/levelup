import { createHash, randomInt } from 'node:crypto';

// Never put a child's name or identifier in the URL. Only the recipient's
// signed-in email, private link and separately communicated code can match.
export function createFamilyCode() {
  return String(randomInt(1_000_000_000_000)).padStart(12, '0');
}
export function familyInviteKey(token: string, email: string, code: string) {
  return createHash('sha256')
    .update(JSON.stringify([token, email.trim().toLowerCase(), code]))
    .digest('hex');
}
