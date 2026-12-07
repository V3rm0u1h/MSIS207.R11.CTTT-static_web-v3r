import { useCallback, useEffect, useId, useState } from "react";
import { useRealtimeRoom } from "../hooks/useRealtimeRoom";
import { isRealtimeConfigured } from "../lib/realtimeConfig";
import ChatComposer from "./ChatComposer";
import { useAuth } from "../context/AuthProvider";
import { fetchMessages, postMessage } from "../api/messagesApi";

export const ROOMS = Object.freeze([
    { id: "general", label: "General" },
    { id: "handcam", label: "Handcam telemetry" },
    { id: "petition", label: "Petition" }
]);

// Typeguard for broadcast payloads: anything malformed is dropped.
export function toMessage(data) {
    if (data === null || typeof data !== "object") return null;
    const { _id, text, senderName, createdAt } = data;
    if (typeof _id !== "string" || _id === "" || typeof text !== "string") return null;
    return {
        _id,
        text,
        senderName: typeof senderName === "string" && senderName.trim() ? senderName : "Unknown",
        createdAt: typeof createdAt === "string" ? createdAt : null
    };
}

// Merge by _id: a message delivered twice is kept once; order by createdAt.
export function mergeMessages(current, incoming) {
    const byId = new Map(current.map((m) => [m._id, m]));
    for (const message of incoming) byId.set(message._id, message);
    return [...byId.values()].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const formatTime = (iso) => {
    const date = iso ? new Date(iso) : null;
    return date && !Number.isNaN(date.getTime()) ? timeFormat.format(date) : "";
};

// Mounted only when Pusher is configured, so `new Pusher(undefined)` never runs.
function RoomSubscription({ roomId, onMessage }) {
    useRealtimeRoom(roomId, onMessage);
    return null;
}

// Keyed by roomId in the parent: switching rooms remounts it, which resets the
// message list and lets the hook clean up the old channel first.
function RoomPane({ room, realtime }) {
    const headingId = useId();
    const { status, getIdToken } = useAuth();
    const signedIn = status === "signed-in";
    const [messages, setMessages] = useState([]);
    const [history, setHistory] = useState({ state: "idle", error: null });

    // Stable and state-free: functional update, so capturing it once is safe.
    const handleMessage = useCallback((data) => {
        const message = toMessage(data);
        if (message) setMessages((current) => mergeMessages(current, [message]));
    }, []);

    // History is token-protected: load it once signed in (synchronises with
    // the network only; aborted when the room or auth state changes).
    useEffect(() => {
        if (!signedIn) return undefined;
        const controller = new AbortController();
        setHistory({ state: "loading", error: null });
        getIdToken()
            .then((token) => fetchMessages(room.id, token, { signal: controller.signal }))
            .then((docs) => {
                setMessages((current) => mergeMessages(current, docs.map(toMessage).filter(Boolean)));
                setHistory({ state: "ready", error: null });
            })
            .catch((err) => {
                if (err.name !== "AbortError") setHistory({ state: "error", error: err.message });
            });
        return () => controller.abort();
    }, [room.id, signedIn, getIdToken]);

    // Server-confirmed send. With realtime on, the message appears when the
    // change-stream broadcast arrives (same order for every client); without
    // it, the confirmed document from the API is shown directly.
    const handleSend = useCallback(
        async (text) => {
            const token = await getIdToken();
            const doc = await postMessage(room.id, text, token);
            if (!realtime) {
                const message = toMessage(doc);
                if (message) setMessages((current) => mergeMessages(current, [message]));
            }
        },
        [room.id, realtime, getIdToken]
    );

    return (
        <section className="chat-pane" aria-labelledby={headingId}>
            <h3 id={headingId} className="chat-pane__title"># {room.label}</h3>
            {realtime ? (
                <RoomSubscription roomId={room.id} onMessage={handleMessage} />
            ) : (
                <p className="chat-notice" role="status">
                    Realtime not configured. Set VITE_PUSHER_KEY and VITE_PUSHER_CLUSTER in .env.local.
                </p>
            )}
            {history.state === "loading" && <p className="chat-empty" role="status">Loading history…</p>}
            {history.state === "error" && <p className="chat-error" role="alert">Couldn’t load history: {history.error}</p>}
            {!signedIn && status !== "unconfigured" && (
                <p className="chat-empty">Sign in to see earlier messages.</p>
            )}
            {messages.length === 0 ? (
                <p className="chat-empty">No messages in this room yet.</p>
            ) : (
                <ol className="chat-messages" aria-live="polite" aria-relevant="additions">
                    {messages.map((m) => (
                        <li key={m._id} className="chat-message">
                            <p className="chat-message__meta">
                                <strong>{m.senderName}</strong>
                                {m.createdAt && <time dateTime={m.createdAt}>{formatTime(m.createdAt)}</time>}
                            </p>
                            <p className="chat-message__text">{m.text}</p>
                        </li>
                    ))}
                </ol>
            )}
            <ChatComposer roomLabel={room.label} onSend={handleSend} />
        </section>
    );
}

export default function ChatRoom() {
    const [roomId, setRoomId] = useState(ROOMS[0].id);
    const room = ROOMS.find((r) => r.id === roomId) ?? ROOMS[0];
    const realtime = isRealtimeConfigured();

    return (
        <section className="chat" aria-labelledby="chat-heading">
            <h2 id="chat-heading">Live rooms</h2>
            <nav className="chat-rooms" aria-label="Rooms">
                <ul>
                    {ROOMS.map((r) => (
                        <li key={r.id}>
                            <button
                                type="button"
                                className="chat-rooms__button"
                                aria-current={r.id === roomId ? "page" : undefined}
                                onClick={() => setRoomId(r.id)}
                            >
                                {r.label}
                            </button>
                        </li>
                    ))}
                </ul>
            </nav>
            <RoomPane key={room.id} room={room} realtime={realtime} />
        </section>
    );
}
