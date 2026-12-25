import { describe, expect, it } from 'vitest';
import { auditDetail, rejectReason } from '../src/lib/labels';

describe('rejectReason', () => {
  // Every reason that apps/api/src/ingest/{timetable,plausibility}.ts can store.
  it.each([
    ['bad_format', /không đúng định dạng/],
    ['empty', /không có tàu hoặc ga nào/],
    ['too_few_trains', /quá ít tàu/],
    ['not_confirmed', /không được xác nhận/],
    ['unknown_station:XYZ', /ga lạ.*XYZ/],
    ['invalid:SE1: stop 2 goes back in time', /SE1: stop 2 goes back in time/],
    ['implausible:SE1 origin changed', /Tàu SE1 đổi ga đầu/],
    ['implausible:SE1 terminus changed', /Tàu SE1 đổi ga cuối/],
    ['implausible:SE1 too few stops', /Tàu SE1 mất hơn một nửa số ga dừng/],
    ['implausible:SE1 origin day', /Tàu SE1 .*ngày/],
    ['implausible:SE1 speed', /Tàu SE1 .*nhanh hoặc chậm bất thường/],
    ['implausible:SE1 no time between HNO and PLY', /Tàu SE1 .*HNO.*PLY/],
    ['implausible:SE1 leg NTR to BHO too long', /Tàu SE1 .*quá lâu.*NTR.*BHO/],
  ])('%s has a sentence', (reason, text) => {
    expect(rejectReason(reason)).toMatch(text);
    expect(rejectReason(reason)).toMatch(/\.$/);
  });

  it.each(['new_word', 'new_word:SE1', 'implausible:SE1 new problem'])('%s is shown as it is', (reason) => {
    expect(rejectReason(reason)).toBe(reason);
  });
  it('says so when there is none', () => {
    expect(rejectReason(null)).toBe('Không rõ lý do.');
  });
});

describe('auditDetail', () => {
  it('names what it knows and shows the rest as it is', () => {
    expect(auditDetail({ reason: 'Gửi thư rác' })).toBe('Lý do: Gửi thư rác');
    expect(auditDetail({ sessions: 2 })).toBe('2 phiên đăng nhập');
    expect(auditDetail({ foo: 'bar', sessions: 0 })).toBe('foo: bar, 0 phiên đăng nhập');
    expect(auditDetail({})).toBe('');
  });
});
