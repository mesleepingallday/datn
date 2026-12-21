import type { Translations } from '../vi';

export const incident: Translations = {
  title: 'Incident',
  stageLabel: 'Status',
  stage: {
    announced: 'Reported',
    handling: 'Being fixed',
    reopened: 'Line reopened',
    normal: 'Normal service',
  },
  kind: {
    heavy_rain: 'Heavy rain',
    flooding: 'Flooding',
    fallen_tree: 'Fallen tree',
    landslide: 'Landslide',
    technical: 'Technical fault',
    other: 'Other incident',
  },
  location: 'At {{km}}, {{between}}',
  reopening: 'Expected to reopen {{time}}',
  reopeningUnknown: 'No expected reopening time yet',
  affectedTrains: 'Affected trains',
  affectedCount_one: '{{count}} trip affected',
  affectedCount_other: '{{count}} trips affected',
  yourTrain: 'Your trip',
  updates: 'Updates',
  viewOnMap: 'View on map',
};
