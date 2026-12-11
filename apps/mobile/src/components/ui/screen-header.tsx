import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Button } from './button';
import { Text } from './text';

/** Back to the previous screen, or Home when there is none (a link opened directly). */
function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function BackButton({ onBack }: { onBack?: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon"
      icon={ChevronLeft}
      className="-ml-3"
      onPress={onBack ?? goBack}
      accessibilityLabel={t('common.back')}
    />
  );
}

type ScreenHeaderProps = {
  title: string;
  /** A line under the title (ink-2), e.g. a station's province and code. */
  subtitle?: string;
  /**
   * `large` (default): a 34 bold title, on a tab's root screen or a detail's top.
   * `back`: a back button and a 17 semibold title in one row, for stack screens.
   */
  variant?: 'large' | 'back';
  /** `large` only: a back row above the large title (stack screens with a large title). */
  back?: boolean;
  /** Replaces the default back behaviour (`router.back()`, or Home when there is no history). */
  onBack?: () => void;
  /** Trailing actions, usually icon Buttons (`variant="ghost" size="icon"`). */
  actions?: ReactNode;
  className?: string;
};

/**
 * The top of a screen. It has no side padding of its own: put it inside `Content` (or a
 * ScrollView's content container) so it lines up with the content below.
 */
function ScreenHeader({ title, subtitle, variant = 'large', back = false, onBack, actions, className }: ScreenHeaderProps) {
  const trailing = actions ? <View className="-mr-3 flex-row items-center">{actions}</View> : null;

  if (variant === 'back') {
    return (
      <View className={cn('min-h-14 flex-row items-center gap-1 py-1', className)}>
        <BackButton onBack={onBack} />
        <View className="flex-1 py-1">
          <Text variant="headline" accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" className="text-ink-2" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing}
      </View>
    );
  }

  return (
    <View className={cn('pb-2', back ? 'pt-1' : 'pt-3', className)}>
      {back ? (
        <View className="min-h-12 flex-row items-center justify-between">
          <BackButton onBack={onBack} />
          {trailing}
        </View>
      ) : null}
      {/* Actions line up with the title's first line when it wraps. */}
      <View className="flex-row items-start gap-3">
        <Text variant="largeTitle" accessibilityRole="header" className="flex-1">
          {title}
        </Text>
        {trailing && !back ? <View className="-mt-1">{trailing}</View> : null}
      </View>
      {subtitle ? (
        <Text className="mt-1 text-ink-2">{subtitle}</Text>
      ) : null}
    </View>
  );
}

export { goBack, ScreenHeader };
export type { ScreenHeaderProps };
