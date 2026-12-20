export const DEFAULT_SITE_DOMAIN = 'sterlingwealthbroker.com';

const LEGACY_SITE_DOMAINS = ['sterlingwealthbroker.com', 'sterlingwealth.broker'];

/**
 * Normalizes a user-entered domain name by stripping protocols, www., paths,
 * query strings, leading "@", ports, and whitespace.
 */
export function normalizeDomain(input?: string | null): string {
  const raw = (input || '').trim().toLowerCase();
  if (!raw) return DEFAULT_SITE_DOMAIN;

  const stripped = raw
    .replace(/^https?:\/\//i, '')
    .replace(/^mailto:/i, '')
    .replace(/^@+/, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./i, '')
    .replace(/\.+$/, '')
    .trim();

  return stripped || DEFAULT_SITE_DOMAIN;
}

/**
 * Basic validation for a domain hostname (e.g. "example.com", "sub.example.co.uk").
 */
export function isValidDomain(input?: string | null): boolean {
  const raw = (input || '').trim();
  if (!raw) return false;
  const cleaned = raw
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/^@+/, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./i, '')
    .replace(/\.+$/, '')
    .trim();

  if (!cleaned || cleaned.length > 253) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(cleaned);
}

/**
 * Replaces the domain portion of an email address if its current domain matches
 * the previous site domain or legacy default domains. External domains (such as
 * "@accountant.com") are left untouched.
 */
export function replaceDomainInEmail(
  email: string | undefined | null,
  newDomain: string,
  previousDomains: string[] = []
): string {
  const trimmed = (email || '').trim();
  if (!trimmed || !trimmed.includes('@')) return trimmed;

  const targetDomain = normalizeDomain(newDomain);
  const atIndex = trimmed.lastIndexOf('@');
  const localPart = trimmed.slice(0, atIndex).trim();
  const currentDomain = trimmed.slice(atIndex + 1).trim().toLowerCase();

  if (!localPart || !currentDomain) return trimmed;

  const replaceSet = new Set(
    [...LEGACY_SITE_DOMAINS, ...previousDomains.map((d) => normalizeDomain(d))].map((d) =>
      d.toLowerCase()
    )
  );

  if (replaceSet.has(currentDomain)) {
    return `${localPart}@${targetDomain}`;
  }
  return trimmed;
}

/**
 * Ensures an email field has a valid domain without overwriting custom domains
 * explicitly entered by the administrator.
 */
export function ensureEmailValue(
  email: string | undefined | null,
  fallbackUser: string,
  activeDomain?: string | null
): string {
  const domain = normalizeDomain(activeDomain);
  const trimmed = (email || '').trim();
  if (!trimmed) return `${fallbackUser}@${domain}`;
  if (!trimmed.includes('@')) {
    return `${trimmed}@${domain}`;
  }
  const atIndex = trimmed.lastIndexOf('@');
  const localPart = trimmed.slice(0, atIndex).trim() || fallbackUser;
  const domainPart = trimmed.slice(atIndex + 1).trim().replace(/^@+/, '');
  if (!domainPart) return `${localPart}@${domain}`;
  return `${localPart}@${domainPart}`;
}

/**
 * Returns the given email if populated, otherwise builds `<fallbackUser>@<activeDomain>`.
 */
export function getDomainEmail(
  email: string | undefined | null,
  fallbackUser: string,
  activeDomain?: string | null
): string {
  const trimmed = (email || '').trim();
  if (trimmed) return trimmed;
  return `${fallbackUser}@${normalizeDomain(activeDomain)}`;
}
