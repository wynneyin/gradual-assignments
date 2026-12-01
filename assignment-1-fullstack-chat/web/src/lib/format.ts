export function formatTime(iso: string, locale = 'en-US'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const startOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  const diff = Math.round((startOf(now) - startOf(date)) / day);

  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(date);
}

export function formatBadge(count: number): string {
  return count > 99 ? '99+' : String(count);
}

export function totalUnread(
  conversations: { unreadCount: number }[] | undefined,
): number {
  return (conversations ?? []).reduce(
    (total, conversation) => total + conversation.unreadCount,
    0,
  );
}

export function timeZoneLabel(now = new Date()): string {
  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const city = timeZone.split('/').pop()?.replace(/_/g, ' ') ?? timeZone;
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  return `UTC ${sign}${hours}:${minutes} ${city}`;
}

export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}
