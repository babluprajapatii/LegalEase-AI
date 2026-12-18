'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  VerdantBrandMark,
  IconUploadFile,
  IconDashboardHome,
  IconDescriptionFile,
  IconCompareArrows,
  IconSettingsGear,
  IconLogout,
  IconMenuBars,
  IconCloseX,
} from './VerdantIcons';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

const WORKSPACE_NAV_ITEMS: readonly NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: IconDashboardHome },
  { href: '/documents', label: 'Documents', icon: IconDescriptionFile },
  { href: '/upload', label: 'Upload', icon: IconUploadFile },
  { href: '/compare', label: 'Compare', icon: IconCompareArrows },
  { href: '/settings', label: 'Settings', icon: IconSettingsGear },
];

export interface ProtectedWorkspaceShellProps {
  userName?: string | null;
  userEmail?: string | null;
  onSignOut: () => Promise<void> | void;
  currentPath?: string;
  children: React.ReactNode;
}

function isRouteActive(activePath: string, itemHref: string): boolean {
  if (itemHref === '/dashboard') {
    return activePath === '/dashboard';
  }
  if (itemHref === '/documents' && activePath === '/history') {
    return true;
  }
  return activePath === itemHref || activePath.startsWith(`${itemHref}/`);
}

interface SidebarContentProps {
  activePath: string;
  displayName: string;
  displayEmail: string;
  avatarInitial: string;
  signingOut: boolean;
  onSignOutClick: () => void;
  onNavigate?: () => void;
  showBrandHeader?: boolean;
}

function SidebarContent({
  activePath,
  displayName,
  displayEmail,
  avatarInitial,
  signingOut,
  onSignOutClick,
  onNavigate,
  showBrandHeader = true,
}: SidebarContentProps) {
  return (
    <>
      <div className="ve-sidebar-top">
        {showBrandHeader ? (
          <Link href="/dashboard" className="ve-sidebar-brand" onClick={onNavigate}>
            <VerdantBrandMark size={24} />
            <span className="ve-sidebar-brand-name">LegalEase AI</span>
          </Link>
        ) : null}

        <Link
          href="/upload"
          className="ve-sidebar-upload-btn ve-label-lg"
          onClick={onNavigate}
        >
          <IconUploadFile size={18} />
          <span>Upload Document</span>
        </Link>

        <nav aria-label="Workspace navigation" className="ve-sidebar-nav">
          {WORKSPACE_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isRouteActive(activePath, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`ve-sidebar-link ve-label-lg${active ? ' is-active' : ''}`}
                onClick={onNavigate}
              >
                <Icon size={18} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="ve-sidebar-user">
        <div className="ve-sidebar-user-card">
          <span className="ve-user-avatar ve-label-lg" aria-hidden="true">
            {avatarInitial}
          </span>
          <div className="ve-user-meta">
            <span className="ve-user-name ve-label-lg">{displayName}</span>
            {displayEmail ? (
              <span className="ve-user-email ve-mono-sm">{displayEmail}</span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          className="ve-sidebar-signout ve-label-lg"
          onClick={onSignOutClick}
          disabled={signingOut}
        >
          <IconLogout size={16} />
          <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
        </button>
      </div>
    </>
  );
}

/**
 * Reusable Verdant Editorial protected application shell.
 * Renders a sticky sidebar (248px desktop / 228px laptop) at >= 1024px,
 * and a 56px sticky top bar + accessible slide-over dialog drawer at < 1024px.
 */
export default function ProtectedWorkspaceShell({
  userName,
  userEmail,
  onSignOut,
  currentPath,
  children,
}: ProtectedWorkspaceShellProps) {
  const routerPathname = usePathname();
  const activePath = currentPath ?? routerPathname ?? '/dashboard';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const restoreFocusOnCloseRef = useRef(false);

  const displayName = userName?.trim() || userEmail?.split('@')[0]?.trim() || 'Account user';
  const displayEmail = userEmail?.trim() || '';
  const avatarInitial = displayName.charAt(0).toUpperCase() || 'U';

  const openDrawer = useCallback(() => {
    restoreFocusOnCloseRef.current = true;
    setDrawerOpen(true);
  }, []);

  const dismissDrawer = useCallback((restoreFocus = true) => {
    restoreFocusOnCloseRef.current = restoreFocus;
    setDrawerOpen(false);
  }, []);

  useEffect(() => {
    if (!drawerOpen) {
      if (restoreFocusOnCloseRef.current) {
        restoreFocusOnCloseRef.current = false;
        menuBtnRef.current?.focus();
      }
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismissDrawer(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen, dismissDrawer]);

  const handleDrawerKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab' || !drawerRef.current) {
      return;
    }
    const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) {
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  const handleSignOutClick = useCallback(async () => {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }, [onSignOut, signingOut]);

  return (
    <div className="ve-workspace">
      {/* Mobile / Tablet Sticky Header (< 1024px) */}
      <header className="ve-mobile-header">
        <Link href="/dashboard" className="ve-sidebar-brand">
          <VerdantBrandMark size={22} />
          <span className="ve-sidebar-brand-name">LegalEase AI</span>
        </Link>
        <button
          ref={menuBtnRef}
          type="button"
          className="ve-mobile-menu-btn"
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
          aria-controls="ve-mobile-drawer"
          onClick={openDrawer}
        >
          <IconMenuBars size={20} />
        </button>
      </header>

      {/* Mobile / Tablet Navigation Drawer */}
      {drawerOpen ? (
        <>
          <div
            className="ve-drawer-backdrop"
            aria-hidden="true"
            onClick={() => dismissDrawer(true)}
          />
          <aside
            id="ve-mobile-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace navigation"
            className="ve-drawer"
            onKeyDown={handleDrawerKeyDown}
          >
            <div className="ve-drawer-header">
              <Link
                href="/dashboard"
                className="ve-sidebar-brand"
                onClick={() => dismissDrawer(false)}
              >
                <VerdantBrandMark size={24} />
                <span className="ve-sidebar-brand-name">LegalEase AI</span>
              </Link>
              <button
                ref={closeBtnRef}
                type="button"
                className="ve-drawer-close-btn"
                aria-label="Close navigation menu"
                onClick={() => dismissDrawer(true)}
              >
                <IconCloseX size={18} />
              </button>
            </div>

            <SidebarContent
              activePath={activePath}
              displayName={displayName}
              displayEmail={displayEmail}
              avatarInitial={avatarInitial}
              signingOut={signingOut}
              onSignOutClick={handleSignOutClick}
              onNavigate={() => dismissDrawer(false)}
              showBrandHeader={false}
            />
          </aside>
        </>
      ) : null}

      {/* Desktop / Laptop Persistent Sidebar (>= 1024px) */}
      <aside aria-label="Primary sidebar" className="ve-sidebar">
        <SidebarContent
          activePath={activePath}
          displayName={displayName}
          displayEmail={displayEmail}
          avatarInitial={avatarInitial}
          signingOut={signingOut}
          onSignOutClick={handleSignOutClick}
          showBrandHeader={true}
        />
      </aside>

      {/* Workspace Main Column & Educational Footer */}
      <div className="ve-workspace-main-col">
        <main id="main-content" className="ve-dash-main" tabIndex={-1}>
          {children}
        </main>
        <footer className="ve-dash-footer">
          <p className="ve-mono-sm">
            For educational purposes only. This is not legal advice; consult a qualified attorney for advice about your situation.
          </p>
        </footer>
      </div>
    </div>
  );
}
