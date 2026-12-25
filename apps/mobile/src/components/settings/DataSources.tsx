import { CircleAlert, Database, RefreshCw } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../lib/api';
import { vnStamp } from '../../lib/live-format';
import { useDataStatus } from '../../state/queries';
import { InsetGroup, ListRow } from '../ui/list';

/** The official timetable the built-in data is scraped from. */
const BUILT_IN_SOURCE = 'giotaugiave.dsvn.vn';

/** Where the server's data comes from and when each source was last read successfully. */
function DataSources() {
  const { t } = useTranslation();
  const query = useDataStatus();
  const sources = query.data?.sources;

  let rows;
  if (sources?.length) {
    rows = sources.map((s) => {
      const time = s.lastSuccessAt ? vnStamp(s.lastSuccessAt) : '';
      return (
        <ListRow
          key={s.id}
          icon={Database}
          title={s.name}
          subtitle={time ? t('settings.updatedAt', { time }) : t('settings.notUpdated')}
        />
      );
    });
  } else if (sources) {
    rows = <ListRow icon={Database} title={t('settings.builtInTimetable')} subtitle={BUILT_IN_SOURCE} />;
  } else if (query.isError) {
    // A server from before `/data/status` answers 404: retrying would not help.
    const old = query.error instanceof ApiError && query.error.status === 404;
    rows = old ? (
      <ListRow icon={CircleAlert} title={t('settings.sourcesUnsupported')} />
    ) : (
      <ListRow icon={RefreshCw} title={t('settings.sourcesError')} chevron={false} onPress={() => void query.refetch()} />
    );
  } else {
    rows = <ListRow icon={Database} title={t('settings.sourcesLoading')} />;
  }

  return (
    <InsetGroup title={t('settings.dataSource')} footer={t('settings.dataSourceNote')}>
      {rows}
    </InsetGroup>
  );
}

export { DataSources };
