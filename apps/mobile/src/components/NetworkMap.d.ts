// Type-only entry for `./NetworkMap`. Metro picks NetworkMap.native.tsx or NetworkMap.web.tsx by
// platform; TypeScript has no platform, so it resolves the import to this declaration instead.
// Both implementations are typed against the same NetworkMapProps.
import type { ComponentType } from 'react';
import type { NetworkMapProps } from './NetworkMap.types';

declare const NetworkMap: ComponentType<NetworkMapProps>;
export default NetworkMap;
