import { useEffect } from "react";
import Pusher from "pusher-js";

// One Pusher connection per active room (fixes the slide 16 leak).
// - Re-renders and new messages never reconnect: the only dependency is roomId.
// - Switching rooms or unmounting runs the full cleanup before anything else.
// - `onMessage` is captured once per room, so callers must pass a callback
//   that does not read render-time state (use functional setState).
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
