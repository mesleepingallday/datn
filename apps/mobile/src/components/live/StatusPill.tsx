import type { RunStatus } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { statusTone, type Tone } from '../../lib/live-format';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';

const TONE: Record<Tone, { box: string; text: string }> = {
  ok: { box: 'bg-go-soft', text: 'text-go' },
  warn: { box: 'bg-warn-soft', text: 'text-warn' },
  danger: { box: 'bg-danger-soft', text: 'text-danger' },
  muted: { box: 'bg-surface-2', text: 'text-ink-2' },
};

type StatusPillProps = {
  status: RunStatus;
  /** Whole minutes late; shown as "Chậm 25 phút" while the status is `delayed`. */
  delayMin?: number;
  className?: string;
};

/** A run's live status as words on a soft wash (never colour alone): Đúng giờ, Chậm 25 phút, Đang dừng. */
function StatusPill({ status, delayMin = 0, className }: StatusPillProps) {
  const { t } = useTranslation();
  const tone = TONE[statusTone(status)];
  const label =
    status === 'delayed'
      ? t('live.status.delayed', { count: Math.max(1, Math.round(delayMin)) })
      : t(`live.status.${status}`);
  return (
    <View className={cn('min-h-7 self-start justify-center rounded-full px-3 py-1', tone.box, className)}>
      <Text variant="footnote" className={cn('font-medium', tone.text)}>
        {label}
      </Text>
    </View>
  );
}

export { StatusPill };
export type { StatusPillProps };
