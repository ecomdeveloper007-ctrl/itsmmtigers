import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, isFirestorePermissionError, OperationType } from '../firebase';
import {
  AppRole,
  PermissionAction,
  RoleScopeType,
  SYSTEM_MODULE_SECTIONS,
  SystemModule,
  TeamVisibilityMode,
} from '../types/permissions';
import {
  PerformanceRecord,
  ProfileDefinitionConfig,
  TeamDefinition,
  UserProfile,
} from '../types';
import { SalesEmployee, SalesPerformanceRecord } from '../types/sales';
import { DEFAULT_APP_ROLES, createOmnipotentPermissions } from '../data/defaultRoles';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';

const LS_ROLES_KEY = 'tiger_roles_v2';

export interface ResolvedUserDataScope {
  isUnrestricted: boolean;
  isInactiveRole: boolean;
  roleId: string;
  roleName: string;
  scopeType: RoleScopeType;
  restrictByTeam: boolean;
  restrictByProfile: boolean;
  allowedTeamKeys: string[]; // Canonical lowercase team IDs & fallback lowercase aliases
  allowedTeamIds: string[]; // Canonical team IDs matched against TeamDefinition
  allowedTeamCodes: string[]; // Uppercase team codes matched against TeamDefinition
  allowedProfileCodes: string[]; // Uppercase profile codes
}

export interface ResolvedLeaderboardVisibilityScope {
  isInactiveRole: boolean;
  mode: TeamVisibilityMode;
  isAllTeams: boolean;
  ownTeamKeys: string[];
  extraTeamKeys: string[];
  allowedTeamKeys: string[];
  allowedTeamIds: string[];
  allowedTeamCodes: string[];
}

export interface ScopeTargetEntity {
  teamId?: string;
  team?: string;
  teamName?: string;
  department?: string;
  profileCode?: string;
  assignedProfiles?: string[];
  salesAssignedProfiles?: string[];
  assignedTeams?: string[];
  managerId?: string;
}

/**
 * Storage helpers
 */
function getRolesFromStorage(): AppRole[] {
  try {
    const raw = localStorage.getItem(LS_ROLES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Failed to parse cached roles:', e);
  }
  return DEFAULT_APP_ROLES;
}

function saveRolesToStorage(roles: AppRole[]): void {
  try {
    localStorage.setItem(LS_ROLES_KEY, JSON.stringify(roles));
  } catch (e) {
    console.warn('Failed to cache roles in localStorage:', e);
  }
}

export class PermissionService {
  private static cachedRoles: AppRole[] = [];
  private static isInitialized = false;
  private static initPromise: Promise<AppRole[]> | null = null;
  private static roleSubscribers = new Set<(roles: AppRole[]) => void>();
  private static sharedRolesUnsub: Unsubscribe | null = null;

  public static getCachedRolesSync(): AppRole[] {
    return this.cachedRoles.length > 0 ? this.cachedRoles : getRolesFromStorage();
  }

  /**
   * Normalize a team identifier (id, code, or name) into a canonical lowercase team key.
   */
  public static normalizeTeamKey(
    raw: string | undefined | null,
    teams: TeamDefinition[] = []
  ): string {
    const v = String(raw || '').trim().toLowerCase();
    if (!v || v === 'all') return '';

    if (teams.length > 0) {
      const matched = teams.find(
        (t) =>
          t.id.toLowerCase() === v ||
          t.code.toLowerCase() === v ||
          t.name.toLowerCase() === v
      );
      if (matched) return matched.id.toLowerCase();
    }

    if (v === 'it team' || v === 'it' || v === 'it sales') return 'it';
    if (v === 'smm team' || v === 'smm' || v === 'smm sales') return 'smm';
    if (v.endsWith(' team')) {
      const stripped = v.slice(0, -5).trim();
      if (stripped) {
        if (teams.length > 0) {
          const matchedStripped = teams.find(
            (t) =>
              t.id.toLowerCase() === stripped ||
              t.code.toLowerCase() === stripped ||
              t.name.toLowerCase() === stripped
          );
          if (matchedStripped) return matchedStripped.id.toLowerCase();
        }
        return stripped;
      }
    }
    return v;
  }

  public static normalizeProfileCode(raw: string | undefined | null): string {
    const v = String(raw || '').trim().toUpperCase();
    if (!v || v === 'ALL') return '';
    return v;
  }

  /**
   * Resolve role object for a user by role ID (slug or name fallback)
   */
  public static resolveRoleForUser(
    user: { role?: string } | null | undefined,
    providedRoles?: AppRole[]
  ): AppRole | undefined {
    if (!user) return undefined;
    const roles =
      providedRoles && providedRoles.length > 0
        ? providedRoles
        : this.getCachedRolesSync();

    const rawRoleId = (user.role || 'team_member').trim();
    const roleId = rawRoleId.toLowerCase().replace(/[\s-]+/g, '_');

    const matched = roles.find((r) => {
      const rId = r.id.toLowerCase().trim();
      const rNameSlug = r.name.toLowerCase().trim().replace(/[\s-]+/g, '_');
      return rId === roleId || rId === rawRoleId.toLowerCase() || rNameSlug === roleId;
    });

    if (matched) return matched;

    return DEFAULT_APP_ROLES.find((r) => r.id.toLowerCase() === roleId);
  }

  /**
   * Initialize roles from Firestore and LocalStorage (read-only, never overwrites DB)
   */
  public static async initializeRoles(force = false): Promise<AppRole[]> {
    if (!force && this.isInitialized && this.cachedRoles.length > 0) {
      return this.cachedRoles;
    }

    if (!auth.currentUser) {
      const local = getRolesFromStorage();
      this.cachedRoles = local;
      this.isInitialized = true;
      return local;
    }

    if (this.initPromise && !force) {
      return this.initPromise;
    }

    const promise = (async () => {
      try {
        const rolesCol = collection(db, 'roles');
        const snap = await getDocs(rolesCol);

        if (!snap.empty) {
          const fetched: AppRole[] = [];
          snap.forEach((d) => {
            fetched.push(d.data() as AppRole);
          });

          for (const defaultRole of DEFAULT_APP_ROLES) {
            const foundIndex = fetched.findIndex((r) => r.id === defaultRole.id);
            if (foundIndex === -1) {
              fetched.push(defaultRole);
            }
          }

          const sorted = this.sortRoles(fetched);
          this.cachedRoles = sorted;
          saveRolesToStorage(sorted);
          this.isInitialized = true;
          return sorted;
        } else {
          const sorted = this.sortRoles(DEFAULT_APP_ROLES);
          this.cachedRoles = sorted;
          saveRolesToStorage(sorted);
          this.isInitialized = true;
          return sorted;
        }
      } catch (error) {
        if (isFirestorePermissionError(error)) {
          handleFirestoreError(error, OperationType.LIST, 'roles');
        }
        console.warn('Firebase error initializing roles, using local fallback:', error);
        const local = getRolesFromStorage();
        this.cachedRoles = local;
        this.isInitialized = true;
        return local;
      } finally {
        if (this.initPromise === promise) {
          this.initPromise = null;
        }
      }
    })();

    this.initPromise = promise;
    return promise;
  }

  /**
   * Subscribe to real-time role updates (shared single Firestore listener)
   */
  public static subscribeToRoles(callback: (roles: AppRole[]) => void): Unsubscribe {
    this.roleSubscribers.add(callback);

    if (!auth.currentUser) {
      callback(this.cachedRoles.length > 0 ? this.cachedRoles : getRolesFromStorage());
      return () => {
        this.roleSubscribers.delete(callback);
      };
    }

    if (!this.sharedRolesUnsub) {
      try {
        const rolesCol = collection(db, 'roles');
        this.sharedRolesUnsub = onSnapshot(
          rolesCol,
          (snapshot) => {
            const roles: AppRole[] = [];
            snapshot.forEach((docSnap) => {
              roles.push(docSnap.data() as AppRole);
            });

            if (roles.length > 0) {
              for (const defaultRole of DEFAULT_APP_ROLES) {
                if (!roles.some((r) => r.id === defaultRole.id)) {
                  roles.push(defaultRole);
                }
              }
              const sorted = this.sortRoles(roles);
              this.cachedRoles = sorted;
              saveRolesToStorage(sorted);
              this.roleSubscribers.forEach((cb) => cb(sorted));
            } else {
              const fallback = this.cachedRoles.length > 0 ? this.cachedRoles : DEFAULT_APP_ROLES;
              this.roleSubscribers.forEach((cb) => cb(fallback));
            }
          },
          (error) => {
            if (isFirestorePermissionError(error)) {
              handleFirestoreError(error, OperationType.LIST, 'roles');
            }
            console.warn('Firestore roles subscription error:', error);
            const fallback = this.cachedRoles.length > 0 ? this.cachedRoles : getRolesFromStorage();
            this.roleSubscribers.forEach((cb) => cb(fallback));
          }
        );
      } catch (e) {
        console.warn('Failed to attach roles onSnapshot:', e);
        callback(this.cachedRoles.length > 0 ? this.cachedRoles : getRolesFromStorage());
      }
    } else if (this.cachedRoles.length > 0) {
      callback(this.cachedRoles);
    }

    return () => {
      this.roleSubscribers.delete(callback);
      if (this.roleSubscribers.size === 0 && this.sharedRolesUnsub) {
        this.sharedRolesUnsub();
        this.sharedRolesUnsub = null;
      }
    };
  }

  public static async getRoles(force = false): Promise<AppRole[]> {
    if (!force && this.cachedRoles.length > 0) {
      return this.cachedRoles;
    }
    return this.initializeRoles(force);
  }

  public static async getRoleById(roleId: string): Promise<AppRole | undefined> {
    const roles = await this.getRoles();
    return roles.find((r) => r.id === roleId);
  }

  /**
   * Authoritatively resolve the actor's database record and roles by UID.
   * Never trusts client-supplied role, teamId, profileCode, or assignment lists.
   */
  public static async resolveAuthoritativeActor(
    actor: { uid?: string; id?: string; userId?: string; email?: string; name?: string; role?: string } | null | undefined
  ): Promise<{ user: UserProfile; roles: AppRole[] }> {
    if (!actor || (!actor.uid && !actor.id && !actor.userId)) {
      throw new Error('403 Forbidden\nAuthentication required to perform this action.');
    }

    const { DataService } = await import('./dataService');
    const [users, roles] = await Promise.all([DataService.getUsers(), this.getRoles()]);

    const actorUid = String(actor.uid || '').trim();
    const actorId = String(actor.id || '').trim();
    const actorUserId = String(actor.userId || '').trim();

    const dbUser = users.find(
      (u) =>
        (actorUid &&
          (u.uid === actorUid ||
            u.authUid === actorUid ||
            u.legacyUid === actorUid ||
            u.legacyDocId === actorUid)) ||
        (actorId && (u.uid === actorId || u.userId === actorId || u.legacyUid === actorId || u.legacyDocId === actorId)) ||
        (actorUserId && u.userId === actorUserId)
    );

    if (!dbUser) {
      throw new Error('403 Forbidden\nAuthenticated user profile could not be verified.');
    }

    if (dbUser.status !== 'active' && !isUserSuperAdmin(dbUser)) {
      throw new Error('403 Forbidden\nYour account is not active.');
    }

    if (!isUserSuperAdmin(dbUser)) {
      const role = this.resolveRoleForUser(dbUser, roles);
      if (!role || role.status === 'inactive') {
        throw new Error('403 Forbidden\nYour assigned role is inactive or no longer valid.');
      }
    }

    return { user: dbUser, roles };
  }

  /**
   * Create or update a role (Super Admin only, verified against DB user by UID).
   */
  public static async saveRole(
    roleData: Partial<AppRole> & { id: string; name: string },
    actor: { uid: string; name: string; email?: string; role?: string }
  ): Promise<AppRole> {
    const { user: authActor, roles } = await this.resolveAuthoritativeActor(actor);

    if (!isUserSuperAdmin(authActor)) {
      throw new Error('403 Forbidden\nYou do not have permission to access this feature.');
    }

    const normalizedId = roleData.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const existingIndex = roles.findIndex((r) => r.id === normalizedId);
    const existing = existingIndex >= 0 ? roles[existingIndex] : null;

    let finalPermissions = roleData.permissions || existing?.permissions || {};
    if (normalizedId === 'super_admin') {
      finalPermissions = createOmnipotentPermissions();
    }

    const rawScopeType: RoleScopeType =
      normalizedId === 'super_admin'
        ? 'global'
        : roleData.scopeType || existing?.scopeType || 'global';

    const rawTeams =
      rawScopeType === 'team' || rawScopeType === 'both'
        ? roleData.assignedTeams ?? existing?.assignedTeams ?? []
        : [];
    const rawProfiles =
      rawScopeType === 'profile' || rawScopeType === 'both'
        ? roleData.assignedProfiles ?? existing?.assignedProfiles ?? []
        : [];

    const assignedTeams = Array.from(
      new Set(rawTeams.map((t) => String(t).trim().toLowerCase()).filter(Boolean))
    );
    const assignedProfiles = Array.from(
      new Set(rawProfiles.map((p) => String(p).trim().toUpperCase()).filter(Boolean))
    );

    const now = new Date().toISOString();
    const updatedRole: AppRole = {
      id: normalizedId,
      name: roleData.name.trim(),
      description: roleData.description ?? existing?.description ?? '',
      status: normalizedId === 'super_admin' ? 'active' : roleData.status || existing?.status || 'active',
      isSystem: existing?.isSystem ?? roleData.isSystem ?? false,
      scopeType: rawScopeType,
      assignedTeams,
      assignedProfiles,
      permissions: finalPermissions,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      createdBy: existing?.createdBy || authActor.name,
      updatedBy: authActor.name,
    };

    try {
      await setDoc(doc(db, 'roles', updatedRole.id), updatedRole);
    } catch (e) {
      console.warn('Firestore error saving role, using local storage fallback:', e);
    }

    const updatedList =
      existingIndex >= 0
        ? roles.map((r) => (r.id === updatedRole.id ? updatedRole : r))
        : [...roles, updatedRole];

    const sorted = this.sortRoles(updatedList);
    this.cachedRoles = sorted;
    saveRolesToStorage(sorted);

    try {
      const { DataService } = await import('./dataService');
      await DataService.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role || 'super_admin',
        action: existing ? 'UPDATE_ROLE' : 'CREATE_ROLE',
        entityType: 'settings',
        entityId: updatedRole.id,
        details: `${authActor.name} ${existing ? 'updated' : 'created'} role "${updatedRole.name}" (${updatedRole.id}) [scope=${updatedRole.scopeType}, teams=${assignedTeams.join(',') || 'all'}, profiles=${assignedProfiles.join(',') || 'all'}, status=${updatedRole.status}].`,
        oldValue: existing
          ? {
              name: existing.name,
              status: existing.status,
              scopeType: existing.scopeType || 'global',
              assignedTeams: existing.assignedTeams || [],
              assignedProfiles: existing.assignedProfiles || [],
            }
          : null,
        newValue: {
          name: updatedRole.name,
          status: updatedRole.status,
          scopeType: updatedRole.scopeType,
          assignedTeams: updatedRole.assignedTeams,
          assignedProfiles: updatedRole.assignedProfiles,
        },
      });
    } catch (auditErr) {
      console.warn('Failed to write audit log for role save:', auditErr);
    }

    return updatedRole;
  }

  /**
   * Delete a custom role (Super Admin only, verified against DB user by UID).
   */
  public static async deleteRole(
    roleId: string,
    actor: { uid: string; name: string; email?: string; role?: string }
  ): Promise<boolean> {
    const { user: authActor, roles } = await this.resolveAuthoritativeActor(actor);

    if (!isUserSuperAdmin(authActor)) {
      throw new Error('403 Forbidden\nYou do not have permission to access this feature.');
    }

    const targetRole = roles.find((r) => r.id === roleId);
    if (!targetRole) {
      throw new Error(`Role "${roleId}" not found.`);
    }

    if (
      targetRole.isSystem ||
      roleId === 'super_admin' ||
      roleId === 'admin' ||
      roleId === 'team_member' ||
      roleId === 'sales_member' ||
      roleId === 'viewer'
    ) {
      throw new Error(
        `Cannot delete built-in system role "${targetRole.name}". You may deactivate it instead.`
      );
    }

    const { DataService } = await import('./dataService');
    const users = await DataService.getUsers();
    const assignedUsers = users.filter((u) => u.role === roleId);
    if (assignedUsers.length > 0) {
      throw new Error(
        `Cannot delete role "${targetRole.name}". There are ${assignedUsers.length} user(s) currently assigned to this role. Reassign them first.`
      );
    }

    try {
      await deleteDoc(doc(db, 'roles', roleId));
    } catch (e) {
      console.warn('Firestore error deleting role:', e);
    }

    const filtered = roles.filter((r) => r.id !== roleId);
    this.cachedRoles = filtered;
    saveRolesToStorage(filtered);

    try {
      await DataService.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role || 'super_admin',
        action: 'DELETE_ROLE',
        entityType: 'settings',
        entityId: roleId,
        details: `${authActor.name} deleted custom role "${targetRole.name}" (${roleId}).`,
        oldValue: targetRole,
        newValue: null,
      });
    } catch (auditErr) {
      console.warn('Failed to write audit log for role delete:', auditErr);
    }

    return true;
  }

  // =========================================================================
  // PERMISSION EVALUATION ENGINE
  // =========================================================================

  public static checkUserPermission(
    user: UserProfile | null | undefined,
    sectionId: string,
    action: PermissionAction = 'view',
    providedRoles?: AppRole[]
  ): boolean {
    if (!user) return false;

    if (user.status && user.status !== 'active' && !isUserSuperAdmin(user)) {
      return false;
    }

    // 1. Super Admin unrestricted omnipotent access
    if (isUserSuperAdmin(user)) {
      return true;
    }

    // 2. Strict Super Admin protection for Roles & Permissions
    if (sectionId === 'admin.roles_permissions') {
      return false;
    }

    // 3. Verify role exists and is active BEFORE overrides
    const role = this.resolveRoleForUser(user, providedRoles);
    if (!role || role.status === 'inactive') {
      return false;
    }

    // 4. User-specific overrides (denied takes precedence over allowed)
    if (user.permissionOverride) {
      const deniedActions = user.permissionOverride.denied?.[sectionId];
      if (deniedActions && deniedActions.includes(action)) {
        return false;
      }

      const allowedActions = user.permissionOverride.allowed?.[sectionId];
      if (allowedActions && allowedActions.includes(action)) {
        return true;
      }
    }

    // 5. Role permission matrix lookup
    const secPerms = role.permissions?.[sectionId];
    if (!secPerms) return false;
    return secPerms[action] === true;
  }

  public static canAccessSection(
    user: UserProfile | null | undefined,
    sectionId: string,
    providedRoles?: AppRole[]
  ): boolean {
    return this.checkUserPermission(user, sectionId, 'view', providedRoles);
  }

  public static canAccessModule(
    user: UserProfile | null | undefined,
    module: SystemModule,
    providedRoles?: AppRole[]
  ): boolean {
    if (!user) return false;
    if (isUserSuperAdmin(user)) return true;

    const sections = SYSTEM_MODULE_SECTIONS.filter((s) => s.module === module);
    return sections.some((s) => this.checkUserPermission(user, s.id, 'view', providedRoles));
  }

  public static enforcePermission(
    user: UserProfile | null | undefined,
    sectionId: string,
    action: PermissionAction = 'view',
    providedRoles?: AppRole[]
  ): void {
    const isAllowed = this.checkUserPermission(user, sectionId, action, providedRoles);
    if (!isAllowed) {
      const errorMsg = '403 Forbidden\nYou do not have permission to access this feature.';
      console.error(errorMsg, { user: user?.email, role: user?.role, sectionId, action });
      throw new Error(errorMsg);
    }
  }

  // =========================================================================
  // TEAM-WISE & PROFILE-WISE DATA SCOPE ENGINE
  // =========================================================================

  /**
   * Resolve the authoritative team/profile data scope for a user.
   * Inactive roles or unknown roles fail closed (no access).
   * Roles with scopeType 'both' enforce team AND profile intersection.
   */
  public static resolveUserDataScope(
    user: UserProfile | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): ResolvedUserDataScope {
    const emptyScope: ResolvedUserDataScope = {
      isUnrestricted: false,
      isInactiveRole: true,
      roleId: '',
      roleName: 'Unauthorized',
      scopeType: 'both',
      restrictByTeam: true,
      restrictByProfile: true,
      allowedTeamKeys: [],
      allowedTeamIds: [],
      allowedTeamCodes: [],
      allowedProfileCodes: [],
    };

    if (!user) return emptyScope;

    if (user.status && user.status !== 'active' && !isUserSuperAdmin(user)) {
      return emptyScope;
    }

    if (isUserSuperAdmin(user)) {
      return {
        isUnrestricted: true,
        isInactiveRole: false,
        roleId: 'super_admin',
        roleName: 'Super Admin',
        scopeType: 'global',
        restrictByTeam: false,
        restrictByProfile: false,
        allowedTeamKeys: [],
        allowedTeamIds: [],
        allowedTeamCodes: [],
        allowedProfileCodes: [],
      };
    }

    const role = this.resolveRoleForUser(user, providedRoles);
    if (!role || role.status === 'inactive') {
      return {
        ...emptyScope,
        roleId: user.role || '',
        roleName: role?.name || user.role || 'Inactive Role',
      };
    }

    let scopeType: RoleScopeType = role.scopeType || 'global';
    // Built-in standard member roles default to own-team data scope even if legacy DB role doc says 'global'
    if ((role.id === 'team_member' || role.id === 'sales_member') && scopeType === 'global') {
      scopeType = 'team';
    }

    if (scopeType === 'global') {
      return {
        isUnrestricted: true,
        isInactiveRole: false,
        roleId: role.id,
        roleName: role.name,
        scopeType: 'global',
        restrictByTeam: false,
        restrictByProfile: false,
        allowedTeamKeys: [],
        allowedTeamIds: [],
        allowedTeamCodes: [],
        allowedProfileCodes: [],
      };
    }

    const restrictByTeam = scopeType === 'team' || scopeType === 'both';
    const restrictByProfile = scopeType === 'profile' || scopeType === 'both';

    // 1. Resolve Allowed Teams
    let resolvedTeamKeys: string[] = [];
    if (restrictByTeam) {
      const roleTeamKeys = Array.from(
        new Set(
          (role.assignedTeams || [])
            .map((t) => this.normalizeTeamKey(t, teams))
            .filter(Boolean)
        )
      );

      const userExplicitTeams = Array.from(
        new Set(
          (user.assignedTeams || [])
            .map((t) => this.normalizeTeamKey(t, teams))
            .filter(Boolean)
        )
      );

      const userFallbackTeams = Array.from(
        new Set(
          [user.teamId, user.team, user.department, user.salesDepartment]
            .map((t) => this.normalizeTeamKey(t, teams))
            .filter(Boolean)
        )
      );

      if (roleTeamKeys.length > 0 && userExplicitTeams.length > 0) {
        const intersected = roleTeamKeys.filter((rk) => userExplicitTeams.includes(rk));
        // If user has a subset of the role's teams, respect the subset; otherwise enforce role teams
        resolvedTeamKeys = intersected.length > 0 ? intersected : roleTeamKeys;
      } else if (roleTeamKeys.length > 0) {
        resolvedTeamKeys = roleTeamKeys;
      } else if (userExplicitTeams.length > 0) {
        resolvedTeamKeys = userExplicitTeams;
      } else {
        resolvedTeamKeys = userFallbackTeams;
      }
    }

    // 2. Resolve Allowed Profiles
    let resolvedProfileCodes: string[] = [];
    if (restrictByProfile) {
      const roleProfiles = Array.from(
        new Set(
          (role.assignedProfiles || [])
            .map((p) => this.normalizeProfileCode(p))
            .filter(Boolean)
        )
      );

      const userExplicitProfiles = Array.from(
        new Set(
          (user.assignedProfiles && user.assignedProfiles.length > 0
            ? user.assignedProfiles
            : user.salesAssignedProfiles || []
          )
            .map((p) => this.normalizeProfileCode(p))
            .filter(Boolean)
        )
      );

      const userFallbackProfiles = Array.from(
        new Set(
          [user.profileCode, user.salesProfileCode]
            .map((p) => this.normalizeProfileCode(p))
            .filter(Boolean)
        )
      );

      if (roleProfiles.length > 0 && userExplicitProfiles.length > 0) {
        const intersected = roleProfiles.filter((rp) => userExplicitProfiles.includes(rp));
        resolvedProfileCodes = intersected.length > 0 ? intersected : roleProfiles;
      } else if (roleProfiles.length > 0) {
        resolvedProfileCodes = roleProfiles;
      } else if (userExplicitProfiles.length > 0) {
        resolvedProfileCodes = userExplicitProfiles;
      } else {
        resolvedProfileCodes = userFallbackProfiles;
      }

      // If role also has teams restricted and profile defs are available, ensure profile codes are validated clean
      void profiles;
    }

    const matchedTeamDefs = teams.filter((t) => {
      const tid = t.id.toLowerCase();
      const tcode = t.code.toLowerCase();
      const tname = t.name.toLowerCase();
      return resolvedTeamKeys.some((k) => k === tid || k === tcode || k === tname);
    });

    const expandedTeamKeys = Array.from(
      new Set([
        ...resolvedTeamKeys,
        ...matchedTeamDefs.map((t) => t.id.toLowerCase()),
        ...matchedTeamDefs.map((t) => t.code.toLowerCase()),
      ])
    );

    return {
      isUnrestricted: false,
      isInactiveRole: false,
      roleId: role.id,
      roleName: role.name,
      scopeType,
      restrictByTeam,
      restrictByProfile,
      allowedTeamKeys: expandedTeamKeys,
      allowedTeamIds: matchedTeamDefs.map((t) => t.id),
      allowedTeamCodes: matchedTeamDefs.map((t) => t.code.toUpperCase()),
      allowedProfileCodes: resolvedProfileCodes,
    };
  }

  /**
   * Check whether a target entity satisfies the user's resolved data scope.
   * When restrictByTeam AND restrictByProfile are active, BOTH must match.
   */
  public static matchesEntityScope(
    scope: ResolvedUserDataScope,
    entity: ScopeTargetEntity | null | undefined,
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    if (scope.isInactiveRole) return false;
    if (scope.isUnrestricted) return true;
    if (!entity) return false;

    if (scope.restrictByTeam) {
      if (scope.allowedTeamKeys.length === 0) return false;

      const candidateTeams: string[] = [
        entity.teamId || '',
        entity.team || '',
        entity.teamName || '',
        entity.department || '',
        ...(entity.assignedTeams || []),
      ]
        .map((t) => this.normalizeTeamKey(t, teams))
        .filter(Boolean);

      // Infer team from profileCode if no explicit team string matched
      if (candidateTeams.length === 0 && entity.profileCode && profiles.length > 0) {
        const pCode = this.normalizeProfileCode(entity.profileCode);
        const prof = profiles.find((p) => p.code.toUpperCase() === pCode);
        if (prof?.teamId) {
          candidateTeams.push(this.normalizeTeamKey(prof.teamId, teams));
        }
      }

      const teamMatches = candidateTeams.some((tk) => scope.allowedTeamKeys.includes(tk));
      if (!teamMatches) return false;
    }

    if (scope.restrictByProfile) {
      if (scope.allowedProfileCodes.length === 0) return false;

      const candidateProfiles: string[] = [
        entity.profileCode || '',
        ...(entity.assignedProfiles || []),
        ...(entity.salesAssignedProfiles || []),
      ]
        .map((p) => this.normalizeProfileCode(p))
        .filter(Boolean);

      const profileMatches = candidateProfiles.some((pc) =>
        scope.allowedProfileCodes.includes(pc)
      );
      if (!profileMatches) return false;
    }

    return true;
  }

  public static canAccessTeam(
    user: UserProfile | null | undefined,
    teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return false;
    if (scope.isUnrestricted || !scope.restrictByTeam) return true;
    if (!teamOrId) return false;

    const key =
      typeof teamOrId === 'string'
        ? this.normalizeTeamKey(teamOrId, teams)
        : this.normalizeTeamKey(teamOrId.id || teamOrId.code || teamOrId.name, teams);

    if (!key) return false;
    return scope.allowedTeamKeys.includes(key);
  }

  public static canAccessProfile(
    user: UserProfile | null | undefined,
    profileCode: string | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return false;
    if (scope.isUnrestricted) return true;

    const normCode = this.normalizeProfileCode(profileCode);
    if (!normCode) return false;

    if (scope.restrictByProfile && !scope.allowedProfileCodes.includes(normCode)) {
      return false;
    }

    if (scope.restrictByTeam) {
      const prof = profiles.find((p) => p.code.toUpperCase() === normCode);
      if (prof) {
        const teamKey = this.normalizeTeamKey(prof.teamId || prof.teamName, teams);
        if (teamKey && !scope.allowedTeamKeys.includes(teamKey)) {
          return false;
        }
      }
    }

    return true;
  }

  public static canAccessTargetEntity(
    user: UserProfile | null | undefined,
    entity: ScopeTargetEntity | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    return this.matchesEntityScope(scope, entity, teams, profiles);
  }

  public static filterTeamsByScope(
    user: UserProfile | null | undefined,
    teams: TeamDefinition[],
    providedRoles?: AppRole[],
    profiles: ProfileDefinitionConfig[] = []
  ): TeamDefinition[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return teams;

    if (scope.restrictByTeam) {
      return teams.filter((t) => {
        const key = this.normalizeTeamKey(t.id || t.code, teams);
        return scope.allowedTeamKeys.includes(key);
      });
    }

    // Profile-only restricted role: only show teams that own at least one allowed profile
    if (scope.restrictByProfile && profiles.length > 0) {
      const allowedTeamKeysFromProfiles = new Set(
        profiles
          .filter((p) => scope.allowedProfileCodes.includes(p.code.toUpperCase()))
          .map((p) => this.normalizeTeamKey(p.teamId || p.teamName, teams))
          .filter(Boolean)
      );
      if (allowedTeamKeysFromProfiles.size > 0) {
        return teams.filter((t) =>
          allowedTeamKeysFromProfiles.has(this.normalizeTeamKey(t.id || t.code, teams))
        );
      }
    }

    return teams;
  }

  public static filterProfilesByScope(
    user: UserProfile | null | undefined,
    profiles: ProfileDefinitionConfig[],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = []
  ): ProfileDefinitionConfig[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return profiles;

    return profiles.filter((p) => {
      if (scope.restrictByProfile && !scope.allowedProfileCodes.includes(p.code.toUpperCase())) {
        return false;
      }
      if (scope.restrictByTeam) {
        const teamKey = this.normalizeTeamKey(p.teamId || p.teamName, teams);
        if (!teamKey || !scope.allowedTeamKeys.includes(teamKey)) {
          return false;
        }
      }
      return true;
    });
  }

  public static filterUsersByScope(
    user: UserProfile | null | undefined,
    users: UserProfile[],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): UserProfile[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return users;

    return users.filter((u) => {
      // Never leak Super Admin records to scoped sub-managers when managing unless needed?
      // Keep strict team/profile match so scoped managers see members matching their team/profile scope
      return this.matchesEntityScope(
        scope,
        {
          teamId: u.teamId,
          team: u.team,
          department: u.department,
          profileCode: u.profileCode,
          assignedProfiles: u.assignedProfiles,
          salesAssignedProfiles: u.salesAssignedProfiles,
          assignedTeams: u.assignedTeams,
        },
        teams,
        profiles
      );
    });
  }

  public static filterPMRecordsByScope(
    user: UserProfile | null | undefined,
    records: PerformanceRecord[],
    users: UserProfile[] = [],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): PerformanceRecord[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return records;

    return records.filter((rec) => {
      const owner = users.find(
        (u) =>
          u.uid === rec.userId ||
          u.userId === rec.userId ||
          (u.legacyUid && u.legacyUid === rec.userId) ||
          (u.legacyDocId && u.legacyDocId === rec.userId)
      );
      const effectiveTeamId = rec.teamId || owner?.teamId;
      const effectiveTeam = rec.teamName || owner?.team;
      const effectiveDept = rec.department || owner?.department;
      const effectiveProfile = rec.profileCode || owner?.profileCode;

      return this.matchesEntityScope(
        scope,
        {
          teamId: effectiveTeamId,
          team: effectiveTeam,
          teamName: rec.teamName,
          department: effectiveDept,
          profileCode: effectiveProfile,
          assignedProfiles: owner?.assignedProfiles,
          assignedTeams: owner?.assignedTeams,
        },
        teams,
        profiles
      );
    });
  }

  public static filterSalesEmployeesByScope(
    user: UserProfile | null | undefined,
    employees: SalesEmployee[],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): SalesEmployee[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return employees;

    return employees.filter((emp) =>
      this.matchesEntityScope(
        scope,
        {
          team: emp.department,
          department: emp.department,
          profileCode: emp.profileCode,
          assignedProfiles: emp.assignedProfiles,
        },
        teams,
        profiles
      )
    );
  }

  public static filterSalesRecordsByScope(
    user: UserProfile | null | undefined,
    records: SalesPerformanceRecord[],
    employees: SalesEmployee[] = [],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): SalesPerformanceRecord[] {
    const scope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return [];
    if (scope.isUnrestricted) return records;

    return records.filter((rec) => {
      const emp = employees.find(
        (e) =>
          e.id === rec.employeeId ||
          (e.userId && e.userId === rec.employeeId) ||
          e.email.toLowerCase() === (rec.employeeId || '').toLowerCase()
      );
      return this.matchesEntityScope(
        scope,
        {
          team: rec.department || emp?.department,
          department: rec.department || emp?.department,
          profileCode: rec.profileCode || emp?.profileCode,
          assignedProfiles: emp?.assignedProfiles,
        },
        teams,
        profiles
      );
    });
  }

  // =========================================================================
  // TEAM-WISE LEADERBOARD & ACHIEVEMENT VISIBILITY ENGINE
  // =========================================================================

  private static expandTeamKeys(
    rawKeys: string[],
    teams: TeamDefinition[] = []
  ): { keys: string[]; ids: string[]; codes: string[] } {
    const normKeys = Array.from(
      new Set(rawKeys.map((k) => this.normalizeTeamKey(k, teams)).filter(Boolean))
    );
    const matchedDefs = teams.filter((t) => {
      const tid = t.id.toLowerCase();
      const tcode = t.code.toLowerCase();
      const tname = t.name.toLowerCase();
      return normKeys.some((k) => k === tid || k === tcode || k === tname);
    });
    const keys = Array.from(
      new Set([
        ...normKeys,
        ...matchedDefs.map((t) => t.id.toLowerCase()),
        ...matchedDefs.map((t) => t.code.toLowerCase()),
      ])
    );
    return {
      keys,
      ids: matchedDefs.map((t) => t.id),
      codes: matchedDefs.map((t) => t.code.toUpperCase()),
    };
  }

  /**
   * Resolve which teams' leaderboards, winners, and achievements a user can view.
   * - Super Admin: always 'all'
   * - Team Managers (team / both / profile scoped) & Standard Members (team_member / sales_member):
   *   default to 'own_only' unless Super Admin explicitly grants 'custom' teams or 'all'.
   * - Global Admin / Viewer: 'all' by default unless Super Admin restricts via leaderboardVisibilityMode.
   */
  public static resolveLeaderboardVisibilityScope(
    user: UserProfile | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): ResolvedLeaderboardVisibilityScope {
    const empty: ResolvedLeaderboardVisibilityScope = {
      isInactiveRole: true,
      mode: 'own_only',
      isAllTeams: false,
      ownTeamKeys: [],
      extraTeamKeys: [],
      allowedTeamKeys: [],
      allowedTeamIds: [],
      allowedTeamCodes: [],
    };

    if (!user) return empty;
    if (user.status && user.status !== 'active' && !isUserSuperAdmin(user)) {
      return empty;
    }

    const allActiveTeams = teams.filter((t) => t.isActive !== false);
    const allExpanded = this.expandTeamKeys(
      allActiveTeams.map((t) => t.id),
      teams
    );

    if (isUserSuperAdmin(user)) {
      return {
        isInactiveRole: false,
        mode: 'all',
        isAllTeams: true,
        ownTeamKeys: allExpanded.keys,
        extraTeamKeys: [],
        allowedTeamKeys: allExpanded.keys,
        allowedTeamIds: allExpanded.ids,
        allowedTeamCodes: allExpanded.codes,
      };
    }

    const role = this.resolveRoleForUser(user, providedRoles);
    if (!role || role.status === 'inactive') {
      return empty;
    }

    const dataScope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    if (dataScope.isInactiveRole) {
      return empty;
    }

    const managedTeams = this.getManagedTeams(user, teams);
    const rawOwnCandidates: string[] = [];

    if (dataScope.restrictByTeam) {
      rawOwnCandidates.push(...dataScope.allowedTeamKeys);
    } else if (dataScope.restrictByProfile && profiles.length > 0) {
      profiles
        .filter((p) => dataScope.allowedProfileCodes.includes(p.code.toUpperCase()))
        .forEach((p) => {
          if (p.teamId) rawOwnCandidates.push(p.teamId);
          if (p.teamName) rawOwnCandidates.push(p.teamName);
        });
    }

    if (rawOwnCandidates.length === 0) {
      if (user.teamId) rawOwnCandidates.push(user.teamId);
      if (user.team) rawOwnCandidates.push(user.team);
      if (user.department) rawOwnCandidates.push(user.department);
      if (user.salesDepartment) rawOwnCandidates.push(user.salesDepartment);
      if (Array.isArray(user.assignedTeams)) rawOwnCandidates.push(...user.assignedTeams);
      managedTeams.forEach((mt) => rawOwnCandidates.push(mt.id));

      // Infer team from primary profileCode if user team strings were empty
      const profCode = this.normalizeProfileCode(user.profileCode || user.salesProfileCode);
      if (profCode && profiles.length > 0) {
        const matchedProf = profiles.find((p) => p.code.toUpperCase() === profCode);
        if (matchedProf?.teamId) rawOwnCandidates.push(matchedProf.teamId);
      }
    } else {
      // Also include any team explicitly managed by this user
      managedTeams.forEach((mt) => rawOwnCandidates.push(mt.id));
    }

    const ownExpanded = this.expandTeamKeys(rawOwnCandidates, teams);
    const extraExpanded = this.expandTeamKeys(user.visibleLeaderboardTeams || [], teams);
    const isStandardMemberRole = role.id === 'team_member' || role.id === 'sales_member';

    const explicitMode = user.leaderboardVisibilityMode;
    let effectiveMode: TeamVisibilityMode;
    if (explicitMode === 'all' || explicitMode === 'custom' || explicitMode === 'own_only') {
      effectiveMode = explicitMode;
    } else if (dataScope.isUnrestricted && !isStandardMemberRole) {
      effectiveMode = 'all';
    } else {
      effectiveMode = 'own_only';
    }

    if (effectiveMode === 'all') {
      return {
        isInactiveRole: false,
        mode: 'all',
        isAllTeams: true,
        ownTeamKeys: ownExpanded.keys,
        extraTeamKeys: extraExpanded.keys,
        allowedTeamKeys: allExpanded.keys,
        allowedTeamIds: allExpanded.ids,
        allowedTeamCodes: allExpanded.codes,
      };
    }

    const combinedRaw =
      effectiveMode === 'custom'
        ? [...ownExpanded.keys, ...extraExpanded.keys]
        : [...ownExpanded.keys];
    const combinedExpanded = this.expandTeamKeys(combinedRaw, teams);

    return {
      isInactiveRole: false,
      mode: effectiveMode,
      isAllTeams: false,
      ownTeamKeys: ownExpanded.keys,
      extraTeamKeys: extraExpanded.keys,
      allowedTeamKeys: combinedExpanded.keys,
      allowedTeamIds: combinedExpanded.ids,
      allowedTeamCodes: combinedExpanded.codes,
    };
  }

  public static canViewTeamLeaderboard(
    user: UserProfile | null | undefined,
    teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return false;

    const rawStr =
      typeof teamOrId === 'string'
        ? teamOrId.trim().toLowerCase()
        : String(teamOrId?.id || teamOrId?.code || teamOrId?.name || '').trim().toLowerCase();

    if (!rawStr || rawStr === 'all' || rawStr === 'active') {
      return lbScope.isAllTeams;
    }

    if (lbScope.isAllTeams) return true;

    const key = this.normalizeTeamKey(rawStr, teams);
    if (!key) return false;
    return lbScope.allowedTeamKeys.includes(key);
  }

  public static assertCanViewTeamLeaderboard(
    user: UserProfile | null | undefined,
    teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): void {
    if (!this.canViewTeamLeaderboard(user, teamOrId, providedRoles, teams, profiles)) {
      throw new Error(
        '403 Forbidden: You do not have permission to view this team leaderboard or achievement data.'
      );
    }
  }

  public static filterTeamsForLeaderboard(
    user: UserProfile | null | undefined,
    teams: TeamDefinition[],
    providedRoles?: AppRole[],
    profiles: ProfileDefinitionConfig[] = []
  ): TeamDefinition[] {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return [];
    if (lbScope.isAllTeams) return teams;
    if (lbScope.allowedTeamKeys.length === 0) return [];

    return teams.filter((t) => {
      const key = this.normalizeTeamKey(t.id || t.code || t.name, teams);
      return lbScope.allowedTeamKeys.includes(key);
    });
  }

  public static canViewTargetInLeaderboard(
    user: UserProfile | null | undefined,
    entity: ScopeTargetEntity | null | undefined,
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole || !entity) return false;
    if (lbScope.isAllTeams) return true;
    if (lbScope.allowedTeamKeys.length === 0) return false;

    const candidateTeams: string[] = [
      entity.teamId || '',
      entity.team || '',
      entity.teamName || '',
      entity.department || '',
      ...(entity.assignedTeams || []),
    ]
      .map((t) => this.normalizeTeamKey(t, teams))
      .filter(Boolean);

    if (candidateTeams.length === 0 && entity.profileCode && profiles.length > 0) {
      const pCode = this.normalizeProfileCode(entity.profileCode);
      const prof = profiles.find((p) => p.code.toUpperCase() === pCode);
      if (prof?.teamId) {
        candidateTeams.push(this.normalizeTeamKey(prof.teamId, teams));
      }
    }

    const teamMatches = candidateTeams.some((tk) => lbScope.allowedTeamKeys.includes(tk));
    if (!teamMatches) return false;

    const dataScope = this.resolveUserDataScope(user, providedRoles, teams, profiles);
    const inExtraGrantedTeam =
      lbScope.mode === 'custom' &&
      lbScope.extraTeamKeys.length > 0 &&
      candidateTeams.some((tk) => lbScope.extraTeamKeys.includes(tk)) &&
      !candidateTeams.some((tk) => lbScope.ownTeamKeys.includes(tk));

    if (dataScope.restrictByProfile && !inExtraGrantedTeam) {
      if (dataScope.allowedProfileCodes.length === 0) return false;
      const candidateProfiles: string[] = [
        entity.profileCode || '',
        ...(entity.assignedProfiles || []),
        ...(entity.salesAssignedProfiles || []),
      ]
        .map((p) => this.normalizeProfileCode(p))
        .filter(Boolean);
      return candidateProfiles.some((pc) => dataScope.allowedProfileCodes.includes(pc));
    }

    return true;
  }

  public static filterUsersForLeaderboard(
    user: UserProfile | null | undefined,
    users: UserProfile[],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): UserProfile[] {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return [];
    if (lbScope.isAllTeams) return users;

    return users.filter((u) =>
      this.canViewTargetInLeaderboard(
        user,
        {
          teamId: u.teamId,
          team: u.team,
          department: u.department,
          profileCode: u.profileCode,
          assignedProfiles: u.assignedProfiles,
          salesAssignedProfiles: u.salesAssignedProfiles,
          assignedTeams: u.assignedTeams,
        },
        providedRoles,
        teams,
        profiles
      )
    );
  }

  public static filterPMRecordsForLeaderboard(
    user: UserProfile | null | undefined,
    records: PerformanceRecord[],
    users: UserProfile[] = [],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): PerformanceRecord[] {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return [];
    if (lbScope.isAllTeams) return records;

    return records.filter((rec) => {
      const owner = users.find(
        (u) =>
          u.uid === rec.userId ||
          u.userId === rec.userId ||
          (u.legacyUid && u.legacyUid === rec.userId) ||
          (u.legacyDocId && u.legacyDocId === rec.userId)
      );
      return this.canViewTargetInLeaderboard(
        user,
        {
          teamId: rec.teamId || owner?.teamId,
          team: rec.teamName || owner?.team,
          teamName: rec.teamName,
          department: rec.department || owner?.department,
          profileCode: rec.profileCode || owner?.profileCode,
          assignedProfiles: owner?.assignedProfiles,
          assignedTeams: owner?.assignedTeams,
        },
        providedRoles,
        teams,
        profiles
      );
    });
  }

  public static filterSalesEmployeesForLeaderboard(
    user: UserProfile | null | undefined,
    employees: SalesEmployee[],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): SalesEmployee[] {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return [];
    if (lbScope.isAllTeams) return employees;

    return employees.filter((emp) =>
      this.canViewTargetInLeaderboard(
        user,
        {
          team: emp.department,
          department: emp.department,
          profileCode: emp.profileCode,
          assignedProfiles: emp.assignedProfiles,
        },
        providedRoles,
        teams,
        profiles
      )
    );
  }

  public static filterSalesRecordsForLeaderboard(
    user: UserProfile | null | undefined,
    records: SalesPerformanceRecord[],
    employees: SalesEmployee[] = [],
    providedRoles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): SalesPerformanceRecord[] {
    const lbScope = this.resolveLeaderboardVisibilityScope(user, providedRoles, teams, profiles);
    if (lbScope.isInactiveRole) return [];
    if (lbScope.isAllTeams) return records;

    return records.filter((rec) => {
      const emp = employees.find(
        (e) =>
          e.id === rec.employeeId ||
          (e.userId && e.userId === rec.employeeId) ||
          e.email.toLowerCase() === (rec.employeeId || '').toLowerCase()
      );
      return this.canViewTargetInLeaderboard(
        user,
        {
          team: rec.department || emp?.department,
          department: rec.department || emp?.department,
          profileCode: rec.profileCode || emp?.profileCode,
          assignedProfiles: emp?.assignedProfiles,
        },
        providedRoles,
        teams,
        profiles
      );
    });
  }

  public static canManageTeamsAndProfiles(
    user: { uid?: string; userId?: string; email?: string; role?: string; isSuperAdmin?: boolean; permissionOverride?: any } | null | undefined,
    providedRoles?: AppRole[]
  ): boolean {
    if (!user) return false;
    if (isUserSuperAdmin(user)) return true;
    const scope = this.resolveUserDataScope(user as UserProfile, providedRoles);
    if (!scope.isUnrestricted) return false;
    return this.checkUserPermission(user as UserProfile, 'admin.settings', 'edit', providedRoles);
  }

  public static canManageKPIConfigs(
    user: { uid?: string; userId?: string; email?: string; role?: string; isSuperAdmin?: boolean; permissionOverride?: any } | null | undefined,
    providedRoles?: AppRole[]
  ): boolean {
    if (!user) return false;
    if (isUserSuperAdmin(user)) return true;
    return (
      this.checkUserPermission(user as UserProfile, 'pm.kpis', 'edit', providedRoles) ||
      this.checkUserPermission(user as UserProfile, 'pm.kpis', 'manage', providedRoles)
    );
  }

  /**
   * Only Super Admin may configure negative KPIs, penalty points, calculation types, or maximum caps.
   */
  public static canConfigureNegativeKPIs(
    user: { uid?: string; userId?: string; email?: string; role?: string; isSuperAdmin?: boolean; permissionOverride?: any } | null | undefined
  ): boolean {
    if (!user) return false;
    return isUserSuperAdmin(user);
  }

  public static getManagedTeams(
    actor: { uid?: string; userId?: string; email?: string; id?: string } | null | undefined,
    teams: TeamDefinition[] = []
  ): TeamDefinition[] {
    if (!actor || !teams || teams.length === 0) return [];
    const ids = new Set(
      [actor.uid, actor.userId, actor.id, actor.email]
        .filter(Boolean)
        .map((x) => String(x).trim().toLowerCase())
    );
    if (ids.size === 0) return [];
    return teams.filter((t) => {
      if (!t.managerId) return false;
      return ids.has(t.managerId.trim().toLowerCase());
    });
  }

  public static isTeamManagerFor(
    actor: { uid?: string; userId?: string; email?: string; id?: string } | null | undefined,
    target: { teamId?: string; team?: string; department?: string; managerId?: string } | string | null | undefined,
    teams: TeamDefinition[] = []
  ): boolean {
    if (!actor || !target) return false;
    const managedTeams = this.getManagedTeams(actor, teams);
    const actorIds = new Set(
      [actor.uid, actor.userId, actor.id, actor.email]
        .filter(Boolean)
        .map((x) => String(x).trim().toLowerCase())
    );

    if (typeof target !== 'string' && target.managerId && actorIds.has(target.managerId.trim().toLowerCase())) {
      return true;
    }

    if (managedTeams.length === 0) return false;

    const targetKeys = (
      typeof target === 'string'
        ? [target]
        : [target.teamId, target.team, target.department]
    )
      .filter(Boolean)
      .map((s) => String(s).trim().toLowerCase());

    return managedTeams.some((mt) => {
      const mtId = mt.id.toLowerCase();
      const mtCode = mt.code.toLowerCase();
      const mtName = mt.name.toLowerCase();
      return targetKeys.some((k) => k === mtId || k === mtCode || k === mtName);
    });
  }

  /**
   * Check if actor can manage/assign an employee.
   * Respects role's team/profile scope (scoped managers cannot manage outside their scope).
   */
  public static canManageEmployeeInScope(
    actor: UserProfile | null | undefined,
    targetUser: ScopeTargetEntity | null | undefined,
    teams: TeamDefinition[] = [],
    action: PermissionAction = 'edit',
    providedRoles?: AppRole[],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    if (!actor) return false;
    if (isUserSuperAdmin(actor)) return true;

    const scope = this.resolveUserDataScope(actor, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return false;

    const hasMembersPerm = this.checkUserPermission(actor, 'pm.members', action, providedRoles);
    if (!targetUser) {
      return hasMembersPerm || this.getManagedTeams(actor, teams).length > 0;
    }

    if (hasMembersPerm) {
      return scope.isUnrestricted || this.matchesEntityScope(scope, targetUser, teams, profiles);
    }

    if (this.isTeamManagerFor(actor, targetUser, teams)) {
      return scope.isUnrestricted || this.matchesEntityScope(scope, targetUser, teams, profiles);
    }

    return false;
  }

  /**
   * Check if actor can submit or evaluate performance for a target employee.
   * Respects role's team/profile scope (scoped managers cannot submit outside their scope).
   */
  public static canSubmitForEmployee(
    actor: UserProfile | null | undefined,
    targetUser: (ScopeTargetEntity & { uid?: string; userId?: string }) | null | undefined,
    teams: TeamDefinition[] = [],
    providedRoles?: AppRole[],
    profiles: ProfileDefinitionConfig[] = []
  ): boolean {
    if (!actor) return false;
    if (isUserSuperAdmin(actor)) return true;

    const scope = this.resolveUserDataScope(actor, providedRoles, teams, profiles);
    if (scope.isInactiveRole) return false;

    const hasSubPerm =
      this.checkUserPermission(actor, 'pm.submissions', 'create', providedRoles) ||
      this.checkUserPermission(actor, 'pm.submissions', 'edit', providedRoles);

    if (!targetUser) {
      return hasSubPerm || this.getManagedTeams(actor, teams).length > 0;
    }

    if (hasSubPerm) {
      return scope.isUnrestricted || this.matchesEntityScope(scope, targetUser, teams, profiles);
    }

    const actorUid = (actor.uid || '').toLowerCase();
    const actorUserId = (actor.userId || '').toLowerCase();
    const tUid = (targetUser.uid || '').toLowerCase();
    const tUserId = (targetUser.userId || '').toLowerCase();

    if ((actorUid && actorUid === tUid) || (actorUserId && actorUserId === tUserId)) {
      const canSelf =
        this.checkUserPermission(actor, 'pm.my_performance', 'create', providedRoles) ||
        this.checkUserPermission(actor, 'pm.my_performance', 'edit', providedRoles);
      if (!canSelf) return false;
      return scope.isUnrestricted || this.matchesEntityScope(scope, targetUser, teams, profiles);
    }

    if (this.isTeamManagerFor(actor, targetUser, teams)) {
      return scope.isUnrestricted || this.matchesEntityScope(scope, targetUser, teams, profiles);
    }

    return false;
  }

  private static sortRoles(roles: AppRole[]): AppRole[] {
    const order: Record<string, number> = {
      super_admin: 1,
      admin: 2,
      team_member: 3,
      sales_member: 4,
      viewer: 5,
    };
    return [...roles].sort((a, b) => {
      const orderA = order[a.id] || 99;
      const orderB = order[b.id] || 99;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name);
    });
  }
}

export const permissionService = PermissionService;
