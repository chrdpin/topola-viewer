/**
 * Library of family trees saved on the device, in IndexedDB. The files never
 * leave the device: they are stored as they were opened (.ged or .gdz) and
 * read again when a tree is opened, also offline.
 */

const DB_NAME = 'arbre-familial';
const DB_VERSION = 1;
const STORE = 'trees';

/** Prefix of the `file=` URL parameter of a tree opened from the library. */
const LIBRARY_HASH_PREFIX = 'arbre-';

export interface SavedTree {
  id: string;
  /** Name shown in the library, which the user can change. */
  name: string;
  /** Name of the file that was imported last. */
  fileName: string;
  size: number;
  addedAt: number;
  updatedAt: number;
  /** Fingerprint of the content, to avoid saving the same file twice. */
  fingerprint: string;
  file: Blob;
}

/** A tree without its file, for the list. */
export type SavedTreeInfo = Omit<SavedTree, 'file'>;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let dbPromise: Promise<IDBDatabase> | undefined;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, {keyPath: 'id'});
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = undefined;
    });
  }
  return dbPromise;
}

async function store(mode: IDBTransactionMode) {
  const db = await openDb();
  return db.transaction(STORE, mode).objectStore(STORE);
}

/** Asks the browser not to clear the library when space runs low. */
function requestPersistentStorage() {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Not supported: the library still works, with the browser's defaults.
  }
}

/** Name of a tree from its file name: without the extension. */
export function nameFromFileName(fileName: string): string {
  return fileName.replace(/\.(ged|gdz|gedzip|zip)$/i, '') || fileName;
}

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Returns the trees of the library, most recently changed first. */
export async function listTrees(): Promise<SavedTreeInfo[]> {
  const all = (await request((await store('readonly')).getAll())) as
    | SavedTree[]
    | undefined;
  return (all || [])
    .map((tree) => {
      const info: Partial<SavedTree> = {...tree};
      delete info.file;
      return info as SavedTreeInfo;
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getTree(id: string): Promise<SavedTree | undefined> {
  return (await request((await store('readonly')).get(id))) as
    | SavedTree
    | undefined;
}

/**
 * Saves a file as a new tree. A file already in the library (same content)
 * is not saved again: its tree is returned.
 */
export async function addTree(
  file: Blob,
  fileName: string,
  fingerprint: string,
): Promise<SavedTreeInfo> {
  const existing = (await listTrees()).find(
    (tree) => tree.fingerprint === fingerprint,
  );
  if (existing) {
    return existing;
  }
  const now = Date.now();
  const tree: SavedTree = {
    id: newId(),
    name: nameFromFileName(fileName),
    fileName,
    size: file.size,
    addedAt: now,
    updatedAt: now,
    fingerprint,
    file,
  };
  await request((await store('readwrite')).put(tree));
  requestPersistentStorage();
  const info: Partial<SavedTree> = {...tree};
  delete info.file;
  return info as SavedTreeInfo;
}

/** Replaces the file of a tree by a new version, keeping its name. */
export async function replaceTree(
  id: string,
  file: Blob,
  fileName: string,
  fingerprint: string,
): Promise<void> {
  const tree = await getTree(id);
  if (!tree) {
    throw new Error(`No tree ${id}`);
  }
  await request(
    (await store('readwrite')).put({
      ...tree,
      file,
      fileName,
      fingerprint,
      size: file.size,
      updatedAt: Math.max(Date.now(), tree.updatedAt + 1),
    }),
  );
}

export async function renameTree(id: string, name: string): Promise<void> {
  const tree = await getTree(id);
  if (!tree) {
    throw new Error(`No tree ${id}`);
  }
  await request((await store('readwrite')).put({...tree, name}));
}

export async function deleteTree(id: string): Promise<void> {
  await request((await store('readwrite')).delete(id));
}

/**
 * The `file=` URL parameter that opens a tree. It changes with each new
 * version of the file, so that no cached copy of an older version is used.
 */
export function libraryHash(tree: Pick<SavedTree, 'id' | 'updatedAt'>) {
  return `${LIBRARY_HASH_PREFIX}${tree.id}-${tree.updatedAt}`;
}

/** The id of the tree of a `file=` URL parameter, if it is one. */
export function treeIdFromHash(hash: string): string | undefined {
  if (!hash.startsWith(LIBRARY_HASH_PREFIX)) {
    return undefined;
  }
  const rest = hash.slice(LIBRARY_HASH_PREFIX.length);
  const dash = rest.lastIndexOf('-');
  return dash > 0 ? rest.slice(0, dash) : undefined;
}

/** For tests: closes the database so that a new one can be opened. */
export async function closeLibraryForTests() {
  if (dbPromise) {
    (await dbPromise).close();
    dbPromise = undefined;
  }
}
