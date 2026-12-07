import { useId, useState } from "react";
import { useAuth } from "../context/AuthProvider";
import { LoaderCircle, Send } from "lucide-react";
import styles from "./ChatComposer.module.css";

const MAX_LENGTH = 1000;

// Posting requires a signed-in Firebase user. `onSend(text)` resolves on
// success; on failure the draft is kept so nothing the user typed is lost.
export default function ChatComposer({ roomLabel, onSend }) {
    const inputId = useId();
    const hintId = useId();
    const { status, signIn } = useAuth();
    const [draft, setDraft] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);

    const signedIn = status === "signed-in";
    const canSend = signedIn && typeof onSend === "function";
    const text = draft.trim();

    let hint = null;
    if (status === "unconfigured") hint = "Sign-in is not configured (set the VITE_FIREBASE_* variables).";
    else if (!signedIn) hint = "Sign in with Google to post in this room.";
    else if (!canSend) hint = "Posting is unavailable right now.";

    const submit = async (event) => {
        event.preventDefault();
        if (!canSend || sending || text === "") return;
        setSending(true);
        setError(null);
        try {
            await onSend(text);
            setDraft("");
        } catch (err) {
            setError(err?.message || "Message not sent. Try again.");
        } finally {
            setSending(false);
        }
    };

    return (
        <form className="chat-composer" onSubmit={submit} aria-label={`Post to ${roomLabel}`}>
            <label htmlFor={inputId} className="visually-hidden">Message</label>
            <input
                id={inputId}
                className="chat-composer__input"
                type="text"
                value={draft}
                maxLength={MAX_LENGTH}
                placeholder={canSend ? `Message #${roomLabel}` : "Sign in to post"}
                onChange={(e) => setDraft(e.target.value)}
                disabled={!canSend}
                aria-describedby={hint ? hintId : undefined}
                autoComplete="off"
            />
            <button type="submit" className={styles.send} disabled={!canSend || sending || text === ""}>
                {sending ? (
                    <LoaderCircle className={styles.spin} size={16} aria-hidden="true" />
                ) : (
                    <Send size={16} aria-hidden="true" />
                )}
                {sending ? "Sending…" : "Send"}
            </button>
            {hint && (
                <p id={hintId} className="chat-composer__hint">
                    {hint}{" "}
                    {status === "signed-out" && (
                        <button type="button" className="chat-composer__link" onClick={signIn}>Sign in</button>
                    )}
                </p>
            )}
            {error && <p className="chat-error" role="alert">{error}</p>}
        </form>
    );
}
