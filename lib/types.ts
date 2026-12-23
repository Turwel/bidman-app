export type Stage = 'new' | 'qualify' | 'bid' | 'submitted' | 'won' | 'lost' | 'nobid';
export type CompStatus = 'todo' | 'ok' | 'flag' | 'na';
export type QStatus = 'notstarted' | 'drafting' | 'review' | 'final';

/** Whether a requirement is met in the written answers: from the coverage check. */
export type CoverStatus = 'covered' | 'partial' | 'missing' | 'unwritten' | 'document';
/** manual: linked to its question by hand, so later checks keep that question. */
export interface Cover { status: CoverStatus; q: string; note: string; at: string; manual?: boolean }

export interface ComplianceItem {
  id: string;
  req: string;
  section: string;
  type: string;
  owner: string;
  evidence: string;
  status: CompStatus;
  cover?: Cover;
  /** The document it was read from (see docKey), so the same document is not read twice. */
  src?: string;
}

export interface Task {
  id: string;
  name: string;
  owner: string;
  start: string;
  end: string;
  done: boolean;
}

export interface Review {
  score?: number | '';
  strengths?: string[];
  gaps?: string[];
}

export interface Question {
  id: string;
  /** The document it was read from (see docKey). */
  src?: string;
  title: string;
  weight: number | '';
  limit: number | '';
  status: QStatus;
  criteria: string;
  themes: string;
  facts: string;
  evidence: string[];
  /** Evidence ticked by hand: kept on a new draft even when it is another department's. */
  picked?: string[];
  answer: string;
  review: Review;
  /** The buyer's score after the result, out of buyer_max, and their comment. */
  buyer_score?: number | '';
  buyer_max?: number | '';
  buyer_comment?: string;
}

/** One thing to do or return for the submission, read from the tender documents. */
export interface SubmitItem {
  id: string;
  group: string;
  item: string;
  detail: string;
  source: string;
  done: boolean;
}

/** Something learned from a debrief: what scored well or lost marks. */
export interface Lesson {
  id: string;
  topic: string;
  kind: 'strength' | 'weakness';
  text: string;
  /** Title of the question it came from, if any. */
  question: string;
  /** Retired lessons stay on record but are no longer used in drafts. */
  status: 'active' | 'retired';
  created_on: string;
}

export interface Debrief {
  winner_quality?: string;
  winner_price?: string;
  /** Name of the debrief document read by AI. */
  source?: string;
  lessons?: Lesson[];
}

export type ClarStatus = 'draft' | 'asked' | 'answered';

/** A question raised with the buyer, or published by the buyer, and its official answer. */
export interface Clarification {
  id: string;
  question: string;
  answer: string;
  status: ClarStatus;
  /** Buyer's reference number, if any. */
  ref: string;
  asked_on: string;
  answered_on: string;
  /** Ids of the quality questions this affects. Empty means it applies to the whole tender. */
  links: string[];
  /** Where it came from: written by us, suggested by AI or read from the buyer's log. */
  source: string;
}

/** What the main contractor's portal says about a subcontract package. */
export interface PackageInfo {
  contractor?: string;
  end_client?: string;
  number?: string;
  title?: string;
  project?: string;
  type?: string;
  released?: string;
  fixed_until?: string;
  instructions?: string;
  portal_text?: string;
}

/** in: part of this package. out: another trade's work. check: unclear, decide or ask. */
export type PriceScope = 'in' | 'out' | 'check';
export interface PriceItem {
  id: string;
  file: string;
  section: string;
  code: string;
  desc: string;
  unit: string;
  scope: PriceScope;
  reason: string;
  /** Unit rate in pounds, entered by the bid manager or the client. Never set by AI. */
  rate: number | null;
  note: string;
}

export interface Risk {
  id: string;
  level: 'high' | 'medium' | 'low';
  topic: string;
  detail: string;
  /** What to do: allow for it in the price, qualify the quote, or ask. */
  action: string;
  quote: string;
  source: string;
  /** The quote was found word for word in the document. */
  checked: boolean;
}

/** us: included in our price. contractor: provided by the main contractor (an attendance). */
export interface Provision { id: string; item: string; by: 'us' | 'contractor'; source: string }

/** A line of known length on a picture: how many of its pixels make a metre. */
export interface Scale {
  pxPerM: number;
  /** The line drawn by hand and its length. Empty when AI set the scale. */
  pts: [number, number][];
  metres: number;
  ai?: boolean;
  /** How AI found it: a stated ratio on a PDF, a printed bar or dimension, or things of known size. */
  source?: 'ratio' | 'printed' | 'objects';
  /** How far a length may be out, in percent. */
  margin?: number;
  warn?: string;
  refs?: ScaleRef[];
}
export interface ScaleRef { type: 'ratio' | 'bar' | 'dimension' | 'object'; what: string; metres: number; pxPerM: number }
export type MarkKind = 'line' | 'area' | 'count';
/** A length, area or count drawn on a picture, in the picture's own pixels. `file` is the file id, with #page for a PDF. */
export interface Mark {
  id: string;
  file: string;
  kind: MarkKind;
  pts: [number, number][];
  label: string;
  /** Multiplies the measured figure, such as 2 for both sides of a hedge or a depth in metres for a volume. */
  factor: number;
  color: string;
  /** The pricing item this measures, for a package. */
  item?: string;
  /** Parts cut out of an area, such as a lawn inside a planted border. */
  holes?: [number, number][][];
  /** Drawn by AI and not approved yet: left out of totals and pricing. */
  ai?: boolean;
  note?: string;
}
export interface Takeoff {
  scales?: Record<string, Scale>;
  marks?: Mark[];
  /** What AI said about each picture it has read. */
  reads?: Record<string, { at: string; kind: string; note: string }>;
}

export interface Commercial { risks?: Risk[]; split?: Provision[]; read_at?: string }

export interface Tender {
  id: string;
  /** 'package' for a subcontract package from a main contractor; a public tender otherwise. */
  kind?: 'tender' | 'package';
  package?: PackageInfo;
  pricing?: PriceItem[];
  commercial?: Commercial;
  takeoff?: Takeoff;
  client_id: string | null;
  /** Which of the company's departments the work is for (lib/departments.ts). Decides the library items AI uses. */
  departments?: string[];
  title: string;
  buyer: string;
  value: number;
  deadline: string | null;
  deadline_time: string;
  portal: string;
  procedure: string;
  weighting: string;
  contract_length: string;
  notes: string;
  stage: Stage;
  score: Record<string, number>;
  decision: '' | 'bid' | 'nobid';
  decision_note: string;
  ai_advice: string;
  compliance: ComplianceItem[];
  tasks: Task[];
  questions: Question[];
  checks: Record<string, boolean>;
  submission_list?: SubmitItem[];
  clarifications?: Clarification[];
  clarify_by?: string | null;
  result: '' | 'won' | 'lost';
  feedback: string;
  lessons: string;
  debrief?: Debrief;
  quality_score: string;
  price_score: string;
  submitted_at: string;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  name: string;
  contact_name: string;
  contact_email: string;
  /** Opportunity profile, used to match Groundlark notices. */
  sectors?: string[];
  keywords?: string;
  exclude?: string;
  regions?: string;
  min_value?: number;
  max_value?: number;
  dismissed?: string[];
  created_at: string;
}

export type LibraryType = 'answer' | 'case study' | 'policy' | 'CV' | 'stat' | 'certificate';
/** draft: check before reuse. approved: the current master version. archived: kept for reference only. */
export type LibraryStatus = 'draft' | 'approved' | 'archived';

export interface LibraryItem {
  id: string;
  title: string;
  type: LibraryType;
  tags: string;
  /** The departments it is about. Empty: true for the whole company. */
  departments?: string[];
  body: string;
  /** Name of the document the item was split from, if any. */
  source?: string;
  /** Expiry or renewal date for certificates, insurance and registrations (YYYY-MM-DD). */
  expires_on?: string | null;
  /** When the content was last checked as still true. */
  reviewed_at?: string | null;
  /** Missing on rows read before migration 0011: treat as approved. */
  status?: LibraryStatus;
  /** What to check before approving, from the import check or when saved from a tender. */
  review_note?: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  role: 'admin' | 'client';
  client_id: string | null;
}

/** Trimmed tender returned to client portal users by client_tender_reports(). */
export interface ClientReport {
  id: string;
  title: string;
  buyer: string;
  deadline: string | null;
  deadline_time: string;
  stage: Stage;
  decision: string;
  compliance: { req: string; status: CompStatus; evidence: string }[];
  tasks: { name: string; owner: string; end: string; done: boolean }[];
  questions: { title: string; weight: number | ''; status: QStatus; score: number | '' | null }[];
  updated_at: string;
}
