import React from 'react';
import LegalDocumentView, { type LegalSection } from '../../components/verdant/LegalDocumentView';

export const metadata = {
  title: 'Terms and conditions | LegalEase-AI',
  description: 'Review automated findings against the original document.',
};

const EXISTING_TERMS_TEXT =
  'Review automated findings against the original document. This service provides educational information. Consult a qualified professional for legal advice. Only upload documents you have permission to process.';

const TERMS_SECTIONS: LegalSection[] = [
  {
    id: 'educational-purpose',
    heading: '1. Educational Information — Not Legal Advice',
    paragraphs: [
      'LegalEase AI provides educational and informational document-comprehension tools. It is not a law firm or an attorney and does not provide legal advice, legal representation, or legal conclusions.',
      'Consult a qualified legal professional for advice about your specific agreement or legal situation.',
    ],
  },
  {
    id: 'permitted-use',
    heading: '2. Permitted Use & User Responsibilities',
    paragraphs: [
      'Only upload documents that you own or have permission to process. Do not rely on automated output without checking the underlying source document.',
    ],
    bullets: [
      'Verify summaries, attention indicators, dates, obligations, and Q&A answers against the original document text.',
      'Do not treat the absence of flagged clauses or attention indicators as confirmation that a document is safe or legally favorable.',
    ],
  },
  {
    id: 'ai-limitations',
    heading: '3. Automated & AI Output Limitations',
    paragraphs: [
      'Automated document extraction, AI analysis (Google Cloud Vertex AI), and deterministic rule-based fallback outputs may miss context, omit formatting or exhibits outside extracted text, or contain inaccuracies.',
      'Where available, source citations and page locations are shown as reported from extracted text; unverified page numbers are labeled as unavailable.',
    ],
  },
  {
    id: 'scope-and-contact',
    heading: '4. Scope & Contact Information',
    paragraphs: [
      'No additional payment terms, subscription contracts, or governing-jurisdiction clauses are established by this page. No dedicated legal contact address is currently published in the application.',
    ],
  },
];

export default function TermsPage() {
  return (
    <LegalDocumentView
      title="Terms and conditions"
      subtitle="Educational scope, user responsibilities, and automated analysis limitations for LegalEase AI."
      verbatimLabel="EXISTING TERMS STATEMENT"
      verbatimText={EXISTING_TERMS_TEXT}
      noticeTitle="Educational use notice — not formally reviewed"
      noticeBody="These terms preserve the existing service provisions and reflect current application behavior. They have not been formally reviewed by legal counsel."
      sections={TERMS_SECTIONS}
      crossLinkHref="/privacy"
      crossLinkLabel="Privacy Policy"
    />
  );
}
