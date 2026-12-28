'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, ShieldCheck } from 'lucide-react';
import { protection } from '@/apps/mobile/lib/market-guide';
import { Sheet } from './market-stories';
export function Protection() {
  const [open, set] = useState(false);
  return (
    <>
      <button
        type="button"
        className="flex min-h-11 items-center gap-2 text-sm text-left"
        onClick={() => set(true)}
        aria-haspopup="dialog"
      >
        <ShieldCheck className="text-accent" size={18} />
        <strong>Guild Protection</strong>
        <span className="text-neutral-300">· How it works</span>
        <ChevronRight size={16} />
      </button>
      {open && (
        <Sheet label="Guild Protection" close={() => set(false)}>
          <div className="gv-panel">
            <ShieldCheck size={30} className="text-accent" />
            <h2>Guild Protection</h2>
            {protection.map(([label, text]) => (
              <div key={label}>
                <strong>{label}</strong>
                <p className="mt-1 text-sm leading-relaxed text-neutral-300">{text}</p>
              </div>
            ))}
            <Link className="text-accent underline py-2" href="/market/help?topic=fees#fees">
              View complete fees and policies
            </Link>
            <button className="gv-primary" onClick={() => set(false)}>
              Got it
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
