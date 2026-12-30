const CALENDAR_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * Returns the real current calendar month name (e.g. "January", "December")
 * instead of a hardcoded month, so all modules follow the system date automatically.
 */
export function getDefaultCurrentMonth(date: Date = new Date()): string {
  return CALENDAR_MONTHS[date.getMonth()] || 'January';
}
