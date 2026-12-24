import type { Translations } from '../vi';

export const notify: Translations = {
  title: 'Notifications',
  toggle: 'Tell me when a tracked trip changes',
  disabled: 'Notifications are turned off in your phone settings',
  openSettings: 'Open phone settings',
  permissionTitle: 'Turn on notifications?',
  permissionBody: 'We only notify you when a trip you track is late, stopped or moving again, and when an incident affects it.',
  permissionAllow: 'Turn on',
  permissionLater: 'Not now',
  channel: 'Train updates',
  expectedAt: 'Expected at {{station}} {{time}}',
  expectedUnknown: 'Arrival at {{station}} not yet known',
  banner: 'Open trip {{train}}',
  remindTitle: '{{train}} leaves {{station}} at {{time}}',
  remindBody: 'If you are taking it, pack up and head to the station.',
  remindLate: 'The train is {{min}} minutes late. If you are taking it, pack up and head to the station.',
};
