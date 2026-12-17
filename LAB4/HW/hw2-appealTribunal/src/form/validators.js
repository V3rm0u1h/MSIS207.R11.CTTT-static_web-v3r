/**
 * Pure, synchronous validation rules. Reused from LAB4/EXERCISE/1.3
 * (validation/validators.js) and extended for the appeal form. Same input →
 * same message; no state, timers or promises, so a result can never arrive
 * late. A rule returns a message string when invalid, undefined when valid.
 */

const isBlank = (value) => (typeof value === "string" ? value.trim() === "" : value == null);

/**
 * Schema: { [name]: { label, required?, validate?: (value, allValues) => string|undefined } }
 * Returns ONE errors object holding only the invalid fields.
 */
export function validateForm(values, schema) {
    if (values === null || typeof values !== "object") throw new TypeError("values must be an object");
    if (schema === null || typeof schema !== "object") throw new TypeError("schema must be an object");
    const errors = {};
    for (const [name, rules] of Object.entries(schema)) {
        const value = values[name] ?? "";
        if (rules.required && isBlank(value)) {
            errors[name] = `${rules.label ?? name} is required`;
            continue;
        }
        const message = typeof rules.validate === "function" ? rules.validate(value, values) : undefined;
        if (typeof message === "string" && message !== "") errors[name] = message;
    }
    return errors;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmail = (message = "Enter a valid email address") => (value) =>
    isBlank(value) || EMAIL.test(value.trim()) ? undefined : message;

export const minLength = (length, message = `Use at least ${length} characters`) => (value) =>
    isBlank(value) || value.trim().length >= length ? undefined : message;

export const maxLength = (length, message = `Use at most ${length} characters`) => (value) =>
    isBlank(value) || value.length <= length ? undefined : message;

export const matches = (pattern, message) => (value) =>
    isBlank(value) || pattern.test(value.trim()) ? undefined : message;

export const equalsValue = (expected, message) => (value) =>
    isBlank(value) || value.trim() === expected ? undefined : message;

/** Optional link that must be an absolute https:// URL (no javascript:, data:, http:). */
export const httpsUrl = (message = "Enter a full https:// link") => (value) => {
    if (isBlank(value)) return undefined;
    try {
        return new URL(value.trim()).protocol === "https:" ? undefined : message;
    } catch {
        return message;
    }
};

/** Run several rules in order; the first message wins. */
export const all = (...rules) => (value, allValues) => {
    for (const rule of rules) {
        const message = rule(value, allValues);
        if (message) return message;
    }
    return undefined;
};
