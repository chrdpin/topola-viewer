import {Card, Text, Title} from '@mantine/core';
import {FormattedMessage} from 'react-intl';
import {Logo} from './components/logo';
import {TreeLibrary} from './components/tree_library';

function formatBuildDate(dateString: string | undefined) {
  return dateString?.slice(0, 16) || '';
}

/** The home page: the trees saved on this device. */
export function Intro() {
  return (
    <div id="introContent">
      <div className="backgroundImage" />
      <Card
        className="intro"
        padding="lg"
        shadow="sm"
        withBorder
        style={{
          width: 640,
          maxWidth: '95vw',
          margin: 'auto',
          maxHeight: 'calc(100% - 16px)',
          overflowY: 'auto',
        }}
      >
        <div className="intro-header">
          <Logo size={56} />
          <div>
            <Title order={1} className="intro-title">
              Arbre familial
            </Title>
            <Text c="dimmed" size="sm">
              <FormattedMessage
                id="intro.tagline"
                defaultMessage="Your family trees, kept on this device."
              />
            </Text>
          </div>
        </div>

        <TreeLibrary />

        <Text size="sm" c="dimmed" mt="md">
          <FormattedMessage
            id="intro.private_note"
            defaultMessage={
              'Imported files stay in this browser and are never sent' +
              ' anywhere. To share a tree, send the file itself.'
            }
          />
        </Text>

        <p className="version intro-credit">
          <FormattedMessage
            id="intro.credit"
            defaultMessage="Based on {link}, Apache 2.0 license."
            values={{
              link: (
                <a
                  key="topola-link"
                  href="https://github.com/PeWu/topola-viewer"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Topola Genealogy Viewer
                </a>
              ),
            }}
          />{' '}
          Version {formatBuildDate(import.meta.env.VITE_GIT_TIME)} (
          <a
            href={`https://github.com/chrdpin/topola-viewer/commit/${import.meta.env.VITE_GIT_SHA}`}
          >
            {import.meta.env.VITE_GIT_SHA}
          </a>
          )
        </p>
      </Card>
    </div>
  );
}
