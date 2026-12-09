'use client';
import { useCallback } from 'react';
import { useWorkspace } from '../Workspace';
import type { Tender } from '@/lib/types';

type ArrKey = 'compliance' | 'tasks' | 'questions';

/** Editing helpers for one tender. */
export function useTender(id: string) {
  const ws = useWorkspace();
  const t = ws.tenders[id] as Tender | undefined;

  const save = useCallback((patch: Partial<Tender>, delay?: number) => ws.saveTender(id, patch, delay), [ws, id]);

  /** Returns a copy of an array field with one item's key changed. */
  const arrSet = useCallback(
    <K extends ArrKey>(arr: K, i: number, key: string, value: unknown): Tender[K] => {
      const list = ((ws.tenders[id]?.[arr] as unknown[]) || []).map((x) => ({ ...(x as object) })) as Record<string, unknown>[];
      list[i] = { ...list[i], [key]: value };
      return list as unknown as Tender[K];
    },
    [ws.tenders, id],
  );

  const setItem = useCallback(
    (arr: ArrKey, i: number, key: string, value: unknown, delay?: number) => save({ [arr]: arrSet(arr, i, key, value) } as Partial<Tender>, delay),
    [save, arrSet],
  );

  const removeItem = useCallback(
    (arr: ArrKey, i: number) => save({ [arr]: ((t?.[arr] as unknown[]) || []).filter((_, k) => k !== i) } as Partial<Tender>, 300),
    [save, t],
  );

  return { t, save, arrSet, setItem, removeItem, ws };
}
