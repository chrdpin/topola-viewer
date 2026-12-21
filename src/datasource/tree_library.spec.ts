import 'fake-indexeddb/auto';
import {afterEach, describe, expect, it} from 'vitest';
import {
  addTree,
  closeLibraryForTests,
  deleteTree,
  getTree,
  libraryHash,
  listTrees,
  nameFromFileName,
  renameTree,
  replaceTree,
  treeIdFromHash,
} from './tree_library';

afterEach(async () => {
  for (const tree of await listTrees()) {
    await deleteTree(tree.id);
  }
  await closeLibraryForTests();
});

describe('tree library', () => {
  it('adds, renames, replaces and deletes a tree', async () => {
    const tree = await addTree(new Blob(['0 HEAD']), 'depin_v80.ged', 'fp1');
    expect(tree.name).toBe('depin_v80');
    expect(await listTrees()).toHaveLength(1);

    await renameTree(tree.id, 'Côté paternel');
    expect((await getTree(tree.id))?.name).toBe('Côté paternel');

    await replaceTree(
      tree.id,
      new Blob(['0 HEAD v81']),
      'depin_v81.ged',
      'fp2',
    );
    const replaced = await getTree(tree.id);
    expect(replaced?.name).toBe('Côté paternel');
    expect(replaced?.fileName).toBe('depin_v81.ged');
    expect(await replaced?.file.text()).toBe('0 HEAD v81');
    expect(replaced?.updatedAt).toBeGreaterThan(tree.updatedAt);

    await deleteTree(tree.id);
    expect(await listTrees()).toHaveLength(0);
  });

  it('does not save the same file twice', async () => {
    const a = await addTree(new Blob(['x']), 'a.ged', 'same');
    const b = await addTree(new Blob(['x']), 'a.ged', 'same');
    expect(b.id).toBe(a.id);
    expect(await listTrees()).toHaveLength(1);
  });

  it('finds the tree of an URL parameter', () => {
    const hash = libraryHash({id: 'abc123', updatedAt: 42});
    expect(treeIdFromHash(hash)).toBe('abc123');
    expect(treeIdFromHash('5d41402abc4b2a76')).toBeUndefined();
  });

  it('names a tree after its file', () => {
    expect(nameFromFileName('vaissieres_v44.ged')).toBe('vaissieres_v44');
    expect(nameFromFileName('famille.GDZ')).toBe('famille');
  });
});
