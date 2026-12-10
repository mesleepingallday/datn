import { View, type ViewProps } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { cn } from '../../lib/utils';

/**
 * Content width (lib/breakpoints CONTENT_MAX_WIDTH / WIDE_CONTENT_MAX_WIDTH): full width on
 * phones, capped and centred on wide windows, 20 dp padding at the sides. For a ScrollView or
 * FlatList, pass `contentClassName()` as `contentContainerClassName`.
 */
const CONTENT = 'w-full max-w-[720px] self-center px-5';
const WIDE_CONTENT = 'w-full max-w-[1040px] self-center px-5';

function contentClassName(wide = false): string {
  return wide ? WIDE_CONTENT : CONTENT;
}

type ScreenProps = ViewProps & {
  className?: string;
  /**
   * Safe-area edges padded by the screen. Default top, left and right: the tab bar takes the
   * bottom inset, and scrolling content should pad its own end (`useSafeAreaInsets().bottom`)
   * so it can scroll under the home indicator.
   */
  edges?: readonly Edge[];
};

/** A screen: the canvas background, safe-area padding, and full height. */
function Screen({ edges = ['top', 'left', 'right'], className, style, ...props }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const pad = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: edges.includes('left') ? insets.left : 0,
    paddingRight: edges.includes('right') ? insets.right : 0,
  };
  return <View className={cn('flex-1 bg-canvas', className)} style={[pad, style]} {...props} />;
}

type ContentProps = ViewProps & {
  className?: string;
  /** Up to 1040 wide (Home's two columns) instead of 720. */
  wide?: boolean;
};

/** The content column: max 720 (or 1040) wide, centred, 20 dp side padding. */
function Content({ wide = false, className, ...props }: ContentProps) {
  return <View className={cn(contentClassName(wide), className)} {...props} />;
}

export { Content, contentClassName, Screen };
export type { ContentProps, ScreenProps };
