import { useId, useRef, useState } from "react";

export const MAX_LENGTH = 1000;

// Sends once per submit (never retried automatically). Enter sends,
// Shift+Enter adds a new line. Errors are announced and the draft is kept.
export default function ChatComposer({ roomLabel, onSend, disabled = false }) {
    if (typeof onSend !== "function") throw new TypeError("ChatComposer needs an onSend function");
    const ids = useId();
    const [text, setText] = useState("");
    const [state, setState] = useState({ sending: false, error: null });
    const sendingRef = useRef(false);
    const trimmed = text.trim();

    const submit = async (event) => {
        event.preventDefault();
        if (sendingRef.current || trimmed === "" || disabled) return;
        sendingRef.current = true;
        setState({ sending: true, error: null });
        try {
            await onSend(trimmed);
            setText("");
            setState({ sending: false, error: null });
        } catch (err) {
            setState({ sending: false, error: err?.message || "Message not sent." });
        } finally {
            sendingRef.current = false;
        }
    };

    return (
        <form className="composer" onSubmit={submit}>
            <label htmlFor={`${ids}-text`} className="visually-hidden">Message {roomLabel}</label>
            <textarea
                id={`${ids}-text`}
                className="composer__input"
                rows={2}
                maxLength={MAX_LENGTH}
                value={text}
                disabled={disabled}
                placeholder={disabled ? "Sign in to send messages" : `Message ${roomLabel}`}
                aria-describedby={state.error ? `${ids}-error` : undefined}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
                }}
            />
            <button type="submit" className="button button--primary" disabled={disabled || state.sending || trimmed === ""}>
                {state.sending ? "Sending…" : "Send"}
            </button>
            {state.error && <p id={`${ids}-error`} role="alert" className="composer__error">{state.error}</p>}
        </form>
    );
}
