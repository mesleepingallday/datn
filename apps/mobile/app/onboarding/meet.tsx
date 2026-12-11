import { Redirect } from 'expo-router';

/** Onboarding is one screen with two steps (`index`); an old /onboarding/meet link lands there. */
export default function MeetRedirect() {
  return <Redirect href="/onboarding" />;
}
