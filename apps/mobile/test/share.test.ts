import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { buildShareMessage } from '../src/lib/share';

const t = ((key: string, o: Record<string, unknown> = {}) => `${key}${JSON.stringify(o)}`) as unknown as TFunction;

describe('buildShareMessage', () => {
  it('puts summary, status and link on separate lines', () => {
    const msg = buildShareMessage(t, {
      base: 'http://10.0.2.2:3000',
      run: { trainCode: 'SE1', serviceDate: '2026-12-21', status: 'delayed', basis: 'reported', delayMin: 12 },
      from: 'HNO',
      to: 'DNA',
      fromName: 'Hà Nội',
      toName: 'Đà Nẵng',
    });
    expect(msg.split('\n')).toEqual([
      'train.shareMessage{"code":"SE1","from":"Hà Nội","to":"Đà Nẵng","date":"21/12/2026"}',
      'live.status.delayed{"count":12}',
      'http://10.0.2.2:3000/t/SE1?date=2026-12-21&from=HNO&to=DNA',
    ]);
  });

  it('leaves out a status that is an old reading', () => {
    const run = { trainCode: 'SE1', serviceDate: '2026-12-21', status: 'delayed', basis: 'reported', delayMin: 12 } as const;
    const msg = buildShareMessage(t, { base: 'https://x.vn', run, fromName: 'A', toName: 'B', isOld: true });
    expect(msg.split('\n')).toEqual([expect.stringContaining('train.shareMessage'), 'https://x.vn/t/SE1?date=2026-12-21']);
  });

  it('uses the plain status key when not delayed and omits missing stations', () => {
    const msg = buildShareMessage(t, {
      base: 'https://x.vn/',
      run: { trainCode: 'SE3', serviceDate: '2026-12-21', status: 'on_time', basis: 'reported', delayMin: 0 },
      fromName: 'A',
      toName: 'B',
    });
    expect(msg).toContain('live.status.on_time{}');
    expect(msg.endsWith('https://x.vn/t/SE3?date=2026-12-21')).toBe(true);
  });

  it('does not say on time of a train nobody has reported on', () => {
    const run = { trainCode: 'SE3', serviceDate: '2026-12-21', status: 'on_time', basis: 'timetable', delayMin: 0 } as const;
    expect(buildShareMessage(t, { base: 'https://x.vn', run, fromName: 'A', toName: 'B' })).toContain('live.scheduled');
  });
});
