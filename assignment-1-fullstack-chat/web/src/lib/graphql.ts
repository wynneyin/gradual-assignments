import { gql } from '@apollo/client';

export const MESSAGE_LIMIT = 50;

export const USER_FIELDS = gql`
  fragment UserFields on User {
    id
    name
    username
    title
    avatarColor
  }
`;

export const MESSAGE_FIELDS = gql`
  fragment MessageFields on Message {
    id
    conversationId
    content
    createdAt
    deleted
    author {
      ...UserFields
    }
    replyTo {
      id
      content
      deleted
      author {
        ...UserFields
      }
    }
    mentions {
      ...UserFields
    }
  }
  ${USER_FIELDS}
`;

export const DEMO_USERS = gql`
  query DemoUsers {
    demoUsers {
      ...UserFields
    }
  }
  ${USER_FIELDS}
`;

export const LOGIN = gql`
  mutation Login($userId: ID!) {
    login(userId: $userId) {
      token
      user {
        ...UserFields
      }
    }
  }
  ${USER_FIELDS}
`;

export const CONVERSATIONS = gql`
  query Conversations {
    conversations {
      id
      kind
      name
      unreadCount
      updatedAt
      members {
        ...UserFields
      }
      lastMessage {
        ...MessageFields
      }
    }
  }
  ${USER_FIELDS}
  ${MESSAGE_FIELDS}
`;

export const MESSAGES = gql`
  query Messages($conversationId: ID!, $before: String, $limit: Int) {
    messages(conversationId: $conversationId, before: $before, limit: $limit) {
      ...MessageFields
    }
  }
  ${MESSAGE_FIELDS}
`;

export const SEND_MESSAGE = gql`
  mutation SendMessage($input: SendMessageInput!) {
    sendMessage(input: $input) {
      ...MessageFields
    }
  }
  ${MESSAGE_FIELDS}
`;

export const MARK_READ = gql`
  mutation MarkConversationRead($conversationId: ID!) {
    markConversationRead(conversationId: $conversationId)
  }
`;

export const DELETE_MESSAGE = gql`
  mutation DeleteMessage($id: ID!) {
    deleteMessage(id: $id)
  }
`;
