import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  auth,
  handleFirestoreError,
  isFirestorePermissionError,
  OperationType,
  provisionMemberAuthAccount,
} from '../firebase';
import {
  UserProfile,
  ProfileCode,
  KPIConfig,
  PerformancePeriod,
  PerformanceRecord,
  AuditLog,
  AppSettings,
  UserRole,
  UserStatus,
  TeamDefinition,
  ProfileDefinitionConfig,
  PMPeriodType,
  RecordApprovalStatus,
} from '../types';
import {
  getCurrentISTMonthAndYear,
  normalizePMEntryType,
} from '../utils/monthUtils';
import {
  DEFAULT_KPIS,
  DEFAULT_NEGATIVE_KPIS,
  DEFAULT_SETTINGS,
  sanitizeNumber,
  resolveTeamsList,
  resolveProfilesList,
  resolveUserTeam,
  resolveUserTeamId,
  calculateLeaderboard,
  mergeDefaultNegativeKPIs,
  isNegativeKPI,
  getNegativeKPIsForUser,
  buildNegativeKpiSnapshot,
  snapshotToKPIConfigs,
  inferNegativeCategory,
} from './calculationService';
import { PermissionService } from './permissionService';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';
import { AppRole, TeamVisibilityMode } from '../types/permissions';

// Fallback Local Storage Keys for resilience & speed
const LS_KEYS = {
  USERS: 'tiger_users_v2',
  DELETED_USERS: 'tiger_deleted_users_v2',
  KPIS: 'tiger_kpis_v2',
  PERIODS: 'tiger_periods_v2',
  DELETED_PERIODS: 'tiger_deleted_periods_v2',
  RECORDS: 'tiger_records_v2',
  DELETED_RECORDS: 'tiger_deleted_records_v2',
  SETTINGS: 'tiger_settings_v2',
  AUDIT: 'tiger_audit_v2',
};

// Initial User Roster (Clean Slate - Database is Single Source of Truth)
export const INITIAL_USERS: UserProfile[] = [];

// Initial Performance Periods (Clean Slate - Database is Single Source of Truth)
export const INITIAL_PERIODS: PerformancePeriod[] = [];

export const INITIAL_PERIOD_IDS = new Set<string>();

// Initial Performance Records (Clean Slate - No hardcoded dummy data)
export const INITIAL_RECORDS: PerformanceRecord[] = [];

// Initial Audit Logs (Clean Slate)
export const INITIAL_AUDIT_LOGS: AuditLog[] = [];

/**
 * Helper to get data from LocalStorage
 */
function getFromStorage<T>(key: string, fallback: T): T {
  try {
    const data = localStorage.getItem(key);
    if (data) {
      return JSON.parse(data);
    }
  } catch (e) {
    console.warn(`Error loading ${key} from storage:`, e);
  }
  return fallback;
}

/**
 * Helper to save data to LocalStorage
 */
function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`Error saving ${key} to storage:`, e);
  }
}

/**
 * Strip password, undefined, and null fields so writes strictly comply with Firestore security rules:
 * allow create, update: if !('password' in incoming());
 */
export function stripUserForFirestore<T extends Record<string, any>>(user: T): Record<string, any> {
  const stringLimits: Record<string, number> = {
    uid: 128,
    userId: 128,
    authUid: 128,
    legacyDocId: 128,
    legacyUid: 128,
    authProvider: 64,
    name: 200,
    email: 254,
    role: 64,
    department: 200,
    team: 100,
    teamId: 100,
    teamName: 150,
    profileCode: 64,
    avatarUrl: 1048576,
    registrationNotes: 1000,
    rejectionReason: 500,
  };
  const listKeys = new Set(['assignedTeams', 'assignedProfiles', 'visibleLeaderboardTeams']);
  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(user)) {
    if (key === 'password' || val === undefined || val === null) continue;
    if (key in stringLimits) {
      const str = typeof val === 'string' ? val : String(val);
      if (key === 'avatarUrl' && str.length > stringLimits[key]) {
        continue; // Drop oversized base64 avatar rather than failing rule write
      }
      cleaned[key] = str.slice(0, stringLimits[key]);
    } else if (listKeys.has(key)) {
      if (Array.isArray(val)) {
        cleaned[key] = val.slice(0, 50).map((item) => String(item));
      }
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

/**
 * Service Class for Firestore & Local Persistence
 */
export class DataService {
  private static isInitialized = false;

  /**
   * Initialize data service - Strictly relies on existing database records.
   * Never seeds fake users, dummy periods, or synthetic records.
   */
  public static async initializeData(): Promise<void> {
    this.isInitialized = true;
  }

  // ================= USERS =================

  public static getDeletedUserIds(): Set<string> {
    const raw = getFromStorage<string[]>(LS_KEYS.DELETED_USERS, []);
    return new Set((raw || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
  }

  public static addDeletedUserIds(ids: string[]) {
    const current = getFromStorage<string[]>(LS_KEYS.DELETED_USERS, []);
    const set = new Set((current || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
    for (const id of ids) {
      if (id && id.trim()) {
        set.add(id.trim().toLowerCase());
      }
    }
    saveToStorage(LS_KEYS.DELETED_USERS, Array.from(set));
  }

  public static unmarkDeletedUserId(id: string) {
    const current = getFromStorage<string[]>(LS_KEYS.DELETED_USERS, []);
    const clean = (id || '').trim().toLowerCase();
    const updated = (current || []).filter((x) => String(x).trim().toLowerCase() !== clean);
    saveToStorage(LS_KEYS.DELETED_USERS, updated);
  }

  public static consolidateUsers(rawUsers: (Partial<UserProfile> & { uid?: string; userId?: string; email?: string })[]): UserProfile[] {
    const deletedSet = this.getDeletedUserIds();
    const isDeleted = (u: Partial<UserProfile> & { uid?: string; userId?: string; email?: string }) => {
      if (!u) return true;
      if (u.uid && deletedSet.has(u.uid.toLowerCase())) return true;
      if (u.userId && deletedSet.has(u.userId.toLowerCase())) return true;
      if (u.email && deletedSet.has(u.email.toLowerCase())) return true;
      return false;
    };

    const map = new Map<string, UserProfile>();

    for (const raw of rawUsers) {
      if (!raw || isDeleted(raw)) continue;

      const rawUserId = (raw.userId || raw.uid || '').trim().toLowerCase();
      const normalizedUserId = rawUserId || (raw.email ? raw.email.split('@')[0].trim().toLowerCase() : `user_${Date.now()}`);
      const uid = raw.uid || `user_${normalizedUserId.replace(/[^a-z0-9]/g, '_')}`;

      if (deletedSet.has(uid.toLowerCase()) || deletedSet.has(normalizedUserId.toLowerCase())) {
        continue;
      }

      const resolvedTeam: string =
        (raw.team && raw.team.trim()) ||
        (raw.teamId && raw.teamId.trim().toUpperCase()) ||
        (raw.department?.toLowerCase().includes('it') ? 'IT' : raw.department?.toLowerCase().includes('smm') ? 'SMM' : '');
      const resolvedTeamId: string =
        (raw.teamId && raw.teamId.trim().toLowerCase()) ||
        resolvedTeam.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const resolvedProfile: ProfileCode =
        raw.profileCode || (resolvedTeam.toUpperCase() === 'IT' ? 'PR' : resolvedTeam.toUpperCase() === 'SMM' ? 'RR' : '');
      const resolvedAssignedTeams = Array.isArray(raw.assignedTeams)
        ? Array.from(new Set(raw.assignedTeams.map((t) => String(t).trim().toLowerCase()).filter(Boolean)))
        : resolvedTeamId
        ? [resolvedTeamId]
        : [];
      const resolvedAssignedProfiles = Array.isArray(raw.assignedProfiles)
        ? Array.from(new Set(raw.assignedProfiles.map((p) => String(p).trim().toUpperCase()).filter(Boolean)))
        : resolvedProfile
        ? [resolvedProfile.toUpperCase()]
        : [];

      const rawStatus = String(raw.status || 'active').trim().toLowerCase();
      const normalizedStatus: UserStatus =
        rawStatus === 'approved' || rawStatus === 'active'
          ? 'active'
          : rawStatus === 'disabled'
          ? 'disabled'
          : rawStatus === 'rejected'
          ? 'rejected'
          : rawStatus === 'pending_approval'
          ? 'pending_approval'
          : 'active';

      const item: UserProfile = {
        uid,
        userId: normalizedUserId,
        ...(raw.authUid ? { authUid: raw.authUid } : {}),
        ...(raw.legacyDocId ? { legacyDocId: raw.legacyDocId } : {}),
        ...(raw.legacyUid ? { legacyUid: raw.legacyUid } : {}),
        ...(raw.authProvider ? { authProvider: raw.authProvider } : {}),
        name: (raw.name || normalizedUserId || 'Team Member').trim(),
        email: (raw.email || `${normalizedUserId}@itsmmtigers.com`).trim().toLowerCase(),
        password: (raw.password || '').trim() || 'tiger2026',
        role: raw.role || 'team_member',
        status: normalizedStatus,
        department: raw.department || (resolvedTeam ? `${resolvedTeam} Team` : 'Unassigned'),
        team: resolvedTeam,
        teamId: resolvedTeamId,
        profileCode: resolvedProfile,
        assignedTeams: resolvedAssignedTeams,
        assignedProfiles: resolvedAssignedProfiles,
        managerId: raw.managerId,
        managerName: raw.managerName,
        avatarUrl:
          raw.avatarUrl ||
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        joiningDate: raw.joiningDate || new Date().toISOString().split('T')[0],
        moduleAssignment: raw.moduleAssignment || (raw.department?.toLowerCase().includes('sales') ? 'sales' : 'both'),
        salesDepartment: raw.salesDepartment || resolvedTeam,
        salesProfileCode: raw.salesProfileCode || resolvedProfile,
        salesAssignedProfiles: raw.salesAssignedProfiles,
        permissionOverride: raw.permissionOverride,
        leaderboardVisibilityMode: raw.leaderboardVisibilityMode,
        visibleLeaderboardTeams: raw.visibleLeaderboardTeams,
        createdAt: raw.createdAt || new Date().toISOString(),
        updatedAt: raw.updatedAt || new Date().toISOString(),
        registrationNotes: raw.registrationNotes,
        rejectionReason: raw.rejectionReason,
        approvedBy: raw.approvedBy,
        approvedAt: raw.approvedAt,
        lastLogin: raw.lastLogin,
      };

      // Match existing by normalized keys
      const existingKey = Array.from(map.keys()).find((k) => {
        const ex = map.get(k);
        if (!ex) return false;
        return (
          ex.uid === item.uid ||
          (ex.authUid && item.authUid && ex.authUid === item.authUid) ||
          ex.userId.toLowerCase() === item.userId.toLowerCase() ||
          ex.email.toLowerCase() === item.email.toLowerCase()
        );
      });

      if (existingKey) {
        const existing = map.get(existingKey)!;
        // Status resolution: if either is active/approved, active takes precedence over pending_approval
        let resolvedStatus: UserStatus = item.status;
        if (existing.status === 'active' || item.status === 'active' || existing.approvedAt || item.approvedAt) {
          resolvedStatus = 'active';
        } else if (existing.status === 'disabled' || item.status === 'disabled') {
          resolvedStatus = 'disabled';
        } else if (existing.status === 'rejected' || item.status === 'rejected') {
          resolvedStatus = 'rejected';
        } else {
          resolvedStatus = 'pending_approval';
        }

        const canonicalAuthUid = item.authUid || existing.authUid;
        const legacyUidCandidate =
          item.legacyUid ||
          existing.legacyUid ||
          (canonicalAuthUid && existing.uid !== canonicalAuthUid
            ? existing.uid
            : canonicalAuthUid && item.uid !== canonicalAuthUid
            ? item.uid
            : undefined);

        const merged: UserProfile = {
          ...existing,
          ...item,
          uid: canonicalAuthUid || existing.uid || item.uid,
          ...(canonicalAuthUid ? { authUid: canonicalAuthUid } : {}),
          ...(legacyUidCandidate ? { legacyUid: legacyUidCandidate } : {}),
          ...(item.legacyDocId || existing.legacyDocId
            ? { legacyDocId: item.legacyDocId || existing.legacyDocId }
            : {}),
          ...(item.authProvider || existing.authProvider
            ? { authProvider: item.authProvider || existing.authProvider }
            : {}),
          userId: existing.userId || item.userId,
          status: resolvedStatus,
          approvedBy: item.approvedBy || existing.approvedBy,
          approvedAt: item.approvedAt || existing.approvedAt,
          role: item.role || existing.role || 'team_member',
          profileCode: item.profileCode || existing.profileCode,
          assignedTeams:
            item.assignedTeams && item.assignedTeams.length > 0
              ? item.assignedTeams
              : existing.assignedTeams,
          assignedProfiles:
            item.assignedProfiles && item.assignedProfiles.length > 0
              ? item.assignedProfiles
              : existing.assignedProfiles,
          password:
            item.password && item.password !== 'tiger2026'
              ? item.password
              : existing.password || item.password || 'tiger2026',
        };
        map.set(existingKey, merged);
      } else {
        map.set(item.userId.toLowerCase(), item);
      }
    }

    return Array.from(map.values());
  }

  public static async getUsers(): Promise<UserProfile[]> {
    const rawList: (Partial<UserProfile> & { uid?: string; userId?: string; email?: string })[] = [];
    const deletedSet = this.getDeletedUserIds();

    // Guard: Unauthenticated visitors must never query Firestore directly
    if (!auth.currentUser) {
      const localUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
      const nonDeleted = localUsers.filter(
        (u) =>
          !deletedSet.has((u.uid || '').toLowerCase()) &&
          !deletedSet.has((u.userId || '').toLowerCase())
      );
      return this.consolidateUsers(nonDeleted);
    }

    // 1. Fetch Firestore users (Primary Source of Truth)
    try {
      const snap = await getDocs(collection(db, 'users'));
      if (!snap.empty) {
        for (const docSnap of snap.docs) {
          const cloudData = docSnap.data() as Partial<UserProfile>;
          const cloudUser: Partial<UserProfile> = {
            ...cloudData,
            uid: cloudData.uid || docSnap.id,
            userId: cloudData.userId || docSnap.id,
          };
          if (
            deletedSet.has(docSnap.id.toLowerCase()) ||
            (cloudUser.uid && deletedSet.has(cloudUser.uid.toLowerCase())) ||
            (cloudUser.userId && deletedSet.has(cloudUser.userId.toLowerCase()))
          ) {
            deleteDoc(docSnap.ref).catch(() => {});
          } else {
            rawList.push(cloudUser);
          }
        }
        const finalUsers = this.consolidateUsers(rawList);
        saveToStorage(LS_KEYS.USERS, finalUsers);
        return finalUsers;
      } else {
        saveToStorage(LS_KEYS.USERS, []);
        return [];
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'users');
      }
      console.warn('Firestore getUsers error, fallback to resilient local cache:', e);
      // Offline fallback: load cached real users from local storage
      const localUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
      const nonDeleted = localUsers.filter(
        (u) =>
          !deletedSet.has((u.uid || '').toLowerCase()) &&
          !deletedSet.has((u.userId || '').toLowerCase())
      );
      return this.consolidateUsers(nonDeleted);
    }
  }

  /**
   * Resolves, links, and persists the authenticated Firebase user profile.
   * Seamlessly links existing Super Admin and employee accounts matching by email,
   * preserving historical performance records and assigned scopes while adhering
   * strictly to Firestore security rules (never writing password fields).
   */
  public static async resolveAuthenticatedUserProfile(
    fbUser: {
      uid: string;
      email?: string | null;
      displayName?: string | null;
      photoURL?: string | null;
      providerData?: any[];
    },
    registrationDetails?: {
      name?: string;
      userId?: string;
      department?: string;
      team?: string;
      teamId?: string;
      profileCode?: ProfileCode;
      assignedTeams?: string[];
      assignedProfiles?: string[];
      avatarUrl?: string;
      notes?: string;
    }
  ): Promise<UserProfile> {
    const cleanEmail = (fbUser.email || '').trim().toLowerCase();
    const isSuperEmail =
      cleanEmail === 'prakash.choudhary@coozmoo.com' ||
      cleanEmail === 'ecomdeveloper007@gmail.com' ||
      cleanEmail === 'superadmin@growthcrm.com';

    let matchedProfile: UserProfile | null = null;
    let legacyDocId: string | undefined;
    let hasDirectUidDoc = false;

    // 1. Direct document check at /users/{fbUser.uid}
    try {
      const directSnap = await getDoc(doc(db, 'users', fbUser.uid));
      if (directSnap.exists()) {
        hasDirectUidDoc = true;
        matchedProfile = directSnap.data() as UserProfile;
      }
    } catch (err) {
      console.warn('Error reading user doc by direct uid:', err);
    }

    // 2. Lookup by authUid or email (case fallback) to link legacy or active user docs
    // Also runs if direct UID doc exists with pending_approval so we can recover from an approved legacy doc
    if (!matchedProfile || matchedProfile.status !== 'active') {
      const isDocActive = (st?: string) => !st || st.toLowerCase() === 'active' || st.toLowerCase() === 'approved';
      const tryMatchDocs = (docs: any[]) => {
        if (!docs || docs.length === 0) return;
        const preferredSnap =
          docs.find((d) => d.id !== fbUser.uid && isDocActive(d.data()?.status)) ||
          docs.find((d) => isDocActive(d.data()?.status)) ||
          docs[0];
        const preferredData = preferredSnap.data() as UserProfile;
        if (
          !matchedProfile ||
          (matchedProfile.status === 'pending_approval' && isDocActive(preferredData.status))
        ) {
          if (preferredSnap.id !== fbUser.uid) {
            legacyDocId = preferredSnap.id;
          }
          matchedProfile = preferredData;
        }
      };

      try {
        const authUidSnap = await getDocs(
          query(collection(db, 'users'), where('authUid', '==', fbUser.uid))
        );
        tryMatchDocs(authUidSnap.docs);
      } catch (err) {
        console.warn('Error querying user doc by authUid:', err);
      }

      if (cleanEmail && (!matchedProfile || matchedProfile.status !== 'active')) {
        try {
          let emailSnap = await getDocs(query(collection(db, 'users'), where('email', '==', cleanEmail)));
          if (emailSnap.empty && fbUser.email && fbUser.email.trim() !== cleanEmail) {
            emailSnap = await getDocs(
              query(collection(db, 'users'), where('email', '==', fbUser.email.trim()))
            );
          }
          tryMatchDocs(emailSnap.docs);
        } catch (err) {
          console.warn('Error querying user doc by email:', err);
        }
      }
    }

    const providerId = fbUser.providerData?.[0]?.providerId || 'password';
    const now = new Date().toISOString();

    if (matchedProfile) {
      const rawMatchedStatus = String(matchedProfile.status || 'active').trim().toLowerCase();
      const normalizedMatchedStatus: UserStatus =
        rawMatchedStatus === 'approved' || rawMatchedStatus === 'active'
          ? 'active'
          : rawMatchedStatus === 'disabled'
          ? 'disabled'
          : rawMatchedStatus === 'rejected'
          ? 'rejected'
          : rawMatchedStatus === 'pending_approval'
          ? 'pending_approval'
          : 'active';
      const resolvedRole: UserRole = isSuperEmail ? 'super_admin' : (matchedProfile.role || 'team_member');
      const resolvedStatus: UserStatus = isSuperEmail ? 'active' : normalizedMatchedStatus;
      const preservedLegacyUid =
        matchedProfile.legacyUid ||
        (matchedProfile.uid && matchedProfile.uid !== fbUser.uid
          ? matchedProfile.uid
          : legacyDocId || matchedProfile.userId);

      const linkedProfile: UserProfile = {
        ...matchedProfile,
        uid: fbUser.uid,
        authUid: fbUser.uid,
        ...(legacyDocId ? { legacyDocId } : {}),
        ...(preservedLegacyUid ? { legacyUid: preservedLegacyUid } : {}),
        userId: (matchedProfile.userId || cleanEmail.split('@')[0] || fbUser.uid).trim().toLowerCase(),
        email: cleanEmail || (matchedProfile.email || '').trim().toLowerCase(),
        name: (matchedProfile.name || fbUser.displayName || cleanEmail.split('@')[0] || 'Team Member').trim(),
        avatarUrl: fbUser.photoURL || matchedProfile.avatarUrl,
        role: resolvedRole,
        status: resolvedStatus,
        authProvider: providerId,
        lastLogin: now,
        updatedAt: now,
      };

      try {
        if (hasDirectUidDoc && !legacyDocId && !isSuperEmail) {
          // Only update minimal self-login fields allowed by Action 4 when active
          if (resolvedStatus === 'active') {
            await setDoc(
              doc(db, 'users', fbUser.uid),
              {
                authUid: fbUser.uid,
                authProvider: providerId,
                lastLogin: now,
                updatedAt: now,
              },
              { merge: true }
            );
          }
        } else {
          // First-time linking from legacy doc (Case 4), recovering stub (Action 5), or Super Admin
          await setDoc(doc(db, 'users', fbUser.uid), stripUserForFirestore(linkedProfile), { merge: true });
          if (legacyDocId && legacyDocId !== fbUser.uid && (resolvedStatus === 'active' || isSuperEmail)) {
            await setDoc(
              doc(db, 'users', legacyDocId),
              { authUid: fbUser.uid, authProvider: providerId, lastLogin: now, updatedAt: now },
              { merge: true }
            ).catch(() => {});
          }
        }
      } catch (e) {
        console.warn('Error persisting linked user to Firestore:', e);
      }

      const cachedUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
      const idx = cachedUsers.findIndex(
        (u) =>
          u.uid === fbUser.uid ||
          (cleanEmail && u.email && u.email.toLowerCase() === cleanEmail) ||
          (legacyDocId && u.uid === legacyDocId)
      );
      if (idx >= 0) {
        cachedUsers[idx] = linkedProfile;
      } else {
        cachedUsers.push(linkedProfile);
      }
      saveToStorage(LS_KEYS.USERS, this.consolidateUsers(cachedUsers));

      return linkedProfile;
    }

    // 3. New User Registration or Initial Sign-In
    const normalizedUserId = (
      registrationDetails?.userId ||
      (cleanEmail ? cleanEmail.split('@')[0] : `user_${Date.now()}`)
    )
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');

    const newUser: UserProfile = {
      uid: fbUser.uid,
      userId: normalizedUserId || fbUser.uid,
      authUid: fbUser.uid,
      name: (registrationDetails?.name || fbUser.displayName || normalizedUserId || 'Team Member').trim(),
      email: cleanEmail || `${normalizedUserId}@itsmmtigers.com`,
      role: isSuperEmail ? 'super_admin' : 'team_member',
      status: isSuperEmail ? 'active' : 'pending_approval',
      department:
        registrationDetails?.department ||
        (registrationDetails?.team ? `${registrationDetails.team} Team` : 'Unassigned'),
      team: registrationDetails?.team || '',
      teamId: registrationDetails?.teamId || '',
      profileCode: registrationDetails?.profileCode || ('' as any),
      assignedTeams:
        registrationDetails?.assignedTeams || (registrationDetails?.teamId ? [registrationDetails.teamId] : []),
      assignedProfiles:
        registrationDetails?.assignedProfiles ||
        (registrationDetails?.profileCode ? [registrationDetails.profileCode] : []),
      avatarUrl:
        registrationDetails?.avatarUrl ||
        fbUser.photoURL ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      joiningDate: new Date().toISOString().split('T')[0],
      authProvider: providerId,
      registrationNotes: registrationDetails?.notes || 'Manually registered account',
      createdAt: now,
      updatedAt: now,
      lastLogin: now,
    };

    try {
      await setDoc(doc(db, 'users', fbUser.uid), stripUserForFirestore(newUser), { merge: true });
      if (newUser.status === 'pending_approval') {
        await this.logAudit({
          userId: fbUser.uid,
          userName: newUser.name,
          userRole: 'team_member',
          action: 'Registration Request Submitted',
          entityType: 'user',
          entityId: fbUser.uid,
          details: `New registration submitted by ${newUser.name} (${newUser.userId}, ${newUser.email}, Team: ${newUser.team || 'Unassigned'}). Pending approval.`,
          newValue: newUser,
        }).catch(() => {});
      }
    } catch (e) {
      console.error('Error saving new user doc:', e);
      if (registrationDetails) {
        throw new Error('Could not save your registration profile to the database. Please try again.');
      }
    }

    const cachedUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
    cachedUsers.push(newUser);
    saveToStorage(LS_KEYS.USERS, this.consolidateUsers(cachedUsers));

    return newUser;
  }

  /**
   * Provisions Firebase Auth Email/Password login credentials for already-registered
   * Firestore directory users who do not yet have a Firebase Auth account.
   * Must only be called while an Admin / Super Admin is signed in.
   */
  public static async syncLegacyUserAuthAccounts(
    users: UserProfile[],
    options?: { maxBatch?: number }
  ): Promise<{
    provisioned: number;
    alreadyExisted: number;
    failed: number;
    providerDisabled?: boolean;
    rateLimited?: boolean;
  }> {
    const candidates = users.filter(
      (u) =>
        u &&
        u.status === 'active' &&
        !u.authUid &&
        !u.authProvider &&
        u.email &&
        u.email.includes('@')
    );

    const maxBatch = options?.maxBatch ?? candidates.length;
    let provisioned = 0;
    let alreadyExisted = 0;
    let failed = 0;
    let providerDisabled = false;
    let rateLimited = false;

    for (const u of candidates.slice(0, maxBatch)) {
      const cleanEmail = u.email.trim().toLowerCase();
      const rawPass = (u.password || '').trim();
      const effectivePassword = rawPass.length >= 6 ? rawPass : 'tiger2026';

      const res = await provisionMemberAuthAccount(cleanEmail, effectivePassword);
      if (!res.success) {
        if (res.errorCode === 'auth/operation-not-allowed') {
          providerDisabled = true;
          break;
        }
        if (res.errorCode === 'auth/too-many-requests') {
          rateLimited = true;
          break;
        }
        failed += 1;
        continue;
      }

      const now = new Date().toISOString();
      if (res.alreadyExists) {
        alreadyExisted += 1;
      } else {
        provisioned += 1;
      }

      const updatedDoc: UserProfile = {
        ...u,
        ...(res.authUid ? { authUid: res.authUid } : {}),
        authProvider: 'password',
        updatedAt: now,
      };

      try {
        await setDoc(doc(db, 'users', u.uid), stripUserForFirestore(updatedDoc), { merge: true });
      } catch (e) {
        console.warn(`Could not persist authProvider link for ${cleanEmail}:`, e);
      }
    }

    return { provisioned, alreadyExisted, failed, providerDisabled, rateLimited };
  }

  public static async saveUser(
    user: UserProfile,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const [settings, allUsers] = await Promise.all([this.getSettings(), this.getUsers()]);
    const resolvedTeams = resolveTeamsList(settings.teams, allUsers);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, allUsers);

    const rawUserId = (user.userId || user.uid || '').trim().toLowerCase();
    const normalizedUserId = rawUserId || (user.email ? user.email.split('@')[0].trim().toLowerCase() : `user_${Date.now()}`);
    const uid = user.uid || `user_${normalizedUserId.replace(/[^a-z0-9]/g, '_')}_${Date.now()}`;

    const existing = allUsers.find(
      (u) =>
        u.uid === uid ||
        (u.userId && u.userId.toLowerCase() === normalizedUserId) ||
        (user.email && u.email && u.email.toLowerCase() === user.email.trim().toLowerCase())
    ) || null;
    const isNew = !existing;

    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const actorIsSuper = isUserSuperAdmin(authActor);
    const isSelfLoginOrProfileUpdate =
      !isNew &&
      existing &&
      (authActor.uid === existing.uid || authActor.userId.toLowerCase() === existing.userId.toLowerCase());

    if (!actorIsSuper && !isSelfLoginOrProfileUpdate) {
      const action = isNew ? 'create' : 'edit';
      const hasMembersAccess =
        PermissionService.canManageEmployeeInScope(
          authActor,
          existing || user,
          resolvedTeams,
          action,
          roles,
          resolvedProfiles
        ) || PermissionService.checkUserPermission(authActor, 'admin.users', action, roles);

      if (!hasMembersAccess) {
        throw new Error('403 Forbidden: You do not have permission to create or modify this user.');
      }
      if (!PermissionService.canAccessTargetEntity(authActor, existing || user, roles, resolvedTeams, resolvedProfiles)) {
        throw new Error('403 Forbidden: You cannot manage users outside your assigned team/profile scope.');
      }
    }

    // Remove from deleted list if intentionally saving/updating
    this.unmarkDeletedUserId(normalizedUserId);
    this.unmarkDeletedUserId(uid);
    if (user.email) this.unmarkDeletedUserId(user.email);

    // Resolve team & profile dynamically against configured Teams & Profiles
    const matchedTeam = resolvedTeams.find(
      (t) =>
        (user.teamId && t.id.toLowerCase() === user.teamId.trim().toLowerCase()) ||
        (user.team && (t.code.toLowerCase() === user.team.trim().toLowerCase() || t.name.toLowerCase() === user.team.trim().toLowerCase())) ||
        (user.department && t.name.toLowerCase() === user.department.trim().toLowerCase())
    );
    const resolvedTeam = matchedTeam?.code || (user.team && user.team.trim()) || '';
    const resolvedTeamId =
      matchedTeam?.id ||
      (user.teamId && user.teamId.trim().toLowerCase()) ||
      resolvedTeam.toLowerCase().replace(/[^a-z0-9_]+/g, '_');

    const matchedProfile = resolvedProfiles.find(
      (p) => user.profileCode && p.code.toUpperCase() === user.profileCode.trim().toUpperCase()
    );
    const resolvedProfileCode = matchedProfile?.code || (user.profileCode || '').trim().toUpperCase();

    const assignedTeams = Array.from(
      new Set(
        (user.assignedTeams && user.assignedTeams.length > 0
          ? user.assignedTeams
          : resolvedTeamId
          ? [resolvedTeamId]
          : []
        )
          .map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams))
          .filter(Boolean)
      )
    );
    const assignedProfiles = Array.from(
      new Set(
        (user.assignedProfiles && user.assignedProfiles.length > 0
          ? user.assignedProfiles
          : resolvedProfileCode
          ? [resolvedProfileCode]
          : []
        )
          .map((p) => p.trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const cleanUser: UserProfile = {
      ...user,
      uid,
      userId: normalizedUserId,
      name: (user.name || normalizedUserId).trim(),
      email: (user.email || `${normalizedUserId}@itsmmtigers.com`).trim().toLowerCase(),
      password: (user.password || '').trim() || 'tiger2026',
      status: user.status || 'active',
      role: user.role || 'team_member',
      department: user.department || matchedTeam?.name || (resolvedTeam ? `${resolvedTeam} Team` : ''),
      team: resolvedTeam,
      teamId: resolvedTeamId,
      profileCode: resolvedProfileCode,
      assignedTeams,
      assignedProfiles,
      avatarUrl:
        user.avatarUrl ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      joiningDate: user.joiningDate || new Date().toISOString().split('T')[0],
      moduleAssignment: user.moduleAssignment || 'both',
      salesDepartment: user.salesDepartment || resolvedTeam,
      salesProfileCode: user.salesProfileCode || resolvedProfileCode,
      leaderboardVisibilityMode: user.leaderboardVisibilityMode ?? existing?.leaderboardVisibilityMode,
      visibleLeaderboardTeams: Array.from(
        new Set(
          (user.visibleLeaderboardTeams ?? existing?.visibleLeaderboardTeams ?? [])
            .map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams))
            .filter(Boolean)
        )
      ),
      createdAt: user.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Strict Super Admin Access: Only Super Admin can assign/change roles, permission overrides, or team leaderboard visibility
    if (!actorIsSuper) {
      if (existing) {
        cleanUser.role = existing.role || 'team_member';
        cleanUser.permissionOverride = existing.permissionOverride;
        cleanUser.leaderboardVisibilityMode = existing.leaderboardVisibilityMode;
        cleanUser.visibleLeaderboardTeams = existing.visibleLeaderboardTeams;
        if (isSelfLoginOrProfileUpdate) {
          // Self profile/login update cannot alter own role, status, or assigned team/profile scope
          // Preserve existing optional keys identically so security rule affectedKeys() remains minimal
          cleanUser.status = existing.status;
          cleanUser.teamId = existing.teamId;
          cleanUser.team = existing.team;
          cleanUser.profileCode = existing.profileCode;
          cleanUser.assignedTeams = existing.assignedTeams;
          cleanUser.assignedProfiles = existing.assignedProfiles;
          if (existing.moduleAssignment !== undefined) {
            cleanUser.moduleAssignment = existing.moduleAssignment;
          } else {
            delete cleanUser.moduleAssignment;
          }
          if (existing.salesDepartment !== undefined) {
            cleanUser.salesDepartment = existing.salesDepartment;
          } else {
            delete cleanUser.salesDepartment;
          }
          if (existing.salesProfileCode !== undefined) {
            cleanUser.salesProfileCode = existing.salesProfileCode;
          } else {
            delete cleanUser.salesProfileCode;
          }
          if (existing.visibleLeaderboardTeams !== undefined) {
            cleanUser.visibleLeaderboardTeams = existing.visibleLeaderboardTeams;
          } else {
            delete cleanUser.visibleLeaderboardTeams;
          }
        }
      } else {
        cleanUser.role = 'team_member';
        cleanUser.permissionOverride = undefined;
        cleanUser.leaderboardVisibilityMode = undefined;
        cleanUser.visibleLeaderboardTeams = undefined;
      }

      if (!isSelfLoginOrProfileUpdate && !PermissionService.canAccessTargetEntity(authActor, cleanUser, roles, resolvedTeams, resolvedProfiles)) {
        throw new Error('403 Forbidden: Target team or profile is outside your assigned scope.');
      }
    }

    const users = getFromStorage<UserProfile[]>(LS_KEYS.USERS, INITIAL_USERS);
    const idx = users.findIndex(
      (u) =>
        u.uid === cleanUser.uid ||
        (u.userId && u.userId.toLowerCase() === cleanUser.userId.toLowerCase()) ||
        (u.email && u.email.toLowerCase() === cleanUser.email.toLowerCase())
    );
    if (idx >= 0) {
      users[idx] = cleanUser;
    } else {
      users.push(cleanUser);
    }
    saveToStorage(LS_KEYS.USERS, users);

    try {
      await setDoc(doc(db, 'users', cleanUser.uid), stripUserForFirestore(cleanUser), { merge: true });
    } catch (e) {
      console.warn('Firestore saveUser error, stored locally:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: isNew ? 'User Created' : 'User Updated',
        entityType: 'user',
        entityId: cleanUser.uid,
        details: `${isNew ? 'Created' : 'Updated'} user ${cleanUser.name} (${cleanUser.userId}, Role: ${cleanUser.role}, Status: ${cleanUser.status})`,
        newValue: cleanUser,
      });
    } catch (err) {
      console.warn('Audit log save error:', err);
    }
  }

  public static async updateUserDepartmentAndProfile(
    userId: string,
    department: string,
    profileCode: ProfileCode,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole },
    team?: string,
    teamId?: string,
    managerId?: string,
    managerName?: string,
    assignedTeams?: string[],
    assignedProfiles?: string[]
  ): Promise<UserProfile | null> {
    const [{ user: authActor, roles }, settings, allUsers] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, allUsers);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, allUsers);

    const prevUser = allUsers.find(
      (x) => x.uid === userId || (x.userId && x.userId.toLowerCase() === userId.toLowerCase())
    );
    if (!prevUser) return null;

    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.canManageEmployeeInScope(authActor, prevUser, resolvedTeams, 'edit', roles, resolvedProfiles)
    ) {
      throw new Error('403 Forbidden: You do not have permission to update this member.');
    }

    const cleanProfile = (profileCode || '').trim().toUpperCase();
    const matchedProfile = resolvedProfiles.find((p) => p.code.toUpperCase() === cleanProfile);
    const matchedTeam = resolvedTeams.find(
      (t) =>
        (teamId && t.id.toLowerCase() === teamId.trim().toLowerCase()) ||
        (team && (t.code.toLowerCase() === team.trim().toLowerCase() || t.name.toLowerCase() === team.trim().toLowerCase())) ||
        (matchedProfile && t.id.toLowerCase() === matchedProfile.teamId.toLowerCase())
    );

    const resolvedTeam: string = matchedTeam?.code || (team && team.trim()) || prevUser.team || '';
    const resolvedTeamId: string =
      matchedTeam?.id ||
      (teamId && teamId.trim().toLowerCase()) ||
      resolvedTeam.toLowerCase().replace(/[^a-z0-9_]+/g, '_');

    const finalAssignedTeams = assignedTeams
      ? Array.from(new Set(assignedTeams.map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams)).filter(Boolean)))
      : resolvedTeamId
      ? [resolvedTeamId]
      : prevUser.assignedTeams;
    const finalAssignedProfiles = assignedProfiles
      ? Array.from(new Set(assignedProfiles.map((p) => p.trim().toUpperCase()).filter(Boolean)))
      : cleanProfile
      ? [cleanProfile]
      : prevUser.assignedProfiles;

    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.canAccessTargetEntity(
        authActor,
        {
          teamId: resolvedTeamId,
          team: resolvedTeam,
          department: department.trim(),
          profileCode: cleanProfile,
          assignedTeams: finalAssignedTeams,
          assignedProfiles: finalAssignedProfiles,
        },
        roles,
        resolvedTeams,
        resolvedProfiles
      )
    ) {
      throw new Error('403 Forbidden: Cannot assign member to a team or profile outside your scope.');
    }

    const updatedUser: UserProfile = {
      ...prevUser,
      department: department.trim() || matchedTeam?.name || prevUser.department,
      profileCode: cleanProfile || prevUser.profileCode,
      team: resolvedTeam,
      teamId: resolvedTeamId,
      assignedTeams: finalAssignedTeams,
      assignedProfiles: finalAssignedProfiles,
      ...(managerId !== undefined ? { managerId } : {}),
      ...(managerName !== undefined ? { managerName } : {}),
      updatedAt: new Date().toISOString(),
    };

    const cachedUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, INITIAL_USERS);
    const idx = cachedUsers.findIndex(
      (x) => x.uid === updatedUser.uid || (x.userId && x.userId.toLowerCase() === updatedUser.userId.toLowerCase())
    );
    if (idx >= 0) {
      cachedUsers[idx] = updatedUser;
    } else {
      cachedUsers.push(updatedUser);
    }
    saveToStorage(LS_KEYS.USERS, cachedUsers);

    try {
      await setDoc(doc(db, 'users', updatedUser.uid), stripUserForFirestore(updatedUser), { merge: true });
    } catch (e) {
      console.warn('Firestore updateUserDepartmentAndProfile error:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'Member Department Updated',
        entityType: 'user',
        entityId: updatedUser.uid,
        details: `Updated ${updatedUser.name} department to "${updatedUser.department}" (Profile: ${updatedUser.profileCode}, Team: ${resolvedTeam})`,
        newValue: { department: updatedUser.department, profileCode: updatedUser.profileCode, team: resolvedTeam, teamId: resolvedTeamId },
        oldValue: { department: prevUser.department, profileCode: prevUser.profileCode, team: prevUser.team },
      });
    } catch (err) {
      console.warn('Audit log save error:', err);
    }

    return updatedUser;
  }

  public static async toggleUserStatus(
    userId: string,
    newStatus: 'active' | 'disabled',
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const [{ user: authActor, roles }, settings, allUsers] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, allUsers);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, allUsers);
    const targetUser = allUsers.find((x) => x.uid === userId || x.userId === userId);

    if (!targetUser) {
      throw new Error('Target user not found.');
    }
    if (isUserSuperAdmin(targetUser) && !isUserSuperAdmin(authActor)) {
      throw new Error('403 Forbidden: Cannot modify Super Admin account status.');
    }
    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.canManageEmployeeInScope(authActor, targetUser, resolvedTeams, 'edit', roles, resolvedProfiles)
    ) {
      throw new Error('403 Forbidden: You cannot modify users outside your assigned scope.');
    }

    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        status: newStatus,
        updatedAt: new Date().toISOString(),
      });
    } catch (e) {
      console.warn('Firestore toggleUserStatus error:', e);
    }

    const users = getFromStorage<UserProfile[]>(LS_KEYS.USERS, INITIAL_USERS);
    const u = users.find((x) => x.uid === targetUser.uid || x.userId === targetUser.userId);
    if (u) {
      u.status = newStatus;
      u.updatedAt = new Date().toISOString();
      saveToStorage(LS_KEYS.USERS, users);
    }

    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: newStatus === 'active' ? 'User Enabled' : 'User Disabled',
      entityType: 'user',
      entityId: targetUser.uid,
      details: `Changed status of ${targetUser.name} to ${newStatus}`,
    });
  }

  public static async deleteUser(
    userId: string,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const [{ user: authActor, roles }, settings, allUsers] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, allUsers);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, allUsers);

    const rawUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
    const targetUser =
      allUsers.find(
        (x) =>
          x.uid === userId ||
          (x.userId && x.userId.toLowerCase() === userId.toLowerCase()) ||
          (x.email && x.email.toLowerCase() === userId.toLowerCase())
      ) ||
      rawUsers.find(
        (x) =>
          x.uid === userId ||
          (x.userId && x.userId.toLowerCase() === userId.toLowerCase()) ||
          (x.email && x.email.toLowerCase() === userId.toLowerCase())
      );

    if (targetUser) {
      if (isUserSuperAdmin(targetUser)) {
        throw new Error('403 Forbidden: Super Admin accounts cannot be deleted.');
      }
      if (
        !isUserSuperAdmin(authActor) &&
        !PermissionService.canManageEmployeeInScope(authActor, targetUser, resolvedTeams, 'delete', roles, resolvedProfiles)
      ) {
        throw new Error('403 Forbidden: You do not have permission to delete users outside your assigned scope.');
      }
    } else if (!isUserSuperAdmin(authActor)) {
      throw new Error('403 Forbidden: User not found or outside your scope.');
    }

    // 1. Record in persistent tombstone blacklist so they are never re-seeded
    const idsToTombstone: string[] = [userId];
    if (targetUser) {
      if (targetUser.uid) idsToTombstone.push(targetUser.uid);
      if (targetUser.userId) idsToTombstone.push(targetUser.userId);
      if (targetUser.email) idsToTombstone.push(targetUser.email);
    }
    this.addDeletedUserIds(idsToTombstone);

    // 2. Remove immediately from local storage cache
    const updatedUsers = rawUsers.filter(
      (x) =>
        x.uid !== userId &&
        x.userId?.toLowerCase() !== userId.toLowerCase() &&
        x.email?.toLowerCase() !== userId.toLowerCase() &&
        (targetUser ? x.uid !== targetUser.uid && x.userId?.toLowerCase() !== targetUser.userId.toLowerCase() : true)
    );
    saveToStorage(LS_KEYS.USERS, updatedUsers);

    // 3. Purge thoroughly from Firestore
    try {
      if (targetUser?.uid) {
        await deleteDoc(doc(db, 'users', targetUser.uid)).catch(() => {});
      }
      if (targetUser?.userId) {
        await deleteDoc(doc(db, 'users', targetUser.userId)).catch(() => {});
      }
      await deleteDoc(doc(db, 'users', userId)).catch(() => {});

      const snap = await getDocs(collection(db, 'users'));
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Partial<UserProfile>;
        const docIdLower = docSnap.id.toLowerCase();
        const dUid = (d.uid || '').toLowerCase();
        const dUserId = (d.userId || '').toLowerCase();
        const dEmail = (d.email || '').toLowerCase();
        const searchLower = userId.toLowerCase();
        const targetUidLower = (targetUser?.uid || '').toLowerCase();
        const targetUserIdLower = (targetUser?.userId || '').toLowerCase();
        const targetEmailLower = (targetUser?.email || '').toLowerCase();

        if (
          docIdLower === searchLower ||
          (targetUidLower && docIdLower === targetUidLower) ||
          (targetUserIdLower && docIdLower === targetUserIdLower) ||
          dUid === searchLower ||
          (targetUidLower && dUid === targetUidLower) ||
          dUserId === searchLower ||
          (targetUserIdLower && dUserId === targetUserIdLower) ||
          (dEmail && (dEmail === searchLower || (targetEmailLower && dEmail === targetEmailLower)))
        ) {
          await deleteDoc(docSnap.ref).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Firestore deleteUser error:', e);
    }

    // 4. Log Audit
    if (targetUser) {
      try {
        await this.logAudit({
          userId: authActor.uid,
          userName: authActor.name,
          userRole: authActor.role,
          action: 'User Deleted',
          entityType: 'user',
          entityId: targetUser.uid,
          details: `Permanently deleted member profile: ${targetUser.name} (${targetUser.userId}, Role: ${targetUser.role})`,
          oldValue: targetUser,
        });
      } catch (err) {
        console.warn('Audit log save error:', err);
      }
    }
  }

  public static async registerUser(registrationData: {
    name: string;
    userId: string;
    email: string;
    password?: string;
    department?: string;
    team?: string;
    teamId?: string;
    profileCode?: ProfileCode;
    assignedTeams?: string[];
    assignedProfiles?: string[];
    avatarUrl?: string;
    notes?: string;
  }): Promise<{ success: boolean; user?: UserProfile; message?: string }> {
    const cleanUserId = registrationData.userId.trim().toLowerCase();
    const cleanEmail = registrationData.email.trim().toLowerCase();

    this.unmarkDeletedUserId(cleanUserId);
    this.unmarkDeletedUserId(cleanEmail);

    const [users, settings] = await Promise.all([this.getUsers(), this.getSettings()]);
    const existing = users.find(
      (u) => u.userId.toLowerCase() === cleanUserId || u.email.toLowerCase() === cleanEmail
    );

    if (existing) {
      if (existing.status === 'pending_approval') {
        return {
          success: false,
          message: 'An application with this User ID or Email is already pending Super Admin approval.',
        };
      }
      return {
        success: false,
        message: 'A user with this User ID or Email already exists. Please choose a different one or sign in.',
      };
    }

    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const activeTeams = resolvedTeams.filter((t) => t.isActive !== false);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);
    const activeProfiles = resolvedProfiles.filter((p) => p.isActive !== false);

    const rawTeamLookup = (
      registrationData.teamId ||
      registrationData.team ||
      registrationData.department ||
      ''
    )
      .trim()
      .toLowerCase();

    const matchedTeam = activeTeams.find(
      (t) =>
        t.id.toLowerCase() === rawTeamLookup ||
        t.code.toLowerCase() === rawTeamLookup ||
        t.name.toLowerCase() === rawTeamLookup
    );

    if (activeTeams.length > 0 && !matchedTeam) {
      return {
        success: false,
        message: 'Selected team is not valid or is currently inactive. Please select an active team.',
      };
    }

    const teamId = matchedTeam?.id || rawTeamLookup.replace(/[^a-z0-9_]+/g, '_');
    const teamCode = matchedTeam?.code || (registrationData.team || '').trim();

    const rawProfileCode = (registrationData.profileCode || '').trim().toUpperCase();
    const teamActiveProfiles = activeProfiles.filter(
      (p) => !matchedTeam || p.teamId.toLowerCase() === matchedTeam.id.toLowerCase()
    );
    const matchedProfile =
      activeProfiles.find((p) => p.code.toUpperCase() === rawProfileCode) || teamActiveProfiles[0];

    if (rawProfileCode && activeProfiles.length > 0 && !activeProfiles.some((p) => p.code.toUpperCase() === rawProfileCode)) {
      return {
        success: false,
        message: 'Selected profile is not valid or is currently inactive. Please choose an active profile.',
      };
    }

    const assignedProfileCode = matchedProfile?.code || rawProfileCode;
    const assignedTeams = Array.from(
      new Set(
        (registrationData.assignedTeams && registrationData.assignedTeams.length > 0
          ? registrationData.assignedTeams
          : teamId
          ? [teamId]
          : []
        )
          .map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams))
          .filter(Boolean)
      )
    );
    const assignedProfiles = Array.from(
      new Set(
        (registrationData.assignedProfiles && registrationData.assignedProfiles.length > 0
          ? registrationData.assignedProfiles
          : assignedProfileCode
          ? [assignedProfileCode]
          : []
        )
          .map((p) => p.trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const newUser: UserProfile = {
      uid: `user_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: cleanUserId,
      name: registrationData.name.trim(),
      email: cleanEmail,
      password: registrationData.password || 'tiger2026',
      role: 'team_member',
      status: 'pending_approval',
      department: registrationData.department || matchedTeam?.name || `${teamCode} Team`,
      team: teamCode,
      teamId,
      profileCode: assignedProfileCode,
      assignedTeams,
      assignedProfiles,
      avatarUrl:
        registrationData.avatarUrl ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      joiningDate: new Date().toISOString().split('T')[0],
      registrationNotes: registrationData.notes || 'Registered through public onboarding portal',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'users', newUser.uid), stripUserForFirestore(newUser));
    } catch (e) {
      console.warn('Firestore registerUser error:', e);
    }

    users.push(newUser);
    saveToStorage(LS_KEYS.USERS, users);

    await this.logAudit({
      userId: newUser.uid,
      userName: newUser.name,
      userRole: 'team_member',
      action: 'Registration Request Submitted',
      entityType: 'user',
      entityId: newUser.uid,
      details: `New registration submitted by ${newUser.name} (${newUser.userId}, ${newUser.email}, Team: ${newUser.team}, Profile: ${newUser.profileCode}). Pending approval.`,
      newValue: newUser,
    });

    return { success: true, user: newUser };
  }

  public static async approveRegistration(
    userId: string,
    assignedRole: UserRole,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole },
    assignedProfileCode?: ProfileCode,
    options?: {
      moduleAssignment?: 'pm' | 'sales' | 'both';
      teamId?: string;
      team?: string;
      department?: string;
      assignedTeams?: string[];
      assignedProfiles?: string[];
    }
  ): Promise<{ success: boolean; message?: string }> {
    const [{ user: authActor, roles }, settings, users] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);

    const cleanUserId = (userId || '').trim().toLowerCase();
    this.unmarkDeletedUserId(cleanUserId);

    const target = users.find(
      (u) =>
        u.uid === userId ||
        (u.uid && u.uid.toLowerCase() === cleanUserId) ||
        (u.userId && u.userId.toLowerCase() === cleanUserId) ||
        (u.email && u.email.toLowerCase() === cleanUserId)
    );

    if (!target) {
      return { success: false, message: 'Pending registration user not found.' };
    }

    const canApprove =
      isUserSuperAdmin(authActor) ||
      PermissionService.canManageEmployeeInScope(authActor, target, resolvedTeams, 'approve', roles, resolvedProfiles);
    if (!canApprove) {
      throw new Error('403 Forbidden: You do not have permission to approve this registration.');
    }

    const actorIsSuper = isUserSuperAdmin(authActor);
    const requestedRole = roles.find((r) => r.id === assignedRole);
    if (requestedRole && requestedRole.status === 'inactive') {
      return { success: false, message: `Role "${requestedRole.name}" is inactive and cannot be assigned.` };
    }

    const finalRole: UserRole = actorIsSuper ? assignedRole : 'team_member';

    const matchedTeam = resolvedTeams.find(
      (t) =>
        (options?.teamId && t.id.toLowerCase() === options.teamId.trim().toLowerCase()) ||
        (options?.team && t.code.toLowerCase() === options.team.trim().toLowerCase()) ||
        (target.teamId && t.id.toLowerCase() === target.teamId.toLowerCase()) ||
        (target.team && t.code.toLowerCase() === target.team.toLowerCase())
    );
    const finalTeamId = matchedTeam?.id || options?.teamId || target.teamId || '';
    const finalTeamCode = matchedTeam?.code || options?.team || target.team || '';
    const finalDept = options?.department || matchedTeam?.name || target.department || '';

    const finalProfileCode = (
      assignedProfileCode ||
      target.profileCode ||
      resolvedProfiles.find((p) => p.teamId.toLowerCase() === finalTeamId.toLowerCase() && p.isActive !== false)?.code ||
      ''
    ).toUpperCase();

    const finalAssignedTeams = Array.from(
      new Set(
        (options?.assignedTeams && options.assignedTeams.length > 0
          ? options.assignedTeams
          : target.assignedTeams && target.assignedTeams.length > 0
          ? target.assignedTeams
          : finalTeamId
          ? [finalTeamId]
          : []
        )
          .map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams))
          .filter(Boolean)
      )
    );
    const finalAssignedProfiles = Array.from(
      new Set(
        (options?.assignedProfiles && options.assignedProfiles.length > 0
          ? options.assignedProfiles
          : target.assignedProfiles && target.assignedProfiles.length > 0
          ? target.assignedProfiles
          : finalProfileCode
          ? [finalProfileCode]
          : []
        )
          .map((p) => p.trim().toUpperCase())
          .filter(Boolean)
      )
    );

    const updatedUser: UserProfile = {
      ...target,
      status: 'active',
      role: finalRole,
      teamId: finalTeamId,
      team: finalTeamCode,
      department: finalDept,
      profileCode: finalProfileCode,
      assignedTeams: finalAssignedTeams,
      assignedProfiles: finalAssignedProfiles,
      moduleAssignment: options?.moduleAssignment || target.moduleAssignment || 'both',
      salesDepartment: finalTeamCode || target.salesDepartment,
      salesProfileCode: finalProfileCode || target.salesProfileCode,
      approvedBy: authActor.name,
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const rawList = [...users];
    const idx = rawList.findIndex((u) => u.uid === target.uid || u.userId.toLowerCase() === target.userId.toLowerCase());
    if (idx >= 0) {
      rawList[idx] = updatedUser;
    } else {
      rawList.push(updatedUser);
    }
    const consolidated = this.consolidateUsers(rawList);
    saveToStorage(LS_KEYS.USERS, consolidated);

    try {
      const sanitized = stripUserForFirestore(updatedUser);
      if (updatedUser.uid) {
        await setDoc(doc(db, 'users', updatedUser.uid), sanitized, { merge: true }).catch(() => {});
      }
      if (updatedUser.userId && updatedUser.userId !== updatedUser.uid) {
        await setDoc(doc(db, 'users', updatedUser.userId), sanitized, { merge: true }).catch(() => {});
      }

      const snap = await getDocs(collection(db, 'users'));
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Partial<UserProfile>;
        const docIdLower = docSnap.id.toLowerCase();
        const dUid = (d.uid || '').toLowerCase();
        const dUserId = (d.userId || '').toLowerCase();
        const dEmail = (d.email || '').toLowerCase();

        if (
          docIdLower === cleanUserId ||
          docIdLower === target.uid.toLowerCase() ||
          docIdLower === target.userId.toLowerCase() ||
          dUid === cleanUserId ||
          dUid === target.uid.toLowerCase() ||
          dUserId === cleanUserId ||
          dUserId === target.userId.toLowerCase() ||
          (target.email && dEmail === target.email.toLowerCase())
        ) {
          await setDoc(docSnap.ref, sanitized, { merge: true }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Firestore approveRegistration error:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'Registration Approved',
        entityType: 'user',
        entityId: updatedUser.uid,
        details: `${authActor.name} approved registration for ${updatedUser.name} (${updatedUser.userId}) with role ${finalRole}`,
        newValue: updatedUser,
      });
    } catch (err) {
      console.warn('Audit log error on approveRegistration:', err);
    }

    return { success: true };
  }

  public static async rejectRegistration(
    userId: string,
    reason: string,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<{ success: boolean; message?: string }> {
    const [{ user: authActor, roles }, settings, users] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);

    const cleanUserId = (userId || '').trim().toLowerCase();
    const target = users.find(
      (u) =>
        u.uid === userId ||
        (u.uid && u.uid.toLowerCase() === cleanUserId) ||
        (u.userId && u.userId.toLowerCase() === cleanUserId) ||
        (u.email && u.email.toLowerCase() === cleanUserId)
    );

    if (!target) {
      return { success: false, message: 'Registration request not found.' };
    }

    const canReject =
      isUserSuperAdmin(authActor) ||
      PermissionService.canManageEmployeeInScope(authActor, target, resolvedTeams, 'approve', roles, resolvedProfiles);
    if (!canReject) {
      throw new Error('403 Forbidden: You do not have permission to reject this registration.');
    }

    const updatedUser: UserProfile = {
      ...target,
      status: 'rejected',
      rejectionReason: reason || 'Application declined by administrator',
      updatedAt: new Date().toISOString(),
    };

    const rawList = [...users];
    const idx = rawList.findIndex((u) => u.uid === target.uid || u.userId.toLowerCase() === target.userId.toLowerCase());
    if (idx >= 0) {
      rawList[idx] = updatedUser;
    } else {
      rawList.push(updatedUser);
    }
    const consolidated = this.consolidateUsers(rawList);
    saveToStorage(LS_KEYS.USERS, consolidated);

    try {
      const sanitized = stripUserForFirestore(updatedUser);
      if (updatedUser.uid) {
        await setDoc(doc(db, 'users', updatedUser.uid), sanitized, { merge: true }).catch(() => {});
      }
      if (updatedUser.userId && updatedUser.userId !== updatedUser.uid) {
        await setDoc(doc(db, 'users', updatedUser.userId), sanitized, { merge: true }).catch(() => {});
      }

      const snap = await getDocs(collection(db, 'users'));
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Partial<UserProfile>;
        const docIdLower = docSnap.id.toLowerCase();
        const dUid = (d.uid || '').toLowerCase();
        const dUserId = (d.userId || '').toLowerCase();
        const dEmail = (d.email || '').toLowerCase();

        if (
          docIdLower === cleanUserId ||
          docIdLower === target.uid.toLowerCase() ||
          docIdLower === target.userId.toLowerCase() ||
          dUid === cleanUserId ||
          dUid === target.uid.toLowerCase() ||
          dUserId === cleanUserId ||
          dUserId === target.userId.toLowerCase() ||
          (target.email && dEmail === target.email.toLowerCase())
        ) {
          await setDoc(docSnap.ref, sanitized, { merge: true }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Firestore rejectRegistration error:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'Registration Rejected',
        entityType: 'user',
        entityId: updatedUser.uid,
        details: `Registration for ${updatedUser.name} (${updatedUser.userId}) was rejected: ${reason}`,
        newValue: updatedUser,
      });
    } catch (err) {
      console.warn('Audit log error on rejectRegistration:', err);
    }

    return { success: true };
  }

  // ================= KPIS =================

  public static async getKPIs(): Promise<KPIConfig[]> {
    if (!auth.currentUser) {
      return mergeDefaultNegativeKPIs(getFromStorage<KPIConfig[]>(LS_KEYS.KPIS, DEFAULT_KPIS));
    }
    try {
      const snap = await getDocs(collection(db, 'kpiSettings'));
      if (!snap.empty) {
        const raw = snap.docs.map((d) => d.data() as KPIConfig).sort((a, b) => a.order - b.order);
        const kpis = mergeDefaultNegativeKPIs(raw);
        saveToStorage(LS_KEYS.KPIS, kpis);
        return kpis;
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'kpiSettings');
      }
      console.warn('Firestore getKPIs error:', e);
    }
    return mergeDefaultNegativeKPIs(getFromStorage<KPIConfig[]>(LS_KEYS.KPIS, DEFAULT_KPIS));
  }

  public static async saveKPIs(
    kpis: KPIConfig[],
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole; permissionOverride?: any }
  ): Promise<void> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (!PermissionService.canManageKPIConfigs(authActor, roles)) {
      throw new Error('403 Forbidden: Only authorized administrators can modify KPI configurations.');
    }

    const isSuper = isUserSuperAdmin(authActor);

    const normalized = kpis.map((k, idx) => {
      const status = k.status || (k.active ? 'active' : 'inactive');
      const isNeg = isNegativeKPI(k);
      const rawObj: Record<string, any> = {
        ...k,
        kpiType: isNeg ? 'negative' : 'positive',
        ...(isNeg
          ? {
              negativeCategory: inferNegativeCategory(k),
              calculationType: k.calculationType || 'per_occurrence',
              penaltyPoints: sanitizeNumber(k.penaltyPoints),
              maxPenalty: sanitizeNumber(k.maxPenalty),
              weight: 0,
              defaultTarget: 0,
              weeklyTarget: 0,
            }
          : {}),
        status,
        active: status === 'active',
        order: k.order ?? idx + 1,
        updatedAt: new Date().toISOString(),
      };
      // Strip undefined values so Firestore setDoc never rejects optional fields
      Object.keys(rawObj).forEach((key) => {
        if (rawObj[key] === undefined) {
          delete rawObj[key];
        }
      });
      return rawObj as KPIConfig;
    });

    if (!isSuper) {
      const existingKpis = await this.getKPIs();
      const canonicalNegFingerprint = (list: KPIConfig[]) =>
        JSON.stringify(
          list
            .filter((item) => isNegativeKPI(item))
            .map((item) => {
              const st = item.status || (item.active !== false ? 'active' : 'inactive');
              return {
                id: item.id,
                key: item.key,
                name: item.name,
                negativeCategory: inferNegativeCategory(item),
                calculationType: item.calculationType || 'per_occurrence',
                penaltyPoints: sanitizeNumber(item.penaltyPoints),
                maxPenalty: sanitizeNumber(item.maxPenalty),
                status: st,
                active: st === 'active',
                assignedTeams: [...(item.assignedTeams || [])].sort(),
                assignedProfiles: [...(item.assignedProfiles || [])].sort(),
              };
            })
            .sort((a, b) => a.id.localeCompare(b.id))
        );

      if (canonicalNegFingerprint(existingKpis) !== canonicalNegFingerprint(normalized)) {
        throw new Error(
          '403 Forbidden: Only Super Admin can configure negative KPIs, penalty points, calculation types, or maximum caps.'
        );
      }
    }

    try {
      for (const kpi of normalized) {
        await setDoc(doc(db, 'kpiSettings', kpi.id), kpi);
      }
    } catch (e) {
      console.warn('Firestore saveKPIs error:', e);
    }

    saveToStorage(LS_KEYS.KPIS, normalized);

    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: 'KPI Configuration Updated',
      entityType: 'kpi',
      entityId: 'kpi_all',
      details: `Updated KPI configurations (${normalized.filter((k) => k.active).length} active, ${normalized.filter((k) => k.status === 'archived').length} archived)`,
      newValue: normalized,
    });
  }

  // ================= PERIODS =================

  public static getDeletedPeriodIds(): Set<string> {
    const raw = getFromStorage<string[]>(LS_KEYS.DELETED_PERIODS, []);
    return new Set((raw || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
  }

  public static addDeletedPeriodIds(ids: string[]) {
    const current = getFromStorage<string[]>(LS_KEYS.DELETED_PERIODS, []);
    const set = new Set((current || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
    for (const id of ids) {
      if (id && id.trim()) {
        set.add(id.trim().toLowerCase());
      }
    }
    saveToStorage(LS_KEYS.DELETED_PERIODS, Array.from(set));
  }

  public static async getPeriods(): Promise<PerformancePeriod[]> {
    const deletedPeriodIds = this.getDeletedPeriodIds();
    const periodMap = new Map<string, PerformancePeriod>();

    if (!auth.currentUser) {
      const localPeriods = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, []);
      for (const p of localPeriods) {
        if (p.id && !deletedPeriodIds.has(p.id.toLowerCase())) {
          periodMap.set(p.id, { ...p, isManual: true });
        }
      }
      return Array.from(periodMap.values()).sort(
        (a, b) => b.year - a.year || a.weekNumber - b.weekNumber
      );
    }

    // 1. Fetch Firestore periods (Primary Source of Truth)
    try {
      const snap = await getDocs(collection(db, 'performancePeriods'));
      if (!snap.empty) {
        for (const docSnap of snap.docs) {
          const cloudPeriod = docSnap.data() as PerformancePeriod;
          const pid = cloudPeriod.id || docSnap.id;
          if (pid && !deletedPeriodIds.has(pid.toLowerCase())) {
            periodMap.set(pid, { ...cloudPeriod, id: pid, isManual: true });
          }
        }
        const finalPeriods = Array.from(periodMap.values()).sort(
          (a, b) => b.year - a.year || a.weekNumber - b.weekNumber
        );
        saveToStorage(LS_KEYS.PERIODS, finalPeriods);
        return finalPeriods;
      } else {
        saveToStorage(LS_KEYS.PERIODS, []);
        return [];
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'performancePeriods');
      }
      console.warn('Firestore getPeriods error, fallback to resilient local cache:', e);
      // Offline fallback: load cached real periods from local storage
      const localPeriods = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, []);
      for (const p of localPeriods) {
        if (p.id && !deletedPeriodIds.has(p.id.toLowerCase())) {
          periodMap.set(p.id, { ...p, isManual: true });
        }
      }
      return Array.from(periodMap.values()).sort(
        (a, b) => b.year - a.year || a.weekNumber - b.weekNumber
      );
    }
  }

  public static async savePeriod(
    period: PerformancePeriod,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'edit', roles) &&
      !PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'manage', roles)
    ) {
      throw new Error('403 Forbidden: You do not have permission to manage performance periods.');
    }

    const isManuallyAdded = period.isManual ?? !INITIAL_PERIOD_IDS.has(period.id.toLowerCase());
    const rawPeriod: Record<string, any> = {
      ...period,
      periodType: normalizePMEntryType(period.periodType),
      isManual: isManuallyAdded,
    };
    Object.keys(rawPeriod).forEach((k) => {
      if (rawPeriod[k] === undefined) {
        delete rawPeriod[k];
      }
    });
    const cleanPeriod = rawPeriod as PerformancePeriod;

    const deleted = getFromStorage<string[]>(LS_KEYS.DELETED_PERIODS, []);
    const filteredDeleted = deleted.filter((id) => id.toLowerCase() !== cleanPeriod.id.toLowerCase());
    saveToStorage(LS_KEYS.DELETED_PERIODS, filteredDeleted);

    try {
      await setDoc(doc(db, 'performancePeriods', cleanPeriod.id), cleanPeriod);
    } catch (e) {
      console.warn('Firestore savePeriod error:', e);
    }

    const periods = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, INITIAL_PERIODS);
    const idx = periods.findIndex((p) => p.id === cleanPeriod.id);
    if (idx >= 0) {
      periods[idx] = cleanPeriod;
    } else {
      periods.push(cleanPeriod);
    }
    saveToStorage(LS_KEYS.PERIODS, periods);

    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: 'Performance Period Saved',
      entityType: 'period',
      entityId: cleanPeriod.id,
      details: `Saved ${isManuallyAdded ? 'manual' : 'system'} period ${cleanPeriod.month} ${cleanPeriod.year} - ${cleanPeriod.weekName} (Status: ${cleanPeriod.status})`,
      newValue: cleanPeriod,
    });
  }

  public static async deletePeriod(
    periodId: string,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<{ success: boolean; message?: string }> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'manage', roles)
    ) {
      throw new Error('403 Forbidden: You do not have permission to delete performance periods.');
    }

    const cleanId = periodId.trim();
    const cleanIdLower = cleanId.toLowerCase();

    this.addDeletedPeriodIds([cleanIdLower]);

    const periods = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, INITIAL_PERIODS);
    const existing = periods.find((p) => p.id.toLowerCase() === cleanIdLower);
    const updatedPeriods = periods.filter((p) => p.id.toLowerCase() !== cleanIdLower);
    saveToStorage(LS_KEYS.PERIODS, updatedPeriods);

    try {
      await deleteDoc(doc(db, 'performancePeriods', cleanId));
    } catch (e) {
      console.warn('Firestore deletePeriod error:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'Performance Period Deleted',
        entityType: 'period',
        entityId: cleanId,
        details: `Deleted manually added week: ${existing ? `${existing.month} ${existing.year} - ${existing.weekName}` : cleanId}`,
        oldValue: existing,
      });
    } catch (err) {
      console.warn('Audit log error on deletePeriod:', err);
    }

    return { success: true };
  }

  public static async togglePeriodLock(
    periodId: string,
    newStatus: 'active' | 'locked',
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'edit', roles) &&
      !PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'manage', roles)
    ) {
      throw new Error('403 Forbidden: You do not have permission to lock or unlock periods.');
    }

    try {
      await updateDoc(doc(db, 'performancePeriods', periodId), {
        status: newStatus,
      });
    } catch (e) {
      console.warn('Firestore togglePeriodLock error:', e);
    }

    const periods = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, INITIAL_PERIODS);
    const p = periods.find((x) => x.id === periodId);
    if (p) {
      p.status = newStatus;
      saveToStorage(LS_KEYS.PERIODS, periods);

      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: newStatus === 'locked' ? 'Period Locked' : 'Period Unlocked',
        entityType: 'period',
        entityId: periodId,
        details: `${newStatus === 'locked' ? 'Locked' : 'Unlocked'} ${p.month} ${p.year} - ${p.weekName}`,
      });
    }
  }

  // ================= RECORDS =================

  public static getDeletedRecordIds(): Set<string> {
    const raw = getFromStorage<string[]>(LS_KEYS.DELETED_RECORDS, []);
    return new Set((raw || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
  }

  public static addDeletedRecordIds(ids: string[]) {
    const current = getFromStorage<string[]>(LS_KEYS.DELETED_RECORDS, []);
    const set = new Set((current || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean));
    for (const id of ids) {
      if (id && id.trim()) {
        set.add(id.trim().toLowerCase());
      }
    }
    saveToStorage(LS_KEYS.DELETED_RECORDS, Array.from(set));
  }

  public static unmarkDeletedRecordId(id: string) {
    const current = getFromStorage<string[]>(LS_KEYS.DELETED_RECORDS, []);
    const clean = (id || '').trim().toLowerCase();
    const updated = (current || []).filter((x) => String(x).trim().toLowerCase() !== clean);
    saveToStorage(LS_KEYS.DELETED_RECORDS, updated);
  }

  public static consolidateRecords(rawRecords: (Partial<PerformanceRecord> & { id?: string })[]): PerformanceRecord[] {
    const deletedSet = this.getDeletedRecordIds();
    const map = new Map<string, PerformanceRecord>();

    for (const raw of rawRecords) {
      if (!raw || !raw.id) continue;
      const recId = String(raw.id).trim();
      const recIdLower = recId.toLowerCase();

      if (deletedSet.has(recIdLower)) {
        continue;
      }

      const sanitizedMetrics: Record<string, number> | undefined = raw.metrics
        ? Object.fromEntries(
            Object.entries(raw.metrics).map(([k, v]) => [k, sanitizeNumber(v)])
          )
        : undefined;

      const sanitizedNegMetrics: Record<string, number> | undefined = raw.negativeMetrics
        ? Object.fromEntries(
            Object.entries(raw.negativeMetrics).map(([k, v]) => [k, sanitizeNumber(v)])
          )
        : undefined;

      const item: PerformanceRecord = {
        id: recId,
        userId: raw.userId || '',
        userName: raw.userName || 'Team Member',
        teamId: raw.teamId,
        teamName: raw.teamName,
        department: raw.department,
        profileCode: raw.profileCode,
        ...(raw.entryType ? { entryType: normalizePMEntryType(raw.entryType) } : {}),
        ...(raw.entryDate ? { entryDate: String(raw.entryDate).trim() } : {}),
        ...(raw.startDate ? { startDate: String(raw.startDate).trim() } : {}),
        ...(raw.endDate ? { endDate: String(raw.endDate).trim() } : {}),
        periodId: raw.periodId || '',
        month: raw.month || getCurrentISTMonthAndYear().month,
        year: raw.year || getCurrentISTMonthAndYear().year,
        weekName: raw.weekName || 'Week 1',
        projectClosed: sanitizeNumber(raw.projectClosed),
        revenueGenerated: sanitizeNumber(raw.revenueGenerated),
        upsells: sanitizeNumber(raw.upsells),
        clientRating: sanitizeNumber(raw.clientRating, true),
        followupsCompleted: sanitizeNumber(raw.followupsCompleted),
        repeatClients: sanitizeNumber(raw.repeatClients),
        ...(sanitizedMetrics ? { metrics: sanitizedMetrics } : {}),
        ...(raw.kpiSnapshot ? { kpiSnapshot: raw.kpiSnapshot } : {}),
        ...(sanitizedNegMetrics ? { negativeMetrics: sanitizedNegMetrics } : {}),
        ...(raw.negativeKpiSnapshot ? { negativeKpiSnapshot: raw.negativeKpiSnapshot } : {}),
        ...(raw.positiveScore !== undefined ? { positiveScore: sanitizeNumber(raw.positiveScore) } : {}),
        ...(raw.cancellationPenalty !== undefined ? { cancellationPenalty: sanitizeNumber(raw.cancellationPenalty) } : {}),
        ...(raw.reviewPenalty !== undefined ? { reviewPenalty: sanitizeNumber(raw.reviewPenalty) } : {}),
        ...(raw.otherPenalty !== undefined ? { otherPenalty: sanitizeNumber(raw.otherPenalty) } : {}),
        ...(raw.totalPenalty !== undefined ? { totalPenalty: sanitizeNumber(raw.totalPenalty) } : {}),
        ...(raw.finalScore !== undefined ? { finalScore: sanitizeNumber(raw.finalScore) } : {}),
        ...(raw.approvalStatus ? { approvalStatus: raw.approvalStatus } : {}),
        ...(raw.approvedBy ? { approvedBy: raw.approvedBy } : {}),
        ...(raw.approvedAt ? { approvedAt: raw.approvedAt } : {}),
        ...(raw.isLocked !== undefined ? { isLocked: Boolean(raw.isLocked) } : {}),
        notes: raw.notes || '',
        submittedBy: raw.submittedBy || 'system',
        createdAt: raw.createdAt || new Date().toISOString(),
        updatedAt: raw.updatedAt || new Date().toISOString(),
      };

      const existing = map.get(recIdLower);
      if (existing) {
        const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        const incomingTime = new Date(item.updatedAt || item.createdAt || 0).getTime();
        if (incomingTime >= existingTime) {
          map.set(recIdLower, { ...existing, ...item });
        }
      } else {
        map.set(recIdLower, item);
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }

  public static async getRecords(): Promise<PerformanceRecord[]> {
    const rawList: (Partial<PerformanceRecord> & { id?: string })[] = [];
    const deletedSet = this.getDeletedRecordIds();

    if (!auth.currentUser) {
      const localRecords = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
      for (const r of localRecords) {
        const recId = r.id;
        const recIdLower = String(recId || '').trim().toLowerCase();
        if (recId && !deletedSet.has(recIdLower)) {
          rawList.push(r);
        }
      }
      return this.consolidateRecords(rawList);
    }

    // 1. Query Firestore records (Primary Source of Truth)
    try {
      const snap = await getDocs(collection(db, 'performanceRecords'));
      if (!snap.empty) {
        for (const docSnap of snap.docs) {
          const cloudRecord = docSnap.data() as Partial<PerformanceRecord>;
          const recId = cloudRecord.id || docSnap.id;
          const recIdLower = String(recId || '').trim().toLowerCase();
          const docIdLower = docSnap.id.trim().toLowerCase();

          if (deletedSet.has(recIdLower) || deletedSet.has(docIdLower)) {
            // Actively purge ghost document from firestore
            deleteDoc(docSnap.ref).catch(() => {});
          } else {
            rawList.push({
              ...cloudRecord,
              id: recId,
            });
          }
        }
        const finalRecords = this.consolidateRecords(rawList);
        saveToStorage(LS_KEYS.RECORDS, finalRecords);
        return finalRecords;
      } else {
        saveToStorage(LS_KEYS.RECORDS, []);
        return [];
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'performanceRecords');
      }
      console.warn('Firestore getRecords error, fallback to resilient local cache:', e);
      // Offline fallback: load cached real records from local storage
      const localRecords = getFromStorage<PerformanceRecord[] | null>(LS_KEYS.RECORDS, null);
      if (localRecords && Array.isArray(localRecords)) {
        for (const r of localRecords) {
          if (r && r.id && !deletedSet.has(String(r.id).trim().toLowerCase())) {
            rawList.push(r);
          }
        }
      }
      return this.consolidateRecords(rawList);
    }
  }

  /**
   * Checks the database and resilient cache for an existing weekly performance record
   * for the same Authenticated User/Employee and Performance Week.
   */
  public static async findExistingRecord(
    userIds: string | string[],
    periodId: string,
    periodContext?: {
      entryType?: PMPeriodType;
      entryDate?: string;
      month?: string;
      year?: number;
      weekName?: string;
      startDate?: string;
      endDate?: string;
    },
    userName?: string,
    profileCode?: string
  ): Promise<PerformanceRecord | null> {
    const ids = (Array.isArray(userIds) ? userIds : [userIds])
      .map((id) => String(id || '').trim().toLowerCase())
      .filter(Boolean);
    const cleanPeriodId = String(periodId || '').trim().toLowerCase();
    const cleanUserName = String(userName || '').trim().toLowerCase();
    const cleanProfileCode = String(profileCode || '').trim().toUpperCase();
    const targetEntryType = normalizePMEntryType(periodContext?.entryType);
    const cleanEntryDate = String(periodContext?.entryDate || '').trim();

    if (ids.length === 0 && !cleanUserName) return null;
    if (!cleanPeriodId && !periodContext) return null;

    const deletedSet = this.getDeletedRecordIds();

    const isMatch = (r: Partial<PerformanceRecord>): boolean => {
      if (!r || !r.id) return false;
      const recIdLower = String(r.id).trim().toLowerCase();
      if (deletedSet.has(recIdLower)) return false;

      // Enforce strict separation between Daily, Weekly, and Monthly records
      const recEntryType = normalizePMEntryType(r.entryType);
      if (recEntryType !== targetEntryType) return false;

      // User match: match user ID, or match userName if provided
      const rUserId = String(r.userId || '').trim().toLowerCase();
      const rUserName = String(r.userName || '').trim().toLowerCase();
      const userMatches = ids.includes(rUserId) || (Boolean(cleanUserName && rUserName) && rUserName === cleanUserName);
      if (!userMatches) return false;

      // Profile code check (if specified and present on both)
      if (cleanProfileCode && r.profileCode) {
        if (r.profileCode.trim().toUpperCase() !== cleanProfileCode) return false;
      }

      if (targetEntryType === 'daily') {
        const recDate = String(r.entryDate || r.startDate || '').trim();
        return Boolean(cleanEntryDate && recDate && recDate === cleanEntryDate);
      }

      if (targetEntryType === 'monthly') {
        return Boolean(
          periodContext?.month &&
            periodContext?.year &&
            r.month &&
            r.year &&
            r.month.toLowerCase() === periodContext.month.toLowerCase() &&
            Number(r.year) === Number(periodContext.year)
        );
      }

      // Weekly Period match: match by periodId or by (month, year, weekName)
      const rPeriodId = String(r.periodId || '').trim().toLowerCase();
      const periodIdMatches = Boolean(cleanPeriodId && rPeriodId && rPeriodId === cleanPeriodId);
      const periodContextMatches = Boolean(
        periodContext?.month &&
        periodContext?.year &&
        periodContext?.weekName &&
        r.month &&
        r.year &&
        r.weekName &&
        r.month.toLowerCase() === periodContext.month.toLowerCase() &&
        Number(r.year) === Number(periodContext.year) &&
        r.weekName.toLowerCase() === periodContext.weekName.toLowerCase()
      );

      return periodIdMatches || periodContextMatches;
    };

    // 1. Check local storage cache first for instantaneous response
    const currentRecords = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
    const localMatch = currentRecords.find(isMatch);
    if (localMatch) {
      return localMatch;
    }

    // 2. Direct backend/database query to Cloud Firestore
    try {
      if (db) {
        const snap = await getDocs(collection(db, 'performanceRecords'));
        for (const docSnap of snap.docs) {
          const cloudRecord = docSnap.data() as Partial<PerformanceRecord>;
          const recId = cloudRecord.id || docSnap.id;
          if (isMatch({ ...cloudRecord, id: recId })) {
            const resolvedRecord: PerformanceRecord = {
              id: recId,
              userId: cloudRecord.userId || ids[0] || '',
              userName: cloudRecord.userName || userName || 'Team Member',
              teamId: cloudRecord.teamId,
              teamName: cloudRecord.teamName,
              department: cloudRecord.department,
              profileCode: cloudRecord.profileCode,
              ...(cloudRecord.entryType ? { entryType: normalizePMEntryType(cloudRecord.entryType) } : {}),
              ...(cloudRecord.entryDate ? { entryDate: cloudRecord.entryDate } : {}),
              ...(cloudRecord.startDate ? { startDate: cloudRecord.startDate } : {}),
              ...(cloudRecord.endDate ? { endDate: cloudRecord.endDate } : {}),
              periodId: cloudRecord.periodId || periodId,
              month: cloudRecord.month || periodContext?.month || getCurrentISTMonthAndYear().month,
              year: cloudRecord.year || periodContext?.year || getCurrentISTMonthAndYear().year,
              weekName: cloudRecord.weekName || periodContext?.weekName || 'Week 1',
              projectClosed: sanitizeNumber(cloudRecord.projectClosed),
              revenueGenerated: sanitizeNumber(cloudRecord.revenueGenerated),
              upsells: sanitizeNumber(cloudRecord.upsells),
              clientRating: sanitizeNumber(cloudRecord.clientRating, true),
              followupsCompleted: sanitizeNumber(cloudRecord.followupsCompleted),
              repeatClients: sanitizeNumber(cloudRecord.repeatClients),
              ...(cloudRecord.metrics ? { metrics: cloudRecord.metrics } : {}),
              ...(cloudRecord.kpiSnapshot ? { kpiSnapshot: cloudRecord.kpiSnapshot } : {}),
              ...(cloudRecord.negativeMetrics ? { negativeMetrics: cloudRecord.negativeMetrics } : {}),
              ...(cloudRecord.negativeKpiSnapshot ? { negativeKpiSnapshot: cloudRecord.negativeKpiSnapshot } : {}),
              ...(cloudRecord.positiveScore !== undefined ? { positiveScore: sanitizeNumber(cloudRecord.positiveScore) } : {}),
              ...(cloudRecord.cancellationPenalty !== undefined ? { cancellationPenalty: sanitizeNumber(cloudRecord.cancellationPenalty) } : {}),
              ...(cloudRecord.reviewPenalty !== undefined ? { reviewPenalty: sanitizeNumber(cloudRecord.reviewPenalty) } : {}),
              ...(cloudRecord.otherPenalty !== undefined ? { otherPenalty: sanitizeNumber(cloudRecord.otherPenalty) } : {}),
              ...(cloudRecord.totalPenalty !== undefined ? { totalPenalty: sanitizeNumber(cloudRecord.totalPenalty) } : {}),
              ...(cloudRecord.finalScore !== undefined ? { finalScore: sanitizeNumber(cloudRecord.finalScore) } : {}),
              ...(cloudRecord.approvalStatus ? { approvalStatus: cloudRecord.approvalStatus } : {}),
              ...(cloudRecord.approvedBy ? { approvedBy: cloudRecord.approvedBy } : {}),
              ...(cloudRecord.approvedAt ? { approvedAt: cloudRecord.approvedAt } : {}),
              ...(cloudRecord.isLocked !== undefined ? { isLocked: Boolean(cloudRecord.isLocked) } : {}),
              notes: cloudRecord.notes || '',
              submittedBy: cloudRecord.submittedBy || 'system',
              createdAt: cloudRecord.createdAt || new Date().toISOString(),
              updatedAt: cloudRecord.updatedAt || new Date().toISOString(),
            };
            return resolvedRecord;
          }
        }
      }
    } catch (e) {
      console.warn('Firestore findExistingRecord lookup error:', e);
    }

    return null;
  }

  public static async saveRecord(
    record: PerformanceRecord,
    actor: {
      id: string;
      uid?: string;
      userId?: string;
      email?: string;
      name: string;
      role: UserRole;
      permissionOverride?: any;
    },
    options?: { applyLatestNegativeRules?: boolean }
  ): Promise<{ record: PerformanceRecord; isUpdate: boolean }> {
    const [settings, users, allKpis] = await Promise.all([
      this.getSettings(),
      this.getUsers(),
      this.getKPIs(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);

    const dbTargetUser = users.find(
      (u) =>
        u.uid === record.userId ||
        u.userId === record.userId ||
        u.name.toLowerCase() === (record.userName || '').toLowerCase()
    );

    const authoritativeTarget = dbTargetUser || {
      uid: record.userId,
      userId: record.userId,
      teamId: record.teamId,
      team: record.teamName,
      department: record.department,
      profileCode: record.profileCode,
    };

    let auditActorId = actor.id;
    let auditActorName = actor.name;
    let auditActorRole = actor.role;
    let isSuperActor = false;

    // 0a. Authoritative Actor & Scope Verification
    if (actor.id !== 'csv_import' && actor.id !== 'system') {
      const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
      auditActorId = authActor.uid;
      auditActorName = authActor.name;
      auditActorRole = authActor.role;
      isSuperActor = isUserSuperAdmin(authActor);

      if (
        !PermissionService.canSubmitForEmployee(
          authActor,
          authoritativeTarget,
          resolvedTeams,
          roles,
          resolvedProfiles
        )
      ) {
        throw new Error(
          '403 Forbidden: You do not have permission to submit or edit performance outside your assigned team/profile scope.'
        );
      }

      // Also verify client didn't tamper with record team/profile metadata to cross boundaries
      if (
        !isUserSuperAdmin(authActor) &&
        !PermissionService.canAccessTargetEntity(
          authActor,
          {
            teamId: dbTargetUser?.teamId || record.teamId,
            team: dbTargetUser?.team || record.teamName,
            teamName: record.teamName,
            department: dbTargetUser?.department || record.department,
            profileCode: dbTargetUser?.profileCode || record.profileCode,
            assignedTeams: dbTargetUser?.assignedTeams,
            assignedProfiles: dbTargetUser?.assignedProfiles,
          },
          roles,
          resolvedTeams,
          resolvedProfiles
        )
      ) {
        throw new Error(
          '403 Forbidden: Performance record team or profile is outside your authorized scope.'
        );
      }
    }

    // Bind record's team/profile authoritatively to the DB employee if found
    const canonicalTeamId = dbTargetUser
      ? resolveUserTeamId(dbTargetUser, resolvedTeams)
      : record.teamId;
    const canonicalTeamObj = resolvedTeams.find((t) => t.id === canonicalTeamId);
    const canonicalProfile = dbTargetUser?.profileCode || record.profileCode;

    // 0b. Backend Period Lock Validation (Daily, Weekly, Monthly)
    const entryType = normalizePMEntryType(record.entryType);
    const periods = await this.getPeriods();
    const isLockedByPeriod = (() => {
      if (entryType === 'daily') {
        const dStr = String(record.entryDate || record.startDate || '').trim();
        const explicitDaily = periods.find(
          (p) =>
            normalizePMEntryType(p.periodType) === 'daily' &&
            ((dStr && (p.entryDate === dStr || p.startDate === dStr)) ||
              (record.periodId && p.id.toLowerCase() === record.periodId.toLowerCase()))
        );
        if (explicitDaily?.status === 'locked') return true;
        const containingWeek = periods.find(
          (p) =>
            normalizePMEntryType(p.periodType) === 'weekly' &&
            p.status === 'locked' &&
            dStr &&
            p.startDate &&
            p.endDate &&
            dStr >= p.startDate &&
            dStr <= p.endDate
        );
        if (containingWeek) return true;
        const containingMonth = periods.find(
          (p) =>
            normalizePMEntryType(p.periodType) === 'monthly' &&
            p.status === 'locked' &&
            p.month?.toLowerCase() === record.month?.toLowerCase() &&
            Number(p.year) === Number(record.year)
        );
        return Boolean(containingMonth);
      }

      if (entryType === 'monthly') {
        const lockedMonthly = periods.find(
          (p) =>
            normalizePMEntryType(p.periodType) === 'monthly' &&
            p.status === 'locked' &&
            ((record.periodId && p.id.toLowerCase() === record.periodId.toLowerCase()) ||
              (p.month?.toLowerCase() === record.month?.toLowerCase() &&
                Number(p.year) === Number(record.year)))
        );
        return Boolean(lockedMonthly);
      }

      const targetWeek = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === 'weekly' &&
          ((record.periodId && p.id.toLowerCase() === record.periodId.toLowerCase()) ||
            (p.month?.toLowerCase() === record.month?.toLowerCase() &&
              Number(p.year) === Number(record.year) &&
              p.weekName?.toLowerCase() === record.weekName?.toLowerCase()))
      );
      return targetWeek?.status === 'locked';
    })();

    if (isLockedByPeriod) {
      throw new Error(
        entryType === 'daily'
          ? 'This date or its parent period is locked and daily submission is no longer allowed.'
          : entryType === 'monthly'
          ? 'This month is locked and monthly performance submission is no longer allowed.'
          : 'This week is locked and performance submission is no longer allowed.'
      );
    }

    // 1. Backend Duplicate Prevention Check (isolated per employee + entryType + date/week/month)
    const candidateUserIds = [record.userId, actor.id].filter(Boolean);
    const existingMatch = await this.findExistingRecord(
      candidateUserIds,
      record.periodId,
      {
        entryType,
        entryDate: record.entryDate,
        month: record.month,
        year: record.year,
        weekName: record.weekName,
      },
      record.userName,
      canonicalProfile
    );

    if (
      existingMatch &&
      (existingMatch.isLocked || existingMatch.approvalStatus === 'approved') &&
      actor.id !== 'csv_import' &&
      actor.id !== 'system'
    ) {
      const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
      const canOverrideLock =
        isUserSuperAdmin(authActor) ||
        PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'manage', roles) ||
        PermissionService.checkUserPermission(authActor, 'pm.submissions', 'approve', roles);
      if (!canOverrideLock) {
        throw new Error('This performance submission is approved or locked and can no longer be modified.');
      }
    }

    let targetId: string;
    let isUpdate = false;
    let originalCreatedAt: string;

    if (existingMatch) {
      targetId = existingMatch.id;
      isUpdate = true;
      originalCreatedAt = existingMatch.createdAt || record.createdAt || new Date().toISOString();
    } else {
      targetId = String(record.id).trim();
      isUpdate = false;
      originalCreatedAt = record.createdAt || new Date().toISOString();
    }

    this.unmarkDeletedRecordId(targetId);

    const sanitizedMetrics: Record<string, number> | undefined = record.metrics
      ? Object.fromEntries(
          Object.entries(record.metrics).map(([k, v]) => [k, sanitizeNumber(v)])
        )
      : undefined;

    const sanitizedNegativeMetrics: Record<string, number> | undefined = record.negativeMetrics
      ? Object.fromEntries(
          Object.entries(record.negativeMetrics).map(([k, v]) => [k, sanitizeNumber(v)])
        )
      : undefined;

    // Authoritative Negative KPI snapshot & penalty verification:
    // - New records capture active negative KPI rules applicable to the employee/team/profile.
    // - Updating existing records strictly preserves the record's submitted snapshot rules (or legacy 0-penalty state)
    //   so settings changes never mutate history and re-edits never cause duplicate deductions,
    //   unless an authorized Super Admin explicitly requests recalculation with latest rules.
    const applyLatestRules = Boolean(options?.applyLatestNegativeRules && isSuperActor);
    const hasFrozenSnapshot = Boolean(existingMatch && Array.isArray(existingMatch.negativeKpiSnapshot));
    const isLegacyPreNegative = Boolean(
      existingMatch &&
        existingMatch.negativeKpiSnapshot === undefined &&
        existingMatch.totalPenalty === undefined &&
        !existingMatch.negativeMetrics
    );
    const hasExplicitPositiveNegInput = Boolean(
      sanitizedNegativeMetrics && Object.values(sanitizedNegativeMetrics).some((v) => v > 0)
    );
    const currentNegKpis = getNegativeKPIsForUser(
      allKpis,
      {
        team: canonicalTeamObj?.code || record.teamName,
        teamId: canonicalTeamId,
        department: dbTargetUser?.department || record.department,
        profileCode: canonicalProfile,
      },
      resolvedTeams
    );

    let effectiveNegKpis: KPIConfig[] = [];
    if (!existingMatch || applyLatestRules) {
      effectiveNegKpis = currentNegKpis;
    } else if (hasFrozenSnapshot) {
      effectiveNegKpis = snapshotToKPIConfigs(existingMatch!.negativeKpiSnapshot!, allKpis);
    } else if (!isLegacyPreNegative || hasExplicitPositiveNegInput) {
      effectiveNegKpis = currentNegKpis;
    }

    const cleanPositiveScore =
      record.positiveScore !== undefined
        ? sanitizeNumber(record.positiveScore)
        : existingMatch?.positiveScore !== undefined
        ? sanitizeNumber(existingMatch.positiveScore)
        : undefined;

    let authoritativeNegativeFields: Record<string, any> = {};
    if (effectiveNegKpis.length > 0 || hasFrozenSnapshot || applyLatestRules) {
      const rawNegSource: Record<string, number> = {
        ...(existingMatch?.negativeMetrics || {}),
        ...(sanitizedNegativeMetrics || {}),
      };
      const normalizedNegMetrics: Record<string, number> = {};
      for (const nkpi of effectiveNegKpis) {
        const val =
          sanitizedNegativeMetrics?.[nkpi.key] ??
          sanitizedNegativeMetrics?.[nkpi.id] ??
          rawNegSource[nkpi.key] ??
          rawNegSource[nkpi.id] ??
          0;
        normalizedNegMetrics[nkpi.key] = sanitizeNumber(val);
      }
      const negComputed = buildNegativeKpiSnapshot(
        normalizedNegMetrics,
        effectiveNegKpis,
        cleanPositiveScore ?? 100
      );
      const authoritativeFinalScore =
        cleanPositiveScore !== undefined
          ? Math.max(
              0,
              Math.min(
                cleanPositiveScore,
                Math.round((cleanPositiveScore - negComputed.totalPenalty) * 100) / 100
              )
            )
          : record.finalScore;

      authoritativeNegativeFields = {
        negativeMetrics: normalizedNegMetrics,
        negativeKpiSnapshot: negComputed.snapshot,
        cancellationPenalty: negComputed.cancellationPenalty,
        reviewPenalty: negComputed.reviewPenalty,
        otherPenalty: negComputed.otherPenalty,
        totalPenalty: negComputed.totalPenalty,
        ...(cleanPositiveScore !== undefined ? { positiveScore: cleanPositiveScore } : {}),
        ...(authoritativeFinalScore !== undefined ? { finalScore: authoritativeFinalScore } : {}),
      };
    } else if (existingMatch && !isLegacyPreNegative && existingMatch.totalPenalty !== undefined) {
      const existingTot = sanitizeNumber(existingMatch.totalPenalty);
      authoritativeNegativeFields = {
        ...(sanitizedNegativeMetrics || existingMatch.negativeMetrics
          ? { negativeMetrics: sanitizedNegativeMetrics || existingMatch.negativeMetrics }
          : {}),
        cancellationPenalty: sanitizeNumber(existingMatch.cancellationPenalty),
        reviewPenalty: sanitizeNumber(existingMatch.reviewPenalty),
        otherPenalty: sanitizeNumber(existingMatch.otherPenalty),
        totalPenalty: existingTot,
        ...(cleanPositiveScore !== undefined
          ? {
              positiveScore: cleanPositiveScore,
              finalScore: Math.max(
                0,
                Math.min(cleanPositiveScore, Math.round((cleanPositiveScore - existingTot) * 100) / 100)
              ),
            }
          : {}),
      };
    } else {
      // Legacy pre-negative-KPI record edited without penalty changes
      authoritativeNegativeFields = {
        ...(cleanPositiveScore !== undefined ? { positiveScore: cleanPositiveScore, finalScore: cleanPositiveScore } : {}),
      };
    }

    const rawCleanRecord: Record<string, any> = {
      ...record,
      id: targetId,
      entryType,
      userId: dbTargetUser?.uid || record.userId,
      userName: dbTargetUser?.name || record.userName,
      teamId: canonicalTeamId || record.teamId,
      teamName: canonicalTeamObj?.name || record.teamName,
      department: dbTargetUser?.department || record.department,
      profileCode: canonicalProfile,
      projectClosed: sanitizeNumber(record.projectClosed),
      revenueGenerated: sanitizeNumber(record.revenueGenerated),
      upsells: sanitizeNumber(record.upsells),
      clientRating: sanitizeNumber(record.clientRating, true),
      followupsCompleted: sanitizeNumber(record.followupsCompleted),
      repeatClients: sanitizeNumber(record.repeatClients),
      approvalStatus: record.approvalStatus || existingMatch?.approvalStatus || 'pending',
      isLocked: record.isLocked !== undefined ? Boolean(record.isLocked) : Boolean(existingMatch?.isLocked),
      ...(sanitizedMetrics ? { metrics: sanitizedMetrics } : {}),
      ...authoritativeNegativeFields,
      updatedAt: new Date().toISOString(),
      createdAt: originalCreatedAt,
    };

    // If legacy pre-negative record was preserved cleanly without new negative fields, strip inherited undefined/stale empty fields
    if (Object.keys(authoritativeNegativeFields).every((k) => k === 'positiveScore' || k === 'finalScore')) {
      delete rawCleanRecord.negativeMetrics;
      delete rawCleanRecord.negativeKpiSnapshot;
      delete rawCleanRecord.cancellationPenalty;
      delete rawCleanRecord.reviewPenalty;
      delete rawCleanRecord.otherPenalty;
      delete rawCleanRecord.totalPenalty;
    }

    // Strip any undefined properties before persisting to Firestore
    Object.keys(rawCleanRecord).forEach((k) => {
      if (rawCleanRecord[k] === undefined) {
        delete rawCleanRecord[k];
      }
    });
    const cleanRecord = rawCleanRecord as PerformanceRecord;

    const currentRecords = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
    const targetIdLower = targetId.toLowerCase();
    const passedIdLower = String(record.id || '').trim().toLowerCase();

    const rawList = [
      ...currentRecords.filter((r) => {
        const idLower = String(r.id).trim().toLowerCase();
        return idLower !== targetIdLower && idLower !== passedIdLower;
      }),
      cleanRecord,
    ];
    const consolidated = this.consolidateRecords(rawList);
    saveToStorage(LS_KEYS.RECORDS, consolidated);

    try {
      await setDoc(doc(db, 'performanceRecords', cleanRecord.id), cleanRecord);
      if (passedIdLower && passedIdLower !== targetIdLower) {
        await deleteDoc(doc(db, 'performanceRecords', record.id)).catch(() => {});
      }
    } catch (e) {
      console.warn('Firestore saveRecord error:', e);
    }

    const oldVal = existingMatch || currentRecords.find((r) => String(r.id).trim().toLowerCase() === targetIdLower);

    try {
      await this.logAudit({
        userId: auditActorId,
        userName: auditActorName,
        userRole: auditActorRole,
        action: isUpdate ? 'Performance Record Updated' : 'Performance Record Created',
        entityType: 'performance',
        entityId: cleanRecord.id,
        details: `${isUpdate ? 'Updated existing record' : 'Added new record'} [ID: ${cleanRecord.id}] for ${cleanRecord.userName} (${cleanRecord.weekName}): Projects: ${cleanRecord.projectClosed}, Rev: $${cleanRecord.revenueGenerated}, Upsells: ${cleanRecord.upsells}, Rating: ${cleanRecord.clientRating}, Follow-ups: ${cleanRecord.followupsCompleted}, Repeat: ${cleanRecord.repeatClients}`,
        oldValue: oldVal,
        newValue: cleanRecord,
      });
    } catch (err) {
      console.warn('Audit log error on saveRecord:', err);
    }

    return { record: cleanRecord, isUpdate };
  }

  public static async updateRecordApprovalAndLock(
    recordId: string,
    updates: { approvalStatus?: RecordApprovalStatus; isLocked?: boolean },
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole; permissionOverride?: any }
  ): Promise<PerformanceRecord | null> {
    const [{ user: authActor, roles }, settings, users, allRecords] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
      this.getRecords(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);

    const canApprove =
      isUserSuperAdmin(authActor) ||
      PermissionService.checkUserPermission(authActor, 'pm.submissions', 'approve', roles) ||
      PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'edit', roles) ||
      PermissionService.checkUserPermission(authActor, 'pm.week_lock', 'manage', roles);

    if (!canApprove) {
      throw new Error('403 Forbidden: You do not have permission to approve or lock performance records.');
    }

    const existing = allRecords.find(
      (r) => String(r.id).trim().toLowerCase() === String(recordId).trim().toLowerCase()
    );
    if (!existing) return null;

    if (!isUserSuperAdmin(authActor)) {
      const owner = users.find((u) => u.uid === existing.userId || u.userId === existing.userId);
      const inScope = PermissionService.canAccessTargetEntity(
        authActor,
        {
          teamId: existing.teamId || owner?.teamId,
          team: existing.teamName || owner?.team,
          department: existing.department || owner?.department,
          profileCode: existing.profileCode || owner?.profileCode,
          assignedTeams: owner?.assignedTeams,
          assignedProfiles: owner?.assignedProfiles,
        },
        roles,
        resolvedTeams,
        resolvedProfiles
      );
      if (!inScope) {
        throw new Error('403 Forbidden: Cannot modify records outside your assigned scope.');
      }
    }

    const now = new Date().toISOString();
    const updatedRecord: PerformanceRecord = {
      ...existing,
      ...(updates.approvalStatus !== undefined ? { approvalStatus: updates.approvalStatus } : {}),
      ...(updates.approvalStatus === 'approved'
        ? { approvedBy: authActor.name, approvedAt: now }
        : {}),
      ...(updates.isLocked !== undefined ? { isLocked: updates.isLocked } : {}),
      updatedAt: now,
    };

    const rawClean: Record<string, any> = { ...updatedRecord };
    Object.keys(rawClean).forEach((k) => {
      if (rawClean[k] === undefined) delete rawClean[k];
    });

    try {
      await setDoc(doc(db, 'performanceRecords', updatedRecord.id), rawClean, { merge: true });
    } catch (e) {
      console.warn('Firestore updateRecordApprovalAndLock error:', e);
    }

    const currentRecords = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
    const merged = this.consolidateRecords([
      ...currentRecords.filter((r) => r.id.toLowerCase() !== updatedRecord.id.toLowerCase()),
      updatedRecord,
    ]);
    saveToStorage(LS_KEYS.RECORDS, merged);

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: updates.approvalStatus
          ? `Performance Record ${updates.approvalStatus === 'approved' ? 'Approved' : updates.approvalStatus === 'rejected' ? 'Rejected' : 'Set Pending'}`
          : updates.isLocked
          ? 'Performance Record Locked'
          : 'Performance Record Unlocked',
        entityType: 'performance',
        entityId: updatedRecord.id,
        details: `Updated status for ${updatedRecord.userName} (${updatedRecord.entryType || 'weekly'} - ${updatedRecord.entryDate || updatedRecord.weekName} ${updatedRecord.month} ${updatedRecord.year})`,
        oldValue: existing,
        newValue: updatedRecord,
      });
    } catch (err) {
      console.warn('Audit log error on updateRecordApprovalAndLock:', err);
    }

    return updatedRecord;
  }

  public static async deleteRecord(
    recordId: string,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const [{ user: authActor, roles }, settings, users, allRecords] = await Promise.all([
      PermissionService.resolveAuthoritativeActor(actor),
      this.getSettings(),
      this.getUsers(),
      this.getRecords(),
    ]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);
    const resolvedProfiles = resolveProfilesList(settings.profiles, resolvedTeams, users);

    const cleanId = String(recordId || '').trim();
    const cleanIdLower = cleanId.toLowerCase();
    const existing = allRecords.find((r) => String(r.id).trim().toLowerCase() === cleanIdLower);

    if (!isUserSuperAdmin(authActor)) {
      const hasDeletePerm = PermissionService.checkUserPermission(
        authActor,
        'pm.submissions',
        'delete',
        roles
      );
      if (!hasDeletePerm) {
        throw new Error('403 Forbidden: You do not have permission to delete performance records.');
      }
      if (existing) {
        const owner = users.find((u) => u.uid === existing.userId || u.userId === existing.userId);
        const inScope = PermissionService.canAccessTargetEntity(
          authActor,
          {
            teamId: existing.teamId || owner?.teamId,
            team: existing.teamName || owner?.team,
            department: existing.department || owner?.department,
            profileCode: existing.profileCode || owner?.profileCode,
            assignedTeams: owner?.assignedTeams,
            assignedProfiles: owner?.assignedProfiles,
          },
          roles,
          resolvedTeams,
          resolvedProfiles
        );
        if (!inScope) {
          throw new Error('403 Forbidden: Cannot delete performance records outside your assigned scope.');
        }
      }
    }

    // 1. Mark as deleted in tombstone storage
    this.addDeletedRecordIds([cleanId]);

    // 2. Immediately update local storage
    const currentRecords = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
    const filtered = currentRecords.filter((r) => String(r.id).trim().toLowerCase() !== cleanIdLower);
    const consolidated = this.consolidateRecords(filtered);
    saveToStorage(LS_KEYS.RECORDS, consolidated);

    // 3. Multi-doc Firestore deletion
    try {
      if (cleanId) {
        await deleteDoc(doc(db, 'performanceRecords', cleanId)).catch(() => {});
      }
      const snap = await getDocs(collection(db, 'performanceRecords'));
      for (const docSnap of snap.docs) {
        const d = docSnap.data() as Partial<PerformanceRecord>;
        const dId = String(d.id || '').trim().toLowerCase();
        if (docSnap.id.toLowerCase() === cleanIdLower || dId === cleanIdLower) {
          await deleteDoc(docSnap.ref).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('Firestore deleteRecord error:', e);
    }

    // 4. Log Audit
    if (existing) {
      try {
        await this.logAudit({
          userId: authActor.uid,
          userName: authActor.name,
          userRole: authActor.role,
          action: 'Performance Record Deleted',
          entityType: 'performance',
          entityId: cleanId,
          details: `Deleted record of ${existing.userName} for ${existing.weekName} ${existing.month} ${existing.year}`,
          oldValue: existing,
        });
      } catch (err) {
        console.warn('Audit log error on deleteRecord:', err);
      }
    }
  }

  public static async purgeAllPerformanceRecords(
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole }
  ): Promise<void> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const scope = PermissionService.resolveUserDataScope(authActor, roles);
    if (
      !isUserSuperAdmin(authActor) &&
      (!scope.isUnrestricted || !PermissionService.checkUserPermission(authActor, 'pm.submissions', 'delete', roles))
    ) {
      throw new Error('403 Forbidden: Only unrestricted Super Admin or Global Admin can purge all performance records.');
    }

    saveToStorage(LS_KEYS.RECORDS, []);
    saveToStorage(LS_KEYS.DELETED_RECORDS, []);

    try {
      const snap = await getDocs(collection(db, 'performanceRecords'));
      for (const d of snap.docs) {
        await deleteDoc(d.ref).catch(() => {});
      }
    } catch (e) {
      console.warn('Firestore purgeAllPerformanceRecords error:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'All Performance Records Cleared',
        entityType: 'performance',
        entityId: 'all',
        details: 'Admin purged all performance submissions from database.',
      });
    } catch (err) {
      console.warn('Audit log error on purgeAllPerformanceRecords:', err);
    }
  }

  // ================= SETTINGS =================

  public static async getSettings(): Promise<AppSettings> {
    if (!auth.currentUser) {
      // Unauthenticated visitors: read public catalog without triggering permission error on settings/global
      try {
        const snap = await getDoc(doc(db, 'settings', 'public_catalog'));
        if (snap.exists()) {
          const cat = snap.data();
          const merged: AppSettings = {
            ...DEFAULT_SETTINGS,
            applicationName: cat.applicationName || DEFAULT_SETTINGS.applicationName,
            teams: cat.teams || DEFAULT_SETTINGS.teams,
            profiles: cat.profiles || DEFAULT_SETTINGS.profiles,
          };
          return merged;
        }
      } catch (e) {
        console.warn('Could not read public_catalog, using fallback:', e);
      }
      return getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
    }

    try {
      const snap = await getDoc(doc(db, 'settings', 'global'));
      if (snap.exists()) {
        const settings = snap.data() as AppSettings;
        saveToStorage(LS_KEYS.SETTINGS, settings);
        return settings;
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.GET, 'settings/global');
      }
      console.warn('Firestore getSettings error:', e);
    }
    return getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
  }

  public static async getPublicCatalogSettings(): Promise<{
    applicationName: string;
    teams: TeamDefinition[];
    profiles: ProfileDefinitionConfig[];
  }> {
    try {
      const snap = await getDoc(doc(db, 'settings', 'public_catalog'));
      if (snap.exists()) {
        const data = snap.data();
        return {
          applicationName: data.applicationName || DEFAULT_SETTINGS.applicationName,
          teams: data.teams || DEFAULT_SETTINGS.teams,
          profiles: data.profiles || DEFAULT_SETTINGS.profiles,
        };
      }
    } catch (e) {
      console.warn('Could not fetch public_catalog from Firestore:', e);
    }
    const cached = getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
    return {
      applicationName: cached.applicationName || DEFAULT_SETTINGS.applicationName,
      teams: cached.teams || DEFAULT_SETTINGS.teams,
      profiles: cached.profiles || DEFAULT_SETTINGS.profiles,
    };
  }

  public static async saveSettings(
    settings: AppSettings,
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole; permissionOverride?: any }
  ): Promise<void> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (
      !isUserSuperAdmin(authActor) &&
      !PermissionService.checkUserPermission(authActor, 'admin.settings', 'edit', roles)
    ) {
      throw new Error('403 Forbidden: You do not have permission to modify global application settings.');
    }

    try {
      await setDoc(doc(db, 'settings', 'global'), settings);
      await setDoc(
        doc(db, 'settings', 'public_catalog'),
        {
          applicationName: settings.applicationName || DEFAULT_SETTINGS.applicationName,
          teams: settings.teams || DEFAULT_SETTINGS.teams,
          profiles: settings.profiles || DEFAULT_SETTINGS.profiles,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => {});
    } catch (e) {
      console.warn('Firestore saveSettings error:', e);
    }

    saveToStorage(LS_KEYS.SETTINGS, settings);

    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: 'Application Settings Updated',
      entityType: 'settings',
      entityId: 'global',
      details: `Updated settings: Currency=${settings.currency}, Cap=${settings.achievementCap}%, Decimals=${settings.scoreDecimalPlaces}`,
      newValue: settings,
    });
  }

  public static async saveTeamsConfig(
    teams: TeamDefinition[],
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole; permissionOverride?: any }
  ): Promise<AppSettings> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (!PermissionService.canManageTeamsAndProfiles(authActor, roles)) {
      throw new Error('403 Forbidden: Only Super Admin or authorized administrators can manage Teams.');
    }
    const current = await this.getSettings();
    const updated: AppSettings = { ...current, teams };
    try {
      await setDoc(doc(db, 'settings', 'global'), updated, { merge: true });
      await setDoc(
        doc(db, 'settings', 'public_catalog'),
        {
          teams,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => {});
    } catch (e) {
      console.warn('Firestore saveTeamsConfig error:', e);
    }
    saveToStorage(LS_KEYS.SETTINGS, updated);
    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: 'Teams Configuration Updated',
      entityType: 'settings',
      entityId: 'teams',
      details: `Updated ${teams.length} team(s) (${teams.filter((t) => t.isActive).length} active).`,
      newValue: teams,
    });
    return updated;
  }

  public static async saveProfilesConfig(
    profiles: ProfileDefinitionConfig[],
    actor: { id: string; uid?: string; userId?: string; email?: string; name: string; role: UserRole; permissionOverride?: any }
  ): Promise<AppSettings> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    if (!PermissionService.canManageTeamsAndProfiles(authActor, roles)) {
      throw new Error('403 Forbidden: Only Super Admin or authorized administrators can manage Profiles.');
    }
    const current = await this.getSettings();
    const updated: AppSettings = { ...current, profiles };
    try {
      await setDoc(doc(db, 'settings', 'global'), updated, { merge: true });
      await setDoc(
        doc(db, 'settings', 'public_catalog'),
        {
          profiles,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => {});
    } catch (e) {
      console.warn('Firestore saveProfilesConfig error:', e);
    }
    saveToStorage(LS_KEYS.SETTINGS, updated);
    await this.logAudit({
      userId: authActor.uid,
      userName: authActor.name,
      userRole: authActor.role,
      action: 'Profiles Configuration Updated',
      entityType: 'settings',
      entityId: 'profiles',
      details: `Updated ${profiles.length} profile(s) (${profiles.filter((p) => p.isActive).length} active).`,
      newValue: profiles,
    });
    return updated;
  }

  // ================= AUDIT LOGS =================

  public static async getAuditLogs(): Promise<AuditLog[]> {
    if (!auth.currentUser) {
      const local = getFromStorage<AuditLog[]>(LS_KEYS.AUDIT, INITIAL_AUDIT_LOGS);
      return local.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(100))
      );
      if (!snap.empty) {
        const logs = snap.docs.map((d) => d.data() as AuditLog);
        saveToStorage(LS_KEYS.AUDIT, logs);
        return logs;
      }
    } catch (e) {
      console.warn('Firestore getAuditLogs error:', e);
    }
    const local = getFromStorage<AuditLog[]>(LS_KEYS.AUDIT, INITIAL_AUDIT_LOGS);
    return local.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  public static async logAudit(logData: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    const sanitizeAuditValue = (val: any): any => {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const cleaned = { ...val };
        delete cleaned.password;
        return cleaned;
      }
      return val;
    };

    const log: AuditLog = {
      ...logData,
      oldValue: sanitizeAuditValue(logData.oldValue),
      newValue: sanitizeAuditValue(logData.newValue),
      id: `log_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      timestamp: new Date().toISOString(),
    };

    try {
      if (auth.currentUser) {
        await setDoc(doc(db, 'auditLogs', log.id), log);
      }
    } catch (e) {
      console.warn('Firestore logAudit error:', e);
    }

    const currentLogs = getFromStorage<AuditLog[]>(LS_KEYS.AUDIT, INITIAL_AUDIT_LOGS);
    currentLogs.unshift(log);
    if (currentLogs.length > 200) currentLogs.pop();
    saveToStorage(LS_KEYS.AUDIT, currentLogs);
  }

  // ================= CSV EXPORT / IMPORT =================

  public static generateCSV(
    records: PerformanceRecord[],
    users: UserProfile[],
    kpis: KPIConfig[],
    actorContext?: {
      user: UserProfile | null | undefined;
      roles?: AppRole[];
      teams?: TeamDefinition[];
      profiles?: ProfileDefinitionConfig[];
    }
  ): string {
    const scopedRecords = actorContext?.user
      ? PermissionService.filterPMRecordsByScope(
          actorContext.user,
          records,
          users,
          actorContext.roles,
          actorContext.teams || [],
          actorContext.profiles || []
        )
      : records;

    const standardKeys = new Set([
      'projectClosed',
      'revenueGenerated',
      'upsells',
      'clientRating',
      'followupsCompleted',
      'repeatClients',
    ]);
    const mergedKpis = mergeDefaultNegativeKPIs(kpis || []);
    const customPositiveKpis = mergedKpis.filter(
      (k) => !standardKeys.has(k.key) && !isNegativeKPI(k) && k.status !== 'archived'
    );
    const negativeKpis = mergedKpis.filter(
      (k) => isNegativeKPI(k) && k.status !== 'archived'
    );

    const headers = [
      'Record ID',
      'Team Member Name',
      'User ID',
      'Team',
      'Profile',
      'Period Type',
      'Entry Date',
      'Month',
      'Year',
      'Week',
      'Project Closed',
      'Revenue Generated ($)',
      'Upsells',
      'Client Rating',
      'Follow-up Completed',
      'Repeat Clients',
      ...customPositiveKpis.map((k) => `${k.name} (${k.key})`),
      ...negativeKpis.map((k) => `${k.name} (${k.key})`),
      'Positive Score',
      'Cancellation Penalty',
      'Negative Review Penalty',
      'Total Penalty',
      'Final Score',
      'Notes',
      'Submitted At',
    ];

    const rows = scopedRecords.map((rec) => {
      const matchedUser = users.find((u) => u.uid === rec.userId || u.userId === rec.userId);
      const teamLabel = rec.teamName || matchedUser?.team || '';
      const profileLabel = rec.profileCode || matchedUser?.profileCode || '';
      const entryTypeLabel = normalizePMEntryType(rec.entryType);
      const customVals = customPositiveKpis.map((k) => {
        const v = rec.metrics?.[k.key] ?? rec.metrics?.[k.id] ?? 0;
        return sanitizeNumber(v);
      });
      const negVals = negativeKpis.map((k) => {
        const v = rec.negativeMetrics?.[k.key] ?? rec.negativeMetrics?.[k.id] ?? 0;
        return sanitizeNumber(v);
      });
      const cancelPen = sanitizeNumber(rec.cancellationPenalty);
      const revPen = sanitizeNumber(rec.reviewPenalty);
      const totPen = sanitizeNumber(rec.totalPenalty);
      const posScore = rec.positiveScore !== undefined ? sanitizeNumber(rec.positiveScore) : '';
      const finScore = rec.finalScore !== undefined ? sanitizeNumber(rec.finalScore) : '';
      return [
        `"${rec.id}"`,
        `"${rec.userName}"`,
        `"${rec.userId}"`,
        `"${teamLabel}"`,
        `"${profileLabel}"`,
        `"${entryTypeLabel}"`,
        `"${rec.entryDate || ''}"`,
        `"${rec.month}"`,
        rec.year,
        `"${rec.weekName}"`,
        rec.projectClosed,
        rec.revenueGenerated,
        rec.upsells,
        rec.clientRating,
        rec.followupsCompleted,
        rec.repeatClients,
        ...customVals,
        ...negVals,
        posScore,
        cancelPen,
        revPen,
        totPen,
        finScore,
        `"${(rec.notes || '').replace(/"/g, '""')}"`,
        `"${rec.createdAt}"`,
      ];
    });

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  }

  public static parseAndValidateCSV(
    csvText: string,
    users: UserProfile[],
    periods: PerformancePeriod[],
    kpis: KPIConfig[] = [],
    teams: TeamDefinition[] = [],
    actorContext?: {
      user: UserProfile | null | undefined;
      roles?: AppRole[];
      profiles?: ProfileDefinitionConfig[];
    }
  ): {
    validRecords: PerformanceRecord[];
    invalidRows: { rowNumber: number; reason: string; raw: string }[];
    missingConvertedCount: number;
    duplicateCount: number;
    summary: {
      totalRows: number;
      validCount: number;
      invalidCount: number;
    };
  } {
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length <= 1) {
      return {
        validRecords: [],
        invalidRows: [{ rowNumber: 1, reason: 'File is empty or only contains header', raw: '' }],
        missingConvertedCount: 0,
        duplicateCount: 0,
        summary: { totalRows: 0, validCount: 0, invalidCount: 1 },
      };
    }

    const validRecords: PerformanceRecord[] = [];
    const invalidRows: { rowNumber: number; reason: string; raw: string }[] = [];
    let missingConvertedCount = 0;
    let duplicateCount = 0;

    const splitCsvLine = (line: string): string[] => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += ch;
        }
      }
      result.push(current.trim());
      return result;
    };

    const rawHeaders = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    const headerLine = lines[0].toLowerCase();
    const isStandardHeader =
      headerLine.includes('team member') ||
      headerLine.includes('user') ||
      headerLine.includes('project');

    const findColIndex = (patterns: string[], fallback: number): number => {
      if (!isStandardHeader) return fallback;
      const idx = rawHeaders.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));
      return idx >= 0 ? idx : -1;
    };

    const hasTeamProfileCols =
      isStandardHeader && rawHeaders.includes('team') && rawHeaders.includes('profile');
    const hasPeriodTypeCol = isStandardHeader && rawHeaders.includes('period type');

    const colMap = {
      recordId: findColIndex(['record id'], 0),
      name: findColIndex(['team member name', 'member name', 'name'], 1),
      userId: findColIndex(['user id', 'userid'], 2),
      team: hasTeamProfileCols ? findColIndex(['team'], -1) : -1,
      profile: hasTeamProfileCols ? findColIndex(['profile'], -1) : -1,
      periodType: hasPeriodTypeCol ? findColIndex(['period type'], -1) : -1,
      entryDate: findColIndex(['entry date'], -1),
      month: findColIndex(['month'], hasTeamProfileCols ? 5 : 3),
      year: findColIndex(['year'], hasTeamProfileCols ? 6 : 4),
      week: findColIndex(['week'], hasTeamProfileCols ? 7 : 5),
      projects: findColIndex(['project closed', 'projects'], hasTeamProfileCols ? 8 : 6),
      revenue: findColIndex(['revenue generated', 'revenue'], hasTeamProfileCols ? 9 : 7),
      upsells: findColIndex(['upsells', 'upsell'], hasTeamProfileCols ? 10 : 8),
      rating: findColIndex(['client rating', 'rating'], hasTeamProfileCols ? 11 : 9),
      followups: findColIndex(['follow-up', 'followup'], hasTeamProfileCols ? 12 : 10),
      repeat: findColIndex(['repeat clients', 'repeat'], hasTeamProfileCols ? 13 : 11),
      notes: findColIndex(['notes'], hasTeamProfileCols ? rawHeaders.length - 2 : 12),
    };

    const standardKeys = new Set([
      'projectClosed',
      'revenueGenerated',
      'upsells',
      'clientRating',
      'followupsCompleted',
      'repeatClients',
    ]);
    const mergedAllKpis = mergeDefaultNegativeKPIs(kpis || []);
    const customKpis = mergedAllKpis.filter((k) => !standardKeys.has(k.key) && !isNegativeKPI(k) && k.status !== 'archived');
    const negKpisForCsv = mergedAllKpis.filter((k) => isNegativeKPI(k) && k.status !== 'archived');
    const customKpiCols: { kpi: KPIConfig; idx: number }[] = [];
    const negKpiCols: { kpi: KPIConfig; idx: number }[] = [];
    if (isStandardHeader) {
      rawHeaders.forEach((h, idx) => {
        const matchedPos = customKpis.find(
          (k) => h.includes(`(${k.key.toLowerCase()})`) || h === k.name.toLowerCase() || h === k.key.toLowerCase()
        );
        if (matchedPos) {
          customKpiCols.push({ kpi: matchedPos, idx });
          return;
        }
        const matchedNeg = negKpisForCsv.find(
          (k) => h.includes(`(${k.key.toLowerCase()})`) || h === k.name.toLowerCase() || h === k.key.toLowerCase()
        );
        if (matchedNeg) {
          negKpiCols.push({ kpi: matchedNeg, idx });
        }
      });
    }

    const startIndex = isStandardHeader ? 1 : 0;
    const existingIds = new Set<string>();
    const resolvedTeams = resolveTeamsList(teams, users);

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i];
      const cols = splitCsvLine(line);

      if (cols.length < 5) {
        invalidRows.push({
          rowNumber: i + 1,
          reason: 'Too few columns (minimum 5 required: Name/UserId, Month, Year, Week, Performance values)',
          raw: line,
        });
        continue;
      }

      const getCol = (idx: number, def = '') => (idx >= 0 && idx < cols.length ? cols[idx] : def);

      const recId = getCol(colMap.recordId >= 0 ? colMap.recordId : 0);
      const nameOrId = getCol(colMap.name >= 0 ? colMap.name : 1) || cols[0];
      const userId = getCol(colMap.userId >= 0 ? colMap.userId : 2);
      const csvTeam = getCol(colMap.team);
      const csvProfile = getCol(colMap.profile);
      const csvEntryType = normalizePMEntryType(getCol(colMap.periodType));
      const csvEntryDate = getCol(colMap.entryDate);
      const currentIST = getCurrentISTMonthAndYear();
      const month = getCol(colMap.month >= 0 ? colMap.month : 3, currentIST.month);
      const year = Number(getCol(colMap.year >= 0 ? colMap.year : 4)) || currentIST.year;
      const weekName = getCol(colMap.week >= 0 ? colMap.week : 5, csvEntryType === 'monthly' ? 'Full Month' : 'Week 1');
      const projectsRaw = getCol(colMap.projects);
      const revenueRaw = getCol(colMap.revenue);
      const upsellsRaw = getCol(colMap.upsells);
      const ratingRaw = getCol(colMap.rating);
      const followupsRaw = getCol(colMap.followups);
      const repeatRaw = getCol(colMap.repeat);
      const notes = getCol(colMap.notes);

      const matchedUser = users.find(
        (u) =>
          u.uid === userId ||
          u.userId.toLowerCase() === (userId || nameOrId).toLowerCase() ||
          u.name.toLowerCase() === nameOrId.toLowerCase()
      );

      if (!matchedUser) {
        invalidRows.push({
          rowNumber: i + 1,
          reason: `Team member not found for "${nameOrId}" / "${userId}"`,
          raw: line,
        });
        continue;
      }

      if (actorContext?.user) {
        const canSubmit = PermissionService.canSubmitForEmployee(
          actorContext.user,
          matchedUser,
          resolvedTeams,
          actorContext.roles,
          actorContext.profiles || []
        );
        if (!canSubmit) {
          invalidRows.push({
            rowNumber: i + 1,
            reason: `403 Forbidden: Member "${matchedUser.name}" is outside your assigned team/profile scope.`,
            raw: line,
          });
          continue;
        }
      }

      const matchedPeriod = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === csvEntryType &&
          p.month.toLowerCase() === month.toLowerCase() &&
          p.year === year &&
          p.weekName.toLowerCase() === weekName.toLowerCase()
      );

      const periodId =
        csvEntryType === 'daily' && csvEntryDate
          ? `daily_${csvEntryDate}`
          : csvEntryType === 'monthly'
          ? `monthly_${year}_${month.toLowerCase()}`
          : matchedPeriod?.id || `period_${year}_${month.toLowerCase()}_w1`;

      if (
        projectsRaw === '' ||
        revenueRaw === '' ||
        upsellsRaw === '' ||
        ratingRaw === '' ||
        followupsRaw === '' ||
        repeatRaw === ''
      ) {
        missingConvertedCount++;
      }

      const projects = sanitizeNumber(projectsRaw);
      const revenue = sanitizeNumber(revenueRaw);
      const upsells = sanitizeNumber(upsellsRaw);
      const rating = sanitizeNumber(ratingRaw, true);
      const followups = sanitizeNumber(followupsRaw);
      const repeat = sanitizeNumber(repeatRaw);

      const metrics: Record<string, number> = {
        projectClosed: projects,
        revenueGenerated: revenue,
        upsells,
        clientRating: rating,
        followupsCompleted: followups,
        repeatClients: repeat,
      };
      for (const { kpi, idx } of customKpiCols) {
        metrics[kpi.key] = sanitizeNumber(getCol(idx));
      }

      const negativeMetrics: Record<string, number> = {};
      for (const { kpi, idx } of negKpiCols) {
        negativeMetrics[kpi.key] = sanitizeNumber(getCol(idx));
      }

      const finalId = recId && recId.startsWith('rec_') ? recId : `rec_imp_${Date.now()}_${i}`;

      if (existingIds.has(finalId)) {
        duplicateCount++;
      }
      existingIds.add(finalId);

      const effectiveTeamId = resolveUserTeamId(
        csvTeam ? { team: csvTeam, teamId: csvTeam } : matchedUser,
        resolvedTeams
      );
      const matchedTeamObj = resolvedTeams.find((t) => t.id === effectiveTeamId);
      const effectiveTeamName =
        csvTeam || matchedTeamObj?.name || resolveUserTeam(matchedUser, resolvedTeams);
      const effectiveProfile = (csvProfile || matchedUser.profileCode || '').toUpperCase() || undefined;

      validRecords.push({
        id: finalId,
        userId: matchedUser.uid,
        userName: matchedUser.name,
        teamId: effectiveTeamId,
        teamName: effectiveTeamName,
        department: matchedUser.department || effectiveTeamName,
        profileCode: effectiveProfile,
        entryType: csvEntryType,
        ...(csvEntryType === 'daily' && csvEntryDate ? { entryDate: csvEntryDate, startDate: csvEntryDate, endDate: csvEntryDate } : {}),
        periodId,
        month,
        year,
        weekName,
        projectClosed: projects,
        revenueGenerated: revenue,
        upsells,
        clientRating: rating,
        followupsCompleted: followups,
        repeatClients: repeat,
        metrics,
        ...(Object.keys(negativeMetrics).length > 0 ? { negativeMetrics } : {}),
        notes,
        submittedBy: 'csv_import',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    return {
      validRecords,
      invalidRows,
      missingConvertedCount,
      duplicateCount,
      summary: {
        totalRows: lines.length - (isStandardHeader ? 1 : 0),
        validCount: validRecords.length,
        invalidCount: invalidRows.length,
      },
    };
  }

  // ================= REAL-TIME BACKEND SUBSCRIPTIONS =================

  public static subscribeToRecords(callback: (records: PerformanceRecord[]) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(this.consolidateRecords(getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, [])));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'performanceRecords'),
        (snapshot) => {
          const rawList: (Partial<PerformanceRecord> & { id?: string })[] = [];
          const deletedSet = this.getDeletedRecordIds();

          if (!snapshot.empty) {
            for (const d of snapshot.docs) {
              const cloudRecord = d.data() as Partial<PerformanceRecord>;
              const recId = cloudRecord.id || d.id;
              const recIdLower = String(recId || '').trim().toLowerCase();
              const docIdLower = d.id.trim().toLowerCase();

              if (
                deletedSet.has(recIdLower) ||
                deletedSet.has(docIdLower) ||
                (cloudRecord.id && deletedSet.has(String(cloudRecord.id).trim().toLowerCase()))
              ) {
                // Skip deleted records
                continue;
              } else {
                rawList.push({
                  ...cloudRecord,
                  id: recId,
                });
              }
            }
          } else {
            const cached = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
            rawList.push(...cached);
          }

          const consolidated = this.consolidateRecords(rawList);
          saveToStorage(LS_KEYS.RECORDS, consolidated);
          callback(consolidated);
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'performanceRecords');
          }
          console.warn('Real-time records subscription warning:', error);
          const cached = getFromStorage<PerformanceRecord[]>(LS_KEYS.RECORDS, []);
          const consolidated = this.consolidateRecords(cached);
          callback(consolidated);
        }
      );
    } catch (e) {
      console.warn('Failed to attach records listener:', e);
      return () => {};
    }
  }

  public static subscribeToPeriods(callback: (periods: PerformancePeriod[]) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, []));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'performancePeriods'),
        (snapshot) => {
          const deletedSet = this.getDeletedPeriodIds();
          if (!snapshot.empty) {
            const periods = snapshot.docs
              .map((d) => d.data() as PerformancePeriod)
              .filter((p) => p && p.id && !deletedSet.has(p.id.toLowerCase()))
              .map((p) => ({
                ...p,
                isManual: true,
              }));
            const sorted = periods.sort((a, b) => b.year - a.year || a.weekNumber - b.weekNumber);
            saveToStorage(LS_KEYS.PERIODS, sorted);
            callback(sorted);
          } else {
            saveToStorage(LS_KEYS.PERIODS, []);
            callback([]);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'performancePeriods');
          }
          console.warn('Real-time periods subscription warning:', error);
          const deletedSet = this.getDeletedPeriodIds();
          const cached = getFromStorage<PerformancePeriod[]>(LS_KEYS.PERIODS, [])
            .filter((p) => p && p.id && !deletedSet.has(p.id.toLowerCase()))
            .map((p) => ({
              ...p,
              isManual: true,
            }));
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Failed to attach periods listener:', e);
      return () => {};
    }
  }

  public static subscribeToKPIs(callback: (kpis: KPIConfig[]) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(mergeDefaultNegativeKPIs(getFromStorage<KPIConfig[]>(LS_KEYS.KPIS, DEFAULT_KPIS)));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'kpiSettings'),
        (snapshot) => {
          if (!snapshot.empty) {
            const raw = snapshot.docs
              .map((d) => d.data() as KPIConfig)
              .sort((a, b) => a.order - b.order);
            const kpis = mergeDefaultNegativeKPIs(raw);
            saveToStorage(LS_KEYS.KPIS, kpis);
            callback(kpis);
          } else {
            const cached = mergeDefaultNegativeKPIs(getFromStorage<KPIConfig[]>(LS_KEYS.KPIS, DEFAULT_KPIS));
            callback(cached);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'kpiSettings');
          }
          console.warn('Real-time KPIs subscription warning:', error);
          const cached = mergeDefaultNegativeKPIs(getFromStorage<KPIConfig[]>(LS_KEYS.KPIS, DEFAULT_KPIS));
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Failed to attach KPIs listener:', e);
      return () => {};
    }
  }

  public static subscribeToSettings(callback: (settings: AppSettings) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS));
      return () => {};
    }
    try {
      return onSnapshot(
        doc(db, 'settings', 'global'),
        (snapshot) => {
          if (snapshot.exists()) {
            const settings = snapshot.data() as AppSettings;
            saveToStorage(LS_KEYS.SETTINGS, settings);
            callback(settings);
          } else {
            const cached = getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
            callback(cached);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.GET, 'settings/global');
          }
          console.warn('Real-time settings subscription warning:', error);
          const cached = getFromStorage<AppSettings>(LS_KEYS.SETTINGS, DEFAULT_SETTINGS);
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Failed to attach settings listener:', e);
      return () => {};
    }
  }

  public static subscribeToAuditLogs(callback: (logs: AuditLog[]) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(getFromStorage<AuditLog[]>(LS_KEYS.AUDIT, []));
      return () => {};
    }
    try {
      return onSnapshot(
        query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(100)),
        (snapshot) => {
          if (!snapshot.empty) {
            const logs = snapshot.docs.map((d) => d.data() as AuditLog);
            saveToStorage(LS_KEYS.AUDIT, logs);
            callback(logs);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'auditLogs');
          }
          console.warn('Real-time audit log subscription warning:', error);
        }
      );
    } catch (e) {
      console.warn('Failed to attach audit listener:', e);
      return () => {};
    }
  }

  public static subscribeToUsers(callback: (users: UserProfile[]) => void): Unsubscribe {
    if (!auth.currentUser) {
      callback(this.consolidateUsers(getFromStorage<UserProfile[]>(LS_KEYS.USERS, [])));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'users'),
        (snapshot) => {
          const rawList: (Partial<UserProfile> & { uid?: string; userId?: string; email?: string })[] = [];
          if (!snapshot.empty) {
            for (const d of snapshot.docs) {
              const data = d.data() as UserProfile;
              rawList.push({
                ...data,
                uid: data.uid || d.id,
                userId: data.userId || d.id,
              });
            }
            const consolidated = this.consolidateUsers(rawList);
            saveToStorage(LS_KEYS.USERS, consolidated);
            callback(consolidated);
          } else {
            saveToStorage(LS_KEYS.USERS, []);
            callback([]);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'users');
          }
          console.warn('Real-time users subscription warning:', error);
          const cached = getFromStorage<UserProfile[]>(LS_KEYS.USERS, []);
          const consolidated = this.consolidateUsers(cached);
          callback(consolidated);
        }
      );
    } catch (e) {
      console.warn('Failed to attach users listener:', e);
      return () => {};
    }
  }

  /**
   * Super Admin only: Update an individual user's team leaderboard & achievement visibility.
   */
  public static async updateUserLeaderboardVisibility(
    targetUserId: string,
    mode: TeamVisibilityMode,
    visibleTeams: string[],
    actor: { uid?: string; userId?: string; email?: string; name?: string; role?: string }
  ): Promise<UserProfile> {
    const { user: authActor } = await PermissionService.resolveAuthoritativeActor(actor);
    if (!isUserSuperAdmin(authActor)) {
      throw new Error('403 Forbidden: Only Super Admin can configure team leaderboard visibility.');
    }

    const [users, settings] = await Promise.all([this.getUsers(), this.getSettings()]);
    const resolvedTeams = resolveTeamsList(settings.teams, users);

    const target = users.find(
      (u) => u.uid === targetUserId || u.userId === targetUserId
    );
    if (!target) {
      throw new Error('Target user not found.');
    }

    const normalizedTeams =
      mode === 'custom'
        ? Array.from(
            new Set(
              (visibleTeams || [])
                .map((t) => PermissionService.normalizeTeamKey(t, resolvedTeams))
                .filter(Boolean)
            )
          )
        : [];

    const oldSnapshot = {
      leaderboardVisibilityMode: target.leaderboardVisibilityMode || 'own_only',
      visibleLeaderboardTeams: target.visibleLeaderboardTeams || [],
    };

    const updatedUser: UserProfile = {
      ...target,
      leaderboardVisibilityMode: mode,
      visibleLeaderboardTeams: normalizedTeams,
      updatedAt: new Date().toISOString(),
    };

    const cachedUsers = getFromStorage<UserProfile[]>(LS_KEYS.USERS, INITIAL_USERS);
    const nextCache = cachedUsers.map((u) =>
      u.uid === updatedUser.uid ? updatedUser : u
    );
    if (!nextCache.some((u) => u.uid === updatedUser.uid)) {
      nextCache.push(updatedUser);
    }
    saveToStorage(LS_KEYS.USERS, nextCache);

    try {
      await setDoc(
        doc(db, 'users', updatedUser.uid),
        {
          leaderboardVisibilityMode: mode,
          visibleLeaderboardTeams: normalizedTeams,
          updatedAt: updatedUser.updatedAt,
        },
        { merge: true }
      );
    } catch (e) {
      console.warn('Firestore updateUserLeaderboardVisibility error, stored locally:', e);
    }

    try {
      await this.logAudit({
        userId: authActor.uid,
        userName: authActor.name,
        userRole: authActor.role,
        action: 'USER_TEAM_VISIBILITY_UPDATED',
        entityType: 'user',
        entityId: updatedUser.uid,
        details: `${authActor.name} updated leaderboard visibility for ${updatedUser.name} (${updatedUser.userId}) to "${mode}"${normalizedTeams.length > 0 ? ` [${normalizedTeams.join(', ')}]` : ''}.`,
        oldValue: oldSnapshot,
        newValue: {
          leaderboardVisibilityMode: mode,
          visibleLeaderboardTeams: normalizedTeams,
        },
      });
    } catch (auditErr) {
      console.warn('Audit log save error:', auditErr);
    }

    return updatedUser;
  }

  /**
   * Authoritative, team-scoped PM leaderboard query. Rejects unauthorized team requests with 403.
   */
  public static async getAuthorizedTeamLeaderboard(
    actor: { uid?: string; userId?: string; email?: string; name?: string; role?: string },
    requestedTeamId: string,
    options: { month?: string; year?: number; periodId?: string; periodType?: PMPeriodType; date?: string } = {}
  ) {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const [settings, users, records, kpis] = await Promise.all([
      this.getSettings(),
      this.getUsers(),
      this.getRecords(),
      this.getKPIs(),
    ]);

    const teams = resolveTeamsList(settings.teams, users);
    const profiles = resolveProfilesList(settings.profiles, teams, users);

    PermissionService.assertCanViewTeamLeaderboard(
      authActor,
      requestedTeamId,
      roles,
      teams,
      profiles
    );

    const visibleUsers = PermissionService.filterUsersForLeaderboard(
      authActor,
      users,
      roles,
      teams,
      profiles
    );
    const visibleRecords = PermissionService.filterPMRecordsForLeaderboard(
      authActor,
      records,
      users,
      roles,
      teams,
      profiles
    );

    const now = new Date();
    const month =
      options.month ||
      now.toLocaleString('en-US', { month: 'long' });
    const year = options.year || now.getFullYear();

    return calculateLeaderboard(
      visibleUsers,
      visibleRecords,
      kpis,
      settings,
      month,
      year,
      options.periodId || 'all',
      requestedTeamId,
      teams,
      profiles,
      options.periodType || 'weekly',
      options.date
    );
  }

  /**
   * Authoritative, team-scoped member lookup. Rejects cross-team lookups with 403.
   */
  public static async getAuthorizedMemberDetails(
    actor: { uid?: string; userId?: string; email?: string; name?: string; role?: string },
    targetUserId: string
  ): Promise<{ user: UserProfile; records: PerformanceRecord[] }> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const [settings, users, records] = await Promise.all([
      this.getSettings(),
      this.getUsers(),
      this.getRecords(),
    ]);
    const teams = resolveTeamsList(settings.teams, users);
    const profiles = resolveProfilesList(settings.profiles, teams, users);

    const target = users.find(
      (u) => u.uid === targetUserId || u.userId === targetUserId
    );
    if (!target) {
      throw new Error('Member not found.');
    }

    const canView = PermissionService.canViewTargetInLeaderboard(
      authActor,
      {
        teamId: target.teamId,
        team: target.team,
        department: target.department,
        profileCode: target.profileCode,
        assignedProfiles: target.assignedProfiles,
        salesAssignedProfiles: target.salesAssignedProfiles,
        assignedTeams: target.assignedTeams,
      },
      roles,
      teams,
      profiles
    );

    if (!canView) {
      throw new Error('403 Forbidden: You do not have permission to view this member.');
    }

    const targetRecords = records.filter(
      (r) =>
        r.userId === target.uid ||
        r.userId === target.userId ||
        (target.legacyUid && r.userId === target.legacyUid) ||
        (target.legacyDocId && r.userId === target.legacyDocId)
    );
    return { user: target, records: targetRecords };
  }
}
