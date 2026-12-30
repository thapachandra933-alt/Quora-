import type { GeneratedMediaItem } from '../types';

const DB_NAME = 'spark_media_gallery_db';
const DB_VERSION = 1;
const STORE_NAME = 'media_items';
const MAX_SAVED_ITEMS = 36;

function openGalleryDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open media gallery DB'));
  });
}

export async function loadMediaGalleryFromDB(): Promise<GeneratedMediaItem[]> {
  try {
    const db = await openGalleryDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result)
          ? (req.result as GeneratedMediaItem[])
          : [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveMediaItemToDB(item: GeneratedMediaItem): Promise<void> {
  try {
    const db = await openGalleryDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });

    const all = await loadMediaGalleryFromDB();
    if (all.length > MAX_SAVED_ITEMS) {
      const toDelete = all.slice(MAX_SAVED_ITEMS);
      const delTx = db.transaction(STORE_NAME, 'readwrite');
      const delStore = delTx.objectStore(STORE_NAME);
      for (const old of toDelete) {
        delStore.delete(old.id);
      }
    }
  } catch {
    // ignore storage errors silently
  }
}

export async function deleteMediaItemFromDB(id: string): Promise<void> {
  try {
    const db = await openGalleryDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function clearMediaGalleryFromDB(): Promise<void> {
  try {
    const db = await openGalleryDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}
