import { buildTripLink, type RunSummaryDto } from '@vr/core';
import type { TFunction } from 'i18next';
import { formatDate } from './format';
import { statusLabel } from './live-format';

export type ShareInput = {
  base: string;
  run: Pick<RunSummaryDto, 'trainCode' | 'serviceDate' | 'status' | 'basis' | 'delayMin'>;
  from?: string | undefined;
  to?: string | undefined;
  fromName: string;
  toName: string;
  /** The status is an old reading: it is left out, the link has the present one. */
  isOld?: boolean;
};

/** Share links point at `EXPO_PUBLIC_SHARE_URL`, else the API the app talks to. */
export function shareBase(apiUrl: string): string {
  return process.env.EXPO_PUBLIC_SHARE_URL || apiUrl;
}

/** The plain-text message sent through the share sheet: a one-line summary, the status, then the link. */
export function buildShareMessage(t: TFunction, { base, run, from, to, fromName, toName, isOld }: ShareInput): string {
  const status = statusLabel(t, run.status, run.delayMin, run.basis);
  const link = buildTripLink(base, { code: run.trainCode, service: run.serviceDate, from, to });
  return `${t('train.shareMessage', { code: run.trainCode, from: fromName, to: toName, date: formatDate(run.serviceDate) })}\n${isOld ? '' : `${status}\n`}${link}`;
}
