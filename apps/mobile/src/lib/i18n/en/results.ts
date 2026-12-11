import type { Translations } from '../vi';

export const results: Translations = {
  title: 'Results',
  route: '{{from}} → {{to}}',
  count_one: '{{count}} train',
  count_other: '{{count}} trains',
  empty: 'No trains on this day.',
  emptyTitle: 'No trains on this day',
  emptyHint: 'Try another day below.',
  estimateNote: 'Estimated arrival: the destination publishes departures only.',
  dayBadge_one: '+{{count}} day',
  dayBadge_other: '+{{count}} days',
  duration: '{{hours}}h {{minutes}}m',
  durationShort: '{{hours}}h {{minutes}}',
  stops_one: '{{count}} stop in between',
  stops_other: '{{count}} stops in between',
  distance: '{{km}} km',
  invalidDate: 'Invalid date. Go back and choose the travel date again.',
  loading: 'Finding trains',
  tag: {
    fastest: 'Fastest',
    overnight: 'Overnight',
  },
  a11y: {
    row: 'Train {{train}}, from {{from}} at {{dep}} to {{to}} at {{arr}}{{day}}, {{duration}}',
    approxArr: 'about {{time}}',
    nextDay_one: ', {{count}} day later',
    nextDay_other: ', {{count}} days later',
    facts: '{{stops}}, {{km}} km',
    open: 'Opens train details',
  },
};
