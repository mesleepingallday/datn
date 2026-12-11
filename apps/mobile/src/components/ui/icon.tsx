import type { LucideIcon, LucideProps } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import * as React from 'react';
import { cn } from '../../lib/utils';
import { TextClassContext } from './text';

type IconProps = LucideProps & { as: LucideIcon };

function IconImpl({ as: IconComponent, ...props }: IconProps) {
  return <IconComponent {...props} />;
}

cssInterop(IconImpl, {
  className: { target: 'style', nativeStyleToProp: { color: true, opacity: true } },
});

/**
 * A lucide icon coloured by className (`text-go`, `text-ink-2`); inside a Button or other text
 * context it takes that colour. 20 dp by default. Decorative: the control around it carries the
 * label.
 */
function Icon({ as: IconComponent, className, size = 20, ...props }: IconProps) {
  const textClass = React.useContext(TextClassContext);
  return <IconImpl as={IconComponent} className={cn('text-ink', textClass, className)} size={size} {...props} />;
}

export { Icon };
export type { IconProps };
