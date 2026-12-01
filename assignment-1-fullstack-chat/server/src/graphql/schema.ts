export const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
    username: String!
    title: String!
    avatarColor: String!
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type Quote {
    id: ID!
    content: String!
    author: User!
    deleted: Boolean!
  }

  type Message {
    id: ID!
    conversationId: ID!
    author: User!
    content: String!
    createdAt: String!
    replyTo: Quote
    mentions: [User!]!
    deleted: Boolean!
  }

  type Conversation {
    id: ID!
    kind: String!
    name: String!
    members: [User!]!
    lastMessage: Message
    unreadCount: Int!
    updatedAt: String!
  }

  input SendMessageInput {
    conversationId: ID!
    content: String!
    replyToId: ID
  }

  type Query {
    demoUsers: [User!]!
    me: User!
    users: [User!]!
    conversations: [Conversation!]!
    messages(conversationId: ID!, before: String, limit: Int = 30): [Message!]!
  }

  type Mutation {
    login(userId: ID!): AuthPayload!
    sendMessage(input: SendMessageInput!): Message!
    markConversationRead(conversationId: ID!): Int!
    deleteMessage(id: ID!): Boolean!
  }
`;
