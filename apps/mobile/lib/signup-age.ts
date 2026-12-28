// Shared by Expo, the web form and the server. A declared age is not proof of identity.
// Use Eastern calendar dates. Ask for the day only in the two boundary months.
export type BirthInput = { month: string; year: string; day?: string };
export type SignupAge = 'invalid' | 'day-needed' | 'child' | 'teen' | 'adult';

export function signupAge(input: unknown, now = new Date()): SignupAge {
  if (!input || typeof input !== 'object') return 'invalid';
  const { month, year, day } = input as BirthInput;
  if (typeof month !== 'string' || typeof year !== 'string' ||
      !/^(0?[1-9]|1[0-2])$/.test(month) || !/^\d{4}$/.test(year)) return 'invalid';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(now);
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  const months = (part('year') - Number(year)) * 12 + part('month') - Number(month);
  if (months < 0 || Number(year) < 1900) return 'invalid';
  const boundary = months === 13 * 12 || months === 18 * 12;
  if (boundary && !day) return 'day-needed';
  if (day !== undefined && day !== '') {
    const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    if (typeof day !== 'string' || !/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > last ||
        (months === 0 && Number(day) > part('day'))) return 'invalid';
  }
  const elapsed = months - (boundary && Number(day) > part('day') ? 1 : 0);
  return elapsed < 156 ? 'child' : elapsed < 216 ? 'teen' : 'adult';
}
