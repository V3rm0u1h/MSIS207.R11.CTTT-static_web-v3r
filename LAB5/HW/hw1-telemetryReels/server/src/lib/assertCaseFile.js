// Rule 2 (strict typeguards): the case file is validated once at load time,
// so a malformed edit fails fast instead of reaching the API response.
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function assertText(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function assertSource(source, name) {
  if (source === null || typeof source !== 'object') throw new TypeError(`${name} must be an object`);
  assertText(source.label, `${name}.label`);
  let url;
  try {
    url = new URL(source.url);
  } catch {
    throw new TypeError(`${name}.url must be a URL`);
  }
  if (url.protocol !== 'https:') throw new TypeError(`${name}.url must use https`);
}

function assertCaseFile(file) {
  if (file === null || typeof file !== 'object') throw new TypeError('case file must be an object');
  assertText(file.caseId, 'caseId');
  assertText(file.event, 'event');
  if (!ISO_DAY.test(file.banDate)) throw new TypeError('banDate must be YYYY-MM-DD');
  if (!Array.isArray(file.timeline) || file.timeline.length === 0) {
    throw new TypeError('timeline must be a non-empty array');
  }
  const ids = new Set();
  let previous = '';
  file.timeline.forEach((entry, i) => {
    const name = `timeline[${i}]`;
    assertText(entry?.id, `${name}.id`);
    if (ids.has(entry.id)) throw new TypeError(`${name}.id is duplicated`);
    ids.add(entry.id);
    if (!ISO_DAY.test(entry.date) || Number.isNaN(Date.parse(entry.date))) {
      throw new TypeError(`${name}.date must be YYYY-MM-DD`);
    }
    if (entry.date < previous) throw new TypeError(`${name} is out of chronological order`);
    previous = entry.date;
    assertText(entry.title, `${name}.title`);
    assertText(entry.summary, `${name}.summary`);
    if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
      throw new TypeError(`${name} needs at least one source`);
    }
    entry.sources.forEach((s, j) => assertSource(s, `${name}.sources[${j}]`));
  });
  if (!file.timeline.some((entry) => entry.date === file.banDate)) {
    throw new TypeError('banDate must appear in the timeline');
  }
  return file;
}

module.exports = { assertCaseFile };
