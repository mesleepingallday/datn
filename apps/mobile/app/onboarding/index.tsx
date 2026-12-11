import { Clock, MessageCircle, Ticket } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArchShape } from '../../src/components/brand/ArchShape';
import { sceneSources } from '../../src/components/mascot/sources';
import { Mascot } from '../../src/components/mascot/Mascot';
import { FeatureRow } from '../../src/components/onboarding/FeatureRow';
import { LanguageChoice } from '../../src/components/onboarding/LanguageChoice';
import { Button } from '../../src/components/ui/button';
import { Text } from '../../src/components/ui/text';
import { useTheme } from '../../src/design/theme';
import { useBreakpoint } from '../../src/hooks/useBreakpoint';
import { useGate } from '../../src/state/gate';

/** The scene art is 4:5. */
const ASPECT = 1.25;
const RISE = 0.62;
const BASE_RADIUS = 20;

/**
 * Onboarding: one screen, two steps. The arch (the day or night scene) and Bol stay in place
 * while the content beside or below them changes; Bol's pose crossfades from wave to present.
 * Get started plays the gate reveal (`GateOverlay`), which finishes onboarding.
 */
export default function Onboarding() {
  const { t } = useTranslation();
  const { scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const wide = useBreakpoint() === 'expanded';
  const { start } = useGate();
  const [step, setStep] = useState<1 | 2>(1);
  const archRef = useRef<ComponentRef<typeof View>>(null);

  const archW = wide
    ? Math.min((win.height - 160) / ASPECT, win.width * 0.4, 520)
    : Math.min(win.width - 96, 300, (win.height * 0.42) / ASPECT);
  const archH = archW * ASPECT;
  const bolSize = Math.round(archW * 0.5);

  const getStarted = () => {
    archRef.current?.measureInWindow((x, y, width, height) => {
      start({ rect: { x, y, width, height }, rise: RISE, baseRadius: BASE_RADIUS });
    });
  };

  const art = (
    <View style={{ width: archW + bolSize * 0.35, height: archH + bolSize * 0.1 }} className="self-center">
      <View ref={archRef} collapsable={false} style={{ width: archW, height: archH }}>
        <ArchShape
          width={archW}
          height={archH}
          rise={RISE}
          baseRadius={BASE_RADIUS}
          source={sceneSources[scheme === 'dark' ? 'night' : 'day']}
        />
      </View>
      <Mascot
        pose={step === 1 ? 'wave' : 'present'}
        size={bolSize}
        style={{ position: 'absolute', right: 0, bottom: 0 }}
      />
    </View>
  );

  const content =
    step === 1 ? (
      <View className="gap-6">
        <View className="gap-2">
          <Text variant="largeTitle" accessibilityRole="header">
            {t('app.name')}
          </Text>
          <Text className="text-ink-2">{t('onboarding.tagline')}</Text>
        </View>
        <View className="gap-2">
          <Text variant="footnote" className="text-ink-2">
            {t('onboarding.language')}
          </Text>
          <LanguageChoice />
        </View>
        <Button size="lg" label={t('onboarding.continue')} onPress={() => setStep(2)} />
      </View>
    ) : (
      <View className="gap-6">
        <Text variant="largeTitle" accessibilityRole="header">
          {t('onboarding.meetTitle')}
        </Text>
        <View className="gap-5">
          <FeatureRow icon={MessageCircle} title={t('onboarding.askTitle')} body={t('onboarding.askBody')} />
          <FeatureRow icon={Clock} title={t('onboarding.timesTitle')} body={t('onboarding.timesBody')} />
          <FeatureRow icon={Ticket} title={t('onboarding.bookTitle')} body={t('onboarding.bookBody')} />
        </View>
        <Button size="lg" label={t('onboarding.getStarted')} onPress={getStarted} />
      </View>
    );

  return (
    <ScrollView
      className="flex-1 bg-bol-soft"
      contentContainerStyle={{
        flexGrow: 1,
        // Phones: top-aligned so the arch and Bol stay put when step 2's taller content comes in.
        justifyContent: wide ? 'center' : 'flex-start',
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 24,
        paddingHorizontal: 24,
      }}
    >
      {wide ? (
        <View className="w-full flex-row items-center justify-center gap-16 self-center" style={{ maxWidth: 1100 }}>
          {art}
          <View className="flex-1" style={{ maxWidth: 440 }}>
            {content}
          </View>
        </View>
      ) : (
        <View className="w-full gap-8 self-center" style={{ maxWidth: 440 }}>
          {art}
          {content}
        </View>
      )}
    </ScrollView>
  );
}
