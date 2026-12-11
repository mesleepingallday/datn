import { useId, type ReactNode } from 'react';
import { View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, Image as SvgImage, Path } from 'react-native-svg';
import { useTheme } from '../../design/theme';
import { archPath, type ArchOptions } from '../../lib/gate';

type ArchShapeProps = Omit<ArchOptions, 'inset'> & {
  width: number;
  height: number;
  /**
   * Fill colour, or stroke colour with `strokeWidth`: a hex from `useTheme().colors`. Defaults to
   * `go` for a plain shape; with `source` or `children` it is a backdrop, drawn only when given.
   */
  color?: string;
  /** Draws the outline (inside the box) instead of filling. */
  strokeWidth?: number;
  /** An image clipped to the arch and scaled to cover it, e.g. the onboarding scene. */
  source?: ImageSourcePropType;
  /** react-native-svg content clipped to the arch, drawn over `source`. */
  children?: ReactNode;
  /** Makes the shape an image for screen readers; decorative without it. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Bol's parabola arch, the app's one decorative shape, in exactly three places: the onboarding
 * frame (clipping the day or night scene), the floating chat button's silhouette, and the
 * "Hỏi Bol" tab icon. Filled, outlined, or clipping an image or SVG children.
 */
function ArchShape({
  width,
  height,
  rise,
  baseRadius,
  open,
  color,
  strokeWidth,
  source,
  children,
  accessibilityLabel,
  style,
}: ArchShapeProps) {
  const { colors } = useTheme();
  const clipId = `arch${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const clipped = source !== undefined || children !== undefined;
  const outline = strokeWidth !== undefined && strokeWidth > 0;
  const d = archPath(width, height, { rise, baseRadius, open: outline && open, inset: outline ? strokeWidth / 2 : 0 });
  const paint = color ?? (clipped ? undefined : colors.go);
  const a11y = accessibilityLabel
    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
    : { accessible: false, 'aria-hidden': true, importantForAccessibility: 'no-hide-descendants' as const };

  return (
    <View style={[{ width, height }, style]} {...a11y}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {paint !== undefined ? (
          outline ? (
            <Path d={d} fill="none" stroke={paint} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <Path d={d} fill={paint} />
          )
        ) : null}
        {clipped ? (
          <>
            <Defs>
              <ClipPath id={clipId}>
                <Path d={archPath(width, height, { rise, baseRadius })} />
              </ClipPath>
            </Defs>
            <G clipPath={`url(#${clipId})`}>
              {source !== undefined ? (
                <SvgImage href={source} x={0} y={0} width={width} height={height} preserveAspectRatio="xMidYMid slice" />
              ) : null}
              {children}
            </G>
          </>
        ) : null}
      </Svg>
    </View>
  );
}

export { ArchShape, archPath };
export type { ArchOptions, ArchShapeProps };
