/**
 * Public details about the service, shown on the landing page and the legal pages.
 * The support address comes from VITE_SUPPORT_EMAIL (set at build time, e.g. in Railway's
 * frontend variables). Without it, the Contact link and the "email us" lines are left out.
 */
export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || null;

/** When the privacy policy and terms were last changed. Update it whenever you edit them. */
export const LEGAL_UPDATED = '31 December 2026';
