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
import { useApp } from './AppContext';
import { useAuth } from './AuthContext';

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
  saveSalesPerformanceRecord: (record: SalesPerformanceRecord) => Promise<{ success: boolean; message?: string }>;
  deleteSalesPerformanceRecord: (recordId: string) => Promise<boolean>;
  saveSalesRewardSettings: (settings: SalesRewardSettings) => Promise<boolean>;
  resetSalesRewardSettings: () => Promise<boolean>;
  importSalesCSV: (csvText: string) => Promise<{ success: boolean; count: number; errors: string[] }>;
  refreshAuditLogs: () => Promise<void>;
  refreshSalesData: () => Promise<void>;
}

const SalesContext = createContext<SalesContextType | undefined>(undefined);

export const SalesProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { selectedMonth, selectedYear, addToast, teams, profiles } = useApp();
  const { currentUser } = useAuth();

  const [activeModule, setActiveModule] = useState<ActiveModule>('pm');
  const [salesActiveTab, setSalesActiveTab] = useState<SalesTab>('sales-dashboard');

  const [salesEmployees, setSalesEmployees] = useState<SalesEmployee[]>([]);
  const [salesRecords, setSalesRecords] = useState<SalesPerformanceRecord[]>([]);
  const [salesSettings, setSalesSettings] = useState<SalesRewardSettings>(DEFAULT_SALES_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<SalesAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters
  const [selectedPeriodType, setSelectedPeriodType] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [selectedDate, setSelectedDate] = useState<string>('2026-09-07');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [selectedWeek, setSelectedWeek] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<'all' | string>('all');
  const [selectedProfile, setSelectedProfile] = useState<'all' | SalesProfileCode>('all');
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
  const [selectedEmployeeForDetail, setSelectedEmployeeForDetail] = useState<SalesEmployee | null>(null);

  const refreshAuditLogs = async () => {
    try {
      const logs = await SalesDataService.getAuditLogs();
      setAuditLogs(logs);
    } catch (e) {
      console.warn('Error refreshing audit logs:', e);
    }
  };

  const refreshSalesData = async () => {
    setIsLoading(true);
    try {
      await SalesDataService.initializeSalesStore();
      const [fetchedEmp, fetchedRecs, fetchedSettings, fetchedLogs] = await Promise.all([
        SalesDataService.getEmployees(),
        SalesDataService.getRecords(),
        SalesDataService.getSettings(),
        SalesDataService.getAuditLogs(),
      ]);

      setSalesEmployees(fetchedEmp);
      setSalesRecords(fetchedRecs);
      setSalesSettings(fetchedSettings);
      setAuditLogs(fetchedLogs);
    } catch (e) {
      console.warn('Error loading sales data:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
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
  }, []);

  // Compute Leaderboard
  const salesLeaderboardData = useMemo(() => {
    return calculateSalesLeaderboard(
      salesEmployees,
      salesRecords,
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
      selectedMemberId
    );
  }, [
    salesEmployees,
    salesRecords,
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

  // Compute Dashboard Summary
  const salesDashboardSummary = useMemo(() => {
    return calculateSalesDashboardSummary(
      salesEmployees,
      salesRecords,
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
    salesEmployees,
    salesRecords,
    salesSettings,
    selectedMonth,
    selectedYear,
    selectedWeek,
    selectedPeriodType,
    selectedDate,
    selectedProfile,
    selectedMemberId,
  ]);

  // Compute Department Summaries (IT, SMM, plus any dynamic teams)
  const departmentSummaries = useMemo(() => {
    const currentRecs = salesRecords.filter((r) => {
      const matchMonth = r.month.toLowerCase() === selectedMonth.toLowerCase() && Number(r.year) === Number(selectedYear);
      if (!matchMonth) return false;
      if (selectedWeek !== 'all') return r.week === selectedWeek;
      return true;
    });

    const deptSet = new Set<string>(['IT', 'SMM']);
    teams.filter((t) => t.isActive).forEach((t) => deptSet.add(t.code));
    salesEmployees.forEach((e) => { if (e.department) deptSet.add(e.department); });
    currentRecs.forEach((r) => { if (r.department) deptSet.add(r.department); });

    const map: Record<string, SalesDepartmentSummary> = {};
    deptSet.forEach((deptCode) => {
      const teamProfiles = profiles
        .filter((p) => p.isActive && (p.teamId.toUpperCase() === deptCode.toUpperCase() || (p.teamName || '').toUpperCase() === deptCode.toUpperCase()))
        .map((p) => p.code);
      map[deptCode] = getDepartmentPerformance(currentRecs, salesEmployees, deptCode, salesSettings, teamProfiles);
    });
    return map;
  }, [salesRecords, salesEmployees, selectedMonth, selectedYear, selectedWeek, salesSettings, teams, profiles]);

  const itDepartmentSummary = useMemo(() => {
    return departmentSummaries['IT'] || getDepartmentPerformance([], salesEmployees, 'IT', salesSettings);
  }, [departmentSummaries, salesEmployees, salesSettings]);

  const smmDepartmentSummary = useMemo(() => {
    return departmentSummaries['SMM'] || getDepartmentPerformance([], salesEmployees, 'SMM', salesSettings);
  }, [departmentSummaries, salesEmployees, salesSettings]);

  // Compute Profile Summaries (legacy 5 + custom configured profiles)
  const profileSummaries = useMemo(() => {
    const currentRecs = salesRecords.filter((r) => {
      const matchMonth = r.month.toLowerCase() === selectedMonth.toLowerCase() && Number(r.year) === Number(selectedYear);
      if (!matchMonth) return false;
      if (selectedWeek !== 'all') return r.week === selectedWeek;
      return true;
    });
    const codeSet = new Set<SalesProfileCode>(['PR', 'WR', 'HW', 'DR', 'RR']);
    profiles.filter((p) => p.isActive).forEach((p) => codeSet.add(p.code));
    Object.keys(salesSettings.profiles || {}).forEach((c) => codeSet.add(c));
    salesEmployees.forEach((e) => {
      if (e.profileCode) codeSet.add(e.profileCode);
      (e.assignedProfiles || []).forEach((c) => codeSet.add(c));
    });
    currentRecs.forEach((r) => { if (r.profileCode) codeSet.add(r.profileCode); });

    const res: Record<SalesProfileCode, SalesProfileSummary> = {} as any;
    codeSet.forEach((code) => {
      res[code] = getProfilePerformance(currentRecs, salesEmployees, code, salesSettings);
    });
    return res;
  }, [salesRecords, salesEmployees, selectedMonth, selectedYear, selectedWeek, salesSettings, profiles]);

  // Modal handlers
  const openSalesEntryModal = (
    record?: SalesPerformanceRecord,
    defaultEmpId?: string,
    defaultProfile?: SalesProfileCode,
    defaultEntryType?: 'daily' | 'weekly'
  ) => {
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
    setEditingSalesEmployee(emp || null);
    setIsSalesEmployeeModalOpen(true);
  };

  const closeSalesEmployeeModal = () => {
    setIsSalesEmployeeModalOpen(false);
    setEditingSalesEmployee(null);
  };

  // Actions
  const actor = useMemo(() => {
    const isSuper = isUserSuperAdmin(currentUser);
    const hasAdminPerm = PermissionService.checkUserPermission(currentUser as any, 'sales.members', 'edit');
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
  }, [currentUser]);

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
    record: SalesPerformanceRecord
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
          salesEmployees
        );
        if (!check.allowed) {
          addToast('error', 'Unauthorized Action', check.message || 'Access Denied');
          return { success: false, message: check.message };
        }
      }

      const computed = computeCompleteSalesRecord(
        {
          ...record,
          submittedBy: currentUser?.name || 'Team Member',
        },
        salesSettings
      );

      // Optimistically update local state so team member sees their record instantly
      setSalesRecords((prev) => {
        const idx = prev.findIndex((r) => r.id === computed.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = computed;
          return next;
        }
        return [computed, ...prev];
      });

      await SalesDataService.saveRecord(computed, actor);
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
      const hasPerm = isSuper || PermissionService.checkUserPermission(currentUser as any, 'sales.kpi_config', 'edit');
      if (!hasPerm) {
        addToast('error', 'Unauthorized Action', '403 Forbidden: You do not have permission to modify targets, KPIs, and reward settings.');
        return false;
      }

      await SalesDataService.saveSettings(settings, actor);
      setSalesSettings(settings);

      // Recalibrate all records
      const existing = await SalesDataService.getRecords();
      const recomputed = existing.map((r) => computeCompleteSalesRecord(r, settings));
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
      const hasPerm = isSuper || PermissionService.checkUserPermission(currentUser as any, 'sales.kpi_config', 'edit');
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
      const hasPerm = isSuper || PermissionService.checkUserPermission(currentUser as any, 'sales.performance_records', 'create');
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
        salesEmployees,
        salesRecords,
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
