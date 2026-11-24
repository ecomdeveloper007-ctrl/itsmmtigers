import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  PlusCircle,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  Eye,
  Edit3,
  Trash2,
  Save,
  Send,
  AlertCircle,
  X,
  UserCheck,
  Building2,
  Briefcase,
  Target,
} from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import { OrgService } from '../../services/orgService';
import {
  calculateDynamicKPIScore,
  calculateEvaluationSummary,
  formatDynamicKPIValue,
  getScoringMethodLabel,
  resolveApplicableKPIsForEvaluation,
} from '../../services/orgCalculationService';
import {
  DynamicKPIFrequency,
  EvaluationStatus,
  IndividualEvaluation,
} from '../../types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const IndividualEvaluationView: React.FC = () => {
  const {
    teams,
    authorizedTeams,
    profiles,
    dynamicKPIs,
    visibleEvaluations,
    saveEvaluation,
    reviewEvaluation,
    deleteEvaluation,
    isLoadingOrg,
  } = useOrg();
  const { currentUser, allUsers, isSuperAdmin } = useAuth();
  const { settings, selectedMonth, selectedYear } = useApp();
  const { hasPermission } = usePermissions();

  const [subTab, setSubTab] = useState<'form' | 'queue'>('queue');

  // Form State (Steps 1-8)
  const [editingEvalId, setEditingEvalId] = useState<string | null>(null);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [frequency, setFrequency] = useState<DynamicKPIFrequency>('monthly');
  const [month, setMonth] = useState<string>(selectedMonth || 'September');
  const [year, setYear] = useState<number>(selectedYear || 2026);
  const [weekName, setWeekName] = useState<string>('Week 1');
  const [evaluationDate, setEvaluationDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [actualValues, setActualValues] = useState<Record<string, string>>({});
  const [kpiNotes, setKpiNotes] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Queue Filters & Modals (Step 9)
  const [queueTeamFilter, setQueueTeamFilter] = useState<string>('all');
  const [queueStatusFilter, setQueueStatusFilter] = useState<'all' | EvaluationStatus>('all');
  const [queueSearch, setQueueSearch] = useState<string>('');
  const [viewingEval, setViewingEval] = useState<IndividualEvaluation | null>(null);
  const [reviewingEval, setReviewingEval] = useState<IndividualEvaluation | null>(null);
  const [reviewComments, setReviewComments] = useState<string>('');
  const [isReviewing, setIsReviewing] = useState<boolean>(false);

  const canCreate = hasPermission('eval.evaluations', 'create');
  const canEdit = hasPermission('eval.evaluations', 'edit');
  const canApprove = hasPermission('eval.evaluations', 'approve');
  const canDelete = hasPermission('eval.evaluations', 'delete');

  const evaluableTeams = useMemo(() => {
    const base = isSuperAdmin ? teams : authorizedTeams;
    return base.filter((t) => t.status === 'active');
  }, [teams, authorizedTeams, isSuperAdmin]);

  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId),
    [teams, selectedTeamId]
  );

  // Step 2: Employees belonging to selected team (or all active users if team has no members mapped yet for Super Admin)
  const teamEmployees = useMemo(() => {
    if (!selectedTeam) return [];
    const active = allUsers.filter((u) => u.status === 'active');
    const assignedIds = new Set(selectedTeam.memberIds || []);
    const matched = active.filter(
      (u) => assignedIds.has(u.uid) || (u.assignedTeamIds || []).includes(selectedTeam.id)
    );
    return matched.sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedTeam, allUsers]);

  // Available profiles for selected team & employee
  const teamProfiles = useMemo(() => {
    if (!selectedTeamId) return [];
    return profiles.filter(
      (p) => p.status === 'active' && (!p.teamId || p.teamId === selectedTeamId)
    );
  }, [profiles, selectedTeamId]);

  // Step 4: Applicable KPIs for selected team + optional profile + frequency
  const applicableKPIs = useMemo(() => {
    if (!selectedTeamId) return [];
    return resolveApplicableKPIsForEvaluation(
      dynamicKPIs,
      selectedTeamId,
      selectedProfileId,
      frequency
    );
  }, [dynamicKPIs, selectedTeamId, selectedProfileId, frequency]);

  // Step 6: Live score calculation
  const liveScorePreview = useMemo(() => {
    const decimals = settings?.scoreDecimalPlaces ?? 2;
    const entries = applicableKPIs.map((kpi) => {
      const val = Number(actualValues[kpi.id] ?? 0);
      return calculateDynamicKPIScore(kpi, val, decimals, kpiNotes[kpi.id]);
    });
    const summary = calculateEvaluationSummary(entries, settings);
    return { entries, ...summary };
  }, [applicableKPIs, actualValues, kpiNotes, settings]);

  const periodLabel = useMemo(() => {
    if (frequency === 'daily') return `${evaluationDate} (Daily)`;
    if (frequency === 'weekly') return `${month} ${year} - ${weekName}`;
    return `${month} ${year}`;
  }, [frequency, month, year, weekName, evaluationDate]);

  const resetForm = (teamIdDefault?: string) => {
    setEditingEvalId(null);
    setSelectedTeamId(teamIdDefault || evaluableTeams[0]?.id || '');
    setSelectedEmployeeId('');
    setSelectedProfileId('');
    setFrequency('monthly');
    setMonth(selectedMonth || 'September');
    setYear(selectedYear || 2026);
    setWeekName('Week 1');
    setEvaluationDate(new Date().toISOString().split('T')[0]);
    setActualValues({});
    setKpiNotes({});
    setComments('');
  };

  const handleEmployeeChange = (empUid: string) => {
    setSelectedEmployeeId(empUid);
    // Auto-select matching profile if employee is assigned to one in this team
    const matchingProfile = teamProfiles.find((p) => (p.memberIds || []).includes(empUid));
    setSelectedProfileId(matchingProfile ? matchingProfile.id : '');
  };

  const handleLoadDraftIntoForm = (ev: IndividualEvaluation) => {
    setEditingEvalId(ev.id);
    setSelectedTeamId(ev.teamId);
    setSelectedEmployeeId(ev.employeeId);
    setSelectedProfileId(ev.profileId || '');
    setFrequency(ev.frequency);
    setMonth(ev.month);
    setYear(ev.year);
    setWeekName(ev.weekName || 'Week 1');
    setEvaluationDate(ev.evaluationDate || new Date().toISOString().split('T')[0]);

    const vals: Record<string, string> = {};
    const notes: Record<string, string> = {};
    for (const entry of ev.kpiEntries || []) {
      vals[entry.kpiId] = String(entry.actualValue);
      if (entry.notes) notes[entry.kpiId] = entry.notes;
    }
    setActualValues(vals);
    setKpiNotes(notes);
    setComments(ev.comments || '');
    setSubTab('form');
  };

  const handleSaveEvaluation = async (targetStatus: 'draft' | 'submitted') => {
    if (!currentUser || !selectedTeam) return;
    const emp = allUsers.find((u) => u.uid === selectedEmployeeId);
    if (!emp) return;
    if (liveScorePreview.entries.length === 0) return;

    setIsSaving(true);
    try {
      const prof = profiles.find((p) => p.id === selectedProfileId);
      const now = new Date().toISOString();

      const payload: IndividualEvaluation = {
        id:
          editingEvalId ||
          `eval_${selectedTeam.code.toLowerCase()}_${emp.uid}_${Date.now().toString(36)}`,
        employeeId: emp.uid,
        employeeUserId: emp.userId,
        employeeName: emp.name,
        employeeEmail: emp.email,
        employeeAvatar: emp.avatarUrl,
        teamId: selectedTeam.id,
        teamName: selectedTeam.name,
        teamCode: selectedTeam.code,
        profileId: prof?.id || '',
        profileName: prof?.name || '',
        profileCode: prof?.code || '',
        frequency,
        periodLabel,
        month,
        year,
        weekName: frequency === 'weekly' ? weekName : undefined,
        evaluationDate: frequency === 'daily' ? evaluationDate : undefined,
        kpiEntries: liveScorePreview.entries,
        totalWeightage: liveScorePreview.totalWeightage,
        overallScore: liveScorePreview.overallScore,
        performanceBand: liveScorePreview.performanceBand,
        evaluatorId: currentUser.uid,
        evaluatorName: currentUser.name,
        evaluatorRole: currentUser.role,
        comments: comments.trim(),
        status: targetStatus,
        createdAt: now,
        updatedAt: now,
      };

      const saved = await saveEvaluation(payload);
      if (saved) {
        resetForm(selectedTeam.id);
        setSubTab('queue');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReviewSubmit = async (decision: 'approved' | 'rejected') => {
    if (!reviewingEval) return;
    setIsReviewing(true);
    try {
      const ok = await reviewEvaluation(reviewingEval.id, decision, reviewComments);
      if (ok) {
        setReviewingEval(null);
        setReviewComments('');
      }
    } finally {
      setIsReviewing(false);
    }
  };

  const filteredQueue = useMemo(() => {
    return visibleEvaluations.filter((ev) => {
      const matchesTeam = queueTeamFilter === 'all' || ev.teamId === queueTeamFilter;
      const matchesStatus = queueStatusFilter === 'all' || ev.status === queueStatusFilter;
      const q = queueSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        ev.employeeName.toLowerCase().includes(q) ||
        ev.teamName.toLowerCase().includes(q) ||
        ev.periodLabel.toLowerCase().includes(q) ||
        (ev.profileCode || '').toLowerCase().includes(q);
      return matchesTeam && matchesStatus && matchesSearch;
    });
  }, [visibleEvaluations, queueTeamFilter, queueStatusFilter, queueSearch]);

  const queueStats = useMemo(() => {
    return {
      total: visibleEvaluations.length,
      draft: visibleEvaluations.filter((e) => e.status === 'draft').length,
      submitted: visibleEvaluations.filter((e) => e.status === 'submitted').length,
      approved: visibleEvaluations.filter((e) => e.status === 'approved').length,
    };
  }, [visibleEvaluations]);

  const getStatusBadge = (st: EvaluationStatus) => {
    switch (st) {
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Approved
          </span>
        );
      case 'submitted':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-blue-50 text-blue-800 border border-blue-200">
            <Clock className="w-3 h-3" /> Submitted (Pending Review)
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-rose-50 text-rose-800 border border-rose-200">
            <XCircle className="w-3 h-3" /> Rejected
          </span>
        );
      case 'draft':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-amber-50 text-amber-800 border border-amber-200">
            <FileText className="w-3 h-3" /> Draft
          </span>
        );
    }
  };

  const canReviewSpecificEval = (ev: IndividualEvaluation) => {
    if (!canApprove) return false;
    if (isSuperAdmin) return true;
    const team = teams.find((t) => t.id === ev.teamId);
    return OrgService.isTeamManager(currentUser, team) && ev.employeeId !== currentUser?.uid;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              <ClipboardCheck className="w-5 h-5 text-[#598327]" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Performance Management → Individual Evaluation
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Evaluate individual employees using their team and profile KPIs, save drafts or submit for manager approval, and preserve historical KPI snapshots.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#f0f4ec] p-1.5 rounded-2xl border border-[#e2ebd9]">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
              subTab === 'queue'
                ? 'bg-[#101010] text-white shadow-xs'
                : 'text-[#555555] hover:text-[#101010]'
            }`}
          >
            Evaluations & Approvals ({queueStats.total})
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                if (!editingEvalId) resetForm();
                setSubTab('form');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                subTab === 'form'
                  ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                  : 'text-[#555555] hover:text-[#101010]'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>{editingEvalId ? 'Editing Draft' : 'New Evaluation'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab 1: 9-Step Evaluation Workflow Form */}
      {subTab === 'form' ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-sm space-y-6">
          {evaluableTeams.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Building2 className="w-10 h-10 text-[#888888]/50 mx-auto" />
              <h3 className="text-base font-black text-[#101010]">No Authorized Active Teams Available</h3>
              <p className="text-xs text-[#666666] max-w-md mx-auto">
                {teams.length === 0
                  ? 'Super Admin needs to create at least one team and configure KPIs in Organization Settings first.'
                  : 'You are not assigned as a manager/evaluator for any active team.'}
              </p>
            </div>
          ) : (
            <>
              {/* Steps 1 - 3: Team, Employee/Profile, Evaluation Period */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Step 1 */}
                <div className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                  <span className="text-[10px] font-black text-[#598327] uppercase tracking-wider">
                    Step 1 • Select Team / Department
                  </span>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => {
                      setSelectedTeamId(e.target.value);
                      setSelectedEmployeeId('');
                      setSelectedProfileId('');
                      setActualValues({});
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                  >
                    <option value="">Choose Team...</option>
                    {evaluableTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Step 2 */}
                <div className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                  <span className="text-[10px] font-black text-[#598327] uppercase tracking-wider">
                    Step 2 • Select Employee & Profile
                  </span>
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => handleEmployeeChange(e.target.value)}
                    disabled={!selectedTeamId}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010] disabled:opacity-50"
                  >
                    <option value="">
                      {teamEmployees.length === 0
                        ? 'No members assigned to this team'
                        : 'Select Employee...'}
                    </option>
                    {teamEmployees.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.name} ({u.userId})
                      </option>
                    ))}
                  </select>

                  {teamProfiles.length > 0 && (
                    <select
                      value={selectedProfileId}
                      onChange={(e) => setSelectedProfileId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                    >
                      <option value="">No Specific Profile (Team KPIs Only)</option>
                      {teamProfiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Step 3 */}
                <div className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                  <span className="text-[10px] font-black text-[#598327] uppercase tracking-wider">
                    Step 3 • Evaluation Period
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={frequency}
                      onChange={(e) => setFrequency(e.target.value as DynamicKPIFrequency)}
                      className="px-2.5 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="weekly">Weekly</option>
                      <option value="daily">Daily</option>
                    </select>

                    {frequency === 'daily' ? (
                      <input
                        type="date"
                        value={evaluationDate}
                        onChange={(e) => setEvaluationDate(e.target.value)}
                        className="px-2.5 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                      />
                    ) : (
                      <select
                        value={month}
                        onChange={(e) => setMonth(e.target.value)}
                        className="px-2.5 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                      >
                        {MONTHS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {frequency !== 'daily' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={2024}
                        max={2035}
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                        className="px-2.5 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                      />
                      {frequency === 'weekly' && (
                        <select
                          value={weekName}
                          onChange={(e) => setWeekName(e.target.value)}
                          className="px-2.5 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-bold text-[#101010]"
                        >
                          <option value="Week 1">Week 1</option>
                          <option value="Week 2">Week 2</option>
                          <option value="Week 3">Week 3</option>
                          <option value="Week 4">Week 4</option>
                          <option value="Week 5">Week 5</option>
                        </select>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Steps 4 - 6: Dynamic KPI Inputs & Live Score Preview */}
              {selectedTeamId && selectedEmployeeId ? (
                applicableKPIs.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] text-center space-y-2">
                    <Target className="w-8 h-8 text-amber-500 mx-auto" />
                    <h4 className="text-sm font-black text-[#101010]">
                      No Active {frequency.toUpperCase()} KPIs Configured
                    </h4>
                    <p className="text-xs text-[#666666] max-w-md mx-auto">
                      No active KPIs were found for <strong>{selectedTeam?.name}</strong>
                      {selectedProfileId
                        ? ` / ${profiles.find((p) => p.id === selectedProfileId)?.code}`
                        : ''}{' '}
                      at <strong>{frequency}</strong> evaluation frequency. Configure KPIs in Organization Settings → KPI Management first.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-[#101010]">
                          Steps 4–6 • Enter KPI Actuals & Review Live Score ({applicableKPIs.length} KPIs loaded)
                        </h3>
                        <p className="text-[11px] text-[#666666]">
                          Target, weightage, and scoring method are snapshotted into this evaluation record.
                        </p>
                      </div>
                      <div className="flex items-center gap-3 bg-[#101010] text-white px-4 py-2.5 rounded-2xl">
                        <div>
                          <span className="text-[10px] text-[#aaaaaa] block uppercase font-bold">
                            Overall Weighted Score
                          </span>
                          <span className="text-lg font-black text-[#8cc540]">
                            {liveScorePreview.overallScore}%
                          </span>
                        </div>
                        <div className="h-8 w-px bg-white/15" />
                        <div>
                          <span className="text-[10px] text-[#aaaaaa] block uppercase font-bold">
                            Performance Band
                          </span>
                          <span className="text-xs font-black text-white">
                            {liveScorePreview.performanceBand}
                          </span>
                        </div>
                      </div>
                    </div>

                    {Math.abs(liveScorePreview.totalWeightage - 100) > 0.01 && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          Loaded KPI weightages total <strong>{liveScorePreview.totalWeightage}%</strong> (recommended 100%). The overall score is normalized proportionally across loaded KPIs.
                        </span>
                      </div>
                    )}

                    <div className="space-y-3">
                      {applicableKPIs.map((kpi, idx) => {
                        const computed = liveScorePreview.entries[idx];
                        return (
                          <div
                            key={kpi.id}
                            className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                          >
                            <div className="lg:col-span-5">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-sm text-[#101010]">
                                  {kpi.name}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#8cc540]/20 text-[#2d4317] text-[10px] font-black">
                                  {kpi.weightage}%
                                </span>
                              </div>
                              {kpi.description && (
                                <p className="text-[11px] text-[#666666] mt-0.5">
                                  {kpi.description}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] font-bold text-[#555555]">
                                <span>
                                  Target:{' '}
                                  <strong className="text-[#101010]">
                                    {formatDynamicKPIValue(
                                      kpi.targetValue,
                                      kpi.measurementUnit,
                                      kpi.customUnitLabel
                                    )}
                                  </strong>
                                </span>
                                <span>•</span>
                                <span>{getScoringMethodLabel(kpi.scoringMethod)}</span>
                              </div>
                            </div>

                            <div className="lg:col-span-3">
                              <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                                Actual ({kpi.customUnitLabel || kpi.measurementUnit})
                              </label>
                              {kpi.measurementUnit === 'Yes/No' ? (
                                <select
                                  value={actualValues[kpi.id] ?? '0'}
                                  onChange={(e) =>
                                    setActualValues({
                                      ...actualValues,
                                      [kpi.id]: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-black text-[#101010]"
                                >
                                  <option value="1">Yes (Achieved)</option>
                                  <option value="0">No (Not Achieved)</option>
                                </select>
                              ) : (
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={actualValues[kpi.id] ?? ''}
                                  onChange={(e) =>
                                    setActualValues({
                                      ...actualValues,
                                      [kpi.id]: e.target.value,
                                    })
                                  }
                                  placeholder="0"
                                  className="w-full px-3 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs font-black text-[#101010]"
                                />
                              )}
                            </div>

                            <div className="lg:col-span-2">
                              <label className="block text-[10px] font-bold text-[#555555] uppercase mb-1">
                                KPI Note (Optional)
                              </label>
                              <input
                                type="text"
                                value={kpiNotes[kpi.id] ?? ''}
                                onChange={(e) =>
                                  setKpiNotes({ ...kpiNotes, [kpi.id]: e.target.value })
                                }
                                placeholder="Context..."
                                className="w-full px-3 py-2 rounded-xl border border-[#e2ebd9] bg-white text-xs text-[#101010]"
                              />
                            </div>

                            <div className="lg:col-span-2 text-right">
                              <span className="text-[10px] font-bold text-[#666666] uppercase block">
                                Achievement / Weight
                              </span>
                              <span className="text-sm font-black text-[#101010]">
                                {computed?.achievementPct ?? 0}%
                              </span>
                              <span className="block text-[11px] font-bold text-[#436320]">
                                +{computed?.weightedScore ?? 0} pts
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Step 7: Evaluator Comments */}
                    <div className="pt-2">
                      <label className="block text-xs font-black text-[#101010] mb-1.5">
                        Step 7 • Evaluator Comments & Feedback
                      </label>
                      <textarea
                        rows={3}
                        value={comments}
                        onChange={(e) => setComments(e.target.value)}
                        placeholder="Provide qualitative feedback, strengths, coaching notes, or improvement targets..."
                        className="w-full px-4 py-3 rounded-2xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-medium text-[#101010]"
                      />
                    </div>

                    {/* Step 8: Save as Draft or Submit */}
                    <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#e2ebd9]">
                      <button
                        type="button"
                        onClick={() => {
                          resetForm();
                          setSubTab('queue');
                        }}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#f5f5f5] hover:bg-[#e8ece4] text-[#333333] cursor-pointer"
                      >
                        Cancel
                      </button>

                      {(canCreate || canEdit) && (
                        <>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSaveEvaluation('draft')}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 disabled:opacity-50 cursor-pointer"
                          >
                            <Save className="w-4 h-4" />
                            <span>Save as Draft</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleSaveEvaluation('submitted')}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            <span>Submit for Approval</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              ) : (
                <div className="p-8 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] text-center text-xs text-[#666666]">
                  Select a Team and Employee above to load their assigned KPIs.
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* Sub-tab 2: Evaluations Queue & Manager Review (Step 9) */
        <div className="space-y-4">
          {/* Counters */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
              <span className="text-[10px] font-bold text-[#666666] uppercase block">
                Total Evaluations
              </span>
              <span className="text-2xl font-black text-[#101010] mt-1 block">
                {queueStats.total}
              </span>
            </div>
            <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
              <span className="text-[10px] font-bold text-amber-800 uppercase block">
                Drafts
              </span>
              <span className="text-2xl font-black text-amber-700 mt-1 block">
                {queueStats.draft}
              </span>
            </div>
            <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
              <span className="text-[10px] font-bold text-blue-800 uppercase block">
                Pending Approval
              </span>
              <span className="text-2xl font-black text-blue-700 mt-1 block">
                {queueStats.submitted}
              </span>
            </div>
            <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
              <span className="text-[10px] font-bold text-emerald-800 uppercase block">
                Approved Evaluations
              </span>
              <span className="text-2xl font-black text-emerald-700 mt-1 block">
                {queueStats.approved}
              </span>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search by employee, team, period..."
              className="flex-1 max-w-md px-3.5 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={queueTeamFilter}
                onChange={(e) => setQueueTeamFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
              >
                <option value="all">All Authorized Teams</option>
                {(isSuperAdmin ? teams : authorizedTeams).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>

              <select
                value={queueStatusFilter}
                onChange={(e) => setQueueStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
              >
                <option value="all">All Statuses</option>
                <option value="draft">Draft</option>
                <option value="submitted">Submitted (Pending Review)</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>

          {/* Evaluations Table or Empty State */}
          {isLoadingOrg ? (
            <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-sm font-bold text-[#666666]">
              Loading evaluations...
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-3 shadow-sm">
              <ClipboardCheck className="w-10 h-10 text-[#598327]/50 mx-auto" />
              <h3 className="text-base font-black text-[#101010]">
                {visibleEvaluations.length === 0
                  ? 'No individual evaluations recorded yet'
                  : 'No evaluations match your filters'}
              </h3>
              <p className="text-xs text-[#666666] max-w-md mx-auto">
                {visibleEvaluations.length === 0
                  ? 'Start an evaluation by selecting a team, employee, and period. Performance results will be stored with full KPI snapshots.'
                  : 'Try clearing or adjusting your team/status filters.'}
              </p>
              {visibleEvaluations.length === 0 && canCreate && evaluableTeams.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setSubTab('form');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  Start First Evaluation
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                      <th className="py-4 px-5">Employee</th>
                      <th className="py-4 px-4">Team & Profile Snapshot</th>
                      <th className="py-4 px-4">Period</th>
                      <th className="py-4 px-4">Score & Band</th>
                      <th className="py-4 px-4">Evaluator</th>
                      <th className="py-4 px-4">Status</th>
                      <th className="py-4 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf3e7] text-xs">
                    {filteredQueue.map((ev) => (
                      <tr key={ev.id} className="hover:bg-[#f8faf6] transition-colors">
                        <td className="py-4 px-5">
                          <p className="font-black text-[#101010]">{ev.employeeName}</p>
                          <p className="text-[11px] text-[#666666]">{ev.employeeEmail || ev.employeeUserId}</p>
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-bold text-[#101010] block">
                            {ev.teamName} ({ev.teamCode})
                          </span>
                          {ev.profileCode && (
                            <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                              {ev.profileName} ({ev.profileCode})
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-bold text-[#101010] block">{ev.periodLabel}</span>
                          <span className="text-[10px] text-[#666666] capitalize">
                            {ev.frequency} • {ev.kpiEntries?.length || 0} KPIs
                          </span>
                        </td>

                        <td className="py-4 px-4">
                          <span className="text-sm font-black text-[#101010] block">
                            {ev.overallScore}%
                          </span>
                          <span className="text-[10px] font-bold text-[#436320]">
                            {ev.performanceBand}
                          </span>
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-bold text-[#333333] block">{ev.evaluatorName}</span>
                          {ev.reviewedByName && (
                            <span className="text-[10px] text-[#666666]">
                              Reviewed by: {ev.reviewedByName}
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-4">{getStatusBadge(ev.status)}</td>

                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingEval(ev)}
                              className="p-2 rounded-xl text-[#555555] hover:text-[#101010] hover:bg-[#f0f4ec] cursor-pointer"
                              title="View Scorecard"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {canEdit &&
                              (ev.status === 'draft' || ev.status === 'rejected' || isSuperAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => handleLoadDraftIntoForm(ev)}
                                  className="p-2 rounded-xl text-blue-600 hover:bg-blue-50 cursor-pointer"
                                  title="Edit Evaluation"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                              )}

                            {canReviewSpecificEval(ev) && ev.status === 'submitted' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewingEval(ev);
                                  setReviewComments(ev.reviewComments || '');
                                }}
                                className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
                              >
                                Review
                              </button>
                            )}

                            {canDelete && (ev.status !== 'approved' || isSuperAdmin) && (
                              <button
                                type="button"
                                onClick={() => deleteEvaluation(ev.id)}
                                className="p-2 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete Evaluation"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Scorecard Detail Modal */}
      {viewingEval && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setViewingEval(null)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div>
                <h3 className="text-lg font-black text-[#101010]">
                  {viewingEval.employeeName} — Performance Scorecard
                </h3>
                <p className="text-xs text-[#666666] mt-0.5">
                  {viewingEval.teamName} ({viewingEval.teamCode})
                  {viewingEval.profileCode ? ` • ${viewingEval.profileName} (${viewingEval.profileCode})` : ''} • {viewingEval.periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEval(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-2xl bg-[#101010] text-white">
                  <span className="text-[10px] text-[#aaaaaa] uppercase block">Overall Score</span>
                  <span className="text-xl font-black text-[#8cc540]">{viewingEval.overallScore}%</span>
                </div>
                <div className="p-3 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#666666] uppercase block">Band</span>
                  <span className="text-sm font-black text-[#101010]">{viewingEval.performanceBand}</span>
                </div>
                <div className="p-3 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#666666] uppercase block">Status</span>
                  <div className="mt-1">{getStatusBadge(viewingEval.status)}</div>
                </div>
                <div className="p-3 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#666666] uppercase block">Evaluator</span>
                  <span className="font-bold text-[#101010] block mt-0.5">{viewingEval.evaluatorName}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#e2ebd9] overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8faf6] border-b border-[#e2ebd9] text-[10px] font-black text-[#555555] uppercase">
                      <th className="py-3 px-4">KPI Snapshot</th>
                      <th className="py-3 px-3">Target</th>
                      <th className="py-3 px-3">Actual</th>
                      <th className="py-3 px-3">Weight</th>
                      <th className="py-3 px-3">Achievement</th>
                      <th className="py-3 px-4 text-right">Weighted Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf3e7]">
                    {(viewingEval.kpiEntries || []).map((entry) => (
                      <tr key={entry.kpiId}>
                        <td className="py-3 px-4">
                          <span className="font-bold text-[#101010] block">{entry.kpiName}</span>
                          {entry.notes && (
                            <span className="text-[10px] text-[#666666] italic">{entry.notes}</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {formatDynamicKPIValue(
                            entry.targetValue,
                            entry.measurementUnit,
                            entry.customUnitLabel
                          )}
                        </td>
                        <td className="py-3 px-3 font-bold text-[#101010]">
                          {formatDynamicKPIValue(
                            entry.actualValue,
                            entry.measurementUnit,
                            entry.customUnitLabel
                          )}
                        </td>
                        <td className="py-3 px-3">{entry.weightage}%</td>
                        <td className="py-3 px-3 font-bold">{entry.achievementPct}%</td>
                        <td className="py-3 px-4 text-right font-black text-[#436320]">
                          {entry.weightedScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {viewingEval.comments && (
                <div className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <span className="text-[10px] font-black text-[#555555] uppercase block mb-1">
                    Evaluator Feedback
                  </span>
                  <p className="text-[#101010] leading-relaxed">{viewingEval.comments}</p>
                </div>
              )}

              {viewingEval.reviewComments && (
                <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200">
                  <span className="text-[10px] font-black text-blue-800 uppercase block mb-1">
                    Reviewer Decision Notes ({viewingEval.reviewedByName})
                  </span>
                  <p className="text-blue-950 leading-relaxed">{viewingEval.reviewComments}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manager Review & Approval Modal (Step 9) */}
      {reviewingEval && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setReviewingEval(null)}
        >
          <div
            className="relative w-full max-w-lg bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#598327]" />
                <h3 className="text-base font-black text-[#101010]">
                  Review Evaluation — {reviewingEval.employeeName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewingEval(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] flex items-center justify-between">
                <div>
                  <span className="font-black text-[#101010] block">
                    {reviewingEval.teamName} ({reviewingEval.periodLabel})
                  </span>
                  <span className="text-[#666666]">
                    Submitted by {reviewingEval.evaluatorName}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-lg font-black text-[#436320] block">
                    {reviewingEval.overallScore}%
                  </span>
                  <span className="text-[10px] font-bold text-[#555555]">
                    {reviewingEval.performanceBand}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#333333] mb-1">
                  Approval / Rejection Comments
                </label>
                <textarea
                  rows={3}
                  value={reviewComments}
                  onChange={(e) => setReviewComments(e.target.value)}
                  placeholder="Add review notes for the evaluator and employee..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs text-[#101010]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isReviewing}
                  onClick={() => handleReviewSubmit('rejected')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={isReviewing}
                  onClick={() => handleReviewSubmit('approved')}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve Evaluation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
