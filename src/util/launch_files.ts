import {useEffect, useRef} from 'react';

interface LaunchParams {
  files: ReadonlyArray<{getFile(): Promise<File>}>;
}

interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

/**
 * Opens the files the installed app was launched with ("Open with" Arbre
 * familial on a .ged or .gdz file, on Windows, Mac or ChromeOS; see
 * file_handlers in vite.config.mts).
 */
export function useLaunchFiles(open: (files: File[]) => void) {
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const launchQueue = (window as unknown as {launchQueue?: LaunchQueue})
      .launchQueue;
    launchQueue?.setConsumer(async (params) => {
      if (!params.files.length) {
        return;
      }
      const files = await Promise.all(params.files.map((f) => f.getFile()));
      openRef.current(files);
    });
  }, []);
}
