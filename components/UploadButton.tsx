'use client';
import { useRef } from 'react';
import { ACCEPT } from '@/lib/tenderFiles';
import { Icon } from './Icon';

/** A button that opens the file picker for tender documents (PDF, Word, Excel, text). */
export function UploadButton({ label = 'Upload tender files', busy, onFiles }: { label?: string; busy?: boolean; onFiles: (files: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="btn s" onClick={() => ref.current?.click()} disabled={busy}>
        <Icon name="upload" size={15} />{busy ? 'Reading the files…' : label}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}
