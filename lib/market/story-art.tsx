import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { shoeName, sizeLabel, type StoryShoe } from '@/apps/mobile/lib/market-stories';
import { vaultLabel } from '@/apps/mobile/lib/vault';

export async function storyArt(pair: StoryShoe, image: Buffer) {
  const [font, mark] = await Promise.all([
    readFile(join(process.cwd(), 'public/share-templates/fonts/Inter-ExtraBold.ttf')),
    readFile(join(process.cwd(), 'public/logos/guild-mark.png')),
  ]);
  const photo = await sharp(image, { limitInputPixels: 45000000 })
    .rotate()
    .resize({ width: 1240, height: 1240, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 91 })
    .toBuffer();
  const name = shoeName(pair);
  const gold = '#dfbb78';
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#0b0b0c',
        color: '#fff',
        fontFamily: 'Inter',
        display: 'flex',
        flexDirection: 'column',
        padding: '224px 64px 180px',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontWeight: 700,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img
            alt=""
            src={'data:image/png;base64,' + mark.toString('base64')}
            style={{ width: 90, height: 80, objectFit: 'contain', marginRight: 16 }}
          />
          <span style={{ fontSize: 58, letterSpacing: -3 }}>Guild Market</span>
        </div>
        <span style={{ fontSize: 26, letterSpacing: 5, color: gold }}>WRESTLING</span>
      </div>
      <div style={{ height: 5, background: gold, marginTop: 32, marginBottom: 40 }} />
      <div
        style={{
          display: 'flex',
          width: 952,
          height: 940,
          background: '#171718',
          borderRadius: 36,
          overflow: 'hidden',
        }}
      >
        <img
          alt={name}
          src={'data:image/jpeg;base64,' + photo.toString('base64')}
          style={{ width: 952, height: 940, objectFit: 'contain' }}
        />
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 54,
          fontSize: 40,
        }}
      >
        <span style={{ color: gold, fontWeight: 700 }}>{vaultLabel(pair)}</span>
        <span>{sizeLabel(pair)}</span>
      </div>
      <div
        style={{
          display: 'flex',
          fontWeight: 700,
          fontSize: name.length > 24 ? 54 : 76,
          letterSpacing: -2,
          lineHeight: 1.07,
          marginTop: 26,
        }}
      >
        {name.length > 46 ? name.slice(0, 44) + '…' : name}
      </div>
      <div style={{ display: 'flex', fontSize: 32, color: '#ccc', marginTop: 'auto' }}>
        {pair.wear_state === 'bnib'
          ? 'New in box · '
          : pair.wear_state === 'new_no_box'
            ? 'New without box · '
            : pair.condition === 'like_new'
              ? 'Like new · '
              : pair.condition === 'good'
                ? 'Good · '
                : pair.condition === 'fair'
                  ? 'Fair · '
                  : ''}
        wrestlingguild.com/market
      </div>
    </div>,
    {
      width: 1080,
      height: 1920,
      fonts: [{ name: 'Inter', data: font, weight: 800 }],
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline; filename="guild-market-story.png"',
      },
    },
  );
}
