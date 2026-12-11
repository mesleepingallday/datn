import type { LocalDate } from '@vr/core';
import { addDays } from '../../lib/dates';
import { WeekStrip } from '../ui/week-strip';

const DAYS = 14;

type DateSwitcherProps = {
  value: LocalDate;
  onChange(date: LocalDate): void;
  /** Today (VN) by the server's clock. */
  today: LocalDate;
  className?: string;
};

/**
 * Change the day without going back: two weeks from today (VN). A date outside that window
 * (a link from elsewhere) starts the strip on itself so it stays visible and selected.
 */
function DateSwitcher({ value, onChange, today, className }: DateSwitcherProps) {
  const inWindow = value >= today && value <= addDays(today, DAYS - 1);
  return <WeekStrip start={inWindow ? today : value} value={value} onChange={onChange} days={DAYS} className={className} />;
}

export { DateSwitcher };
