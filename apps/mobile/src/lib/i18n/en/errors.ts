import type { Translations } from '../vi';

export const errors: Translations = {
  NETWORK: 'Cannot reach the server. Check your network or the server address in Settings.',
  BAD_RESPONSE: 'The server sent an invalid response. Please try again later.',
  STATION_NOT_FOUND: 'Station not found.',
  TRAIN_NOT_FOUND: 'Train not found.',
  AMBIGUOUS_STATION: 'That station name is ambiguous. Pick one from the list.',
  fallback: 'Something went wrong. Please try again.',
};
