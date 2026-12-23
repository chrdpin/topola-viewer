import ELK, {ElkNode} from 'elkjs/lib/elk-api.js';
import elkWorkerUrl from 'elkjs/lib/elk-worker.min.js?url';

/**
 * Runs an ELK layout without freezing the screen, and remembers the result.
 *
 * Placing a tree of 2000 people takes ELK several seconds. It runs in a
 * worker, so that the page stays usable meanwhile, and its results are kept
 * on the device: opening the same tree again, even after a restart, shows
 * it at once.
 */
export async function runElkLayout(graph: ElkNode): Promise<ElkNode> {
  const key = cacheKey(graph);
  const known = memoryCache.get(key) || (await readCache(key));
  if (known) {
    remember(key, known);
    return known;
  }
  const result = await (await elk()).layout(graph);
  remember(key, result);
  void writeCache(key, result);
  return result;
}

let elkInstance: Promise<{layout(graph: ElkNode): Promise<ElkNode>}>;

function elk() {
  if (!elkInstance) {
    elkInstance =
      typeof Worker === 'undefined'
        ? // No workers (tests): ELK runs on the page.
          import('elkjs/lib/elk.bundled.js').then(
            ({default: Bundled}) => new Bundled(),
          )
        : Promise.resolve(new ELK({workerUrl: elkWorkerUrl}));
  }
  return elkInstance;
}

/** The last layouts of this visit. */
const memoryCache = new Map<string, ElkNode>();
const MEMORY_SIZE = 4;

function remember(key: string, result: ElkNode) {
  memoryCache.delete(key);
  memoryCache.set(key, result);
  while (memoryCache.size > MEMORY_SIZE) {
    memoryCache.delete(memoryCache.keys().next().value as string);
  }
}

/** Identifies a graph by its content: any change gives another key. */
export function cacheKey(graph: ElkNode): string {
  const text = JSON.stringify(graph);
  // Two 32-bit FNV-1a hashes with different seeds, and the length.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${text.length}`;
}

const DB_NAME = 'arbre-mise-en-page';
const STORE = 'elk';
/** Layouts kept on the device: a few trees and their variants. */
const STORED_LAYOUTS = 12;

interface StoredLayout {
  key: string;
  result: ElkNode;
  time: number;
}

function openDb(): Promise<IDBDatabase | undefined> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, {keyPath: 'key'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(undefined);
    request.onblocked = () => resolve(undefined);
  });
}

async function readCache(key: string): Promise<ElkNode | undefined> {
  try {
    const db = await openDb();
    if (!db) {
      return undefined;
    }
    const stored = await new Promise<StoredLayout | undefined>((resolve) => {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
    });
    db.close();
    return stored?.result;
  } catch {
    return undefined;
  }
}

async function writeCache(key: string, result: ElkNode) {
  try {
    const db = await openDb();
    if (!db) {
      return;
    }
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    store.put({key, result, time: Date.now()} satisfies StoredLayout);
    // Forget the oldest layouts.
    const all = store.getAll();
    all.onsuccess = () => {
      const layouts = (all.result as StoredLayout[]).sort(
        (a, b) => b.time - a.time,
      );
      for (const old of layouts.slice(STORED_LAYOUTS)) {
        store.delete(old.key);
      }
    };
    store.transaction.oncomplete = () => db.close();
  } catch {
    // Not kept: the layout is computed again next time.
  }
}
