/** A second line of defence: the model is asked to leave these out, and this checks that it did. */
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;
/** A bare address such as site.com/me. Lower-case endings only, so that "ASP.NET" is left alone. */
const DOMAIN = /\b(?:[A-Za-z0-9-]+\.)+(?:com|org|net|io|dev|me|co|app|ai|in|uk)\b(?:\/[^\s<>()]*)?/g;
/** Runs of digits with the punctuation phone and ID numbers use. */
const NUMBER = /\+?\(?\d[\d ().\-]{7,}\d/g;
const YEAR = /^(?:19|20)\d\d$/;

function isPhoneOrId(match: string): boolean {
  if (match.replace(/\D/g, '').length < 9) return false;
  // "2015 - 2019 2020" or "06.2015 - 08.2019" are dates, not phone numbers.
  const parts = match.split(/\D+/).filter(Boolean);
  return !parts.every((p) => YEAR.test(p) || (p.length <= 2 && Number(p) <= 31)) || !parts.some((p) => YEAR.test(p));
}

export const redact = (text: string): string =>
  text
    .replace(EMAIL, '[removed]')
    .replace(LINK, '[removed]')
    .replace(DOMAIN, '[removed]')
    .replace(NUMBER, (m) => (isPhoneOrId(m) ? '[removed]' : m));

export const hasContact = (text: string) => redact(text) !== text;

/** Attribute names for things that don't belong in a team profile. */
export const isProtected = (name: string) =>
  /\b(age|date of birth|birth ?date|birthday|nationality|citizenship|religion|marital|gender|sex|race|ethnicity|health|disability|visa|immigration|passport|address|phone|mobile|e-?mail|contact|photo|references?|salary|social security)\b/i.test(
    name,
  );
