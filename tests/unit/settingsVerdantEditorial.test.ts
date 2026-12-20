import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SettingsView, {
  resolveProviderLabel,
  type SettingsProfile,
  type SettingsViewProps,
} from '../../frontend/src/components/verdant/SettingsView';

const ROOT = path.resolve(process.cwd());
const FRONTEND = path.join(ROOT, 'frontend', 'src');

function readFrontendFile(relativePath: string): string {
  return fs.readFileSync(path.join(FRONTEND, relativePath), 'utf8');
}

function makeProfile(overrides: Partial<SettingsProfile> = {}): SettingsProfile {
  return {
    name: 'Jordan Rivera',
    email: 'jordan.rivera@example-counsel.org',
    photoURL: 'https://example-counsel.org/avatar.png',
    providerLabel: 'Google Sign-In',
    ...overrides,
  };
}

function makeProps(overrides: Partial<SettingsViewProps> = {}): SettingsViewProps {
  const noop = () => {
    // intentional SSR stub
  };
  return {
    profile: makeProfile(),
    profileLoading: false,
    profileError: null,
    signingOut: false,
    signOutError: null,
    onRetryProfile: noop,
    onSignOut: noop,
    ...overrides,
  };
}

test('AppShell scopes Verdant Editorial shell to /settings while preserving completed routes', () => {
  const appShell = readFrontendFile('components/AppShell.tsx');
  assert.ok(appShell.includes("pathname === '/settings'"), 'Expected /settings in usesVerdantShell');
  assert.ok(appShell.includes("pathname === '/dashboard'"));
  assert.ok(appShell.includes("pathname === '/upload'"));
  assert.ok(appShell.includes("pathname === '/documents'"));
  assert.ok(appShell.includes("pathname === '/compare'"));
});

test('Settings page preserves Firebase auth, ProtectedRoute, ProtectedWorkspaceShell, and no fake deletion', () => {
  const pageSrc = readFrontendFile('app/settings/page.tsx');
  assert.ok(pageSrc.includes('ProtectedRoute'));
  assert.ok(pageSrc.includes('ProtectedWorkspaceShell'));
  assert.ok(pageSrc.includes('currentPath="/settings"'));
  assert.ok(pageSrc.includes('useAuth()'));
  assert.ok(pageSrc.includes('getUserToken(true)'));
  assert.ok(pageSrc.includes('SettingsView'));
  assert.equal(pageSrc.includes('Alex (Illustrative)'), false);
  assert.equal(pageSrc.includes('alex@example.com'), false);
  assert.equal(pageSrc.includes('Delete Permanently'), false);
});

test('resolveProviderLabel maps Firebase provider IDs accurately', () => {
  assert.equal(resolveProviderLabel(['google.com']), 'Google Sign-In');
  assert.equal(resolveProviderLabel(['password']), 'Firebase Authentication');
  assert.equal(resolveProviderLabel([]), 'Authenticated Session');
});

test('SettingsView renders authenticated account state with long email wrapping and legal links', () => {
  const longEmail =
    'very.long.attorney.reviewer.email.address+legal.ops@enterprise-counsel-example.org';
  const html = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        profile: makeProfile({ email: longEmail }),
      })
    )
  );
  assert.ok(html.includes('ACCOUNT &amp; WORKSPACE SETTINGS'));
  assert.ok(html.includes('Jordan Rivera'));
  assert.ok(html.includes(longEmail));
  assert.ok(html.includes('Google Sign-In'));
  assert.ok(html.includes('READ-ONLY'));
  assert.ok(html.includes('AI Limitations'));
  assert.ok(html.includes('EDUCATIONAL ONLY'));
  assert.ok(html.includes('Privacy &amp; Security'));
  assert.ok(html.includes('href="/privacy"'));
  assert.ok(html.includes('href="/terms"'));
  assert.ok(html.includes('Data Management &amp; Account Deletion'));
  assert.ok(html.includes('Unavailable'));
  assert.ok(html.includes('Self-service full-account deletion is unavailable in Settings'));
  assert.ok(html.includes('href="/documents"'));
  assert.equal(html.includes('Delete Permanently'), false);
});

test('SettingsView renders profile loading, profile error, and missing profile metadata states', () => {
  const loadingHtml = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        profileLoading: true,
      })
    )
  );
  assert.ok(loadingHtml.includes('LOADING ACCOUNT DETAILS'));

  const errorHtml = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        profileError: 'Unable to refresh session token.',
      })
    )
  );
  assert.ok(errorHtml.includes('Could not load account profile'));
  assert.ok(errorHtml.includes('Unable to refresh session token.'));
  assert.ok(errorHtml.includes('Retry'));

  const missingHtml = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        profile: makeProfile({
          name: null,
          email: null,
          photoURL: null,
        }),
      })
    )
  );
  assert.ok(missingHtml.includes('Partial account metadata'));
  assert.ok(missingHtml.includes('Name not provided'));
  assert.ok(missingHtml.includes('Email unavailable'));
});

test('SettingsView renders sign-out loading and sign-out error with Retry Sign Out', () => {
  const signingOutHtml = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        signingOut: true,
      })
    )
  );
  assert.ok(signingOutHtml.includes('Signing out'));
  assert.ok(signingOutHtml.includes('disabled=""'));

  const signOutErrHtml = renderToStaticMarkup(
    React.createElement(
      SettingsView,
      makeProps({
        signOutError: 'Network error while signing out.',
      })
    )
  );
  assert.ok(signOutErrHtml.includes('Unable to sign out'));
  assert.ok(signOutErrHtml.includes('Network error while signing out.'));
  assert.ok(signOutErrHtml.includes('Retry Sign Out'));
});

test('verdant-editorial.css defines responsive Settings styles', () => {
  const css = readFrontendFile('styles/verdant-editorial.css');
  assert.ok(css.includes('.ve-settings-root'));
  assert.ok(css.includes('.ve-settings-dl'));
  assert.ok(css.includes('.ve-settings-two-col'));
  assert.ok(css.includes('.ve-settings-avatar'));
});
