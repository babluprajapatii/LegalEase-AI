import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

test('loginVerdantEditorial - preserves Firebase Google auth, redirects, and all 4 UI states', () => {
  const loginSrc = readFrontendFile('app/login/page.tsx');

  assert.ok(loginSrc.includes('useAuth()'));
  assert.ok(loginSrc.includes("router.replace('/dashboard')"));
  assert.ok(loginSrc.includes('id="google-signin-btn"'));
  assert.ok(loginSrc.includes('Welcome to LegalEase AI'));
  assert.ok(loginSrc.includes('Continue with Google'));
  assert.ok(loginSrc.includes('Connecting to Google…'));
  assert.ok(loginSrc.includes('Retry with Google'));
  assert.ok(loginSrc.includes('Sign-in could not be completed'));
  assert.ok(loginSrc.includes('Checking session…'));
  assert.ok(loginSrc.includes('href="/"'));
  assert.ok(loginSrc.includes('href="/privacy"'));
  assert.ok(loginSrc.includes('href="/terms"'));
  assert.ok(!loginSrc.includes('type="password"'));
  assert.ok(!loginSrc.includes('Create account'));
});

test('loginVerdantEditorial - updates app icon.svg to Verdant Editorial forest/sage mark', () => {
  const iconSvg = readFrontendFile('app/icon.svg');

  assert.ok(iconSvg.includes('#183D32'));
  assert.ok(iconSvg.includes('#A8B9A5'));
  assert.ok(!iconSvg.includes('#19364b'));
});

test('loginVerdantEditorial - AppShell excludes / and /login from legacy wrapper while keeping other routes intact', () => {
  const shellSrc = readFrontendFile('components/AppShell.tsx');

  assert.ok(shellSrc.includes("pathname === '/login'"));
  assert.ok(shellSrc.includes('className="app-layout"'));
  assert.ok(shellSrc.includes('className="site-footer"'));
});

test('loginVerdantEditorial - Verdant stylesheet scopes auth layout, button variants, and reduced-motion spinner', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');

  assert.ok(css.includes('body:has(.ve-auth-page)'));
  assert.ok(css.includes('.ve-auth-card'));
  assert.ok(css.includes('.ve-auth-btn--default'));
  assert.ok(css.includes('.ve-auth-btn--loading'));
  assert.ok(css.includes('.ve-auth-btn--retry'));
  assert.ok(css.includes('.ve-auth-error'));
  assert.ok(css.includes('.ve-auth-resolving'));
  assert.ok(css.includes('.ve-auth-spinner'));
});
