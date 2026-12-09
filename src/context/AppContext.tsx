import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import {
  KPIConfig,
  PerformancePeriod,
  PerformanceRecord,
  AppSettings,
  AuditLog,
  LeaderboardData,
  ToastMessage,
  ToastType,
  MemberPerformanceSummary,
  TeamType,
  TeamDefinition,
  ProfileDefinitionConfig,
  UserProfile,
  PMPeriodType,
  RecordApprovalStatus,
} from '../types';
import { auth } from '../firebase';
import { DataService } from '../services/dataService';
import { PermissionService } from '../services/permissionService';
import { AppRole } from '../types/permissions';
import {
  DEFAULT_KPIS,
  DEFAULT_SETTINGS,
  calculateLeaderboard,
  validateKPIWeights,
  resolveTeamsList,
  resolveProfilesList,
  getKPIsForUser,
  getNegativeKPIsForUser,
  mergeDefaultNegativeKPIs,
} from '../services/calculationService';
import { useAuth } from './AuthContext';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';
import {
  getAvailableMonthsAndYears,
  getCurrentISTMonthAndYear,
  getTodayISODate,
  normalizePMEntryType,
} from '../utils/monthUtils';

interface AppContextType {
  // Data
  kpis: KPIConfig[];
  periods: PerformancePeriod[];
  records: PerformanceRecord[];
  settings: AppSettings;
  teams: TeamDefinition[];
  profiles: ProfileDefinitionConfig[];
  auditLogs: AuditLog[];
  leaderboardData: LeaderboardData;
  itLeaderboardData: LeaderboardData;
  smmLeaderboardData: LeaderboardData;
  teamLeaderboards: Record<string, LeaderboardData>;
  isLoading: boolean;

  // Selected filters
  selectedPeriodType: PMPeriodType;
  setSelectedPeriodType: (type: PMPeriodType) => void;
  selectedDate: string; // YYYY-MM-DD or 'all' (when daily mode)
  setSelectedDate: (date: string) => void;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  selectedYear: number;
  setSelectedYear: (year: number) => void;
  selectedPeriodId: string; // 'all' or specific period id
  setSelectedPeriodId: (id: string) => void;
  selectedTeam: TeamType;
  setSelectedTeam: (team: TeamType) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  availableMonths: string[];
  availableYears: number[];

  // Winner modal
  isWinnerModalOpen: boolean;
  winnerModalModule: 'pm' | 'sales';
  setWinnerModalModule: (module: 'pm' | 'sales') => void;
  openWinnerModal: (targetModule?: 'pm' | 'sales') => void;
  closeWinnerModal: () => void;

  // Modals & Navigation
  activeModule: 'pm' | 'sales';
  setActiveModule: (module: 'pm' | 'sales') => void;
  activeTab: 'dashboard' | 'leaderboard' | 'my-performance' | 'admin-data' | 'user-management' | 'period-management' | 'kpi-settings' | 'audit-logs' | 'reports' | 'roles-permissions';
  setActiveTab: (tab: any) => void;
  isDataEntryModalOpen: boolean;
  openDataEntryModal: (record?: PerformanceRecord, periodId?: string) => void;
  closeDataEntryModal: () => void;
  editingRecord: PerformanceRecord | null;
  targetPeriodIdForEntry: string | null;

  // Actions
  savePerformanceRecord: (record: PerformanceRecord, options?: { applyLatestNegativeRules?: boolean }) => Promise<boolean>;
  deletePerformanceRecord: (recordId: string) => Promise<boolean>;
  updateRecordStatus: (recordId: string, updates: { approvalStatus?: RecordApprovalStatus; isLocked?: boolean }) => Promise<boolean>;
  purgeAllPerformanceRecords: () => Promise<boolean>;
  saveKPIConfig: (kpis: KPIConfig[]) => Promise<{ success: boolean; message?: string }>;
  saveAppSettings: (settings: AppSettings) => Promise<boolean>;
  saveTeams: (teams: TeamDefinition[]) => Promise<boolean>;
  saveProfiles: (profiles: ProfileDefinitionConfig[]) => Promise<boolean>;
  savePeriod: (period: PerformancePeriod) => Promise<boolean>;
  deletePeriod: (periodId: string) => Promise<boolean>;
  togglePeriodLock: (periodId: string, status: 'active' | 'locked') => Promise<boolean>;
  refreshAllData: () => Promise<void>;

  // Toasts
  toasts: ToastMessage[];
  addToast: (type: ToastType, title: string, message?: string) => void;
  removeToast: (id: string) => void;

  // Helpers
  getMemberSummary: (userId: string) => MemberPerformanceSummary | undefined;
  getKPIsForMember: (member?: Partial<UserProfile>) => KPIConfig[];
  getNegativeKPIsForMember: (member?: Partial<UserProfile>) => KPIConfig[];
  isPeriodLocked: (periodId: string, month?: string, year?: number, weekName?: string) => boolean;
  isEntryLocked: (params: {
    entryType?: PMPeriodType;
    periodId?: string;
    month?: string;
    year?: number;
    weekName?: string;
    entryDate?: string;
  }) => boolean;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser, allUsers } = useAuth();

  // State
  const [kpis, setKpis] = useState<KPIConfig[]>(() => mergeDefaultNegativeKPIs(DEFAULT_KPIS));
  const [periods, setPeriods] = useState<PerformancePeriod[]>([]);
  const [records, setRecords] = useState<PerformanceRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [roles, setRoles] = useState<AppRole[]>(() => PermissionService.getCachedRolesSync());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Filters - Default to weekly view with current Asia/Kolkata operational month
  const [selectedPeriodType, setSelectedPeriodType] = useState<PMPeriodType>('weekly');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISODate());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentISTMonthAndYear().month);
  const [selectedYear, setSelectedYear] = useState<number>(() => getCurrentISTMonthAndYear().year);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('all');
  const [selectedTeam, setSelectedTeamState] = useState<TeamType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // UI state
  const [activeModule, setActiveModule] = useState<'pm' | 'sales'>('pm');
  const [activeTab, setActiveTab] = useState<'dashboard' | 'leaderboard' | 'my-performance' | 'admin-data' | 'user-management' | 'period-management' | 'kpi-settings' | 'audit-logs' | 'reports' | 'roles-permissions'>('dashboard');
  const [isWinnerModalOpen, setIsWinnerModalOpen] = useState<boolean>(false);
  const [winnerModalModule, setWinnerModalModule] = useState<'pm' | 'sales'>('pm');
  const [isDataEntryModalOpen, setIsDataEntryModalOpen] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<PerformanceRecord | null>(null);
  const [targetPeriodIdForEntry, setTargetPeriodIdForEntry] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Toast Helpers
  const addToast = (type: ToastType, title: string, message?: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    setToasts((prev) => [...prev, { id, type, title, message }]);
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const canViewAuditLogs = (user: UserProfile | null | undefined, currentRoles: AppRole[] = roles) =>
    Boolean(
      user &&
        (isUserSuperAdmin(user) ||
          PermissionService.checkUserPermission(user, 'pm.audit_logs', 'view', currentRoles))
    );

  // Load all data
  const refreshAllData = async () => {
    if (!auth.currentUser) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const includeAudit = canViewAuditLogs(currentUser, roles);
      const [fetchedKpis, fetchedPeriods, fetchedRecords, fetchedSettings, fetchedLogs] =
        await Promise.all([
          DataService.getKPIs(),
          DataService.getPeriods(),
          DataService.getRecords(),
          DataService.getSettings(),
          includeAudit ? DataService.getAuditLogs() : Promise.resolve([]),
        ]);

      setKpis(fetchedKpis);
      setPeriods(fetchedPeriods);
      setRecords(fetchedRecords);
      setSettings(fetchedSettings);
      if (includeAudit) {
        setAuditLogs(fetchedLogs);
      } else {
        setAuditLogs([]);
      }
    } catch (e) {
      console.error('Error loading app data:', e);
      addToast('error', 'Data sync issue', 'Loaded cached offline state.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isCancelled = false;

    if (!currentUser?.uid || !auth.currentUser) {
      // On public Login/Register screen: only load lightweight public catalog settings for team/profile dropdowns,
      // and do not attach real-time Firestore WatchStreams until user is authenticated.
      setIsLoading(true);
      DataService.getPublicCatalogSettings()
        .then((catalog) => {
          if (!isCancelled) {
            setSettings((prev) => ({
              ...prev,
              applicationName: catalog.applicationName || prev.applicationName,
              teams: catalog.teams || prev.teams,
              profiles: catalog.profiles || prev.profiles,
            }));
          }
        })
        .catch((e) => {
          console.warn('Error loading public catalog settings:', e);
        })
        .finally(() => {
          if (!isCancelled) {
            setPeriods([]);
            setRecords([]);
            setAuditLogs([]);
            setIsLoading(false);
          }
        });
      return () => {
        isCancelled = true;
      };
    }

    refreshAllData();

    // Attach real-time subscriptions to backend Firestore collections only when authenticated
    const unsubRecords = DataService.subscribeToRecords((liveRecords) => {
      if (liveRecords) setRecords(liveRecords);
    });

    const unsubPeriods = DataService.subscribeToPeriods((livePeriods) => {
      if (livePeriods) setPeriods(livePeriods);
    });

    const unsubKPIs = DataService.subscribeToKPIs((liveKPIs) => {
      if (liveKPIs) setKpis(liveKPIs);
    });

    const unsubSettings = DataService.subscribeToSettings((liveSettings) => {
      if (liveSettings) setSettings(liveSettings);
    });

    const canViewAudit = canViewAuditLogs(currentUser, roles);

    const unsubAudit = canViewAudit
      ? DataService.subscribeToAuditLogs((liveLogs) => {
          if (liveLogs) setAuditLogs(liveLogs);
        })
      : () => {};

    const unsubRoles = PermissionService.subscribeToRoles((liveRoles) => {
      if (liveRoles && liveRoles.length > 0) setRoles(liveRoles);
    });

    return () => {
      isCancelled = true;
      unsubRecords();
      unsubPeriods();
      unsubKPIs();
      unsubSettings();
      unsubAudit();
      unsubRoles();
    };
  }, [currentUser?.uid]);

  // Always reset reporting period filters to current Asia/Kolkata month-to-date on login/session start
  useEffect(() => {
    const currentIST = getCurrentISTMonthAndYear();
    setSelectedMonth(currentIST.month);
    setSelectedYear(currentIST.year);
    setSelectedDate(currentIST.isoDate);
    setSelectedPeriodId('all');
  }, [currentUser?.uid]);

  // Reset selected weekly period when manually switching to a different month/year
  useEffect(() => {
    if (selectedPeriodId === 'all') return;
    const matched = periods.find((p) => p.id === selectedPeriodId);
    if (
      matched &&
      (matched.month.toLowerCase() !== selectedMonth.toLowerCase() ||
        Number(matched.year) !== Number(selectedYear))
    ) {
      setSelectedPeriodId('all');
    }
  }, [selectedMonth, selectedYear, selectedPeriodId, periods]);

  // Derive configured Teams & Profiles cleanly in memory from Settings + existing Users
  const teams = useMemo(() => {
    return resolveTeamsList(settings.teams, allUsers);
  }, [settings.teams, allUsers]);

  const profiles = useMemo(() => {
    return resolveProfilesList(settings.profiles, teams, allUsers);
  }, [settings.profiles, teams, allUsers]);

  // Authoritative data scope for current user
  const userDataScope = useMemo(() => {
    return PermissionService.resolveUserDataScope(currentUser, roles, teams, profiles);
  }, [currentUser, roles, teams, profiles]);

  // Scope-filtered Users, Records, and Audit Logs
  const scopedUsers = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterUsersByScope(currentUser, allUsers, roles, teams, profiles);
  }, [currentUser, allUsers, roles, teams, profiles]);

  const scopedRecords = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterPMRecordsByScope(currentUser, records, allUsers, roles, teams, profiles);
  }, [currentUser, records, allUsers, roles, teams, profiles]);

  const scopedAuditLogs = useMemo(() => {
    if (!currentUser) return [];
    if (userDataScope.isUnrestricted) return auditLogs;
    if (userDataScope.isInactiveRole) return [];
    const allowedUserKeys = new Set(
      scopedUsers.flatMap((u) => [u.uid, u.userId, u.email]).filter(Boolean).map((s) => s.toLowerCase())
    );
    return auditLogs.filter((log) => {
      const logUid = (log.userId || '').toLowerCase();
      const entId = (log.entityId || '').toLowerCase();
      if (logUid && (logUid === currentUser.uid.toLowerCase() || logUid === currentUser.userId.toLowerCase())) {
        return true;
      }
      if (logUid && allowedUserKeys.has(logUid)) return true;
      if (entId && allowedUserKeys.has(entId)) return true;
      return false;
    });
  }, [currentUser, auditLogs, scopedUsers, userDataScope]);

  // Authoritative leaderboard visibility scope (own team by default for members & managers)
  const leaderboardVisibilityScope = useMemo(() => {
    return PermissionService.resolveLeaderboardVisibilityScope(currentUser, roles, teams, profiles);
  }, [currentUser, roles, teams, profiles]);

  const visibleLeaderboardTeams = useMemo(() => {
    return PermissionService.filterTeamsForLeaderboard(
      currentUser,
      teams.filter((t) => t.isActive !== false),
      roles,
      profiles
    );
  }, [currentUser, teams, roles, profiles]);

  const leaderboardUsers = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterUsersForLeaderboard(currentUser, allUsers, roles, teams, profiles);
  }, [currentUser, allUsers, roles, teams, profiles]);

  const leaderboardRecords = useMemo(() => {
    if (!currentUser) return [];
    return PermissionService.filterPMRecordsForLeaderboard(currentUser, records, allUsers, roles, teams, profiles);
  }, [currentUser, records, allUsers, roles, teams, profiles]);

  // Guarded selectedTeam setter & auto-correction when user or leaderboard visibility changes
  const setSelectedTeam = (nextTeam: TeamType) => {
    if (currentUser) {
      if (nextTeam === 'all') {
        if (!leaderboardVisibilityScope.isAllTeams) {
          addToast('error', '403 Forbidden', 'You do not have permission to view consolidated all-team data.');
          return;
        }
      } else if (!PermissionService.canViewTeamLeaderboard(currentUser, nextTeam, roles, teams, profiles)) {
        addToast('error', '403 Forbidden', 'You do not have permission to view that team leaderboard.');
        return;
      }
    }
    setSelectedTeamState(nextTeam);
  };

  useEffect(() => {
    if (!currentUser) return;
    if (leaderboardVisibilityScope.isAllTeams) return;

    const firstAllowed =
      visibleLeaderboardTeams[0]?.id ||
      leaderboardVisibilityScope.allowedTeamIds[0] ||
      leaderboardVisibilityScope.allowedTeamKeys[0] ||
      '__no_team__';

    const isSelectedValid =
      selectedTeam !== 'all' &&
      selectedTeam !== '__no_team__' &&
      PermissionService.canViewTeamLeaderboard(currentUser, selectedTeam, roles, teams, profiles);

    if (!isSelectedValid && selectedTeam !== firstAllowed) {
      setSelectedTeamState(firstAllowed);
    }
  }, [currentUser, selectedTeam, leaderboardVisibilityScope, visibleLeaderboardTeams, roles, teams, profiles]);

  // Compute available months & years dynamically from periods and visible records
  const { availableMonths, availableYears } = useMemo(() => {
    return getAvailableMonthsAndYears(
      leaderboardRecords.length > 0 ? leaderboardRecords : scopedRecords,
      periods
    );
  }, [periods, leaderboardRecords, scopedRecords]);

  // Compute Real-Time Leaderboard strictly from leaderboard-visible users & records
  const leaderboardData = useMemo(() => {
    const emptyCheck = selectedTeam === '__no_team__';
    return calculateLeaderboard(
      emptyCheck ? [] : leaderboardUsers,
      emptyCheck ? [] : leaderboardRecords,
      kpis,
      settings,
      selectedMonth,
      selectedYear,
      selectedPeriodId,
      emptyCheck ? 'all' : selectedTeam,
      teams,
      profiles,
      selectedPeriodType,
      selectedDate
    );
  }, [leaderboardUsers, leaderboardRecords, kpis, settings, selectedMonth, selectedYear, selectedPeriodId, selectedTeam, teams, profiles, selectedPeriodType, selectedDate]);

  // Compute dedicated IT Team Leaderboard (gated by leaderboard visibility)
  const itLeaderboardData = useMemo(() => {
    const canViewIT =
      !currentUser || PermissionService.canViewTeamLeaderboard(currentUser, 'it', roles, teams, profiles);
    return calculateLeaderboard(
      canViewIT ? leaderboardUsers : [],
      canViewIT ? leaderboardRecords : [],
      kpis,
      settings,
      selectedMonth,
      selectedYear,
      selectedPeriodId,
      'it',
      teams,
      profiles,
      selectedPeriodType,
      selectedDate
    );
  }, [currentUser, leaderboardUsers, leaderboardRecords, kpis, settings, selectedMonth, selectedYear, selectedPeriodId, roles, teams, profiles, selectedPeriodType, selectedDate]);

  // Compute dedicated SMM Team Leaderboard (gated by leaderboard visibility)
  const smmLeaderboardData = useMemo(() => {
    const canViewSMM =
      !currentUser || PermissionService.canViewTeamLeaderboard(currentUser, 'smm', roles, teams, profiles);
    return calculateLeaderboard(
      canViewSMM ? leaderboardUsers : [],
      canViewSMM ? leaderboardRecords : [],
      kpis,
      settings,
      selectedMonth,
      selectedYear,
      selectedPeriodId,
      'smm',
      teams,
      profiles,
      selectedPeriodType,
      selectedDate
    );
  }, [currentUser, leaderboardUsers, leaderboardRecords, kpis, settings, selectedMonth, selectedYear, selectedPeriodId, roles, teams, profiles, selectedPeriodType, selectedDate]);

  // Compute dedicated leaderboard slices ONLY for teams visible in user's leaderboard scope
  const teamLeaderboards = useMemo(() => {
    const map: Record<string, LeaderboardData> = {};
    const visibleTeamsList = currentUser
      ? PermissionService.filterTeamsForLeaderboard(currentUser, teams, roles, profiles)
      : teams;
    for (const t of visibleTeamsList) {
      const tid = t.id.toLowerCase();
      if (tid === 'it') {
        map.it = itLeaderboardData;
      } else if (tid === 'smm') {
        map.smm = smmLeaderboardData;
      } else {
        map[tid] = calculateLeaderboard(
          leaderboardUsers,
          leaderboardRecords,
          kpis,
          settings,
          selectedMonth,
          selectedYear,
          selectedPeriodId,
          t.id,
          teams,
          profiles,
          selectedPeriodType,
          selectedDate
        );
      }
    }
    return map;
  }, [currentUser, teams, roles, profiles, itLeaderboardData, smmLeaderboardData, leaderboardUsers, leaderboardRecords, kpis, settings, selectedMonth, selectedYear, selectedPeriodId, selectedPeriodType, selectedDate]);

  // Helpers
  const getMemberSummary = (userId: string): MemberPerformanceSummary | undefined => {
    return leaderboardData.rankings.find(
      (m) =>
        m.userId === userId ||
        m.userId === currentUser?.userId ||
        (currentUser?.legacyUid && m.userId === currentUser.legacyUid) ||
        (currentUser?.legacyDocId && m.userId === currentUser.legacyDocId) ||
        m.userName === currentUser?.name
    );
  };

  const getKPIsForMember = (member?: Partial<UserProfile>): KPIConfig[] => {
    return getKPIsForUser(kpis, member, teams);
  };

  const getNegativeKPIsForMember = (member?: Partial<UserProfile>): KPIConfig[] => {
    return getNegativeKPIsForUser(kpis, member, teams);
  };

  const isPeriodLocked = (periodId: string, month?: string, year?: number, weekName?: string): boolean => {
    const period = periods.find(
      (p) =>
        normalizePMEntryType(p.periodType) === 'weekly' &&
        ((periodId && p.id.toLowerCase() === periodId.toLowerCase()) ||
          (month &&
            year &&
            weekName &&
            p.month.toLowerCase() === month.toLowerCase() &&
            Number(p.year) === Number(year) &&
            p.weekName.toLowerCase() === weekName.toLowerCase()))
    );
    return period?.status === 'locked';
  };

  const isEntryLocked = (params: {
    entryType?: PMPeriodType;
    periodId?: string;
    month?: string;
    year?: number;
    weekName?: string;
    entryDate?: string;
  }): boolean => {
    const mode = normalizePMEntryType(params.entryType);
    if (mode === 'daily') {
      const dStr = String(params.entryDate || '').trim();
      const explicitDaily = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === 'daily' &&
          ((dStr && (p.entryDate === dStr || p.startDate === dStr)) ||
            (params.periodId && p.id.toLowerCase() === params.periodId.toLowerCase()))
      );
      if (explicitDaily?.status === 'locked') return true;
      const lockedWeek = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === 'weekly' &&
          p.status === 'locked' &&
          dStr &&
          p.startDate &&
          p.endDate &&
          dStr >= p.startDate &&
          dStr <= p.endDate
      );
      if (lockedWeek) return true;
      const lockedMonth = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === 'monthly' &&
          p.status === 'locked' &&
          params.month &&
          params.year &&
          p.month.toLowerCase() === params.month.toLowerCase() &&
          Number(p.year) === Number(params.year)
      );
      return Boolean(lockedMonth);
    }

    if (mode === 'monthly') {
      const lockedMonth = periods.find(
        (p) =>
          normalizePMEntryType(p.periodType) === 'monthly' &&
          p.status === 'locked' &&
          ((params.periodId && p.id.toLowerCase() === params.periodId.toLowerCase()) ||
            (params.month &&
              params.year &&
              p.month.toLowerCase() === params.month.toLowerCase() &&
              Number(p.year) === Number(params.year)))
      );
      return Boolean(lockedMonth);
    }

    return isPeriodLocked(params.periodId || '', params.month, params.year, params.weekName);
  };

  const actorPayload = useMemo(() => {
    if (!currentUser) return null;
    return {
      id: currentUser.uid,
      uid: currentUser.uid,
      userId: currentUser.userId,
      email: currentUser.email,
      name: currentUser.name,
      role: currentUser.role,
      permissionOverride: currentUser.permissionOverride,
    };
  }, [currentUser]);

  // Actions
  const openWinnerModal = (targetModule?: 'pm' | 'sales') => {
    if (targetModule) {
      setWinnerModalModule(targetModule);
    } else {
      setWinnerModalModule(activeModule);
    }
    setIsWinnerModalOpen(true);
  };
  const closeWinnerModal = () => setIsWinnerModalOpen(false);

  const openDataEntryModal = (record?: PerformanceRecord, periodId?: string) => {
    if (
      record &&
      currentUser &&
      !PermissionService.canAccessTargetEntity(
        currentUser,
        {
          teamId: record.teamId,
          team: record.teamName,
          department: record.department,
          profileCode: record.profileCode,
        },
        roles,
        teams,
        profiles
      )
    ) {
      addToast('error', '403 Forbidden', 'You cannot open or modify performance records outside your assigned team/profile scope.');
      return;
    }
    if (
      record &&
      isEntryLocked({
        entryType: record.entryType,
        periodId: periodId || record.periodId,
        month: record.month,
        year: record.year,
        weekName: record.weekName,
        entryDate: record.entryDate,
      })
    ) {
      addToast('warning', 'Period Locked', 'This period is locked and performance submission is no longer allowed.');
      return;
    }
    if (!record && periodId && isPeriodLocked(periodId)) {
      addToast('warning', 'Period Locked', 'This week is locked and performance submission is no longer allowed.');
      return;
    }
    setEditingRecord(record || null);
    setTargetPeriodIdForEntry(periodId || null);
    setIsDataEntryModalOpen(true);
  };

  const closeDataEntryModal = () => {
    setIsDataEntryModalOpen(false);
    setEditingRecord(null);
    setTargetPeriodIdForEntry(null);
  };

  const savePerformanceRecord = async (
    record: PerformanceRecord,
    options?: { applyLatestNegativeRules?: boolean }
  ): Promise<boolean> => {
    if (!actorPayload || !currentUser) return false;
    if (
      isEntryLocked({
        entryType: record.entryType,
        periodId: record.periodId,
        month: record.month,
        year: record.year,
        weekName: record.weekName,
        entryDate: record.entryDate,
      })
    ) {
      addToast('error', 'Submission Rejected', 'This date/period is locked and performance submission is no longer allowed.');
      return false;
    }
    const targetOwner = allUsers.find((u) => u.uid === record.userId || u.userId === record.userId);
    const targetEntity = targetOwner || {
      uid: record.userId,
      userId: record.userId,
      teamId: record.teamId,
      team: record.teamName,
      department: record.department,
      profileCode: record.profileCode,
    };
    if (!PermissionService.canSubmitForEmployee(currentUser, targetEntity, teams, roles, profiles)) {
      addToast('error', '403 Forbidden', 'You do not have permission to submit or modify performance outside your assigned team/profile scope.');
      return false;
    }
    try {
      const result = await DataService.saveRecord(record, actorPayload, options);

      // Update state
      const updated = await DataService.getRecords();
      setRecords(updated);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }

      addToast(
        'success',
        result?.isUpdate ? 'Performance Updated Successfully' : 'Performance Saved Successfully',
        `${result?.isUpdate ? 'Updated record' : 'Recorded'} for ${record.userName} (${record.entryDate || record.weekName})`
      );
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Submission Rejected', e?.message || 'Failed to save performance. Please try again.');
      return false;
    }
  };

  const deletePerformanceRecord = async (recordId: string): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      setRecords((prev) => prev.filter((r) => r.id !== recordId && String(r.id).trim().toLowerCase() !== String(recordId).trim().toLowerCase()));

      await DataService.deleteRecord(recordId, actorPayload);

      const updated = await DataService.getRecords();
      setRecords(updated);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }

      addToast('info', 'Record Deleted', 'The performance record was permanently removed.');
      return true;
    } catch (e) {
      console.error(e);
      addToast('error', 'Error deleting record');
      return false;
    }
  };

  const updateRecordStatus = async (
    recordId: string,
    updates: { approvalStatus?: RecordApprovalStatus; isLocked?: boolean }
  ): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      const updatedRec = await DataService.updateRecordApprovalAndLock(recordId, updates, actorPayload);
      if (updatedRec) {
        const updated = await DataService.getRecords();
        setRecords(updated);
        if (canViewAuditLogs(currentUser, roles)) {
          const updatedLogs = await DataService.getAuditLogs();
          setAuditLogs(updatedLogs);
        }
        addToast(
          'success',
          updates.approvalStatus
            ? `Record ${updates.approvalStatus === 'approved' ? 'Approved' : updates.approvalStatus === 'rejected' ? 'Rejected' : 'Marked Pending'}`
            : updates.isLocked
            ? 'Record Locked'
            : 'Record Unlocked',
          `${updatedRec.userName} — ${updatedRec.entryDate || updatedRec.weekName} ${updatedRec.month} ${updatedRec.year}`
        );
        return true;
      }
      return false;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Action Failed', e?.message || 'Could not update record status.');
      return false;
    }
  };

  const purgeAllPerformanceRecords = async (): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      setRecords([]);
      await DataService.purgeAllPerformanceRecords(actorPayload);
      const updated = await DataService.getRecords();
      setRecords(updated);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }
      addToast('success', 'Database Cleared', 'All performance submissions have been permanently erased.');
      return true;
    } catch (e) {
      console.error(e);
      addToast('error', 'Failed to clear records');
      return false;
    }
  };

  const saveKPIConfig = async (
    newKpis: KPIConfig[]
  ): Promise<{ success: boolean; message?: string }> => {
    if (!actorPayload) return { success: false, message: 'Not authenticated' };

    const validation = validateKPIWeights(newKpis);
    if (!validation.isValid) {
      const msg = validation.invalidScopes?.length
        ? `KPI weights must sum to 100% per active scope (${validation.invalidScopes.map((s) => `${s.scope}: ${s.total}%`).join(', ')}).`
        : 'Total active KPI weight must equal 100%.';
      addToast('error', 'Invalid KPI Weights', msg);
      return { success: false, message: msg };
    }

    try {
      await DataService.saveKPIs(newKpis, actorPayload);
      setKpis(newKpis);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }
      addToast('success', 'KPI Settings Saved', 'Weights, scoring methods, and targets have been updated.');
      return { success: true };
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save KPIs', e?.message);
      return { success: false, message: e?.message || 'Failed to update KPIs in database' };
    }
  };

  const saveAppSettings = async (newSettings: AppSettings): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      await DataService.saveSettings(newSettings, actorPayload);
      setSettings(newSettings);
      addToast('success', 'System Settings Updated');
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to update settings', e?.message);
      return false;
    }
  };

  const saveTeams = async (newTeams: TeamDefinition[]): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      const updated = await DataService.saveTeamsConfig(newTeams, actorPayload);
      setSettings(updated);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }
      addToast('success', 'Teams Updated', `${newTeams.length} team(s) configured.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save teams', e?.message);
      return false;
    }
  };

  const saveProfiles = async (newProfiles: ProfileDefinitionConfig[]): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      const updated = await DataService.saveProfilesConfig(newProfiles, actorPayload);
      setSettings(updated);
      if (canViewAuditLogs(currentUser, roles)) {
        const updatedLogs = await DataService.getAuditLogs();
        setAuditLogs(updatedLogs);
      }
      addToast('success', 'Profiles Updated', `${newProfiles.length} profile(s) configured.`);
      return true;
    } catch (e: any) {
      console.error(e);
      addToast('error', 'Failed to save profiles', e?.message);
      return false;
    }
  };

  const savePeriod = async (period: PerformancePeriod): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      await DataService.savePeriod(period, actorPayload);
      const updated = await DataService.getPeriods();
      setPeriods(updated);
      addToast('success', 'Period Saved', `${period.month} ${period.year} - ${period.weekName}`);
      return true;
    } catch (e) {
      console.error(e);
      addToast('error', 'Failed to save period');
      return false;
    }
  };

  const deletePeriod = async (periodId: string): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      const target = periods.find((p) => p.id === periodId);
      const res = await DataService.deletePeriod(periodId, actorPayload);
      if (res.success) {
        const updated = await DataService.getPeriods();
        setPeriods(updated);
        addToast(
          'success',
          'Week Deleted',
          target ? `${target.month} ${target.year} - ${target.weekName} was deleted.` : 'The week has been removed.'
        );
        return true;
      } else {
        addToast('error', 'Delete Failed', res.message || 'Could not delete the period.');
        return false;
      }
    } catch (e) {
      console.error(e);
      addToast('error', 'Failed to delete period');
      return false;
    }
  };

  const togglePeriodLock = async (
    periodId: string,
    status: 'active' | 'locked'
  ): Promise<boolean> => {
    if (!actorPayload) return false;
    try {
      await DataService.togglePeriodLock(periodId, status, actorPayload);
      const updated = await DataService.getPeriods();
      setPeriods(updated);
      addToast(
        status === 'locked' ? 'warning' : 'success',
        status === 'locked' ? 'Period Locked' : 'Period Unlocked',
        `Data entries for this period are now ${status === 'locked' ? 'locked from member edits' : 'open for submissions'}.`
      );
      return true;
    } catch (e) {
      console.error(e);
      addToast('error', 'Failed to update lock status');
      return false;
    }
  };

  return (
    <AppContext.Provider
      value={{
        kpis,
        periods,
        records: scopedRecords,
        settings,
        teams,
        profiles,
        auditLogs: scopedAuditLogs,
        leaderboardData,
        itLeaderboardData,
        smmLeaderboardData,
        teamLeaderboards,
        isLoading,
        selectedPeriodType,
        setSelectedPeriodType,
        selectedDate,
        setSelectedDate,
        selectedMonth,
        setSelectedMonth,
        selectedYear,
        setSelectedYear,
        selectedPeriodId,
        setSelectedPeriodId,
        selectedTeam,
        setSelectedTeam,
        searchQuery,
        setSearchQuery,
        availableMonths,
        availableYears,
        isWinnerModalOpen,
        winnerModalModule,
        setWinnerModalModule,
        openWinnerModal,
        closeWinnerModal,
        activeModule,
        setActiveModule,
        activeTab,
        setActiveTab,
        isDataEntryModalOpen,
        openDataEntryModal,
        closeDataEntryModal,
        editingRecord,
        targetPeriodIdForEntry,
        savePerformanceRecord,
        deletePerformanceRecord,
        updateRecordStatus,
        purgeAllPerformanceRecords,
        saveKPIConfig,
        saveAppSettings,
        saveTeams,
        saveProfiles,
        savePeriod,
        deletePeriod,
        togglePeriodLock,
        refreshAllData,
        toasts,
        addToast,
        removeToast,
        getMemberSummary,
        getKPIsForMember,
        getNegativeKPIsForMember,
        isPeriodLocked,
        isEntryLocked,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
