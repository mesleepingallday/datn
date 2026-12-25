import type { RunBasis, RunStatus } from '@vr/core';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { statusLabel, statusTone, type Tone } from '../../lib/live-format';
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
  /** Required so no caller forgets it; undefined (old server) reads as `timetable`. */
  basis: RunBasis | undefined;
  /** Whole minutes late; shown as "Chậm 25 phút" while the status is `delayed`. */
  delayMin?: number;
  /** Longer words for the same status, such as "Đang dừng, chậm 40 phút". */
  label?: string;
  className?: string;
};

/** A run's live status as words on a soft wash (never colour alone): Theo lịch, Đúng giờ, Chậm 25 phút, Đang dừng. */
function StatusPill({ status, basis, delayMin = 0, label, className }: StatusPillProps) {
  const { t } = useTranslation();
  const tone = TONE[statusTone(status, basis)];
  return (
    <View className={cn('min-h-7 self-start justify-center rounded-full px-3 py-1', tone.box, className)}>
      <Text variant="footnote" className={cn('font-medium', tone.text)}>
        {label ?? statusLabel(t, status, delayMin, basis)}
      </Text>
    </View>
  );
}

export { StatusPill };
export type { StatusPillProps };
