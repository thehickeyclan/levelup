import { signupAge } from './signup-age';

/** Accept web ISO dates and the installed iPhone MM/DD/YYYY format, store ISO. */
export function adultCoachBirthDate(raw: unknown, now = new Date()): string | null {
  if (typeof raw !== 'string') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const us = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  if (!iso && !us) return null;
  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : [us![3], us![1], us![2]];
  if (signupAge({ year, month, day }, now) !== 'adult') return null;
  return `${year}-${month}-${day}`;
}
