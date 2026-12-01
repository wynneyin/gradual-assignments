export interface User {
  id: string;
  name: string;
  username: string;
  title: string;
  avatarColor: string;
}

export interface Quote {
  id: string;
  content: string;
  author: User;
  deleted: boolean;
}

export interface Message {
  id: string;
  conversationId: string;
  author: User;
  content: string;
  createdAt: string;
  replyTo: Quote | null;
  mentions: User[];
  deleted: boolean;
}

export interface Conversation {
  id: string;
  kind: 'channel' | 'dm';
  name: string;
  members: User[];
  lastMessage: Message | null;
  unreadCount: number;
  updatedAt: string;
}

export interface AuthPayload {
  token: string;
  user: User;
}
