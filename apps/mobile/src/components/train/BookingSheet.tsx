import { ExternalLink } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { BOOKING_URL, type BookingTrip } from '../../lib/booking';
import { Mascot } from '../mascot/Mascot';
import { Button } from '../ui/button';
import { Sheet } from '../ui/sheet';
import { Text } from '../ui/text';

type BookingSheetProps = {
  visible: boolean;
  onClose(): void;
  trip: BookingTrip;
};

/** The hand-off to dsvn.vn: Bol with a ticket, what to choose there, and the two actions. */
export function BookingSheet({ visible, onClose, trip }: BookingSheetProps) {
  const { t } = useTranslation();
  const vars = { from: trip.fromName, to: trip.toName, date: trip.date, code: trip.code };
  const open = () => {
    void Linking.openURL(BOOKING_URL);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="items-center gap-3 pb-2">
        <Mascot pose="ticket" size={140} label={t('train.bolTicket')} />
        <Text variant="title" className="text-center" accessibilityRole="header">
          {t('train.bookingTitle')}
        </Text>
        <Text className="text-center text-ink-2">{trip.date ? t('train.bookingBody', vars) : t('train.bookingBodyNoDate', vars)}</Text>
      </View>
      <View className="gap-2 pt-3">
        <Button size="lg" icon={ExternalLink} label={t('train.bookingOpen')} onPress={open} accessibilityRole="link" />
        <Button variant="ghost" label={t('train.bookingLater')} onPress={onClose} />
      </View>
    </Sheet>
  );
}
