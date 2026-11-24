import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  DynamicKPIConfig,
  EvaluationStatus,
  IndividualEvaluation,
  OrgProfile,
  OrgTeam,
  UserProfile,
  UserRole,
} from '../types';
import { PermissionService } from './permissionService';
import { DataService } from './dataService';
import { validateDynamicKPIWeights } from './orgCalculationService';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';

const LS_ORG_KEYS = {
  TEAMS: 'tiger_org_teams_v1',
  PROFILES: 'tiger_org_profiles_v1',
  KPIS: 'tiger_org_kpis_v1',
  EVALUATIONS: 'tiger_individual_evaluations_v1',
};

function getFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      return parsed;
    }
  } catch (e) {
    console.warn(`Failed reading ${key} from localStorage:`, e);
  }
  return fallback;
}

function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`Failed saving ${key} to localStorage:`, e);
  }
}

/**
 * Recursively strips undefined keys so Firestore setDoc never fails on optional fields.
 */
function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (obj !== null && typeof obj === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = stripUndefined(val);
      }
    }
    return cleaned as T;
  }
  return obj;
}

function uniqueIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids.map((id) => String(id).trim()).filter(Boolean)));
}

export class OrgService {
  // =========================================================================
  // AUTHORIZATION HELPERS (SERVICE LAYER ENFORCEMENT)
  // =========================================================================

  public static isTeamManager(
    actor: UserProfile | null | undefined,
    team: OrgTeam | null | undefined
  ): boolean {
    if (!actor || !team) return false;
    if (isUserSuperAdmin(actor)) return true;
    const inTeamManagers = (team.managerIds || []).includes(actor.uid);
    const inUserManaged = (actor.managedTeamIds || []).includes(team.id);
    return inTeamManagers || inUserManaged;
  }

  public static canActorManageTeam(
    actor: UserProfile | null | undefined,
    team: OrgTeam | null | undefined
  ): boolean {
    if (!actor) return false;
    if (isUserSuperAdmin(actor)) return true;
    if (!team) return false;
    return this.isTeamManager(actor, team);
  }

  public static getAuthorizedTeams(
    actor: UserProfile | null | undefined,
    teams: OrgTeam[]
  ): OrgTeam[] {
    if (!actor) return [];
    if (isUserSuperAdmin(actor)) return teams;
    const managed = teams.filter((t) => this.isTeamManager(actor, t));
    if (managed.length > 0) return managed;
    // Fallback to teams where user is assigned only if they have no manager assignments
    return teams.filter(
      (t) =>
        (t.memberIds || []).includes(actor.uid) ||
        (actor.assignedTeamIds || []).includes(t.id)
    );
  }

  public static canViewEvaluation(
    actor: UserProfile | null | undefined,
    evaluation: IndividualEvaluation,
    teams: OrgTeam[]
  ): boolean {
    if (!actor) return false;
    if (isUserSuperAdmin(actor)) return true;
    const team = teams.find((t) => t.id === evaluation.teamId);
    if (this.isTeamManager(actor, team)) return true;
    // Self-view if user is the evaluated employee
    return (
      evaluation.employeeId === actor.uid ||
      (actor.managedTeamIds || []).includes(evaluation.teamId)
    );
  }

  // =========================================================================
  // TEAMS CRUD & SUBSCRIPTIONS
  // =========================================================================

  public static async getTeams(): Promise<OrgTeam[]> {
    try {
      const snap = await getDocs(collection(db, 'org_teams'));
      const list: OrgTeam[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as OrgTeam;
        list.push({ ...data, id: data.id || docSnap.id });
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      saveToStorage(LS_ORG_KEYS.TEAMS, list);
      return list;
    } catch (e) {
      console.warn('Firestore getTeams fallback to cache:', e);
      return getFromStorage<OrgTeam[]>(LS_ORG_KEYS.TEAMS, []);
    }
  }

  public static subscribeToTeams(callback: (teams: OrgTeam[]) => void): Unsubscribe {
    try {
      return onSnapshot(
        collection(db, 'org_teams'),
        (snap) => {
          const list: OrgTeam[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as OrgTeam;
            list.push({ ...data, id: data.id || docSnap.id });
          });
          list.sort((a, b) => a.name.localeCompare(b.name));
          saveToStorage(LS_ORG_KEYS.TEAMS, list);
          callback(list);
        },
        (err) => {
          console.warn('Firestore teams subscription error:', err);
          callback(getFromStorage<OrgTeam[]>(LS_ORG_KEYS.TEAMS, []));
        }
      );
    } catch (e) {
      console.warn('Failed attaching teams snapshot:', e);
      callback(getFromStorage<OrgTeam[]>(LS_ORG_KEYS.TEAMS, []));
      return () => {};
    }
  }

  public static async saveTeam(
    teamInput: Partial<OrgTeam> & { name: string; code: string },
    actor: UserProfile
  ): Promise<OrgTeam> {
    const roles = await PermissionService.getRoles();
    const existingTeams = await this.getTeams();
    const existing = teamInput.id ? existingTeams.find((t) => t.id === teamInput.id) : undefined;

    if (existing) {
      // Either org.teams edit OR org.team_members manage (if manager of that team)
      const hasOrgTeamsEdit = PermissionService.checkUserPermission(actor, 'org.teams', 'edit', roles);
      const hasTeamMemberManage =
        PermissionService.checkUserPermission(actor, 'org.team_members', 'manage', roles) &&
        this.isTeamManager(actor, existing);
      if (!hasOrgTeamsEdit && !hasTeamMemberManage) {
        PermissionService.enforcePermission(actor, 'org.teams', 'edit', roles);
      }
    } else {
      PermissionService.enforcePermission(actor, 'org.teams', 'create', roles);
    }

    const cleanName = teamInput.name.trim();
    const cleanCode = teamInput.code.trim().toUpperCase();
    if (!cleanName || !cleanCode) {
      throw new Error('Team Name and Team Code are required.');
    }

    const duplicateCode = existingTeams.find(
      (t) => t.code.toUpperCase() === cleanCode && t.id !== existing?.id
    );
    if (duplicateCode) {
      throw new Error(`Team Code "${cleanCode}" is already used by "${duplicateCode.name}".`);
    }

    const now = new Date().toISOString();
    const id =
      existing?.id ||
      teamInput.id ||
      `team_${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;

    const nextTeam: OrgTeam = stripUndefined({
      id,
      name: cleanName,
      code: cleanCode,
      description: (teamInput.description ?? existing?.description ?? '').trim(),
      managerIds: uniqueIds(teamInput.managerIds ?? existing?.managerIds),
      memberIds: uniqueIds(teamInput.memberIds ?? existing?.memberIds),
      profileIds: uniqueIds(teamInput.profileIds ?? existing?.profileIds),
      kpiIds: uniqueIds(teamInput.kpiIds ?? existing?.kpiIds),
      status: teamInput.status || existing?.status || 'active',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      createdBy: existing?.createdBy || actor.name,
    });

    await setDoc(doc(db, 'org_teams', nextTeam.id), nextTeam, { merge: true });

    const updatedList = existing
      ? existingTeams.map((t) => (t.id === nextTeam.id ? nextTeam : t))
      : [...existingTeams, nextTeam];
    updatedList.sort((a, b) => a.name.localeCompare(b.name));
    saveToStorage(LS_ORG_KEYS.TEAMS, updatedList);

    // Sync user assignedTeamIds and managedTeamIds without overwriting historical records
    await this.syncUserTeamAssignments(nextTeam, existing);

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: existing ? 'UPDATE_ORG_TEAM' : 'CREATE_ORG_TEAM',
      entityType: 'team',
      entityId: nextTeam.id,
      details: `${actor.name} ${existing ? 'updated' : 'created'} team "${nextTeam.name}" (${nextTeam.code}) [Members: ${nextTeam.memberIds.length}, Managers: ${nextTeam.managerIds.length}, Status: ${nextTeam.status}].`,
      oldValue: existing || null,
      newValue: nextTeam,
    });

    return nextTeam;
  }

  public static async toggleTeamStatus(
    teamId: string,
    status: 'active' | 'inactive',
    actor: UserProfile
  ): Promise<OrgTeam> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'org.teams', 'manage', roles);

    const teams = await this.getTeams();
    const existing = teams.find((t) => t.id === teamId);
    if (!existing) throw new Error('Team not found.');

    const updated: OrgTeam = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(db, 'org_teams', teamId), updated, { merge: true });
    saveToStorage(
      LS_ORG_KEYS.TEAMS,
      teams.map((t) => (t.id === teamId ? updated : t))
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: status === 'active' ? 'ACTIVATE_ORG_TEAM' : 'DEACTIVATE_ORG_TEAM',
      entityType: 'team',
      entityId: teamId,
      details: `${actor.name} set team "${existing.name}" (${existing.code}) status to ${status}.`,
      oldValue: { status: existing.status },
      newValue: { status },
    });

    return updated;
  }

  private static async syncUserTeamAssignments(
    nextTeam: OrgTeam,
    previousTeam?: OrgTeam
  ): Promise<void> {
    try {
      const users = await DataService.getUsers();
      const prevMembers = new Set(previousTeam?.memberIds || []);
      const nextMembers = new Set(nextTeam.memberIds || []);
      const prevManagers = new Set(previousTeam?.managerIds || []);
      const nextManagers = new Set(nextTeam.managerIds || []);

      const affectedUserIds = new Set<string>([
        ...prevMembers,
        ...nextMembers,
        ...prevManagers,
        ...nextManagers,
      ]);

      const updatedUsers: UserProfile[] = [];
      for (const user of users) {
        if (!affectedUserIds.has(user.uid)) {
          updatedUsers.push(user);
          continue;
        }
        const currentAssigned = new Set(user.assignedTeamIds || []);
        const currentManaged = new Set(user.managedTeamIds || []);

        if (nextMembers.has(user.uid)) {
          currentAssigned.add(nextTeam.id);
        } else if (prevMembers.has(user.uid)) {
          currentAssigned.delete(nextTeam.id);
        }

        if (nextManagers.has(user.uid)) {
          currentManaged.add(nextTeam.id);
        } else if (prevManagers.has(user.uid)) {
          currentManaged.delete(nextTeam.id);
        }

        const patched: UserProfile = {
          ...user,
          assignedTeamIds: Array.from(currentAssigned),
          managedTeamIds: Array.from(currentManaged),
          updatedAt: new Date().toISOString(),
        };
        updatedUsers.push(patched);

        await setDoc(
          doc(db, 'users', user.uid),
          {
            assignedTeamIds: patched.assignedTeamIds,
            managedTeamIds: patched.managedTeamIds,
            updatedAt: patched.updatedAt,
          },
          { merge: true }
        ).catch((err) => console.warn('Sync user team assignment warning:', err));
      }

      saveToStorage('tiger_users_v2', updatedUsers);
    } catch (e) {
      console.warn('Error syncing user team assignments:', e);
    }
  }

  // =========================================================================
  // PROFILES CRUD & SUBSCRIPTIONS
  // =========================================================================

  public static async getProfiles(): Promise<OrgProfile[]> {
    try {
      const snap = await getDocs(collection(db, 'org_profiles'));
      const list: OrgProfile[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as OrgProfile;
        list.push({ ...data, id: data.id || docSnap.id });
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      saveToStorage(LS_ORG_KEYS.PROFILES, list);
      return list;
    } catch (e) {
      console.warn('Firestore getProfiles fallback to cache:', e);
      return getFromStorage<OrgProfile[]>(LS_ORG_KEYS.PROFILES, []);
    }
  }

  public static subscribeToProfiles(callback: (profiles: OrgProfile[]) => void): Unsubscribe {
    try {
      return onSnapshot(
        collection(db, 'org_profiles'),
        (snap) => {
          const list: OrgProfile[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as OrgProfile;
            list.push({ ...data, id: data.id || docSnap.id });
          });
          list.sort((a, b) => a.name.localeCompare(b.name));
          saveToStorage(LS_ORG_KEYS.PROFILES, list);
          callback(list);
        },
        (err) => {
          console.warn('Firestore profiles subscription error:', err);
          callback(getFromStorage<OrgProfile[]>(LS_ORG_KEYS.PROFILES, []));
        }
      );
    } catch (e) {
      console.warn('Failed attaching profiles snapshot:', e);
      callback(getFromStorage<OrgProfile[]>(LS_ORG_KEYS.PROFILES, []));
      return () => {};
    }
  }

  public static async saveProfile(
    profileInput: Partial<OrgProfile> & { name: string; code: string },
    actor: UserProfile
  ): Promise<OrgProfile> {
    const roles = await PermissionService.getRoles();
    const existingProfiles = await this.getProfiles();
    const existing = profileInput.id
      ? existingProfiles.find((p) => p.id === profileInput.id)
      : undefined;

    PermissionService.enforcePermission(
      actor,
      'org.profiles',
      existing ? 'edit' : 'create',
      roles
    );

    const cleanName = profileInput.name.trim();
    const cleanCode = profileInput.code.trim().toUpperCase();
    if (!cleanName || !cleanCode) {
      throw new Error('Profile Name and Profile Code are required.');
    }

    const teamId = (profileInput.teamId ?? existing?.teamId ?? '').trim();
    const teams = await this.getTeams();
    const associatedTeam = teamId ? teams.find((t) => t.id === teamId) : undefined;

    const duplicateCode = existingProfiles.find(
      (p) =>
        p.code.toUpperCase() === cleanCode &&
        p.teamId === teamId &&
        p.id !== existing?.id
    );
    if (duplicateCode) {
      throw new Error(
        `Profile Code "${cleanCode}" already exists for ${associatedTeam ? associatedTeam.name : 'Global Profiles'}.`
      );
    }

    const now = new Date().toISOString();
    const id =
      existing?.id ||
      profileInput.id ||
      `profile_${cleanCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;

    const nextProfile: OrgProfile = stripUndefined({
      id,
      name: cleanName,
      code: cleanCode,
      description: (profileInput.description ?? existing?.description ?? '').trim(),
      teamId,
      teamName: associatedTeam?.name || '',
      teamCode: associatedTeam?.code || '',
      memberIds: uniqueIds(profileInput.memberIds ?? existing?.memberIds),
      kpiIds: uniqueIds(profileInput.kpiIds ?? existing?.kpiIds),
      status: profileInput.status || existing?.status || 'active',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      createdBy: existing?.createdBy || actor.name,
    });

    await setDoc(doc(db, 'org_profiles', nextProfile.id), nextProfile, { merge: true });

    const updatedProfiles = existing
      ? existingProfiles.map((p) => (p.id === nextProfile.id ? nextProfile : p))
      : [...existingProfiles, nextProfile];
    updatedProfiles.sort((a, b) => a.name.localeCompare(b.name));
    saveToStorage(LS_ORG_KEYS.PROFILES, updatedProfiles);

    // Sync profileIds on previous/new associated OrgTeam
    await this.syncTeamProfileLink(nextProfile, existing, teams);
    // Sync user assignedProfileIds
    await this.syncUserProfileAssignments(nextProfile, existing);

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: existing ? 'UPDATE_ORG_PROFILE' : 'CREATE_ORG_PROFILE',
      entityType: 'profile',
      entityId: nextProfile.id,
      details: `${actor.name} ${existing ? 'updated' : 'created'} profile "${nextProfile.name}" (${nextProfile.code}) ${associatedTeam ? `for team ${associatedTeam.name}` : '(Team-independent)'}.`,
      oldValue: existing || null,
      newValue: nextProfile,
    });

    return nextProfile;
  }

  public static async toggleProfileStatus(
    profileId: string,
    status: 'active' | 'inactive',
    actor: UserProfile
  ): Promise<OrgProfile> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'org.profiles', 'manage', roles);

    const profiles = await this.getProfiles();
    const existing = profiles.find((p) => p.id === profileId);
    if (!existing) throw new Error('Profile not found.');

    const updated: OrgProfile = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(db, 'org_profiles', profileId), updated, { merge: true });
    saveToStorage(
      LS_ORG_KEYS.PROFILES,
      profiles.map((p) => (p.id === profileId ? updated : p))
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: status === 'active' ? 'ACTIVATE_ORG_PROFILE' : 'DEACTIVATE_ORG_PROFILE',
      entityType: 'profile',
      entityId: profileId,
      details: `${actor.name} set profile "${existing.name}" (${existing.code}) status to ${status}.`,
      oldValue: { status: existing.status },
      newValue: { status },
    });

    return updated;
  }

  private static async syncTeamProfileLink(
    nextProfile: OrgProfile,
    previousProfile: OrgProfile | undefined,
    teams: OrgTeam[]
  ): Promise<void> {
    try {
      const prevTeamId = previousProfile?.teamId || '';
      const nextTeamId = nextProfile.teamId || '';

      if (prevTeamId && prevTeamId !== nextTeamId) {
        const oldTeam = teams.find((t) => t.id === prevTeamId);
        if (oldTeam) {
          const updatedOld: OrgTeam = {
            ...oldTeam,
            profileIds: (oldTeam.profileIds || []).filter((id) => id !== nextProfile.id),
            updatedAt: new Date().toISOString(),
          };
          await setDoc(doc(db, 'org_teams', oldTeam.id), updatedOld, { merge: true }).catch(
            () => {}
          );
        }
      }

      if (nextTeamId) {
        const targetTeam = teams.find((t) => t.id === nextTeamId);
        if (targetTeam && !(targetTeam.profileIds || []).includes(nextProfile.id)) {
          const updatedNew: OrgTeam = {
            ...targetTeam,
            profileIds: uniqueIds([...(targetTeam.profileIds || []), nextProfile.id]),
            updatedAt: new Date().toISOString(),
          };
          await setDoc(doc(db, 'org_teams', targetTeam.id), updatedNew, { merge: true }).catch(
            () => {}
          );
        }
      }
    } catch (e) {
      console.warn('Error syncing team-profile link:', e);
    }
  }

  private static async syncUserProfileAssignments(
    nextProfile: OrgProfile,
    previousProfile?: OrgProfile
  ): Promise<void> {
    try {
      const users = await DataService.getUsers();
      const prevMembers = new Set(previousProfile?.memberIds || []);
      const nextMembers = new Set(nextProfile.memberIds || []);
      const affected = new Set([...prevMembers, ...nextMembers]);

      const updatedUsers: UserProfile[] = [];
      for (const user of users) {
        if (!affected.has(user.uid)) {
          updatedUsers.push(user);
          continue;
        }
        const currentProfiles = new Set(user.assignedProfileIds || []);
        if (nextMembers.has(user.uid)) {
          currentProfiles.add(nextProfile.id);
        } else if (prevMembers.has(user.uid)) {
          currentProfiles.delete(nextProfile.id);
        }

        const patched: UserProfile = {
          ...user,
          assignedProfileIds: Array.from(currentProfiles),
          updatedAt: new Date().toISOString(),
        };
        updatedUsers.push(patched);

        await setDoc(
          doc(db, 'users', user.uid),
          {
            assignedProfileIds: patched.assignedProfileIds,
            updatedAt: patched.updatedAt,
          },
          { merge: true }
        ).catch((err) => console.warn('Sync user profile assignment warning:', err));
      }

      saveToStorage('tiger_users_v2', updatedUsers);
    } catch (e) {
      console.warn('Error syncing user profile assignments:', e);
    }
  }

  // =========================================================================
  // DYNAMIC KPIs CRUD & SUBSCRIPTIONS
  // =========================================================================

  public static async getDynamicKPIs(): Promise<DynamicKPIConfig[]> {
    try {
      const snap = await getDocs(collection(db, 'org_kpis'));
      const list: DynamicKPIConfig[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as DynamicKPIConfig;
        list.push({ ...data, id: data.id || docSnap.id });
      });
      list.sort((a, b) => a.name.localeCompare(b.name));
      saveToStorage(LS_ORG_KEYS.KPIS, list);
      return list;
    } catch (e) {
      console.warn('Firestore getDynamicKPIs fallback to cache:', e);
      return getFromStorage<DynamicKPIConfig[]>(LS_ORG_KEYS.KPIS, []);
    }
  }

  public static subscribeToDynamicKPIs(
    callback: (kpis: DynamicKPIConfig[]) => void
  ): Unsubscribe {
    try {
      return onSnapshot(
        collection(db, 'org_kpis'),
        (snap) => {
          const list: DynamicKPIConfig[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as DynamicKPIConfig;
            list.push({ ...data, id: data.id || docSnap.id });
          });
          list.sort((a, b) => a.name.localeCompare(b.name));
          saveToStorage(LS_ORG_KEYS.KPIS, list);
          callback(list);
        },
        (err) => {
          console.warn('Firestore org_kpis subscription error:', err);
          callback(getFromStorage<DynamicKPIConfig[]>(LS_ORG_KEYS.KPIS, []));
        }
      );
    } catch (e) {
      console.warn('Failed attaching org_kpis snapshot:', e);
      callback(getFromStorage<DynamicKPIConfig[]>(LS_ORG_KEYS.KPIS, []));
      return () => {};
    }
  }

  public static async saveDynamicKPI(
    kpiInput: Partial<DynamicKPIConfig> & {
      name: string;
      teamId: string;
      targetValue: number;
      weightage: number;
      scoringMethod: DynamicKPIConfig['scoringMethod'];
      evaluationFrequency: DynamicKPIConfig['evaluationFrequency'];
    },
    actor: UserProfile
  ): Promise<DynamicKPIConfig> {
    const roles = await PermissionService.getRoles();
    const existingKPIs = await this.getDynamicKPIs();
    const existing = kpiInput.id ? existingKPIs.find((k) => k.id === kpiInput.id) : undefined;

    PermissionService.enforcePermission(actor, 'org.kpis', existing ? 'edit' : 'create', roles);

    if (!kpiInput.name.trim()) {
      throw new Error('KPI Name is required.');
    }
    if (!kpiInput.teamId.trim()) {
      throw new Error('Associated Team is required.');
    }

    const weightage = Number(kpiInput.weightage);
    if (!Number.isFinite(weightage) || weightage <= 0 || weightage > 100) {
      throw new Error('KPI Weightage must be greater than 0% and at most 100%.');
    }

    const targetValue = Number(kpiInput.targetValue);
    if (!Number.isFinite(targetValue) || targetValue < 0) {
      throw new Error('Target Value must be a valid non-negative number.');
    }

    const status = kpiInput.status || existing?.status || 'active';
    const profileId = (kpiInput.profileId ?? existing?.profileId ?? '').trim();

    // Enforce weightage <= 100% for active KPIs within the selected team/profile/frequency scope
    if (status === 'active') {
      const weightValidation = validateDynamicKPIWeights(
        existingKPIs,
        kpiInput.teamId,
        profileId,
        kpiInput.evaluationFrequency,
        existing?.id
      );
      if (weightValidation.totalWeight + weightage > 100.01) {
        throw new Error(
          `Total active KPI weightage for this configuration scope would become ${(weightValidation.totalWeight + weightage).toFixed(1)}% (max allowed is 100%). Remaining capacity: ${weightValidation.remainingWeight.toFixed(1)}%.`
        );
      }
    }

    const [teams, profiles] = await Promise.all([this.getTeams(), this.getProfiles()]);
    const team = teams.find((t) => t.id === kpiInput.teamId);
    const profile = profileId ? profiles.find((p) => p.id === profileId) : undefined;

    const now = new Date().toISOString();
    const id =
      existing?.id ||
      kpiInput.id ||
      `kpi_${kpiInput.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`;

    const nextKPI: DynamicKPIConfig = stripUndefined({
      id,
      name: kpiInput.name.trim(),
      description: (kpiInput.description ?? existing?.description ?? '').trim(),
      teamId: kpiInput.teamId,
      teamName: team?.name || existing?.teamName || '',
      profileId: profileId || '',
      profileCode: profile?.code || '',
      kpiType: kpiInput.kpiType || existing?.kpiType || 'quantitative',
      measurementUnit: kpiInput.measurementUnit || existing?.measurementUnit || 'Number',
      customUnitLabel:
        (kpiInput.measurementUnit || existing?.measurementUnit) === 'Custom'
          ? (kpiInput.customUnitLabel ?? existing?.customUnitLabel ?? '').trim()
          : undefined,
      targetValue,
      weightage,
      scoringMethod: kpiInput.scoringMethod,
      evaluationFrequency: kpiInput.evaluationFrequency,
      status,
      minValue: kpiInput.minValue ?? existing?.minValue,
      maxValue: kpiInput.maxValue ?? existing?.maxValue,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      createdBy: existing?.createdBy || actor.name,
    });

    await setDoc(doc(db, 'org_kpis', nextKPI.id), nextKPI, { merge: true });

    const updatedList = existing
      ? existingKPIs.map((k) => (k.id === nextKPI.id ? nextKPI : k))
      : [...existingKPIs, nextKPI];
    saveToStorage(LS_ORG_KEYS.KPIS, updatedList);

    // Link KPI ID onto Team / Profile metadata cleanly
    if (team && !(team.kpiIds || []).includes(nextKPI.id)) {
      await setDoc(
        doc(db, 'org_teams', team.id),
        {
          kpiIds: uniqueIds([...(team.kpiIds || []), nextKPI.id]),
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});
    }
    if (profile && !(profile.kpiIds || []).includes(nextKPI.id)) {
      await setDoc(
        doc(db, 'org_profiles', profile.id),
        {
          kpiIds: uniqueIds([...(profile.kpiIds || []), nextKPI.id]),
          updatedAt: now,
        },
        { merge: true }
      ).catch(() => {});
    }

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: existing ? 'UPDATE_DYNAMIC_KPI' : 'CREATE_DYNAMIC_KPI',
      entityType: 'kpi',
      entityId: nextKPI.id,
      details: `${actor.name} ${existing ? 'updated' : 'created'} KPI "${nextKPI.name}" (${nextKPI.weightage}%, Target: ${nextKPI.targetValue} ${nextKPI.measurementUnit}, Freq: ${nextKPI.evaluationFrequency}) for ${team?.name || nextKPI.teamId}${profile ? ` / ${profile.code}` : ''}.`,
      oldValue: existing || null,
      newValue: nextKPI,
    });

    return nextKPI;
  }

  public static async setDynamicKPIStatus(
    kpiId: string,
    status: DynamicKPIConfig['status'],
    actor: UserProfile
  ): Promise<DynamicKPIConfig> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'org.kpis', 'manage', roles);

    const kpis = await this.getDynamicKPIs();
    const existing = kpis.find((k) => k.id === kpiId);
    if (!existing) throw new Error('KPI not found.');

    if (status === 'active' && existing.status !== 'active') {
      const weightValidation = validateDynamicKPIWeights(
        kpis,
        existing.teamId,
        existing.profileId,
        existing.evaluationFrequency,
        existing.id
      );
      if (weightValidation.totalWeight + existing.weightage > 100.01) {
        throw new Error(
          `Cannot reactivate KPI "${existing.name}": active weightage for this scope would reach ${(weightValidation.totalWeight + existing.weightage).toFixed(1)}% (max 100%).`
        );
      }
    }

    const updated: DynamicKPIConfig = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(db, 'org_kpis', kpiId), updated, { merge: true });
    saveToStorage(
      LS_ORG_KEYS.KPIS,
      kpis.map((k) => (k.id === kpiId ? updated : k))
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action:
        status === 'archived'
          ? 'ARCHIVE_DYNAMIC_KPI'
          : status === 'active'
          ? 'ACTIVATE_DYNAMIC_KPI'
          : 'DEACTIVATE_DYNAMIC_KPI',
      entityType: 'kpi',
      entityId: kpiId,
      details: `${actor.name} changed KPI "${existing.name}" status from ${existing.status} to ${status}.`,
      oldValue: { status: existing.status },
      newValue: { status },
    });

    return updated;
  }

  public static async deleteDynamicKPI(
    kpiId: string,
    actor: UserProfile
  ): Promise<boolean> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'org.kpis', 'delete', roles);

    const [kpis, evaluations] = await Promise.all([
      this.getDynamicKPIs(),
      this.getEvaluations(),
    ]);
    const target = kpis.find((k) => k.id === kpiId);
    if (!target) throw new Error('KPI not found.');

    const dependentCount = evaluations.filter((ev) =>
      (ev.kpiEntries || []).some((entry) => entry.kpiId === kpiId)
    ).length;

    if (dependentCount > 0) {
      throw new Error(
        `Cannot delete KPI "${target.name}" because ${dependentCount} historical evaluation record(s) reference it. Please deactivate or archive this KPI instead to preserve historical accuracy.`
      );
    }

    await deleteDoc(doc(db, 'org_kpis', kpiId));
    saveToStorage(
      LS_ORG_KEYS.KPIS,
      kpis.filter((k) => k.id !== kpiId)
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: 'DELETE_DYNAMIC_KPI',
      entityType: 'kpi',
      entityId: kpiId,
      details: `${actor.name} permanently deleted KPI "${target.name}" (no historical evaluation dependencies).`,
      oldValue: target,
      newValue: null,
    });

    return true;
  }

  // =========================================================================
  // INDIVIDUAL EVALUATIONS CRUD, WORKFLOW & SUBSCRIPTIONS
  // =========================================================================

  public static async getEvaluations(): Promise<IndividualEvaluation[]> {
    try {
      const snap = await getDocs(collection(db, 'individual_evaluations'));
      const list: IndividualEvaluation[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data() as IndividualEvaluation;
        list.push({ ...data, id: data.id || docSnap.id });
      });
      list.sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
      saveToStorage(LS_ORG_KEYS.EVALUATIONS, list);
      return list;
    } catch (e) {
      console.warn('Firestore getEvaluations fallback to cache:', e);
      return getFromStorage<IndividualEvaluation[]>(LS_ORG_KEYS.EVALUATIONS, []);
    }
  }

  public static subscribeToEvaluations(
    callback: (evaluations: IndividualEvaluation[]) => void
  ): Unsubscribe {
    try {
      return onSnapshot(
        collection(db, 'individual_evaluations'),
        (snap) => {
          const list: IndividualEvaluation[] = [];
          snap.forEach((docSnap) => {
            const data = docSnap.data() as IndividualEvaluation;
            list.push({ ...data, id: data.id || docSnap.id });
          });
          list.sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt).getTime() -
              new Date(a.updatedAt || a.createdAt).getTime()
          );
          saveToStorage(LS_ORG_KEYS.EVALUATIONS, list);
          callback(list);
        },
        (err) => {
          console.warn('Firestore individual_evaluations subscription error:', err);
          callback(getFromStorage<IndividualEvaluation[]>(LS_ORG_KEYS.EVALUATIONS, []));
        }
      );
    } catch (e) {
      console.warn('Failed attaching evaluations snapshot:', e);
      callback(getFromStorage<IndividualEvaluation[]>(LS_ORG_KEYS.EVALUATIONS, []));
      return () => {};
    }
  }

  public static async saveEvaluation(
    evalInput: IndividualEvaluation,
    actor: UserProfile
  ): Promise<IndividualEvaluation> {
    const roles = await PermissionService.getRoles();
    const [existingList, teams] = await Promise.all([
      this.getEvaluations(),
      this.getTeams(),
    ]);
    const existing = existingList.find((e) => e.id === evalInput.id);

    PermissionService.enforcePermission(
      actor,
      'eval.evaluations',
      existing ? 'edit' : 'create',
      roles
    );

    const team = teams.find((t) => t.id === evalInput.teamId);
    if (!team) {
      throw new Error('Selected team does not exist.');
    }

    // Team-scope enforcement: Non-Super-Admin must be an authorized manager of this team
    if (!isUserSuperAdmin(actor) && !this.isTeamManager(actor, team)) {
      throw new Error(
        '403 Forbidden\nYou are not authorized to evaluate employees outside your assigned teams.'
      );
    }

    // Approved evaluations are immutable for non-Super-Admins
    if (existing && existing.status === 'approved' && !isUserSuperAdmin(actor)) {
      throw new Error('Approved evaluations cannot be modified.');
    }

    const desiredStatus: EvaluationStatus =
      evalInput.status === 'submitted' || evalInput.status === 'draft'
        ? evalInput.status
        : existing?.status || 'draft';

    const now = new Date().toISOString();
    const id =
      existing?.id ||
      evalInput.id ||
      `eval_${evalInput.teamCode.toLowerCase()}_${evalInput.employeeId}_${Date.now().toString(36)}`;

    const nextEvaluation: IndividualEvaluation = stripUndefined({
      ...evalInput,
      id,
      status: desiredStatus,
      evaluatorId: existing?.evaluatorId || actor.uid,
      evaluatorName: existing?.evaluatorName || actor.name,
      evaluatorRole: existing?.evaluatorRole || actor.role,
      submittedAt:
        desiredStatus === 'submitted'
          ? evalInput.submittedAt || existing?.submittedAt || now
          : existing?.submittedAt,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });

    await setDoc(doc(db, 'individual_evaluations', nextEvaluation.id), nextEvaluation, {
      merge: true,
    });

    const updated = existing
      ? existingList.map((e) => (e.id === nextEvaluation.id ? nextEvaluation : e))
      : [nextEvaluation, ...existingList];
    saveToStorage(LS_ORG_KEYS.EVALUATIONS, updated);

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'team_member',
      action:
        desiredStatus === 'submitted'
          ? existing
            ? 'SUBMIT_EVALUATION'
            : 'CREATE_AND_SUBMIT_EVALUATION'
          : existing
          ? 'UPDATE_EVALUATION_DRAFT'
          : 'SAVE_EVALUATION_DRAFT',
      entityType: 'evaluation',
      entityId: nextEvaluation.id,
      details: `${actor.name} ${desiredStatus === 'submitted' ? 'submitted' : 'saved draft'} evaluation for ${nextEvaluation.employeeName} (${nextEvaluation.teamName}${nextEvaluation.profileCode ? ` / ${nextEvaluation.profileCode}` : ''}, Period: ${nextEvaluation.periodLabel}, Score: ${nextEvaluation.overallScore}%).`,
      oldValue: existing ? { status: existing.status, overallScore: existing.overallScore } : null,
      newValue: {
        status: nextEvaluation.status,
        overallScore: nextEvaluation.overallScore,
        performanceBand: nextEvaluation.performanceBand,
      },
    });

    return nextEvaluation;
  }

  public static async reviewEvaluation(
    evaluationId: string,
    decision: 'approved' | 'rejected',
    reviewComments: string,
    actor: UserProfile
  ): Promise<IndividualEvaluation> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'eval.evaluations', 'approve', roles);

    const [evaluations, teams] = await Promise.all([
      this.getEvaluations(),
      this.getTeams(),
    ]);
    const existing = evaluations.find((e) => e.id === evaluationId);
    if (!existing) throw new Error('Evaluation record not found.');

    const team = teams.find((t) => t.id === existing.teamId);
    if (!isUserSuperAdmin(actor) && !this.isTeamManager(actor, team)) {
      throw new Error(
        '403 Forbidden\nYou are not authorized to review evaluations outside your assigned teams.'
      );
    }

    if (!isUserSuperAdmin(actor) && existing.employeeId === actor.uid) {
      throw new Error('You cannot approve or reject your own evaluation.');
    }

    const now = new Date().toISOString();
    const updated: IndividualEvaluation = stripUndefined({
      ...existing,
      status: decision,
      reviewComments: reviewComments.trim(),
      reviewedById: actor.uid,
      reviewedByName: actor.name,
      approvedAt: decision === 'approved' ? now : existing.approvedAt,
      rejectedAt: decision === 'rejected' ? now : existing.rejectedAt,
      updatedAt: now,
    });

    await setDoc(doc(db, 'individual_evaluations', evaluationId), updated, { merge: true });
    saveToStorage(
      LS_ORG_KEYS.EVALUATIONS,
      evaluations.map((e) => (e.id === evaluationId ? updated : e))
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: decision === 'approved' ? 'APPROVE_EVALUATION' : 'REJECT_EVALUATION',
      entityType: 'evaluation',
      entityId: evaluationId,
      details: `${actor.name} ${decision} evaluation for ${existing.employeeName} (${existing.teamName}, ${existing.periodLabel}, Score: ${existing.overallScore}%).`,
      oldValue: { status: existing.status },
      newValue: { status: decision, reviewComments: updated.reviewComments },
    });

    return updated;
  }

  public static async deleteEvaluation(
    evaluationId: string,
    actor: UserProfile
  ): Promise<boolean> {
    const roles = await PermissionService.getRoles();
    PermissionService.enforcePermission(actor, 'eval.evaluations', 'delete', roles);

    const [evaluations, teams] = await Promise.all([
      this.getEvaluations(),
      this.getTeams(),
    ]);
    const existing = evaluations.find((e) => e.id === evaluationId);
    if (!existing) throw new Error('Evaluation record not found.');

    const team = teams.find((t) => t.id === existing.teamId);
    if (!isUserSuperAdmin(actor) && !this.isTeamManager(actor, team)) {
      throw new Error(
        '403 Forbidden\nYou are not authorized to delete evaluations outside your assigned teams.'
      );
    }

    if (existing.status === 'approved' && !isUserSuperAdmin(actor)) {
      throw new Error('Approved evaluations cannot be deleted except by Super Admin.');
    }

    await deleteDoc(doc(db, 'individual_evaluations', evaluationId));
    saveToStorage(
      LS_ORG_KEYS.EVALUATIONS,
      evaluations.filter((e) => e.id !== evaluationId)
    );

    await DataService.logAudit({
      userId: actor.uid,
      userName: actor.name,
      userRole: (actor.role as UserRole) || 'super_admin',
      action: 'DELETE_EVALUATION',
      entityType: 'evaluation',
      entityId: evaluationId,
      details: `${actor.name} deleted ${existing.status} evaluation for ${existing.employeeName} (${existing.teamName}, ${existing.periodLabel}).`,
      oldValue: existing,
      newValue: null,
    });

    return true;
  }
}
