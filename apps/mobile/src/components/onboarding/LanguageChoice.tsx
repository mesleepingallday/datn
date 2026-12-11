import { useTranslation } from 'react-i18next';
import type { Lang } from '../../lib/i18n';
import { useSettings } from '../../state/settings';
import { Segmented } from '../ui/segmented';

/**
 * Tiếng Việt / English. Starts on the stored language, else the device's (vi → Vietnamese,
 * anything else → English); a tap switches the whole UI at once.
 */
export function LanguageChoice() {
  const { t } = useTranslation();
  const { lang, setLang } = useSettings();
  return (
    <Segmented<Lang>
      options={[
        { value: 'vi', label: t('onboarding.langVi') },
        { value: 'en', label: t('onboarding.langEn') },
      ]}
      value={lang}
      onChange={setLang}
      accessibilityLabel={t('onboarding.language')}
    />
  );
}
