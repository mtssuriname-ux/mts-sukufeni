import { adultRequiredCode, adultRequiredEvent } from './marketRules';

type PreviewAsset = (action: string, params: Record<string,string>) => string | undefined;
let previewAsset: PreviewAsset | undefined;

export const endpoint = (action: string, params: Record<string, string> = {}) =>
  previewAsset?.(action,params) ?? ('/api/market?' + new URLSearchParams({ action, ...params }));

type PreviewResponder = (action: string, options?: RequestInit, params?: Record<string, string>) => unknown | Promise<unknown>;
let previewResponder: PreviewResponder | undefined;

export function installPreviewResponder(respond: PreviewResponder, asset: PreviewAsset) {
  previewResponder = respond;
  previewAsset = asset;
}

export async function call<T>(action: string, options?: RequestInit, params?: Record<string, string>): Promise<T> {
  if (previewResponder) {
    options?.signal?.throwIfAborted();
    return await previewResponder(action, options, params) as T;
  }
  const response = await fetch(endpoint(action, params), options);
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('De verbinding is niet gelukt. Probeer opnieuw.');
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 403 && result.code === adultRequiredCode) window.dispatchEvent(new Event(adultRequiredEvent));
    throw new Error(result.message || 'Probeer opnieuw.');
  }
  return result;
}

export const post = (body: object): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Probeer opnieuw.';

export async function preparePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('Kies een JPG-, PNG- of WebP-foto van maximaal 15 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Deze foto kan niet worden geopend.'); });
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Je browser kan deze foto niet verwerken.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob || blob.size > 2_500_000) throw new Error('Deze foto is te groot. Kies een andere foto.');
    return new File([blob], 'advertentie.jpg', { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

export type Draft = { id: string; step: number; photo?: File; fields: Record<string, string> };

export async function localDraft(owner: string, draft?: Draft | null, publishedId?: string): Promise<Draft | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(previewResponder ? 'sukufeni-raffle-preview' : 'baiseri', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Concepten zijn niet beschikbaar op dit apparaat.'));
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', draft === undefined ? 'readonly' : 'readwrite');
      const entries = tx.objectStore('drafts');
      const request = draft == null ? entries.get(owner) : entries.put(draft, owner);
      if (draft === null) request.onsuccess = () => {
        if (!publishedId || request.result?.id === publishedId) entries.delete(owner);
      };
      tx.oncomplete = () => resolve(draft === undefined ? request.result : undefined);
      tx.onabort = () => reject(new Error('Het concept kon niet worden verwerkt.'));
    });
  } finally {
    db.close();
  }
}
