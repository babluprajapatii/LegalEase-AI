import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SampleReportPage from '../../frontend/src/app/sample-report/page';
import SampleReportView from '../../frontend/src/components/verdant/SampleReportView';
import { SAMPLE_LEASE_TEXT } from '../../frontend/src/app/sample-report/sample-lease';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

test('AppShell scopes /sample-report to Verdant Editorial public shell without legacy wrapper', () => {
  const appShell = readFrontendFile('components/AppShell.tsx');
  assert.ok(appShell.includes("pathname === '/sample-report'"));
});

test('SampleReportPage uses build-time SAMPLE_LEASE_TEXT without fs.readFile or ProtectedRoute', () => {
  const pageSrc = readFrontendFile('app/sample-report/page.tsx');
  assert.ok(pageSrc.includes("from './sample-lease'"));
  assert.equal(pageSrc.includes('fs.readFile'), false);
  assert.equal(pageSrc.includes('ProtectedRoute'), false);

  const rawTxtPath = path.join(ROOT, 'frontend', 'public', 'samples', 'sample-lease-agreement.txt');
  assert.ok(fs.existsSync(rawTxtPath), 'Expected static sample-lease-agreement.txt to exist');
  assert.ok(SAMPLE_LEASE_TEXT.includes('10. GOVERNING LAW'));
});

test('SampleReportPage renders public illustrative walkthrough grounded in SAMPLE_LEASE_TEXT', () => {
  const pageElement = SampleReportPage() as React.ReactElement<
    React.ComponentProps<typeof SampleReportView>
  >;
  const html = renderToStaticMarkup(
    React.createElement(SampleReportView, {
      ...pageElement.props,
      headerSlot: React.createElement('header', null, 'LegalEase AI'),
      uploadHrefOverride: '/login?next=/upload',
    }),
  );
  assert.ok(html.includes('PUBLIC PRODUCT DEMONSTRATION'));
  assert.ok(html.includes('STATIC ILLUSTRATIVE LEASE SAMPLE'));
  assert.ok(html.includes('Sample Residential Lease Walkthrough'));
  assert.ok(html.includes('Educational demonstration only'));
  assert.ok(html.includes('Attention levels are not safety guarantees'));
  assert.ok(html.includes('View original clause · Section 4'));
  assert.ok(html.includes('View original clause · Section 3'));
  assert.ok(html.includes('View original clause · Section 9'));
  assert.ok(html.includes('Open Source Evidence'));
  assert.ok(html.includes('href="#full-lease"'));
  assert.ok(html.includes('href="/samples/sample-lease-agreement.txt"'));
  assert.ok(html.includes('href="/login?next=/upload"'));
  assert.ok(html.includes('Print Report'));
  assert.ok(html.includes('Full Sample Lease Agreement'));
  assert.ok(html.includes('10. GOVERNING LAW') || html.includes('SECTION 10'));
  assert.ok(html.includes('Check understanding'));
  assert.ok(html.includes('href="/privacy"'));
  assert.ok(html.includes('href="/terms"'));
});

test('verdant-editorial.css defines sample report layout, reduced-motion, and print styles', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');
  assert.ok(css.includes('.ve-sample-main'));
  assert.ok(css.includes('.ve-sample-columns'));
  assert.ok(css.includes('.ve-sample-details[open] .ve-sample-chevron'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('@media print'));
});
