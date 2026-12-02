import { Platform, TextInput } from 'react-native';
import { cn } from '../../lib/utils';

function Textarea({
  className,
  multiline = true,
  numberOfLines = Platform.select({ web: 2, native: 1 }),
  ...props
}: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      className={cn(
        'min-h-12 w-full rounded-lg border border-input bg-sleeper px-3 py-2 font-sans text-base text-ink',
        props.editable === false && 'opacity-50',
        className,
      )}
      placeholderTextColor="#5B6878"
      multiline={multiline}
      numberOfLines={numberOfLines}
      textAlignVertical="top"
      {...props}
    />
  );
}

export { Textarea };
