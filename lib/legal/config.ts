export type LegalConfig = {
  version: string;
  effectiveDate: string;
  controller: string;
  location: string;
  contactEmail: string;
  phone: string;
  dataRegions: string;
};

/**
 * The legal texts are drafts until a professional reviews them. Nothing about them is shown, and
 * nobody is asked to accept them, until every variable has a value.
 */
export function getLegalConfig(env: Record<string, string | undefined> = process.env): LegalConfig | null {
  const version = env.LEGAL_VERSION?.trim();
  const effectiveDate = env.LEGAL_EFFECTIVE_DATE?.trim();
  const controller = env.LEGAL_CONTROLLER?.trim();
  const location = env.LEGAL_LOCATION?.trim();
  const contactEmail = env.LEGAL_CONTACT_EMAIL?.trim();
  const phone = env.LEGAL_PHONE?.trim();
  const dataRegions = env.LEGAL_DATA_REGIONS?.trim();
  if (!version || version.length > 40 || !controller || !location || !contactEmail || !phone || !dataRegions) return null;
  if (!effectiveDate || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) || Number.isNaN(Date.parse(effectiveDate))) return null;
  return { version, effectiveDate, controller, location, contactEmail, phone, dataRegions };
}
