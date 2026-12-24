import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { trainLink } from '../../lib/station-calls';
import { formatMinutes } from '../../lib/format';
import type { CallGroups, CallRow, Direction } from '../../lib/station-calls';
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

/** Station detail's trains, under "Hướng Sài Gòn" and "Hướng Hà Nội". A row opens the train. */
function DepartureGroups({ groups, nameOf }: DepartureGroupsProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-6">
      {ORDER.map((dir) => (
        <View key={dir} className="gap-1">
          <Text variant="headline" accessibilityRole="header" className="pb-1">
            {t(dir === 'south' ? 'station.towardSouth' : 'station.towardNorth')}
          </Text>
          {groups[dir].length === 0 ? (
            <Text variant="footnote" className="py-2 text-ink-2">
              {t('station.noneThisWay')}
            </Text>
          ) : (
            <View className="overflow-hidden rounded-card bg-surface">
              {groups[dir].map((row, i) => (
                <DepartureRow key={row.trainCode} row={row} nameOf={nameOf} first={i === 0} />
              ))}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

function DepartureRow({ row, nameOf, first }: { row: CallRow; nameOf(code: string): string; first: boolean }) {
  const { t } = useTranslation();
  const time = row.timeMin === null ? null : formatMinutes(row.timeMin);
  const terminus = nameOf(row.terminusCode);
  const label = row.terminates
    ? t('station.rowTerminates', { code: row.trainCode, time: time ?? t('common.noTime') })
    : t('station.rowDeparts', { code: row.trainCode, time: time ?? t('common.noTime'), name: terminus });
  return (
    <Tap
      ring="inside"
      className="min-h-14 flex-row items-center gap-3 px-4 py-2.5 web:hover:bg-surface-2 active:bg-surface-2"
      onPress={() => router.push(trainLink(row))}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {first ? null : <View className="absolute left-4 right-0 top-0 h-px bg-hairline" />}
      <Time value={time} className={row.terminates ? 'text-ink-2' : undefined} />
      {/* A fixed column, so the terminus lines up whatever the code's length. */}
      <View className="min-w-16">
        <TrainStub code={row.trainCode} />
      </View>
      <Text className={row.terminates ? 'flex-1 text-ink-2' : 'flex-1'}>
        {row.terminates ? t('station.terminatesHere') : t('station.toTerminus', { name: terminus })}
      </Text>
    </Tap>
  );
}

export { DepartureGroups };
export type { DepartureGroupsProps };
