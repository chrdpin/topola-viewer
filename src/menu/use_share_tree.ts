import queryString from 'query-string';
import {useState} from 'react';
import {useLocation} from 'react-router';
import {shareTree} from '../datasource/share_tree';
import {getTree, treeIdFromHash} from '../datasource/tree_library';

/**
 * Sharing of the tree shown, when it is a tree of the library: `available`
 * says whether there is one, `share` opens the share menu (or downloads the
 * .gdz file) and `busy` is true while the file is being prepared.
 */
export function useShareCurrentTree() {
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const file = queryString.parse(location.search).file;
  const treeId = typeof file === 'string' ? treeIdFromHash(file) : undefined;

  async function share() {
    if (!treeId || busy) {
      return;
    }
    setBusy(true);
    try {
      const tree = await getTree(treeId);
      await shareTree(treeId, tree?.name || 'Arbre familial');
    } catch (e) {
      console.warn('Could not share the tree', e);
    } finally {
      setBusy(false);
    }
  }

  return {available: !!treeId, busy, share};
}
