import { useCallback, useEffect, useState } from "react";
import { useAppDispatch, useAppState } from "../context/AppStore";
import { useAuth } from "../context/AuthProvider";
import { useRealtimeRoom } from "../hooks/useRealtimeRoom";
import { isRealtimeConfigured } from "../lib/realtimeConfig";
import { fetchMessages, postMessage } from "../api/messagesApi";
import ChatComposer from "./ChatComposer";
import AppealBrief from "./AppealBrief";
import SituationshipAnalyzer from "../features/henho/SituationshipAnalyzer";

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

// Mounted only when Pusher is configured, so `new Pusher(undefined)` never runs.
function RoomSubscription({ roomId }) {
    useRealtimeRoom(roomId);
    return null;
}

// One room. Keyed by roomId in the parent, so switching rooms remounts it and
// the realtime hook tears down the old channel and socket first.
export default function RoomPane({ room }) {
    const { messagesByRoom } = useAppState();
    const dispatch = useAppDispatch();
    const { status, user, getIdToken } = useAuth();
    const signedIn = status === "signed-in";
    const realtime = isRealtimeConfigured();
    const messages = messagesByRoom[room.id];
    const [history, setHistory] = useState({ state: "idle", error: null });

    // History is token-protected: load once signed in; aborted on room/auth change.
    useEffect(() => {
        if (!signedIn) return undefined;
        const controller = new AbortController();
        setHistory({ state: "loading", error: null });
        getIdToken()
            .then((token) => fetchMessages(room.id, token, { signal: controller.signal }))
            .then((docs) => {
                dispatch({ type: "HISTORY_LOADED", payload: docs });
                setHistory({ state: "ready", error: null });
            })
            .catch((err) => {
                if (err.name !== "AbortError") setHistory({ state: "error", error: err.message });
            });
        return () => controller.abort();
    }, [room.id, signedIn, getIdToken, dispatch]);

    // Server-confirmed send. With realtime on, the message appears when the
    // change-stream broadcast arrives (same order for everyone); otherwise the
    // API's confirmed document is shown directly.
    const send = useCallback(
        async (text) => {
            const doc = await postMessage(room.id, text, await getIdToken());
            if (!realtime) dispatch({ type: "APPEND_MESSAGE", payload: doc });
        },
        [room.id, realtime, getIdToken, dispatch]
    );

    const headingId = `${room.id}-heading`;
    return (
        <section className="room" aria-labelledby={headingId}>
            <header className="room__header">
                <h2 id={headingId} lang={room.lang}>{room.label}</h2>
                <p>{room.purpose}</p>
            </header>
            {realtime ? <RoomSubscription roomId={room.id} /> : (
                <p className="room__notice" role="status">Realtime is not configured: new messages appear after you send.</p>
            )}
            {!signedIn && status !== "unconfigured" && <p className="room__notice">Sign in with Google to read and send messages.</p>}
            {history.state === "loading" && <p className="room__notice" role="status">Loading history…</p>}
            {history.state === "error" && <p className="room__notice" role="alert">Couldn’t load history: {history.error}</p>}
            <ol className="messages" tabIndex={0} aria-live="polite" aria-relevant="additions" aria-label={`Messages in ${room.label}`}>
                {messages.map((m) => {
                    const mine = signedIn && m.senderName === user?.name;
                    return (
                        <li key={m._id} className={mine ? "bubble bubble--mine" : "bubble"}>
                            <p className="bubble__meta">
                                <strong>{mine ? "You" : m.senderName}</strong>
                                {m.role !== "member" && <span className="bubble__role"> · {m.role}</span>}
                                {m.createdAt && <time dateTime={m.createdAt}> · {timeFormat.format(new Date(m.createdAt))}</time>}
                            </p>
                            <p className="bubble__text">{m.text}</p>
                        </li>
                    );
                })}
            </ol>
            {messages.length === 0 && signedIn && history.state === "ready" && <p className="room__notice">No messages yet. Say hello.</p>}
            <ChatComposer roomLabel={room.label} onSend={send} disabled={!signedIn} />
            <details className="room__tools">
                <summary>{room.id === "hen-ho" ? "Situationship analyzer" : "Case brief"}</summary>
                {room.id === "hen-ho" ? <SituationshipAnalyzer /> : <AppealBrief />}
            </details>
        </section>
    );
}
