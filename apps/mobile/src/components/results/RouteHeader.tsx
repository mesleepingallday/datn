import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '../ui/screen-header';

type RouteHeaderProps = {
  fromName: string;
  toName: string;
};

/** Results' top: a back row and "Hà Nội → Đà Nẵng" as the large title. */
function RouteHeader({ fromName, toName }: RouteHeaderProps) {
  const { t } = useTranslation();
  return <ScreenHeader variant="large" back title={t('results.route', { from: fromName, to: toName })} />;
}

export { RouteHeader };
