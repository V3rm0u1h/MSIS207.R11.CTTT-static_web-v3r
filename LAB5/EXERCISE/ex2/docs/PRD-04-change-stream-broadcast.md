# PRD 04 — MongoDB Change Streams Broadcast & End-to-End Integration

Exercise 2.2 · Commit 4 · Full stack

## 1. Objective

Broadcast every newly inserted message to its Pusher room from a MongoDB change stream. Wire the frontend to the token-verified API and the realtime hook, so the chat runs end to end.

## 2. Deliverables

- `server/changeStream.js`
- `server/src/config/pusher.js`
- Change-stream start-up in `server/src/server.js` (replica set required)
- Frontend `src/api/messagesApi.js`, plus `ChatRoom.jsx` integration
- `EXERCISE2_REPORT.md`

## 3. Functional Requirements

### 3.1 Required change stream

`server/changeStream.js` must contain:

```js
const messageStream = Message.watch([
  { $match: { operationType: 'insert' } }
]);

messageStream.on('change', async (change) => {
  const doc = change.fullDocument;
  await pusher.trigger(`room-${doc.roomId}`, 'chat-message', {
    _id: doc._id.toString(),
    text: doc.text,
    senderName: doc.senderName,
    createdAt: doc.createdAt
  });
});
```

### 3.2 Resilience

- Only `insert` events are broadcast. Updates and deletes are ignored.
- A failed `pusher.trigger` is logged and never crashes the process (no unhandled rejection).
- The driver resumes on its own after transient network errors. If the stream still errors, it restarts with back-off and **catches up**: inserts with an `_id` newer than the last one broadcast are re-broadcast. The required `watch` call takes no options, so resume tokens can't be passed; clients de-duplicate by `_id`, so any overlap is harmless.
- Shutdown closes the stream before the database connection.
- The stream only starts when the Pusher variables (`PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER`) are present. Otherwise the server warns and runs without broadcasting.
- Change streams need a replica set. `dev:memory` starts a single-node replica set.

### 3.3 Frontend integration

1. On entering a room, load the history with `GET` (with the ID token).
2. Subscribe with `useRealtimeRoom(roomId, onMessage)`.
3. Sending uses `POST` and does not add the message locally. It appears when the broadcast arrives, so all clients see the same order.
4. Messages are de-duplicated by `_id`, which is also the stable React key.
5. Failures (401, network) show an accessible error, and the draft text is kept.

### 3.4 Verification

- An integration test runs against a real replica set: inserting a message triggers exactly one `pusher.trigger` with the required payload.
- Update and delete events trigger nothing.
- A Pusher failure does not crash the server.
- A two-client browser check (or a mocked Pusher equivalent) shows a sent message appearing once.

## 4. Constraints

- No polling fallback with `setInterval`.
- The broadcast payload must carry `_id` as a string.
- No secrets in source code or in the report.

## 5. Acceptance Criteria

- `server/changeStream.js` contains the required code.
- An insert produces exactly one `room-<roomId>` / `chat-message` event with `_id`, `text`, `senderName` and `createdAt`.
- The stream survives trigger failures, restarts after errors and catches up on missed inserts.
- The frontend shows history plus live messages without duplicates.
- The report documents how to run the stack and the verification evidence.

## 6. Git Commit

`feat(stream): broadcast message inserts via change streams`
