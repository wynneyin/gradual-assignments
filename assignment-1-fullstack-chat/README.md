# Assignment 1 — Gradual Community Chat

A full-stack, real-time community chat built for the Gradual Full-Stack Developer
Assignment. The UI follows the supplied Gradual Community design: a dark three-column
workspace with an icon rail, a conversation list and a chat pane.

![Chat UI](./docs/chat.png)

## Stack

| Layer      | Technology |
| ---------- | ---------- |
| Frontend   | React 18 + TypeScript + Vite |
| API        | Node.js + TypeScript + Apollo Server 5 (GraphQL) + Express 5 |
| Realtime   | Socket.IO 4 (JWT-authenticated) |
| Database   | MongoDB 7 + Mongoose 8 |
| Tests      | Vitest + Testing Library + mongodb-memory-server |

## Features

Required:

- **Chat UI from the design** — Gradual Community shell, icon rail, conversation
  list, message pane and composer, with a responsive mobile layout.
- **Real-time messaging** — messages are delivered over Socket.IO to everyone in
  the conversation, including other browser tabs and other accounts.
- **GraphQL API** — all reads and writes go through GraphQL; Socket.IO carries
  server-pushed events.

Bonus items implemented:

- **Unread counts** — per-conversation badges plus the total badge on the Chat
  nav item. Backed by a per-user `ReadState` collection; opening a conversation
  or receiving a message while it is open marks it read.
- **Quote replies** — `replyTo` reference in the message model, `replyToId` in
  the GraphQL input, quoted context rendered in the bubble and in the composer.
- **Mentions** — `@username` autocomplete in the composer, resolved server-side
  against conversation members only, persisted on the message and highlighted in
  the rendered text.
- **Unit tests** — 15 backend integration tests and 26 frontend unit tests.

Extras: soft-delete for your own messages, cursor history pagination ("Load
earlier messages"), multi-tab read sync, ephemeral typing indicators,
jump-to-quoted-message, `Escape` shortcuts, member list, formatting toolbar
(bold / italic / bullets / code / links), date dividers, search, and a demo login
screen for switching between accounts.

## Project layout

```
assignment-1-fullstack-chat/
├── server/
│   ├── src/
│   │   ├── models/          # User, Conversation, Message, ReadState
│   │   ├── graphql/         # schema + resolvers
│   │   ├── realtime.ts      # Socket.IO auth + conversation rooms
│   │   ├── seed-data.ts     # demo workspace definition
│   │   ├── seed.ts          # seeding + unread layout
│   │   └── index.ts         # Express + Apollo + Socket.IO entrypoint
│   ├── scripts/dev-db.ts    # zero-install in-memory MongoDB
│   └── tests/               # GraphQL integration tests
├── web/
│   └── src/
│       ├── components/      # rail, list, chat pane, composer, bubbles...
│       ├── lib/             # Apollo client, auth, socket, cache helpers
│       └── App.tsx
└── docker-compose.yml       # optional MongoDB service
```

## Getting started

Requirements: Node.js 20+ and npm.

```bash
cd assignment-1-fullstack-chat
npm install

# Terminal 1 — database. Either use the bundled in-memory MongoDB:
npm run dev:db
# ...or use Docker (mongo:7 on localhost:27017):
# docker compose up -d

# Terminal 2 — API + web app (http://localhost:5173)
npm run dev
```

The API listens on `http://localhost:4000/graphql` and the web app on
`http://localhost:5173`. On first boot the server seeds the demo workspace
automatically. To reset it at any time:

```bash
npm run seed
```

Optional configuration:

```bash
cp server/.env.example server/.env
cp web/.env.example web/.env.local
```

### Demo accounts

No password is required. Pick any seeded member on the login screen — for
example **Jenny White** (Community Manager, 25 unread messages in the seeded
state) or **Devon Lane**. To see realtime delivery, open two browser windows,
sign in as two different people and send a message.

## Testing

```bash
npm test          # server + web
npm run typecheck # both workspaces
npm run build     # production web bundle
```

- Server: 15 integration tests against a real MongoDB (mongodb-memory-server):
  auth/JWT, stale-session rejection, deterministic seeding, membership checks,
  mentions, quote replies, soft delete broadcasts, unread counts, mark-as-read
  and cursor pagination.
- Web: 26 tests covering formatting, rich-text safety, message bubbles (and
  quote-jump interactions), composer interactions (Enter to send, Shift+Enter
  newline, Escape cancel, mention autocomplete, quote preview, throttled typing
  events), cursor pagination, cache/session resilience and send-error alerts.

## GraphQL API

```graphql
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
```

Authentication is a demo-friendly JWT flow: `login(userId)` issues a seven-day
token, sent as `Authorization: Bearer <token>` for GraphQL and in the Socket.IO
handshake for realtime. In a production system this would be replaced by an
identity provider.

Socket events (server → client):

- `message:new` — a message posted to a conversation room.
- `conversation:activity` — sent to each member's personal room so the list and
  unread badges update even when the conversation is closed.
- `message:deleted` — a soft-deleted message (sent to both the conversation
  room and each member's personal room so closed-conversation previews and
  unread counts stay accurate).
- `conversation:read` — syncs cleared unread badges across other open browser
  tabs of the same account.
- `conversation:typing` — ephemeral typing notifications relayed to other
  members currently in the conversation room.

Client → server events: `conversation:join` / `conversation:leave` (membership
checked server-side).

## Data model

- `User` — name, unique username, title, avatar colour.
- `Conversation` — `channel` or `dm`, name, member ids, `updatedAt` ordering.
- `Message` — conversation, author, content, optional `replyTo`, `mentions`,
  `deletedAt` (soft delete), `createdAt`.
- `ReadState` — unique `(user, conversation)` with `lastReadAt`; unread counts are
  computed as messages newer than the cursor, authored by someone else and not
  deleted.

Indexes: `(conversation, createdAt)` on messages for history pagination and
`(user, conversation)` unique on read states.

## Notes

- The design is followed closely but not pixel-for-pixel (as allowed by the
  assignment): avatars use deterministic initials instead of photos, and the
  Forum / Matches / Members / Contributors sections are presentational because
  the assignment scope is messaging.
- The formatting toolbar implements a small markdown subset rendered through a
  safe React tokenizer — no `dangerouslySetInnerHTML`.
- MongoDB runs in-memory for the demo so the project is runnable with no local
  database installation; `docker-compose.yml` is provided for a persistent setup.
