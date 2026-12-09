import type { Stage, QStatus, LibraryType } from './types';

export const STAGES: [Stage, string][] = [
  ['new', 'New'], ['qualify', 'Qualifying'], ['bid', 'Bidding'], ['submitted', 'Submitted'],
  ['won', 'Won'], ['lost', 'Lost'], ['nobid', 'No-bid'],
];
export const STAGE_NAME: Record<string, string> = Object.fromEntries(STAGES);

export const BOARD_COLUMNS: [string, string][] = [
  ['new', 'New'], ['qualify', 'Qualifying'], ['bid', 'Bidding'], ['submitted', 'Submitted'], ['closed', 'Closed'],
];

export const CRITERIA: [string, string, string][] = [
  ['fit', 'Fit with services', 'Does the scope match what the client does well?'],
  ['capacity', 'Capacity to deliver', 'People, kit and time available'],
  ['evidence', 'Evidence and case studies', 'Similar contracts we can prove'],
  ['compliance', 'Compliance', 'All pass/fail items held or achievable'],
  ['relationship', 'Buyer relationship', 'Known buyer, engagement attended'],
  ['commercial', 'Commercial value', 'Margin, risk and contract terms'],
];

export const STANDARD_CHECKLIST: [string, string, string][] = [
  ['Central Digital Platform registration and unique ID', 'PSQ', 'Pass/fail'],
  ['Financial standing / economic threshold', 'PSQ', 'Pass/fail'],
  ['SSIP accreditation (CHAS, SafeContractor or similar)', 'PSQ', 'Pass/fail'],
  ['ISO 9001 quality management', 'PSQ', 'Pass/fail'],
  ['ISO 14001 environmental management', 'PSQ', 'Scored'],
  ['ISO 45001 health and safety', 'PSQ', 'Scored'],
  ["Employer's liability insurance", 'PSQ', 'Pass/fail'],
  ['Public liability insurance', 'PSQ', 'Pass/fail'],
  ['Professional indemnity insurance', 'PSQ', 'Pass/fail'],
  ['Cyber Essentials / Plus', 'PSQ', 'Pass/fail'],
  ['Modern Slavery statement', 'Declarations', 'Declaration'],
  ['Conflict of interest and exclusion declarations', 'Declarations', 'Declaration'],
  ['Form of Tender signed', 'Mandatory forms', 'Pass/fail'],
  ['Pricing schedule completed in buyer format', 'Commercial', 'Pass/fail'],
  ['Word limits, file formats and naming rules', 'Instructions', 'Pass/fail'],
];

export const FINAL_CHECKS = [
  'All quality answers uploaded',
  'Pricing schedule complete and checked',
  'Compliance items all evidenced',
  'Forms signed and attached',
  'Final proofread complete',
  'Clarification responses reviewed',
  'Submitted at least 48 hours early',
];

export const Q_STATUS: [QStatus, string][] = [
  ['notstarted', 'Not started'], ['drafting', 'Drafting'], ['review', 'In review'], ['final', 'Final'],
];
export const Q_STATUS_NAME: Record<string, string> = Object.fromEntries(Q_STATUS);

export const COMP_TYPES = ['Pass/fail', 'Scored', 'Declaration', 'Information'];
export const LIBRARY_TYPES: LibraryType[] = ['answer', 'case study', 'policy', 'CV', 'stat', 'certificate'];
