import { formatBadge } from '../lib/format';

export function UnreadBadge({
  count,
  className = '',
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;

  return (
    <span
      className={`unread-badge ${className}`.trim()}
      aria-label={`${count} unread ${count === 1 ? 'message' : 'messages'}`}
    >
      {formatBadge(count)}
    </span>
  );
}
