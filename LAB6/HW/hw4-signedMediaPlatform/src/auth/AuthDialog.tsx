import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CredentialsSchema, RegistrationSchema, parseForm, type FieldErrors, type Registration } from "./schemas";
import { registerWithEmail, signInWithEmail } from "../lib/firebase";
import { describeAuthError } from "./authErrors";

export type AuthMode = "sign-in" | "register";

interface AuthDialogProps {
    open: boolean;
    mode: AuthMode;
    onModeChange: (mode: AuthMode) => void;
    onClose: () => void;
}

type FieldName = keyof Registration;

const FIELDS: Record<AuthMode, readonly FieldName[]> = {
    "sign-in": ["email", "password"],
    register: ["displayName", "email", "password", "confirmPassword"]
};

const LABELS: Record<FieldName, string> = {
    displayName: "Display name",
    email: "Email",
    password: "Password",
    confirmPassword: "Confirm password"
};

const INPUT_TYPE: Record<FieldName, "text" | "email" | "password"> = {
    displayName: "text",
    email: "email",
    password: "password",
    confirmPassword: "password"
};

function autoComplete(field: FieldName, mode: AuthMode): string {
    if (field === "displayName") return "nickname";
    if (field === "email") return "email";
    return mode === "register" ? "new-password" : "current-password";
}

/**
 * Native accessible <dialog> modal (0.1): showModal() gives focus trapping,
 * Escape-to-close and the inert backdrop for free; every <input> has a
 * <label htmlFor> whose id comes from useId(), and submission goes through the
 * form's onSubmit (Enter works, no button onClick handler).
 */
export function AuthDialog({ open, mode, onModeChange, onClose }: AuthDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const baseId = useId();
    const titleId = `${baseId}-title`;
    const statusId = `${baseId}-status`;
    const [errors, setErrors] = useState<FieldErrors<Registration>>({});
    const [formError, setFormError] = useState("");
    const [pending, setPending] = useState(false);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    useEffect(() => {
        setErrors({});
        setFormError("");
    }, [mode, open]);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const raw = Object.fromEntries(FIELDS[mode].map((name) => [name, String(data.get(name) ?? "")]));
        setFormError("");
        const result = mode === "register" ? parseForm(RegistrationSchema, raw) : parseForm(CredentialsSchema, raw);
        if (!result.ok) {
            setErrors(result.errors);
            const first = FIELDS[mode].find((name) => name in result.errors);
            const field = first ? form.elements.namedItem(first) : null;
            if (field instanceof HTMLInputElement) field.focus();
            return;
        }
        setErrors({});
        setPending(true);
        try {
            if (mode === "register") {
                const reg = result.data as Registration;
                await registerWithEmail(reg.displayName, reg.email, reg.password);
            } else {
                await signInWithEmail(result.data.email, result.data.password);
            }
            onClose();
        } catch (error) {
            setFormError(describeAuthError(error));
        } finally {
            setPending(false);
        }
    }

    const title = mode === "register" ? "Create an account" : "Sign in";
    const otherMode: AuthMode = mode === "register" ? "sign-in" : "register";

    return (
        <dialog ref={dialogRef} className="auth-dialog" aria-labelledby={titleId} onClose={onClose}>
            <form key={mode} noValidate onSubmit={handleSubmit} aria-describedby={formError ? statusId : undefined}>
                <h2 id={titleId}>{title}</h2>
                {FIELDS[mode].map((name) => {
                    const inputId = `${baseId}-${name}`;
                    const errorId = `${inputId}-error`;
                    const message = errors[name];
                    return (
                        <p className="field" key={name}>
                            <label htmlFor={inputId}>{LABELS[name]}</label>
                            <input
                                id={inputId}
                                name={name}
                                type={INPUT_TYPE[name]}
                                autoComplete={autoComplete(name, mode)}
                                required
                                aria-invalid={message ? true : undefined}
                                aria-describedby={message ? errorId : undefined}
                            />
                            {message ? <small id={errorId} className="field-error">{message}</small> : null}
                        </p>
                    );
                })}
                <p id={statusId} role="alert" className="form-error">{formError}</p>
                <menu className="dialog-actions">
                    <li><button type="submit" disabled={pending}>{pending ? "Please wait…" : title}</button></li>
                    <li><button type="button" onClick={onClose}>Cancel</button></li>
                </menu>
                <p className="switch-mode">
                    {mode === "register" ? "Already have an account?" : "New here?"}{" "}
                    <button type="button" className="link-button" onClick={() => onModeChange(otherMode)}>
                        {otherMode === "register" ? "Create an account" : "Sign in instead"}
                    </button>
                </p>
            </form>
        </dialog>
    );
}
