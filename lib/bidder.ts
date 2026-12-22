/**
 * The company every bid is written for. The library holds only this company's content, so answers and
 * Word exports use it whichever client the tender is linked to. Replace this with a per-client setting
 * when bids for other companies start (the library then needs splitting by client too).
 */
export const BIDDER = { name: 'Turney Landscapes', logo: '/turney-logo.jpg', logoWidth: 1063, logoHeight: 248 };

const NAME_GAP = /\[(?:insert\s+)?(?:the\s+|our\s+|your\s+)?(?:(?:bidding|contracting|tendering)\s+)?(?:(?:company|bidder|tenderer)(?:['’]s)?\s+name|name\s+of\s+(?:the\s+|our\s+)?(?:company|bidder|tenderer)|(?:bidding|contracting|tendering)\s+company|our\s+company|company|bidder|tenderer)\]/gi;
/** Words that show the missing name belongs to somebody else. */
const OTHER = /sub-?\s?contract|customer|client|insurer|insurance|manufacturer|referee|hire|consortium|partner|parent/i;

/** Writes the company's name where an answer still has a placeholder for it, except where the line is about another firm. */
export const fillCompany = (text?: string | null) =>
  String(text || '').split('\n').map((line) =>
    line.replace(NAME_GAP, (m, at: number) => (OTHER.test(line.slice(0, at)) ? m : BIDDER.name))).join('\n');
