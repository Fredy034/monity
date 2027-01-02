export type LegalConfig = { version: string; controller: string; contactEmail: string; dataRegions: string };

/**
 * The legal texts are drafts until a professional reviews them. Nothing about them is shown, and
 * nobody is asked to accept them, until the four variables have a value.
 */
export function getLegalConfig(env: Record<string, string | undefined> = process.env): LegalConfig | null {
  const version = env.LEGAL_VERSION?.trim();
  const controller = env.LEGAL_CONTROLLER?.trim();
  const contactEmail = env.LEGAL_CONTACT_EMAIL?.trim();
  const dataRegions = env.LEGAL_DATA_REGIONS?.trim();
  if (!version || version.length > 40 || !controller || !contactEmail || !dataRegions) return null;
  return { version, controller, contactEmail, dataRegions };
}
