import type { ReactNode } from 'react';
import {
  MessageCircle,
  MessagesSquare,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import { UnreadBadge } from './UnreadBadge';

function RailItem({
  icon,
  label,
  tone,
  active = false,
  badge = 0,
}: {
  icon: ReactNode;
  label: string;
  tone: string;
  active?: boolean;
  badge?: number;
}) {
  return (
    <button
      type="button"
      className={`rail__item ${active ? 'rail__item--active' : ''}`.trim()}
      aria-current={active ? 'page' : undefined}
      title={active ? undefined : `${label} is outside the scope of this assignment`}
    >
      <span className={`rail__icon rail__icon--${tone}`}>
        {icon}
        {badge > 0 && <UnreadBadge count={badge} className="rail__badge" />}
      </span>
      <span className="rail__label">{label}</span>
    </button>
  );
}

export function NavRail({ totalUnread }: { totalUnread: number }) {
  return (
    <nav className="rail" aria-label="Primary navigation">
      <div className="rail__scroll">
        <span className="rail__section">Engage</span>
        <RailItem
          icon={<MessagesSquare size={17} />}
          label="Forum"
          tone="amber"
        />
        <RailItem
          icon={<MessageCircle size={17} />}
          label="Chat"
          tone="mint"
          active
          badge={totalUnread}
        />
        <RailItem
          icon={<Sparkles size={17} />}
          label="Matches"
          tone="violet"
        />

        <span className="rail__section">People</span>
        <RailItem icon={<Users size={17} />} label="Members" tone="blue" />
        <RailItem
          icon={<Star size={17} />}
          label="Contributors"
          tone="pink"
        />
      </div>

      <div className="rail__footer">
        <span className="rail__footer-mark">G</span>
        <span className="rail__footer-text">
          Powered by
          <strong>Gradual</strong>
        </span>
      </div>
    </nav>
  );
}
