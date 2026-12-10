import * as React from 'react';
import { Text as RNText } from 'react-native';
import { cn } from '../../lib/utils';

/**
 * Classes a parent hands to the Text (and Icon) inside it, such as a Button's label colour and
 * weight. An explicit `variant` on the Text still wins over the parent's size.
 */
const TextClassContext = React.createContext<string | undefined>(undefined);

/** The type scale (Be Vietnam Pro); sizes are Tailwind's standard keys so `cn()` keeps colours. */
const TEXT_VARIANTS = {
  /** 34/41, tracking −0.4, bold: the screen title. */
  largeTitle: 'font-bold text-4xl',
  /** 22/28 semibold. */
  title: 'font-semibold text-2xl',
  /** 17/22 semibold: row titles, card titles. */
  headline: 'font-semibold text-lg',
  /** 16/24 regular: the default. */
  body: 'font-sans text-base',
  /** 13/18 regular: secondary lines, group titles, notes. */
  footnote: 'font-sans text-sm',
  /** 12/16 medium: tags, small labels. */
  caption: 'font-medium text-xs',
} as const;

type TextVariant = keyof typeof TEXT_VARIANTS;

/**
 * How far each variant follows the OS font scale (the phone runs 1.3): big type grows less so a
 * title still fits a line or two. RN multiplies the variant's size by at most this.
 */
const MAX_FONT_SCALE: Record<TextVariant, number> = {
  largeTitle: 1.2,
  title: 1.3,
  headline: 1.5,
  body: 1.5,
  footnote: 1.5,
  caption: 1.5,
};

type TextProps = React.ComponentProps<typeof RNText> & {
  /** A step of the type scale; without one the text is body, or what a parent (a Button) sets. */
  variant?: TextVariant;
};

/**
 * Text in the type scale, `ink` unless told otherwise. Colour by className (`text-ink-2`,
 * `text-go`, `text-danger`); never set raw font sizes. Containers around text take `min-h-*`,
 * never a fixed height, so text can grow and wrap at large font scales.
 */
function Text({ className, variant, maxFontSizeMultiplier, ...props }: TextProps) {
  const textClass = React.useContext(TextClassContext);
  const classes = variant
    ? cn('text-ink', textClass, TEXT_VARIANTS[variant], className)
    : cn('text-ink', TEXT_VARIANTS.body, textClass, className);
  return (
    <RNText
      className={classes}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? MAX_FONT_SCALE[variant ?? 'body']}
      {...props}
    />
  );
}

export { MAX_FONT_SCALE, Text, TEXT_VARIANTS, TextClassContext };
export type { TextProps, TextVariant };
