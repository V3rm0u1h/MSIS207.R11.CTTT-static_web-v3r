import { useEffect, useId, useRef } from "react";
import { ShieldCheck } from "lucide-react";
import styles from "./ConsentDialog.module.css";

// Human confirmation for agent-initiated state changes (WCAG 2.2):
// native modal <dialog>, labelled + described, Escape = Cancel, and Cancel is
// focused first so a stray Enter can never approve. The prompt is rendered as
// text, so injected markup or instructions are shown literally.
export default function ConsentDialog({ prompt, onResolve }) {
    const ref = useRef(null);
    const cancelRef = useRef(null);
    const titleId = useId();
    const promptId = useId();
    const settled = useRef(false);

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
        // Explicit initial focus on Cancel (safe default) once the modal is open.
        cancelRef.current?.focus();
    }, []);

    return (
        <dialog
            ref={ref}
            className={styles.dialog}
            aria-labelledby={titleId}
            aria-describedby={promptId}
            onCancel={(event) => {
                event.preventDefault();
                resolve(false);
            }}
        >
            <form method="dialog" className={styles.body} onSubmit={(e) => e.preventDefault()}>
                <h2 id={titleId} className={styles.title}>
                    <ShieldCheck size={22} aria-hidden="true" /> Approve agent action?
                </h2>
                <p className={styles.badge}>A browser AI agent wants to post publicly as you.</p>
                <p id={promptId} className={styles.prompt}>{String(prompt)}</p>
                <menu className={styles.actions}>
                    <li>
                        <button ref={cancelRef} type="button" className={styles.button} onClick={() => resolve(false)}>
                            Cancel
                        </button>
                    </li>
                    <li>
                        <button type="button" className={`${styles.button} ${styles.approve}`} onClick={() => resolve(true)}>
                            Approve and post
                        </button>
                    </li>
                </menu>
            </form>
        </dialog>
    );
}
