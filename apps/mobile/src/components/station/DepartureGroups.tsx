import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { trainLink } from '../../lib/station-calls';
import { formatMinutes } from '../../lib/format';
import { stationDays, type CallGroups, type CallRow, type Direction } from '../../lib/station-calls';
import { useSettings } from '../../state/settings';
import { Tap } from '../ui/tap';
import { Text } from '../ui/text';
import { Time } from '../ui/time';
import { TrainStub } from '../ui/train-stub';

type DepartureGroupsProps = {
  groups: CallGroups;
  /** A station's display name from its code. */
  nameOf(code: string): string;
};

const ORDER: Direction[] = ['south', 'north'];

/**
 * Station detail's trains: the main line's under "Hướng Sài Gòn" and "Hướng Hà Nội", then the
 * other lines' by terminus ("Đi Lào Cai"). A row opens the train.
 */
function DepartureGroups({ groups: { main, others }, nameOf }: DepartureGroupsProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-6">
      {main
        ? ORDER.map((dir) => (
            <Group key={dir} title={t(dir === 'south' ? 'station.towardSouth' : 'station.towardNorth')}>
              {main[dir].length === 0 ? (
                <Text variant="footnote" className="py-2 text-ink-2">
                  {t('station.noneThisWay')}
                </Text>
              ) : (
                <Rows rows={main[dir]} nameOf={nameOf} />
              )}
            </Group>
          ))
        : null}
      {others.map(({ terminusCode, rows }) => (
        <Group
          key={terminusCode ?? 'here'}
          title={terminusCode ? t('station.toward', { name: nameOf(terminusCode) }) : t('station.terminatesHere')}
        >
          <Rows rows={rows} nameOf={nameOf} fromOrigin={terminusCode === null} />
        </Group>
      ))}
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-1">
      <Text variant="headline" accessibilityRole="header" className="pb-1">
        {title}
      </Text>
      {children}
    </View>
  );
}

type RowProps = {
  nameOf(code: string): string;
  /** Under "Kết thúc tại ga này": says where the train comes from, not the heading again. */
  fromOrigin?: boolean;
};

function Rows({ rows, ...props }: RowProps & { rows: CallRow[] }) {
  return (
    <View className="overflow-hidden rounded-card bg-surface">
      {rows.map((row, i) => (
        <DepartureRow key={row.trainCode} row={row} first={i === 0} {...props} />
      ))}
    </View>
  );
}

function DepartureRow({ row, nameOf, fromOrigin = false, first }: RowProps & { row: CallRow; first: boolean }) {
  const { t } = useTranslation();
  const { lang } = useSettings();
  const time = row.timeMin === null ? null : formatMinutes(row.timeMin);
  const terminus = nameOf(row.terminusCode);
  const origin = nameOf(row.originCode);
  const days = stationDays(row, lang);
  const spoken = { code: row.trainCode, time: time ?? t('common.noTime') };
  const label = fromOrigin
    ? t('station.rowTerminatesFrom', { ...spoken, origin })
    : row.terminates
      ? t('station.rowTerminates', spoken)
      : t('station.rowDeparts', { ...spoken, name: terminus });
  return (
    <Tap
      ring="inside"
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5 web:hover:bg-surface-2 active:bg-surface-2"
      onPress={() => router.push(trainLink(row))}
      accessibilityRole="button"
      accessibilityLabel={days ? `${label}, ${days}` : label}
    >
      {first ? null : <View className="absolute left-4 right-0 top-0 h-px bg-hairline" />}
      <Time value={time} className={row.terminates ? 'text-ink-2' : undefined} />
      {/* A fixed column, so the terminus lines up whatever the code's length. */}
      <View className="min-w-16">
        <TrainStub code={row.trainCode} />
      </View>
      <View className="flex-1">
        <Text className={row.terminates ? 'text-ink-2' : undefined}>
          {fromOrigin
            ? t('station.fromOrigin', { name: origin })
            : row.terminates
              ? t('station.terminatesHere')
              : t('station.toTerminus', { name: terminus })}
        </Text>
        {days ? (
          <Text variant="footnote" className="text-ink-2">
            {days}
          </Text>
        ) : null}
      </View>
    </Tap>
  );
}

export { DepartureGroups };
export type { DepartureGroupsProps };
