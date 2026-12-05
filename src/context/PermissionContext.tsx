import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo } from 'react';
import { AppRole, PermissionAction, SystemModule } from '../types/permissions';
import { ProfileDefinitionConfig, TeamDefinition, UserProfile } from '../types';
import {
  PermissionService,
  ResolvedLeaderboardVisibilityScope,
  ResolvedUserDataScope,
  ScopeTargetEntity,
} from '../services/permissionService';
import { useAuth } from './AuthContext';
import { useApp } from './AppContext';
import { DEFAULT_APP_ROLES } from '../data/defaultRoles';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';

interface PermissionContextType {
  roles: AppRole[];
  activeRoles: AppRole[];
  isLoadingRoles: boolean;
  userDataScope: ResolvedUserDataScope;
  isScopeRestricted: boolean;
  hasPermission: (sectionId: string, action?: PermissionAction) => boolean;
  canAccessSection: (sectionId: string) => boolean;
  canAccessModule: (module: SystemModule) => boolean;
  checkUserPermission: (
    targetUser: UserProfile | null | undefined,
    sectionId: string,
    action?: PermissionAction
  ) => boolean;
  createRole: (roleData: Partial<AppRole> & { id: string; name: string }) => Promise<AppRole>;
  updateRole: (roleData: Partial<AppRole> & { id: string; name: string }) => Promise<AppRole>;
  deleteRole: (roleId: string) => Promise<boolean>;
  refreshRoles: () => Promise<void>;
  enforcePermission: (sectionId: string, action: PermissionAction) => void;
  canManageTeamsAndProfiles: () => boolean;
  canManageKPIConfigs: () => boolean;
  canConfigureNegativeKPIs: () => boolean;
  getManagedTeams: (teams: TeamDefinition[]) => TeamDefinition[];
  isTeamManagerFor: (
    target: { teamId?: string; team?: string; department?: string; managerId?: string } | string | null | undefined,
    teams: TeamDefinition[]
  ) => boolean;
  canManageEmployeeInScope: (
    targetUser: ScopeTargetEntity | null | undefined,
    teams: TeamDefinition[],
    action?: PermissionAction
  ) => boolean;
  canSubmitForEmployee: (
    targetUser: (ScopeTargetEntity & { uid?: string; userId?: string }) | null | undefined,
    teams: TeamDefinition[]
  ) => boolean;
  canAccessTeam: (teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined) => boolean;
  canAccessProfile: (profileCode: string | null | undefined) => boolean;
  canAccessTarget: (entity: ScopeTargetEntity | null | undefined) => boolean;
  filterScopedTeams: (teamsList?: TeamDefinition[]) => TeamDefinition[];
  filterScopedProfiles: (profilesList?: ProfileDefinitionConfig[]) => ProfileDefinitionConfig[];
  filterScopedUsers: (usersList: UserProfile[]) => UserProfile[];
  leaderboardVisibilityScope: ResolvedLeaderboardVisibilityScope;
  canViewAllTeamLeaderboards: boolean;
  visibleLeaderboardTeams: TeamDefinition[];
  canViewTeamLeaderboard: (
    teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined
  ) => boolean;
  canViewTargetInLeaderboard: (entity: ScopeTargetEntity | null | undefined) => boolean;
  filterLeaderboardTeams: (teamsList?: TeamDefinition[]) => TeamDefinition[];
}

const PermissionContext = createContext<PermissionContextType | undefined>(undefined);

export const PermissionProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const { teams, profiles } = useApp();
  const [roles, setRoles] = useState<AppRole[]>(() => {
    try {
      const cached = PermissionService.getCachedRolesSync();
      if (cached && cached.length > 0) return cached;
    } catch (e) {
      console.warn('Failed to load initial roles from cache:', e);
    }
    return DEFAULT_APP_ROLES;
  });
  const [isLoadingRoles, setIsLoadingRoles] = useState<boolean>(false);

  const loadRoles = useCallback(async (force = false) => {
    try {
      setIsLoadingRoles(true);
      const fetched = await PermissionService.getRoles(force);
      setRoles(fetched);
    } catch (e) {
      console.warn('Error loading roles:', e);
    } finally {
      setIsLoadingRoles(false);
    }
  }, []);

  useEffect(() => {
    loadRoles(false);
  }, [loadRoles]);

  useEffect(() => {
    if (!currentUser?.uid) return;
    loadRoles(true);
    const unsub = PermissionService.subscribeToRoles((updated) => {
      if (updated && updated.length > 0) {
        setRoles(updated);
        setIsLoadingRoles(false);
      }
    });
    return () => unsub();
  }, [currentUser?.uid, currentUser?.role, loadRoles]);

  const activeRoles = useMemo(() => {
    return roles.filter((r) => r.status === 'active');
  }, [roles]);

  const userDataScope = useMemo<ResolvedUserDataScope>(() => {
    return PermissionService.resolveUserDataScope(currentUser, roles, teams, profiles);
  }, [currentUser, roles, teams, profiles]);

  const isScopeRestricted = useMemo(() => {
    return !userDataScope.isUnrestricted;
  }, [userDataScope]);

  const leaderboardVisibilityScope = useMemo<ResolvedLeaderboardVisibilityScope>(() => {
    return PermissionService.resolveLeaderboardVisibilityScope(currentUser, roles, teams, profiles);
  }, [currentUser, roles, teams, profiles]);

  const canViewAllTeamLeaderboards = useMemo(() => {
    return leaderboardVisibilityScope.isAllTeams;
  }, [leaderboardVisibilityScope]);

  const visibleLeaderboardTeams = useMemo(() => {
    return PermissionService.filterTeamsForLeaderboard(
      currentUser,
      teams.filter((t) => t.isActive !== false),
      roles,
      profiles
    );
  }, [currentUser, teams, roles, profiles]);

  const hasPermission = useCallback(
    (sectionId: string, action: PermissionAction = 'view'): boolean => {
      return PermissionService.checkUserPermission(currentUser, sectionId, action, roles);
    },
    [currentUser, roles]
  );

  const canAccessSection = useCallback(
    (sectionId: string): boolean => {
      return PermissionService.canAccessSection(currentUser, sectionId, roles);
    },
    [currentUser, roles]
  );

  const canAccessModule = useCallback(
    (module: SystemModule): boolean => {
      return PermissionService.canAccessModule(currentUser, module, roles);
    },
    [currentUser, roles]
  );

  const checkUserPermission = useCallback(
    (
      targetUser: UserProfile | null | undefined,
      sectionId: string,
      action: PermissionAction = 'view'
    ): boolean => {
      return PermissionService.checkUserPermission(targetUser, sectionId, action, roles);
    },
    [roles]
  );

  const createRole = useCallback(
    async (roleData: Partial<AppRole> & { id: string; name: string }): Promise<AppRole> => {
      if (!currentUser || !isUserSuperAdmin(currentUser)) {
        throw new Error('403 Forbidden\nYou do not have permission to access this feature.');
      }
      const saved = await PermissionService.saveRole(roleData, {
        uid: currentUser.uid,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      });
      await loadRoles(true);
      return saved;
    },
    [currentUser, loadRoles]
  );

  const updateRole = useCallback(
    async (roleData: Partial<AppRole> & { id: string; name: string }): Promise<AppRole> => {
      if (!currentUser || !isUserSuperAdmin(currentUser)) {
        throw new Error('403 Forbidden\nYou do not have permission to access this feature.');
      }
      const saved = await PermissionService.saveRole(roleData, {
        uid: currentUser.uid,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      });
      await loadRoles(true);
      return saved;
    },
    [currentUser, loadRoles]
  );

  const deleteRole = useCallback(
    async (roleId: string): Promise<boolean> => {
      if (!currentUser || !isUserSuperAdmin(currentUser)) {
        throw new Error('403 Forbidden\nYou do not have permission to access this feature.');
      }
      const success = await PermissionService.deleteRole(roleId, {
        uid: currentUser.uid,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      });
      await loadRoles(true);
      return success;
    },
    [currentUser, loadRoles]
  );

  const enforcePermission = useCallback(
    (sectionId: string, action: PermissionAction): void => {
      PermissionService.enforcePermission(currentUser, sectionId, action, roles);
    },
    [currentUser, roles]
  );

  const canManageTeamsAndProfiles = useCallback((): boolean => {
    return PermissionService.canManageTeamsAndProfiles(currentUser, roles);
  }, [currentUser, roles]);

  const canManageKPIConfigs = useCallback((): boolean => {
    return PermissionService.canManageKPIConfigs(currentUser, roles);
  }, [currentUser, roles]);

  const canConfigureNegativeKPIs = useCallback((): boolean => {
    return PermissionService.canConfigureNegativeKPIs(currentUser);
  }, [currentUser]);

  const getManagedTeams = useCallback(
    (teamsList: TeamDefinition[]): TeamDefinition[] => {
      return PermissionService.getManagedTeams(currentUser, teamsList);
    },
    [currentUser]
  );

  const isTeamManagerFor = useCallback(
    (
      target: { teamId?: string; team?: string; department?: string; managerId?: string } | string | null | undefined,
      teamsList: TeamDefinition[]
    ): boolean => {
      return PermissionService.isTeamManagerFor(currentUser, target, teamsList);
    },
    [currentUser]
  );

  const canManageEmployeeInScope = useCallback(
    (
      targetUser: ScopeTargetEntity | null | undefined,
      teamsList: TeamDefinition[],
      action: PermissionAction = 'edit'
    ): boolean => {
      return PermissionService.canManageEmployeeInScope(
        currentUser,
        targetUser,
        teamsList,
        action,
        roles,
        profiles
      );
    },
    [currentUser, roles, profiles]
  );

  const canSubmitForEmployee = useCallback(
    (
      targetUser: (ScopeTargetEntity & { uid?: string; userId?: string }) | null | undefined,
      teamsList: TeamDefinition[]
    ): boolean => {
      return PermissionService.canSubmitForEmployee(
        currentUser,
        targetUser,
        teamsList,
        roles,
        profiles
      );
    },
    [currentUser, roles, profiles]
  );

  const canAccessTeam = useCallback(
    (teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined): boolean => {
      return PermissionService.canAccessTeam(currentUser, teamOrId, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const canAccessProfile = useCallback(
    (profileCode: string | null | undefined): boolean => {
      return PermissionService.canAccessProfile(currentUser, profileCode, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const canAccessTarget = useCallback(
    (entity: ScopeTargetEntity | null | undefined): boolean => {
      return PermissionService.canAccessTargetEntity(currentUser, entity, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const filterScopedTeams = useCallback(
    (teamsList?: TeamDefinition[]): TeamDefinition[] => {
      return PermissionService.filterTeamsByScope(currentUser, teamsList || teams, roles, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const filterScopedProfiles = useCallback(
    (profilesList?: ProfileDefinitionConfig[]): ProfileDefinitionConfig[] => {
      return PermissionService.filterProfilesByScope(currentUser, profilesList || profiles, roles, teams);
    },
    [currentUser, roles, teams, profiles]
  );

  const filterScopedUsers = useCallback(
    (usersList: UserProfile[]): UserProfile[] => {
      return PermissionService.filterUsersByScope(currentUser, usersList, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const canViewTeamLeaderboard = useCallback(
    (teamOrId: string | { id?: string; code?: string; name?: string } | null | undefined): boolean => {
      return PermissionService.canViewTeamLeaderboard(currentUser, teamOrId, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const canViewTargetInLeaderboard = useCallback(
    (entity: ScopeTargetEntity | null | undefined): boolean => {
      return PermissionService.canViewTargetInLeaderboard(currentUser, entity, roles, teams, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  const filterLeaderboardTeams = useCallback(
    (teamsList?: TeamDefinition[]): TeamDefinition[] => {
      return PermissionService.filterTeamsForLeaderboard(currentUser, teamsList || teams, roles, profiles);
    },
    [currentUser, roles, teams, profiles]
  );

  return (
    <PermissionContext.Provider
      value={{
        roles,
        activeRoles,
        isLoadingRoles,
        userDataScope,
        isScopeRestricted,
        hasPermission,
        canAccessSection,
        canAccessModule,
        checkUserPermission,
        createRole,
        updateRole,
        deleteRole,
        refreshRoles: loadRoles,
        enforcePermission,
        canManageTeamsAndProfiles,
        canManageKPIConfigs,
        canConfigureNegativeKPIs,
        getManagedTeams,
        isTeamManagerFor,
        canManageEmployeeInScope,
        canSubmitForEmployee,
        canAccessTeam,
        canAccessProfile,
        canAccessTarget,
        filterScopedTeams,
        filterScopedProfiles,
        filterScopedUsers,
        leaderboardVisibilityScope,
        canViewAllTeamLeaderboards,
        visibleLeaderboardTeams,
        canViewTeamLeaderboard,
        canViewTargetInLeaderboard,
        filterLeaderboardTeams,
      }}
    >
      {children}
    </PermissionContext.Provider>
  );
};

export const usePermissions = (): PermissionContextType => {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error('usePermissions must be used within a PermissionProvider');
  }
  return context;
};
