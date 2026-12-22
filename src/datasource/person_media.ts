import {MEDIA_STORE, newId, openDb, request} from './tree_library';

/**
 * Photos and documents added in the app to a person of a saved tree. They are
 * kept on the device, apart from the tree's file, so they stay when the file
 * is replaced by a new version. When the tree is opened, they are added to
 * the GEDCOM as OBJE records (see injectMedia), so the chart, the details
 * panel and the shared .gdz file all see them like media of the file itself.
 */
export interface PersonMedia {
  id: string;
  treeId: string;
  /** GEDCOM id of the person, e.g. "I1" (without @). */
  indiId: string;
  /** Name of the file as it was picked. */
  fileName: string;
  /** MIME type, e.g. "image/jpeg". */
  type: string;
  title?: string;
  addedAt: number;
  blob: Blob;
}

/** Folder of these files in the GEDCOM and in shared .gdz files. */
export const MEDIA_FOLDER = 'photos-appli';

async function mediaStore(mode: IDBTransactionMode) {
  const db = await openDb();
  return db.transaction(MEDIA_STORE, mode).objectStore(MEDIA_STORE);
}

export async function listMedia(treeId: string): Promise<PersonMedia[]> {
  const all = (await request(
    (await mediaStore('readonly')).index('treeId').getAll(treeId),
  )) as PersonMedia[] | undefined;
  return (all || []).sort((a, b) => a.addedAt - b.addedAt);
}

export async function addMedia(
  media: Omit<PersonMedia, 'id' | 'addedAt'>,
): Promise<PersonMedia> {
  const record: PersonMedia = {...media, id: newId(), addedAt: Date.now()};
  await request((await mediaStore('readwrite')).put(record));
  return record;
}

export async function deleteMedia(id: string): Promise<void> {
  await request((await mediaStore('readwrite')).delete(id));
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function extension(media: Pick<PersonMedia, 'type' | 'fileName'>): string {
  const fromType = EXTENSIONS[media.type];
  if (fromType) {
    return fromType;
  }
  const match = media.fileName.match(/\.([a-z0-9]{1,5})$/i);
  return match ? match[1].toLowerCase() : 'bin';
}

/** Path of a media file in the GEDCOM and in .gdz files. */
export function mediaPath(
  media: Pick<PersonMedia, 'id' | 'type' | 'fileName'>,
): string {
  return `${MEDIA_FOLDER}/${media.id}.${extension(media)}`;
}

function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Adds an OBJE record under each person that has media, right after the
 * person's "0 @ID@ INDI" line, so the added photo comes first and is the one
 * shown in the chart. Persons missing from the GEDCOM are skipped.
 */
export function injectMedia(
  gedcom: string,
  media: ReadonlyArray<
    Pick<PersonMedia, 'id' | 'indiId' | 'type' | 'fileName' | 'title'>
  >,
): string {
  if (!media.length) {
    return gedcom;
  }
  const newline = gedcom.includes('\r\n') ? '\r\n' : '\n';
  const byIndi = new Map<string, string[]>();
  for (const item of media) {
    const lines = [
      '1 OBJE',
      `2 FILE ${mediaPath(item)}`,
      `3 FORM ${extension(item)}`,
    ];
    const title = oneLine(item.title || '');
    if (title) {
      lines.push(`2 TITL ${title}`);
    }
    const list = byIndi.get(item.indiId) || [];
    list.push(...lines);
    byIndi.set(item.indiId, list);
  }
  return gedcom
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = line.match(/^\s*0\s+@([^@]+)@\s+INDI\s*$/);
      const added = match && byIndi.get(match[1]);
      return added ? [line, ...added] : [line];
    })
    .join(newline);
}

/**
 * Makes a photo smaller before saving it: phone photos are often 5 MB, which
 * would fill the device and the shared files. Other files are kept as is.
 */
export async function shrinkImage(
  file: File,
  maxSide = 1600,
): Promise<{blob: Blob; type: string}> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return {blob: file, type: file.type || 'application/octet-stream'};
  }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 800 * 1024) {
      bitmap.close();
      return {blob: file, type: file.type};
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext('2d')
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    return blob ? {blob, type: 'image/jpeg'} : {blob: file, type: file.type};
  } catch {
    return {blob: file, type: file.type};
  }
}
