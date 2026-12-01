import type { User } from '../types';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({
  user,
  size = 40,
  className = '',
}: {
  user: Pick<User, 'name' | 'avatarColor'>;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`avatar ${className}`.trim()}
      aria-hidden="true"
      data-testid="avatar"
      style={{
        width: size,
        height: size,
        background: user.avatarColor,
        fontSize: Math.max(11, Math.round(size * 0.36)),
      }}
    >
      {initials(user.name)}
    </span>
  );
}
