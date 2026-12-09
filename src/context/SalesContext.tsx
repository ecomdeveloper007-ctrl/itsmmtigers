import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import {
  SalesEmployee,
  SalesPerformanceRecord,
  SalesRewardSettings,
  SalesProfileCode,
  SalesDepartment,
  SalesLeaderboardItem,
  SalesDashboardSummary,
  SalesDepartmentSummary,
  SalesProfileSummary,
  SalesAuditLog,
} from '../types/sales';
import { SalesDataService } from '../services/salesDataService';
import {
  DEFAULT_SALES_SETTINGS,
  calculateSalesLeaderboard,
  calculateSalesDashboardSummary,
  getDepartmentPerformance,
  getProfilePerformance,
  computeCompleteSalesRecord,
} from '../services/salesCalculationService';
import { isUserSuperAdmin, findMatchingSalesEmployee } from '../utils/salesAuthUtils';
import { PermissionService } from '../services/permissionService';
import { auth } from '../firebase';
import { useApp } from './AppContext';
import { useAuth } from './AuthContext';
import { usePermissions } from './PermissionContext';
import {
  getTodayISODate,
  isCurrentISTMonth,
  isFutureISTMonth,
  isRecordFutureForIST,
} from '../utils/monthUtils';

export type SalesTab =
  | 'sales-dashboard'
  | 'sales-my-performance'
  | 'sales-employees'
  | 'sales-performance'
  | 'sales-leaderboard'
  | 'sales-analytics'
  | 'sales-history'
  | 'sales-reports'
  | 'sales-audit'
  | 'sales-settings';

export type ActiveModule = 'pm' | 'sales';

interface SalesContextType {
  activeModule: ActiveModule;
  setActiveModule: (module: ActiveModule) => void;
  salesActiveTab: SalesTab;
  setSalesActiveTab: (tab: SalesTab) => void;

  // Data
  salesEmployees: SalesEmployee[];
  salesRecords: SalesPerformanceRecord[];
  leaderboardSalesEmployees: SalesEmployee[];
  leaderboardSalesRecords: SalesPerformanceRecord[];
  salesSettings: SalesRewardSettings;
  auditLogs: SalesAuditLog[];
  isLoading: boolean;

  // Filters
  selectedPeriodType: 'daily' | 'weekly' | 'monthly';
  setSelectedPeriodType: (period: 'daily' | 'weekly' | 'monthly') => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  selectedMemberId: string;
  setSelectedMemberId: (id: string) => void;
  selectedWeek: string; // 'all' | 'Week 1' | 'Week 2' ...
  setSelectedWeek: (week: string) => void;
  selectedDepartment: 'all' | string;
  setSelectedDepartment: (dept: 'all' | string) => void;
  selectedProfile: 'all' | SalesProfileCode;
  setSelectedProfile: (prof: 'all' | SalesProfileCode) => void;
  selectedRewardLevel: string;
  setSelectedRewardLevel: (lvl: string) => void;
  salesSearchQuery: string;
  setSalesSearchQuery: (query: string) => void;

  // Computed views
  salesLeaderboardData: {
    items: SalesLeaderboardItem[];
    top3: SalesLeaderboardItem[];
    winner?: SalesLeaderboardItem;
  };
  salesDashboardSummary: SalesDashboardSummary;
  itDepartmentSummary: SalesDepartmentSummary;
  smmDepartmentSummary: SalesDepartmentSummary;
  departmentSummaries: Record<string, SalesDepartmentSummary>;
  profileSummaries: Record<SalesProfileCode, SalesProfileSummary>;
  addToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;

  // Modals
  isSalesEntryModalOpen: boolean;
  openSalesEntryModal: (
    record?: SalesPerformanceRecord,
    defaultEmpId?: string,
    defaultProfile?: SalesProfileCode,
    defaultEntryType?: 'daily' | 'weekly'
  ) => void;
  closeSalesEntryModal: () => void;
  editingSalesRecord: SalesPerformanceRecord | null;
  defaultEmpIdForEntry: string | null;
  defaultProfileForEntry: SalesProfileCode | null;
  defaultEntryTypeForEntry: 'daily' | 'weekly';

  isSalesEmployeeModalOpen: boolean;
  openSalesEmployeeModal: (emp?: SalesEmployee) => void;
  closeSalesEmployeeModal: () => void;
  editingSalesEmployee: SalesEmployee | null;

  isSalesImportModalOpen: boolean;
  setIsSalesImportModalOpen: (open: boolean) => void;

  selectedEmployeeForDetail: SalesEmployee | null;
  setSelectedEmployeeForDetail: (emp: SalesEmployee | null) => void;

  // Actions
  saveSalesEmployee: (employee: SalesEmployee) => Promise<boolean>;
  deleteSalesEmployee: (empId: string) => Promise<boolean>;
  saveSalesPerformanceRecord: (
    record: SalesPerformanceRecord,
    options?: { applyLatestNegativeRules?: boolean }
  ) => Promise<{ success: boolean; message?: string }>;
  deleteSalesPerformanceRecord: (recordId: string) => Promise<boolean>;
  saveSalesRewardSettings: (settings: SalesRewardSettings) => Promise<boolean>;
  resetSalesRewardSettings: () => Promise<boolean>;
  importSalesCSV: (csvText: string) => Promise<{ success: boolean; count: number; errors: string[] }>;
  refreshAuditLogs: () => Promise<void>;
  refreshSalesData: () => Promise<void>;
}

const SalesContext = createContext<SalesContextType | undefined>(undefined);

export const SalesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { selectedMonth, selectedYear, addToast, teams, profiles, kpis } = useApp();
  const { currentUser } = useAuth();
  const {
    roles,
    userDataScope,
    leaderboardVisibilityScope,
    canViewAllTeamLeaderboards,
    visibleLeaderboardTeams,
    canViewTeamLeaderboard,
    canViewTargetInLeaderboard,
    filterLeaderboardTeams,
    canAccessProfile,
    canAccessTarget,
    filterScopedProfiles,
    hasPermission,
  } = usePermissions();

  const [activeModule, setActiveModule] = useState<ActiveModule>('pm');
  const [salesActiveTab, setSalesActiveTab] = useState<SalesTab>('sales-dashboard');

  const [salesEmployees, setSalesEmployees] = useState<SalesEmployee[]>([]);
  const [salesRecords, setSalesRecords] = useState<SalesPerformanceRecord[]>([]);
  const [salesSettings, setSalesSettings] = useState<SalesRewardSettings>(DEFAULT_SALES_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<SalesAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [selectedPeriodType, setSelectedPeriodType] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISODate());
  const [selectedMemberId, setSelectedMemberIdState] = useState<string>('all');
  const [selectedWeek, setSelectedWeek] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartmentState] = useState<'all' | string>('all');
  const [selectedProfile, setSelectedProfileState] = useState<'all' | SalesProfileCode>('all');
  const [selectedRewardLevel, setSelectedRewardLevel] = useState<string>('all');
  const [salesSearchQuery, setSalesSearchQuery] = useState<string>('');

  // Modals
  const [isSalesEntryModalOpen, setIsSalesEntryModalOpen] = useState<boolean>(false);
  const [editingSalesRecord, setEditingSalesRecord] = useState<SalesPerformanceRecord | null>(null);
  const [defaultEmpIdForEntry, setDefaultEmpIdForEntry] = useState<string | null>(null);
  const [defaultProfileForEntry, setDefaultProfileForEntry] = useState<SalesProfileCode | null>(null);
  const [defaultEntryTypeForEntry, setDefaultEntryTypeForEntry] = useState<'daily' | 'weekly'>('daily');

  const [isSalesEmployeeModalOpen, setIsSalesEmployeeModalOpen] = useState<boolean>(false);
  const [editingSalesEmployee, setEditingSalesEmployee] = useState<SalesEmployee | null>(null);

  const [isSalesImportModalOpen, setIsSalesImportModalOpen] = useState<boolean>(false);
  const [selectedEmployeeForDetail, setSelectedEmployeeForDetailState] = useState<SalesEmployee | null>(null);

  const setSelectedEmployeeForDetail = (emp: SalesEmployee | null) => {
    if (
      emp &&
      currentUser &&
      !canViewTargetInLeaderboard({
        team: emp.department,
        department: emp.department,
        profileCode: emp.profileCode,
        assignedProfiles: emp.assignedProfiles,
      })
    ) {
      addToast('error', '403 Forbidden', 'You cannot view employee details outside your visible team scope.');
      return;
    }
    setSelectedEmployeeForDetailState(emp);
  };

  const actor = useMemo(() => {
    const isSuper = isUserSuperAdmin(currentUser);
    const hasAdminPerm = PermissionService.checkUserPermission(currentUser as any, 'sales.members', 'edit', roles);
    return {
      id: currentUser?.uid || currentUser?.userId || 'anonymous_user',
      uid: currentUser?.uid || currentUser?.userId || 'anonymous_user',
      userId: currentUser?.userId,
      email: currentUser?.email,
      name: currentUser?.name || 'User',
      role: isSuper ? 'super_admin' : (currentUser?.role || 'team_member'),
      isSuperAdmin: isSuper,
      isAdmin: hasAdminPerm,
    };
  }, [currentUser, roles]);

  const canViewSalesAudit = useMemo(() => {
    if (!currentUser) return false;
    return (
      isUserSuperAdmin(currentUser) ||
      hasPermission('sales.audit_logs', 'view')
    );
  }, [currentUser, hasPermission]);

  const refreshAuditLogs = async () => {
    if (!currentUser || !canViewSalesAudit) {
      setAuditLogs([]);
      return;
    }
    try {
      const logs = await SalesDataService.getAuditLogs(actor);
      setAuditLogs(logs);
    } catch (e) {
      console.warn('Error refreshing audit logs:', e);
    }
  };

  const refreshSalesData = async () => {
    if (!auth.currentUser) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      await SalesDataService.initializeSalesStore();
      const [fetchedEmp, fetchedRecs, fetchedSettings] = await Promise.all([
        SalesDataService.getEmployees(),
        SalesDataService.getRecords(),
        SalesDataService.getSettings(),
      ]);

      setSalesEmployees(fetchedEmp);
      setSalesRecords(fetchedRecs);
      setSalesSettings(fetchedSettings);

      if (currentUser && canViewSalesAudit) {
        const fetchedLogs = await SalesDataService.getAuditLogs(actor);
        setAuditLogs(fetchedLogs);
      } else {
        setAuditLogs([]);
      }
    } catch (e) {
      console.warn('Error loading sales data:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser?.uid || !auth.currentUser) {
      setSalesEmployees([]);
      setSalesRecords([]);
      setAuditLogs([]);
      setIsLoading(false);
      return;
    }

    refreshSalesData();

    const unsubEmp = SalesDataService.subscribeToEmployees((emps) => {
      if (emps) setSalesEmployees(emps);
    });

    const unsubRecs = SalesDataService.subscribeToRecords((recs) => {
      if (recs) setSalesRecords(recs);
    });

    const unsubSettings = SalesDataService.subscribeToSettings((settings) => {
      if (settings) setSalesSettings(settings);
    });

    return () => {
      unsubEmp();
      unsubRecs();
      unsubSettings();
    };
  }, [currentUser?.uid]);

  // Re-fetch audit logs when user or audit permission changes
  useEffect(() => {
    if (currentUser && auth.currentUser && canViewSalesAudit) {
      refreshAuditLogs();
    } else {
      setAuditLogs([]);
    }
  }, [currentUser?.uid, canViewSalesAudit]);

  // Reset sales date/week filters to Asia/Kolkata current date on login/session start
  useEffect(() => {
    setSelectedDate(getTodayISODate());
    setSelectedWeek('all');
  }, [currentUser?.uid]);

  // Scope-filtered Sales Employees & Records (Management Scope)
  const scopedSalesEmployees = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterSalesEmployeesByScope(currentUser, salesEmployees, roles, teams, profiles);
  }, [currentUser, salesEmployees, roles, teams, profiles]);

  const scopedSalesRecords = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterSalesRecordsByScope(currentUser, salesRecords, salesEmployees, roles, teams, profiles);
  }, [currentUser, salesRecords, salesEmployees, roles, teams, profiles]);

  // Leaderboard-visible Sales Employees & Records (includes Super Admin granted extra team visibility)
  const leaderboardSalesEmployees = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterSalesEmployeesForLeaderboard(currentUser, salesEmployees, roles, teams, profiles);
  }, [currentUser, salesEmployees, roles, teams, profiles]);

  const leaderboardSalesRecords = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterSalesRecordsForLeaderboard(currentUser, salesRecords, salesEmployees, roles, teams, profiles);
  }, [currentUser, salesRecords, salesEmployees, roles, teams, profiles]);

  // Guarded filter setters & automatic reset on user/scope change
  const setSelectedDepartment = (dept: 'all' | string) => {
    if (currentUser) {
      if (dept === 'all') {
        if (!canViewAllTeamLeaderboards) {
          addToast('error', '403 Forbidden', 'You do not have permission to view consolidated all-team data.');
          return;
        }
      } else if (!canViewTeamLeaderboard(dept)) {
        addToast('error', '403 Forbidden', 'You do not have permission to view data for that team.');
        return;
      }
    }
    setSelectedDepartmentState(dept);
  };

  const setSelectedProfile = (prof: 'all' | SalesProfileCode) => {
    if (prof !== 'all' && currentUser && !canAccessProfile(prof)) {
      addToast('error', '403 Forbidden', 'You do not have permission to filter by that profile.');
      return;
    }
    setSelectedProfileState(prof);
  };

  const setSelectedMemberId = (id: string) => {
    if (id !== 'all' && currentUser) {
      const emp = salesEmployees.find((e) => e.id === id || e.userId === id);
      if (
        emp &&
        !canViewTargetInLeaderboard({
          team: emp.department,
          department: emp.department,
          profileCode: emp.profileCode,
          assignedProfiles: emp.assignedProfiles,
        })
      ) {
        addToast('error', '403 Forbidden', 'You cannot inspect a sales member outside your visible scope.');
        return;
      }
    }
    setSelectedMemberIdState(id);
  };

  useEffect(() => {
    if (!currentUser) return;

    if (!canViewAllTeamLeaderboards) {
      const firstAllowedDept =
        visibleLeaderboardTeams[0]?.code ||
        leaderboardVisibilityScope.allowedTeamCodes[0] ||
        leaderboardVisibilityScope.allowedTeamKeys[0]?.toUpperCase() ||
        '__NO_TEAM__';

      const isDeptValid =
        selectedDepartment !== 'all' &&
        selectedDepartment !== '__NO_TEAM__' &&
        canViewTeamLeaderboard(selectedDepartment);

      if (!isDeptValid && selectedDepartment !== firstAllowedDept) {
        setSelectedDepartmentState(firstAllowedDept);
      }
    }

    if (selectedProfile !== 'all' && !canAccessProfile(selectedProfile)) {
      setSelectedProfileState('all');
    }

    if (selectedMemberId !== 'all') {
      const emp = leaderboardSalesEmployees.find((e) => e.id === selectedMemberId || e.userId === selectedMemberId);
      if (!emp && salesEmployees.length > 0) {
        setSelectedMemberIdState('all');
      }
    }
  }, [
    currentUser,
    userDataScope,
    leaderboardVisibilityScope,
    canViewAllTeamLeaderboards,
    visibleLeaderboardTeams,
    selectedDepartment,
    selectedProfile,
    selectedMemberId,
    leaderboardSalesEmployees,
    salesEmployees.length,
    canViewTeamLeaderboard,
    canAccessProfile,
  ]);

  // Compute Leaderboard strictly from visible team scope
  const salesLeaderboardData = useMemo(() => {
    const noTeam = selectedDepartment === '__NO_TEAM__';
    return calculateSalesLeaderboard(
      noTeam ? [] : leaderboardSalesEmployees,
      noTeam ? [] : leaderboardSalesRecords,
      salesSettings,
      selectedMonth,
      selectedYear,
      selectedWeek,
      noTeam ? 'all' : selectedDepartment,
      selectedProfile,
      selectedRewardLevel,
      salesSearchQuery,
      selectedPeriodType,
      selectedDate,
      selectedMemberId
    );
  }, [
    leaderboardSalesEmployees,
    leaderboardSalesRecords,
    salesSettings,
    selectedMonth,
    selectedYear,
    selectedWeek,
    selectedDepartment,
    selectedProfile,
    selectedRewardLevel,
    salesSearchQuery,
    selectedPeriodType,
    selectedDate,
    selectedMemberId,
  ]);

  // Compute Dashboard Summary filtered by selected team & leaderboard visibility
  const salesDashboardSummary = useMemo(() => {
    if (selectedDepartment === '__NO_TEAM__') {
      return calculateSalesDashboardSummary(
        [],
        [],
        salesSettings,
        selectedMonth,
        selectedYear,
        selectedWeek,
        selectedPeriodType,
        selectedDate,
        selectedProfile,
        selectedMemberId
      );
    }
    const deptKey = selectedDepartment !== 'all'
      ? PermissionService.normalizeTeamKey(selectedDepartment, teams)
      : '';
    const deptEmps = deptKey
      ? leaderboardSalesEmployees.filter(
          (e) => PermissionService.normalizeTeamKey(e.department, teams) === deptKey
        )
      : leaderboardSalesEmployees;
    const deptRecs = deptKey
      ? leaderboardSalesRecords.filter((r) => {
          const rKey = PermissionService.normalizeTeamKey(r.department, teams);
          if (rKey) return rKey === deptKey;
          const emp = leaderboardSalesEmployees.find((e) => e.id === r.employeeId);
          return emp ? PermissionService.normalizeTeamKey(emp.department, teams) === deptKey : false;
        })
      : leaderboardSalesRecords;

    return calculateSalesDashboardSummary(
      deptEmps,
      deptRecs,
      salesSettings,
      selectedMonth,
      selectedYear,
      selectedWeek,
      selectedPeriodType,
      selectedDate,
      selectedProfile,
      selectedMemberId
    );
  }, [
    leaderboardSalesEmployees,
    leaderboardSalesRecords,
    selectedDepartment,
    teams,
    salesSettings,
    selectedMonth,
    selectedYear,
    selectedWeek,
    selectedPeriodType,
    selectedDate,
    selectedProfile,
    selectedMemberId,
  ]);

  // Compute Department Summaries strictly for leaderboard-visible active teams
  const departmentSummaries = useMemo(() => {
    const excludeFuture = isCurrentISTMonth(selectedMonth, selectedYear) || isFutureISTMonth(selectedMonth, selectedYear);
    const currentRecs = leaderboardSalesRecords.filter((r) => {
      const matchMonth = r.month.toLowerCase() === selectedMonth.toLowerCase() && Number(r.year) === Number(selectedYear);
      if (!matchMonth) return false;
      if (excludeFuture && isRecordFutureForIST(r)) return false;
      if (selectedWeek !== 'all') return r.week === selectedWeek;
      return true;
    });

    const deptSet = new Set<string>();
    filterLeaderboardTeams(teams)
      .filter((t) => t.isActive !== false)
      .forEach((t) => deptSet.add(t.code));
    leaderboardSalesEmployees.forEach((e) => {
      if (e.department && canViewTeamLeaderboard(e.department)) deptSet.add(e.department);
    });
    currentRecs.forEach((r) => {
      if (r.department && canViewTeamLeaderboard(r.department)) deptSet.add(r.department);
    });

    const map: Record<string, SalesDepartmentSummary> = {};
    deptSet.forEach((deptCode) => {
      if (!canViewTeamLeaderboard(deptCode)) return;
      const teamProfiles = profiles
        .filter((p) => p.isActive !== false && (p.teamId.toUpperCase() === deptCode.toUpperCase() || (p.teamName || '').toUpperCase() === deptCode.toUpperCase()))
        .map((p) => p.code);
      map[deptCode] = getDepartmentPerformance(currentRecs, leaderboardSalesEmployees, deptCode, salesSettings, teamProfiles);
    });
    return map;
  }, [leaderboardSalesRecords, leaderboardSalesEmployees, selectedMonth, selectedYear, selectedWeek, salesSettings, teams, profiles, filterLeaderboardTeams, canViewTeamLeaderboard]);

  const itDepartmentSummary = useMemo(() => {
    if (!canViewTeamLeaderboard('IT')) {
      return getDepartmentPerformance([], [], 'IT', salesSettings);
    }
    return departmentSummaries['IT'] || getDepartmentPerformance([], [], 'IT', salesSettings);
  }, [departmentSummaries, salesSettings, canViewTeamLeaderboard]);

  const smmDepartmentSummary = useMemo(() => {
    if (!canViewTeamLeaderboard('SMM')) {
      return getDepartmentPerformance([], [], 'SMM', salesSettings);
    }
    return departmentSummaries['SMM'] || getDepartmentPerformance([], [], 'SMM', salesSettings);
  }, [departmentSummaries, salesSettings, canViewTeamLeaderboard]);

  // Compute Profile Summaries strictly for scoped active profiles (and selected department)
  const profileSummaries = useMemo(() => {
    const excludeFuture = isCurrentISTMonth(selectedMonth, selectedYear) || isFutureISTMonth(selectedMonth, selectedYear);
    const currentRecs = leaderboardSalesRecords.filter((r) => {
      const matchMonth = r.month.toLowerCase() === selectedMonth.toLowerCase() && Number(r.year) === Number(selectedYear);
      if (!matchMonth) return false;
      if (excludeFuture && isRecordFutureForIST(r)) return false;
      if (selectedWeek !== 'all') return r.week === selectedWeek;
      return true;
    });
    const codeSet = new Set<SalesProfileCode>();
    filterScopedProfiles(profiles)
      .filter((p) => p.isActive !== false)
      .forEach((p) => codeSet.add(p.code));
    leaderboardSalesEmployees.forEach((e) => {
      if (e.profileCode && (!currentUser || canAccessProfile(e.profileCode) || canViewTeamLeaderboard(e.department))) codeSet.add(e.profileCode);
      (e.assignedProfiles || []).forEach((c) => {
        if (!currentUser || canAccessProfile(c) || canViewTeamLeaderboard(e.department)) codeSet.add(c);
      });
    });
    currentRecs.forEach((r) => {
      if (r.profileCode && (!currentUser || canAccessProfile(r.profileCode) || canViewTeamLeaderboard(r.department))) codeSet.add(r.profileCode);
    });

    const res: Record<SalesProfileCode, SalesProfileSummary> = {} as any;
    codeSet.forEach((code) => {
      res[code] = getProfilePerformance(currentRecs, leaderboardSalesEmployees, code, salesSettings);
    });
    return res;
  }, [leaderboardSalesRecords, leaderboardSalesEmployees, selectedMonth, selectedYear, selectedWeek, salesSettings, profiles, filterScopedProfiles, currentUser, canAccessProfile, canViewTeamLeaderboard]);

  // Modal handlers
  const openSalesEntryModal = (
    record?: SalesPerformanceRecord,
    defaultEmpId?: string,
    defaultProfile?: SalesProfileCode,
    defaultEntryType?: 'daily' | 'weekly'
  ) => {
    if (record && currentUser && !canAccessTarget({ team: record.department, department: record.department, profileCode: record.profileCode })) {
      addToast('error', '403 Forbidden', 'You cannot edit sales performance outside your assigned team/profile scope.');
      return;
    }
    if (defaultProfile && currentUser && !canAccessProfile(defaultProfile)) {
      addToast('error', '403 Forbidden', 'You cannot submit performance for a profile outside your assigned scope.');
      return;
    }
    setEditingSalesRecord(record || null);
    setDefaultEmpIdForEntry(defaultEmpId || null);
    setDefaultProfileForEntry(defaultProfile || null);
    setDefaultEntryTypeForEntry(defaultEntryType || (record?.entryType ?? 'daily'));
    setIsSalesEntryModalOpen(true);
  };

  const closeSalesEntryModal = () => {
    setIsSalesEntryModalOpen(false);
    setEditingSalesRecord(null);
    setDefaultEmpIdForEntry(null);
    setDefaultProfileForEntry(null);
  };

  const openSalesEmployeeModal = (emp?: SalesEmployee) => {
    if (emp && currentUser && !canAccessTarget({ team: emp.department, department: emp.department, profileCode: emp.profileCode, assignedProfiles: emp.assignedProfiles })) {
      addToast('error', '403 Forbidden', 'You cannot edit a sales member outside your assigned team/profile scope.');
      return;
    }
    setEditingSalesEmployee(emp || null);
    setIsSalesEmployeeModalOpen(true);
  };

  const closeSalesEmployeeModal = () => {
    setIsSalesEmployeeModalOpen(false);
    setEditingSalesEmployee(null);
  };

  const saveSalesEmployee = async (employee: SalesEmployee): Promise<boolean> => {
    try {
      await SalesDataService.saveEmployee(employee, actor);
      const updated = await SalesDataService.getEmployees();
      setSalesEmployees(updated);
      refreshAuditLogs();
      addToast('success', 'Sales Employee Saved', `${employee.name} profiles updated: ${employee.assignedProfiles?.join(', ')}.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save sales employee', e.message || 'Access Denied');
      return false;
    }
  };

  const deleteSalesEmployee = async (empId: string): Promise<boolean> => {
    try {
      if (selectedEmployeeForDetail && (selectedEmployeeForDetail.id === empId || (selectedEmployeeForDetail as any).userId === empId)) {
        setSelectedEmployeeForDetail(null);
      }
      setSalesEmployees((prev) =>
        prev.filter((e) => e.id !== empId && (e as any).userId !== empId && (e.email || '').toLowerCase() !== empId.toLowerCase())
      );
      setSalesRecords((prev) =>
        prev.filter((r) => r.employeeId !== empId && (r.employeeName || '').toLowerCase() !== empId.toLowerCase())
      );
      await SalesDataService.deleteEmployee(empId, actor);
      const [updatedEmp, updatedRecs] = await Promise.all([
        SalesDataService.getEmployees(),
        SalesDataService.getRecords(),
      ]);
      setSalesEmployees(updatedEmp);
      setSalesRecords(updatedRecs);
      refreshAuditLogs();
      addToast('info', 'Sales Employee Removed', 'Employee permanently deleted from Sales roster.');
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to delete sales employee', e.message || 'Access Denied');
      return false;
    }
  };

  const saveSalesPerformanceRecord = async (
    record: SalesPerformanceRecord,
    options?: { applyLatestNegativeRules?: boolean }
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      // If current user is not in salesEmployees yet, sync them automatically
      if (currentUser && !findMatchingSalesEmployee(currentUser, salesEmployees)) {
        try {
          await SalesDataService.syncUserToSales(currentUser);
          const refreshedEmps = await SalesDataService.getEmployees();
          setSalesEmployees(refreshedEmps);
        } catch (syncErr) {
          console.warn('Auto-sync sales employee warning:', syncErr);
        }
      }

      // Backend/Database level security check
      if (currentUser) {
        const check = SalesDataService.validatePerformancePermission(
          currentUser,
          record.employeeId,
          record.profileCode,
          salesEmployees,
          roles,
          teams,
          profiles
        );
        if (!check.allowed) {
          addToast('error', 'Unauthorized Action', check.message || 'Access Denied');
          return { success: false, message: check.message };
        }
      }

      const existingMatch = salesRecords.find(
        (r) =>
          r.id === record.id ||
          (record.entryType === 'daily'
            ? r.entryType === 'daily' &&
              r.employeeId === record.employeeId &&
              r.profileCode === record.profileCode &&
              r.entryDate === record.entryDate
            : r.entryType !== 'daily' &&
              r.employeeId === record.employeeId &&
              r.profileCode === record.profileCode &&
              r.week === record.week &&
              r.month === record.month &&
              Number(r.year) === Number(record.year))
      );
      const applyLatest = Boolean(options?.applyLatestNegativeRules && isUserSuperAdmin(currentUser));
      const useFrozenSnapshot = Boolean(existingMatch && !applyLatest && Array.isArray(existingMatch.negativeKpiSnapshot));

      const effectiveInput = useFrozenSnapshot && Array.isArray(existingMatch?.negativeKpiSnapshot)
        ? {
            ...record,
            negativeKpiSnapshot: existingMatch!.negativeKpiSnapshot,
          }
        : record;

      const computed = computeCompleteSalesRecord(
        {
          ...effectiveInput,
          submittedBy: currentUser?.name || 'Team Member',
        },
        salesSettings,
        kpis,
        useFrozenSnapshot ? { preserveNegativeSnapshot: true } : undefined
      );

      // Optimistically update local state so team member sees their record instantly
      const savedRecord = await SalesDataService.saveRecord(computed, actor, options);
      setSalesRecords((prev) => {
        const idx = prev.findIndex((r) => r.id === savedRecord.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = savedRecord;
          return next;
        }
        return [savedRecord, ...prev];
      });
      const updated = await SalesDataService.getRecords();
      setSalesRecords(updated);
      refreshAuditLogs();

      addToast(
        'success',
        'Performance Recorded',
        `${computed.profileCode} (${computed.week}): Score ${computed.totalPerformanceScore}/100 • Conv: ${computed.conversionRate}% • Reward: ${computed.rewardLevel}`
      );
      return { success: true };
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save performance record', e.message);
      return { success: false, message: e.message };
    }
  };

  const deleteSalesPerformanceRecord = async (recordId: string): Promise<boolean> => {
    try {
      const cleanId = (recordId || '').trim();
      const cleanIdLower = cleanId.toLowerCase();
      setSalesRecords((prev) =>
        prev.filter((r) => {
          const rIdLower = (r.id || '').trim().toLowerCase();
          return rIdLower !== cleanIdLower && r.id !== cleanId && r.id !== recordId;
        })
      );
      await SalesDataService.deleteRecord(cleanId, actor);
      const updated = await SalesDataService.getRecords();
      setSalesRecords(updated);
      refreshAuditLogs();
      addToast('info', 'Performance Record Deleted', 'The performance record was successfully deleted.');
      return true;
    } catch (e: any) {
      console.error('Delete performance record error:', e);
      addToast('error', 'Failed to delete record', e.message || 'Access Denied');
      return false;
    }
  };

  const saveSalesRewardSettings = async (settings: SalesRewardSettings): Promise<boolean> => {
    try {
      const isSuper = isUserSuperAdmin(currentUser);
      const hasPerm =
        isSuper ||
        hasPermission('sales.targets', 'edit') ||
        hasPermission('sales.rewards', 'edit');
      if (!hasPerm) {
        addToast('error', 'Unauthorized Action', '403 Forbidden: You do not have permission to modify targets, KPIs, and reward settings.');
        return false;
      }

      await SalesDataService.saveSettings(settings, actor);
      setSalesSettings(settings);

      // Recalibrate all records (preserving frozen negative KPI snapshots)
      const existing = await SalesDataService.getRecords();
      const recomputed = existing.map((r) =>
        computeCompleteSalesRecord(r, settings, kpis, { preserveNegativeSnapshot: true })
      );
      for (const rec of recomputed) {
        await SalesDataService.saveRecord(rec, actor);
      }
      setSalesRecords(recomputed);
      refreshAuditLogs();

      addToast('success', 'Sales Settings Updated', 'Target rules, weights, and reward slabs recalibrated.');
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save sales settings', e?.message || 'Access Denied');
      return false;
    }
  };

  const resetSalesRewardSettings = async (): Promise<boolean> => {
    try {
      const isSuper = isUserSuperAdmin(currentUser);
      const hasPerm =
        isSuper ||
        hasPermission('sales.targets', 'edit') ||
        hasPermission('sales.rewards', 'edit');
      if (!hasPerm) {
        addToast('error', 'Unauthorized Action', '403 Forbidden: You do not have permission to reset targets and settings.');
        return false;
      }
      await SalesDataService.resetSettingsToDefault(actor);
      setSalesSettings(DEFAULT_SALES_SETTINGS);
      refreshAuditLogs();
      addToast('info', 'Settings Reset', 'Sales targets and scoring weights reset to standards.');
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to reset settings', e?.message || 'Access Denied');
      return false;
    }
  };

  const importSalesCSV = async (csvText: string): Promise<{ success: boolean; count: number; errors: string[] }> => {
    try {
      const isSuper = isUserSuperAdmin(currentUser);
      const hasPerm =
        isSuper ||
        hasPermission('sales.import_export', 'import') ||
        hasPermission('sales.performance_records', 'create');
      if (!hasPerm) {
        addToast('error', 'Unauthorized Action', '403 Forbidden: You do not have permission to import performance records.');
        return { success: false, count: 0, errors: ['403 Forbidden: You do not have permission to import performance records.'] };
      }
      const res = await SalesDataService.importSalesCSV(csvText, actor);
      if (res.success) {
        const updated = await SalesDataService.getRecords();
        setSalesRecords(updated);
        refreshAuditLogs();
        addToast('success', 'Import Completed', `Imported ${res.count} records successfully.`);
      }
      return res;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Import Failed', e?.message || 'Access Denied');
      return { success: false, count: 0, errors: [e?.message || 'Access Denied'] };
    }
  };

  return (
    <SalesContext.Provider
      value={{
        activeModule,
        setActiveModule,
        salesActiveTab,
        setSalesActiveTab,
        salesEmployees: scopedSalesEmployees,
        salesRecords: scopedSalesRecords,
        leaderboardSalesEmployees,
        leaderboardSalesRecords,
        salesSettings,
        auditLogs,
        isLoading,
        selectedPeriodType,
        setSelectedPeriodType,
        selectedDate,
        setSelectedDate,
        selectedMemberId,
        setSelectedMemberId,
        selectedWeek,
        setSelectedWeek,
        selectedDepartment,
        setSelectedDepartment,
        selectedProfile,
        setSelectedProfile,
        selectedRewardLevel,
        setSelectedRewardLevel,
        salesSearchQuery,
        setSalesSearchQuery,
        salesLeaderboardData,
        salesDashboardSummary,
        itDepartmentSummary,
        smmDepartmentSummary,
        departmentSummaries,
        profileSummaries,
        addToast,
        isSalesEntryModalOpen,
        openSalesEntryModal,
        closeSalesEntryModal,
        editingSalesRecord,
        defaultEmpIdForEntry,
        defaultProfileForEntry,
        defaultEntryTypeForEntry,
        isSalesEmployeeModalOpen,
        openSalesEmployeeModal,
        closeSalesEmployeeModal,
        editingSalesEmployee,
        isSalesImportModalOpen,
        setIsSalesImportModalOpen,
        selectedEmployeeForDetail,
        setSelectedEmployeeForDetail,
        saveSalesEmployee,
        deleteSalesEmployee,
        saveSalesPerformanceRecord,
        deleteSalesPerformanceRecord,
        saveSalesRewardSettings,
        resetSalesRewardSettings,
        importSalesCSV,
        refreshAuditLogs,
        refreshSalesData,
      }}
    >
      {children}
    </SalesContext.Provider>
  );
};

export const useSales = () => {
  const context = useContext(SalesContext);
  if (!context) {
    throw new Error('useSales must be used within a SalesProvider');
  }
  return context;
};
