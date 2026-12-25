import { Eye, EyeOff } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../ui/icon';
import { Input, type InputProps } from '../ui/input';
import { Tap } from '../ui/tap';

/** A password field with the show/hide eye toggle. */
export function PasswordInput(props: Omit<InputProps, 'secureTextEntry' | 'trailing' | 'autoCapitalize' | 'autoCorrect'>) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <Input
      {...props}
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      trailing={
        <Tap
          className="h-11 w-11 items-center justify-center rounded-full web:hover:bg-hairline"
          onPress={() => setShown((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel={shown ? t('auth.email.hidePassword') : t('auth.email.showPassword')}
          accessibilityState={{ selected: shown }}
          hitSlop={2}
        >
          <Icon as={shown ? EyeOff : Eye} size={20} className="text-ink-2" />
        </Tap>
      }
    />
  );
}
