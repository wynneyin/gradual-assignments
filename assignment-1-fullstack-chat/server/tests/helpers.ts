import { ApolloServer } from '@apollo/server';
import { Types } from 'mongoose';
import type { GraphQLContext } from '../src/context';
import { resolvers } from '../src/graphql/resolvers';
import { typeDefs } from '../src/graphql/schema';
import { Conversation } from '../src/models/Conversation';
import { Message } from '../src/models/Message';
import { ReadState } from '../src/models/ReadState';
import { User } from '../src/models/User';

let userCounter = 0;

export type TestServer = ApolloServer<GraphQLContext>;

export async function createTestServer(): Promise<TestServer> {
  const server = new ApolloServer<GraphQLContext>({ typeDefs, resolvers });
  await server.start();
  return server;
}

export async function resetDatabase(): Promise<void> {
  await Promise.all([
    User.deleteMany({}),
    Conversation.deleteMany({}),
    Message.deleteMany({}),
    ReadState.deleteMany({}),
  ]);
  userCounter = 0;
}

export async function createUser(overrides: Record<string, unknown> = {}) {
  userCounter += 1;
  return User.create({
    name: `Test User ${userCounter}`,
    username: `user${userCounter}`,
    title: 'Member',
    avatarColor: '#60A5FA',
    ...overrides,
  });
}

export async function createConversation(
  memberIds: Types.ObjectId[],
  overrides: Record<string, unknown> = {},
) {
  return Conversation.create({
    kind: 'channel',
    name: 'General',
    members: memberIds,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

export interface GraphQLResult {
  data?: Record<string, any> | null;
  errors?: { message: string; extensions?: Record<string, unknown> }[];
}

export async function graphql(
  server: TestServer,
  query: string,
  variables: Record<string, unknown> = {},
  userId: string | null = null,
  io?: GraphQLContext['io'],
): Promise<GraphQLResult> {
  const response = await server.executeOperation(
    { query, variables },
    { contextValue: { userId, io } },
  );

  if (response.body.kind !== 'single') {
    throw new Error('Expected a single GraphQL result.');
  }

  return response.body.singleResult as GraphQLResult;
}

export const LOGIN = /* GraphQL */ `
  mutation Login($userId: ID!) {
    login(userId: $userId) {
      token
      user {
        id
        name
        username
      }
    }
  }
`;

export const ME = /* GraphQL */ `
  query Me {
    me {
      id
      username
    }
  }
`;

export const SEND_MESSAGE = /* GraphQL */ `
  mutation SendMessage($input: SendMessageInput!) {
    sendMessage(input: $input) {
      id
      conversationId
      content
      createdAt
      deleted
      author {
        id
        username
      }
      replyTo {
        id
        content
        author {
          id
        }
      }
      mentions {
        id
        username
      }
    }
  }
`;

export const GET_CONVERSATIONS = /* GraphQL */ `
  query Conversations {
    conversations {
      id
      name
      unreadCount
      lastMessage {
        id
        content
      }
      members {
        id
      }
    }
  }
`;

export const MARK_READ = /* GraphQL */ `
  mutation MarkRead($conversationId: ID!) {
    markConversationRead(conversationId: $conversationId)
  }
`;

export const GET_MESSAGES = /* GraphQL */ `
  query Messages($conversationId: ID!, $before: String, $limit: Int) {
    messages(conversationId: $conversationId, before: $before, limit: $limit) {
      id
      content
      createdAt
    }
  }
`;

export const DELETE_MESSAGE = /* GraphQL */ `
  mutation DeleteMessage($id: ID!) {
    deleteMessage(id: $id)
  }
`;
