import { useEffect } from "react";
import Pusher from "pusher-js";
import { useAppDispatch } from "../context/AppStore";

// Slide 26 cleanup contract. One socket per active room:
// - dependencies are [roomId, dispatch] only (dispatch from useReducer is
//   stable), never the messages array, so new messages never reconnect;
// - handlers dispatch a plain APPEND_MESSAGE action (validated in the reducer);
// - cleanup unbinds, unsubscribes and disconnects, so switching rooms or
//   unmounting leaves no socket behind.
export function useRealtimeRoom(roomId) {
    const dispatch = useAppDispatch();
    useEffect(() => {
        const pusher = new Pusher(import.meta.env.VITE_PUSHER_KEY, {
            cluster: import.meta.env.VITE_PUSHER_CLUSTER
        });
        const channel = pusher.subscribe(`room-${roomId}`);
        channel.bind("new-message", (data) => {
            dispatch({ type: "APPEND_MESSAGE", payload: data });
        });
        // Mandatory teardown: prevents socket accumulation.
        return () => {
            channel.unbind_all();
            pusher.unsubscribe(`room-${roomId}`);
            pusher.disconnect();
        };
    }, [roomId, dispatch]); // NO [messages] state array
}
