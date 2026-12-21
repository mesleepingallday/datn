import { INCIDENT_STAGES, type IncidentStage } from '@vr/core';

export type StepState = 'done' | 'current' | 'todo';
export type IncidentStep = { n: number; stage: IncidentStage; state: StepState };

/** The incident's real stage sequence, numbered from 1, with the current stage marked. */
export function incidentSteps(stage: IncidentStage): IncidentStep[] {
  const at = INCIDENT_STAGES.indexOf(stage);
  return INCIDENT_STAGES.map((s, i) => ({ n: i + 1, stage: s, state: i < at ? 'done' : i === at ? 'current' : 'todo' }));
}

/** The train-code box's value → a code to open, or null when it cannot be one. */
export function normalizeTrainCode(input: string): string | null {
  const code = input.replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9]{2,8}$/.test(code) ? code : null;
}

export const QUICK_TRAINS: readonly string[] = Array.from({ length: 10 }, (_, i) => `SE${i + 1}`);

const trainNumber = (code: string): number => Number(/\d+/.exec(code)?.[0] ?? 0);

/** Affected runs by train number, then service date (a copy). */
export function sortAffectedRuns<T extends { trainCode: string; serviceDate: string }>(runs: readonly T[]): T[] {
  return runs
    .slice()
    .sort(
      (a, b) =>
        trainNumber(a.trainCode) - trainNumber(b.trainCode) ||
        a.trainCode.localeCompare(b.trainCode) ||
        a.serviceDate.localeCompare(b.serviceDate),
    );
}
