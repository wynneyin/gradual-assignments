import type { Conversation } from '../types';
import { Avatar } from './Avatar';

/**
 * Channels show the two most recent members stacked on top of each other,
 * mirroring the overlapping-avatar treatment in the design. DMs show one.
 */
export function ConversationAvatar({
  conversation,
  currentUserId,
  size = 40,
}: {
  conversation: Pick<Conversation, 'kind' | 'members'>;
  currentUserId: string;
  size?: number;
}) {
  const others = conversation.members.filter(
    (member) => member.id !== currentUserId,
  );
  const pool = others.length > 0 ? others : conversation.members;
  const members =
    conversation.kind === 'dm' ? pool.slice(0, 1) : pool.slice(0, 2);

  return (
    <span
      className={`conversation-avatar conversation-avatar--${conversation.kind}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {members.map((member, index) => (
        <span
          key={member.id}
          className="conversation-avatar__layer"
          style={{
            zIndex: members.length - index,
            transform: `translateX(${index * size * 0.24}px)`,
          }}
        >
          <Avatar user={member} size={size} />
        </span>
      ))}
    </span>
  );
}
