import {strFromU8, strToU8, unzipSync, zipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {PersonMedia} from './person_media';
import {buildGdz, safeFileName} from './share_tree';

const GEDCOM = '0 HEAD\n0 @I1@ INDI\n1 NAME Jean /Depin/\n0 TRLR';

const PHOTO: PersonMedia = {
  id: 'p1',
  treeId: 't',
  indiId: 'I1',
  fileName: 'photo.jpg',
  type: 'image/jpeg',
  addedAt: 1,
  blob: new Blob([new Uint8Array([1, 2, 3])]),
};

async function contents(file: File) {
  return unzipSync(new Uint8Array(await file.arrayBuffer()));
}

describe('buildGdz', () => {
  it('packs a .ged file with the photos added in the app', async () => {
    const file = await buildGdz(
      {name: 'Côté paternel', file: new Blob([GEDCOM])},
      [PHOTO],
    );
    expect(file.name).toBe('Côté paternel.gdz');
    const files = await contents(file);
    expect(Object.keys(files).sort()).toEqual([
      'Côté paternel.ged',
      'photos-appli/p1.jpg',
    ]);
    expect(strFromU8(files['Côté paternel.ged'])).toContain(
      '0 @I1@ INDI\n1 OBJE\n2 FILE photos-appli/p1.jpg',
    );
    expect(Array.from(files['photos-appli/p1.jpg'])).toEqual([1, 2, 3]);
  });

  it('keeps the images of a .gdz file', async () => {
    const original = zipSync({
      'arbre.ged': strToU8(GEDCOM),
      'images/grand-pere.jpg': new Uint8Array([9]),
    });
    const file = await buildGdz(
      {name: 'arbre', file: new Blob([original as BlobPart])},
      [PHOTO],
    );
    expect(Object.keys(await contents(file)).sort()).toEqual([
      'arbre.ged',
      'images/grand-pere.jpg',
      'photos-appli/p1.jpg',
    ]);
  });
});

describe('safeFileName', () => {
  it('removes characters refused in file names', () => {
    expect(safeFileName('Depin / Vaissières: v80?')).toBe(
      'Depin Vaissières v80',
    );
    expect(safeFileName('  ')).toBe('arbre');
  });
});
