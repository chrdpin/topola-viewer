import {Menu, useMantineColorScheme} from '@mantine/core';
import {
  IconCheck,
  IconDeviceDesktop,
  IconMoon,
  IconPalette,
  IconSun,
} from '@tabler/icons-react';
import {ReactNode} from 'react';
import {FormattedMessage, useIntl} from 'react-intl';
import {useAppStyle} from '../theme/app_theme';
import {AppStyle} from '../theme/chart_look';

type Mode = 'light' | 'dark' | 'auto';

/** Top bar button to choose the look and light, dark or automatic mode. */
export function AppearanceMenu() {
  const intl = useIntl();
  const {style, setStyle} = useAppStyle();
  const {colorScheme, setColorScheme} = useMantineColorScheme();

  function check(selected: boolean): ReactNode {
    return selected ? <IconCheck size={16} /> : <span style={{width: 16}} />;
  }

  const styles: Array<{value: AppStyle; label: ReactNode}> = [
    {
      value: 'moderne',
      label: (
        <FormattedMessage id="appearance.modern" defaultMessage="Modern" />
      ),
    },
    {
      value: 'chaleureux',
      label: <FormattedMessage id="appearance.warm" defaultMessage="Warm" />,
    },
  ];
  const modes: Array<{value: Mode; label: ReactNode; icon: ReactNode}> = [
    {
      value: 'light',
      label: <FormattedMessage id="appearance.light" defaultMessage="Light" />,
      icon: <IconSun size={16} />,
    },
    {
      value: 'dark',
      label: <FormattedMessage id="appearance.dark" defaultMessage="Dark" />,
      icon: <IconMoon size={16} />,
    },
    {
      value: 'auto',
      label: (
        <FormattedMessage
          id="appearance.auto"
          defaultMessage="Same as the device"
        />
      ),
      icon: <IconDeviceDesktop size={16} />,
    },
  ];
  const title = intl.formatMessage({
    id: 'appearance.title',
    defaultMessage: 'Appearance',
  });

  return (
    <Menu shadow="md" width={230} position="bottom-end" keepMounted>
      <Menu.Target>
        <div
          role="button"
          tabIndex={0}
          className="topbar-item"
          aria-label={title}
          title={title}
        >
          <IconPalette size={20} />
        </div>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          <FormattedMessage id="appearance.style" defaultMessage="Style" />
        </Menu.Label>
        {styles.map((item) => (
          <Menu.Item
            key={item.value}
            leftSection={check(style === item.value)}
            onClick={() => setStyle(item.value)}
          >
            {item.label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Label>
          <FormattedMessage id="appearance.mode" defaultMessage="Mode" />
        </Menu.Label>
        {modes.map((item) => (
          <Menu.Item
            key={item.value}
            leftSection={check(colorScheme === item.value)}
            rightSection={item.icon}
            onClick={() => setColorScheme(item.value)}
          >
            {item.label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
