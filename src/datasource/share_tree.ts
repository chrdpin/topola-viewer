import {Unzipped, strFromU8, strToU8, unzip, zip} from 'fflate';
import {PersonMedia, injectMedia, listMedia, mediaPath} from './person_media';
import {SavedTree, getTree} from './tree_library';

function unzipAsync(data: Uint8Array): Promise<Unzipped> {
  return new Promise((resolve, reject) =>
    unzip(data, (err, result) => (err ? reject(err) : resolve(result))),
  );
}

function zipAsync(files: Unzipped): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    // Photos are already compressed: storing them is faster and as small.
    zip(files, {level: 0}, (err, result) =>
      err ? reject(err) : resolve(result),
    ),
  );
}

/** A file name without characters that phones or Windows refuse. */
export function safeFileName(name: string): string {
  const clean = Array.from(name)
    .filter((char) => char.charCodeAt(0) >= 32)
    .join('')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || 'arbre';
}

/**
 * Builds a .gdz file (a zip with the GEDCOM file and its media) holding the
 * tree as it is shown in the app: the original file, its own images if it was
 * a .gdz, and the photos and documents added in the app.
 */
export async function buildGdz(
  tree: Pick<SavedTree, 'name' | 'file'>,
  media: ReadonlyArray<PersonMedia>,
): Promise<File> {
  const bytes = new Uint8Array(await tree.file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  const files: Unzipped = {};
  let gedcomName = `${safeFileName(tree.name)}.ged`;
  let gedcom: string;
  if (isZip) {
    const unzipped = await unzipAsync(bytes);
    const found = Object.keys(unzipped).find((name) =>
      name.toLowerCase().endsWith('.ged'),
    );
    if (!found) {
      throw new Error('GEDCOM file not found in zip archive.');
    }
    gedcomName = found;
    gedcom = strFromU8(unzipped[found]);
    for (const [name, content] of Object.entries(unzipped)) {
      if (name !== found && !name.endsWith('/')) {
        files[name] = content;
      }
    }
  } else {
    gedcom = strFromU8(bytes);
  }
  files[gedcomName] = strToU8(injectMedia(gedcom, media));
  for (const item of media) {
    files[mediaPath(item)] = new Uint8Array(await item.blob.arrayBuffer());
  }
  const data = await zipAsync(files);
  return new File([data as BlobPart], `${safeFileName(tree.name)}.gdz`, {
    type: 'application/zip',
  });
}

/** Builds the .gdz file of a tree of the library. */
export async function buildTreeGdz(treeId: string): Promise<File> {
  const tree = await getTree(treeId);
  if (!tree) {
    throw new Error(`No tree ${treeId}`);
  }
  return buildGdz(tree, await listMedia(treeId));
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Shares the .gdz file of a tree with the phone's or computer's share menu
 * (messages, mail, Drive...), or downloads it where sharing files is not
 * possible. Returns 'shared', 'downloaded' or 'cancelled'.
 */
export async function shareTree(
  treeId: string,
  title: string,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = await buildTreeGdz(treeId);
  const data = {files: [file], title};
  if (navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        return 'cancelled';
      }
      // Sharing failed (e.g. not allowed here): download instead.
    }
  }
  download(file);
  return 'downloaded';
}
