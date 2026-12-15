'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { deleteAllFiles } from '@/lib/tenderFiles';
import type { Client, LibraryItem, Tender } from '@/lib/types';

type Patch = Partial<Tender>;

interface WorkspaceValue {
  tenders: Record<string, Tender>;
  clients: Record<string, Client>;
  library: Record<string, LibraryItem>;
  loaded: boolean;
  sync: string;
  toast: (msg: string) => void;
  saveTender: (id: string, patch: Patch, delay?: number) => void;
  /** Saves any waiting edits to this tender now and resolves once they are stored. */
  whenSaved: (id: string) => Promise<void>;
  createTender: (data: Partial<Tender>) => Promise<string | null>;
  deleteTender: (id: string) => Promise<void>;
  saveLibrary: (item: Partial<LibraryItem> & { id?: string }) => Promise<void>;
  deleteLibrary: (id: string) => Promise<void>;
  saveClient: (c: Partial<Client> & { id?: string }) => Promise<string | null>;
  deleteClient: (id: string) => Promise<void>;
  clientName: (id: string | null) => string;
}

const Ctx = createContext<WorkspaceValue | null>(null);

export function useWorkspace() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return v;
}

const byId = <T extends { id: string }>(rows: T[] | null) => Object.fromEntries((rows || []).map((r) => [r.id, r]));

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const sb = supabaseBrowser();
  const [tenders, setTenders] = useState<Record<string, Tender>>({});
  const [clients, setClients] = useState<Record<string, Client>>({});
  const [library, setLibrary] = useState<Record<string, LibraryItem>>({});
  const [loaded, setLoaded] = useState(false);
  const [sync, setSync] = useState('Loading…');
  const [toastMsg, setToastMsg] = useState('');

  // Debounced, per-tender write queue so typing does not send a request per keystroke.
  const pending = useRef<Record<string, Patch>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const writing = useRef<Record<string, boolean>>({});

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2600);
  }, []);

  useEffect(() => {
    (async () => {
      const [t, c, l] = await Promise.all([
        sb.from('tenders').select('*').order('deadline', { ascending: true, nullsFirst: false }),
        sb.from('clients').select('*').order('name'),
        sb.from('library_items').select('*').order('updated_at', { ascending: false }),
      ]);
      if (t.error) setSync('Could not load tenders: ' + t.error.message);
      else setSync('All changes saved');
      setTenders(byId(t.data as Tender[]));
      setClients(byId(c.data as Client[]));
      setLibrary(byId(l.data as LibraryItem[]));
      setLoaded(true);
    })();
  }, [sb]);

  const flush = useCallback(
    async (id: string) => {
      if (writing.current[id]) {
        timers.current[id] = setTimeout(() => flush(id), 300);
        return;
      }
      const patch = pending.current[id];
      if (!patch) return;
      delete pending.current[id];
      writing.current[id] = true;
      const { error } = await sb.from('tenders').update(patch).eq('id', id);
      writing.current[id] = false;
      if (error) {
        pending.current[id] = { ...patch, ...pending.current[id] };
        setSync('Save failed, retrying… (' + error.message + ')');
        timers.current[id] = setTimeout(() => flush(id), 2000);
        return;
      }
      setSync(Object.keys(pending.current).length ? 'Saving…' : 'All changes saved');
      if (pending.current[id]) flush(id);
    },
    [sb],
  );

  const saveTender = useCallback(
    (id: string, patch: Patch, delay = 700) => {
      setTenders((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], ...patch } } : prev));
      pending.current[id] = { ...pending.current[id], ...patch };
      clearTimeout(timers.current[id]);
      timers.current[id] = setTimeout(() => flush(id), delay);
      setSync('Saving…');
    },
    [flush],
  );

  const whenSaved = useCallback(
    async (id: string) => {
      for (let i = 0; i < 150; i++) {
        if (pending.current[id] && !writing.current[id]) { clearTimeout(timers.current[id]); await flush(id); }
        if (!pending.current[id] && !writing.current[id]) return;
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error('The tender could not be saved. Check your connection.');
    },
    [flush],
  );

  // Save anything waiting before the tab closes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) {
        Object.keys(pending.current).forEach((id) => flush(id));
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [flush]);

  const createTender = useCallback(
    async (data: Partial<Tender>) => {
      const { data: row, error } = await sb.from('tenders').insert(data).select('*').single();
      if (error || !row) {
        toast('Could not create tender: ' + (error?.message || 'error'));
        return null;
      }
      setTenders((p) => ({ ...p, [row.id]: row as Tender }));
      return row.id as string;
    },
    [sb, toast],
  );

  const deleteTender = useCallback(
    async (id: string) => {
      clearTimeout(timers.current[id]);
      delete pending.current[id];
      await deleteAllFiles(id).catch(() => undefined);
      const { error } = await sb.from('tenders').delete().eq('id', id);
      if (error) return toast('Delete failed: ' + error.message);
      setTenders((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
    },
    [sb, toast],
  );

  const saveLibrary = useCallback(
    async (item: Partial<LibraryItem> & { id?: string }) => {
      const { id, updated_at: _u, source, ...rest } = item;
      const body = { ...(source ? { ...rest, source } : rest), reviewed_at: new Date().toISOString() };
      const q = id ? sb.from('library_items').update(body).eq('id', id) : sb.from('library_items').insert(body);
      const { data, error } = await q.select('*').single();
      if (error || !data) return toast('Library save failed: ' + (error?.message || 'error'));
      setLibrary((p) => ({ ...p, [data.id]: data as LibraryItem }));
    },
    [sb, toast],
  );

  const deleteLibrary = useCallback(
    async (id: string) => {
      const { error } = await sb.from('library_items').delete().eq('id', id);
      if (error) return toast('Delete failed: ' + error.message);
      setLibrary((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
    },
    [sb, toast],
  );

  const saveClient = useCallback(
    async (c: Partial<Client> & { id?: string }) => {
      const { id, created_at: _c, ...body } = c;
      const q = id ? sb.from('clients').update(body).eq('id', id) : sb.from('clients').insert(body);
      const { data, error } = await q.select('*').single();
      if (error || !data) {
        toast('Client save failed: ' + (error?.message || 'error'));
        return null;
      }
      setClients((p) => ({ ...p, [data.id]: data as Client }));
      return data.id as string;
    },
    [sb, toast],
  );

  const deleteClient = useCallback(
    async (id: string) => {
      const { error } = await sb.from('clients').delete().eq('id', id);
      if (error) return toast('Delete failed: ' + error.message);
      setClients((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
      setTenders((p) => Object.fromEntries(Object.entries(p).map(([k, t]) => [k, t.client_id === id ? { ...t, client_id: null } : t])));
    },
    [sb, toast],
  );

  const clientName = useCallback((id: string | null) => (id && clients[id]?.name) || '', [clients]);

  return (
    <Ctx.Provider
      value={{ tenders, clients, library, loaded, sync, toast, saveTender, whenSaved, createTender, deleteTender, saveLibrary, deleteLibrary, saveClient, deleteClient, clientName }}
    >
      {children}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  );
}
