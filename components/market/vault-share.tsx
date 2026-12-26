'use client';
import { useEffect, useState } from 'react';
import { Copy, Download, Share2 } from 'lucide-react';
import { pairPath, storyPath } from '@/apps/mobile/lib/vault';
import { Sheet } from './market-stories';

export function VaultShare({ id, close }: { id: string; close: () => void }) {
  const [image, setImage] = useState<{ url: string; file: File }>();
  const [error, setError] = useState(false);
  const [message, notify] = useState('');
  const [manual, setManual] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    let url = '';
    async function load() {
      try {
        const response = await fetch(storyPath(id), { cache: 'no-store', signal: abort.signal });
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (abort.signal.aborted) return;
        if (blob.type !== 'image/png') throw Error();
        url = URL.createObjectURL(blob);
        setImage({ url, file: new File([blob], 'guild-market-story.png', { type: blob.type }) });
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    }
    void load();
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  async function copy() {
    const url = location.origin + pairPath(id);
    try {
      await navigator.clipboard.writeText(url);
      notify('Listing link copied.');
    } catch {
      setManual(url);
    }
  }
  async function share() {
    if (!image) return;
    try {
      await navigator.share({ files: [image.file] });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') notify('Save the image and add it to your story.');
    }
  }
  const canShare =
    image && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [image.file] });
  return (
    <Sheet label="Share a pair" close={close}>
      <div className="gv-panel gv-share">
        <h2>Share this pair</h2>
        {error ? (
          <p role="alert">No story image available. You can still copy the public listing link.</p>
        ) : image ? (
          <img
            className="gv-preview"
            src={image.url}
            alt="Your Instagram story preview"
            onError={() => setError(true)}
          />
        ) : (
          <p role="status">Preparing your story…</p>
        )}
        <p>
          Check the photo for faces, addresses and phone numbers. Anyone with the link can see the public
          listing.
        </p>
        {image && !error && (
          <>
            {canShare && (
              <button className="gv-primary" onClick={share}>
                <Share2 size={18} /> Share image
              </button>
            )}
            <a
              className={canShare ? 'gv-secondary' : 'gv-primary'}
              href={image.url}
              download={image.file.name}
            >
              <Download size={18} /> Save for Instagram
            </a>
          </>
        )}
        <button className="gv-secondary" onClick={copy}>
          <Copy size={17} /> Copy listing link
        </button>
        {manual && (
          <input readOnly aria-label="Listing link" value={manual} onFocus={(e) => e.target.select()} />
        )}
        <p role="status">
          {message || 'Add the saved image to your story. Paste the link into a link sticker.'}
        </p>
      </div>
    </Sheet>
  );
}
