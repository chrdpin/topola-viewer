import {Loader, Text} from '@mantine/core';
import {useEffect, useRef, useState} from 'react';
import {FormattedMessage} from 'react-intl';
import {Navigate} from 'react-router';
import {useImportFiles} from '../menu/upload_menu';

const RECEPTION_CACHE = 'arbre-reception';

/** Reads and removes the files left by the service worker. */
async function takeReceivedFiles(): Promise<File[]> {
  if (typeof caches === 'undefined') {
    return [];
  }
  const cache = await caches.open(RECEPTION_CACHE);
  const files: File[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response) {
      const name = decodeURIComponent(
        response.headers.get('X-File-Name') || 'arbre.ged',
      );
      const blob = await response.blob();
      files.push(new File([blob], name, {type: blob.type}));
    }
    await cache.delete(request);
  }
  return files;
}

/**
 * Opens the files shared to the app from another app (Android share menu),
 * then shows the tree, which is saved in "My trees".
 */
export function ReceivePage() {
  const importFiles = useImportFiles();
  const started = useRef(false);
  const [nothing, setNothing] = useState(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    void (async () => {
      try {
        const files = await takeReceivedFiles();
        if (!files.length) {
          setNothing(true);
          return;
        }
        await importFiles(files, {replace: true});
      } catch (e) {
        console.warn('Could not open the received files', e);
        setNothing(true);
      }
    })();
  }, [importFiles]);

  if (nothing) {
    return <Navigate to="/" replace />;
  }
  return (
    <div className="receive-page">
      <Loader />
      <Text mt="md">
        <FormattedMessage
          id="receive.opening"
          defaultMessage="Opening the received tree…"
        />
      </Text>
    </div>
  );
}
