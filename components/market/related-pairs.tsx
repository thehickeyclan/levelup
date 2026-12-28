'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { shoeName, sizeLabel, type StoryShoe, pairLabel } from '@/apps/mobile/lib/market-stories';
export function RelatedPairs({ id, brand }: { id: string; brand: string }) {
  const [pairs, set] = useState<StoryShoe[]>([]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/market/discover?brand=' + encodeURIComponent(brand), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => set((d?.listings || []).filter((p: StoryShoe) => p.id !== id).slice(0, 6)))
      .catch(() => {});
    return () => ctrl.abort();
  }, [brand, id]);
  if (!pairs.length) return null;
  return (
    <section className="px-4 py-6">
      <h2 className="text-lg font-bold mb-3">More from {brand || 'the Market'}</h2>
      <div className="flex gap-3 overflow-x-auto">
        {pairs.map((p) => (
          <Link key={p.id} className="shrink-0 w-40 text-sm" href={'/market/listing/' + p.id}>
            {p.primary_image_url && (
              <img
                alt=""
                src={p.primary_image_url}
                loading="lazy"
                className="aspect-square object-contain rounded-xl bg-white"
              />
            )}
            <strong className="block mt-2">{shoeName(p)}</strong>
            <span>
              {sizeLabel(p)} · {pairLabel(p)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
