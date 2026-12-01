export interface PublicUser {
  __typename?: 'User';
  id: string;
  name: string;
  username: string;
  title: string;
  avatarColor: string;
}

export function publicUser(user: any): PublicUser {
  return {
    __typename: 'User',
    id: String(user._id),
    name: user.name,
    username: user.username,
    title: user.title ?? 'Community member',
    avatarColor: user.avatarColor ?? '#60A5FA',
  };
}

export function publicMessage(message: any) {
  const replyTo =
    message.replyTo && message.replyTo._id ? message.replyTo : null;

  return {
    __typename: 'Message',
    id: String(message._id),
    conversationId: String(message.conversation),
    author: publicUser(message.author),
    content: message.deletedAt ? '' : message.content,
    createdAt: new Date(message.createdAt).toISOString(),
    deleted: Boolean(message.deletedAt),
    replyTo: replyTo
      ? {
          __typename: 'Quote',
          id: String(replyTo._id),
          content: replyTo.deletedAt ? '' : replyTo.content,
          deleted: Boolean(replyTo.deletedAt),
          author: publicUser(replyTo.author),
        }
      : null,
    mentions: (message.mentions ?? [])
      .filter((member: any) => member && member._id)
      .map(publicUser),
  };
}

export function publicConversation(
  conversation: any,
  lastMessage: any,
  unreadCount: number,
  currentUserId: string,
) {
  const members = (conversation.members ?? []).map(publicUser);
  let name = conversation.name as string;

  if (conversation.kind === 'dm') {
    const other = (conversation.members ?? []).find(
      (member: any) => String(member._id) !== currentUserId,
    );
    name = other?.name ?? 'Direct message';
  }

  return {
    id: String(conversation._id),
    kind: conversation.kind,
    name: name || 'Conversation',
    members,
    lastMessage,
    unreadCount,
    updatedAt: new Date(conversation.updatedAt).toISOString(),
  };
}
