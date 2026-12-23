import {Button, Modal, Text} from '@mantine/core';
import {IconDownload} from '@tabler/icons-react';
import {useState} from 'react';
import {FormattedMessage} from 'react-intl';
import {promptInstall, useInstallMode} from '../util/install_prompt';

/**
 * "Install" button in the top bar, shown only while the app can be installed:
 * the browser's own offer is easy to miss.
 */
export function InstallButton(props: {compact?: boolean}) {
  const mode = useInstallMode();
  const [iosHelp, setIosHelp] = useState(false);
  if (!mode) {
    return null;
  }
  return (
    <>
      <Button
        variant="light"
        size="compact-sm"
        leftSection={props.compact ? undefined : <IconDownload size={16} />}
        onClick={() =>
          mode === 'prompt' ? void promptInstall() : setIosHelp(true)
        }
        style={{marginRight: 8}}
      >
        {props.compact ? (
          <FormattedMessage
            id="install.button.short"
            defaultMessage="Install"
          />
        ) : (
          <FormattedMessage id="install.button" defaultMessage="Install" />
        )}
      </Button>
      <Modal
        opened={iosHelp}
        onClose={() => setIosHelp(false)}
        title={
          <FormattedMessage
            id="install.ios.title"
            defaultMessage="Install on iPhone or iPad"
          />
        }
        centered
      >
        <Text>
          <FormattedMessage
            id="install.ios.text"
            defaultMessage="In Safari, tap the Share button, then “Add to Home Screen”."
          />
        </Text>
      </Modal>
    </>
  );
}
