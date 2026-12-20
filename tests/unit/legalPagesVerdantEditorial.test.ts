import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PrivacyPage from '../../frontend/src/app/privacy/page';
import TermsPage from '../../frontend/src/app/terms/page';
import LegalDocumentView from '../../frontend/src/components/verdant/LegalDocumentView';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

test('AppShell scopes /privacy and /terms to Verdant Editorial public shell', () => {
  const appShell = readFrontendFile('components/AppShell.tsx');
  assert.ok(appShell.includes("pathname === '/privacy'"));
  assert.ok(appShell.includes("pathname === '/terms'"));
});

test('Privacy and Terms pages remain public without ProtectedRoute or API calls', () => {
  const privacySrc = readFrontendFile('app/privacy/page.tsx');
  const termsSrc = readFrontendFile('app/terms/page.tsx');
  assert.equal(privacySrc.includes('ProtectedRoute'), false);
  assert.equal(termsSrc.includes('ProtectedRoute'), false);
  assert.equal(privacySrc.includes('fetch('), false);
  assert.equal(termsSrc.includes('fetch('), false);
});

test('PrivacyPage preserves verbatim existing policy, honest deletion limits, and semantic landmarks', () => {
  const el = PrivacyPage() as React.ReactElement<React.ComponentProps<typeof LegalDocumentView>>;
  const html = renderToStaticMarkup(
    React.createElement(LegalDocumentView, {
      ...el.props,
      headerSlot: React.createElement('header', null, 'LegalEase AI'),
    }),
  );
  assert.ok(html.includes('Google sign-in identifies your account.'));
  assert.ok(html.includes('Uploaded documents, extracted text and questions are processed to generate reports.'));
  assert.ok(html.includes('You can delete uploaded documents from your library.'));
  assert.ok(html.includes('Checklist progress is stored in this browser.'));
  assert.ok(html.includes('Self-service full-account deletion is currently unavailable in Settings'));
  assert.ok(html.includes('<h1 id="ve-legal-title"'));
  assert.ok(html.includes('aria-label="On this page"'));
  assert.ok(html.includes('href="#existing-statement"'));
  assert.ok(html.includes('href="/terms"'));
  assert.ok(html.includes('href="/privacy"'));
});

test('TermsPage preserves verbatim existing terms, educational distinction, and semantic landmarks', () => {
  const el = TermsPage() as React.ReactElement<React.ComponentProps<typeof LegalDocumentView>>;
  const html = renderToStaticMarkup(
    React.createElement(LegalDocumentView, {
      ...el.props,
      headerSlot: React.createElement('header', null, 'LegalEase AI'),
    }),
  );
  assert.ok(html.includes('Review automated findings against the original document.'));
  assert.ok(html.includes('This service provides educational information.'));
  assert.ok(html.includes('Consult a qualified professional for legal advice.'));
  assert.ok(html.includes('Only upload documents you have permission to process.'));
  assert.ok(html.includes('does not provide legal advice'));
  assert.ok(html.includes('<h1 id="ve-legal-title"'));
  assert.ok(html.includes('aria-label="On this page"'));
  assert.ok(html.includes('href="/privacy"'));
  assert.ok(html.includes('href="/terms"'));
});

test('verdant-editorial.css defines legal reading layout, wrapping, and print styles', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');
  assert.ok(css.includes('.ve-legal-main'));
  assert.ok(css.includes('.ve-legal-article'));
  assert.ok(css.includes('overflow-wrap: anywhere'));
  assert.ok(css.includes('.ve-legal-toc-link'));
});
