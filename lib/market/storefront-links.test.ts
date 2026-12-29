import { afterEach, describe, expect, it, vi } from 'vitest';
import { redirectSystemPath } from '@/apps/mobile/app/+native-intent';

const id = '00000000-0000-4000-8000-000000000001';
const base = 'https://www.wrestlingguild.com';
const idPath = '/market/seller/' + id;
const target = base + idPath;
const resolve = (path: string, initial = true) => redirectSystemPath({ path, initial });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('iPhone storefront links', () => {
  it('keeps ID links offline and strips untrusted query parameters', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const prefix of [base, 'https://wrestlingguild.com', '', 'guild:/', 'guild://']) {
      expect(await resolve(prefix + idPath + '?id=other#fake')).toBe('/seller/' + id);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('resolves current and retired names through the same public redirect for cold and warm launches', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, url: target });
    vi.stubGlobal('fetch', fetch);
    for (const [name, initial] of [
      ['MatForce', true],
      ['matclub', false],
    ] as const) {
      expect(await resolve(base + '/market/s/' + name + '?next=https://invalid.example', initial)).toBe(
        '/seller/' + id,
      );
      expect(fetch).toHaveBeenLastCalledWith(
        base + '/market/s/' + name.toLowerCase(),
        expect.objectContaining({ method: 'HEAD', credentials: 'omit' }),
      );
    }
  });

  it('fails closed for disabled or missing names, unexpected destinations and offline launches', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const url = base + '/market/s/matforce';
    for (const result of [
      { ok: false, url: target },
      { ok: true, url: 'https://invalid.example' + idPath },
      { ok: true, url: base + '/market/seller/not-an-id' },
      { ok: true, url: base + '/admin' },
    ]) {
      fetch.mockResolvedValueOnce(result);
      expect(await resolve(url)).toBe('/market');
    }
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect(await resolve(url)).toBe('/market');
    vi.useFakeTimers();
    fetch.mockImplementationOnce(
      (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', reject)),
    );
    const pending = resolve(url);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await pending).toBe('/market');
  });

  it('leaves unrelated app links untouched and never fetches malformed or external paths', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const path of [
      'guild://book/abc',
      '/messages/abc',
      '/seller/' + id,
      'https://invalid.example/market/s/matforce',
      'https://www.wrestlingguild.com.invalid/market/s/matforce',
    ]) {
      expect(await resolve(path)).toBe(path);
    }
    for (const path of ['/market/s/../../other', '/market/s/%2Fbad', '/market/seller/invalid']) {
      expect(await resolve(path)).toBe('/market');
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
