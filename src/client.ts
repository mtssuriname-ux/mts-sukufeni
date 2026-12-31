import { adultRequiredCode, adultRequiredEvent, type AdultConfirmationRequest } from './marketRules';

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

export function showAdultConfirmation(status: number, code: unknown) {
  if (status === 403 && code === adultRequiredCode) window.dispatchEvent(new Event(adultRequiredEvent));
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export async function call<T>(action: string, options?: RequestInit & { confirmAdult?: string }, params?: Record<string, string>): Promise<T> {
  if (previewResponder) {
    options?.signal?.throwIfAborted();
    return await previewResponder(action, options, params) as T;
  }
  const { confirmAdult, ...request } = options ?? {};
  async function send() {
    const response = await fetch(endpoint(action, params), request);
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('De verbinding is niet gelukt. Probeer opnieuw.');
    return { response, result: await response.json() };
  }
  let { response, result } = await send();
  if (confirmAdult && response.status === 403 && result.code === adultRequiredCode) {
    request.signal?.throwIfAborted();
    const confirmed = await new Promise<boolean>(finish => {
      const event = new CustomEvent<AdultConfirmationRequest>(adultRequiredEvent, {
        cancelable: true, detail: { signal: request.signal, message: confirmAdult, finish },
      });
      if (window.dispatchEvent(event)) finish(false);
    });
    request.signal?.throwIfAborted();
    if (!confirmed) throw new Error('Je actie is nog niet uitgevoerd. Bevestig dat je 18+ bent om verder te gaan.');
    ({ response, result } = await send());
  }
  if (!response.ok) {
    if (!confirmAdult) showAdultConfirmation(response.status, result.code);
    throw new ApiError(result.message || 'Probeer opnieuw.', response.status, typeof result.code === 'string' ? result.code : undefined);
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

export function openDraftDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(previewResponder ? 'sukufeni-raffle-preview' : 'baiseri', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('drafts'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Concepten zijn niet beschikbaar op dit apparaat.'));
  });
}
