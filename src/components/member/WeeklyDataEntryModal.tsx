import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  X,
  Save,
  AlertCircle,
  Briefcase,
  DollarSign,
  TrendingUp,
  Star,
  Users,
  Repeat,
  Lock,
  Sparkles,
  CheckCircle,
  Clock,
  Target,
  AlertTriangle,
  ShieldAlert,
  Calendar,
  CalendarDays,
  CalendarRange,
} from 'lucide-react';
import {
  PerformanceRecord,
  PerformancePeriod,
  KPIConfig,
  KPISnapshotEntry,
  NegativeKPISnapshotEntry,
  NegativeKPIScoreBreakdown,
  PMPeriodType,
} from '../../types';
import {
  calculateAchievementPercentage,
  calculateKPIScore,
  sanitizeNumber,
  getKPIsForUser,
  getNegativeKPIsForUser,
  buildNegativeKpiSnapshot,
  snapshotToKPIConfigs,
  inferNegativeCategory,
  getEffectiveKPITarget,
  resolveUserTeam,
  resolveUserTeamId,
  resolveUserProfileCode,
} from '../../services/calculationService';
import { DataService } from '../../services/dataService';
import {
  MONTH_NAMES,
  getCurrentISTMonthAndYear,
  getMonthDateRange,
  getMondayToSundayWeekRange,
  getTodayISODate,
  formatISODateShort,
  normalizePMEntryType,
} from '../../utils/monthUtils';

const LEGACY_KEYS = [
  'projectClosed',
  'revenueGenerated',
  'upsells',
  'clientRating',
  'followupsCompleted',
  'repeatClients',
] as const;

const SCORING_METHOD_SHORT: Record<string, string> = {
  percentage_capped: 'Capped %',
  percentage_uncapped: 'Uncapped %',
  higher_is_better_linear: 'Higher Better',
  lower_is_better: 'Lower Better',
  rating_scale: 'Rating Scale',
  binary_target: 'Target Met',
};

export const WeeklyDataEntryModal: React.FC = () => {
  const { currentUser, allUsers, isSuperAdmin } = useAuth();
  const {
    canSubmitForEmployee,
    getManagedTeams,
    hasPermission,
    filterScopedUsers,
    filterScopedTeams,
  } = usePermissions();
  const {
    isDataEntryModalOpen,
    closeDataEntryModal,
    editingRecord,
    targetPeriodIdForEntry,
    periods,
    records,
    kpis,
    settings,
    teams,
    profiles,
    savePerformanceRecord,
    selectedMonth,
    selectedYear,
    selectedPeriodType,
    selectedDate,
    isEntryLocked,
  } = useApp();

  // Form State
  const currentIST = useMemo(() => getCurrentISTMonthAndYear(), []);
  const [entryType, setEntryType] = useState<PMPeriodType>('weekly');
  const [entryDate, setEntryDate] = useState<string>(() => getTodayISODate());
  const [entryMonth, setEntryMonth] = useState<string>(selectedMonth || currentIST.month);
  const [entryYear, setEntryYear] = useState<number>(selectedYear || currentIST.year);
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [activeExistingRecord, setActiveExistingRecord] = useState<PerformanceRecord | null>(null);
  const [applyLatestNegativeRules, setApplyLatestNegativeRules] = useState<boolean>(false);
  const [isCheckingRecord, setIsCheckingRecord] = useState<boolean>(false);

  const [projectClosed, setProjectClosed] = useState<string>('');
  const [revenueGenerated, setRevenueGenerated] = useState<string>('');
  const [upsells, setUpsells] = useState<string>('');
  const [clientRating, setClientRating] = useState<string>('');
  const [followupsCompleted, setFollowupsCompleted] = useState<string>('');
  const [repeatClients, setRepeatClients] = useState<string>('');
  const [metricValues, setMetricValues] = useState<Record<string, string>>({});
  const [negativeValues, setNegativeValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const lastSyncKey = useRef<string>('');
  const sym = settings.currencySymbol || '$';

  const managedTeams = useMemo(() => getManagedTeams(teams), [getManagedTeams, teams]);
  const scopedUsers = useMemo(() => filterScopedUsers(allUsers), [filterScopedUsers, allUsers]);

  const canSelectOtherUsers = useMemo(() => {
    return (
      isSuperAdmin ||
      hasPermission('pm.submissions', 'create') ||
      hasPermission('pm.submissions', 'edit') ||
      managedTeams.length > 0
    );
  }, [isSuperAdmin, hasPermission, managedTeams]);

  const eligibleUsers = useMemo(() => {
    return scopedUsers.filter((u) => {
      if (u.status !== 'active') return false;
      const roleLower = (u.role || '').toLowerCase();
      if (roleLower === 'sales_member' && u.moduleAssignment !== 'pm' && u.moduleAssignment !== 'both') {
        return false;
      }
      if (!canSelectOtherUsers) {
        return u.uid === currentUser?.uid || u.userId === currentUser?.userId;
      }
      return canSubmitForEmployee(u, teams);
    });
  }, [scopedUsers, canSelectOtherUsers, canSubmitForEmployee, currentUser, teams]);

  const activeTeams = useMemo(
    () => filterScopedTeams(teams.filter((t) => t.isActive !== false)),
    [filterScopedTeams, teams]
  );

  const filteredSelectableUsers = useMemo(() => {
    if (teamFilter === 'all') return eligibleUsers;
    return eligibleUsers.filter((u) => resolveUserTeamId(u, teams) === teamFilter);
  }, [eligibleUsers, teamFilter, teams]);

  // Helpers to sync legacy 6 states and dynamic metrics map
  const setLegacyFieldByKey = useCallback((key: string, val: string) => {
    switch (key) {
      case 'projectClosed':
        setProjectClosed(val);
        break;
      case 'revenueGenerated':
        setRevenueGenerated(val);
        break;
      case 'upsells':
        setUpsells(val);
        break;
      case 'clientRating':
        setClientRating(val);
        break;
      case 'followupsCompleted':
        setFollowupsCompleted(val);
        break;
      case 'repeatClients':
        setRepeatClients(val);
        break;
    }
  }, []);

  const handleMetricChange = useCallback(
    (kpiKey: string, val: string) => {
      setMetricValues((prev) => ({ ...prev, [kpiKey]: val }));
      setLegacyFieldByKey(kpiKey, val);
    },
    [setLegacyFieldByKey]
  );

  // Helpers to set form values
  const populateFromRecord = useCallback((rec: PerformanceRecord) => {
    setActiveExistingRecord(rec);
    setApplyLatestNegativeRules(false);
    const nextMetrics: Record<string, string> = {};

    if (rec.metrics) {
      Object.entries(rec.metrics).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          nextMetrics[k] = String(v);
        }
      });
    }
    if (rec.kpiSnapshot) {
      rec.kpiSnapshot.forEach((snap) => {
        if (snap.key && nextMetrics[snap.key] === undefined && snap.actual !== undefined) {
          nextMetrics[snap.key] = String(snap.actual);
        }
      });
    }

    const pClosed =
      rec.projectClosed !== undefined ? String(rec.projectClosed) : nextMetrics.projectClosed || '';
    const rev =
      rec.revenueGenerated !== undefined ? String(rec.revenueGenerated) : nextMetrics.revenueGenerated || '';
    const ups = rec.upsells !== undefined ? String(rec.upsells) : nextMetrics.upsells || '';
    const rat =
      rec.clientRating !== undefined ? String(rec.clientRating) : nextMetrics.clientRating || '';
    const fol =
      rec.followupsCompleted !== undefined
        ? String(rec.followupsCompleted)
        : nextMetrics.followupsCompleted || '';
    const rep =
      rec.repeatClients !== undefined ? String(rec.repeatClients) : nextMetrics.repeatClients || '';

    if (pClosed !== '') nextMetrics.projectClosed = pClosed;
    if (rev !== '') nextMetrics.revenueGenerated = rev;
    if (ups !== '') nextMetrics.upsells = ups;
    if (rat !== '') nextMetrics.clientRating = rat;
    if (fol !== '') nextMetrics.followupsCompleted = fol;
    if (rep !== '') nextMetrics.repeatClients = rep;

    setProjectClosed(pClosed);
    setRevenueGenerated(rev);
    setUpsells(ups);
    setClientRating(rat);
    setFollowupsCompleted(fol);
    setRepeatClients(rep);
    setMetricValues(nextMetrics);

    const nextNeg: Record<string, string> = {};
    if (rec.negativeMetrics) {
      Object.entries(rec.negativeMetrics).forEach(([k, v]) => {
        if (v !== undefined && v !== null) {
          nextNeg[k] = String(v);
        }
      });
    }
    if (rec.negativeKpiSnapshot) {
      rec.negativeKpiSnapshot.forEach((snap) => {
        if (snap.key && nextNeg[snap.key] === undefined && snap.count !== undefined) {
          nextNeg[snap.key] = String(snap.count);
        }
        if (snap.kpiId && nextNeg[snap.kpiId] === undefined && snap.count !== undefined) {
          nextNeg[snap.kpiId] = String(snap.count);
        }
      });
    }
    setNegativeValues(nextNeg);
    setNotes(rec.notes || '');
  }, []);

  const clearFormFields = useCallback(() => {
    setActiveExistingRecord(null);
    setApplyLatestNegativeRules(false);
    setProjectClosed('');
    setRevenueGenerated('');
    setUpsells('');
    setClientRating('');
    setFollowupsCompleted('');
    setRepeatClients('');
    setMetricValues({});
    setNegativeValues({});
    setNotes('');
  }, []);

  // Check database/records for existing Daily, Weekly, or Monthly performance entry
  const checkExistingRecord = useCallback(
    async (
      userId: string,
      mode: PMPeriodType,
      params: { periodId?: string; entryDate?: string; month?: string; year?: number }
    ) => {
      if (!userId) {
        clearFormFields();
        return;
      }

      const normMode = normalizePMEntryType(mode);
      const cleanDate = String(params.entryDate || '').trim();
      const targetPeriod =
        normMode === 'weekly' && params.periodId
          ? periods.find((p) => p.id === params.periodId)
          : undefined;
      const targetMonth = params.month || targetPeriod?.month || selectedMonth;
      const targetYear = params.year || targetPeriod?.year || selectedYear;

      if (normMode === 'weekly' && !params.periodId) {
        clearFormFields();
        return;
      }
      if (normMode === 'daily' && !cleanDate) {
        clearFormFields();
        return;
      }

      const syncKey =
        normMode === 'daily'
          ? `${userId}_daily_${cleanDate}`
          : normMode === 'monthly'
          ? `${userId}_monthly_${targetMonth}_${targetYear}`
          : `${userId}_weekly_${params.periodId}`;
      lastSyncKey.current = syncKey;

      const targetUserObj =
        allUsers.find((u) => u.uid === userId || u.userId === userId) ||
        (currentUser?.uid === userId ? currentUser : null);
      const candidateUserIds = [userId, targetUserObj?.uid, targetUserObj?.userId]
        .filter(Boolean)
        .map((id) => String(id).toLowerCase());

      // 1. Fast local records check (strictly isolated by entryType)
      const localMatch = records.find((r) => {
        if (normalizePMEntryType(r.entryType) !== normMode) return false;

        const rUid = String(r.userId || '').trim().toLowerCase();
        const rName = String(r.userName || '').trim().toLowerCase();
        const userMatches =
          candidateUserIds.includes(rUid) ||
          (Boolean(targetUserObj?.name && rName) && rName === targetUserObj!.name.toLowerCase());
        if (!userMatches) return false;

        if (normMode === 'daily') {
          return String(r.entryDate || r.startDate || '').trim() === cleanDate;
        }
        if (normMode === 'monthly') {
          return (
            Boolean(r.month && targetMonth && r.month.toLowerCase() === targetMonth.toLowerCase()) &&
            Number(r.year) === Number(targetYear)
          );
        }

        const rPeriodId = String(r.periodId || '').trim().toLowerCase();
        const periodIdMatches = Boolean(params.periodId && rPeriodId === params.periodId.toLowerCase());
        const periodContextMatches = Boolean(
          targetPeriod &&
            r.month &&
            r.year &&
            r.weekName &&
            r.month.toLowerCase() === targetPeriod.month.toLowerCase() &&
            Number(r.year) === Number(targetPeriod.year) &&
            r.weekName.toLowerCase() === targetPeriod.weekName.toLowerCase()
        );

        return periodIdMatches || periodContextMatches;
      });

      if (localMatch) {
        populateFromRecord(localMatch);
        return;
      }

      // 2. Direct backend database query
      setIsCheckingRecord(true);
      try {
        const lookupPeriodId =
          normMode === 'daily'
            ? `daily_${cleanDate}`
            : normMode === 'monthly'
            ? `monthly_${targetYear}_${String(targetMonth).toLowerCase()}`
            : params.periodId || '';

        const dbMatch = await DataService.findExistingRecord(
          candidateUserIds,
          lookupPeriodId,
          {
            entryType: normMode,
            entryDate: normMode === 'daily' ? cleanDate : undefined,
            month: targetMonth,
            year: targetYear,
            weekName: targetPeriod?.weekName,
          },
          targetUserObj?.name,
          targetUserObj?.profileCode
        );

        if (lastSyncKey.current === syncKey) {
          if (dbMatch) {
            populateFromRecord(dbMatch);
          } else {
            clearFormFields();
          }
        }
      } catch (err) {
        console.warn('Error checking existing performance record:', err);
        if (lastSyncKey.current === syncKey) {
          clearFormFields();
        }
      } finally {
        if (lastSyncKey.current === syncKey) {
          setIsCheckingRecord(false);
        }
      }
    },
    [periods, allUsers, currentUser, records, selectedMonth, selectedYear, populateFromRecord, clearFormFields]
  );

  // Weekly periods (only unlocked weekly periods are selectable in Weekly mode)
  const weeklyPeriods = useMemo(() => {
    return periods.filter((p) => normalizePMEntryType(p.periodType) === 'weekly');
  }, [periods]);

  const unlockedPeriods = useMemo(() => {
    return weeklyPeriods.filter((p) => p.status !== 'locked');
  }, [weeklyPeriods]);

  // Derived calendar windows for Daily & Monthly modes
  const dailyWeekInfo = useMemo(() => getMondayToSundayWeekRange(entryDate || getTodayISODate()), [entryDate]);
  const monthlyRangeInfo = useMemo(
    () => getMonthDateRange(entryMonth || selectedMonth, entryYear || selectedYear),
    [entryMonth, entryYear, selectedMonth, selectedYear]
  );

  const yearOptions = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const set = new Set<number>([nowYear - 1, nowYear, nowYear + 1, selectedYear, entryYear]);
    periods.forEach((p) => {
      if (p.year) set.add(Number(p.year));
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [periods, selectedYear, entryYear]);

  // Sort unlocked periods to find the latest available unlocked week
  const getLatestUnlockedPeriod = useCallback((periodList: PerformancePeriod[]): PerformancePeriod | null => {
    if (periodList.length === 0) return null;
    return [...periodList].sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      if (b.weekNumber !== a.weekNumber) return b.weekNumber - a.weekNumber;
      return (b.startDate || '').localeCompare(a.startDate || '');
    })[0];
  }, []);

  // Format week label to display date range and week name
  const formatPeriodLabel = useCallback((p: PerformancePeriod, hasData: boolean) => {
    let dateStr = '';
    if (p.startDate && p.endDate) {
      try {
        const s = new Date(p.startDate);
        const e = new Date(p.endDate);
        if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
          const sStr = s.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
          const eStr = e.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          dateStr = `${sStr} – ${eStr}`;
        } else {
          dateStr = `${p.startDate} – ${p.endDate}`;
        }
      } catch {
        dateStr = `${p.startDate} – ${p.endDate}`;
      }
    }
    const mainLabel = dateStr ? `${dateStr} (${p.weekName})` : `${p.weekName} - ${p.month} ${p.year}`;
    return `${mainLabel}${hasData ? ' • [Existing Data]' : ''}`;
  }, []);

  // Initialize form when modal opens
  useEffect(() => {
    if (isDataEntryModalOpen) {
      setValidationError(null);
      setTeamFilter('all');

      const availableUnlocked = periods.filter(
        (p) => normalizePMEntryType(p.periodType) === 'weekly' && p.status !== 'locked'
      );

      if (editingRecord) {
        const recMode = normalizePMEntryType(editingRecord.entryType);
        setEntryType(recMode);
        setSelectedUserId(editingRecord.userId);

        if (recMode === 'daily') {
          const recDate = editingRecord.entryDate || editingRecord.startDate || getTodayISODate();
          setEntryDate(recDate);
          setEntryMonth(editingRecord.month || selectedMonth);
          setEntryYear(editingRecord.year || selectedYear);
          populateFromRecord(editingRecord);
          lastSyncKey.current = `${editingRecord.userId}_daily_${recDate}`;
          return;
        }

        if (recMode === 'monthly') {
          const mName = editingRecord.month || selectedMonth;
          const mYear = editingRecord.year || selectedYear;
          setEntryMonth(mName);
          setEntryYear(mYear);
          populateFromRecord(editingRecord);
          lastSyncKey.current = `${editingRecord.userId}_monthly_${mName}_${mYear}`;
          return;
        }

        // Weekly editing record
        const matchingUnlocked = availableUnlocked.find(
          (p) =>
            p.id.toLowerCase() === (editingRecord.periodId || '').toLowerCase() ||
            (p.month?.toLowerCase() === editingRecord.month?.toLowerCase() &&
              Number(p.year) === Number(editingRecord.year) &&
              p.weekName?.toLowerCase() === editingRecord.weekName?.toLowerCase())
        );

        if (matchingUnlocked) {
          setSelectedPeriodId(matchingUnlocked.id);
          populateFromRecord(editingRecord);
          lastSyncKey.current = `${editingRecord.userId}_weekly_${matchingUnlocked.id}`;
          return;
        } else {
          const latestPeriod = getLatestUnlockedPeriod(availableUnlocked);
          const initialPeriodId = latestPeriod?.id || '';
          const initialUserId = editingRecord.userId || currentUser?.uid || '';
          setSelectedPeriodId(initialPeriodId);
          if (initialUserId && initialPeriodId) {
            checkExistingRecord(initialUserId, 'weekly', { periodId: initialPeriodId });
          } else {
            clearFormFields();
          }
          return;
        }
      }

      // Creating new entry
      const initialMode: PMPeriodType = normalizePMEntryType(selectedPeriodType);
      const initialDate =
        selectedDate && selectedDate !== 'all' ? selectedDate : getTodayISODate();
      const initialMonth = selectedMonth || MONTH_NAMES[new Date().getMonth()];
      const initialYear = selectedYear || new Date().getFullYear();

      setEntryType(initialMode);
      setEntryDate(initialDate);
      setEntryMonth(initialMonth);
      setEntryYear(initialYear);

      const defaultUser =
        eligibleUsers.find((u) => u.uid === currentUser?.uid) || eligibleUsers[0] || currentUser;
      const initialUserId = defaultUser?.uid || '';
      setSelectedUserId(initialUserId);

      let selectedTargetPeriod: PerformancePeriod | undefined;
      if (targetPeriodIdForEntry) {
        selectedTargetPeriod = availableUnlocked.find(
          (p) => p.id.toLowerCase() === targetPeriodIdForEntry.toLowerCase()
        );
      }
      if (!selectedTargetPeriod) {
        const monthUnlocked = availableUnlocked.filter(
          (p) => p.month.toLowerCase() === initialMonth.toLowerCase() && Number(p.year) === Number(initialYear)
        );
        selectedTargetPeriod =
          getLatestUnlockedPeriod(monthUnlocked.length > 0 ? monthUnlocked : availableUnlocked) ||
          availableUnlocked[0];
      }
      const initialPeriodId = selectedTargetPeriod?.id || '';
      setSelectedPeriodId(initialPeriodId);

      if (initialUserId) {
        if (initialMode === 'daily') {
          checkExistingRecord(initialUserId, 'daily', { entryDate: initialDate });
        } else if (initialMode === 'monthly') {
          checkExistingRecord(initialUserId, 'monthly', { month: initialMonth, year: initialYear });
        } else if (initialPeriodId) {
          checkExistingRecord(initialUserId, 'weekly', { periodId: initialPeriodId });
        } else {
          clearFormFields();
        }
      } else {
        clearFormFields();
      }
    } else {
      lastSyncKey.current = '';
      setActiveExistingRecord(null);
    }
  }, [
    isDataEntryModalOpen,
    editingRecord,
    targetPeriodIdForEntry,
    currentUser,
    eligibleUsers,
    periods,
    selectedMonth,
    selectedYear,
    selectedPeriodType,
    selectedDate,
    populateFromRecord,
    clearFormFields,
    checkExistingRecord,
    getLatestUnlockedPeriod,
  ]);

  // Guard to ensure selectedPeriodId stays on an unlocked weekly period when in Weekly mode
  useEffect(() => {
    if (!isDataEntryModalOpen || entryType !== 'weekly') return;
    const availableUnlocked = periods.filter(
      (p) => normalizePMEntryType(p.periodType) === 'weekly' && p.status !== 'locked'
    );
    if (availableUnlocked.length === 0) {
      if (selectedPeriodId !== '') {
        setSelectedPeriodId('');
        clearFormFields();
      }
      return;
    }

    const isCurrentSelectedUnlocked = availableUnlocked.some((p) => p.id === selectedPeriodId);
    if (!isCurrentSelectedUnlocked) {
      const monthUnlocked = availableUnlocked.filter(
        (p) => p.month.toLowerCase() === selectedMonth.toLowerCase() && Number(p.year) === Number(selectedYear)
      );
      const fallbackPeriod =
        getLatestUnlockedPeriod(monthUnlocked.length > 0 ? monthUnlocked : availableUnlocked) ||
        availableUnlocked[0];
      if (fallbackPeriod) {
        setSelectedPeriodId(fallbackPeriod.id);
        const uId = selectedUserId || currentUser?.uid || '';
        if (uId && fallbackPeriod.id) {
          checkExistingRecord(uId, 'weekly', { periodId: fallbackPeriod.id });
        }
      }
    }
  }, [
    periods,
    isDataEntryModalOpen,
    entryType,
    selectedPeriodId,
    selectedMonth,
    selectedYear,
    selectedUserId,
    currentUser,
    getLatestUnlockedPeriod,
    checkExistingRecord,
    clearFormFields,
  ]);

  const triggerRecordLookup = useCallback(
    (uId: string, mode: PMPeriodType, pId = selectedPeriodId, dStr = entryDate, mStr = entryMonth, yNum = entryYear) => {
      if (!uId) return;
      if (mode === 'daily') {
        checkExistingRecord(uId, 'daily', { entryDate: dStr });
      } else if (mode === 'monthly') {
        checkExistingRecord(uId, 'monthly', { month: mStr, year: yNum });
      } else if (pId) {
        checkExistingRecord(uId, 'weekly', { periodId: pId });
      } else {
        clearFormFields();
      }
    },
    [selectedPeriodId, entryDate, entryMonth, entryYear, checkExistingRecord, clearFormFields]
  );

  const handleEntryTypeChange = (nextMode: PMPeriodType) => {
    if (editingRecord) return; // Lock entryType when editing a specific existing record
    setEntryType(nextMode);
    setValidationError(null);
    triggerRecordLookup(selectedUserId, nextMode, selectedPeriodId, entryDate, entryMonth, entryYear);
  };

  const handleUserChange = (newUserId: string) => {
    setSelectedUserId(newUserId);
    setValidationError(null);
    triggerRecordLookup(newUserId, entryType);
  };

  const handleTeamFilterChange = (newTeamId: string) => {
    setTeamFilter(newTeamId);
    setValidationError(null);
    const matching =
      newTeamId === 'all'
        ? eligibleUsers
        : eligibleUsers.filter((u) => resolveUserTeamId(u, teams) === newTeamId);
    if (matching.length > 0) {
      const stillMatches = matching.some((u) => u.uid === selectedUserId || u.userId === selectedUserId);
      if (!stillMatches) {
        const nextUid = matching[0].uid;
        setSelectedUserId(nextUid);
        triggerRecordLookup(nextUid, entryType);
      }
    }
  };

  const handlePeriodChange = (newPeriodId: string) => {
    setSelectedPeriodId(newPeriodId);
    setValidationError(null);
    if (selectedUserId && newPeriodId) {
      checkExistingRecord(selectedUserId, 'weekly', { periodId: newPeriodId });
    }
  };

  const handleDailyDateChange = (newDate: string) => {
    setEntryDate(newDate);
    setValidationError(null);
    if (selectedUserId && newDate) {
      checkExistingRecord(selectedUserId, 'daily', { entryDate: newDate });
    }
  };

  const handleMonthlySelectionChange = (newMonth: string, newYear: number) => {
    setEntryMonth(newMonth);
    setEntryYear(newYear);
    setValidationError(null);
    if (selectedUserId) {
      checkExistingRecord(selectedUserId, 'monthly', { month: newMonth, year: newYear });
    }
  };

  const currentPeriod = weeklyPeriods.find((p) => p.id === selectedPeriodId);

  const isPeriodContextLocked = useMemo(() => {
    if (entryType === 'daily') {
      if (!entryDate) return false;
      return isEntryLocked({
        entryType: 'daily',
        periodId: `daily_${entryDate}`,
        month: dailyWeekInfo.month,
        year: dailyWeekInfo.year,
        entryDate,
      });
    }
    if (entryType === 'monthly') {
      return isEntryLocked({
        entryType: 'monthly',
        periodId: `monthly_${entryYear}_${entryMonth.toLowerCase()}`,
        month: entryMonth,
        year: entryYear,
      });
    }
    return !currentPeriod || currentPeriod.status === 'locked';
  }, [entryType, entryDate, dailyWeekInfo, entryMonth, entryYear, currentPeriod, isEntryLocked]);

  const isRecordApprovalLocked = useMemo(() => {
    if (!activeExistingRecord) return false;
    if (!activeExistingRecord.isLocked && activeExistingRecord.approvalStatus !== 'approved') {
      return false;
    }
    return !isSuperAdmin && !hasPermission('pm.week_lock', 'manage') && !hasPermission('pm.submissions', 'approve');
  }, [activeExistingRecord, isSuperAdmin, hasPermission]);

  const isLocked = isPeriodContextLocked || isRecordApprovalLocked;

  // Target User (scoped by permissions)
  const targetUser = useMemo(() => {
    if (!canSelectOtherUsers) return currentUser;
    return (
      eligibleUsers.find((u) => u.uid === selectedUserId || u.userId === selectedUserId) ||
      scopedUsers.find((u) => u.uid === selectedUserId || u.userId === selectedUserId) ||
      eligibleUsers[0] ||
      currentUser
    );
  }, [canSelectOtherUsers, eligibleUsers, scopedUsers, selectedUserId, currentUser]);

  // Resolve target employee's Team, Team ID & Profile dynamically
  const targetTeamCode = useMemo(
    () => (targetUser ? resolveUserTeam(targetUser, teams) : activeTeams[0]?.code || ''),
    [targetUser, teams, activeTeams]
  );
  const targetTeamId = useMemo(
    () => (targetUser ? resolveUserTeamId(targetUser, teams) : activeTeams[0]?.id || ''),
    [targetUser, teams, activeTeams]
  );
  const resolvedTeam = useMemo(
    () => teams.find((t) => t.id === targetTeamId),
    [teams, targetTeamId]
  );
  const targetProfile = useMemo(
    () =>
      targetUser
        ? resolveUserProfileCode(
            {
              profileCode: targetUser.profileCode,
              team: targetTeamCode,
              teamId: targetTeamId,
              department: targetUser.department,
            },
            teams,
            profiles
          )
        : '',
    [targetUser, targetTeamCode, targetTeamId, teams, profiles]
  );

  // Dynamically load active positive & negative KPIs configured for targetUser's Team & Profile
  const applicableKPIs = useMemo(() => {
    if (!targetUser) return [];
    return getKPIsForUser(
      kpis,
      {
        team: targetTeamCode,
        teamId: targetTeamId,
        department: targetUser.department,
        profileCode: targetProfile,
      },
      teams
    );
  }, [kpis, targetUser, targetTeamCode, targetTeamId, targetProfile, teams]);

  const applicableNegativeKPIs = useMemo(() => {
    if (!targetUser) return [];
    return getNegativeKPIsForUser(
      kpis,
      {
        team: targetTeamCode,
        teamId: targetTeamId,
        department: targetUser.department,
        profileCode: targetProfile,
      },
      teams
    );
  }, [kpis, targetUser, targetTeamCode, targetTeamId, targetProfile, teams]);

  const hasFrozenNegativeSnapshot = Boolean(
    activeExistingRecord && Array.isArray(activeExistingRecord.negativeKpiSnapshot)
  );
  const isLegacyPreNegativeRecord = Boolean(
    activeExistingRecord &&
      activeExistingRecord.negativeKpiSnapshot === undefined &&
      activeExistingRecord.totalPenalty === undefined &&
      !activeExistingRecord.negativeMetrics
  );

  // Preserve the record's submitted Negative KPI snapshot rules during edits unless Super Admin explicitly opts in
  const effectiveNegativeKPIs = useMemo(() => {
    if (activeExistingRecord && !(isSuperAdmin && applyLatestNegativeRules)) {
      if (Array.isArray(activeExistingRecord.negativeKpiSnapshot)) {
        return snapshotToKPIConfigs(activeExistingRecord.negativeKpiSnapshot, kpis);
      }
      if (isLegacyPreNegativeRecord) {
        return [];
      }
    }
    return applicableNegativeKPIs;
  }, [
    activeExistingRecord,
    isSuperAdmin,
    applyLatestNegativeRules,
    isLegacyPreNegativeRecord,
    kpis,
    applicableNegativeKPIs,
  ]);

  const getNegInputValue = useCallback(
    (kpi: KPIConfig): string => {
      if (negativeValues[kpi.key] !== undefined) return negativeValues[kpi.key];
      if (negativeValues[kpi.id] !== undefined) return negativeValues[kpi.id];
      return '';
    },
    [negativeValues]
  );

  const handleNegativeMetricChange = useCallback((kpi: KPIConfig, val: string) => {
    setNegativeValues((prev) => ({
      ...prev,
      [kpi.key]: val,
      [kpi.id]: val,
    }));
  }, []);

  // Helper to read raw string value for a KPI
  const getMetricInputValue = useCallback(
    (kpi: KPIConfig): string => {
      if (metricValues[kpi.key] !== undefined) return metricValues[kpi.key];
      if (metricValues[kpi.id] !== undefined) return metricValues[kpi.id];
      switch (kpi.key) {
        case 'projectClosed':
          return projectClosed;
        case 'revenueGenerated':
          return revenueGenerated;
        case 'upsells':
          return upsells;
        case 'clientRating':
          return clientRating;
        case 'followupsCompleted':
          return followupsCompleted;
        case 'repeatClients':
          return repeatClients;
        default:
          return '';
      }
    },
    [
      metricValues,
      projectClosed,
      revenueGenerated,
      upsells,
      clientRating,
      followupsCompleted,
      repeatClients,
    ]
  );

  // Live Score Calculation over applicableKPIs + Negative KPI penalty deduction
  const liveCalculations = useMemo(() => {
    let positiveScore = 0;
    const details: Record<string, { ach: number; score: number; target: number; weight: number }> = {};

    const activeMonthForTarget =
      entryType === 'daily'
        ? dailyWeekInfo.month
        : entryType === 'monthly'
        ? entryMonth
        : currentPeriod?.month || selectedMonth;
    const activeYearForTarget =
      entryType === 'daily'
        ? dailyWeekInfo.year
        : entryType === 'monthly'
        ? entryYear
        : currentPeriod?.year || selectedYear;

    applicableKPIs.forEach((kpi) => {
      const isRatingMetric = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');
      const rawStr = getMetricInputValue(kpi);
      const val = sanitizeNumber(rawStr, isRatingMetric && (kpi.max || 5) <= 5);
      const effectiveTarget = getEffectiveKPITarget(kpi, {
        month: activeMonthForTarget,
        year: activeYearForTarget,
        periodId: entryType === 'weekly' ? selectedPeriodId || undefined : 'all',
        periodType: entryType,
        entryDate: entryType === 'daily' ? entryDate : undefined,
        weekName: entryType === 'weekly' ? currentPeriod?.weekName : undefined,
        team: targetTeamCode,
        teamId: targetTeamId,
        profileCode: targetProfile,
        isWeekly: entryType === 'weekly',
      });

      const { capped } = calculateAchievementPercentage(
        val,
        effectiveTarget,
        settings.achievementCap,
        kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped'),
        kpi.max
      );
      const score = calculateKPIScore(capped, kpi.weight);
      positiveScore += score;
      details[kpi.id] = {
        ach: capped,
        score,
        target: effectiveTarget,
        weight: kpi.weight,
      };
    });

    const cleanPosScore = Math.round(positiveScore * 100) / 100;
    const negMetrics: Record<string, number> = {};
    effectiveNegativeKPIs.forEach((nkpi) => {
      negMetrics[nkpi.key] = sanitizeNumber(getNegInputValue(nkpi));
    });

    const negComputed = buildNegativeKpiSnapshot(negMetrics, effectiveNegativeKPIs, cleanPosScore);
    const finalScore = Math.max(
      0,
      Math.min(cleanPosScore, Math.round((cleanPosScore - negComputed.totalPenalty) * 100) / 100)
    );
    const dec = settings.scoreDecimalPlaces ?? 2;

    return {
      positiveScore: cleanPosScore,
      positiveScoreDisplay: cleanPosScore.toFixed(dec),
      cancellationPenalty: negComputed.cancellationPenalty,
      reviewPenalty: negComputed.reviewPenalty,
      otherPenalty: negComputed.otherPenalty,
      totalPenalty: negComputed.totalPenalty,
      negativeSnapshot: negComputed.snapshot as NegativeKPISnapshotEntry[],
      negativeBreakdown: negComputed.breakdown as NegativeKPIScoreBreakdown[],
      negativeMetrics: negMetrics,
      finalScore,
      totalScore: finalScore,
      totalScoreDisplay: finalScore.toFixed(dec),
      details,
    };
  }, [
    applicableKPIs,
    effectiveNegativeKPIs,
    getMetricInputValue,
    getNegInputValue,
    entryType,
    entryDate,
    entryMonth,
    entryYear,
    dailyWeekInfo,
    currentPeriod,
    selectedMonth,
    selectedYear,
    selectedPeriodId,
    targetTeamCode,
    targetTeamId,
    targetProfile,
    settings,
  ]);

  if (!isDataEntryModalOpen) return null;

  const getKpiVisualMeta = (kpi: KPIConfig) => {
    switch (kpi.key) {
      case 'projectClosed':
        return { icon: Briefcase, iconCls: 'text-orange-300', inputCls: 'text-white' };
      case 'revenueGenerated':
        return { icon: DollarSign, iconCls: 'text-emerald-300', inputCls: 'text-emerald-300' };
      case 'upsells':
        return { icon: TrendingUp, iconCls: 'text-cyan-300', inputCls: 'text-cyan-300' };
      case 'clientRating':
        return { icon: Star, iconCls: 'text-amber-300 fill-amber-300', inputCls: 'text-amber-300' };
      case 'followupsCompleted':
        return { icon: Users, iconCls: 'text-purple-300', inputCls: 'text-purple-300' };
      case 'repeatClients':
        return { icon: Repeat, iconCls: 'text-pink-300', inputCls: 'text-pink-300' };
      default:
        return kpi.isCurrency
          ? { icon: DollarSign, iconCls: 'text-emerald-300', inputCls: 'text-emerald-300' }
          : kpi.isRating || kpi.scoringMethod === 'rating_scale'
          ? { icon: Star, iconCls: 'text-amber-300 fill-amber-300', inputCls: 'text-amber-300' }
          : { icon: Target, iconCls: 'text-lime-300', inputCls: 'text-white' };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (entryType === 'daily' && !entryDate) {
      setValidationError('Please select a valid performance date.');
      return;
    }

    if (entryType === 'weekly') {
      if (unlockedPeriods.length === 0) {
        setValidationError('No unlocked weeks are currently available for performance submission.');
        return;
      }
      if (!selectedPeriodId || !currentPeriod) {
        setValidationError('Please select an unlocked performance period/week.');
        return;
      }
    }

    if (!targetUser) {
      setValidationError('Please select a team member.');
      return;
    }

    if (isLocked) {
      setValidationError(
        isRecordApprovalLocked
          ? 'This performance submission is approved or locked and can no longer be edited.'
          : entryType === 'daily'
          ? 'This date or its parent period is locked and performance submission is not allowed.'
          : entryType === 'monthly'
          ? 'This month is locked and performance submission is not allowed.'
          : 'This week is locked and performance submission is no longer allowed.'
      );
      return;
    }

    if (applicableKPIs.length === 0) {
      setValidationError('No active KPIs are configured for this employee team/profile.');
      return;
    }

    // Validate rating-scale KPIs (0 - maxScale)
    for (const kpi of applicableKPIs) {
      const isRatingMetric = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');
      if (!isRatingMetric) continue;
      const rawStr = getMetricInputValue(kpi);
      const maxVal = kpi.max && kpi.max > 0 ? kpi.max : 5;
      if (rawStr !== '') {
        const numVal = Number(rawStr);
        if (isNaN(numVal) || numVal < (kpi.min ?? 0) || numVal > maxVal) {
          setValidationError(`${kpi.name} must be between ${kpi.min ?? 0} and ${maxVal}`);
          return;
        }
      }
    }

    setIsSubmitting(true);

    // Build dynamic metrics map & immutable kpiSnapshot
    const metricsPayload: Record<string, number> = {};
    const snapshot: KPISnapshotEntry[] = [];

    applicableKPIs.forEach((kpi) => {
      const isRatingMetric = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');
      const rawStr = getMetricInputValue(kpi);
      const numericVal = sanitizeNumber(rawStr, isRatingMetric && (kpi.max || 5) <= 5);
      metricsPayload[kpi.key] = numericVal;
      metricsPayload[kpi.id] = numericVal;

      const calc = liveCalculations.details[kpi.id];
      snapshot.push({
        kpiId: kpi.id,
        key: kpi.key,
        name: kpi.name,
        unit: kpi.unit,
        weight: kpi.weight,
        target: calc?.target ?? kpi.weeklyTarget ?? kpi.defaultTarget,
        scoringMethod: kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped'),
        actual: numericVal,
        score: calc?.score ?? 0,
      });
    });

    const getLegacyNumber = (key: (typeof LEGACY_KEYS)[number], isRating = false) => {
      const matched = applicableKPIs.some((k) => k.key === key);
      if (matched && metricsPayload[key] !== undefined) {
        return metricsPayload[key];
      }
      // Preserve explicit zero if KPI is not part of this team/profile's active KPI set
      if (!matched) return 0;
      return sanitizeNumber(metricValues[key], isRating);
    };

    const resolvedPeriodId =
      entryType === 'daily'
        ? `daily_${entryDate}`
        : entryType === 'monthly'
        ? `monthly_${entryYear}_${entryMonth.toLowerCase()}`
        : selectedPeriodId;

    const resolvedMonth =
      entryType === 'daily'
        ? dailyWeekInfo.month
        : entryType === 'monthly'
        ? entryMonth
        : currentPeriod?.month || selectedMonth;

    const resolvedYear =
      entryType === 'daily'
        ? dailyWeekInfo.year
        : entryType === 'monthly'
        ? entryYear
        : currentPeriod?.year || selectedYear;

    const resolvedWeekName =
      entryType === 'daily'
        ? `Daily (${formatISODateShort(entryDate)})`
        : entryType === 'monthly'
        ? 'Full Month'
        : currentPeriod?.weekName || 'Week 1';

    const resolvedStartDate =
      entryType === 'daily'
        ? entryDate
        : entryType === 'monthly'
        ? monthlyRangeInfo.startDate
        : currentPeriod?.startDate;

    const resolvedEndDate =
      entryType === 'daily'
        ? entryDate
        : entryType === 'monthly'
        ? monthlyRangeInfo.endDate
        : currentPeriod?.endDate;

    const targetRecordId = activeExistingRecord?.id || editingRecord?.id;
    const record: PerformanceRecord = {
      id: targetRecordId || `rec_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      userId: targetUser.uid,
      userName: targetUser.name,
      teamId: targetTeamId,
      teamName: resolvedTeam?.name || targetTeamCode,
      department: targetUser.department || resolvedTeam?.name || targetTeamCode,
      profileCode:
        targetProfile || activeExistingRecord?.profileCode || editingRecord?.profileCode || '',
      entryType,
      ...(entryType === 'daily' ? { entryDate } : {}),
      ...(resolvedStartDate ? { startDate: resolvedStartDate } : {}),
      ...(resolvedEndDate ? { endDate: resolvedEndDate } : {}),
      periodId: resolvedPeriodId,
      month: resolvedMonth,
      year: resolvedYear,
      weekName: resolvedWeekName,
      projectClosed: getLegacyNumber('projectClosed'),
      revenueGenerated: getLegacyNumber('revenueGenerated'),
      upsells: getLegacyNumber('upsells'),
      clientRating: getLegacyNumber('clientRating', true),
      followupsCompleted: getLegacyNumber('followupsCompleted'),
      repeatClients: getLegacyNumber('repeatClients'),
      metrics: metricsPayload,
      kpiSnapshot: snapshot,
      ...(effectiveNegativeKPIs.length > 0 || hasFrozenNegativeSnapshot || (isSuperAdmin && applyLatestNegativeRules)
        ? {
            negativeMetrics: liveCalculations.negativeMetrics,
            negativeKpiSnapshot: liveCalculations.negativeSnapshot,
            positiveScore: liveCalculations.positiveScore,
            cancellationPenalty: liveCalculations.cancellationPenalty,
            reviewPenalty: liveCalculations.reviewPenalty,
            otherPenalty: liveCalculations.otherPenalty,
            totalPenalty: liveCalculations.totalPenalty,
            finalScore: liveCalculations.finalScore,
          }
        : {
            positiveScore: liveCalculations.positiveScore,
            finalScore: liveCalculations.positiveScore,
          }),
      notes: notes.trim(),
      submittedBy: currentUser?.userId || currentUser?.email || 'member',
      createdAt: activeExistingRecord?.createdAt || editingRecord?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const success = await savePerformanceRecord(record, {
      applyLatestNegativeRules: Boolean(isSuperAdmin && applyLatestNegativeRules),
    });
    setIsSubmitting(false);

    if (success) {
      closeDataEntryModal();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
      onClick={closeDataEntryModal}
    >
      <div
        className="relative w-full max-w-2xl max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-slate-900 border border-slate-750 rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex-shrink-0 flex items-center justify-between p-4 sm:p-6 border-b border-slate-750 bg-slate-950 z-10">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-xl border ${
                activeExistingRecord
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-orange-500/20 text-orange-300 border-orange-500/40'
              }`}
            >
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {activeExistingRecord
                  ? `Edit ${entryType === 'daily' ? 'Daily' : entryType === 'monthly' ? 'Monthly' : 'Weekly'} Performance`
                  : `Log ${entryType === 'daily' ? 'Daily' : entryType === 'monthly' ? 'Monthly' : 'Weekly'} Performance`}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {resolvedTeam?.name || targetTeamCode} · {targetProfile} Profile KPIs (Empty values default to 0)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeDataEntryModal}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Container with scrollable body and pinned footer */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
            {validationError && (
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Period Type Selector (Daily / Weekly / Monthly) */}
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Performance Period Type
                </span>
                {editingRecord && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-800 text-slate-400">
                    Period Type Locked on Edit
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'daily', label: 'Daily', sub: 'Specific Date', icon: Calendar },
                  { id: 'weekly', label: 'Weekly', sub: 'Mon – Sun', icon: CalendarDays },
                  { id: 'monthly', label: 'Monthly', sub: 'Full Month', icon: CalendarRange },
                ] as const).map((opt) => {
                  const Icon = opt.icon;
                  const active = entryType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(editingRecord)}
                      onClick={() => handleEntryTypeChange(opt.id)}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-orange-500/20 border-orange-500 text-white shadow-sm'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                      } ${editingRecord ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-orange-400' : 'text-slate-500'}`} />
                      <div className="min-w-0">
                        <span className="block text-xs font-black leading-tight">{opt.label}</span>
                        <span className="block text-[10px] text-slate-400 leading-tight truncate">{opt.sub}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {isLocked && (
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-semibold">
                <Lock className="w-4 h-4 shrink-0 text-amber-300" />
                <span>
                  {isRecordApprovalLocked
                    ? 'This submission is approved or locked and can no longer be edited.'
                    : entryType === 'daily'
                    ? 'This date or its parent period is locked and daily performance submission is disabled.'
                    : entryType === 'monthly'
                    ? 'This month is locked and monthly performance submission is disabled.'
                    : unlockedPeriods.length === 0
                    ? 'No unlocked weeks are currently available for weekly submission (switch to Daily or Monthly if open).'
                    : 'This week is locked and performance submission is no longer allowed.'}
                </span>
              </div>
            )}

            {/* Optional Team Filter when authorized to submit for multiple teams */}
            {canSelectOtherUsers && activeTeams.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Filter Employee by Team
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTeamFilterChange('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      teamFilter === 'all'
                        ? 'bg-orange-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    All Teams
                  </button>
                  {activeTeams
                    .filter((t) => eligibleUsers.some((u) => resolveUserTeamId(u, teams) === t.id))
                    .map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => handleTeamFilterChange(t.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          teamFilter === t.id
                            ? 'bg-orange-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {t.name}
                      </button>
                    ))}
                </div>
              </div>
            )}

            {/* Period & Member Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Team Member Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-1.5">
                  Team Member
                </label>
                {canSelectOtherUsers ? (
                  <select
                    value={selectedUserId}
                    onChange={(e) => handleUserChange(e.target.value)}
                    aria-label="Select Team Member"
                    disabled={entryType === 'weekly' && unlockedPeriods.length === 0}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-orange-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {filteredSelectableUsers.map((user) => {
                      const uTeam = resolveUserTeam(user, teams);
                      const uProf = resolveUserProfileCode(user, teams, profiles);
                      return (
                        <option key={user.uid} value={user.uid}>
                          {user.name} ({uTeam} · {uProf})
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <div className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white flex items-center justify-between">
                    <span>{currentUser?.name}</span>
                    <span className="text-[11px] font-mono text-orange-300 font-bold">
                      {targetTeamCode} · {targetProfile}
                    </span>
                  </div>
                )}
              </div>

              {/* Dynamic Period Selector */}
              {entryType === 'daily' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-1.5">
                    Performance Date
                  </label>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => handleDailyDateChange(e.target.value)}
                    aria-label="Select Performance Date"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-orange-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1.5 flex items-center justify-between">
                    <span>Selected: <strong className="text-slate-200">{formatISODateShort(entryDate)}</strong></span>
                    <span>Week: {dailyWeekInfo.dateRangeLabel}</span>
                  </p>
                </div>
              ) : entryType === 'monthly' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-1.5">
                    Performance Month &amp; Year
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={entryMonth}
                      onChange={(e) => handleMonthlySelectionChange(e.target.value, entryYear)}
                      aria-label="Select Performance Month"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
                    >
                      {MONTH_NAMES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      value={entryYear}
                      onChange={(e) => handleMonthlySelectionChange(entryMonth, Number(e.target.value))}
                      aria-label="Select Performance Year"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1.5">
                    Range: <strong className="text-slate-200">{monthlyRangeInfo.label}</strong> ({monthlyRangeInfo.daysInMonth} days)
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider mb-1.5">
                    Performance Period / Week (Mon–Sun)
                  </label>
                  {unlockedPeriods.length === 0 ? (
                    <div className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-amber-300 flex items-center gap-2">
                      <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                      <span>No unlocked weeks currently available.</span>
                    </div>
                  ) : (
                    <select
                      value={selectedPeriodId || ''}
                      onChange={(e) => handlePeriodChange(e.target.value)}
                      aria-label="Select Performance Period"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-orange-500 cursor-pointer"
                    >
                      {unlockedPeriods.map((p) => {
                        const hasData = records.some((r) => {
                          if (normalizePMEntryType(r.entryType) !== 'weekly') return false;
                          const rUid = String(r.userId || '').trim().toLowerCase();
                          const userMatches =
                            (targetUser?.uid && rUid === targetUser.uid.toLowerCase()) ||
                            (targetUser?.userId && rUid === targetUser.userId.toLowerCase());
                          const periodMatches =
                            String(r.periodId || '').toLowerCase() === p.id.toLowerCase() ||
                            (r.month?.toLowerCase() === p.month.toLowerCase() &&
                              Number(r.year) === Number(p.year) &&
                              r.weekName?.toLowerCase() === p.weekName.toLowerCase());
                          return userMatches && periodMatches;
                        });
                        return (
                          <option key={p.id} value={p.id}>
                            {formatPeriodLabel(p, hasData)}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              )}
            </div>

            {/* Active Employee Team/Profile & KPI Scope Summary */}
            {targetUser && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="font-bold text-white">{targetUser.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{resolvedTeam?.name || targetTeamCode}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-orange-300 font-bold">{targetProfile} Profile</span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium tabular-nums">
                  {applicableKPIs.length} active KPI{applicableKPIs.length === 1 ? '' : 's'} ({entryType} targets)
                </span>
              </div>
            )}

            {/* Existing Performance Detection Banner */}
            {activeExistingRecord ? (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 shrink-0">
                      <CheckCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-emerald-300">Existing Performance Found</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/25 text-emerald-200 font-mono font-bold">
                          ID: {activeExistingRecord.id}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-200/85 mt-1">
                        Existing {entryType} performance data for <strong className="text-white">{activeExistingRecord.userName}</strong> (
                        {entryType === 'daily'
                          ? formatISODateShort(entryDate)
                          : entryType === 'monthly'
                          ? `${entryMonth} ${entryYear}`
                          : currentPeriod?.weekName || activeExistingRecord.weekName}
                        ) is loaded below. Submitting updates this record cleanly without creating duplicates.
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-wider px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 self-start sm:self-center shrink-0">
                    Edit / Update Mode
                  </span>
                </div>
              </div>
            ) : isCheckingRecord ? (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 flex items-center gap-2 text-xs">
                <Clock className="w-4 h-4 text-orange-400 animate-spin" />
                <span>Checking database for existing {entryType} performance...</span>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-slate-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-orange-400" />
                    <span className="text-xs font-medium text-slate-300">
                      No existing {entryType} record found for{' '}
                      {entryType === 'daily'
                        ? formatISODateShort(entryDate)
                        : entryType === 'monthly'
                        ? `${entryMonth} ${entryYear}`
                        : currentPeriod?.weekName || 'this week'}{' '}
                      — ready for new entry.
                    </span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-slate-800 text-slate-400">
                    New Entry
                  </span>
                </div>
              </div>
            )}

            {/* Dynamic KPI Inputs Grid */}
            {applicableKPIs.length === 0 ? (
              <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-1">
                <p className="text-sm font-bold text-white">No active KPIs assigned to this team/profile.</p>
                <p className="text-xs text-slate-400">
                  Configure KPIs in KPI Configuration for {resolvedTeam?.name || targetTeamCode} / {targetProfile} to enable performance entry.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {applicableKPIs.map((kpi) => {
                  const visual = getKpiVisualMeta(kpi);
                  const Icon = visual.icon;
                  const calc = liveCalculations.details[kpi.id];
                  const effectiveTarget = calc?.target ?? kpi.weeklyTarget ?? kpi.defaultTarget;
                  const isRatingMetric = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');
                  const maxScale = kpi.max && kpi.max > 0 ? kpi.max : 5;
                  const rawVal = getMetricInputValue(kpi);
                  const methodLabel =
                    kpi.scoringMethod && kpi.scoringMethod !== 'percentage_capped'
                      ? SCORING_METHOD_SHORT[kpi.scoringMethod]
                      : null;

                  return (
                    <div key={kpi.id} className="p-4 rounded-2xl bg-slate-950 border border-slate-750 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-200">
                        <span className="flex items-center gap-1.5 truncate">
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${visual.iconCls}`} />
                          <span className="truncate">
                            {kpi.name}
                            {kpi.isCurrency ? ` (${sym})` : isRatingMetric ? ` (0-${maxScale})` : ''}
                          </span>
                        </span>
                        <span className="text-[10px] text-slate-300 font-semibold shrink-0 tabular-nums">
                          {kpi.weight}% · Tgt: {kpi.isCurrency ? `${sym}${effectiveTarget.toLocaleString()}` : effectiveTarget}
                        </span>
                      </label>

                      {isRatingMetric ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={kpi.min ?? 0}
                            max={maxScale}
                            step="0.1"
                            disabled={isLocked}
                            placeholder={`0 - ${maxScale}`}
                            value={rawVal}
                            onChange={(e) => handleMetricChange(kpi.key, e.target.value)}
                            className={`w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-500 tabular-nums ${visual.inputCls}`}
                          />
                          {maxScale <= 5 && (
                            <div className="flex gap-1 shrink-0">
                              {[5, 4, 3].map((r) => (
                                <button
                                  type="button"
                                  key={r}
                                  disabled={isLocked}
                                  onClick={() => handleMetricChange(kpi.key, r.toString())}
                                  className="px-2.5 py-1 bg-slate-800 hover:bg-amber-500/20 text-amber-300 border border-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {r}★
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <input
                          type="number"
                          min={kpi.min ?? 0}
                          step={kpi.isCurrency || kpi.unit === '%' ? 'any' : '1'}
                          disabled={isLocked}
                          placeholder={`Enter ${kpi.unit || 'value'}`}
                          value={rawVal}
                          onChange={(e) => handleMetricChange(kpi.key, e.target.value)}
                          className={`w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-500 tabular-nums ${visual.inputCls}`}
                        />
                      )}

                      <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                        <span>
                          {kpi.unit}
                          {methodLabel ? ` · ${methodLabel}` : ''}
                        </span>
                        <span className="font-semibold text-slate-300">
                          {(calc?.ach ?? 0).toFixed(0)}% · +{(calc?.score ?? 0).toFixed(1)} pts
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Negative KPIs (Penalty Deductions) */}
            {(effectiveNegativeKPIs.length > 0 || (isSuperAdmin && isLegacyPreNegativeRecord && applicableNegativeKPIs.length > 0)) && (
              <div className="p-4 rounded-2xl bg-rose-950/35 border border-rose-500/35 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                    <span className="text-xs font-black text-rose-200 uppercase tracking-wider">
                      Negative KPIs (Penalty Deductions)
                    </span>
                    {activeExistingRecord && (hasFrozenNegativeSnapshot || isLegacyPreNegativeRecord) && !applyLatestNegativeRules && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-amber-300 border border-amber-500/30">
                        Record Rules Locked
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-rose-300 tabular-nums">
                    Total Deduction: -{liveCalculations.totalPenalty.toFixed(2)} pts
                  </span>
                </div>

                {isSuperAdmin && activeExistingRecord && (hasFrozenNegativeSnapshot || isLegacyPreNegativeRecord) && (
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-amber-200 bg-slate-950/70 border border-amber-500/25 rounded-xl px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyLatestNegativeRules}
                      onChange={(e) => setApplyLatestNegativeRules(e.target.checked)}
                      className="rounded border-slate-600 text-amber-400 focus:ring-amber-500"
                    />
                    <span>
                      Super Admin Correction: Recalculate using latest Negative KPI rules
                    </span>
                  </label>
                )}

                {effectiveNegativeKPIs.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {effectiveNegativeKPIs.map((nkpi) => {
                      const calcType = nkpi.calculationType || 'per_occurrence';
                      const pts = sanitizeNumber(nkpi.penaltyPoints);
                      const cap = sanitizeNumber(nkpi.maxPenalty);
                      const cat = inferNegativeCategory(nkpi);
                      const rawVal = getNegInputValue(nkpi);
                      const matchedSnap = liveCalculations.negativeSnapshot.find((s) => s.kpiId === nkpi.id);
                      const deducted = matchedSnap?.penaltyDeducted ?? 0;

                      return (
                        <div key={nkpi.id} className="p-3 rounded-xl bg-slate-950/90 border border-rose-500/25 space-y-1.5">
                          <label className="flex items-center justify-between gap-2 text-xs font-bold text-rose-100">
                            <span className="flex items-center gap-1.5 truncate">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                              <span className="truncate">{nkpi.name}</span>
                            </span>
                            <span className="text-[10px] font-mono text-rose-300 shrink-0 tabular-nums">
                              {calcType === 'fixed_deduction'
                                ? `-${pts} fixed`
                                : calcType === 'percentage'
                                ? `-${pts}%`
                                : `-${pts} pts/${cat === 'cancellation' ? 'cancel' : 'each'}`}
                              {cap > 0 ? ` (max ${cap})` : ''}
                            </span>
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            disabled={isLocked}
                            placeholder={`Count (${nkpi.unit || '0'})`}
                            value={rawVal}
                            onChange={(e) => handleNegativeMetricChange(nkpi, e.target.value)}
                            className="w-full bg-slate-900 border border-rose-500/35 rounded-lg px-3 py-1.5 text-sm font-bold text-rose-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500 tabular-nums"
                          />
                          <div className="flex items-center justify-between text-[10px] tabular-nums">
                            <span className="text-slate-400">{nkpi.unit || 'occurrences'}</span>
                            <span className={deducted > 0 ? 'font-bold text-rose-400' : 'text-slate-500'}>
                              {deducted > 0 ? `-${deducted.toFixed(2)} pts penalty` : '0 pts penalty'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-300">
                    Legacy record from before Negative KPI tracking (0 penalty). Enable the Super Admin option above only if you intentionally want to apply current Negative KPI rules.
                  </p>
                )}
                <p className="text-[10px] text-slate-400">
                  Note: 4-Star &amp; 5-Star reviews carry 0 penalty points. Penalties deduct automatically and Final Score never goes below 0.
                </p>
              </div>
            )}

            {/* Notes / Highlights */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-200 uppercase tracking-wider">
                Notes / Campaign Highlights (Optional)
              </label>
              <input
                type="text"
                disabled={isLocked}
                placeholder="e.g. Major retainer renewal, campaign delivery milestone"
                value={notes || ''}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-500"
              />
            </div>

            {/* Live Preview Score Estimation Box */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-orange-950/50 via-slate-950 to-amber-950/50 border border-orange-500/40 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-orange-300" />
                  <div>
                    <span className="text-xs font-bold text-white block">
                      Final {entryType === 'daily' ? 'Daily' : entryType === 'monthly' ? 'Monthly' : 'Weekly'} Performance Score Preview
                    </span>
                    <span className="text-[10px] text-slate-300 font-medium">
                      {resolvedTeam?.name || targetTeamCode} ({targetProfile}) Positive Score − Negative Penalties
                    </span>
                  </div>
                </div>

                <div className="text-right tabular-nums">
                  <span className="text-2xl font-black text-amber-300">
                    {liveCalculations.totalScoreDisplay}
                  </span>
                  <span className="text-xs font-bold text-slate-400"> / 100</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums pt-2 border-t border-slate-800">
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Positive KPI Score</span>
                  <span className="font-bold text-emerald-300">{liveCalculations.positiveScoreDisplay}</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Cancellation Penalty</span>
                  <span className={liveCalculations.cancellationPenalty > 0 ? 'font-bold text-rose-400' : 'font-bold text-slate-400'}>
                    -{liveCalculations.cancellationPenalty.toFixed(2)}
                  </span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Review Penalty</span>
                  <span className={liveCalculations.reviewPenalty > 0 ? 'font-bold text-rose-400' : 'font-bold text-slate-400'}>
                    -{liveCalculations.reviewPenalty.toFixed(2)}
                  </span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <span className="text-slate-400 block text-[10px]">Total Penalty</span>
                  <span className={liveCalculations.totalPenalty > 0 ? 'font-bold text-rose-300' : 'font-bold text-slate-400'}>
                    -{liveCalculations.totalPenalty.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer Buttons (Pinned) */}
          <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 sm:p-5 border-t border-slate-750 bg-slate-950 z-10">
            <button
              type="button"
              onClick={closeDataEntryModal}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLocked || isSubmitting || applicableKPIs.length === 0}
              className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black transition-all shadow-lg ${
                isLocked || isSubmitting || applicableKPIs.length === 0
                  ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                  : activeExistingRecord
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-emerald-500/30 cursor-pointer'
                  : 'bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-orange-500/30 cursor-pointer'
              }`}
            >
              <Save className="w-4 h-4" />
              {isLocked
                ? 'Submissions Locked'
                : isSubmitting
                ? 'Saving...'
                : activeExistingRecord
                ? 'Edit Performance'
                : 'Add Performance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
