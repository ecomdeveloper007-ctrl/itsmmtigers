import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, isFirestorePermissionError, OperationType } from '../firebase';
import {
  SalesEmployee,
  SalesPerformanceRecord,
  SalesRewardSettings,
  SalesProfileCode,
  SalesDepartment,
  SalesAuditLog,
} from '../types/sales';
import {
  DEFAULT_SALES_SETTINGS,
  computeCompleteSalesRecord,
  sanitizeSalesNumber,
  calculateSalesLeaderboard,
  calculateReward,
  getProfileSettings,
} from './salesCalculationService';
import {
  isUserSuperAdmin,
  canUserManageRecord,
  validateRecordAccess,
} from '../utils/salesAuthUtils';
import { getCurrentISTMonthAndYear } from '../utils/monthUtils';
import { PermissionService } from './permissionService';
import {
  resolveTeamsList,
  resolveProfilesList,
  getNegativeKPIsForUser,
  buildNegativeKpiSnapshot,
  snapshotToKPIConfigs,
  DEFAULT_NEGATIVE_KPIS,
} from './calculationService';
import { ProfileDefinitionConfig, TeamDefinition, UserProfile } from '../types';
import { AppRole } from '../types/permissions';

const SALES_LS_KEYS = {
  EMPLOYEES: 'tiger_sales_employees_v3',
  RECORDS: 'tiger_sales_records_v3',
  SETTINGS: 'tiger_sales_settings_v3',
  DELETED_EMPLOYEES: 'tiger_sales_deleted_emp_v3',
  DELETED_RECORDS: 'tiger_sales_deleted_rec_v3',
  AUDIT_LOGS: 'tiger_sales_audit_logs_v3',
  INITIALIZED: 'tiger_sales_init_v3',
};

/**
 * Initial Sales Employees (Clean Slate - Database is Single Source of Truth)
 */
export const INITIAL_SALES_EMPLOYEES: SalesEmployee[] = [];

/**
 * LocalStorage Helpers
 */
function getFromStorage<T>(key: string, fallback: T): T {
  try {
    const data = localStorage.getItem(key);
    if (data) return JSON.parse(data);
  } catch (e) {
    console.warn(`Error loading ${key} from storage:`, e);
  }
  return fallback;
}

function saveToStorage<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`Error saving ${key} to storage:`, e);
  }
}

/**
 * Remove any undefined properties recursively to ensure Firestore never throws invalid data errors
 */
function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined || data === null) {
    return null as any;
  }
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeForFirestore(item)) as any;
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

/**
 * Clean records generator - Never generates dummy records
 */
function generateInitialRecords(): SalesPerformanceRecord[] {
  return [];
}

export class SalesDataService {
  /**
   * Initialize Sales Data store - strictly respects existing database records.
   * Never seeds fake employees, dummy records, or synthetic data.
   */
  static async initializeSalesStore(): Promise<void> {
    try {
      localStorage.setItem(SALES_LS_KEYS.INITIALIZED, 'true');
    } catch (e) {
      console.warn('Error during sales data initialization:', e);
    }
  }

  // --- EMPLOYEES CRUD ---
  static async getEmployees(): Promise<SalesEmployee[]> {
    const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []).map((d) => (d || '').toLowerCase());

    const isDeleted = (e: SalesEmployee) => {
      if (!e) return true;
      const id = (e.id || '').toLowerCase();
      const uid = (e.userId || '').toLowerCase();
      const email = (e.email || '').toLowerCase();
      const name = (e.name || '').toLowerCase();
      return (
        deleted.includes(id) ||
        (uid && deleted.includes(uid)) ||
        (email && deleted.includes(email)) ||
        (name && deleted.includes(name))
      );
    };

    const normalizeEmployee = (e: SalesEmployee): SalesEmployee => {
      const assigned =
        e.assignedProfiles && e.assignedProfiles.length > 0
          ? e.assignedProfiles
          : e.profileCode
          ? [e.profileCode]
          : [];
      return {
        ...e,
        assignedProfiles: assigned,
        profileCode: assigned[0] || e.profileCode || '',
      };
    };

    try {
      if (db && auth.currentUser) {
        const snap = await getDocs(collection(db, 'sales_employees'));
        if (!snap.empty) {
          const items = snap.docs
            .map((d) => normalizeEmployee(d.data() as SalesEmployee))
            .filter((e) => !isDeleted(e));
          saveToStorage(SALES_LS_KEYS.EMPLOYEES, items);
          return items;
        } else {
          saveToStorage(SALES_LS_KEYS.EMPLOYEES, []);
          return [];
        }
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'sales_employees');
      }
      console.warn('Firestore fetch employees failed, fallback to local storage:', e);
    }
    const local = getFromStorage<SalesEmployee[]>(SALES_LS_KEYS.EMPLOYEES, []);
    return local.map(normalizeEmployee).filter((e) => !isDeleted(e));
  }

  private static async resolveScopeContext(): Promise<{
    teams: TeamDefinition[];
    profiles: ProfileDefinitionConfig[];
  }> {
    try {
      const { DataService } = await import('./dataService');
      const [appSettings, users] = await Promise.all([
        DataService.getSettings(),
        DataService.getUsers(),
      ]);
      const teams = resolveTeamsList(appSettings.teams, users);
      const profiles = resolveProfilesList(appSettings.profiles, teams, users);
      return { teams, profiles };
    } catch {
      return { teams: [], profiles: [] };
    }
  }

  static async saveEmployee(
    employee: SalesEmployee,
    actor?: { id: string; uid?: string; userId?: string; name: string; role: string; email?: string }
  ): Promise<SalesEmployee> {
    const all = await this.getEmployees();
    const idx = all.findIndex((e) => e.id === employee.id);

    let auditActor = actor;
    if (actor && actor.id !== 'system_sync') {
      const [{ user: authActor, roles }, { teams, profiles }] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      auditActor = {
        id: authActor.uid,
        uid: authActor.uid,
        userId: authActor.userId,
        name: authActor.name,
        role: authActor.role,
        email: authActor.email,
      };
      const isSuper = isUserSuperAdmin(authActor);
      const action = idx >= 0 ? 'edit' : 'create';
      const hasPerm = isSuper || PermissionService.checkUserPermission(authActor, 'sales.members', action, roles);
      if (!hasPerm) {
        throw new Error(`403 Forbidden: You do not have permission to ${action} sales members.`);
      }
      if (!isSuper) {
        if (idx >= 0) {
          const existingEmp = all[idx];
          const existingInScope = PermissionService.canAccessTargetEntity(
            authActor,
            {
              team: existingEmp.department,
              department: existingEmp.department,
              profileCode: existingEmp.profileCode,
              assignedProfiles: existingEmp.assignedProfiles,
            },
            roles,
            teams,
            profiles
          );
          if (!existingInScope) {
            throw new Error('403 Forbidden: You cannot edit a sales member outside your assigned scope.');
          }
        }
        const targetInScope = PermissionService.canAccessTargetEntity(
          authActor,
          {
            team: employee.department,
            department: employee.department,
            profileCode: employee.profileCode,
            assignedProfiles: employee.assignedProfiles,
          },
          roles,
          teams,
          profiles
        );
        if (!targetInScope) {
          throw new Error('403 Forbidden: You cannot assign a sales member to a team or profile outside your scope.');
        }
      }
    }

    const assigned =
      employee.assignedProfiles && employee.assignedProfiles.length > 0
        ? employee.assignedProfiles
        : employee.profileCode
        ? [employee.profileCode]
        : [];

    const employeeWithTimestamp: SalesEmployee = {
      ...employee,
      assignedProfiles: assigned,
      profileCode: assigned[0] || employee.profileCode || '',
      updatedAt: new Date().toISOString(),
    };

    let updated: SalesEmployee[];
    if (idx >= 0) {
      updated = [...all];
      updated[idx] = employeeWithTimestamp;
    } else {
      updated = [employeeWithTimestamp, ...all];
    }

    saveToStorage(SALES_LS_KEYS.EMPLOYEES, updated);

    if (db) {
      try {
        await setDoc(doc(db, 'sales_employees', employee.id), sanitizeForFirestore(employeeWithTimestamp));
      } catch (e) {
        console.warn('Firestore save employee failed:', e);
      }
    }

    if (auditActor && auditActor.id !== 'system_sync') {
      this.logAudit({
        userId: auditActor.id,
        userName: auditActor.name,
        userRole: auditActor.role,
        action: idx >= 0 ? 'UPDATE_SALES_EMPLOYEE' : 'CREATE_SALES_EMPLOYEE',
        entityType: 'employee',
        entityId: employee.id,
        details: `${auditActor.name} ${idx >= 0 ? 'updated' : 'created'} Sales member ${employee.name} with profiles: ${assigned.join(', ')}`,
        newValue: employeeWithTimestamp,
      });
    }

    return employeeWithTimestamp;
  }

  static async deleteEmployee(
    empId: string,
    actor?: { id: string; uid?: string; userId?: string; name: string; role: string; email?: string }
  ): Promise<void> {
    const cleanId = (empId || '').trim();
    if (!cleanId) return;
    const cleanIdLower = cleanId.toLowerCase();

    // 1. Collect all identifiers from live + cached employees
    const liveEmployees = await this.getEmployees();
    const cachedEmployees = getFromStorage<SalesEmployee[]>(SALES_LS_KEYS.EMPLOYEES, []);
    const all = liveEmployees.length > 0 ? liveEmployees : cachedEmployees;
    const targetEmp = all.find(
      (e) =>
        (e.id && e.id.toLowerCase() === cleanIdLower) ||
        (e.userId && e.userId.toLowerCase() === cleanIdLower) ||
        (e.email && e.email.toLowerCase() === cleanIdLower) ||
        (e.name && e.name.toLowerCase() === cleanIdLower)
    );

    let auditActor = actor;
    if (actor && actor.id !== 'system_sync') {
      const [{ user: authActor, roles }, { teams, profiles }] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      auditActor = {
        id: authActor.uid,
        uid: authActor.uid,
        userId: authActor.userId,
        name: authActor.name,
        role: authActor.role,
        email: authActor.email,
      };
      const isSuper = isUserSuperAdmin(authActor);
      const hasPerm = isSuper || PermissionService.checkUserPermission(authActor, 'sales.members', 'delete', roles);
      if (!hasPerm) {
        throw new Error('403 Forbidden: You do not have permission to delete sales members.');
      }
      if (!isSuper) {
        if (!targetEmp) {
          throw new Error('403 Forbidden: Sales member not found or outside your assigned scope.');
        }
        const inScope = PermissionService.canAccessTargetEntity(
          authActor,
          {
            team: targetEmp.department,
            department: targetEmp.department,
            profileCode: targetEmp.profileCode,
            assignedProfiles: targetEmp.assignedProfiles,
          },
          roles,
          teams,
          profiles
        );
        if (!inScope) {
          throw new Error('403 Forbidden: You cannot delete a sales member outside your assigned scope.');
        }
      }
    }

    // 2. Add to tombstone deleted list
    const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []);
    const addTombstone = (val?: string) => {
      if (!val) return;
      const v = val.trim();
      if (v && !deleted.includes(v)) deleted.push(v);
      const vl = v.toLowerCase();
      if (vl && !deleted.includes(vl)) deleted.push(vl);
    };

    addTombstone(cleanId);
    if (targetEmp) {
      addTombstone(targetEmp.id);
      addTombstone(targetEmp.userId);
      addTombstone(targetEmp.email);
      addTombstone(targetEmp.name);
    }
    saveToStorage(SALES_LS_KEYS.DELETED_EMPLOYEES, deleted);

    // 3. Filter employees from local storage
    const deletedLower = deleted.map((d) => (d || '').toLowerCase());
    const filteredEmployees = all.filter((e) => {
      if (!e) return false;
      const id = (e.id || '').toLowerCase();
      const uid = (e.userId || '').toLowerCase();
      const email = (e.email || '').toLowerCase();
      const name = (e.name || '').toLowerCase();
      return (
        !deletedLower.includes(id) &&
        (!uid || !deletedLower.includes(uid)) &&
        (!email || !deletedLower.includes(email)) &&
        (!name || !deletedLower.includes(name))
      );
    });
    saveToStorage(SALES_LS_KEYS.EMPLOYEES, filteredEmployees);

    // 4. Remove all associated performance records
    const allRecords = getFromStorage<SalesPerformanceRecord[]>(SALES_LS_KEYS.RECORDS, []);
    const deletedRecIds = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_RECORDS, []);

    const remainingRecords = allRecords.filter((r) => {
      if (!r) return false;
      const empIdentifier = (r.employeeId || '').toLowerCase();
      const empName = (r.employeeName || '').toLowerCase();
      const isMatched =
        deletedLower.includes(empIdentifier) ||
        deletedLower.includes(empName) ||
        empIdentifier === cleanIdLower ||
        (targetEmp && (empIdentifier === targetEmp.id.toLowerCase() || empName === targetEmp.name.toLowerCase()));
      if (isMatched) {
        if (!deletedRecIds.includes(r.id)) deletedRecIds.push(r.id);
        return false;
      }
      return true;
    });
    saveToStorage(SALES_LS_KEYS.RECORDS, remainingRecords);
    saveToStorage(SALES_LS_KEYS.DELETED_RECORDS, deletedRecIds);

    // 5. Clean up from Firestore
    if (db) {
      try {
        await deleteDoc(doc(db, 'sales_employees', cleanId)).catch(() => {});
        if (targetEmp && targetEmp.id && targetEmp.id !== cleanId) {
          await deleteDoc(doc(db, 'sales_employees', targetEmp.id)).catch(() => {});
        }

        const empSnap = await getDocs(collection(db, 'sales_employees'));
        for (const docSnap of empSnap.docs) {
          const d = docSnap.data() as SalesEmployee;
          const docIdLower = docSnap.id.toLowerCase();
          const dIdLower = (d.id || '').toLowerCase();
          const dUidLower = (d.userId || '').toLowerCase();
          const dEmailLower = (d.email || '').toLowerCase();
          const dNameLower = (d.name || '').toLowerCase();

          if (
            deletedLower.includes(docIdLower) ||
            deletedLower.includes(dIdLower) ||
            (dUidLower && deletedLower.includes(dUidLower)) ||
            (dEmailLower && deletedLower.includes(dEmailLower)) ||
            (dNameLower && deletedLower.includes(dNameLower))
          ) {
            await deleteDoc(docSnap.ref).catch(() => {});
          }
        }

        const recSnap = await getDocs(collection(db, 'sales_records'));
        for (const rDoc of recSnap.docs) {
          const rData = rDoc.data() as SalesPerformanceRecord;
          const rEmpIdLower = (rData.employeeId || '').toLowerCase();
          const rEmpNameLower = (rData.employeeName || '').toLowerCase();
          if (
            deletedLower.includes(rEmpIdLower) ||
            deletedLower.includes(rEmpNameLower) ||
            rEmpIdLower === cleanIdLower ||
            deletedRecIds.includes(rDoc.id)
          ) {
            await deleteDoc(rDoc.ref).catch(() => {});
          }
        }

        await setDoc(
          doc(db, 'sales_settings', 'deleted_metadata'),
          {
            deletedEmployeeIds: deleted,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ).catch(() => {});
      } catch (e) {
        console.warn('Firestore delete sales employee/records warning:', e);
      }
    }

    if (auditActor && auditActor.id !== 'system_sync') {
      this.logAudit({
        userId: auditActor.id,
        userName: auditActor.name,
        userRole: auditActor.role,
        action: 'DELETE_SALES_EMPLOYEE',
        entityType: 'employee',
        entityId: cleanId,
        details: `${auditActor.name} permanently deleted Sales member (${targetEmp?.name || cleanId}) and purged records.`,
      });
    }
  }

  /**
   * Sync a UserProfile into Sales Employees roster dynamically using configured Teams & Profiles
   */
  static async syncUserToSales(user: {
    uid: string;
    userId: string;
    name: string;
    email: string;
    avatarUrl?: string;
    department?: string;
    team?: string;
    teamId?: string;
    profileCode?: string;
    assignedProfiles?: string[];
    salesDepartment?: string;
    salesProfileCode?: SalesProfileCode;
    salesAssignedProfiles?: SalesProfileCode[];
    moduleAssignment?: 'pm' | 'sales' | 'both';
    status?: string;
    joiningDate?: string;
  }): Promise<SalesEmployee> {
    const { teams, profiles } = await this.resolveScopeContext();

    const rawProfiles =
      user.salesAssignedProfiles && user.salesAssignedProfiles.length > 0
        ? user.salesAssignedProfiles
        : user.salesProfileCode
        ? [user.salesProfileCode]
        : user.assignedProfiles && user.assignedProfiles.length > 0
        ? user.assignedProfiles
        : user.profileCode
        ? [user.profileCode]
        : [];

    const primaryProfileCode = (rawProfiles[0] || '').toUpperCase();
    const matchedProfile = profiles.find((p) => p.code.toUpperCase() === primaryProfileCode);

    const rawTeamCandidate = user.salesDepartment || user.teamId || user.team || user.department || matchedProfile?.teamId || '';
    const matchedTeam = teams.find(
      (t) =>
        t.id.toLowerCase() === rawTeamCandidate.trim().toLowerCase() ||
        t.code.toLowerCase() === rawTeamCandidate.trim().toLowerCase() ||
        t.name.toLowerCase() === rawTeamCandidate.trim().toLowerCase()
    );
    const resolvedDept: SalesDepartment =
      matchedTeam?.code || user.salesDepartment || user.team || matchedProfile?.teamName || '';

    // Unmark from deleted if re-assigning
    const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []);
    const cleanId = (user.uid || user.userId).trim();
    const updatedDeleted = deleted.filter(
      (d) =>
        d.toLowerCase() !== cleanId.toLowerCase() &&
        d.toLowerCase() !== user.userId.toLowerCase() &&
        d.toLowerCase() !== user.name.toLowerCase()
    );
    saveToStorage(SALES_LS_KEYS.DELETED_EMPLOYEES, updatedDeleted);

    const empId = user.uid.startsWith('sales_emp_') ? user.uid : `sales_emp_${user.userId.replace(/[^a-z0-9]/gi, '_')}`;

    const emp: SalesEmployee = {
      id: empId,
      userId: user.userId,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      department: resolvedDept,
      profileCode: primaryProfileCode,
      assignedProfiles: rawProfiles,
      moduleAssignment: user.moduleAssignment || 'both',
      joiningDate: user.joiningDate || new Date().toISOString().split('T')[0],
      status: user.status === 'disabled' ? 'inactive' : 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const systemActor = {
      id: 'system_sync',
      name: 'System Sync',
      role: 'super_admin',
    };
    return await this.saveEmployee(emp, systemActor);
  }

  static async unassignUserFromSales(userIdOrEmpId: string): Promise<void> {
    const systemActor = {
      id: 'system_sync',
      name: 'System Sync',
      role: 'super_admin',
    };
    await this.deleteEmployee(userIdOrEmpId, systemActor);
  }

  // --- RECORDS CRUD (WEEKLY PERFORMANCE) ---
  static async getRecords(): Promise<SalesPerformanceRecord[]> {
    const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_RECORDS, []);
    const deletedLower = deleted.map((d) => (d || '').trim().toLowerCase());
    const deletedEmp = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []).map((d) => (d || '').toLowerCase());

    const isRecordDeleted = (r: SalesPerformanceRecord) => {
      if (!r) return true;
      const recIdLower = (r.id || '').trim().toLowerCase();
      if (!recIdLower || deletedLower.includes(recIdLower)) return true;
      const empId = (r.employeeId || '').toLowerCase();
      const empName = (r.employeeName || '').toLowerCase();
      return deletedEmp.includes(empId) || deletedEmp.includes(empName);
    };

    try {
      if (db && auth.currentUser) {
        const snap = await getDocs(collection(db, 'sales_records'));
        if (!snap.empty) {
          const firestoreItems = snap.docs
            .map((d) => {
              const data = d.data() as SalesPerformanceRecord;
              return {
                ...data,
                id: data.id || d.id,
              };
            })
            .filter((r) => !isRecordDeleted(r));

          saveToStorage(SALES_LS_KEYS.RECORDS, firestoreItems);
          return firestoreItems;
        } else {
          saveToStorage(SALES_LS_KEYS.RECORDS, []);
          return [];
        }
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'sales_records');
      }
      console.warn('Firestore fetch records failed, fallback to local storage:', e);
    }
    const local = getFromStorage<SalesPerformanceRecord[]>(SALES_LS_KEYS.RECORDS, []);
    return local.filter((r) => !isRecordDeleted(r));
  }

  /**
   * Save Weekly Performance Record with Unique Constraint:
   * (Employee + Profile + Week + Month + Year) is unique.
   * Enforces backend-level authorization for own-data-only.
   */
  static async saveRecord(
    record: SalesPerformanceRecord,
    actor?: { id: string; uid?: string; name: string; role: string; userId?: string; email?: string },
    options?: { applyLatestNegativeRules?: boolean }
  ): Promise<SalesPerformanceRecord> {
    const [all, employees, salesSettings] = await Promise.all([
      this.getRecords(),
      this.getEmployees(),
      this.getSettings(),
    ]);

    let authActor: UserProfile | undefined;
    let resolvedRoles: AppRole[] | undefined;
    let resolvedTeams: TeamDefinition[] = [];
    let resolvedProfiles: ProfileDefinitionConfig[] = [];

    if (actor) {
      const [resolvedAuth, scopeCtx] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      authActor = resolvedAuth.user;
      resolvedRoles = resolvedAuth.roles;
      resolvedTeams = scopeCtx.teams;
      resolvedProfiles = scopeCtx.profiles;

      const isSuper = isUserSuperAdmin(authActor);
      const canManageOthers =
        isSuper ||
        PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'edit', resolvedRoles) ||
        PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'create', resolvedRoles);
      const accessCheck = validateRecordAccess(
        authActor,
        record.employeeId,
        record.profileCode,
        employees,
        canManageOthers,
        resolvedRoles,
        resolvedTeams,
        resolvedProfiles
      );
      if (!accessCheck.allowed) {
        throw new Error(accessCheck.message || '403 Forbidden: Access Denied.');
      }

      const existingById = all.find((r) => r.id === record.id);
      if (existingById && !isSuper) {
        if (
          !canUserManageRecord(
            existingById,
            authActor,
            employees,
            canManageOthers,
            resolvedRoles,
            resolvedTeams,
            resolvedProfiles
          )
        ) {
          throw new Error('403 Forbidden: You cannot overwrite another member\'s performance record.');
        }
      }
    }

    // Unique match key:
    // If daily: employeeId + profileCode + entryDate
    // If weekly: employeeId + profileCode + week + month + year
    const isDaily = record.entryType === 'daily' || Boolean(record.entryDate);
    const idx = all.findIndex((r) => {
      if (r.id === record.id) return true;
      if (isDaily) {
        return (
          r.entryType === 'daily' &&
          r.employeeId === record.employeeId &&
          r.profileCode === record.profileCode &&
          r.entryDate === record.entryDate
        );
      } else {
        return (
          r.entryType !== 'daily' &&
          r.employeeId === record.employeeId &&
          r.profileCode === record.profileCode &&
          r.week === record.week &&
          r.month === record.month &&
          Number(r.year) === Number(record.year)
        );
      }
    });

    const existingRec = idx >= 0 ? all[idx] : undefined;
    const isSuperActor = authActor ? isUserSuperAdmin(authActor) : false;
    const applyLatestRules = Boolean(options?.applyLatestNegativeRules && isSuperActor);

    if (idx >= 0 && authActor && !isSuperActor) {
      const canManageOthers =
        PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'edit', resolvedRoles);
      if (
        !canUserManageRecord(
          all[idx],
          authActor,
          employees,
          canManageOthers,
          resolvedRoles,
          resolvedTeams,
          resolvedProfiles
        )
      ) {
        throw new Error('403 Forbidden: You cannot overwrite another member\'s performance record.');
      }
    }

    // Load KPIs to authoritatively compute or preserve negative KPI snapshot rules
    let allKpis = DEFAULT_NEGATIVE_KPIS;
    try {
      const { DataService } = await import('./dataService');
      allKpis = await DataService.getKPIs();
    } catch {
      allKpis = DEFAULT_NEGATIVE_KPIS;
    }

    const currentNegKpis = getNegativeKPIsForUser(
      allKpis,
      {
        team: record.department,
        department: record.department,
        profileCode: record.profileCode,
      },
      resolvedTeams
    );
    const hasFrozenSnapshot = Boolean(existingRec && Array.isArray(existingRec.negativeKpiSnapshot));
    const isLegacyPreNegative = Boolean(
      existingRec &&
        existingRec.negativeKpiSnapshot === undefined &&
        existingRec.totalPenalty === undefined &&
        !existingRec.negativeMetrics
    );
    const cleanIncomingNegMetrics: Record<string, number> = {};
    if (record.negativeMetrics) {
      Object.entries(record.negativeMetrics).forEach(([k, v]) => {
        cleanIncomingNegMetrics[k] = sanitizeSalesNumber(v);
      });
    }
    const hasExplicitPositiveNegInput = Object.values(cleanIncomingNegMetrics).some((v) => v > 0);

    let effectiveNegKpis = [] as typeof currentNegKpis;
    if (!existingRec || applyLatestRules) {
      effectiveNegKpis = currentNegKpis;
    } else if (hasFrozenSnapshot) {
      effectiveNegKpis = snapshotToKPIConfigs(existingRec!.negativeKpiSnapshot!, allKpis);
    } else if (!isLegacyPreNegative || hasExplicitPositiveNegInput) {
      effectiveNegKpis = currentNegKpis;
    }

    const positiveScore = sanitizeSalesNumber(record.positivePerformanceScore ?? record.totalPerformanceScore);
    let recToSave: SalesPerformanceRecord = {
      ...record,
      id: existingRec ? existingRec.id : record.id,
      entryType: isDaily ? 'daily' : 'weekly',
      positivePerformanceScore: positiveScore,
      updatedAt: new Date().toISOString(),
    };

    if (effectiveNegKpis.length > 0 || hasFrozenSnapshot || applyLatestRules) {
      const mergedNegMetrics: Record<string, number> = {};
      for (const nkpi of effectiveNegKpis) {
        const val =
          cleanIncomingNegMetrics[nkpi.key] ??
          cleanIncomingNegMetrics[nkpi.id] ??
          existingRec?.negativeMetrics?.[nkpi.key] ??
          existingRec?.negativeMetrics?.[nkpi.id] ??
          0;
        mergedNegMetrics[nkpi.key] = sanitizeSalesNumber(val);
      }
      const negBuilt = buildNegativeKpiSnapshot(mergedNegMetrics, effectiveNegKpis, positiveScore);
      const finalScore = Math.max(
        0,
        Math.min(positiveScore, Number((positiveScore - negBuilt.totalPenalty).toFixed(2)))
      );
      const profileConfig = getProfileSettings(salesSettings, recToSave.profileCode);
      const rewardInfo = calculateReward(finalScore, profileConfig);

      recToSave = {
        ...recToSave,
        negativeMetrics: mergedNegMetrics,
        negativeKpiSnapshot: negBuilt.snapshot,
        cancellationPenalty: negBuilt.cancellationPenalty,
        reviewPenalty: negBuilt.reviewPenalty,
        otherPenalty: negBuilt.otherPenalty,
        totalPenalty: negBuilt.totalPenalty,
        totalPerformanceScore: finalScore,
        rewardEligibility: rewardInfo.rewardEligibility,
        ineligibilityReason: rewardInfo.ineligibilityReason || '',
        rewardLevel: rewardInfo.rewardLevel || 'None',
        rewardAmount: rewardInfo.rewardAmount || 0,
      };
    }

    let updated: SalesPerformanceRecord[];
    if (idx >= 0) {
      updated = [...all];
      updated[idx] = recToSave;
    } else {
      updated = [recToSave, ...all];
    }

    saveToStorage(SALES_LS_KEYS.RECORDS, updated);

    if (db) {
      try {
        const sanitized = sanitizeForFirestore(recToSave);
        await setDoc(doc(db, 'sales_records', recToSave.id), sanitized);
      } catch (e) {
        console.warn('Firestore save record failed:', e);
      }
    }

    if (authActor || actor) {
      const logUser = authActor
        ? { id: authActor.uid, name: authActor.name, role: authActor.role }
        : actor!;
      const periodLabel = isDaily
        ? `Daily (${recToSave.entryDate})`
        : `Weekly (${recToSave.week}, ${recToSave.month} ${recToSave.year})`;
      this.logAudit({
        userId: logUser.id,
        userName: logUser.name,
        userRole: logUser.role,
        action: idx >= 0 ? 'UPDATE_PERFORMANCE_RECORD' : 'CREATE_PERFORMANCE_RECORD',
        actionCategory: 'performance',
        entityType: 'record',
        recordType: isDaily ? 'Performance Record (Daily)' : 'Performance Record (Weekly)',
        entityId: recToSave.id,
        details: `${logUser.name} ${idx >= 0 ? 'updated' : 'entered'} ${recToSave.profileCode} ${periodLabel} performance for ${recToSave.employeeName} (Reachouts: ${recToSave.reachouts}, Conversions: ${recToSave.conversions}, Follow-ups: ${recToSave.followups}, Order Value: ₹${recToSave.orderValue}, Score: ${recToSave.totalPerformanceScore}/100)`,
        previousValue: idx >= 0 ? all[idx] : undefined,
        newValue: recToSave,
        status: 'Success',
        source: 'UI',
      });
    }

    return recToSave;
  }

  static async deleteRecord(
    recordId: string,
    actor?: { id: string; uid?: string; name: string; role: string; userId?: string; email?: string }
  ): Promise<void> {
    const cleanId = (recordId || '').trim();
    const cleanIdLower = cleanId.toLowerCase();
    const all = await this.getRecords();
    const targetRec = all.find(
      (r) =>
        (r.id || '').trim().toLowerCase() === cleanIdLower ||
        (r.id || '').trim() === cleanId ||
        r.id === recordId
    );
    const employees = await this.getEmployees();

    let auditActor = actor;
    if (actor) {
      const [{ user: authActor, roles }, { teams, profiles }] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      auditActor = {
        id: authActor.uid,
        uid: authActor.uid,
        userId: authActor.userId,
        name: authActor.name,
        role: authActor.role,
        email: authActor.email,
      };
      const isSuper = isUserSuperAdmin(authActor);
      if (!isSuper) {
        if (!targetRec) {
          throw new Error('403 Forbidden: Record not found or outside your assigned scope.');
        }
        const canManageOthers = PermissionService.checkUserPermission(
          authActor,
          'sales.performance_records',
          'delete',
          roles
        );
        if (!canUserManageRecord(targetRec, authActor, employees, canManageOthers, roles, teams, profiles)) {
          throw new Error('403 Forbidden: You cannot delete another member\'s performance record or records outside your scope.');
        }
      }
    }

    const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_RECORDS, []);
    if (cleanId && !deleted.includes(cleanId)) deleted.push(cleanId);
    if (cleanIdLower && !deleted.includes(cleanIdLower)) deleted.push(cleanIdLower);
    if (recordId && !deleted.includes(recordId)) deleted.push(recordId);
    if (targetRec?.id && !deleted.includes(targetRec.id)) deleted.push(targetRec.id);
    if (targetRec?.id && !deleted.includes(targetRec.id.toLowerCase())) deleted.push(targetRec.id.toLowerCase());
    saveToStorage(SALES_LS_KEYS.DELETED_RECORDS, deleted);

    const currentLocal = getFromStorage<SalesPerformanceRecord[]>(SALES_LS_KEYS.RECORDS, []);
    const filtered = currentLocal.filter((r) => {
      const rIdLower = (r.id || '').trim().toLowerCase();
      return rIdLower !== cleanIdLower && r.id !== cleanId && r.id !== recordId;
    });
    saveToStorage(SALES_LS_KEYS.RECORDS, filtered);

    if (db) {
      try {
        if (cleanId) {
          await deleteDoc(doc(db, 'sales_records', cleanId)).catch(() => {});
        }
        if (recordId && recordId !== cleanId) {
          await deleteDoc(doc(db, 'sales_records', recordId)).catch(() => {});
        }
        const snap = await getDocs(collection(db, 'sales_records'));
        for (const docSnap of snap.docs) {
          const d = docSnap.data() as Partial<SalesPerformanceRecord>;
          const dIdLower = String(d.id || '').trim().toLowerCase();
          const docIdLower = docSnap.id.trim().toLowerCase();
          if (docIdLower === cleanIdLower || dIdLower === cleanIdLower) {
            await deleteDoc(docSnap.ref).catch(() => {});
          }
        }
      } catch (e) {
        console.warn('Firestore delete record failed:', e);
      }
    }

    if (auditActor) {
      const isDaily = targetRec?.entryType === 'daily';
      const periodLabel = isDaily
        ? `Daily (${targetRec?.entryDate})`
        : `Weekly (${targetRec?.week || 'Weekly'}, ${targetRec?.month || ''} ${targetRec?.year || ''})`;
      this.logAudit({
        userId: auditActor.id,
        userName: auditActor.name,
        userRole: auditActor.role,
        action: 'DELETE_PERFORMANCE_RECORD',
        actionCategory: 'performance',
        entityType: 'record',
        recordType: isDaily ? 'Performance Record (Daily)' : 'Performance Record (Weekly)',
        entityId: cleanId,
        details: `${auditActor.name} deleted ${targetRec?.profileCode || ''} performance record for ${targetRec?.employeeName || cleanId} (${periodLabel}).`,
        previousValue: targetRec,
        status: 'Success',
        source: 'UI',
      });
    }
  }

  // --- SETTINGS CRUD ---
  static async getSettings(): Promise<SalesRewardSettings> {
    try {
      if (db && auth.currentUser) {
        const snap = await getDoc(doc(db, 'sales_settings', 'global_config'));
        if (snap.exists()) {
          const data = snap.data() as SalesRewardSettings;
          saveToStorage(SALES_LS_KEYS.SETTINGS, data);
          return data;
        }
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.GET, 'sales_settings/global_config');
      }
      console.warn('Firestore fetch settings failed:', e);
    }
    return getFromStorage<SalesRewardSettings>(SALES_LS_KEYS.SETTINGS, DEFAULT_SALES_SETTINGS);
  }

  static async saveSettings(
    settings: SalesRewardSettings,
    actor?: { id: string; uid?: string; userId?: string; name: string; role: string; email?: string }
  ): Promise<SalesRewardSettings> {
    let auditActor = actor;
    if (actor) {
      const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
      auditActor = {
        id: authActor.uid,
        uid: authActor.uid,
        userId: authActor.userId,
        name: authActor.name,
        role: authActor.role,
        email: authActor.email,
      };
      const isSuper = isUserSuperAdmin(authActor);
      const hasPerm =
        isSuper ||
        PermissionService.checkUserPermission(authActor, 'sales.targets', 'edit', roles) ||
        PermissionService.checkUserPermission(authActor, 'sales.rewards', 'edit', roles);
      if (!hasPerm) {
        throw new Error('403 Forbidden: You do not have permission to update targets, KPIs, and reward settings.');
      }
    }

    const prev = await this.getSettings();
    const toSave: SalesRewardSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    saveToStorage(SALES_LS_KEYS.SETTINGS, toSave);

    if (db) {
      try {
        await setDoc(doc(db, 'sales_settings', 'global_config'), toSave);
      } catch (e) {
        console.warn('Firestore save settings failed:', e);
      }
    }

    if (auditActor) {
      this.logAudit({
        userId: auditActor.id,
        userName: auditActor.name,
        userRole: auditActor.role,
        action: 'UPDATE_SALES_SETTINGS',
        entityType: 'settings',
        entityId: 'global_config',
        details: `${auditActor.name} updated Sales Targets, Scoring Weights, and Reward Slabs.`,
        previousValue: prev,
        newValue: toSave,
      });
    }

    return toSave;
  }

  static async resetSettingsToDefault(
    actor?: { id: string; uid?: string; userId?: string; name: string; role: string; email?: string }
  ): Promise<SalesRewardSettings> {
    if (actor) {
      const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
      const isSuper = isUserSuperAdmin(authActor);
      const hasPerm =
        isSuper ||
        PermissionService.checkUserPermission(authActor, 'sales.targets', 'edit', roles) ||
        PermissionService.checkUserPermission(authActor, 'sales.rewards', 'edit', roles);
      if (!hasPerm) {
        throw new Error('403 Forbidden: You do not have permission to reset sales targets and settings.');
      }
    }
    return this.saveSettings(DEFAULT_SALES_SETTINGS, actor);
  }

  /**
   * Import Performance Records from CSV with Role, Permission & Team/Profile Scope Validation
   */
  static async importSalesCSV(
    csvText: string,
    actor?: { id: string; uid?: string; userId?: string; name: string; role: string; email?: string }
  ): Promise<{ success: boolean; count: number; errors: string[] }> {
    let authActor: UserProfile | undefined;
    let resolvedRoles: AppRole[] | undefined;
    let resolvedTeams: TeamDefinition[] = [];
    let resolvedProfiles: ProfileDefinitionConfig[] = [];

    if (actor) {
      const [resolvedAuth, scopeCtx] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      authActor = resolvedAuth.user;
      resolvedRoles = resolvedAuth.roles;
      resolvedTeams = scopeCtx.teams;
      resolvedProfiles = scopeCtx.profiles;

      const isSuper = isUserSuperAdmin(authActor);
      const hasPerm =
        isSuper ||
        PermissionService.checkUserPermission(authActor, 'sales.import_export', 'import', resolvedRoles) ||
        PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'create', resolvedRoles);
      if (!hasPerm) {
        throw new Error('403 Forbidden: You do not have permission to import sales records via CSV.');
      }
    } else {
      const scopeCtx = await this.resolveScopeContext();
      resolvedTeams = scopeCtx.teams;
      resolvedProfiles = scopeCtx.profiles;
    }

    const employees = await this.getEmployees();
    const settings = await this.getSettings();
    const lines = csvText.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);

    if (lines.length < 2) {
      return { success: false, count: 0, errors: ['CSV content is empty or contains only header.'] };
    }

    const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = lines.slice(1);
    const errors: string[] = [];
    let savedCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const lineNum = i + 2;
      const cols = rows[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 4) {
        errors.push(`Row ${lineNum}: Insufficient columns.`);
        continue;
      }

      const rowObj: Record<string, string> = {};
      header.forEach((h, idx) => {
        rowObj[h] = cols[idx] || '';
      });

      const empName = rowObj['employee'] || rowObj['name'] || rowObj['sales member'] || cols[0];
      const emp = employees.find(
        (e) => e.name.toLowerCase() === empName.toLowerCase() || (e.email && e.email.toLowerCase() === empName.toLowerCase())
      );

      if (!emp) {
        errors.push(`Row ${lineNum}: Member "${empName}" not found in Sales roster.`);
        continue;
      }

      const code = (
        rowObj['profile'] ||
        rowObj['profilecode'] ||
        cols[2] ||
        emp.profileCode ||
        ''
      ).toUpperCase() as SalesProfileCode;
      const currentIST = getCurrentISTMonthAndYear();
      const month = rowObj['month'] || cols[3] || currentIST.month;
      const year = Number(rowObj['year']) || currentIST.year;
      const week = rowObj['week'] || 'Week 1';
      const reachouts = sanitizeSalesNumber(Number(rowObj['total reachout'] || rowObj['reachout'] || rowObj['reachouts'] || cols[4] || 0));
      const conversions = sanitizeSalesNumber(Number(rowObj['order convert'] || rowObj['conversions'] || rowObj['orders'] || cols[5] || 0));
      const followups = sanitizeSalesNumber(Number(rowObj['follow-up sent'] || rowObj['followup sent'] || rowObj['followups'] || cols[7] || 0));
      const orderValue = sanitizeSalesNumber(Number(rowObj['order value'] || rowObj['ordervalue'] || rowObj['value'] || 0));

      const matchedProfile = resolvedProfiles.find((p) => p.code.toUpperCase() === code);
      const matchedTeam = resolvedTeams.find(
        (t) =>
          (emp.department && (t.code.toLowerCase() === emp.department.toLowerCase() || t.id.toLowerCase() === emp.department.toLowerCase())) ||
          (matchedProfile && t.id.toLowerCase() === matchedProfile.teamId.toLowerCase())
      );
      const resolvedDepartment =
        rowObj['department'] ||
        rowObj['team'] ||
        emp.department ||
        matchedTeam?.code ||
        matchedProfile?.teamName ||
        '';

      if (authActor) {
        const isSuper = isUserSuperAdmin(authActor);
        const canManageOthers =
          isSuper ||
          PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'create', resolvedRoles) ||
          PermissionService.checkUserPermission(authActor, 'sales.performance_records', 'edit', resolvedRoles);
        const rowAccess = validateRecordAccess(
          authActor,
          emp.id,
          code,
          employees,
          canManageOthers,
          resolvedRoles,
          resolvedTeams,
          resolvedProfiles
        );
        if (!rowAccess.allowed) {
          errors.push(`Row ${lineNum}: ${rowAccess.message || '403 Forbidden - outside your assigned scope.'}`);
          continue;
        }
      }

      const recordToCompute: SalesPerformanceRecord = {
        id: `sales_rec_${emp.id}_${code}_${week.replace(' ', '_')}_${month}_${year}`,
        employeeId: emp.id,
        employeeName: emp.name,
        department: resolvedDepartment,
        profileCode: code,
        week,
        month,
        year,
        monthYearKey: `${month} ${year}`,
        reachouts,
        conversions,
        followups,
        orderValue,
        conversionRate: 0,
        reachoutScore: 0,
        conversionScore: 0,
        followupScore: 0,
        orderValueScore: 0,
        totalPerformanceScore: 0,
        rewardEligibility: 'Not Eligible',
        rewardLevel: 'Standard',
        rewardAmount: 0,
        submittedBy: authActor?.name || actor?.name || 'Admin Import',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const computed = computeCompleteSalesRecord(recordToCompute, settings);
      await this.saveRecord(computed, actor);
      savedCount++;
    }

    if (authActor || actor) {
      const logUser = authActor
        ? { id: authActor.uid, name: authActor.name, role: authActor.role }
        : actor!;
      this.logAudit({
        userId: logUser.id,
        userName: logUser.name,
        userRole: logUser.role,
        action: 'IMPORT_SALES_RECORDS',
        entityType: 'record',
        entityId: 'csv_bulk_import',
        details: `${logUser.name} imported ${savedCount} performance records via CSV.`,
      });
    }

    return {
      success: savedCount > 0,
      count: savedCount,
      errors,
    };
  }

  // --- AUDIT LOGS ---
  static async getAuditLogs(actor?: { id?: string; uid?: string; userId?: string; role?: string; email?: string }): Promise<SalesAuditLog[]> {
    // Backend security check: Only authorized roles can view Audit Logs
    let authActor: UserProfile | undefined;
    let resolvedRoles: AppRole[] | undefined;
    let resolvedTeams: TeamDefinition[] = [];
    let resolvedProfiles: ProfileDefinitionConfig[] = [];

    if (actor) {
      const [resolvedAuth, scopeCtx] = await Promise.all([
        PermissionService.resolveAuthoritativeActor(actor),
        this.resolveScopeContext(),
      ]);
      authActor = resolvedAuth.user;
      resolvedRoles = resolvedAuth.roles;
      resolvedTeams = scopeCtx.teams;
      resolvedProfiles = scopeCtx.profiles;

      const isSuper = isUserSuperAdmin(authActor);
      const hasPerm =
        isSuper ||
        PermissionService.checkUserPermission(authActor, 'sales.audit_logs', 'view', resolvedRoles) ||
        PermissionService.checkUserPermission(authActor, 'sales.audit', 'view', resolvedRoles);
      if (!hasPerm) {
        throw new Error('403 Forbidden: You do not have permission to access Audit Logs.');
      }
    }

    let logs: SalesAuditLog[] = [];
    try {
      if (db && auth.currentUser) {
        const snap = await getDocs(collection(db, 'sales_audit_logs'));
        if (!snap.empty) {
          logs = snap.docs.map((d) => d.data() as SalesAuditLog);
          logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
          saveToStorage(SALES_LS_KEYS.AUDIT_LOGS, logs);
        } else {
          saveToStorage(SALES_LS_KEYS.AUDIT_LOGS, []);
          return [];
        }
      } else {
        logs = getFromStorage<SalesAuditLog[]>(SALES_LS_KEYS.AUDIT_LOGS, []);
        logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      }
    } catch (e) {
      if (isFirestorePermissionError(e)) {
        handleFirestoreError(e, OperationType.LIST, 'sales_audit_logs');
      }
      console.warn('Firestore fetch audit logs failed, fallback to local storage:', e);
      logs = getFromStorage<SalesAuditLog[]>(SALES_LS_KEYS.AUDIT_LOGS, []);
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }

    if (authActor && !isUserSuperAdmin(authActor)) {
      const scope = PermissionService.resolveUserDataScope(authActor, resolvedRoles, resolvedTeams, resolvedProfiles);
      if (!scope.isUnrestricted) {
        if (scope.isInactiveRole) return [];
        const employees = await this.getEmployees();
        const scopedEmps = PermissionService.filterSalesEmployeesByScope(
          authActor,
          employees,
          resolvedRoles,
          resolvedTeams,
          resolvedProfiles
        );
        const allowedEmpIds = new Set(scopedEmps.flatMap((e) => [e.id, e.userId || '']).filter(Boolean));
        logs = logs.filter((log) => {
          if (log.userId === authActor!.uid || log.userId === authActor!.userId) return true;
          if (log.entityType === 'employee' && allowedEmpIds.has(log.entityId)) return true;
          if (log.newValue && (log.newValue.department || log.newValue.profileCode)) {
            return PermissionService.matchesEntityScope(
              scope,
              { team: log.newValue.department, department: log.newValue.department, profileCode: log.newValue.profileCode },
              resolvedTeams,
              resolvedProfiles
            );
          }
          return false;
        });
      }
    }

    return logs;
  }

  static async logAudit(entry: Omit<SalesAuditLog, 'id' | 'timestamp'>): Promise<void> {
    const newLog: SalesAuditLog = {
      ...entry,
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      module: entry.module || 'Sales',
      ipAddress: entry.ipAddress || '127.0.0.1 (Web UI)',
      source: entry.source || 'UI',
      status: entry.status || 'Success',
    };

    const existing = getFromStorage<SalesAuditLog[]>(SALES_LS_KEYS.AUDIT_LOGS, []);
    const updated = [newLog, ...existing].slice(0, 1000); // Keep latest 1000
    saveToStorage(SALES_LS_KEYS.AUDIT_LOGS, updated);

    if (db) {
      try {
        await setDoc(doc(db, 'sales_audit_logs', newLog.id), newLog);
      } catch (e) {
        console.warn('Firestore audit log failed:', e);
      }
    }
  }

  static async logExportAction(
    format: string,
    details: string,
    actor: { id: string; name: string; role: string }
  ): Promise<void> {
    await this.logAudit({
      userId: actor.id,
      userName: actor.name,
      userRole: actor.role,
      action: 'EXPORT_SALES_DATA',
      actionCategory: 'import_export',
      entityType: 'import_export',
      recordType: `Export (${format})`,
      entityId: `export_${Date.now()}`,
      details: `${actor.name} exported Sales data: ${details}`,
      status: 'Success',
      source: 'UI',
    });
  }

  // --- SECURITY VALIDATION ---
  /**
   * Validate if a user can record/edit performance for a specific profile and employee
   */
  static validatePerformancePermission(
    currentUser: { uid?: string; userId?: string; email?: string; name?: string; role?: string } | null | undefined,
    targetEmployeeId: string,
    profileCode: SalesProfileCode,
    employees: SalesEmployee[],
    roles?: AppRole[],
    teams: TeamDefinition[] = [],
    profiles: ProfileDefinitionConfig[] = []
  ): { allowed: boolean; message?: string } {
    return validateRecordAccess(currentUser, targetEmployeeId, profileCode, employees, undefined, roles, teams, profiles);
  }

  // --- SUBSCRIPTIONS ---
  static subscribeToEmployees(callback: (employees: SalesEmployee[]) => void): Unsubscribe {
    if (!db || !auth.currentUser) {
      callback(getFromStorage<SalesEmployee[]>(SALES_LS_KEYS.EMPLOYEES, []));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'sales_employees'),
        (snap) => {
          const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []).map((d) => (d || '').toLowerCase());
          const items = snap.docs
            .map((d) => {
              const data = d.data() as SalesEmployee;
              const assigned =
                data.assignedProfiles && data.assignedProfiles.length > 0
                  ? data.assignedProfiles
                  : data.profileCode
                  ? [data.profileCode]
                  : [];
              return {
                ...data,
                assignedProfiles: assigned,
                profileCode: assigned[0] || data.profileCode || '',
              };
            })
            .filter((e) => {
              if (!e) return false;
              const id = (e.id || '').toLowerCase();
              const uid = (e.userId || '').toLowerCase();
              const email = (e.email || '').toLowerCase();
              const name = (e.name || '').toLowerCase();
              return (
                !deleted.includes(id) &&
                (!uid || !deleted.includes(uid)) &&
                (!email || !deleted.includes(email)) &&
                (!name || !deleted.includes(name))
              );
            });
          saveToStorage(SALES_LS_KEYS.EMPLOYEES, items);
          callback(items);
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'sales_employees');
          }
          console.warn('Real-time sales employees subscription warning:', error);
          const cached = getFromStorage<SalesEmployee[]>(SALES_LS_KEYS.EMPLOYEES, []);
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Subscription error for sales employees:', e);
      return () => {};
    }
  }

  static subscribeToRecords(callback: (records: SalesPerformanceRecord[]) => void): Unsubscribe {
    if (!db || !auth.currentUser) {
      callback(getFromStorage<SalesPerformanceRecord[]>(SALES_LS_KEYS.RECORDS, []));
      return () => {};
    }
    try {
      return onSnapshot(
        collection(db, 'sales_records'),
        (snap) => {
          const deleted = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_RECORDS, []);
          const deletedLower = deleted.map((d) => (d || '').trim().toLowerCase());
          const deletedEmp = getFromStorage<string[]>(SALES_LS_KEYS.DELETED_EMPLOYEES, []).map((d) => (d || '').toLowerCase());
          const items = snap.docs
            .map((d) => {
              const data = d.data() as SalesPerformanceRecord;
              return {
                ...data,
                id: data.id || d.id,
              };
            })
            .filter((r) => {
              if (!r) return false;
              const recIdLower = (r.id || '').trim().toLowerCase();
              if (!recIdLower || deletedLower.includes(recIdLower)) return false;
              const empId = (r.employeeId || '').toLowerCase();
              const empName = (r.employeeName || '').toLowerCase();
              return !deletedEmp.includes(empId) && !deletedEmp.includes(empName);
            });
          saveToStorage(SALES_LS_KEYS.RECORDS, items);
          callback(items);
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.LIST, 'sales_records');
          }
          console.warn('Real-time sales records subscription warning:', error);
          const cached = getFromStorage<SalesPerformanceRecord[]>(SALES_LS_KEYS.RECORDS, []);
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Subscription error for sales records:', e);
      return () => {};
    }
  }

  static subscribeToSettings(callback: (settings: SalesRewardSettings) => void): Unsubscribe {
    if (!db || !auth.currentUser) {
      callback(getFromStorage<SalesRewardSettings>(SALES_LS_KEYS.SETTINGS, DEFAULT_SALES_SETTINGS));
      return () => {};
    }
    try {
      return onSnapshot(
        doc(db, 'sales_settings', 'global_config'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as SalesRewardSettings;
            saveToStorage(SALES_LS_KEYS.SETTINGS, data);
            callback(data);
          }
        },
        (error) => {
          if (isFirestorePermissionError(error)) {
            handleFirestoreError(error, OperationType.GET, 'sales_settings/global_config');
          }
          console.warn('Real-time sales settings subscription warning:', error);
          const cached = getFromStorage<SalesRewardSettings>(SALES_LS_KEYS.SETTINGS, DEFAULT_SALES_SETTINGS);
          callback(cached);
        }
      );
    } catch (e) {
      console.warn('Subscription error for sales settings:', e);
      return () => {};
    }
  }

  /**
   * Authoritative, team-scoped Sales leaderboard query. Rejects unauthorized department requests with 403.
   */
  static async getAuthorizedSalesLeaderboard(
    actor: { uid?: string; userId?: string; email?: string; name?: string; role?: string },
    requestedDepartment: string,
    options: { month?: string; year?: number; week?: string; periodType?: 'weekly' | 'monthly' | 'daily'; date?: string } = {}
  ) {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const { DataService } = await import('./dataService');
    const [globalSettings, users, employees, records, salesSettings] = await Promise.all([
      DataService.getSettings(),
      DataService.getUsers(),
      this.getEmployees(),
      this.getRecords(),
      this.getSettings(),
    ]);

    const teams = resolveTeamsList(globalSettings.teams, users);
    const profiles = resolveProfilesList(globalSettings.profiles, teams, users);

    PermissionService.assertCanViewTeamLeaderboard(
      authActor,
      requestedDepartment,
      roles,
      teams,
      profiles
    );

    const visibleEmployees = PermissionService.filterSalesEmployeesForLeaderboard(
      authActor,
      employees,
      roles,
      teams,
      profiles
    );
    const visibleRecords = PermissionService.filterSalesRecordsForLeaderboard(
      authActor,
      records,
      employees,
      roles,
      teams,
      profiles
    );

    const now = new Date();
    const month = options.month || now.toLocaleString('en-US', { month: 'long' });
    const year = options.year || now.getFullYear();

    return calculateSalesLeaderboard(
      visibleEmployees,
      visibleRecords,
      salesSettings,
      month,
      year,
      options.week || 'all',
      requestedDepartment,
      'all',
      'all',
      '',
      options.periodType || 'monthly',
      options.date,
      'all'
    );
  }

  /**
   * Authoritative, team-scoped Sales employee lookup. Rejects cross-team lookups with 403.
   */
  static async getAuthorizedSalesEmployeeDetails(
    actor: { uid?: string; userId?: string; email?: string; name?: string; role?: string },
    targetEmpId: string
  ): Promise<{ employee: SalesEmployee; records: SalesPerformanceRecord[] }> {
    const { user: authActor, roles } = await PermissionService.resolveAuthoritativeActor(actor);
    const { DataService } = await import('./dataService');
    const [globalSettings, users, employees, records] = await Promise.all([
      DataService.getSettings(),
      DataService.getUsers(),
      this.getEmployees(),
      this.getRecords(),
    ]);

    const teams = resolveTeamsList(globalSettings.teams, users);
    const profiles = resolveProfilesList(globalSettings.profiles, teams, users);

    const emp = employees.find(
      (e) =>
        e.id === targetEmpId ||
        e.userId === targetEmpId ||
        e.email.toLowerCase() === targetEmpId.toLowerCase()
    );
    if (!emp) {
      throw new Error('Sales employee not found.');
    }

    const canView = PermissionService.canViewTargetInLeaderboard(
      authActor,
      {
        team: emp.department,
        department: emp.department,
        profileCode: emp.profileCode,
        assignedProfiles: emp.assignedProfiles,
      },
      roles,
      teams,
      profiles
    );

    if (!canView) {
      throw new Error('403 Forbidden: You do not have permission to view this sales employee.');
    }

    const empRecords = records.filter(
      (r) =>
        r.employeeId === emp.id ||
        (emp.userId && r.employeeId === emp.userId)
    );
    return { employee: emp, records: empRecords };
  }
}
