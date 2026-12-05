// =====================================================================
// Roles & permissions — the ONLY seeded configuration the app keeps. Loaded
// from roles.json (a plain data file) so roles/permissions can be edited
// without touching code. Everything else comes from the live API.
// =====================================================================

import rolesJson from '../data/roles.json';
import type { RoleConfig, UserRole } from '../types';

export const ROLE_CONFIGS = rolesJson as unknown as Record<UserRole, RoleConfig>;
