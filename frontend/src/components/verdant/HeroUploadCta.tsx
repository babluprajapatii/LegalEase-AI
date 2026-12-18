'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '../../lib/auth-context';
import { IconArrowForward } from './VerdantIcons';

export function HeroUploadCta() {
  const { user, loading } = useAuth();
  const targetHref = !loading && user ? '/upload' : '/login';

  return (
    <Link href={targetHref} className="ve-btn ve-btn-cta ve-btn-primary">
      <span>Upload a Document</span>
      <IconArrowForward size={18} />
    </Link>
  );
}
