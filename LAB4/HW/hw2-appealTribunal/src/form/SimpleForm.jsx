import { useState } from "react";
import { FormContext } from "./FormContext.js";
import { validateForm } from "./validators.js";

/**
 * Sprint 2 contract (slide 24): zero-useEffect validation architecture.
 *
 *   values  — the only field state
 *   errors  — validateForm(values, schema), DERIVED in the render pass
 *
 * Because errors are recomputed from the current values on every render, they
 * are never one keystroke behind and there is no effect → setState → render
 * waterfall. `touched` only decides WHICH errors are shown: a field's error
 * appears after it was left once (blur) or after a submit attempt, and from
 * then on it updates live with every keystroke (real-time validation).
 *
 * onSubmit(snapshot) receives a frozen copy of valid values; it may return a
 * promise, during which the form reports `submitting`. A rejection is caught
 * and shown as a role="alert" message (values are kept so nothing typed is
 * lost); `resetOnSubmit` clears the form after a successful submit.
 */
export default function SimpleForm({ initialValues = {}, schema, onSubmit, resetOnSubmit = false, children, ...formProps }) {
    if (schema === null || typeof schema !== "object" || Array.isArray(schema)) {
        throw new TypeError("SimpleForm needs a schema object");
    }
    if (typeof onSubmit !== "function") {
        throw new TypeError("SimpleForm needs an onSubmit function");
    }

    const [values, setValues] = useState(initialValues);
    const [touched, setTouched] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState(null);

    // Synchronous derived validation in render pass
    const errors = validateForm(values, schema);
    const visibleErrors = Object.fromEntries(Object.entries(errors).filter(([name]) => touched[name]));

    function handleChange(name, value) {
        if (typeof name !== "string" || !(name in schema)) {
            throw new TypeError(`Unknown form field: ${String(name)}`);
        }
        if (typeof value !== "string") throw new TypeError("Field values must be strings");
        setValues((prev) => ({ ...prev, [name]: value }));
    }

    function handleBlur(name) {
        setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) return;
        const names = Object.keys(errors);
        if (names.length > 0) {
            setTouched(Object.fromEntries(Object.keys(schema).map((name) => [name, true])));
            // WCAG 3.3.1: move focus to the first invalid field (schema order).
            const first = Object.keys(schema).find((name) => name in errors);
            event.currentTarget.elements.namedItem(first)?.focus();
            return;
        }
        setSubmitting(true);
        setSubmitError(null);
        try {
            await onSubmit(Object.freeze({ ...values }));
            if (resetOnSubmit) {
                setValues(initialValues);
                setTouched({});
            }
        } catch (error) {
            setSubmitError(error instanceof Error ? error.message : String(error));
        } finally {
            setSubmitting(false);
        }
    }

    // 2. Provider pattern encapsulation
    return (
        <FormContext.Provider value={{ values, errors: visibleErrors, handleChange, handleBlur, submitting }}>
            <form noValidate onSubmit={handleSubmit} aria-busy={submitting} {...formProps}>
                {children}
                {submitError && (
                    <p className="form-error" role="alert">
                        Could not submit: {submitError}
                    </p>
                )}
            </form>
        </FormContext.Provider>
    );
}
