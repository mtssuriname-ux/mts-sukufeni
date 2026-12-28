import { openDraftDatabase, type Draft } from './client';

export type SavedDraft = Draft & { savedAt?: number };

function ownedKey(key: IDBValidKey, owner: string) {
  return Array.isArray(key) ? key[0] === owner :
    typeof key === 'string' && (key === owner || key.startsWith(owner + ':pos-publish:'));
}

async function scanDrafts<T>(mode: IDBTransactionMode, run: (entries: IDBObjectStore, result: T) => void, result: T): Promise<T> {
  const db = await openDraftDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Concepten konden niet worden verwerkt.'));
      run(transaction.objectStore('drafts'), result);
    });
  } finally {
    db.close();
  }
}

export async function readDrafts(owner: string) {
  const rows = await scanDrafts('readonly', (entries, list) => {
    const request = entries.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (ownedKey(cursor.key, owner) || ownedKey(cursor.key, 'guest')) list.push(cursor.value as SavedDraft);
      cursor.continue();
    };
  }, [] as SavedDraft[]);
  rows.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  const seen = new Set<string>();
  return rows.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

function changeDraft(owner: string, id: string, draft?: SavedDraft) {
  return scanDrafts('readwrite', entries => {
    const request = entries.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        if ((ownedKey(cursor.key, owner) || ownedKey(cursor.key, 'guest')) && cursor.value?.id === id) cursor.delete();
        cursor.continue();
      } else if (draft) entries.put(draft, [owner, id]);
    };
  }, undefined);
}

export const saveDraft = (owner: string, draft: Draft) => changeDraft(owner, draft.id, { ...draft, savedAt: Date.now() });
export const removeDraft = (owner: string, id: string) => changeDraft(owner, id);

export function clearAccountDrafts(owner: string) {
  return scanDrafts('readwrite', entries => {
    const request = entries.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (ownedKey(cursor.key, owner)) cursor.delete();
      cursor.continue();
    };
  }, undefined);
}
