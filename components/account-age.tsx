'use client';
export function AccountAge({ value, onChange }: { value: string; onChange: (age: string) => void }) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-2 text-sm font-semibold">How old are you?</legend>
      <div className="grid grid-cols-3 gap-2">
        {[
          ['child', 'Under 13'],
          ['teen', '13–17'],
          ['adult', '18+'],
        ].map(([key, name]) => (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            aria-pressed={value === key}
            className="min-h-12 rounded-xl border border-white/20 text-sm aria-pressed:border-accent aria-pressed:text-accent"
          >
            {name}
          </button>
        ))}
      </div>
      {value === 'child' && (
        <p role="status" className="mt-3 text-sm">
          Ask a parent or guardian to use a family account. You don’t need your own login.
        </p>
      )}
      {value === 'teen' && <p className="mt-3 text-sm">A parent or guardian must book training for you.</p>}
    </fieldset>
  );
}
