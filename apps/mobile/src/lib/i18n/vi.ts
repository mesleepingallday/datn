import { tabs } from './vi/tabs';
import { search } from './vi/search';
import { results } from './vi/results';
import { train } from './vi/train';
import { station } from './vi/station';
import { map } from './vi/map';
import { settings } from './vi/settings';
import { assistant } from './vi/assistant';
import { common } from './vi/common';
import { errors } from './vi/errors';
import { home } from './vi/home';
import { picker } from './vi/picker';
import { onboarding } from './vi/onboarding';
import { app } from './vi/app';
import { live } from './vi/live';
import { track } from './vi/track';
import { incident } from './vi/incident';
import { notify } from './vi/notify';
import { auth } from './vi/auth';

export const vi = { tabs, search, results, train, station, map, settings, assistant, common, errors, home, picker, onboarding, app, live, track, incident, notify, auth } as const;

/** Shape shared by every language; plural forms add `_one`/`_other` keys per language. */
export type Translations = { [key: string]: string | Translations };
