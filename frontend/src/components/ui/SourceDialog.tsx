'use client';

import { useEffect, useRef } from 'react';

type Citation = { title: string; text: string; section?: string; page?: number; excerpt?: boolean };

export default function SourceDialog({
  citation,
  onClose,
}: {
  citation: Citation;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog ref={dialog} className="source-dialog" aria-labelledby="source-title" onClose={onClose}>
      <h2 id="source-title">{citation.title}</h2>
      <p>
        {citation.section && <>Section reference: {citation.section}. </>}
        {citation.page ? `Unverified page reference: ${citation.page}.` : 'Page location unavailable.'}
      </p>
      {citation.excerpt ? (
        <>
          <p>Reported excerpt. Check it against the original file.</p>
          <blockquote>{citation.text}</blockquote>
        </>
      ) : (
        <>
          <p>Report finding. An original excerpt is unavailable.</p>
          <p>{citation.text}</p>
        </>
      )}
      <form method="dialog">
        <button className="btn-secondary">Close</button>
      </form>
    </dialog>
  );
}
