'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/use-auth';
import { signingCapacity, signingText, waiverFields, type Capacity } from '@/apps/mobile/lib/training-waiver';

export function useTrainingWaiver(selection: unknown) {
  const { user, userRole } = useAuth();
  const capacity = signingCapacity(userRole, user?.app_metadata?.training_age_group);
  const key = JSON.stringify([user?.id, capacity, selection]);
  const [signed, setSigned] = useState<string | null>(null);
  useEffect(() => setSigned(null), [key]);
  const checked = !!capacity && key === signed;
  return {
    checked,
    fields: waiverFields(capacity, checked),
    props: { capacity, checked, onChange: (value: boolean) => setSigned(value ? key : null) },
  };
}
export function WaiverCheckbox({
  checked,
  capacity,
  onChange,
}: {
  checked: boolean;
  capacity: Capacity | null;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border p-3 text-sm">
      <a
        href="/waiver"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block py-2 font-semibold text-accent underline"
      >
        Read the training waiver and release
      </a>
      {capacity ? (
        <label className="flex cursor-pointer items-start gap-3 leading-relaxed">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="mt-1 h-5 w-5 shrink-0 accent-[#B89D60]"
          />
          <span>{signingText[capacity]}</span>
        </label>
      ) : (
        <p>
          For a minor, ask a parent or legal guardian to book from a family account. Adult athletes can
          contact support to confirm account details.
        </p>
      )}
    </div>
  );
}
