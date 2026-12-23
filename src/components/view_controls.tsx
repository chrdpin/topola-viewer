import {Button} from '@mantine/core';
import {IconArrowBackUp, IconMaximize} from '@tabler/icons-react';
import {FormattedMessage} from 'react-intl';

interface Props {
  /** Returns to the previous person, when there is one. */
  onBack?: () => void;
  /** Shows the whole tree on screen (full tree only). */
  onFit?: () => void;
}

/** Buttons at the bottom left of the chart to find one's way back. */
export function ViewControls(props: Props) {
  if (!props.onBack && !props.onFit) {
    return null;
  }
  return (
    <div className="view-controls">
      {props.onBack && (
        <Button
          variant="default"
          size="xs"
          leftSection={<IconArrowBackUp size={16} />}
          onClick={props.onBack}
        >
          <FormattedMessage id="view.back" defaultMessage="Previous person" />
        </Button>
      )}
      {props.onFit && (
        <Button
          variant="default"
          size="xs"
          leftSection={<IconMaximize size={16} />}
          onClick={props.onFit}
        >
          <FormattedMessage id="view.fit" defaultMessage="Whole tree" />
        </Button>
      )}
    </div>
  );
}
