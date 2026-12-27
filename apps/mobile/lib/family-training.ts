// Shared with the web wizard and both family write endpoints.
export const levels = ['beginner', 'intermediate', 'advanced', 'elite'] as const;
export const blankAthlete = {
  firstName: '',
  lastName: '',
  age: '',
  weightClass: '',
  skillLevel: '',
  phone: '',
  graduationYear: '',
  club: '',
};
export type TrainingAthlete = typeof blankAthlete;

export function fromAthlete(row: Record<string, unknown>): TrainingAthlete {
  const str = (key: string) => String(row[key] ?? '');
  return {
    firstName: str('first_name'),
    lastName: str('last_name'),
    age: str('age'),
    weightClass: str('weight_class').replace(/\s*(lbs?\.?|pounds?)$/i, ''),
    skillLevel: str('skill_level'),
    phone: str('phone'),
    graduationYear: str('graduation_year'),
    club: str('club'),
  };
}

export function athleteError(a: TrainingAthlete, step?: number) {
  if (step !== 1) {
    if (!a.firstName.trim() || !a.lastName.trim()) return 'Enter the athlete’s first and last name.';
    if (!/^\d{1,2}$/.test(a.age) || Number(a.age) < 1) return 'Enter age in years.';
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(a.weightClass) || Number(a.weightClass) <= 0)
      return 'Enter current weight in pounds.';
    if (!levels.some((l) => l === a.skillLevel)) return 'Choose an experience level.';
  }
  if (step !== 0) {
    if (a.phone.replace(/\D/g, '').length < 10) return 'Enter a valid athlete phone number.';
    const year = new Date().getFullYear();
    if (!/^\d{4}$/.test(a.graduationYear) || +a.graduationYear < year - 2 || +a.graduationYear > year + 13)
      return 'Check the high school graduation year.';
    if (a.club.trim().length > 120) return 'Enter a shorter club name.';
  }
  return null;
}

export function trainingPayload(a: TrainingAthlete) {
  return {
    trainingDetails: true,
    firstName: a.firstName.trim(),
    lastName: a.lastName.trim(),
    age: Number(a.age),
    weightClass: a.weightClass.trim(),
    skillLevel: a.skillLevel,
    phone: a.phone.trim(),
    graduationYear: Number(a.graduationYear),
    club: a.club.trim(),
  };
}

export function trainingColumns(body: Record<string, unknown>) {
  const a = { ...blankAthlete };
  for (const k of Object.keys(a) as (keyof TrainingAthlete)[]) {
    const v = body[k];
    a[k] = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  }
  const error = athleteError(a);
  if (error) return { ok: false as const, error };
  return {
    ok: true as const,
    fields: {
      first_name: a.firstName,
      last_name: a.lastName,
      age: +a.age,
      weight_class: a.weightClass,
      skill_level: a.skillLevel,
      phone: a.phone,
      graduation_year: +a.graduationYear,
      club: a.club || null,
    },
  };
}
