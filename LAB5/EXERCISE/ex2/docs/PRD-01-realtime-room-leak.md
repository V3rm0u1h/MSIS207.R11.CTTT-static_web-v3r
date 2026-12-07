# PRD 01 — Killing the Slide 16 WebSocket Leak

Exercise 2.1 · Commit 1 · Frontend

## 1. Objective

Replace the legacy Lab 4 polling `fetch()` chat with a push-based Pusher room subscription that opens **exactly one** WebSocket per active room and always closes it.

The legacy pattern from slides 16–28 has two problems:

- **Leak:** the effect depends on the whole message list (or has no dependency array at all). Every new message re-runs it, so another `new Pusher(...)` connection is opened and the old one is never closed.
- **Secret exposure:** the Pusher key is hardcoded in the component.

## 2. Deliverables

- `src/hooks/useRealtimeRoom.js`
- `src/lib/realtimeConfig.js`
- `src/components/ChatRoom.jsx` (room switcher + message list)
- `.env.example` (frontend)
- A "Room" view in the dashboard

## 3. Functional Requirements

### 3.1 Required hook

`src/hooks/useRealtimeRoom.js` must contain this lifecycle:

```js
export function useRealtimeRoom(roomId, onMessage) {
  useEffect(() => {
    const client = new Pusher(import.meta.env.VITE_PUSHER_KEY, {
      cluster: import.meta.env.VITE_PUSHER_CLUSTER
    });
    const channel = client.subscribe(`room-${roomId}`);
    channel.bind('chat-message', onMessage);

    return () => {
      channel.unbind_all();
      client.unsubscribe(`room-${roomId}`);
      client.disconnect();
    };
  }, [roomId]); // Strict dependency: roomId only
}
```

### 3.2 Leak rules

- The dependency array is `[roomId]` only. New messages, re-renders and parent state changes must not reconnect.
- Changing rooms runs the cleanup (`unbind_all` → `unsubscribe` → `disconnect`) before the new subscription opens.
- Unmounting the view closes the connection.
- Because `onMessage` is captured once per room, consumers must pass a callback that never depends on render-time state. Use a functional `setState` update.

### 3.3 Secret handling

- No Pusher key, cluster or other credential is written in source code.
- Keys come only from `import.meta.env.VITE_PUSHER_KEY` and `VITE_PUSHER_CLUSTER`.
- `.env.example` documents the variables. `.env*` files (except the example) are gitignored.
- If the key is missing, the Room view shows "Realtime not configured" and never calls `new Pusher(undefined)`.

### 3.4 Message rendering

- Messages use the server `_id` as the React key, never the array index.
- A message that arrives twice (same `_id`) is shown once.
- Text is rendered as text (XSS-safe), never as HTML.

## 4. Constraints

- No `setInterval` polling.
- No Pusher client stored in module scope or a ref that outlives the effect.
- No `[messages]`, `[onMessage]` or missing dependency arrays.
- No hardcoded credentials anywhere in the repository.

## 5. Acceptance Criteria

- Re-rendering with the same `roomId`: 1 connection, 0 disconnects.
- Switching rooms A → B: 1 disconnect for A, then 1 connection for B.
- Unmount: every created client is disconnected.
- `git grep` finds no Pusher key literal.
- Tests prove all of the above.

## 6. Git Commit

`fix(realtime): scope pusher room subscription to roomId with cleanup`
