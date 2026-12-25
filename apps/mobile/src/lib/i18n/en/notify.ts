import type { Translations } from '../vi';

export const notify: Translations = {
  title: 'Notifications',
  toggle: 'Notify me about trips I track',
  disabled: 'Notifications are turned off in your phone settings',
  openSettings: 'Open phone settings',
  permissionTitle: 'Turn on notifications?',
  permissionBody: 'We only notify you when a trip you track is late, stopped, moving again or affected by an incident, and remind you to leave for the station {{min}} minutes ahead.',
  permissionAllow: 'Turn on',
  permissionLater: 'Not now',
  channel: 'Train updates',
  expectedAt: 'Expected at {{station}} {{time}}',
  here: 'The train is at {{station}}',
  expectedUnknown: 'Arrival at {{station}} not yet known',
  banner: 'Open trip {{train}}',
  remindTitle: '{{train}} leaves {{station}} at {{time}}',
  remindBody: 'If you are taking it, pack up and head to the station.',
  remindLate: 'The train is {{min}} minutes late. If you are taking it, pack up and head to the station.',
};
