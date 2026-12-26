import React from 'react';
import LegalDocumentView, { type LegalSection } from '../../components/verdant/LegalDocumentView';

export const metadata = {
  title: 'Privacy policy | LegalEase-AI',
  description: 'Google sign-in identifies your account.',
};

const EXISTING_PRIVACY_TEXT =
  'Google sign-in identifies your account. Uploaded documents, extracted text and questions are processed to generate reports. You can delete uploaded documents from your library. Checklist progress is stored in this browser.';

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    id: 'account-authentication',
    heading: '1. Account & Authentication',
    paragraphs: [
      'LegalEase AI uses Google Sign-In through Firebase Authentication to identify your account and restrict access to your workspace routes and documents.',
    ],
  },
  {
    id: 'documents-and-processing',
    heading: '2. Uploaded Documents, Storage & Processing',
    paragraphs: [
      'When you upload a supported document (PDF, DOCX, or TXT up to 10 MB), the original file is processed temporarily in backend server memory to extract plain text and is immediately discarded — original binary files are not retained in default Spark-tier storage mode (`STORAGE_MODE=firestore_text_only`).',
      'Extracted text (up to 1 MiB UTF-8) is split into chunks and stored in Cloud Firestore encrypted at rest using AES-256-GCM under backend-only keys, alongside document metadata, analysis results, comparisons, and Q&A history. If optional Google Cloud Storage mode (`STORAGE_MODE=gcs`) is separately enabled by the operator, uploaded originals may instead be retained under a user-scoped bucket path.',
      'Your extracted text and submitted questions are processed to generate plain-language summaries, clause explanations, comparisons, and document-grounded Q&A responses.',
      'When no generative AI provider is enabled (the default `AI_PROVIDER=rule-based-fallback`), deterministic rule-based analysis runs on the backend without sending document text to an external AI model. When local loopback Ollama inference (`AI_PROVIDER=ollama`) is explicitly configured by a self-hosting operator, extracted text is processed only on the same loopback host (`127.0.0.1` / `localhost` / `[::1]`). Google Cloud Vertex AI remains inactive unless explicitly enabled with `AI_PROVIDER=vertex-ai`.',
    ],
    bullets: [
      'Document access and deletion endpoints verify Firebase authentication and user ownership.',
      'Encrypted extracted-text chunks cannot be read or written directly by browser clients.',
      'Because Firebase Authentication and Cloud Firestore are cloud-hosted services, LegalEase AI is NOT a fully offline application even when local inference or rule-based fallback is active.',
      'Rule-based fallback output is clearly labeled separately from generative AI responses.',
    ],
  },
  {
    id: 'deletion-and-limitations',
    heading: '3. Document Deletion & Account Deletion Limitations',
    paragraphs: [
      'You can delete individual uploaded documents and their associated analysis/Q&A records from your Document Library (/documents).',
      'Self-service full-account deletion is currently unavailable in Settings (/settings). Signing out ends your browser session without deleting stored documents.',
    ],
  },
  {
    id: 'browser-storage',
    heading: '4. Browser Storage (localStorage)',
    paragraphs: [
      'Interactive Next Steps checklist progress is stored locally in your browser using localStorage, scoped by your authenticated user ID and document ID.',
    ],
  },
  {
    id: 'third-party-services',
    heading: '5. Infrastructure Services & Contact',
    paragraphs: [
      'By default, LegalEase AI uses Firebase Authentication and Cloud Firestore (Spark-tier mode without Google Cloud Storage) together with built-in deterministic rule-based analysis. Local loopback Ollama inference runs only on the host running the backend when explicitly configured. Optional Google Cloud Storage and Google Cloud Vertex AI integrations remain inactive unless explicitly enabled by the deployment operator.',
      'No dedicated privacy contact email address is currently published in the application configuration.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <LegalDocumentView
      title="Privacy policy"
      subtitle="How LegalEase AI handles Google sign-in, uploaded documents, browser storage, and deletion controls."
      verbatimLabel="EXISTING PRIVACY STATEMENT"
      verbatimText={EXISTING_PRIVACY_TEXT}
      noticeTitle="Draft disclosure — not formal legal counsel"
      noticeBody="This page describes implemented application data handling alongside the existing privacy statement. It has not been formally reviewed by legal counsel and makes no regulatory compliance or retention-period guarantees."
      sections={PRIVACY_SECTIONS}
      crossLinkHref="/terms"
      crossLinkLabel="Terms and Conditions"
    />
  );
}
