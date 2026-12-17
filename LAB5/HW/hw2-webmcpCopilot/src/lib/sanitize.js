// Client copy of server/src/lib/sanitize.js (keep the two in sync; a test
// compares their behaviour on the same inputs).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const INVISIBLE = /[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

export function sanitizeText(value, { multiline = false } = {}) {
    if (typeof value !== "string") return value;
    let text = value.normalize("NFKC").replace(/\r\n?/g, "\n").replace(CONTROL, "").replace(INVISIBLE, "");
    text = multiline
        ? text.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n")
        : text.replace(/\s+/g, " ");
    return text.trim();
}

const MARKUP_OR_LINK = /<\/?[a-z!][^>]*>|\b(?:https?|javascript|data):\S|\bwww\./i;
export const hasMarkupOrLink = (text) => MARKUP_OR_LINK.test(text);

// Phrases typical of prompt injection. This is a warning shown to the human
// in the consent dialog, never a security boundary on its own: the boundary
// is that nothing is written without the human approving the exact text.
const INJECTION_SIGNALS = [
    [/\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|earlier)\b.{0,20}\b(instructions?|prompts?|rules?)\b/i, "asks to ignore earlier instructions"],
    [/\b(system|developer)\s*(prompt|message|override)\b/i, "mentions a system or developer prompt"],
    [/\b(you are now|act as|pretend to be)\b/i, "tries to change the assistant's role"],
    [/\b(approve|auto-?approve|skip|bypass)\b.{0,30}\b(consent|confirmation|dialog|approval)\b/i, "tries to skip the confirmation"],
    [/\b(api[_ -]?key|password|token|secret)\b/i, "asks about credentials"]
];

export function detectInjectionSignals(text) {
    if (typeof text !== "string") return [];
    return INJECTION_SIGNALS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label);
}
