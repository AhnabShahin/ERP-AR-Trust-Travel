// =====================================================================
// Single source of truth for "can this role open this console tab?".
// Used by BOTH the Sidebar (to show/hide menu items) and AdminTabView (to
// guard direct URL navigation). Keeping one function means the menu a role
// sees and the routes it can actually open never drift apart.
// =====================================================================

import type { UserRole } from '../types';

/** Roles that get the full management surface regardless of allowedTabs. */
const ELEVATED_ROLES: UserRole[] = ['super-admin', 'admin', 'operations-manager'];

/** Management tabs granted to elevated roles on top of their allowedTabs. */
const ELEVATED_EXTRA = new Set<string>([
  'reports-center', 'audit-logs', 'services', 'employees', 'guests', 'expenses',
  'invoices', 'payment-accounts', 'platforms', 'vendors', 'hotel-bookings',
  'vendor-portal', 'accounts',
]);

/** Utility routes every authenticated user can reach (not menu-driven). */
const ALWAYS = new Set<string>(['dashboard', 'my-account', 'search']);

/**
 * True when `role` may open the console tab `tabId`.
 * `roleConfig` only needs its `allowedTabs` list.
 */
export function isTabAllowed(
  role: UserRole,
  roleConfig: { allowedTabs?: string[] } | null | undefined,
  tabId: string
): boolean {
  // Hotel vendor/partner is limited to its own dashboard + profile.
  if (role === 'vendor-partner') return tabId === 'dashboard' || tabId === 'my-account';
  if (ALWAYS.has(tabId)) return true;
  if (roleConfig?.allowedTabs?.includes(tabId)) return true;
  if (ELEVATED_ROLES.includes(role) && ELEVATED_EXTRA.has(tabId)) return true;
  return false;
}
