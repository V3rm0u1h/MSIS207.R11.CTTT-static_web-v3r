import { useId } from "react";
import InputField from "../form/InputField.jsx";
import SimpleForm from "../form/SimpleForm.jsx";
import { all, maxLength, minLength } from "../form/validators.js";

const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const COMMENT_SCHEMA = {
    author: { label: "Name", required: true, validate: all(minLength(2), maxLength(40)) },
    text: { label: "Comment", required: true, validate: maxLength(2000) }
};

/**
 * Case discussion: the forum of one dossier (GET/POST /api/messages/:forum).
 * Messages are plain text nodes (Rule 3) — no link parsing, no HTML.
 */
export default function ForumPanel({ forum }) {
    if (forum === null || typeof forum !== "object" || !Array.isArray(forum.data) || typeof forum.postMessage !== "function") {
        throw new TypeError("ForumPanel needs the object returned by useForumMessages()");
    }
    const headingId = useId();
    const { data, loading, error, postMessage, refetch } = forum;

    return (
        <section className="panel forum" aria-labelledby={headingId} aria-busy={loading}>
            <h3 id={headingId}>Case discussion</h3>
            {loading && <p role="status">Loading messages…</p>}
            {error && (
                <p role="alert" className="forum__error">
                    Discussion unavailable ({error}).{" "}
                    <button type="button" onClick={refetch}>Retry</button>
                </p>
            )}
            {!error && !loading && data.length === 0 && <p>No messages yet.</p>}
            {data.length > 0 && (
                <ol className="forum__list">
                    {data.map((message) => (
                        <li key={message.id} data-message-id={message.id}>
                            <p className="forum__meta">
                                <strong>{message.author}</strong>
                                {" · "}
                                <time dateTime={message.timestamp}>{timeFormat.format(new Date(message.timestamp))} UTC</time>
                            </p>
                            <p className="forum__text">{message.text}</p>
                        </li>
                    ))}
                </ol>
            )}
            <SimpleForm
                schema={COMMENT_SCHEMA}
                initialValues={{ author: "", text: "" }}
                onSubmit={(values) => postMessage(values)}
                resetOnSubmit
                aria-label="Add a comment"
                className="forum__form"
            >
                <InputField name="author" label="Name" required autoComplete="nickname" />
                <InputField name="text" label="Comment" as="textarea" rows={3} required />
                <p>
                    <button type="submit">Post comment</button>
                </p>
            </SimpleForm>
        </section>
    );
}
