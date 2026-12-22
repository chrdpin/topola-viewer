import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import {
  IconFileImport,
  IconPencil,
  IconRefresh,
  IconShare,
  IconTrash,
} from '@tabler/icons-react';
import {SyntheticEvent, useEffect, useRef, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import {Link, useLocation} from 'react-router';
import {loadFile} from '../datasource/load_data';
import {shareTree} from '../datasource/share_tree';
import {
  SavedTreeInfo,
  deleteTree,
  libraryHash,
  listTrees,
  renameTree,
  replaceTree,
} from '../datasource/tree_library';
import {UPLOAD_ACCEPT, useUploadHandler} from '../menu/upload_menu';
import {fileFingerprint} from '../util/file_fingerprint';
import {buildSearchWithPreservedLang} from '../util/locale';

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

/**
 * "My trees": the trees saved on this device, to open, rename, replace by a
 * new version of the file, or delete. Importing works like the "Open file"
 * menu, which saves every file it opens; it has its own file input because
 * on phones that menu is only in the drawer.
 */
export function TreeLibrary() {
  const intl = useIntl();
  const location = useLocation();
  const [trees, setTrees] = useState<SavedTreeInfo[]>();
  const [renaming, setRenaming] = useState<SavedTreeInfo>();
  const [newName, setNewName] = useState('');
  const [deleting, setDeleting] = useState<SavedTreeInfo>();
  const [error, setError] = useState<string>();
  const replaceInput = useRef<HTMLInputElement>(null);
  const replacing = useRef<SavedTreeInfo>(undefined);
  const handleUpload = useUploadHandler();
  const [sharing, setSharing] = useState<string>();

  async function onShare(tree: SavedTreeInfo) {
    setSharing(tree.id);
    try {
      await shareTree(tree.id, tree.name);
    } catch (e) {
      setError(String(e));
    } finally {
      setSharing(undefined);
    }
  }

  async function refresh() {
    try {
      setTrees(await listTrees());
    } catch (e) {
      setError(String(e));
      setTrees([]);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onReplaceFile(event: SyntheticEvent<HTMLInputElement>) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const tree = replacing.current;
    if (!file || !tree) {
      return;
    }
    const {gedcom} = await loadFile(file);
    await replaceTree(
      tree.id,
      file,
      file.name,
      fileFingerprint(file, gedcom, ''),
    );
    await refresh();
  }

  async function onRename() {
    if (renaming && newName.trim()) {
      await renameTree(renaming.id, newName.trim());
      await refresh();
    }
    setRenaming(undefined);
  }

  async function onDelete() {
    if (deleting) {
      await deleteTree(deleting.id);
      await refresh();
    }
    setDeleting(undefined);
  }

  function openLink(tree: SavedTreeInfo) {
    return {
      pathname: '/view',
      search: buildSearchWithPreservedLang(location.search, {
        file: libraryHash(tree),
      }),
    };
  }

  return (
    <div className="tree-library" data-testid="tree-library">
      <Group justify="space-between" mb="xs">
        <h3 style={{margin: 0}}>
          <FormattedMessage id="library.title" defaultMessage="My trees" />
        </h3>
        <Button
          component="label"
          htmlFor="libraryFileInput"
          size="xs"
          leftSection={<IconFileImport size={16} />}
        >
          <FormattedMessage id="library.import" defaultMessage="Import" />
        </Button>
      </Group>

      {error ? (
        <Text c="red" size="sm">
          {error}
        </Text>
      ) : null}

      {trees && !trees.length && !error ? (
        <Text size="sm" c="dimmed" className="tree-library-empty">
          <FormattedMessage
            id="library.empty"
            defaultMessage={
              'No saved tree yet. Import a GEDCOM file (.ged or .gdz):' +
              ' it will stay on this device.'
            }
          />
        </Text>
      ) : null}
      <Stack gap={6} mb="md">
        {trees?.map((tree) => (
          <Group
            key={tree.id}
            className="tree-library-item"
            justify="space-between"
            wrap="nowrap"
          >
            <Link to={openLink(tree)} style={{minWidth: 0, flex: 1}}>
              <Text fw={700} truncate>
                {tree.name}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {tree.fileName} · {formatSize(tree.size)} ·{' '}
                {intl.formatDate(tree.updatedAt, {dateStyle: 'medium'})}
              </Text>
            </Link>
            <Group gap={4} wrap="nowrap">
              <Tooltip
                label={intl.formatMessage({
                  id: 'library.share',
                  defaultMessage: 'Share (with its photos)',
                })}
              >
                <ActionIcon
                  variant="subtle"
                  loading={sharing === tree.id}
                  aria-label={intl.formatMessage({
                    id: 'library.share',
                    defaultMessage: 'Share (with its photos)',
                  })}
                  onClick={() => void onShare(tree)}
                >
                  <IconShare size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip
                label={intl.formatMessage({
                  id: 'library.rename',
                  defaultMessage: 'Rename',
                })}
              >
                <ActionIcon
                  variant="subtle"
                  aria-label={intl.formatMessage({
                    id: 'library.rename',
                    defaultMessage: 'Rename',
                  })}
                  onClick={() => {
                    setNewName(tree.name);
                    setRenaming(tree);
                  }}
                >
                  <IconPencil size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip
                label={intl.formatMessage({
                  id: 'library.replace',
                  defaultMessage: 'Replace with a new version',
                })}
              >
                <ActionIcon
                  variant="subtle"
                  aria-label={intl.formatMessage({
                    id: 'library.replace',
                    defaultMessage: 'Replace with a new version',
                  })}
                  onClick={() => {
                    replacing.current = tree;
                    replaceInput.current?.click();
                  }}
                >
                  <IconRefresh size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip
                label={intl.formatMessage({
                  id: 'library.delete',
                  defaultMessage: 'Delete',
                })}
              >
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={intl.formatMessage({
                    id: 'library.delete',
                    defaultMessage: 'Delete',
                  })}
                  onClick={() => setDeleting(tree)}
                >
                  <IconTrash size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
        ))}
      </Stack>

      <input
        className="hidden"
        type="file"
        accept={UPLOAD_ACCEPT}
        id="libraryFileInput"
        multiple
        onChange={handleUpload}
      />
      <input
        ref={replaceInput}
        className="hidden"
        type="file"
        data-testid="replace-input"
        onChange={onReplaceFile}
      />

      <Modal
        opened={!!renaming}
        onClose={() => setRenaming(undefined)}
        title={intl.formatMessage({
          id: 'library.rename',
          defaultMessage: 'Rename',
        })}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onRename();
          }}
        >
          <TextInput
            data-autofocus
            value={newName}
            onChange={(e) => setNewName(e.currentTarget.value)}
          />
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={() => setRenaming(undefined)}>
              <FormattedMessage id="library.cancel" defaultMessage="Cancel" />
            </Button>
            <Button type="submit">
              <FormattedMessage id="library.save" defaultMessage="Save" />
            </Button>
          </Group>
        </form>
      </Modal>

      <Modal
        opened={!!deleting}
        onClose={() => setDeleting(undefined)}
        title={intl.formatMessage({
          id: 'library.delete',
          defaultMessage: 'Delete',
        })}
      >
        <Text size="sm">
          <FormattedMessage
            id="library.delete_confirm"
            defaultMessage="Delete the tree {name} from this device?"
            values={{name: <b key="name">{deleting?.name}</b>}}
          />
        </Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setDeleting(undefined)}>
            <FormattedMessage id="library.cancel" defaultMessage="Cancel" />
          </Button>
          <Button color="red" onClick={() => void onDelete()}>
            <FormattedMessage id="library.delete" defaultMessage="Delete" />
          </Button>
        </Group>
      </Modal>
    </div>
  );
}
