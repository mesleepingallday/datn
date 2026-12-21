import { Share2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Share } from 'react-native';
import { buildShareMessage, type ShareInput } from '../../lib/share';
import { Button } from '../ui/button';

/** Sends the train through the OS share sheet (Zalo, Messenger…): a short summary and a link. */
export function ShareTripButton(props: ShareInput) {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      label={t('train.share')}
      icon={Share2}
      onPress={() => void Share.share({ message: buildShareMessage(t, props) }).catch(() => undefined)}
    />
  );
}
