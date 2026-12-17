import { Fragment, useEffect, useId, useRef } from "react";

// Human confirmation for an agent-initiated write (continued from ex3).
// Native modal <dialog>; Cancel is focused first so a stray Enter can never
// approve; Escape cancels. Every field, including the agent's own text, is
// rendered as plain text, so injected markup or instructions show literally.
export default function ConsentDialog({ request, onResolve }) {
    const ref = useRef(null);
    const cancelRef = useRef(null);
    const titleId = useId();
    const descId = useId();
    const settled = useRef(false);

    if (request === null || typeof request !== "object" || typeof onResolve !== "function") {
        throw new TypeError("ConsentDialog needs a request object and an onResolve function");
    }
    const { title, actor = "A browser AI agent", details = [], body = "", warnings = [] } = request;

    const resolve = (value) => {
        if (settled.current) return;
        settled.current = true;
        ref.current?.close?.();
        onResolve(value);
    };

    useEffect(() => {
        const dialog = ref.current;
        if (dialog && !dialog.open) {
            if (typeof dialog.showModal === "function") dialog.showModal();
            else dialog.setAttribute("open", "");
        }
        cancelRef.current?.focus();
    }, []);

    return (
        <dialog
            ref={ref}
            className="consent"
            aria-labelledby={titleId}
            aria-describedby={descId}
            onCancel={(event) => {
                event.preventDefault();
                resolve(false);
            }}
        >
            <h2 id={titleId} className="consent__title">{title}</h2>
            <p id={descId} className="consent__actor">{actor} wants to do this. Nothing is saved unless you approve.</p>
            {details.length > 0 && (
                <dl className="consent__details">
                    {details.map(([label, value]) => (
                        <Fragment key={label}>
                            <dt>{label}</dt>
                            <dd>{String(value)}</dd>
                        </Fragment>
                    ))}
                </dl>
            )}
            {body && <blockquote className="consent__body">{String(body)}</blockquote>}
            {warnings.length > 0 && (
                <section className="consent__warnings" aria-label="Warnings">
                    <p>Possible prompt injection in this text:</p>
                    <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                </section>
            )}
            <menu className="consent__actions">
                <li>
                    <button ref={cancelRef} type="button" className="consent__button" onClick={() => resolve(false)}>
                        Cancel
                    </button>
                </li>
                <li>
                    <button type="button" className="consent__button consent__button--approve" onClick={() => resolve(true)}>
                        Approve and save draft
                    </button>
                </li>
            </menu>
        </dialog>
    );
}
