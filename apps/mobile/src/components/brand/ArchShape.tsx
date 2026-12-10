import { useId, type ReactNode } from 'react';
import { View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, Image as SvgImage, Path } from 'react-native-svg';
import { useTheme } from '../../design/theme';

/** The curve's default height as a share of the width: the same arch at every size and aspect. */
const RISE = 0.65;

type ArchOptions = {
  /**
   * The curve's height as a share of the width (default 0.65). Below the curve the sides are
   * straight. At or above height ÷ width the curve takes the whole height: a pure parabola
   * standing on its base corners, like the HUST gate.
   */
  rise?: number;
  /** Rounds the two base corners; limited by the straight sides (none for a pure parabola). */
  baseRadius?: number;
  /** Shrinks the outline evenly on all sides, e.g. by half a stroke so the stroke stays inside. */
  inset?: number;
  /** Leaves the base open (∩), for an outline. */
  open?: boolean;
};

/**
 * The arch outline for a `width × height` box, as an SVG path: straight sides up to the
 * shoulder, then one quadratic Bézier, which is a parabola, through the apex at the top centre.
 * The control point sits as far above the apex as the apex is above the shoulder line, so the
 * curve's midpoint lands exactly on the top edge. Pure.
 */
function archPath(width: number, height: number, { rise = RISE, baseRadius = 0, inset = 0, open = false }: ArchOptions = {}): string {
  const l = inset;
  const r = width - inset;
  const t = inset;
  const b = height - inset;
  const ys = t + Math.min(Math.max(rise, 0) * (r - l), b - t); // where the sides end and the curve starts
  const cx = (l + r) / 2;
  const cy = 2 * t - ys; // B(½) = ¼·ys + ½·cy + ¼·ys = t
  const rr = open ? 0 : Math.max(0, Math.min(baseRadius, b - ys, (r - l) / 2));
  const curve = `L${l} ${ys}Q${cx} ${cy} ${r} ${ys}`;
  if (open) return `M${l} ${b}${curve}L${r} ${b}`;
  if (rr === 0) return `M${l} ${b}${curve}L${r} ${b}Z`;
  return `M${l} ${b - rr}${curve}L${r} ${b - rr}A${rr} ${rr} 0 0 1 ${r - rr} ${b}L${l + rr} ${b}A${rr} ${rr} 0 0 1 ${l} ${b - rr}Z`;
}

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
