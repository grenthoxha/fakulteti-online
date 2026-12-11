const ASK_NAME_LOOKUP_ENDPOINT = 'https://fakulteti-ask-name-check.personalebuds.chatgpt.site/api/ask-name';
const askGivenNameCache = new Map();
// ASK checks only the given name. The surname is a free-text registration field.
const getAskStudentNameError = (firstName, lastName) => {
  if (!isValidStudentNamePart(firstName)) return 'Shkruaj emrin me shkronja.';
  const surname = normalizeStudentName(lastName);
  if (!surname) return 'Shkruaj mbiemrin.';
  if (surname.length > 80) return 'Mbiemri mund të ketë deri në 80 karaktere.';
  return '';
};
const lookupAskGivenName = async value => {
  const name = normalizeStudentName(value).normalize('NFC');
  const key = name.toLocaleLowerCase('sq');
  const saved = askGivenNameCache.get(key);
  if (saved && saved.expiresAt > Date.now()) return saved.result;
  try {
    const endpoint = new URL(ASK_NAME_LOOKUP_ENDPOINT);
    endpoint.searchParams.set('name', name);
    const response = await fetch(endpoint.href, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('ASK_UNAVAILABLE');
    const data = await response.json();
    if (data.source !== 'ASK' || !Number.isSafeInteger(data.total) || data.total < 0 || data.exists !== (data.total >= 1)
      || normalizeStudentName(data.name).normalize('NFC').toLocaleLowerCase('sq') !== key) throw new Error('ASK_UNAVAILABLE');
    const result = data.total >= 1 ? { ok: true } : { ok: false, code: 'not_found', error: 'Emri nuk u gjet te ASK. Kontrolloje shkrimin.' };
    if (askGivenNameCache.size >= 500) askGivenNameCache.delete(askGivenNameCache.keys().next().value);
    askGivenNameCache.set(key, { result, expiresAt: Date.now() + 900000 });
    return result;
  } catch {
    return { ok: false, code: 'unavailable', error: 'Kontrolli i emrit te ASK nuk u krye. Kontrollo lidhjen dhe provo përsëri.' };
  }
};
const validateAskStudentIdentity = async (firstName, lastName) => {
  const error = getAskStudentNameError(firstName, lastName);
  if (error) return { ok: false, error };
  return lookupAskGivenName(firstName);
};
const getStoredStudentIdentity = value => {
  const fullName = normalizeStudentName(value);
  try {
    const firstName = unitStorage.getItem('u_real_first_name') || '';
    const lastName = unitStorage.getItem('u_real_last_name') || '';
    if (firstName && lastName && normalizeStudentName(`${firstName} ${lastName}`) === fullName) return { firstName, lastName };
  } catch {}
  const parts = fullName.split(' ');
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') };
};
window.FakultetiStudentIdentity = Object.freeze({ validate: validateAskStudentIdentity, normalize: normalizeStudentName });
