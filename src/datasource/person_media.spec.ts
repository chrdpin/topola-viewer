import 'fake-indexeddb/auto';
import {afterEach, describe, expect, it} from 'vitest';
import {convertGedcom} from '../util/gedcom_util';
import {
  addMedia,
  deleteMedia,
  injectMedia,
  listMedia,
  mediaPath,
} from './person_media';
import {
  addTree,
  closeLibraryForTests,
  deleteTree,
  getTree,
  libraryHash,
  listTrees,
  touchTree,
} from './tree_library';

afterEach(async () => {
  for (const tree of await listTrees()) {
    await deleteTree(tree.id);
  }
  await closeLibraryForTests();
});

const GEDCOM = [
  '0 HEAD',
  '1 CHAR UTF-8',
  '0 @I1@ INDI',
  '1 NAME Jean /Depin/',
  '1 SEX M',
  '0 @I2@ INDI',
  '1 NAME Marie /Plasse/',
  '0 @F1@ FAM',
  '1 HUSB @I1@',
  '1 WIFE @I2@',
  '0 TRLR',
].join('\r\n');

describe('injectMedia', () => {
  it('adds OBJE records under the right persons', () => {
    const result = injectMedia(GEDCOM, [
      {
        id: 'a1',
        indiId: 'I1',
        type: 'image/jpeg',
        fileName: 'IMG_0001.HEIC',
        title: 'Mariage\n1968',
      },
      {
        id: 'b2',
        indiId: 'I2',
        type: 'application/pdf',
        fileName: 'acte.pdf',
      },
      {id: 'c3', indiId: 'I99', type: 'image/png', fileName: 'x.png'},
    ]);
    const lines = result.split('\r\n');
    expect(lines.slice(2, 8)).toEqual([
      '0 @I1@ INDI',
      '1 OBJE',
      '2 FILE photos-appli/a1.jpg',
      '3 FORM jpg',
      '2 TITL Mariage 1968',
      '1 NAME Jean /Depin/',
    ]);
    expect(result).toContain(
      '0 @I2@ INDI\r\n1 OBJE\r\n2 FILE photos-appli/b2.pdf\r\n3 FORM pdf\r\n',
    );
    expect(result).not.toContain('c3');
  });

  it('returns the GEDCOM unchanged without media', () => {
    expect(injectMedia(GEDCOM, [])).toBe(GEDCOM);
  });

  it('gives the person a photo in the chart data', async () => {
    const media = {
      id: 'a1',
      indiId: 'I1',
      type: 'image/jpeg',
      fileName: 'p.jpg',
    };
    const images = new Map([[mediaPath(media), 'blob:photo']]);
    const data = await convertGedcom(injectMedia(GEDCOM, [media]), images);
    const indi = data.chartData.indis.find((i) => i.id === 'I1');
    expect(indi?.images?.[0]?.url).toBe('blob:photo');
  });
});

describe('media storage', () => {
  it('adds, lists and deletes media of a tree', async () => {
    const tree = await addTree(new Blob([GEDCOM]), 'depin.ged', 'fp');
    const added = await addMedia({
      treeId: tree.id,
      indiId: 'I1',
      fileName: 'photo.jpg',
      type: 'image/jpeg',
      blob: new Blob(['jpg']),
    });
    expect((await listMedia(tree.id)).map((m) => m.id)).toEqual([added.id]);
    await deleteMedia(added.id);
    expect(await listMedia(tree.id)).toEqual([]);
  });

  it('deletes the media with their tree', async () => {
    const tree = await addTree(new Blob([GEDCOM]), 'depin.ged', 'fp');
    const other = await addTree(new Blob(['0 HEAD']), 'autre.ged', 'fp2');
    for (const id of [tree.id, other.id]) {
      await addMedia({
        treeId: id,
        indiId: 'I1',
        fileName: 'photo.jpg',
        type: 'image/jpeg',
        blob: new Blob(['jpg']),
      });
    }
    await deleteTree(tree.id);
    expect(await listMedia(tree.id)).toEqual([]);
    expect(await listMedia(other.id)).toHaveLength(1);
  });

  it('changes the URL of a tree when it is touched', async () => {
    const tree = await addTree(new Blob([GEDCOM]), 'depin.ged', 'fp');
    const touched = await touchTree(tree.id);
    expect(libraryHash(touched)).not.toBe(libraryHash(tree));
    expect((await getTree(tree.id))?.updatedAt).toBe(touched.updatedAt);
  });
});
