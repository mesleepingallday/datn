import { CircleAlert, RotateCcw } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../design/theme';
import { ApiError } from '../lib/api';
import { useSettings } from '../state/settings';
import { Mascot, type MascotPose } from './mascot/Mascot';
import { Button } from './ui/button';
import { Icon } from './ui/icon';
import { Text } from './ui/text';

/** Error codes with their own words in the `errors` namespace; anything else gets the fallback. */
const KNOWN_CODES = ['NETWORK', 'BAD_RESPONSE', 'STATION_NOT_FOUND', 'TRAIN_NOT_FOUND', 'AMBIGUOUS_STATION', 'RUN_NOT_FOUND', 'INCIDENT_NOT_FOUND'] as const;
type KnownCode = (typeof KNOWN_CODES)[number] | 'fallback';

/** Bol in the state views: big enough to read, small enough to leave the words on a short screen. */
const BOL_SIZE = 136;

function errorCode(error: unknown): KnownCode {
  const code = error instanceof ApiError ? error.code : null;
  return KNOWN_CODES.find((k) => k === code) ?? 'fallback';
}

/** Loading: a quiet go spinner, named for screen readers. Lists use skeletons instead (T4). */
export function LoadingView() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      className="flex-1 items-center justify-center p-6"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('common.loading')}
    >
      <ActivityIndicator color={colors.go} />
    </View>
  );
}

/**
 * Nothing to show: Bol looking (or another pose), an optional title, one line of direction
 * (`message`), optional content of the caller's own (a date switcher, suggestion chips) and an
 * optional action.
 */
export function EmptyView({
  message,
  title,
  action,
  pose = 'search',
  children,
}: {
  /** What to do next, in one line; the only text when there is no title. */
  message: string;
  title?: string;
  action?: { label: string; onPress: () => void };
  pose?: MascotPose;
  /** Shown under the message, centred, at most 360 wide. */
  children?: ReactNode;
}) {
  return (
    <View className="flex-1 items-center justify-center p-6">
      <View className="w-full max-w-[360px] items-center gap-2">
        <Mascot pose={pose} size={BOL_SIZE} />
        {title ? (
          <Text variant="headline" className="mt-1 text-center" accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        <Text className="text-center text-ink-2">{message}</Text>
        {children ? <View className="mt-3 w-full items-center">{children}</View> : null}
        {action ? (
          <Button className="mt-3 self-center" label={action.label} onPress={action.onPress} />
        ) : null}
      </View>
    </View>
  );
}

/**
 * A failed request: Bol with the unplugged cable, what happened (danger, with an icon), what to
 * do, the server address when it could not be reached, and Retry.
 */
export function ErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const { apiUrl } = useSettings();
  const code = errorCode(error);
  const showUrl = code === 'NETWORK' || code === 'BAD_RESPONSE';
  return (
    <View className="flex-1 items-center justify-center p-6">
      <View className="w-full max-w-[360px] items-center gap-2">
        <Mascot pose="oops" size={BOL_SIZE} />
        {/* The icon sits on the first line when the title wraps. */}
        <View className="mt-1 flex-row items-start justify-center gap-2" accessible accessibilityRole="alert">
          <Icon as={CircleAlert} size={20} className="mt-px text-danger" />
          <Text variant="headline" className="shrink text-center text-danger">
            {t(`errors.${code}`)}
          </Text>
        </View>
        <Text className="text-center text-ink-2">{t(`errors.hint.${code}`)}</Text>
        {showUrl ? (
          <Text variant="footnote" className="text-center text-ink-2" selectable>
            {apiUrl}
          </Text>
        ) : null}
        <Button className="mt-3 self-center" variant="secondary" icon={RotateCcw} label={t('common.retry')} onPress={onRetry} />
      </View>
    </View>
  );
}
