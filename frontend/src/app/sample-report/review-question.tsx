'use client';

import { useState } from 'react';
import styles from './report.module.css';

export default function ReviewQuestion({ question }: { question: string }) {
  const [status, setStatus] = useState('');

  async function copyQuestion() {
    try {
      await navigator.clipboard.writeText(question);
      setStatus('Question copied.');
    } catch {
      setStatus('Select the question above to copy it manually.');
    }
  }

  return (
    <>
      <p>{question}</p>
      <button type="button" className="btn-secondary" onClick={copyQuestion}>
        Copy question
      </button>
      <p className={styles.copyStatus} role="status">
        {status}
      </p>
    </>
  );
}
