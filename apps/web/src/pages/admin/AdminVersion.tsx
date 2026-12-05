import { Badge, Group, Text, Tooltip } from '@mantine/core';
import {
  type Icon,
  IconAlertOctagon,
  IconAlertTriangle,
  IconArrowUp,
  IconCircleCheck,
  IconSparkles,
} from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useUpdateStatus } from '@/hooks/instance';
import type { UpdateLevel } from '@/schemas';

/** One look per kind of release: color and icon get stronger with the risk of updating. */
const LOOKS: Record<UpdateLevel, { color: string; Icon: Icon }> = {
  patch: { color: 'blue', Icon: IconArrowUp },
  minor: { color: 'teal', Icon: IconSparkles },
  major: { color: 'orange', Icon: IconAlertTriangle },
  breaking: { color: 'red', Icon: IconAlertOctagon },
};

/**
 * The Admin page's footer: the running version, and whether a newer release is out and how risky
 * it is to update. The badge opens the release notes. Nothing shows until the server answers.
 */
export function AdminVersion(): JSX.Element | null {
  const { t } = useTranslation();
  const status = useUpdateStatus();
  if (!status.data) return null;
  const { current, update } = status.data;
  const version = (
    <Text size="xs" c="dimmed">
      {t('instance.update.version', { version: current })}
    </Text>
  );

  return (
    <Group component="footer" gap="xs" wrap="nowrap">
      {update ? (
        <>
          {version}
          <UpdateBadge level={update.level} latest={update.latest} url={update.url} />
        </>
      ) : (
        <Tooltip label={t('instance.update.upToDate')} withArrow>
          <Group gap={4} wrap="nowrap">
            {version}
            <IconCircleCheck size={14} stroke={1.5} color="var(--mantine-color-dimmed)" aria-hidden />
          </Group>
        </Tooltip>
      )}
    </Group>
  );
}

function UpdateBadge({ level, latest, url }: { level: UpdateLevel; latest: string; url: string }): JSX.Element {
  const { t } = useTranslation();
  const { color, Icon } = LOOKS[level];
  const tip = t('instance.update.updateOut', { latest, hint: t(`instance.update.levels.${level}.hint`) });
  return (
    <Tooltip label={tip} withArrow multiline w={260}>
      <Badge
        component="a"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${tip} ${t('instance.update.releaseNotes')}`}
        color={color}
        variant={level === 'patch' || level === 'minor' ? 'light' : 'filled'}
        size="sm"
        leftSection={<Icon size={12} stroke={2} aria-hidden />}
        style={{ cursor: 'pointer' }}
      >
        <bdi dir="ltr">v{latest}</bdi> · {t(`instance.update.levels.${level}.label`)}
      </Badge>
    </Tooltip>
  );
}
