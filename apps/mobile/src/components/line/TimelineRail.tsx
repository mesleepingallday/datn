import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from '../ui/text';

/**
 * The pieces of a vertical line (spec §2, "the line"): each row of a timeline or line diagram
 * puts a `RailCell` in a fixed-width column at its start, and the cells join into one rail.
 * - Your segment is a thick `go` rail (`seg: 'go'`), the rest a thin hairline (`'idle'`).
 * - Day changes are a `DayDivider` row, never a "+1" badge.
 */
export type RailSeg = 'go' | 'idle' | 'none';
/**
 * - `start` / `end`: where your trip boards and alights (a go ring).
 * - `mid`: a stop inside your segment (a small go dot).
 * - `outside`: a stop outside it (a small hairline dot).
 * - `major`: a bigger ink-2 dot, for the line diagram's major stations.
 * - `none`: the rail only.
 */
export type RailDot = 'start' | 'end' | 'mid' | 'outside' | 'major' | 'none';

/** Width of the rail column; rows and dividers use it so the rail lines up. */
export const RAIL_WIDTH = 28;
/** Where the dot sits from the top of the row, to match the first text line. */
const DOT_CENTER = 22;

const SEG_CLASS: Record<Exclude<RailSeg, 'none'>, { className: string; width: number }> = {
  go: { className: 'bg-go', width: 4 },
  idle: { className: 'bg-hairline', width: 2 },
};

function Seg({ seg, top }: { seg: RailSeg; top: boolean }) {
  if (seg === 'none') return null;
  const look = SEG_CLASS[seg];
  return (
    <View
      className={cn('absolute', look.className)}
      style={[
        { width: look.width, left: (RAIL_WIDTH - look.width) / 2 },
        top ? { top: 0, height: DOT_CENTER } : { top: DOT_CENTER, bottom: 0 },
      ]}
    />
  );
}

function Dot({ dot }: { dot: RailDot }) {
  if (dot === 'none') return null;
  const ring = dot === 'start' || dot === 'end';
  const size = ring ? 16 : dot === 'major' ? 12 : 8;
  return (
    <View
      className={cn(
        'absolute rounded-full',
        ring ? 'border-go bg-surface' : dot === 'mid' ? 'bg-go' : dot === 'major' ? 'bg-ink-2' : 'bg-hairline',
      )}
      style={[
        { width: size, height: size, left: (RAIL_WIDTH - size) / 2, top: DOT_CENTER - size / 2 },
        ring ? { borderWidth: 4 } : null,
      ]}
    />
  );
}

type RailCellProps = {
  /** The rail above the dot (joins the row before). */
  above?: RailSeg;
  /** The rail below the dot (joins the row after). */
  below?: RailSeg;
  dot?: RailDot;
};

/** The rail column of one row: stretches to the row's height. Decorative. */
export function RailCell({ above = 'idle', below = 'idle', dot = 'none' }: RailCellProps) {
  return (
    <View
      style={{ width: RAIL_WIDTH, alignSelf: 'stretch', minHeight: DOT_CENTER * 2 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Seg seg={above} top />
      <Seg seg={below} top={false} />
      <Dot dot={dot} />
    </View>
  );
}

type RailRowProps = RailCellProps & {
  children: ReactNode;
  className?: string;
};

/** A row with the rail cell at the start and `children` beside it (min 48 dp tall). */
export function RailRow({ children, className, ...cell }: RailRowProps) {
  return (
    <View className={cn('min-h-12 flex-row', className)}>
      <RailCell {...cell} />
      <View className="flex-1 justify-center py-2.5 pl-2">{children}</View>
    </View>
  );
}

type DayDividerProps = {
  /** E.g. "Thứ Bảy, 12/12" or "Ngày 2". */
  label: string;
  /** The rail passing through the divider. */
  seg?: RailSeg;
};

/** A day change between rows: the rail continues, a hairline and the new day's label beside it. */
export function DayDivider({ label, seg = 'idle' }: DayDividerProps) {
  const look = seg === 'none' ? null : SEG_CLASS[seg];
  return (
    <View className="min-h-10 flex-row items-center" accessibilityRole="header">
      <View style={{ width: RAIL_WIDTH, alignSelf: 'stretch' }} accessibilityElementsHidden importantForAccessibility="no">
        {look ? (
          <View
            className={cn('absolute bottom-0 top-0', look.className)}
            style={{ width: look.width, left: (RAIL_WIDTH - look.width) / 2 }}
          />
        ) : null}
      </View>
      <View className="flex-1 flex-row items-center gap-2 pl-2">
        <Text variant="caption" className="text-ink-2">
          {label}
        </Text>
        <View className="h-px flex-1 bg-hairline" />
      </View>
    </View>
  );
}
