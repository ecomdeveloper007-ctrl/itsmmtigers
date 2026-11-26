import { SalesEmployee, SalesPerformanceRecord, SalesProfileCode } from '../types/sales';
import { AppRole } from '../types/permissions';
import { ProfileDefinitionConfig, TeamDefinition, UserProfile } from '../types';
import { PermissionService } from '../services/permissionService';

/**
 * Check if the user is strictly Super Admin
 */
export function isUserSuperAdmin(
  user?: { role?: string; email?: string; userId?: string; uid?: string; id?: string; isSuperAdmin?: boolean } | null
): boolean {
  if (!user) return false;
  const role = (user.role || '').toLowerCase().replace(/[\s_-]/g, '');
  // If an explicit non-superadmin role is set, never treat as Super Admin
  if (role && role !== 'superadmin') {
    return false;
  }
  if (user.isSuperAdmin === true) return true;
  const email = (user.email || '').toLowerCase().trim();
  const userId = (user.userId || user.id || user.uid || '').toLowerCase().trim();
  return (
    role === 'superadmin' ||
    email === 'prakash.choudhary@coozmoo.com' ||
    email === 'ecomdeveloper007@gmail.com' ||
    email === 'superadmin@growthcrm.com' ||
    userId === 'prakash.choudhary' ||
    userId === 'ecomdeveloper007' ||
    userId === 'user_superadmin_prakash' ||
    userId === 'user_superadmin_ecomdev'
  );
}

/**
 * Check if the user has Administrator or Super Administrator privileges
 */
export function isUserAdminOrSuperAdmin(
  user?: { role?: string; email?: string; userId?: string; uid?: string; id?: string; isSuperAdmin?: boolean; isAdmin?: boolean } | null
): boolean {
  if (!user) return false;
  if (isUserSuperAdmin(user)) return true;
  if (user.isAdmin === true) return true;
  const role = (user.role || '').toLowerCase().replace(/[\s_-]/g, '');
  return role === 'admin' || role === 'administrator' || role === 'superadmin';
}

/**
 * Admin and Super Admin permissions (delegated to PermissionService)
 */
export function canUserManageSalesMembers(user?: { role?: string; email?: string; userId?: string } | null): boolean {
  return PermissionService.checkUserPermission(user as UserProfile, 'sales.members', 'edit');
}

export function canUserManageSalesConfig(user?: { role?: string; email?: string; userId?: string } | null): boolean {
  return (
    PermissionService.checkUserPermission(user as UserProfile, 'sales.targets', 'edit') ||
    PermissionService.checkUserPermission(user as UserProfile, 'sales.rewards', 'edit')
  );
}

export function canUserImportExport(user?: { role?: string; email?: string; userId?: string } | null): boolean {
  return (
    PermissionService.checkUserPermission(user as UserProfile, 'sales.import_export', 'import') ||
    PermissionService.checkUserPermission(user as UserProfile, 'sales.performance_records', 'create')
  );
}

export function canUserViewAllReports(user?: { role?: string; email?: string; userId?: string } | null): boolean {
  return PermissionService.checkUserPermission(user as UserProfile, 'sales.reports', 'view');
}

/**
 * Find the SalesEmployee corresponding to the current authenticated user
 */
export function findMatchingSalesEmployee(
  user: { uid?: string; userId?: string; email?: string; name?: string } | null | undefined,
  employees: SalesEmployee[]
): SalesEmployee | undefined {
  if (!user) return undefined;
  const uId = (user.uid || '').trim().toLowerCase();
  const userId = (user.userId || '').trim().toLowerCase();
  const email = (user.email || '').trim().toLowerCase();
  const name = (user.name || '').trim().toLowerCase();

  return employees.find((e) => {
    if (!e) return false;
    const eId = (e.id || '').trim().toLowerCase();
    const eUserId = (e.userId || '').trim().toLowerCase();
    const eEmail = (e.email || '').trim().toLowerCase();
    const eName = (e.name || '').trim().toLowerCase();

    return (
      (eId && (eId === uId || eId === userId)) ||
      (eUserId && (eUserId === userId || eUserId === uId)) ||
      (email && eEmail && email === eEmail) ||
      (name && eName && name === eName)
    );
  });
}

/**
 * Validate if the authenticated user has permission to edit or delete a given performance record.
 * Enforces team-wise and profile-wise scope for scoped roles.
 */
export function canUserManageRecord(
  record: SalesPerformanceRecord,
  user: (Partial<UserProfile> & { isSuperAdmin?: boolean }) | null | undefined,
  employees: SalesEmployee[],
  canManageOthers?: boolean,
  roles?: AppRole[],
  teams: TeamDefinition[] = [],
  profiles: ProfileDefinitionConfig[] = []
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin === true || isUserSuperAdmin(user)) return true;

  const matchedRecordEmployee = employees.find(
    (e) =>
      e.id === record.employeeId ||
      (e.userId && e.userId === record.employeeId) ||
      e.email.toLowerCase() === (record.employeeId || '').toLowerCase()
  );

  const scope = PermissionService.resolveUserDataScope(
    user as UserProfile,
    roles,
    teams,
    profiles
  );
  if (scope.isInactiveRole) return false;

  const targetInScope = PermissionService.matchesEntityScope(
    scope,
    {
      team: record.department || matchedRecordEmployee?.department,
      department: record.department || matchedRecordEmployee?.department,
      profileCode: record.profileCode || matchedRecordEmployee?.profileCode,
      assignedProfiles: matchedRecordEmployee?.assignedProfiles,
    },
    teams,
    profiles
  );

  if (!targetInScope) return false;

  const hasRecordManagePerm =
    canManageOthers === true ||
    (canManageOthers === undefined &&
      PermissionService.checkUserPermission(user as UserProfile, 'sales.performance_records', 'edit', roles));

  if (hasRecordManagePerm) {
    return true;
  }

  const matchedEmp = findMatchingSalesEmployee(user, employees);
  const recEmpId = (record.employeeId || '').trim().toLowerCase();
  const recEmpName = (record.employeeName || '').trim().toLowerCase();
  const uId = (user.uid || '').trim().toLowerCase();
  const userId = (user.userId || '').trim().toLowerCase();
  const uName = (user.name || '').trim().toLowerCase();
  const uEmail = (user.email || '').trim().toLowerCase();

  if (matchedEmp) {
    const matchedEmpId = (matchedEmp.id || '').trim().toLowerCase();
    const matchedEmpName = (matchedEmp.name || '').trim().toLowerCase();
    const matchedEmpEmail = (matchedEmp.email || '').trim().toLowerCase();
    if (
      recEmpId === matchedEmpId ||
      (matchedEmpName && recEmpName === matchedEmpName) ||
      (matchedEmpEmail && recEmpId === matchedEmpEmail)
    ) {
      return true;
    }
  }

  return (
    recEmpId === uId ||
    recEmpId === userId ||
    recEmpId === `sales_emp_${uId}` ||
    recEmpId === `sales_emp_${userId}` ||
    recEmpId === uEmail ||
    (uName && recEmpName === uName)
  );
}

/**
 * Validate if the authenticated user can record or modify performance for a target employee and profile.
 * Enforces team-wise and profile-wise scope for scoped roles.
 */
export function validateRecordAccess(
  user: Partial<UserProfile> | null | undefined,
  targetEmployeeId: string,
  profileCode: SalesProfileCode,
  employees: SalesEmployee[],
  canManageOthers?: boolean,
  roles?: AppRole[],
  teams: TeamDefinition[] = [],
  profiles: ProfileDefinitionConfig[] = []
): { allowed: boolean; message?: string } {
  if (!user) {
    return { allowed: false, message: '403 Forbidden: Authentication required to perform this action.' };
  }

  if (isUserSuperAdmin(user)) {
    return { allowed: true };
  }

  const scope = PermissionService.resolveUserDataScope(
    user as UserProfile,
    roles,
    teams,
    profiles
  );
  if (scope.isInactiveRole) {
    return { allowed: false, message: '403 Forbidden: Your assigned role is inactive.' };
  }

  const targetIdLower = (targetEmployeeId || '').trim().toLowerCase();
  const targetEmployee = employees.find(
    (e) =>
      e.id.toLowerCase() === targetIdLower ||
      (e.userId || '').toLowerCase() === targetIdLower ||
      (e.email || '').toLowerCase() === targetIdLower ||
      (e.name || '').toLowerCase() === targetIdLower
  );

  const inScope = PermissionService.matchesEntityScope(
    scope,
    {
      team: targetEmployee?.department,
      department: targetEmployee?.department,
      profileCode: profileCode || targetEmployee?.profileCode,
      assignedProfiles: targetEmployee?.assignedProfiles,
    },
    teams,
    profiles
  );

  if (!inScope) {
    return {
      allowed: false,
      message: '403 Forbidden: Access denied outside your assigned team/profile scope.',
    };
  }

  const hasManagePerm =
    canManageOthers === true ||
    (canManageOthers === undefined &&
      (PermissionService.checkUserPermission(user as UserProfile, 'sales.performance_records', 'create', roles) ||
        PermissionService.checkUserPermission(user as UserProfile, 'sales.performance_records', 'edit', roles)));

  if (hasManagePerm) {
    return { allowed: true };
  }

  const matchedEmp = findMatchingSalesEmployee(user, employees);
  const uIdLower = (user.uid || '').trim().toLowerCase();
  const uUserIdLower = (user.userId || '').trim().toLowerCase();
  const uEmailLower = (user.email || '').trim().toLowerCase();
  const uNameLower = (user.name || '').trim().toLowerCase();

  const isSelf =
    (matchedEmp &&
      (targetIdLower === matchedEmp.id.toLowerCase() ||
        targetIdLower === (matchedEmp.userId || '').toLowerCase() ||
        targetIdLower === (matchedEmp.email || '').toLowerCase() ||
        targetIdLower === (matchedEmp.name || '').toLowerCase())) ||
    targetIdLower === uIdLower ||
    targetIdLower === uUserIdLower ||
    targetIdLower === `sales_emp_${uIdLower}` ||
    targetIdLower === `sales_emp_${uUserIdLower}` ||
    targetIdLower === uEmailLower ||
    targetIdLower === uNameLower;

  if (!isSelf) {
    return {
      allowed: false,
      message: '403 Forbidden: Security Violation. You cannot enter, edit, or delete performance records for other sales members.',
    };
  }

  return { allowed: true };
}
