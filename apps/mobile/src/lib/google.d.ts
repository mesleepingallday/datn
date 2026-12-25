// Type-only entry for `./google`. Metro picks google.native.ts or google.web.ts by platform, so the
// native module never loads on the web; TypeScript has no platform and reads this declaration.
import type { AppAuthClient } from './auth-client';

export type GoogleResult = { ok: true } | { ok: false; cancelled: true } | { ok: false; cancelled: false; error: unknown };
export declare function googleAvailable(): boolean;
export declare function googleSignIn(client: AppAuthClient): Promise<GoogleResult>;
