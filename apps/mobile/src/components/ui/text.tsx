import * as React from 'react';
import { Text as RNText } from 'react-native';
import { cn } from '../../lib/utils';

const TextClassContext = React.createContext<string | undefined>(undefined);

function Text({ className, ...props }: React.ComponentProps<typeof RNText>) {
  const textClass = React.useContext(TextClassContext);
  return <RNText className={cn('font-sans text-base text-foreground', textClass, className)} {...props} />;
}

export { Text, TextClassContext };
