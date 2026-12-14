/**
 * Details shown on the privacy notice and in the portal footer.
 * Replace every value in square brackets before inviting clients.
 */
export const COMPANY = {
  tradingName: 'BIDMAN',
  legalName: '[Legal name, such as Emrah Arsal trading as BIDMAN, or BIDMAN Ltd]',
  address: '[Registered or business address]',
  email: '[Contact email for privacy questions]',
  ico: '[ICO registration number]',
  dataRegion: '[Supabase project region, such as West EU (London) or Central EU (Frankfurt)]',
  updated: '14 December 2026',
};

/** True while any detail above is still a placeholder. */
export const companyIncomplete = Object.values(COMPANY).some((v) => v.startsWith('['));
