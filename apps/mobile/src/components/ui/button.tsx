import { cva, type VariantProps } from 'class-variance-authority';
import { Platform, Pressable } from 'react-native';
import { cn } from '../../lib/utils';
import { TextClassContext } from './text';

const buttonVariants = cva('group flex-row items-center justify-center rounded-lg active:opacity-80', {
  variants: {
    variant: {
      default: 'bg-navy',
      ghost: 'bg-transparent active:bg-navy/10',
      outline: 'border border-input bg-sleeper active:bg-navy/10',
    },
    size: {
      default: 'min-h-12 px-4 py-2',
      icon: 'h-12 w-12',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

const buttonTextVariants = cva('font-medium text-base', {
  variants: {
    variant: {
      default: 'text-sleeper',
      ghost: 'text-navy',
      outline: 'text-ink',
    },
    size: { default: '', icon: '' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

type ButtonProps = React.ComponentProps<typeof Pressable> & VariantProps<typeof buttonVariants>;

function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        className={cn(
          props.disabled && 'opacity-50',
          buttonVariants({ variant, size }),
          Platform.OS === 'web' && 'cursor-pointer',
          className,
        )}
        role="button"
        {...props}
      />
    </TextClassContext.Provider>
  );
}

export { Button, buttonTextVariants, buttonVariants };
export type { ButtonProps };
