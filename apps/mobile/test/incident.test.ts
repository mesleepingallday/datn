import type { RunSummaryDto } from '@vr/core';
import { describe, expect, it } from 'vitest';
import { incidentSteps, normalizeTrainCode, sortAffectedRuns, QUICK_TRAINS } from '../src/lib/incident';

describe('incidentSteps', () => {
  it('numbers the real sequence and marks done / current / todo', () => {
    const steps = incidentSteps('handling');
    expect(steps.map((s) => [s.n, s.stage, s.state])).toEqual([
      [1, 'announced', 'done'],
      [2, 'handling', 'current'],
      [3, 'reopened', 'todo'],
      [4, 'normal', 'todo'],
    ]);
  });
  it('the last stage is current with everything before done', () => {
    expect(incidentSteps('normal').map((s) => s.state)).toEqual(['done', 'done', 'done', 'current']);
  });
});

describe('normalizeTrainCode', () => {
  it('trims, uppercases and drops inner spaces', () => {
    expect(normalizeTrainCode('  se 1 ')).toBe('SE1');
  });
  it('accepts HĐ codes, however the Đ is written', () => {
    expect(normalizeTrainCode('h\u0111-1')).toBe('H\u01101');
    expect(normalizeTrainCode('H\u00d01')).toBe('H\u01101');
  });
  it('rejects empty and non-alphanumeric input', () => {
    expect(normalizeTrainCode('   ')).toBeNull();
    expect(normalizeTrainCode('SE/1')).toBeNull();
    expect(normalizeTrainCode('ABCDEFGHIJ')).toBeNull();
  });
});

describe('sortAffectedRuns', () => {
  const r = (trainCode: string, serviceDate: string) => ({ trainCode, serviceDate }) as RunSummaryDto;
  it('orders by train number then date and does not mutate', () => {
    const input = [r('SE10', '2026-12-11'), r('SE2', '2026-12-11'), r('SE2', '2026-12-10')];
    const out = sortAffectedRuns(input);
    expect(out.map((x) => `${x.trainCode}@${x.serviceDate}`)).toEqual(['SE2@2026-12-10', 'SE2@2026-12-11', 'SE10@2026-12-11']);
    expect(input[0]!.trainCode).toBe('SE10');
  });
});

it('has SE1..SE10 quick picks', () => {
  expect(QUICK_TRAINS).toHaveLength(10);
  expect(QUICK_TRAINS[9]).toBe('SE10');
});
