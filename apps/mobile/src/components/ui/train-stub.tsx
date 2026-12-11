import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Tap, type TapProps } from './tap';
import { Text } from './text';

type TrainStubProps = {
  /** The train code, e.g. `SE3`. */
  code: string;
  /** `sm` inline in text and rows; `md` in headers. */
  size?: 'sm' | 'md';
  /** Makes it a link (e.g. to `/train/SE3`); 48 dp target through the hit slop. */
  onPress?: TapProps['onPress'];
  /** Spoken label; default the code. */
  accessibilityLabel?: string;
  className?: string;
};

/** The train-code stub: a bol pill with on-bol semibold text. Pink is a fill here, never text. */
function TrainStub({ code, size = 'sm', onPress, accessibilityLabel, className }: TrainStubProps) {
  const box = cn(
    'self-start flex-row items-center rounded-full bg-bol',
    size === 'md' ? 'min-h-8 px-3 py-1' : 'min-h-6 px-2.5 py-0.5',
    className,
  );
  const label = (
    <Text variant={size === 'md' ? 'headline' : 'footnote'} className="font-semibold text-on-bol">
      {code}
    </Text>
  );
  if (!onPress) {
    return (
      <View className={box} accessibilityLabel={accessibilityLabel}>
        {label}
      </View>
    );
  }
  const slop = size === 'md' ? 8 : 12;
  return (
    <Tap
      className={cn(box, 'web:hover:opacity-90 active:opacity-80')}
      onPress={onPress}
      hitSlop={{ top: slop, bottom: slop, left: 4, right: 4 }}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? code}
    >
      {label}
    </Tap>
  );
}

export { TrainStub };
export type { TrainStubProps };
