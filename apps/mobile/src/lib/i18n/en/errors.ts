import type { Translations } from '../vi';

/** ErrorView: `<CODE>` says what happened (the danger line), `hint.<CODE>` what to do next. */
export const errors: Translations = {
  NETWORK: "Can't reach the server",
  BAD_RESPONSE: 'The server sent an invalid response',
  STATION_NOT_FOUND: 'Station not found',
  TRAIN_NOT_FOUND: 'Train not found',
  AMBIGUOUS_STATION: 'That station name is ambiguous',
  RUN_NOT_FOUND: 'Trip not found',
  INCIDENT_NOT_FOUND: 'Incident not found',
  fallback: 'Something went wrong',
  hint: {
    NETWORK: 'Check your connection or the server address in Settings.',
    BAD_RESPONSE: 'Try again in a few minutes.',
    STATION_NOT_FOUND: 'Search for the station by name.',
    TRAIN_NOT_FOUND: 'Check the train code, for example SE1.',
    AMBIGUOUS_STATION: 'Pick one from the list.',
    RUN_NOT_FOUND: 'The trip may have ended. Look up the train again.',
    INCIDENT_NOT_FOUND: 'The incident may have been resolved.',
    fallback: 'Try again.',
  },
};
