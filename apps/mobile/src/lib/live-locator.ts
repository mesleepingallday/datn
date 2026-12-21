/** Where `km` sits between two stations as 0..1 (prev → next, either direction); 0 when it cannot be placed. */
export function spanFraction(prevKm: number, nextKm: number, km: number): number {
  const span = nextKm - prevKm;
  if (!Number.isFinite(span) || span === 0 || !Number.isFinite(km)) return 0;
  return Math.min(1, Math.max(0, (km - prevKm) / span));
}

export type LocatorMarks = { train: number; incident: number | null };

/** Fractions along the locator rail for the train and, when there is one, the incident notch. */
export function locatorMarks(p: { prevKm: number; nextKm: number; trainKm: number; incidentKm?: number | null }): LocatorMarks {
  return {
    train: spanFraction(p.prevKm, p.nextKm, p.trainKm),
    incident: p.incidentKm == null ? null : spanFraction(p.prevKm, p.nextKm, p.incidentKm),
  };
}
