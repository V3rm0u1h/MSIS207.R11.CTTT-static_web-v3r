// Input sanitization for text that may come from an AI agent or a chat
// stream. Removes characters used to hide or reorder instructions (bidi
// overrides, zero-width and control characters), normalises compatibility
// forms (NFKC: full-width letters, ligatures) and collapses whitespace.
// The client has an identical copy (src/lib/sanitize.js).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const INVISIBLE = /[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

function sanitizeText(value, { multiline = false } = {}) {
  if (typeof value !== 'string') return value;
  let text = value.normalize('NFKC').replace(/\r\n?/g, '\n').replace(CONTROL, '').replace(INVISIBLE, '');
  text = multiline
    ? text.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n')
    : text.replace(/\s+/g, ' ');
  return text.trim();
}

// Markup or links are never needed in an appeal summary or a chat line; they
// are the usual carriers of injected payloads, so they are refused outright.
const MARKUP_OR_LINK = /<\/?[a-z!][^>]*>|\b(?:https?|javascript|data):\S|\bwww\./i;
const hasMarkupOrLink = (text) => MARKUP_OR_LINK.test(text);

module.exports = { sanitizeText, hasMarkupOrLink };
