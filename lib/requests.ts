'use client';
import { supabaseBrowser } from './supabase/client';
import { BUCKET, MAX_MB } from './tenderFiles';

export type RequestKind = 'evidence' | 'approval';
export type RequestStatus = 'open' | 'answered' | 'approved' | 'changes' | 'closed';
export type RequestFile = { name: string; path: string; size: number };

/** Something asked of the client in the portal: evidence to send, or an answer to approve. */
export interface ClientRequest {
  id: string;
  tender_id: string;
  kind: RequestKind;
  title: string;
  detail: string;
  due: string | null;
  question_id: string;
  shared_text: string;
  status: RequestStatus;
  response: string;
  files: RequestFile[];
  responded_at: string | null;
  reviewed: boolean;
  created_at: string;
}

export const STATUS_LABEL: Record<RequestStatus, [string, string]> = {
  open: ['Waiting for the client', ''],
  answered: ['Reply received', 'ok'],
  approved: ['Approved', 'ok'],
  changes: ['Changes requested', 'w'],
  closed: ['Closed', ''],
};

const MISSING = 'Client requests need the 0009_client_requests migration. Run it in the Supabase SQL Editor.';
const friendly = (msg: string) => (/client_requests|client_respond|does not exist|schema cache/i.test(msg) ? MISSING : msg);
const safe = (name: string) => name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '_').slice(-120);

export async function listRequests(tenderId: string): Promise<ClientRequest[]> {
  const { data, error } = await supabaseBrowser().from('client_requests').select('*').eq('tender_id', tenderId).order('created_at', { ascending: false });
  if (error) throw new Error(friendly(error.message));
  return (data as ClientRequest[]) || [];
}

/** Replies the admin has not looked at yet, across all tenders. */
export async function unreviewedReplies(): Promise<ClientRequest[]> {
  const { data, error } = await supabaseBrowser().from('client_requests').select('*').eq('reviewed', false).order('responded_at', { ascending: false }).limit(20);
  if (error) throw new Error(friendly(error.message));
  return (data as ClientRequest[]) || [];
}

export async function createRequest(r: Pick<ClientRequest, 'tender_id' | 'kind' | 'title'> & Partial<ClientRequest>): Promise<ClientRequest> {
  const { data, error } = await supabaseBrowser().from('client_requests').insert(r).select('*').single();
  if (error) throw new Error(friendly(error.message));
  return data as ClientRequest;
}

export async function updateRequest(id: string, patch: Partial<ClientRequest>): Promise<void> {
  const { error } = await supabaseBrowser().from('client_requests').update(patch).eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

/** Deletes the request and the files the client sent for it. */
export async function deleteRequest(r: ClientRequest): Promise<void> {
  const sb = supabaseBrowser();
  const paths = (r.files || []).map((f) => f.path);
  if (paths.length) {
    // Files already added to the tender documents stay.
    const { data } = await sb.from('tender_files').select('path').in('path', paths);
    const kept = new Set(((data as { path: string }[]) || []).map((x) => x.path));
    const gone = paths.filter((p) => !kept.has(p));
    if (gone.length) await sb.storage.from(BUCKET).remove(gone);
  }
  const { error } = await sb.from('client_requests').delete().eq('id', r.id);
  if (error) throw new Error(friendly(error.message));
}

/** Adds a file the client sent to the tender documents, so AI can read it. The file stays where it is. */
export async function addToDocuments(r: ClientRequest, f: RequestFile): Promise<'added' | 'already'> {
  const sb = supabaseBrowser();
  const { data } = await sb.from('tender_files').select('id').eq('path', f.path).maybeSingle();
  if (data) return 'already';
  const { error } = await sb.from('tender_files').insert({ tender_id: r.tender_id, name: f.name, path: f.path, size: f.size, mime: '' });
  if (error) throw new Error(error.message);
  return 'added';
}

/** Client side: uploads files into the request's own folder, then records the reply. */
export async function respond(r: ClientRequest, decision: 'answered' | 'approved' | 'changes', response: string, files: File[]): Promise<void> {
  const sb = supabaseBrowser();
  const sent: RequestFile[] = [];
  for (const f of files) {
    if (f.size > MAX_MB * 1024 * 1024) throw new Error(`${f.name} is larger than ${MAX_MB} MB`);
    const path = `client/${r.tender_id}/${r.id}/${Date.now()}-${safe(f.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (up.error) throw new Error(`${f.name} could not be uploaded: ${up.error.message}`);
    sent.push({ name: f.name, path, size: f.size });
  }
  const { error } = await sb.rpc('client_respond', { p_id: r.id, p_decision: decision, p_response: response, p_files: sent });
  if (error) throw new Error(friendly(error.message));
}
