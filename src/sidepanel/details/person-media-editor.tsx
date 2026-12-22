import {ActionIcon, Button, Group, Modal, Text, Tooltip} from '@mantine/core';
import {IconFileText, IconPhotoPlus, IconTrash} from '@tabler/icons-react';
import queryString from 'query-string';
import {SyntheticEvent, useEffect, useMemo, useRef, useState} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import {useLocation, useNavigate} from 'react-router';
import {
  PersonMedia,
  addMedia,
  deleteMedia,
  listMedia,
  shrinkImage,
} from '../../datasource/person_media';
import {
  libraryHash,
  touchTree,
  treeIdFromHash,
} from '../../datasource/tree_library';

const ACCEPT = 'image/*,application/pdf';

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{1,5}$/i, '');
}

/** Small preview of an added file. */
function Thumbnail(props: {media: PersonMedia}) {
  const url = useMemo(
    () =>
      props.media.type.startsWith('image/')
        ? URL.createObjectURL(props.media.blob)
        : undefined,
    [props.media],
  );
  useEffect(
    () => () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    },
    [url],
  );
  return url ? (
    <img className="person-media-thumb" src={url} alt="" />
  ) : (
    <div className="person-media-thumb person-media-doc">
      <IconFileText size={22} />
    </div>
  );
}

/**
 * Adds photos and documents to the selected person of a tree saved on the
 * device, and lists those added in the app so they can be removed. Shown only
 * for trees of the library.
 */
export function PersonMediaEditor(props: {indiId: string}) {
  const intl = useIntl();
  const location = useLocation();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [media, setMedia] = useState<PersonMedia[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<PersonMedia>();

  const search = queryString.parse(location.search);
  const hash = typeof search.file === 'string' ? search.file : '';
  const treeId = treeIdFromHash(hash);

  useEffect(() => {
    let cancelled = false;
    if (treeId) {
      listMedia(treeId)
        .then((all) => {
          if (!cancelled) {
            setMedia(all.filter((item) => item.indiId === props.indiId));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [treeId, props.indiId, hash]);

  if (!treeId) {
    return null;
  }

  /** Opens the new version of the tree, which includes the change. */
  async function reloadTree(id: string) {
    const tree = await touchTree(id);
    navigate(
      {
        pathname: location.pathname,
        search: queryString.stringify({...search, file: libraryHash(tree)}),
      },
      {replace: true},
    );
  }

  async function onFiles(event: SyntheticEvent<HTMLInputElement>) {
    const target = event.target as HTMLInputElement;
    const files = Array.from(target.files || []);
    target.value = '';
    if (!files.length || !treeId) {
      return;
    }
    setBusy(true);
    try {
      for (const file of files) {
        const {blob, type} = await shrinkImage(file);
        await addMedia({
          treeId,
          indiId: props.indiId,
          fileName: file.name,
          type,
          title: titleFromFileName(file.name),
          blob,
        });
      }
      await reloadTree(treeId);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    const item = deleting;
    setDeleting(undefined);
    if (item && treeId) {
      await deleteMedia(item.id);
      await reloadTree(treeId);
    }
  }

  const deleteLabel = intl.formatMessage({
    id: 'media.delete',
    defaultMessage: 'Remove',
  });

  return (
    <div className="item person-media" data-testid="person-media">
      <div className="content">
        {media.length ? (
          <div className="person-media-list">
            {media.map((item) => (
              <Group key={item.id} gap="xs" wrap="nowrap" mb={6}>
                <Thumbnail media={item} />
                <Text size="sm" truncate style={{flex: 1, minWidth: 0}}>
                  {item.title || item.fileName}
                </Text>
                <Tooltip label={deleteLabel}>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    aria-label={deleteLabel}
                    onClick={() => setDeleting(item)}
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            ))}
          </div>
        ) : null}
        <Button
          variant="light"
          size="xs"
          leftSection={<IconPhotoPlus size={16} />}
          loading={busy}
          onClick={() => input.current?.click()}
        >
          <FormattedMessage
            id="media.add"
            defaultMessage="Add a photo or document"
          />
        </Button>
        <input
          ref={input}
          className="hidden"
          type="file"
          accept={ACCEPT}
          multiple
          data-testid="person-media-input"
          onChange={onFiles}
        />
      </div>
      <Modal
        opened={!!deleting}
        onClose={() => setDeleting(undefined)}
        title={deleteLabel}
      >
        <Text size="sm">
          <FormattedMessage
            id="media.delete_confirm"
            defaultMessage="Remove {name} from this person? The file stays on your computer or phone."
            values={{name: <b key="name">{deleting?.title}</b>}}
          />
        </Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setDeleting(undefined)}>
            <FormattedMessage id="library.cancel" defaultMessage="Cancel" />
          </Button>
          <Button color="red" onClick={() => void onDelete()}>
            {deleteLabel}
          </Button>
        </Group>
      </Modal>
    </div>
  );
}
