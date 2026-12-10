import { cva, type VariantProps } from 'class-variance-authority';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../../design/theme';
import type { Palette } from '../../design/tokens';
import { cn } from '../../lib/utils';
import { Icon } from './icon';
import { Tap, type TapProps } from './tap';
import { Text, TextClassContext } from './text';

// `default` and `outline` are the pre-redesign names, kept so existing screens still compile:
// they render as primary and secondary.
const buttonVariants = cva('flex-row items-center justify-center', {
  variants: {
    variant: {
      primary: 'bg-go web:hover:opacity-90 active:opacity-80',
      secondary: 'bg-surface-2 web:hover:bg-hairline active:opacity-80',
      ghost: 'bg-transparent web:hover:bg-go-soft active:bg-go-soft',
      destructive: 'bg-surface-2 web:hover:bg-hairline active:opacity-80',
      default: 'bg-go web:hover:opacity-90 active:opacity-80',
      outline: 'bg-surface-2 web:hover:bg-hairline active:opacity-80',
    },
    size: {
      /** 48 dp, the standard. */
      md: 'min-h-12 rounded-control px-5 py-3',
      /** 52 dp, for the one main action of a screen. */
      lg: 'min-h-[52px] rounded-control px-6 py-3.5',
      /** 48 dp round, icon only: give it an accessibilityLabel. */
      icon: 'h-12 w-12 rounded-full',
      default: 'min-h-12 rounded-control px-5 py-3',
    },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

const buttonTextVariants = cva('font-semibold text-center', {
  variants: {
    variant: {
      primary: 'text-on-go',
      secondary: 'text-go',
      ghost: 'text-go',
      destructive: 'text-danger',
      default: 'text-on-go',
      outline: 'text-go',
    },
    size: { md: 'text-base', lg: 'text-lg', icon: 'text-base', default: 'text-base' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;

const SPINNER: Record<ButtonVariant, keyof Palette> = {
  primary: 'onGo',
  secondary: 'go',
  ghost: 'go',
  destructive: 'danger',
  default: 'onGo',
  outline: 'go',
};

type ButtonProps = Omit<TapProps, 'children'> &
  VariantProps<typeof buttonVariants> & {
    /** The button's text; also its accessibility label unless one is given. */
    label?: string;
    /** A leading icon (or the only content, with `size="icon"`). */
    icon?: LucideIcon;
    /** Busy: shows a spinner in place of the content (keeping the width) and ignores presses. */
    loading?: boolean;
    children?: React.ReactNode;
  };

/**
 * Buttons: primary (go), secondary (surface-2 with a go label), ghost (go label only) and
 * destructive (a danger label). 48 dp (`md`) or 52 dp (`lg`) tall; they grow with the font
 * scale and the label wraps. Width: full in a column (the default stretch), or `self-start` /
 * `self-center` to hug the label. Radii are fixed by size (control 14, or round for icons).
 */
function Button({
  className,
  variant,
  size,
  label,
  icon,
  loading = false,
  disabled,
  children,
  accessibilityLabel,
  accessibilityState,
  ...props
}: ButtonProps) {
  const { colors } = useTheme();
  const v: ButtonVariant = variant ?? 'primary';
  const isDisabled = disabled === true;
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Tap
        className={cn(buttonVariants({ variant, size }), isDisabled && 'opacity-40', className)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ ...accessibilityState, busy: loading }}
        disabled={isDisabled || loading}
        {...props}
      >
        <View className={cn('shrink flex-row items-center justify-center gap-2', loading && 'opacity-0')}>
          {icon ? <Icon as={icon} size={size === 'icon' ? 22 : 20} /> : null}
          {label ? <Text className="shrink">{label}</Text> : null}
          {children}
        </View>
        {loading ? (
          <View className="absolute inset-0 items-center justify-center">
            <ActivityIndicator color={colors[SPINNER[v]]} />
          </View>
        ) : null}
      </Tap>
    </TextClassContext.Provider>
  );
}

export { Button, buttonTextVariants, buttonVariants };
export type { ButtonProps, ButtonVariant };
