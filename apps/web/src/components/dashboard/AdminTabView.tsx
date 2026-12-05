'use client';

// Resolves the current /dashboard/<tab>[/...] route to its view component from the
// registry and renders it. Every admin sub-route (list, /new, /[id], /[id]/edit)
// renders this same component for the tab; the view itself reads the record id
// and mode from the URL (see useEntityRoute) to decide what to show. Unknown
// tabs fall back to the overview.

import React, { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ADMIN_VIEWS, DEFAULT_TAB, isKnownTab } from '../../config/adminRoutes';
import { isTabAllowed } from '../../config/tabAccess';
import { useApp } from '../../context/AppContext';

export default function AdminTabView() {
  const params = useParams();
  const router = useRouter();
  const { currentRole, roleConfig } = useApp();
  const raw = params?.tab;
  // No [tab] segment (the /dashboard index) → the role-adaptive default tab.
  const tab = (Array.isArray(raw) ? raw[0] : raw) || DEFAULT_TAB;

  // Guard: unknown tabs AND tabs the current role may not open both fall back
  // to the role's dashboard, so typing a URL can't bypass the menu permissions.
  // DEFAULT_TAB ('dashboard') is always allowed, so the index never blanks out.
  const allowed = isKnownTab(tab) && isTabAllowed(currentRole, roleConfig, tab);

  useEffect(() => {
    if (!allowed) router.replace('/dashboard');
  }, [allowed, router]);

  if (!allowed) return null;

  const View = ADMIN_VIEWS[tab] ?? ADMIN_VIEWS[DEFAULT_TAB];
  return <View />;
}
