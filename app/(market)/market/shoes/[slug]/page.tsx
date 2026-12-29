import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { catalog, guidePhotos } from '@/lib/market/public-catalog';
import { collections, pairFacts } from '@/lib/market/search-pairs';
import { canBuy, canTrade, takesOffers } from '@/apps/mobile/lib/market-stories';

type Props = { params: Promise<{ slug: string }> };
async function groupFor({ params }: Props) {
  const { slug } = await params;
  if (!collections.some((c) => c.slug === slug)) notFound();
  const group = (await catalog()).groups.find((g) => g.slug === slug);
  if (!group) notFound();
  return group;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const group = await groupFor(props);
  const title = group.name + ' wrestling shoes | Guild Market';
  const description =
    'Compare ' +
    group.rows.length +
    ' pairs of ' +
    group.name +
    ' wrestling shoes across ' +
    group.sizes.length +
    ' sizes. Check condition, price and trade options on each pair.';
  return {
    title,
    description,
    alternates: { canonical: group.url },
    openGraph: { title, description, url: group.url, siteName: 'Guild Market', type: 'website' },
  };
}

export default async function Shoes(props: Props) {
  const { rows, sizes, name } = await groupFor(props);
  const photos = await guidePhotos(rows);
  const counts = [
    [rows.filter(canBuy).length, 'priced for sale'],
    [rows.filter(takesOffers).length, 'open to offers'],
    [rows.filter(canTrade).length, 'open to trades'],
  ]
    .filter(([count]) => count)
    .map(([count, label]) => count + ' ' + label);
  return (
    <div className="mx-auto max-w-6xl px-4 pt-4 pb-24">
      <Link className="inline-flex min-h-11 items-center text-accent-light" href="/market">
        ← Guild Market
      </Link>
      <h1 className="my-3 text-3xl font-bold tracking-tight">{name} wrestling shoes</h1>
      <p>
        {rows.length} pairs · {counts.join(' · ')}
      </p>
      <nav className="my-5 flex flex-wrap gap-2" aria-label="Jump to US men’s size">
        {sizes.map((size) => (
          <a
            key={size}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/25 px-3"
            href={'#size-' + size}
          >
            {size}M
          </a>
        ))}
      </nav>
      {sizes.map((size) => (
        <section key={size} id={'size-' + size} className="mb-8 scroll-mt-32">
          <h2 className="mb-3 text-xl font-bold">Men’s {size}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {rows
              .filter((p) => p.available_sizes.includes(size))
              .map((p) => {
                const { heading, name, details, availability } = pairFacts(p);
                const photo = photos.get(p.id);
                return (
                  <Link
                    key={p.id}
                    prefetch={false}
                    className="min-w-0 break-words"
                    href={'/market/listing/' + p.id + '?size=' + size}
                  >
                    {photo && (
                      <img
                        loading="lazy"
                        src={photo}
                        alt={heading}
                        className="aspect-square w-full rounded-xl bg-white object-contain"
                      />
                    )}
                    <h3 className="mt-2 font-semibold">{name}</h3>
                    <p className="text-sm text-zinc-300">{details}</p>
                    <p className="mt-1 text-sm text-accent-light">{availability}</p>
                  </Link>
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}
