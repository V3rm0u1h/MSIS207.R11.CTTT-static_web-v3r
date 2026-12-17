import { useId } from "react";
import { useFormContext } from "./FormContext.js";

/**
 * Sprint 2 contract (slide 25): useId() label binding, aria-invalid,
 * aria-describedby and a role="alert" error. Fully controlled by the form
 * context — the field keeps no copy of its value or error.
 * Rule 1: the contract's wrapper becomes a <p> (label, control and message
 * are all phrasing content).
 *
 * Props: name, label, as ("input" | "textarea"), hint?, required?, + native attributes.
 */
export default function InputField({ name, label, as = "input", hint, required = false, ...props }) {
    if (typeof name !== "string" || name === "") throw new TypeError("InputField needs a name");
    if (typeof label !== "string" || label === "") throw new TypeError("InputField needs a label");
    if (as !== "input" && as !== "textarea") throw new TypeError(`Unsupported field type: ${String(as)}`);

    const { values, errors, handleChange, handleBlur, submitting } = useFormContext();
    // 1. Unique ID generation & error linking
    const id = useId();
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;
    const error = errors[name];
    const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

    const Control = as;
    return (
        <p className="field-group">
            <label htmlFor={id}>
                {label}
                {required && <span aria-hidden="true"> *</span>}
            </label>
            <Control
                {...props}
                id={id}
                name={name}
                required={required}
                readOnly={submitting || props.readOnly}
                value={values[name] ?? ""}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy}
                onChange={(event) => handleChange(name, event.target.value)}
                onBlur={() => handleBlur(name)}
            />
            {hint && (
                <span id={hintId} className="field-hint">
                    {hint}
                </span>
            )}
            {error && (
                <span id={errorId} className="field-error" role="alert">
                    {error}
                </span>
            )}
        </p>
    );
}
