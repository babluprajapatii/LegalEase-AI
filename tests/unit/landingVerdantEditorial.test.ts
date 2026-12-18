import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

test('landingVerdantEditorial - landing page preserves required routes and illustrative framing', () => {
  const pageSrc = readFrontendFile('app/page.tsx');

  assert.ok(pageSrc.includes('Understand before you sign.'));
  assert.ok(pageSrc.includes('href="/sample-report"'));
  assert.ok(pageSrc.includes('href="/privacy"'));
  assert.ok(pageSrc.includes('href="/terms"'));
  assert.ok(pageSrc.includes('Illustrative'));
  assert.ok(pageSrc.includes('rule-based fallback output is clearly labeled'));
  assert.ok(!pageSrc.includes('99.9%'));
  assert.ok(!pageSrc.includes('SOC 2'));
  assert.ok(!pageSrc.includes('10,000+'));
});

test('landingVerdantEditorial - header switches between Sign In and Dashboard and links sample report', () => {
  const headerSrc = readFrontendFile('components/verdant/PublicHeader.tsx');

  assert.ok(headerSrc.includes('href="/sample-report"'));
  assert.ok(headerSrc.includes("isAuthenticated ? '/dashboard' : '/login'"));
  assert.ok(headerSrc.includes("isAuthenticated ? 'Dashboard' : 'Sign In'"));
});

test('landingVerdantEditorial - upload CTA routes unauthenticated visitors to login and signed-in users to upload', () => {
  const ctaSrc = readFrontendFile('components/verdant/HeroUploadCta.tsx');

  assert.ok(ctaSrc.includes("!loading && user ? '/upload' : '/login'"));
  assert.ok(ctaSrc.includes('Upload a Document'));
});

test('landingVerdantEditorial - hero storyboard includes 6 steps, pause control, and reduced motion handling', () => {
  const storyboardSrc = readFrontendFile('components/verdant/HeroPaperStoryboard.tsx');

  for (const label of [
    '1. Idle',
    '2. Sweep',
    '3. Highlight',
    '4. Marker',
    '5. Explain',
    '6. Citation',
  ]) {
    assert.ok(storyboardSrc.includes(label), `Missing step label: ${label}`);
  }

  assert.ok(storyboardSrc.includes('(prefers-reduced-motion: reduce)'));
  assert.ok(storyboardSrc.includes('ILLUSTRATIVE DEMO'));
  assert.ok(storyboardSrc.includes('aria-pressed={isPlaying}'));
});

test('landingVerdantEditorial - How It Works walkthrough provides accessible tabs and keyboard nav', () => {
  const howSrc = readFrontendFile('components/verdant/HowItWorksWalkthrough.tsx');

  assert.ok(howSrc.includes('role="tablist"'));
  assert.ok(howSrc.includes('role="tab"'));
  assert.ok(howSrc.includes('role="tabpanel"'));
  assert.ok(howSrc.includes('ArrowRight'));
  assert.ok(howSrc.includes('ArrowLeft'));
  assert.ok(howSrc.includes('Home'));
  assert.ok(howSrc.includes('End'));
  assert.ok(howSrc.includes('1. Upload'));
  assert.ok(howSrc.includes('2. Analyze'));
  assert.ok(howSrc.includes('3. Compare'));
  assert.ok(howSrc.includes('4. Ask Questions'));
});

test('landingVerdantEditorial - Verdant Editorial design tokens and responsive rules are scoped cleanly', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');

  assert.ok(css.includes('--ve-color-primary: #183d32;'));
  assert.ok(css.includes('--ve-color-background: #f7f5ef;'));
  assert.ok(css.includes('--ve-color-ai-surface: #e8f0e6;'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('@media (hover: hover) and (pointer: fine)'));
  assert.ok(css.includes('@media (max-width: 1023px)'));
  assert.ok(css.includes('@media (max-width: 767px)'));
  assert.ok(css.includes('@media (max-width: 639px)'));
  assert.ok(css.includes('@media (max-width: 539px)'));
  assert.ok(css.includes('@media (max-width: 359px)'));
  assert.ok(css.includes('ve-scan-beam-sweep'));
  assert.ok(css.includes('body:has(.ve-landing)'));
});

test('landingVerdantEditorial - AppShell isolates legacy wrapper from landing route', () => {
  const shellSrc = readFrontendFile('components/AppShell.tsx');

  assert.ok(shellSrc.includes("const isLanding = pathname === '/';"));
  assert.ok(shellSrc.includes('className="app-layout"'));
  assert.ok(shellSrc.includes('className="site-footer"'));
});
