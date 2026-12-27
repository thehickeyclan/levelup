import { WAIVER_VERSION, waiverTitle, waiverSections } from '@/apps/mobile/lib/training-waiver';

export const metadata = { title: waiverTitle };
export default function WaiverPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-5 py-10 pb-28 leading-relaxed">
      <h1 className="text-3xl font-bold">{waiverTitle}</h1>
      <p className="text-sm">Version {WAIVER_VERSION} · Draft pending legal review</p>
      <p className="font-semibold">
        Read before signing. This agreement affects your legal rights, including your right to bring certain
        claims. A minor cannot sign for a parent.
      </p>
      {waiverSections.map(([title, text], i) => (
        <section key={title} className={i === 3 ? 'rounded-xl border-2 border-current p-4' : ''}>
          <h2 className="mb-1 text-lg font-bold">
            {i + 1}. {title}
          </h2>
          <p>{text}</p>
        </section>
      ))}
    </main>
  );
}
