import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Sliders,
  Save,
  AlertCircle,
  CheckCircle2,
  DollarSign,
  Percent,
  Target,
  RefreshCw,
  Calendar,
  Clock,
  Zap,
  Layers,
  TrendingUp,
  Briefcase,
  Star,
  Users,
  Repeat,
  Copy,
  Divide,
  Calculator,
  Plus,
  Archive,
  ArchiveRestore,
  Edit3,
  X,
  Lock,
  Power,
  Building2,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';
import {
  KPIConfig,
  KPIScoringMethod,
  AppSettings,
  KPIType,
  NegativeKPICalculationType,
  NegativeKPICategory,
} from '../../types';
import {
  validateKPIWeights,
  DEFAULT_KPIS,
  DEFAULT_NEGATIVE_KPIS,
  DEFAULT_SETTINGS,
  sanitizeNumber,
  isKPIActive,
  isKPIArchived,
  isNegativeKPI,
  isPositiveKPI,
  inferNegativeCategory,
} from '../../services/calculationService';
import { usePermissions } from '../../context/PermissionContext';

type SettingsTab = 'targets' | 'matrix' | 'weights' | 'negative' | 'rules';
type TargetCadence = 'monthly' | 'weekly';
type TargetTeamScope = string;

const NEGATIVE_CALC_TYPE_OPTIONS: { value: NegativeKPICalculationType; label: string; desc: string }[] = [
  { value: 'per_occurrence', label: 'Per Occurrence', desc: 'Deduct penalty points multiplied by count' },
  { value: 'fixed_deduction', label: 'Fixed Deduction', desc: 'Deduct flat points when count >= 1' },
  { value: 'percentage', label: 'Percentage Deduction', desc: 'Deduct % of Positive KPI Score per count' },
];

const NEGATIVE_CATEGORY_OPTIONS: { value: NegativeKPICategory; label: string }[] = [
  { value: 'cancellation', label: 'Order Cancellation' },
  { value: 'review', label: 'Negative Client Review' },
  { value: 'other', label: 'Other Penalty Metric' },
];

const SCORING_METHOD_OPTIONS: { value: KPIScoringMethod; label: string; desc: string }[] = [
  { value: 'percentage_capped', label: 'Target % (Capped)', desc: 'Achieved / Target capped at max cap (e.g. 100%)' },
  { value: 'percentage_uncapped', label: 'Target % (Uncapped)', desc: 'Achieved / Target without upper cap' },
  { value: 'higher_is_better_linear', label: 'Higher is Better (Linear)', desc: 'Linear scaling up to target benchmark' },
  { value: 'lower_is_better', label: 'Lower is Better (Cost/SLA)', desc: 'Higher score when value is at or below target' },
  { value: 'rating_scale', label: 'Rating Scale (0–5 ★)', desc: 'Scale relative to max star rating' },
  { value: 'binary_target', label: 'Binary (Pass / Fail)', desc: '100% if target met, 0% otherwise' },
];

export const KPISettings: React.FC = () => {
  const {
    kpis,
    settings,
    teams,
    profiles,
    selectedMonth,
    selectedYear,
    saveKPIConfig,
    saveAppSettings,
    addToast,
  } = useApp();
  const {
    canManageKPIConfigs,
    filterScopedTeams,
    filterScopedProfiles,
    isScopeRestricted,
  } = usePermissions();
  const canEditKpis = canManageKPIConfigs();

  const scopedTeams = React.useMemo(
    () => filterScopedTeams(teams.filter((t) => t.isActive)),
    [filterScopedTeams, teams]
  );
  const scopedProfiles = React.useMemo(
    () => filterScopedProfiles(profiles.filter((p) => p.isActive)),
    [filterScopedProfiles, profiles]
  );

  const [activeTab, setActiveTab] = useState<SettingsTab>('targets');
  const [localKpis, setLocalKpis] = useState<KPIConfig[]>(kpis);
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [confirmingReset, setConfirmingReset] = useState<boolean>(false);

  // Target Editor State
  const [targetCadence, setTargetCadence] = useState<TargetCadence>('monthly');
  const [targetMonth, setTargetMonth] = useState<string>(selectedMonth || 'September');
  const [targetYear, setTargetYear] = useState<number>(selectedYear || 2026);
  const [targetWeek, setTargetWeek] = useState<string>('Week 1');
  const [targetTeam, setTargetTeam] = useState<TargetTeamScope>('all');
  const [targetProfile, setTargetProfile] = useState<string>('all');
  const [showArchivedKpis, setShowArchivedKpis] = useState<boolean>(false);
  const [showArchivedNegKpis, setShowArchivedNegKpis] = useState<boolean>(false);

  // Create / Edit KPI Modal state
  const [kpiModalOpen, setKpiModalOpen] = useState<boolean>(false);
  const [editingKpiId, setEditingKpiId] = useState<string | null>(null);
  const [kpiFormType, setKpiFormType] = useState<KPIType>('positive');
  const [kpiFormNegCategory, setKpiFormNegCategory] = useState<NegativeKPICategory>('cancellation');
  const [kpiFormCalcType, setKpiFormCalcType] = useState<NegativeKPICalculationType>('per_occurrence');
  const [kpiFormPenaltyPoints, setKpiFormPenaltyPoints] = useState<number>(2);
  const [kpiFormMaxPenalty, setKpiFormMaxPenalty] = useState<number>(0);
  const [kpiFormName, setKpiFormName] = useState<string>('');
  const [kpiFormKey, setKpiFormKey] = useState<string>('');
  const [kpiFormUnit, setKpiFormUnit] = useState<string>('Units');
  const [kpiFormWeight, setKpiFormWeight] = useState<number>(10);
  const [kpiFormDefaultTarget, setKpiFormDefaultTarget] = useState<number>(10);
  const [kpiFormWeeklyTarget, setKpiFormWeeklyTarget] = useState<number>(2.5);
  const [kpiFormScoringMethod, setKpiFormScoringMethod] = useState<KPIScoringMethod>('percentage_capped');
  const [kpiFormDescription, setKpiFormDescription] = useState<string>('');
  const [kpiFormAssignedTeams, setKpiFormAssignedTeams] = useState<string[]>([]);
  const [kpiFormAssignedProfiles, setKpiFormAssignedProfiles] = useState<string[]>([]);
  const [kpiFormIsCurrency, setKpiFormIsCurrency] = useState<boolean>(false);
  const [kpiFormIsRating, setKpiFormIsRating] = useState<boolean>(false);

  useEffect(() => {
    setLocalKpis(kpis);
    setLocalSettings(settings);
  }, [kpis, settings]);

  useEffect(() => {
    if (
      isScopeRestricted &&
      scopedTeams.length > 0 &&
      (targetTeam === 'all' || !scopedTeams.some((t) => t.id.toLowerCase() === targetTeam.toLowerCase()))
    ) {
      setTargetTeam(scopedTeams[0].id);
    }
  }, [isScopeRestricted, scopedTeams, targetTeam]);

  useEffect(() => {
    if (
      isScopeRestricted &&
      scopedProfiles.length > 0 &&
      (targetProfile === 'all' || !scopedProfiles.some((p) => p.code.toUpperCase() === targetProfile.toUpperCase()))
    ) {
      setTargetProfile(scopedProfiles[0].code);
    }
  }, [isScopeRestricted, scopedProfiles, targetProfile]);

  const validation = validateKPIWeights(localKpis);

  // Get current active target for a KPI given the active scope (Team + Profile + Period) in the UI
  const getCurrentScopeTarget = (kpi: KPIConfig): number => {
    const pt = kpi.periodTargets || {};
    const teamSuffix = targetTeam !== 'all' ? `_${targetTeam.toLowerCase()}` : '';
    const profCode = targetProfile !== 'all' ? targetProfile.toUpperCase() : '';

    if (targetCadence === 'weekly') {
      if (profCode && kpi.profileWeeklyTargets?.[profCode] !== undefined) {
        return kpi.profileWeeklyTargets[profCode];
      }
      const specificWeekKey = `week_${targetMonth}_${targetYear}_${targetWeek}${teamSuffix}`;
      if (pt[specificWeekKey] !== undefined) return pt[specificWeekKey];

      if (targetTeam !== 'all' && kpi.teamWeeklyTargets?.[targetTeam.toLowerCase()] !== undefined) {
        return kpi.teamWeeklyTargets[targetTeam.toLowerCase()];
      }
      if (targetTeam === 'it' && kpi.itWeeklyTarget !== undefined && kpi.itWeeklyTarget > 0) {
        return kpi.itWeeklyTarget;
      }
      if (targetTeam === 'smm' && kpi.smmWeeklyTarget !== undefined && kpi.smmWeeklyTarget > 0) {
        return kpi.smmWeeklyTarget;
      }
      if (kpi.weeklyTarget !== undefined && kpi.weeklyTarget > 0) {
        return kpi.weeklyTarget;
      }
      return kpi.isRating ? kpi.defaultTarget : Math.round((kpi.defaultTarget / 4) * 100) / 100;
    } else {
      if (profCode && kpi.profileTargets?.[profCode] !== undefined) {
        return kpi.profileTargets[profCode];
      }
      const specificMonthKey = `month_${targetMonth}_${targetYear}${teamSuffix}`;
      if (pt[specificMonthKey] !== undefined) return pt[specificMonthKey];

      if (targetTeam !== 'all' && kpi.teamTargets?.[targetTeam.toLowerCase()] !== undefined) {
        return kpi.teamTargets[targetTeam.toLowerCase()];
      }
      if (targetTeam === 'it' && kpi.itMonthlyTarget !== undefined && kpi.itMonthlyTarget > 0) {
        return kpi.itMonthlyTarget;
      }
      if (targetTeam === 'smm' && kpi.smmMonthlyTarget !== undefined && kpi.smmMonthlyTarget > 0) {
        return kpi.smmMonthlyTarget;
      }
      return kpi.defaultTarget;
    }
  };

  // Update target for current scope (supports global, dynamic teams, and specific profiles)
  const handleScopeTargetChange = (kpiId: string, value: number) => {
    const cleanVal = sanitizeNumber(value);
    const teamSuffix = targetTeam !== 'all' ? `_${targetTeam.toLowerCase()}` : '';
    const profCode = targetProfile !== 'all' ? targetProfile.toUpperCase() : '';

    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (kpi.id !== kpiId) return kpi;

        const currentPT = { ...(kpi.periodTargets || {}) };

        if (profCode) {
          if (targetCadence === 'weekly') {
            return {
              ...kpi,
              profileWeeklyTargets: { ...(kpi.profileWeeklyTargets || {}), [profCode]: cleanVal },
            };
          }
          return {
            ...kpi,
            profileTargets: { ...(kpi.profileTargets || {}), [profCode]: cleanVal },
          };
        }

        if (targetCadence === 'weekly') {
          const specificWeekKey = `week_${targetMonth}_${targetYear}_${targetWeek}${teamSuffix}`;
          currentPT[specificWeekKey] = cleanVal;
          const nextTeamWeekly = { ...(kpi.teamWeeklyTargets || {}) };
          if (targetTeam !== 'all') nextTeamWeekly[targetTeam.toLowerCase()] = cleanVal;

          return {
            ...kpi,
            weeklyTarget: targetTeam === 'all' ? cleanVal : kpi.weeklyTarget,
            itWeeklyTarget: targetTeam === 'it' ? cleanVal : kpi.itWeeklyTarget,
            smmWeeklyTarget: targetTeam === 'smm' ? cleanVal : kpi.smmWeeklyTarget,
            teamWeeklyTargets: nextTeamWeekly,
            periodTargets: currentPT,
          };
        } else {
          const specificMonthKey = `month_${targetMonth}_${targetYear}${teamSuffix}`;
          currentPT[specificMonthKey] = cleanVal;
          const nextTeamTargets = { ...(kpi.teamTargets || {}) };
          if (targetTeam !== 'all') nextTeamTargets[targetTeam.toLowerCase()] = cleanVal;

          return {
            ...kpi,
            defaultTarget: targetTeam === 'all' ? cleanVal : kpi.defaultTarget,
            itMonthlyTarget: targetTeam === 'it' ? cleanVal : kpi.itMonthlyTarget,
            smmMonthlyTarget: targetTeam === 'smm' ? cleanVal : kpi.smmMonthlyTarget,
            teamTargets: nextTeamTargets,
            periodTargets: currentPT,
          };
        }
      })
    );
  };

  // Convert monthly targets to weekly (monthly / 4)
  const handleAutoDivideMonthly = () => {
    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
    const teamSuffix = teamKey ? `_${teamKey}` : '';
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (isNegativeKPI(kpi)) return kpi;
        const pt = { ...(kpi.periodTargets || {}) };
        const monthlyKey = `month_${targetMonth}_${targetYear}${teamSuffix}`;
        const currentMonthTarget =
          pt[monthlyKey] ??
          (teamKey && kpi.teamTargets?.[teamKey] !== undefined
            ? kpi.teamTargets[teamKey]
            : teamKey === 'it' && kpi.itMonthlyTarget
            ? kpi.itMonthlyTarget
            : teamKey === 'smm' && kpi.smmMonthlyTarget
            ? kpi.smmMonthlyTarget
            : kpi.defaultTarget);
        const calculatedWeekly = kpi.isRating
          ? currentMonthTarget
          : Math.round((currentMonthTarget / 4) * 100) / 100;

        ['Week 1', 'Week 2', 'Week 3', 'Week 4'].forEach((w) => {
          pt[`week_${targetMonth}_${targetYear}_${w}${teamSuffix}`] = calculatedWeekly;
        });

        const nextTeamWeekly = { ...(kpi.teamWeeklyTargets || {}) };
        if (teamKey) nextTeamWeekly[teamKey] = calculatedWeekly;

        return {
          ...kpi,
          weeklyTarget: targetTeam === 'all' ? calculatedWeekly : kpi.weeklyTarget,
          itWeeklyTarget: teamKey === 'it' ? calculatedWeekly : kpi.itWeeklyTarget,
          smmWeeklyTarget: teamKey === 'smm' ? calculatedWeekly : kpi.smmWeeklyTarget,
          teamWeeklyTargets: nextTeamWeekly,
          periodTargets: pt,
        };
      })
    );
    addToast('info', 'Weekly Targets Computed', 'Set weekly targets = monthly target / 4 across Weeks 1-4.');
  };

  // Convert weekly targets to monthly (weekly * 4)
  const handleAutoMultiplyWeekly = () => {
    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
    const teamSuffix = teamKey ? `_${teamKey}` : '';
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (isNegativeKPI(kpi)) return kpi;
        const pt = { ...(kpi.periodTargets || {}) };
        const weeklyKey = `week_${targetMonth}_${targetYear}_${targetWeek}${teamSuffix}`;
        const currentWeeklyTarget =
          pt[weeklyKey] ??
          (teamKey && kpi.teamWeeklyTargets?.[teamKey] !== undefined
            ? kpi.teamWeeklyTargets[teamKey]
            : kpi.isRating
            ? kpi.defaultTarget
            : Math.round((kpi.defaultTarget / 4) * 100) / 100);
        const calculatedMonthly = kpi.isRating ? currentWeeklyTarget : currentWeeklyTarget * 4;

        pt[`month_${targetMonth}_${targetYear}${teamSuffix}`] = calculatedMonthly;
        const nextTeamTargets = { ...(kpi.teamTargets || {}) };
        if (teamKey) nextTeamTargets[teamKey] = calculatedMonthly;

        return {
          ...kpi,
          defaultTarget: targetTeam === 'all' ? calculatedMonthly : kpi.defaultTarget,
          itMonthlyTarget: teamKey === 'it' ? calculatedMonthly : kpi.itMonthlyTarget,
          smmMonthlyTarget: teamKey === 'smm' ? calculatedMonthly : kpi.smmMonthlyTarget,
          teamTargets: nextTeamTargets,
          periodTargets: pt,
        };
      })
    );
    addToast('info', 'Monthly Target Computed', 'Set monthly target = weekly target * 4.');
  };

  // Copy target from active week to all 4 weeks of the month
  const handleApplyWeekToAllWeeks = () => {
    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
    const teamSuffix = teamKey ? `_${teamKey}` : '';
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (isNegativeKPI(kpi)) return kpi;
        const pt = { ...(kpi.periodTargets || {}) };
        const sourceKey = `week_${targetMonth}_${targetYear}_${targetWeek}${teamSuffix}`;
        const sourceVal =
          pt[sourceKey] ??
          (teamKey && kpi.teamWeeklyTargets?.[teamKey] !== undefined
            ? kpi.teamWeeklyTargets[teamKey]
            : kpi.isRating
            ? kpi.defaultTarget
            : Math.round((kpi.defaultTarget / 4) * 100) / 100);

        ['Week 1', 'Week 2', 'Week 3', 'Week 4'].forEach((w) => {
          pt[`week_${targetMonth}_${targetYear}_${w}${teamSuffix}`] = sourceVal;
        });

        return {
          ...kpi,
          periodTargets: pt,
        };
      })
    );
    addToast('success', 'Targets Copied', `Applied ${targetWeek} targets across all 4 weeks of ${targetMonth}.`);
  };

  // Weight & Name handlers
  const handleWeightChange = (id: string, newWeight: number) => {
    setLocalKpis((prev) =>
      prev.map((kpi) => (kpi.id === id ? { ...kpi, weight: sanitizeNumber(newWeight) } : kpi))
    );
    setErrorMessage(null);
  };

  const handleNameChange = (id: string, newName: string) => {
    setLocalKpis((prev) =>
      prev.map((kpi) => (kpi.id === id ? { ...kpi, name: newName } : kpi))
    );
  };

  const handleToggleActive = (id: string) => {
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (kpi.id !== id) return kpi;
        const nextActive = !isKPIActive(kpi);
        return {
          ...kpi,
          active: nextActive,
          status: nextActive ? 'active' : 'inactive',
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleArchiveToggle = (id: string) => {
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (kpi.id !== id) return kpi;
        const currentlyArchived = isKPIArchived(kpi);
        return {
          ...kpi,
          status: currentlyArchived ? 'active' : 'archived',
          active: currentlyArchived ? true : false,
          archivedAt: currentlyArchived ? undefined : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      })
    );
  };

  const handleNegativePatch = (id: string, patch: Partial<KPIConfig>) => {
    setLocalKpis((prev) =>
      prev.map((k) =>
        k.id === id
          ? {
              ...k,
              ...patch,
              kpiType: 'negative',
              weight: 0,
              updatedAt: new Date().toISOString(),
            }
          : k
      )
    );
  };

  const handleRestoreNegativeDefaults = () => {
    setLocalKpis((prev) => {
      const positives = prev.filter((k) => isPositiveKPI(k));
      const customNegatives = prev.filter(
        (k) => isNegativeKPI(k) && !DEFAULT_NEGATIVE_KPIS.some((d) => d.key === k.key || d.id === k.id)
      );
      return [...positives, ...DEFAULT_NEGATIVE_KPIS.map((d) => ({ ...d })), ...customNegatives];
    });
    addToast(
      'info',
      'Negative Penalty Defaults Restored',
      'Order Cancellation (2 pts), 1-Star (5 pts), 2-Star (3 pts), 3-Star (1 pt) restored. Click Save to persist.'
    );
  };

  const openCreateKPIModal = (defaultType: KPIType = 'positive') => {
    setEditingKpiId(null);
    setKpiFormType(defaultType);
    setKpiFormNegCategory('cancellation');
    setKpiFormCalcType('per_occurrence');
    setKpiFormPenaltyPoints(2);
    setKpiFormMaxPenalty(0);
    setKpiFormName('');
    setKpiFormKey('');
    setKpiFormUnit(defaultType === 'negative' ? 'occurrences' : 'Units');
    setKpiFormWeight(defaultType === 'negative' ? 0 : 10);
    setKpiFormDefaultTarget(defaultType === 'negative' ? 0 : 10);
    setKpiFormWeeklyTarget(defaultType === 'negative' ? 0 : 2.5);
    setKpiFormScoringMethod('percentage_capped');
    setKpiFormDescription('');
    setKpiFormAssignedTeams(targetTeam !== 'all' ? [targetTeam] : []);
    setKpiFormAssignedProfiles(targetProfile !== 'all' ? [targetProfile] : []);
    setKpiFormIsCurrency(false);
    setKpiFormIsRating(false);
    setKpiModalOpen(true);
  };

  const openEditKPIModal = (kpi: KPIConfig) => {
    const negative = isNegativeKPI(kpi);
    setEditingKpiId(kpi.id);
    setKpiFormType(negative ? 'negative' : 'positive');
    setKpiFormNegCategory(inferNegativeCategory(kpi));
    setKpiFormCalcType(kpi.calculationType || 'per_occurrence');
    setKpiFormPenaltyPoints(kpi.penaltyPoints ?? 0);
    setKpiFormMaxPenalty(kpi.maxPenalty ?? 0);
    setKpiFormName(kpi.name);
    setKpiFormKey(kpi.key);
    setKpiFormUnit(kpi.unit);
    setKpiFormWeight(kpi.weight);
    setKpiFormDefaultTarget(kpi.defaultTarget);
    setKpiFormWeeklyTarget(kpi.weeklyTarget ?? Math.round((kpi.defaultTarget / 4) * 100) / 100);
    setKpiFormScoringMethod(kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped'));
    setKpiFormDescription(kpi.description || '');
    setKpiFormAssignedTeams(kpi.assignedTeams || []);
    setKpiFormAssignedProfiles(kpi.assignedProfiles || []);
    setKpiFormIsCurrency(Boolean(kpi.isCurrency));
    setKpiFormIsRating(Boolean(kpi.isRating));
    setKpiModalOpen(true);
  };

  const handleSaveKPIModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpiFormName.trim()) {
      addToast('error', 'KPI Name Required', 'Please provide a KPI name.');
      return;
    }
    const cleanKey =
      (kpiFormKey || kpiFormName)
        .trim()
        .replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase())
        .replace(/[^a-zA-Z0-9_]/g, '');

    if (!cleanKey) {
      addToast('error', 'Invalid KPI Key', 'Please enter a valid KPI identifier.');
      return;
    }

    const isNeg = kpiFormType === 'negative';
    const now = new Date().toISOString();
    if (editingKpiId) {
      setLocalKpis((prev) =>
        prev.map((k) =>
          k.id === editingKpiId
            ? {
                ...k,
                name: kpiFormName.trim(),
                kpiType: isNeg ? 'negative' : 'positive',
                negativeCategory: isNeg ? kpiFormNegCategory : undefined,
                calculationType: isNeg ? kpiFormCalcType : undefined,
                penaltyPoints: isNeg ? sanitizeNumber(kpiFormPenaltyPoints) : undefined,
                maxPenalty: isNeg ? sanitizeNumber(kpiFormMaxPenalty) : undefined,
                unit: kpiFormUnit.trim() || (isNeg ? 'occurrences' : 'Units'),
                weight: isNeg ? 0 : sanitizeNumber(kpiFormWeight),
                defaultTarget: isNeg ? 0 : sanitizeNumber(kpiFormDefaultTarget),
                weeklyTarget: isNeg ? 0 : sanitizeNumber(kpiFormWeeklyTarget),
                scoringMethod: isNeg ? undefined : kpiFormScoringMethod,
                description: kpiFormDescription.trim(),
                assignedTeams: kpiFormAssignedTeams,
                assignedProfiles: kpiFormAssignedProfiles,
                isCurrency: isNeg ? false : kpiFormIsCurrency,
                isRating: isNeg ? false : kpiFormIsRating || kpiFormScoringMethod === 'rating_scale',
                updatedAt: now,
              }
            : k
        )
      );
      addToast('success', 'KPI Updated', `Updated "${kpiFormName.trim()}". Click Save at bottom to commit.`);
    } else {
      if (localKpis.some((k) => k.key.toLowerCase() === cleanKey.toLowerCase())) {
        addToast('error', 'Duplicate Key', `A KPI with key "${cleanKey}" already exists.`);
        return;
      }
      const newKpi: KPIConfig = {
        id: `${isNeg ? 'neg' : 'kpi'}_${cleanKey.toLowerCase()}_${Date.now().toString(36)}`,
        name: kpiFormName.trim(),
        key: cleanKey,
        kpiType: isNeg ? 'negative' : 'positive',
        ...(isNeg
          ? {
              negativeCategory: kpiFormNegCategory,
              calculationType: kpiFormCalcType,
              penaltyPoints: sanitizeNumber(kpiFormPenaltyPoints),
              maxPenalty: sanitizeNumber(kpiFormMaxPenalty),
            }
          : {}),
        weight: isNeg ? 0 : sanitizeNumber(kpiFormWeight),
        defaultTarget: isNeg ? 0 : sanitizeNumber(kpiFormDefaultTarget),
        weeklyTarget: isNeg ? 0 : sanitizeNumber(kpiFormWeeklyTarget),
        unit: kpiFormUnit.trim() || (isNeg ? 'occurrences' : 'Units'),
        min: 0,
        max: !isNeg && (kpiFormIsRating || kpiFormScoringMethod === 'rating_scale') ? 5 : undefined,
        isCurrency: isNeg ? false : kpiFormIsCurrency,
        isRating: isNeg ? false : kpiFormIsRating || kpiFormScoringMethod === 'rating_scale',
        active: true,
        status: 'active',
        ...(isNeg ? {} : { scoringMethod: kpiFormScoringMethod }),
        description: kpiFormDescription.trim(),
        assignedTeams: kpiFormAssignedTeams,
        assignedProfiles: kpiFormAssignedProfiles,
        order: isNeg ? 100 + localKpis.length + 1 : localKpis.filter((k) => isPositiveKPI(k)).length + 1,
        createdAt: now,
        updatedAt: now,
      };
      setLocalKpis((prev) => [...prev, newKpi]);
      addToast(
        'success',
        isNeg ? 'Negative KPI Added' : 'KPI Added',
        isNeg
          ? `Added penalty KPI "${newKpi.name}". Click Save at bottom to commit.`
          : `Added "${newKpi.name}". Adjust weights if needed and Save.`
      );
    }
    setKpiModalOpen(false);
  };

  // Reset to initial standard benchmarks
  const handleResetDefaults = () => {
    setConfirmingReset(false);
    setLocalKpis([...DEFAULT_KPIS, ...DEFAULT_NEGATIVE_KPIS.map((d) => ({ ...d }))]);
    setLocalSettings(DEFAULT_SETTINGS);
    addToast('info', 'Reset Complete', 'Default positive KPIs (100%), negative KPI penalties, and scoring thresholds restored.');
  };

  // Load IT Division Preset Benchmark Targets
  const handleLoadITPresets = () => {
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (isNegativeKPI(kpi)) return kpi;
        const currentPT = { ...(kpi.periodTargets || {}) };
        let itMonthly = 20;
        let itWeekly = 5;

        if (kpi.key === 'revenueGenerated') {
          itMonthly = 15000;
          itWeekly = 3750;
        } else if (kpi.key === 'projectClosed') {
          itMonthly = 20;
          itWeekly = 5;
        } else if (kpi.key === 'upsells') {
          itMonthly = 8;
          itWeekly = 2;
        } else if (kpi.key === 'clientRating') {
          itMonthly = 5;
          itWeekly = 5;
        } else if (kpi.key === 'followupsCompleted') {
          itMonthly = 30;
          itWeekly = 7.5;
        } else if (kpi.key === 'repeatClients') {
          itMonthly = 6;
          itWeekly = 1.5;
        }

        currentPT[`month_${targetMonth}_${targetYear}_it`] = itMonthly;
        ['Week 1', 'Week 2', 'Week 3', 'Week 4'].forEach((w) => {
          currentPT[`week_${targetMonth}_${targetYear}_${w}_it`] = itWeekly;
        });

        return {
          ...kpi,
          itMonthlyTarget: itMonthly,
          itWeeklyTarget: itWeekly,
          periodTargets: currentPT,
        };
      })
    );
    setTargetTeam('it');
    addToast('info', 'IT Team Benchmark Presets Applied', 'Loaded software & dev target baselines.');
  };

  // Load SMM Division Preset Benchmark Targets
  const handleLoadSMMPresets = () => {
    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (isNegativeKPI(kpi)) return kpi;
        const currentPT = { ...(kpi.periodTargets || {}) };
        let smmMonthly = 25;
        let smmWeekly = 6.25;

        if (kpi.key === 'revenueGenerated') {
          smmMonthly = 10000;
          smmWeekly = 2500;
        } else if (kpi.key === 'projectClosed') {
          smmMonthly = 25;
          smmWeekly = 6.25;
        } else if (kpi.key === 'upsells') {
          smmMonthly = 10;
          smmWeekly = 2.5;
        } else if (kpi.key === 'clientRating') {
          smmMonthly = 5;
          smmWeekly = 5;
        } else if (kpi.key === 'followupsCompleted') {
          smmMonthly = 50;
          smmWeekly = 12.5;
        } else if (kpi.key === 'repeatClients') {
          smmMonthly = 10;
          smmWeekly = 2.5;
        }

        currentPT[`month_${targetMonth}_${targetYear}_smm`] = smmMonthly;
        ['Week 1', 'Week 2', 'Week 3', 'Week 4'].forEach((w) => {
          currentPT[`week_${targetMonth}_${targetYear}_${w}_smm`] = smmWeekly;
        });

        return {
          ...kpi,
          smmMonthlyTarget: smmMonthly,
          smmWeeklyTarget: smmWeekly,
          periodTargets: currentPT,
        };
      })
    );
    setTargetTeam('smm');
    addToast('info', 'SMM Team Benchmark Presets Applied', 'Loaded social media & ads target baselines.');
  };

  // Matrix inline change for a specific week
  const handleMatrixWeekTargetChange = (kpiId: string, week: string, val: number) => {
    const cleanVal = sanitizeNumber(val);
    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
    const teamSuffix = teamKey ? `_${teamKey}` : '';
    const key = `week_${targetMonth}_${targetYear}_${week}${teamSuffix}`;

    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (kpi.id !== kpiId) return kpi;
        const pt = { ...(kpi.periodTargets || {}) };
        pt[key] = cleanVal;
        const nextTeamWeekly = { ...(kpi.teamWeeklyTargets || {}) };
        if (teamKey) nextTeamWeekly[teamKey] = cleanVal;
        return { ...kpi, teamWeeklyTargets: nextTeamWeekly, periodTargets: pt };
      })
    );
  };

  // Matrix inline change for month
  const handleMatrixMonthTargetChange = (kpiId: string, val: number) => {
    const cleanVal = sanitizeNumber(val);
    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
    const teamSuffix = teamKey ? `_${teamKey}` : '';
    const key = `month_${targetMonth}_${targetYear}${teamSuffix}`;

    setLocalKpis((prev) =>
      prev.map((kpi) => {
        if (kpi.id !== kpiId) return kpi;
        const pt = { ...(kpi.periodTargets || {}) };
        pt[key] = cleanVal;
        const nextTeamTargets = { ...(kpi.teamTargets || {}) };
        if (teamKey) nextTeamTargets[teamKey] = cleanVal;
        return { ...kpi, teamTargets: nextTeamTargets, periodTargets: pt };
      })
    );
  };

  // Save All Changes
  const handleSave = async () => {
    if (!validation.isValid) {
      setErrorMessage(
        `Total KPI weight must equal exactly 100%. Current sum is ${validation.totalWeight}%.`
      );
      addToast('error', 'Invalid Weights', `Weights sum to ${validation.totalWeight}%, must be 100%.`);
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      await saveKPIConfig(localKpis);
      await saveAppSettings(localSettings);
      addToast('success', 'Targets & KPIs Saved', 'Changes successfully persisted.');
    } catch (err: any) {
      console.error(err);
      setErrorMessage(err.message || 'Failed to save settings.');
      addToast('error', 'Error Saving', err.message || 'Network error.');
    } finally {
      setIsSaving(false);
    }
  };

  const getKPIIcon = (key: string) => {
    switch (key) {
      case 'revenueGenerated':
        return <DollarSign className="w-4 h-4 text-emerald-600" />;
      case 'projectClosed':
        return <Briefcase className="w-4 h-4 text-blue-600" />;
      case 'upsells':
        return <TrendingUp className="w-4 h-4 text-purple-600" />;
      case 'clientRating':
        return <Star className="w-4 h-4 text-amber-600" />;
      case 'followupsCompleted':
        return <Users className="w-4 h-4 text-indigo-600" />;
      case 'repeatClients':
        return <Repeat className="w-4 h-4 text-teal-600" />;
      default:
        return <Target className="w-4 h-4 text-[#598327]" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#8cc540]/15 text-[#436320] border border-[#8cc540]/30 shadow-xs">
              <Target className="w-5 h-5 text-[#598327]" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              KPI Config & Targets (100%)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#f0f4ec] text-[#436320] border border-[#8cc540]/40">
              Monthly & Weekly Cadence
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Configure KPI performance targets on a monthly or weekly cadence for IT Team & SMM Team, and maintain 100% weight distribution
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {canEditKpis && (
            <>
              <button
                type="button"
                onClick={() => openCreateKPIModal('positive')}
                className="px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Custom KPI</span>
              </button>
              {!confirmingReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-[#f8faf6] hover:bg-[#edf3e7] text-[#555555] hover:text-[#101010] border border-[#e2ebd9] flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#888888]" />
                  <span>Reset Defaults</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <span className="font-bold text-amber-900">Reset all?</span>
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-black hover:bg-amber-700 cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(false)}
                    className="px-2 py-1 rounded-lg font-bold text-[#666666] hover:bg-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </>
          )}
          {!canEditKpis && (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
              <Lock className="w-3.5 h-3.5" /> Read-Only (Super Admin Only)
            </span>
          )}
        </div>
      </div>

      {/* Prominent 100% Weight Indicator & Validation Banner */}
      <div
        className={`p-5 rounded-3xl border-2 transition-all shadow-sm ${
          validation.isValid
            ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
            : 'bg-rose-50 border-rose-300 text-rose-950'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`p-2.5 rounded-2xl border ${
                validation.isValid
                  ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                  : 'bg-rose-100 text-rose-700 border-rose-300 animate-pulse'
              }`}
            >
              {validation.isValid ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black">
                  {validation.isValid
                    ? validation.invalidScopes !== undefined && localKpis.some((k) => (k.assignedTeams?.length || 0) > 0 || (k.assignedProfiles?.length || 0) > 0)
                      ? 'Team & Profile KPI Weights: Balanced at 100%'
                      : 'Total KPI Weight: Exactly 100% (Balanced)'
                    : validation.invalidScopes && validation.invalidScopes.length > 0
                    ? `Weight Mismatch in ${validation.invalidScopes.map((s) => `${s.scope}: ${s.total}%`).join(', ')}`
                    : `Total KPI Weight: ${validation.totalWeight}% (Must Equal 100%)`}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    validation.isValid
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white animate-pulse'
                  }`}
                >
                  {validation.isValid ? '✓ Valid' : 'Action Required'}
                </span>
              </div>
              <p className="text-xs mt-0.5 opacity-85 font-medium">
                {validation.isValid
                  ? 'All active KPIs and team/profile scopes compute cleanly across submissions, leaderboards, and reports.'
                  : validation.invalidScopes && validation.invalidScopes.length > 0
                  ? 'Each team/profile scope must total 100% across its active applicable KPIs.'
                  : validation.totalWeight > 100
                  ? `Over-allocated by ${validation.totalWeight - 100}%. Please reduce weights before saving.`
                  : `Under-allocated by ${100 - validation.totalWeight}%. Please allocate the remaining weight before saving.`}
              </p>
            </div>
          </div>

          {/* Visual Progress Bar */}
          <div className="w-full sm:w-56 space-y-1.5 self-center">
            <div className="flex justify-between text-[11px] font-bold">
              <span>Allocation</span>
              <span className="font-mono">{validation.totalWeight}% / 100%</span>
            </div>
            <div className="w-full h-2.5 bg-black/10 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  validation.isValid
                    ? 'bg-emerald-600'
                    : validation.totalWeight > 100
                    ? 'bg-rose-600'
                    : 'bg-amber-500'
                }`}
                style={{ width: `${Math.min(validation.totalWeight, 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Tab Navigation */}
      <div className="flex items-center gap-2 p-1.5 bg-white border border-[#e2ebd9] rounded-2xl overflow-x-auto shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('targets')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'targets'
              ? 'bg-[#8cc540] text-[#101010] shadow-xs'
              : 'text-[#666666] hover:text-[#101010] hover:bg-[#f0f4ec] font-bold'
          }`}
        >
          <Target className="w-4 h-4 text-[#598327]" />
          <span>🎯 Monthly & Weekly Targets</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('matrix')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'matrix'
              ? 'bg-[#8cc540] text-[#101010] shadow-xs'
              : 'text-[#666666] hover:text-[#101010] hover:bg-[#f0f4ec] font-bold'
          }`}
        >
          <Layers className="w-4 h-4 text-[#598327]" />
          <span>📊 4-Week Target Matrix</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('weights')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'weights'
              ? 'bg-[#8cc540] text-[#101010] shadow-xs'
              : 'text-[#666666] hover:text-[#101010] hover:bg-[#f0f4ec] font-bold'
          }`}
        >
          <Percent className="w-4 h-4 text-[#598327]" />
          <span>⚖️ Positive Weights ({validation.totalWeight}%)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('negative')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'negative'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-rose-700 hover:bg-rose-50 font-bold'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>
            ⚠️ Negative KPIs ({localKpis.filter((k) => isNegativeKPI(k) && isKPIActive(k)).length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'rules'
              ? 'bg-[#8cc540] text-[#101010] shadow-xs'
              : 'text-[#666666] hover:text-[#101010] hover:bg-[#f0f4ec] font-bold'
          }`}
        >
          <Sliders className="w-4 h-4 text-[#598327]" />
          <span>⚙️ Global Scoring Rules</span>
        </button>
      </div>

      {/* ========================================================
          TAB 1: MONTHLY & WEEKLY TARGETS
          ======================================================== */}
      {activeTab === 'targets' && (
        <div className="space-y-6">
          {/* Target Cadence & Scope Selector Control Bar */}
          <div className="p-5 rounded-3xl bg-white border border-[#e2ebd9] shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-[#e2ebd9] pb-4">
              {/* Cadence Switcher: Monthly vs Weekly */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#555555] uppercase tracking-wider">
                  Target Cadence:
                </span>
                <div className="inline-flex p-1 rounded-xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <button
                    type="button"
                    onClick={() => setTargetCadence('monthly')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      targetCadence === 'monthly'
                        ? 'bg-white text-[#101010] shadow-2xs font-black border border-[#e2ebd9]'
                        : 'text-[#666666] hover:text-[#101010]'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#598327]" />
                    <span>📅 Monthly Targets</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetCadence('weekly')}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      targetCadence === 'weekly'
                        ? 'bg-white text-[#101010] shadow-2xs font-black border border-[#e2ebd9]'
                        : 'text-[#666666] hover:text-[#101010]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 text-[#598327]" />
                    <span>⏱️ Weekly Targets</span>
                  </button>
                </div>
              </div>

              {/* Dynamic Team Division & Profile Scope */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#555555] uppercase tracking-wider">
                  Team Scope:
                </span>
                <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] gap-1">
                  {!isScopeRestricted && (
                    <button
                      type="button"
                      onClick={() => setTargetTeam('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        targetTeam === 'all'
                          ? 'bg-white text-[#101010] shadow-2xs font-black border border-[#e2ebd9]'
                          : 'text-[#666666] hover:text-[#101010]'
                      }`}
                    >
                      🌟 All Teams
                    </button>
                  )}
                  {scopedTeams.map((team) => (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => setTargetTeam(team.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        targetTeam.toLowerCase() === team.id.toLowerCase()
                          ? 'bg-blue-50 text-blue-800 shadow-2xs font-black border border-blue-200'
                          : 'text-[#666666] hover:text-[#101010]'
                      }`}
                    >
                      {team.name}
                    </button>
                  ))}
                </div>

                <select
                  value={targetProfile}
                  onChange={(e) => setTargetProfile(e.target.value)}
                  className="bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-1.5 text-xs font-bold text-[#436320] cursor-pointer"
                  title="Optional profile-specific target override"
                >
                  {!isScopeRestricted && (
                    <option value="all">All Profiles (Team/Global)</option>
                  )}
                  {scopedProfiles
                    .filter((p) => targetTeam === 'all' || p.teamId.toLowerCase() === targetTeam.toLowerCase())
                    .map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Scope Filter Controls: Month, Year, Week */}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-center">
              <div>
                <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                  Target Month
                </label>
                <select
                  value={targetMonth}
                  onChange={(e) => setTargetMonth(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                >
                  <option value="August">August</option>
                  <option value="September">September</option>
                  <option value="October">October</option>
                  <option value="November">November</option>
                  <option value="December">December</option>
                  <option value="January">January</option>
                  <option value="February">February</option>
                  <option value="March">March</option>
                  <option value="April">April</option>
                  <option value="May">May</option>
                  <option value="June">June</option>
                  <option value="July">July</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                  Target Year
                </label>
                <select
                  value={targetYear}
                  onChange={(e) => setTargetYear(Number(e.target.value))}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                >
                  <option value={2026}>2026</option>
                  <option value={2025}>2025</option>
                  <option value={2027}>2027</option>
                </select>
              </div>

              {targetCadence === 'weekly' && (
                <div>
                  <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                    Target Week
                  </label>
                  <select
                    value={targetWeek}
                    onChange={(e) => setTargetWeek(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#436320] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                  >
                    <option value="Week 1">Week 1</option>
                    <option value="Week 2">Week 2</option>
                    <option value="Week 3">Week 3</option>
                    <option value="Week 4">Week 4</option>
                    <option value="Week 5">Week 5</option>
                  </select>
                </div>
              )}

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-4 sm:pt-0 sm:col-span-1 lg:col-span-1">
                <button
                  type="button"
                  onClick={handleLoadITPresets}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                  title="Load recommended benchmarks for IT Engineers"
                >
                  💻 Load IT Presets
                </button>
                <button
                  type="button"
                  onClick={handleLoadSMMPresets}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 transition-colors cursor-pointer"
                  title="Load recommended benchmarks for SMM Specialists"
                >
                  📱 Load SMM Presets
                </button>
              </div>
            </div>

            {/* Smart Converter Bar */}
            <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#555555]">
                <Zap className="w-4 h-4 text-[#598327]" />
                <span>
                  Currently Editing:{' '}
                  <strong className="text-[#101010] font-bold">
                    {targetTeam === 'all'
                      ? 'All Teams'
                      : teams.find((t) => t.id.toLowerCase() === targetTeam.toLowerCase())?.name || targetTeam.toUpperCase()}
                    {targetProfile !== 'all' ? ` • ${targetProfile} Profile` : ''} -{' '}
                    {targetCadence === 'monthly'
                      ? `${targetMonth} ${targetYear} (Full Month)`
                      : `${targetMonth} ${targetYear} (${targetWeek})`}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                {targetCadence === 'monthly' ? (
                  <button
                    type="button"
                    onClick={handleAutoDivideMonthly}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold bg-white hover:bg-[#f0f4ec] text-[#436320] border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                    title="Auto-calculate and set weekly targets = monthly / 4"
                  >
                    <Divide className="w-3.5 h-3.5" />
                    <span>Auto-Divide to 4 Weeks (/4)</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleAutoMultiplyWeekly}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold bg-white hover:bg-[#f0f4ec] text-[#436320] border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                      title="Auto-calculate and set monthly target = weekly * 4"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Auto-Multiply to Month (*4)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyWeekToAllWeeks}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold bg-white hover:bg-[#f0f4ec] text-[#101010] border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                      title="Apply this week's target values to Weeks 1-4"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Apply to All Weeks</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* KPI Target Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {localKpis
              .filter((k) => isPositiveKPI(k) && !isKPIArchived(k))
              .filter((k) => {
                if (targetTeam !== 'all' && k.assignedTeams && k.assignedTeams.length > 0) {
                  if (!k.assignedTeams.some((t) => t.toLowerCase() === targetTeam.toLowerCase() || t.toLowerCase() === 'all')) {
                    return false;
                  }
                }
                if (targetProfile !== 'all' && k.assignedProfiles && k.assignedProfiles.length > 0) {
                  if (!k.assignedProfiles.some((p) => p.toUpperCase() === targetProfile.toUpperCase() || p.toUpperCase() === 'ALL')) {
                    return false;
                  }
                }
                return true;
              })
              .map((kpi) => {
              const currentVal = getCurrentScopeTarget(kpi);
              const weeklyEst = kpi.isRating ? currentVal : Math.round((currentVal / 4) * 100) / 100;
              const monthlyEst = kpi.isRating ? currentVal : Math.round(currentVal * 4 * 100) / 100;

              return (
                <div
                  key={kpi.id}
                  className={`p-5 rounded-3xl border transition-all ${
                    isKPIActive(kpi)
                      ? 'bg-white border-[#e2ebd9] shadow-sm'
                      : 'bg-[#f8faf6] border-[#e2ebd9] opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[#e2ebd9]">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#f8faf6] border border-[#e2ebd9]">
                        {getKPIIcon(kpi.key)}
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-[#101010] leading-tight">{kpi.name}</h4>
                        <span className="text-[10px] text-[#666666] font-bold">
                          Weight: <span className="text-[#436320] font-black">{kpi.weight}%</span> • Unit: {kpi.unit}
                        </span>
                      </div>
                    </div>

                    <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-[#f8faf6] text-[#555555] border border-[#e2ebd9]">
                      {targetCadence === 'weekly' ? 'Weekly' : 'Monthly'}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    <div>
                      <label className="block text-[10px] font-bold text-[#555555] uppercase tracking-wider mb-1">
                        {targetCadence === 'weekly'
                          ? `Target Value for ${targetWeek} (${kpi.unit})`
                          : `Target Value for ${targetMonth} (${kpi.unit})`}
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          min="0"
                          step={kpi.isRating ? '0.1' : 'any'}
                          value={currentVal ?? ''}
                          onChange={(e) => handleScopeTargetChange(kpi.id, Number(e.target.value))}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-4 py-2.5 text-base font-black text-[#101010] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-mono shadow-inner"
                        />
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#888888]">
                          {kpi.unit}
                        </span>
                      </div>
                    </div>

                    {/* Prorated Context helper */}
                    <div className="p-2.5 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] text-[11px] text-[#666666] flex items-center justify-between">
                      {targetCadence === 'monthly' ? (
                        <span>
                          Weekly Equiv:{' '}
                          <strong className="text-[#101010] font-bold">
                            {weeklyEst} {kpi.unit}/wk
                          </strong>
                        </span>
                      ) : (
                        <span>
                          Monthly Equiv:{' '}
                          <strong className="text-[#101010] font-bold">
                            {monthlyEst} {kpi.unit}/mo
                          </strong>
                        </span>
                      )}
                      <span className="text-emerald-700 font-bold">Active</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: 4-WEEK TARGET MATRIX
          ======================================================== */}
      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <div className="p-5 rounded-3xl bg-white border border-[#e2ebd9] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[#e2ebd9] pb-4">
              <div>
                <h3 className="text-base font-black text-[#101010] flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#598327]" />
                  <span>Performance Period Target Matrix</span>
                </h3>
                <p className="text-xs text-[#666666] mt-0.5">
                  Side-by-side view of Monthly targets alongside Week 1, Week 2, Week 3, and Week 4
                </p>
              </div>

              {/* Matrix Scope Selectors */}
              <div className="flex items-center gap-2">
                <select
                  value={targetMonth}
                  onChange={(e) => setTargetMonth(e.target.value)}
                  className="bg-[#f8faf6] text-xs font-bold text-[#101010] rounded-xl px-3 py-2 border border-[#e2ebd9] cursor-pointer"
                >
                  <option value="August">August</option>
                  <option value="September">September</option>
                  <option value="October">October</option>
                  <option value="November">November</option>
                  <option value="December">December</option>
                </select>

                <select
                  value={targetYear}
                  onChange={(e) => setTargetYear(Number(e.target.value))}
                  className="bg-[#f8faf6] text-xs font-bold text-[#101010] rounded-xl px-3 py-2 border border-[#e2ebd9] cursor-pointer"
                >
                  <option value={2026}>2026</option>
                  <option value={2025}>2025</option>
                </select>

                <select
                  value={targetTeam}
                  onChange={(e) => setTargetTeam(e.target.value)}
                  className="bg-[#f8faf6] text-xs font-bold text-[#436320] rounded-xl px-3 py-2 border border-[#8cc540]/40 cursor-pointer"
                >
                  {!isScopeRestricted && <option value="all">🌟 All Teams</option>}
                  {scopedTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Interactive Target Matrix Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[#555555] font-black uppercase tracking-wider">
                    <th className="py-3 px-4">KPI Metric</th>
                    <th className="py-3 px-3">Weight</th>
                    <th className="py-3 px-3">Unit</th>
                    <th className="py-3 px-3 text-[#436320]">Monthly Target</th>
                    <th className="py-3 px-3">Week 1</th>
                    <th className="py-3 px-3">Week 2</th>
                    <th className="py-3 px-3">Week 3</th>
                    <th className="py-3 px-3">Week 4</th>
                    <th className="py-3 px-4 text-emerald-700">4-Wk Sum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf3e7]">
                  {localKpis
                    .filter((kpi) => isPositiveKPI(kpi) && !isKPIArchived(kpi))
                    .map((kpi) => {
                    const pt = kpi.periodTargets || {};
                    const teamKey = targetTeam !== 'all' ? targetTeam.toLowerCase() : '';
                    const teamSuffix = teamKey ? `_${teamKey}` : '';

                    const monthVal =
                      pt[`month_${targetMonth}_${targetYear}${teamSuffix}`] ??
                      (teamKey && kpi.teamTargets?.[teamKey] !== undefined
                        ? kpi.teamTargets[teamKey]
                        : teamKey === 'it'
                        ? kpi.itMonthlyTarget ?? kpi.defaultTarget
                        : teamKey === 'smm'
                        ? kpi.smmMonthlyTarget ?? kpi.defaultTarget
                        : kpi.defaultTarget);

                    const w1 =
                      pt[`week_${targetMonth}_${targetYear}_Week 1${teamSuffix}`] ??
                      (kpi.isRating ? monthVal : Math.round((monthVal / 4) * 100) / 100);

                    const w2 =
                      pt[`week_${targetMonth}_${targetYear}_Week 2${teamSuffix}`] ??
                      (kpi.isRating ? monthVal : Math.round((monthVal / 4) * 100) / 100);

                    const w3 =
                      pt[`week_${targetMonth}_${targetYear}_Week 3${teamSuffix}`] ??
                      (kpi.isRating ? monthVal : Math.round((monthVal / 4) * 100) / 100);

                    const w4 =
                      pt[`week_${targetMonth}_${targetYear}_Week 4${teamSuffix}`] ??
                      (kpi.isRating ? monthVal : Math.round((monthVal / 4) * 100) / 100);

                    const weekSum = kpi.isRating ? (w1 + w2 + w3 + w4) / 4 : w1 + w2 + w3 + w4;

                    return (
                      <tr key={kpi.id} className="hover:bg-[#f8faf6] transition-colors">
                        <td className="py-3 px-4 font-bold text-[#101010] flex items-center gap-2">
                          {getKPIIcon(kpi.key)}
                          <span>{kpi.name}</span>
                        </td>
                        <td className="py-3 px-3 font-bold text-[#436320]">{kpi.weight}%</td>
                        <td className="py-3 px-3 text-[#666666] font-mono font-medium">{kpi.unit}</td>

                        {/* Monthly Target Input */}
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={monthVal ?? ''}
                            onChange={(e) =>
                              handleMatrixMonthTargetChange(kpi.id, Number(e.target.value))
                            }
                            className="w-24 bg-[#f8faf6] border border-[#8cc540]/50 rounded-lg px-2.5 py-1 text-xs font-bold text-[#101010] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                          />
                        </td>

                        {/* Week 1 */}
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={w1 ?? ''}
                            onChange={(e) =>
                              handleMatrixWeekTargetChange(kpi.id, 'Week 1', Number(e.target.value))
                            }
                            className="w-20 bg-[#f8faf6] border border-[#e2ebd9] rounded-lg px-2 py-1 text-xs font-bold text-[#101010] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                          />
                        </td>

                        {/* Week 2 */}
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={w2 ?? ''}
                            onChange={(e) =>
                              handleMatrixWeekTargetChange(kpi.id, 'Week 2', Number(e.target.value))
                            }
                            className="w-20 bg-[#f8faf6] border border-[#e2ebd9] rounded-lg px-2 py-1 text-xs font-bold text-[#101010] focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                          />
                        </td>

                        {/* Week 3 */}
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={w3 ?? ''}
                            onChange={(e) =>
                              handleMatrixWeekTargetChange(kpi.id, 'Week 3', Number(e.target.value))
                            }
                            className="w-20 bg-[#f8faf6] border border-[#e2ebd9] rounded-lg px-2 py-1 text-xs font-bold text-[#101010] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                          />
                        </td>

                        {/* Week 4 */}
                        <td className="py-3 px-3">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={w4 ?? ''}
                            onChange={(e) =>
                              handleMatrixWeekTargetChange(kpi.id, 'Week 4', Number(e.target.value))
                            }
                            className="w-20 bg-[#f8faf6] border border-[#e2ebd9] rounded-lg px-2 py-1 text-xs font-bold text-[#101010] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                          />
                        </td>

                        {/* Total 4-Wk Sum */}
                        <td className="py-3 px-4 font-mono font-bold text-emerald-700">
                          {kpi.isRating ? weekSum.toFixed(1) : weekSum.toLocaleString()}{' '}
                          <span className="text-[10px] text-[#888888]">{kpi.unit}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 3: KPI WEIGHTS & ORDER (100% Distribution)
          ======================================================== */}
      {activeTab === 'weights' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#e2ebd9] bg-white p-6 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#e2ebd9] pb-3">
              <div>
                <h3 className="text-sm font-black text-[#101010] uppercase tracking-wider">
                  KPI Library, Weights, Assignments & Scoring Methods
                </h3>
                <p className="text-xs text-[#666666] mt-0.5">
                  Assign KPIs to all teams or specific Teams & Profiles, configure scoring formulas, or archive legacy KPIs without losing history
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowArchivedKpis(!showArchivedKpis)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    showArchivedKpis
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-[#f8faf6] text-[#555555] border-[#e2ebd9] hover:bg-[#edf3e7]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {showArchivedKpis
                      ? 'Hide Archived'
                      : `Archived (${localKpis.filter((k) => isPositiveKPI(k) && isKPIArchived(k)).length})`}
                  </span>
                </button>
                {canEditKpis && (
                  <button
                    type="button"
                    onClick={() => openCreateKPIModal('positive')}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Positive KPI</span>
                  </button>
                )}
                <span
                  className={`text-xs font-black px-2.5 py-1 rounded-full ${
                    validation.isValid
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-rose-100 text-rose-800 border border-rose-300'
                  }`}
                >
                  Total Weight: {validation.totalWeight}%
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {localKpis
                .filter((kpi) => isPositiveKPI(kpi) && (showArchivedKpis || !isKPIArchived(kpi)))
                .map((kpi) => {
                  const archived = isKPIArchived(kpi);
                  const active = isKPIActive(kpi);
                  return (
                    <div
                      key={kpi.id}
                      className={`p-4 rounded-2xl border transition-all space-y-3 ${
                        archived
                          ? 'bg-slate-50 border-slate-200 opacity-75'
                          : active
                          ? 'bg-[#f8faf6] border-[#e2ebd9]'
                          : 'bg-[#f8faf6]/50 border-[#e2ebd9] opacity-65'
                      }`}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        {/* KPI Name */}
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                            KPI Name <span className="font-mono text-[#888888]">({kpi.key})</span>
                          </label>
                          <input
                            type="text"
                            disabled={!canEditKpis || archived}
                            value={kpi.name || ''}
                            onChange={(e) => handleNameChange(kpi.id, e.target.value)}
                            className="w-full bg-white border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 disabled:opacity-60"
                          />
                        </div>

                        {/* Weight % */}
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                            Weight (%)
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              disabled={!canEditKpis || archived}
                              min="0"
                              max="100"
                              step="1"
                              value={kpi.weight ?? ''}
                              onChange={(e) => handleWeightChange(kpi.id, Number(e.target.value))}
                              className="w-full bg-white border border-[#e2ebd9] rounded-xl pl-3 pr-7 py-2 text-xs font-black text-[#436320] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-mono disabled:opacity-60"
                            />
                            <Percent className="w-3.5 h-3.5 text-[#888888] absolute right-2.5 top-1/2 -translate-y-1/2" />
                          </div>
                        </div>

                        {/* Unit */}
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                            Unit
                          </label>
                          <input
                            type="text"
                            disabled={!canEditKpis || archived}
                            value={kpi.unit || ''}
                            onChange={(e) =>
                              setLocalKpis((prev) =>
                                prev.map((k) => (k.id === kpi.id ? { ...k, unit: e.target.value } : k))
                              )
                            }
                            className="w-full bg-white border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#333333] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 disabled:opacity-60"
                          />
                        </div>

                        {/* Scoring Method */}
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                            Scoring Method
                          </label>
                          <select
                            disabled={!canEditKpis || archived}
                            value={kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped')}
                            onChange={(e) =>
                              setLocalKpis((prev) =>
                                prev.map((k) =>
                                  k.id === kpi.id
                                    ? { ...k, scoringMethod: e.target.value as KPIScoringMethod }
                                    : k
                                )
                              )
                            }
                            className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-[11px] font-bold text-[#101010] cursor-pointer disabled:opacity-60"
                          >
                            {SCORING_METHOD_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Status, Edit & Archive Controls */}
                        <div className="sm:col-span-2 flex items-center justify-end gap-1.5 pt-3 sm:pt-4">
                          {canEditKpis && !archived && (
                            <button
                              type="button"
                              onClick={() => openEditKPIModal(kpi)}
                              className="p-2 rounded-xl bg-white hover:bg-[#f0f4ec] text-[#555555] border border-[#e2ebd9] cursor-pointer"
                              title="Edit KPI Teams, Profiles & Details"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEditKpis && !archived && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(kpi.id)}
                              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                                active
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-slate-100 text-slate-600 border border-slate-300 hover:bg-slate-200'
                              }`}
                              title={active ? 'Deactivate KPI' : 'Activate KPI'}
                            >
                              <Power className="w-3 h-3" />
                              <span>{active ? 'Active' : 'Off'}</span>
                            </button>
                          )}
                          {canEditKpis && (
                            <button
                              type="button"
                              onClick={() => handleArchiveToggle(kpi.id)}
                              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                                archived
                                  ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                  : 'bg-white text-[#888888] hover:text-amber-700 border-[#e2ebd9] hover:border-amber-300'
                              }`}
                              title={archived ? 'Restore Archived KPI' : 'Archive KPI (preserves historical records)'}
                            >
                              {archived ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Assigned Teams & Profiles Summary Pills */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#e2ebd9]/70 text-[11px]">
                        <span className="font-bold text-[#666666] flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-[#598327]" />
                          Teams:
                        </span>
                        {!kpi.assignedTeams || kpi.assignedTeams.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#e2ebd9] text-[#555555] font-semibold">
                            All Teams
                          </span>
                        ) : (
                          kpi.assignedTeams.map((tid) => {
                            const tObj = teams.find((t) => t.id.toLowerCase() === tid.toLowerCase());
                            return (
                              <span
                                key={tid}
                                className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-bold"
                              >
                                {tObj?.name || tid.toUpperCase()}
                              </span>
                            );
                          })
                        )}

                        <span className="font-bold text-[#666666] ml-2">Profiles:</span>
                        {!kpi.assignedProfiles || kpi.assignedProfiles.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#e2ebd9] text-[#555555] font-semibold">
                            All Profiles
                          </span>
                        ) : (
                          kpi.assignedProfiles.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 font-bold"
                            >
                              {p}
                            </span>
                          ))
                        )}
                        {archived && (
                          <span className="ml-auto px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold uppercase text-[10px]">
                            Archived
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 4: NEGATIVE KPIs & PENALTY DEDUCTIONS
          ======================================================== */}
      {activeTab === 'negative' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-rose-200 bg-rose-50/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-rose-100 border border-rose-200 text-rose-700 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-rose-950">
                  Negative KPIs — Penalty-Based Deductions (Separate from 100% Positive Weights)
                </h3>
                <p className="text-xs text-rose-900/80 mt-0.5 leading-relaxed">
                  Negative KPIs never alter the 100% Positive KPI weight sum. Penalties deduct from Positive Score with a strict minimum floor of 0{' '}
                  <span className="font-mono font-bold text-rose-950">
                    (Final Score = max(0, Positive Score − Total Penalty))
                  </span>
                  . Note: 4-Star &amp; 5-Star reviews carry 0 penalty points by default.
                </p>
              </div>
            </div>
            {canEditKpis && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowArchivedNegKpis(!showArchivedNegKpis)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    showArchivedNegKpis
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white text-[#555555] border-[#e2ebd9] hover:bg-[#edf3e7]'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {showArchivedNegKpis
                      ? 'Hide Archived'
                      : `Archived (${localKpis.filter((k) => isNegativeKPI(k) && isKPIArchived(k)).length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleRestoreNegativeDefaults}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-white hover:bg-rose-100/70 text-rose-800 border border-rose-200 flex items-center gap-1.5 cursor-pointer"
                  title="Restore default Order Cancellation (2), 1-Star (5), 2-Star (3), 3-Star (1) penalties"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Restore Defaults</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateKPIModal('negative')}
                  className="px-3.5 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Negative KPI</span>
                </button>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-[#e2ebd9] bg-white p-6 space-y-3 shadow-sm">
            {localKpis
              .filter((kpi) => isNegativeKPI(kpi) && (showArchivedNegKpis || !isKPIArchived(kpi)))
              .map((kpi) => {
                const archived = isKPIArchived(kpi);
                const active = isKPIActive(kpi);
                const calcType = kpi.calculationType || 'per_occurrence';
                const cat = inferNegativeCategory(kpi);
                const pts = sanitizeNumber(kpi.penaltyPoints);
                const maxCap = sanitizeNumber(kpi.maxPenalty);

                return (
                  <div
                    key={kpi.id}
                    className={`p-4 rounded-2xl border transition-all space-y-3 ${
                      archived
                        ? 'bg-slate-50 border-slate-200 opacity-75'
                        : active
                        ? 'bg-rose-50/35 border-rose-200/80'
                        : 'bg-[#f8faf6]/60 border-[#e2ebd9] opacity-65'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      {/* Name */}
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Penalty KPI Name <span className="font-mono text-[#888888]">({kpi.key})</span>
                        </label>
                        <input
                          type="text"
                          disabled={!canEditKpis || archived}
                          value={kpi.name || ''}
                          onChange={(e) => handleNegativePatch(kpi.id, { name: e.target.value })}
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:opacity-60"
                        />
                      </div>

                      {/* Category */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Category
                        </label>
                        <select
                          disabled={!canEditKpis || archived}
                          value={cat}
                          onChange={(e) =>
                            handleNegativePatch(kpi.id, {
                              negativeCategory: e.target.value as NegativeKPICategory,
                            })
                          }
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-[11px] font-bold text-[#101010] cursor-pointer disabled:opacity-60"
                        >
                          {NEGATIVE_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Calculation Type */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Calculation Type
                        </label>
                        <select
                          disabled={!canEditKpis || archived}
                          value={calcType}
                          onChange={(e) =>
                            handleNegativePatch(kpi.id, {
                              calculationType: e.target.value as NegativeKPICalculationType,
                            })
                          }
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-[11px] font-bold text-[#101010] cursor-pointer disabled:opacity-60"
                        >
                          {NEGATIVE_CALC_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Penalty Points */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-rose-700 uppercase mb-1">
                          {calcType === 'percentage'
                            ? 'Penalty (%)'
                            : calcType === 'fixed_deduction'
                            ? 'Fixed Pts'
                            : 'Penalty Pts'}
                        </label>
                        <input
                          type="number"
                          disabled={!canEditKpis || archived}
                          min="0"
                          step="any"
                          value={kpi.penaltyPoints ?? 0}
                          onChange={(e) =>
                            handleNegativePatch(kpi.id, { penaltyPoints: sanitizeNumber(e.target.value) })
                          }
                          className="w-full bg-white border border-rose-200 rounded-xl px-3 py-2 text-xs font-black text-rose-700 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:opacity-60"
                        />
                      </div>

                      {/* Max Penalty */}
                      <div className="sm:col-span-1">
                        <label
                          className="block text-[10px] font-bold text-[#555555] uppercase mb-1"
                          title="Maximum points deducted per submission (0 = no cap)"
                        >
                          Max Cap
                        </label>
                        <input
                          type="number"
                          disabled={!canEditKpis || archived}
                          min="0"
                          step="any"
                          value={kpi.maxPenalty ?? 0}
                          onChange={(e) =>
                            handleNegativePatch(kpi.id, { maxPenalty: sanitizeNumber(e.target.value) })
                          }
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-xs font-bold text-[#101010] font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:opacity-60"
                        />
                      </div>

                      {/* Actions */}
                      <div className="sm:col-span-2 flex items-center justify-end gap-1.5 pt-3 sm:pt-4">
                        {canEditKpis && !archived && (
                          <button
                            type="button"
                            onClick={() => openEditKPIModal(kpi)}
                            className="p-2 rounded-xl bg-white hover:bg-[#f0f4ec] text-[#555555] border border-[#e2ebd9] cursor-pointer"
                            title="Edit Teams, Profiles & Description"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canEditKpis && !archived && (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(kpi.id)}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                              active
                                ? 'bg-rose-100 text-rose-800 border border-rose-300 hover:bg-rose-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-300 hover:bg-slate-200'
                            }`}
                            title={active ? 'Deactivate Negative KPI' : 'Activate Negative KPI'}
                          >
                            <Power className="w-3 h-3" />
                            <span>{active ? 'Active' : 'Off'}</span>
                          </button>
                        )}
                        {canEditKpis && (
                          <button
                            type="button"
                            onClick={() => handleArchiveToggle(kpi.id)}
                            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                              archived
                                ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                : 'bg-white text-[#888888] hover:text-amber-700 border-[#e2ebd9] hover:border-amber-300'
                            }`}
                            title={archived ? 'Restore Archived Negative KPI' : 'Archive Negative KPI'}
                          >
                            {archived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Penalty rule summary + scope */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200/50 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#666666] flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-rose-600" />
                          Teams:
                        </span>
                        {!kpi.assignedTeams || kpi.assignedTeams.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#e2ebd9] text-[#555555] font-semibold">
                            All Teams
                          </span>
                        ) : (
                          kpi.assignedTeams.map((tid) => {
                            const tObj = teams.find((t) => t.id.toLowerCase() === tid.toLowerCase());
                            return (
                              <span
                                key={tid}
                                className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-bold"
                              >
                                {tObj?.name || tid.toUpperCase()}
                              </span>
                            );
                          })
                        )}

                        <span className="font-bold text-[#666666] ml-2">Profiles:</span>
                        {!kpi.assignedProfiles || kpi.assignedProfiles.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#e2ebd9] text-[#555555] font-semibold">
                            All Profiles
                          </span>
                        ) : (
                          kpi.assignedProfiles.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 font-bold"
                            >
                              {p}
                            </span>
                          ))
                        )}
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-rose-800">
                        <span className="px-2 py-0.5 rounded-md bg-rose-100/80 border border-rose-200">
                          {calcType === 'fixed_deduction'
                            ? `-${pts} pts flat when >= 1`
                            : calcType === 'percentage'
                            ? `-${pts}% of Positive Score × count`
                            : `-${pts} pts per ${kpi.unit || 'occurrence'}`}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#f8faf6] border border-[#e2ebd9] text-[#555555]">
                          {maxCap > 0 ? `Max cap: -${maxCap} pts` : 'No cap'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

            {localKpis.filter((kpi) => isNegativeKPI(kpi) && (showArchivedNegKpis || !isKPIArchived(kpi)))
              .length === 0 && (
              <div className="p-8 text-center text-xs text-[#666666] bg-[#f8faf6] rounded-2xl border border-[#e2ebd9]">
                No negative KPIs configured. Click <strong>Add Negative KPI</strong> or{' '}
                <strong>Restore Defaults</strong> above.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 5: GLOBAL SCORING RULES
          ======================================================== */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#e2ebd9] bg-white p-6 space-y-4 shadow-sm">
            <h3 className="text-sm font-black text-[#101010] uppercase tracking-wider border-b border-[#e2ebd9] pb-3">
              Global Scoring & Display Thresholds
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#555555] uppercase tracking-wider mb-1.5">
                  Currency Symbol
                </label>
                <select
                  value={localSettings.currencySymbol}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      currencySymbol: e.target.value,
                      currency: e.target.value === '$' ? 'USD' : e.target.value === '€' ? 'EUR' : 'INR',
                    })
                  }
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                >
                  <option value="$">USD ($)</option>
                  <option value="€">EUR (€)</option>
                  <option value="£">GBP (£)</option>
                  <option value="₹">INR (₹)</option>
                  <option value="AED">AED</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#555555] uppercase tracking-wider mb-1.5">
                  Score Display Decimals
                </label>
                <select
                  value={localSettings.scoreDecimalPlaces}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      scoreDecimalPlaces: Number(e.target.value),
                    })
                  }
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                >
                  <option value={2}>2 Decimal Places (Standard, e.g. 68.02)</option>
                  <option value={1}>1 Decimal Place (e.g. 68.0)</option>
                  <option value={0}>0 Decimal Places (Rounded Integer)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#555555] uppercase tracking-wider mb-1.5">
                  Max Achievement Cap (%)
                </label>
                <input
                  type="number"
                  min="50"
                  max="200"
                  value={localSettings.achievementCap ?? ''}
                  onChange={(e) =>
                    setLocalSettings({
                      ...localSettings,
                      achievementCap: Number(e.target.value),
                    })
                  }
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#101010] font-mono focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                />
                <span className="text-[10px] text-[#888888] font-medium mt-1 block">
                  Standard cap is 100% to prevent over-weighting
                </span>
              </div>
            </div>

            {/* Performance Bands Thresholds */}
            <div className="pt-4 border-t border-[#e2ebd9]">
              <h4 className="text-xs font-black text-[#101010] uppercase tracking-wider mb-3">
                Performance Rating Bands (Score Cutoffs)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-emerald-700 uppercase mb-1">
                    Excellent Cutoff
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={localSettings.excellenceThreshold ?? ''}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        excellenceThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-emerald-700 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-blue-700 uppercase mb-1">
                    Very Good Cutoff
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={localSettings.veryGoodThreshold ?? ''}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        veryGoodThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-blue-700 font-mono focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-amber-700 uppercase mb-1">
                    Good Cutoff
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={localSettings.goodThreshold ?? ''}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        goodThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-amber-700 font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Save Button Sticky Bottom Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3 sticky bottom-4 z-30 backdrop-blur-md">
        <div className="text-xs text-[#666666] font-medium text-center sm:text-left">
          {validation.isValid ? (
            <span className="text-emerald-700 font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Weight configuration balanced at 100%. Ready to save.
            </span>
          ) : (
            <span className="text-rose-700 font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              Weight total is {validation.totalWeight}%. Adjust weights in the Weights tab to equal 100%.
            </span>
          )}
        </div>

        {canEditKpis && (
          <button
            type="button"
            onClick={handleSave}
            disabled={!validation.isValid || isSaving}
            className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl text-xs font-black transition-all shadow-md cursor-pointer ${
              validation.isValid && !isSaving
                ? 'bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-[#8cc540]/25 transform hover:scale-[1.02] active:scale-[0.98]'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving Changes...' : 'Save All Target & KPI Changes'}</span>
          </button>
        )}
      </div>

      {/* Create / Edit KPI Modal */}
      {kpiModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setKpiModalOpen(false)}
        >
          <div
            className="relative w-full max-w-xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-shrink-0 flex items-center justify-between p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div>
                <h3 className="text-base font-black text-[#101010]">
                  {editingKpiId ? 'Edit KPI Configuration' : 'Create New Dynamic KPI'}
                </h3>
                <p className="text-xs text-[#666666]">
                  Configured KPIs automatically appear in Weekly Performance Submissions for matching Teams & Profiles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKpiModalOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-[#edf3e7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveKPIModal} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {/* KPI Type Selector */}
                <div>
                  <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1.5">
                    KPI Type
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setKpiFormType('positive');
                        if (!editingKpiId) {
                          setKpiFormUnit('Units');
                          setKpiFormWeight(10);
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        kpiFormType === 'positive'
                          ? 'bg-[#f0f4ec] border-[#8cc540] ring-2 ring-[#8cc540]/30'
                          : 'bg-[#f8faf6] border-[#e2ebd9] text-[#666666]'
                      }`}
                    >
                      <div className="text-xs font-black text-[#101010]">Positive KPI</div>
                      <div className="text-[10px] text-[#555555] mt-0.5">Counts toward 100% weight</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setKpiFormType('negative');
                        if (!editingKpiId) {
                          setKpiFormUnit('occurrences');
                          setKpiFormWeight(0);
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        kpiFormType === 'negative'
                          ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-300/40'
                          : 'bg-[#f8faf6] border-[#e2ebd9] text-[#666666]'
                      }`}
                    >
                      <div className="text-xs font-black text-rose-900">Negative KPI (Penalty)</div>
                      <div className="text-[10px] text-rose-700 mt-0.5">Deducts penalty from score</div>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                      KPI Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={kpiFormType === 'negative' ? 'e.g. Missed SLA Deadline' : 'e.g. Organic Traffic Growth'}
                      value={kpiFormName}
                      onChange={(e) => setKpiFormName(e.target.value)}
                      className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                      Metric Key {editingKpiId ? '(Locked)' : '(Auto / Custom)'}
                    </label>
                    <input
                      type="text"
                      disabled={Boolean(editingKpiId)}
                      placeholder={kpiFormType === 'negative' ? 'e.g. missedSla' : 'e.g. organicTraffic'}
                      value={kpiFormKey}
                      onChange={(e) => setKpiFormKey(e.target.value)}
                      className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-mono text-[#101010] disabled:opacity-60"
                    />
                  </div>
                </div>

                {kpiFormType === 'negative' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Penalty Category
                        </label>
                        <select
                          value={kpiFormNegCategory}
                          onChange={(e) => setKpiFormNegCategory(e.target.value as NegativeKPICategory)}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        >
                          {NEGATIVE_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Calculation Type
                        </label>
                        <select
                          value={kpiFormCalcType}
                          onChange={(e) => setKpiFormCalcType(e.target.value as NegativeKPICalculationType)}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        >
                          {NEGATIVE_CALC_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label} — {opt.desc}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-rose-700 uppercase mb-1">
                          {kpiFormCalcType === 'percentage' ? 'Penalty (%)' : 'Penalty Points'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={kpiFormPenaltyPoints}
                          onChange={(e) => setKpiFormPenaltyPoints(sanitizeNumber(e.target.value))}
                          className="w-full bg-rose-50/40 border border-rose-200 rounded-xl px-3 py-2 text-xs font-black text-rose-800 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Max Penalty (0 = No Cap)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={kpiFormMaxPenalty}
                          onChange={(e) => setKpiFormMaxPenalty(sanitizeNumber(e.target.value))}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Unit
                        </label>
                        <input
                          type="text"
                          value={kpiFormUnit}
                          onChange={(e) => setKpiFormUnit(e.target.value)}
                          placeholder="e.g. orders, reviews"
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Weight (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={kpiFormWeight}
                          onChange={(e) => setKpiFormWeight(Number(e.target.value))}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Unit
                        </label>
                        <input
                          type="text"
                          value={kpiFormUnit}
                          onChange={(e) => setKpiFormUnit(e.target.value)}
                          placeholder="e.g. %, Leads, $"
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Monthly Target
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={kpiFormDefaultTarget}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setKpiFormDefaultTarget(v);
                            setKpiFormWeeklyTarget(Math.round((v / 4) * 100) / 100);
                          }}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                          Weekly Target
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={kpiFormWeeklyTarget}
                          onChange={(e) => setKpiFormWeeklyTarget(Number(e.target.value))}
                          className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                        Scoring Method
                      </label>
                      <select
                        value={kpiFormScoringMethod}
                        onChange={(e) => setKpiFormScoringMethod(e.target.value as KPIScoringMethod)}
                        className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
                      >
                        {SCORING_METHOD_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} — {opt.desc}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {/* Assign to Teams */}
                <div>
                  <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1.5">
                    Assign to Teams (Leave all unchecked for All Teams)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {teams
                      .filter((t) => t.isActive)
                      .map((team) => {
                        const checked = kpiFormAssignedTeams.some(
                          (x) => x.toLowerCase() === team.id.toLowerCase()
                        );
                        return (
                          <button
                            key={team.id}
                            type="button"
                            onClick={() =>
                              setKpiFormAssignedTeams((prev) =>
                                checked
                                  ? prev.filter((x) => x.toLowerCase() !== team.id.toLowerCase())
                                  : [...prev, team.id]
                              )
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              checked
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-[#f8faf6] text-[#555555] border-[#e2ebd9]'
                            }`}
                          >
                            {team.name} ({team.code})
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Assign to Profiles */}
                <div>
                  <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1.5">
                    Assign to Profiles (Leave all unchecked for All Profiles)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {profiles
                      .filter((p) => p.isActive)
                      .map((prof) => {
                        const checked = kpiFormAssignedProfiles.some(
                          (x) => x.toUpperCase() === prof.code.toUpperCase()
                        );
                        return (
                          <button
                            key={prof.code}
                            type="button"
                            onClick={() =>
                              setKpiFormAssignedProfiles((prev) =>
                                checked
                                  ? prev.filter((x) => x.toUpperCase() !== prof.code.toUpperCase())
                                  : [...prev, prof.code]
                              )
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              checked
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-[#f8faf6] text-[#555555] border-[#e2ebd9]'
                            }`}
                          >
                            {prof.code} ({prof.name})
                          </button>
                        );
                      })}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                    Description / Evaluation Guidance
                  </label>
                  <input
                    type="text"
                    placeholder="Optional helper shown to submitters..."
                    value={kpiFormDescription}
                    onChange={(e) => setKpiFormDescription(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs text-[#101010]"
                  />
                </div>

                {kpiFormType === 'positive' && (
                  <div className="flex items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#101010] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={kpiFormIsCurrency}
                        onChange={(e) => setKpiFormIsCurrency(e.target.checked)}
                      />
                      Format as Currency
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#101010] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={kpiFormIsRating}
                        onChange={(e) => setKpiFormIsRating(e.target.checked)}
                      />
                      Star Rating Metric (0–5)
                    </label>
                  </div>
                )}
              </div>

              <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 sm:p-5 border-t border-[#e2ebd9] bg-[#f8faf6]">
                <button
                  type="button"
                  onClick={() => setKpiModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] hover:bg-[#edf3e7] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-sm cursor-pointer"
                >
                  {editingKpiId ? 'Apply Changes' : 'Add KPI to List'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
