import React, { useMemo, useState } from 'react';
import {
  Target,
  Plus,
  Search,
  Edit3,
  Power,
  Archive,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  Info,
  Lock,
} from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  DynamicKPIConfig,
  DynamicKPIFrequency,
  DynamicKPIScoringMethod,
  DynamicKPIStatus,
  DynamicKPIType,
  DynamicKPIUnit,
} from '../../types';
import {
  formatDynamicKPIValue,
  getScoringMethodLabel,
  validateDynamicKPIWeights,
} from '../../services/orgCalculationService';

export const KPIManagementView: React.FC = () => {
  const {
    dynamicKPIs,
    teams,
    profiles,
    evaluations,
    saveDynamicKPI,
    setDynamicKPIStatus,
    deleteDynamicKPI,
    isLoadingOrg,
  } = useOrg();
  const { hasPermission } = usePermissions();

  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [profileFilter, setProfileFilter] = useState<string>('all');
  const [freqFilter, setFreqFilter] = useState<'all' | DynamicKPIFrequency>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DynamicKPIStatus>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingKPI, setEditingKPI] = useState<DynamicKPIConfig | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form State (11 required attributes + customUnitLabel / maxValue)
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [teamId, setTeamId] = useState('');
  const [profileId, setProfileId] = useState('');
  const [kpiType, setKpiType] = useState<DynamicKPIType>('quantitative');
  const [measurementUnit, setMeasurementUnit] = useState<DynamicKPIUnit>('Number');
  const [customUnitLabel, setCustomUnitLabel] = useState('');
  const [targetValue, setTargetValue] = useState<string>('10');
  const [weightage, setWeightage] = useState<string>('25');
  const [scoringMethod, setScoringMethod] = useState<DynamicKPIScoringMethod>('linear_capped');
  const [evaluationFrequency, setEvaluationFrequency] = useState<DynamicKPIFrequency>('monthly');
  const [status, setStatus] = useState<DynamicKPIStatus>('active');
  const [maxValue, setMaxValue] = useState<string>('5');

  const canCreate = hasPermission('org.kpis', 'create');
  const canEdit = hasPermission('org.kpis', 'edit');
  const canManage = hasPermission('org.kpis', 'manage');
  const canDelete = hasPermission('org.kpis', 'delete');

  // Map KPI IDs that have historical evaluation dependencies
  const kpiDependencyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of evaluations) {
      for (const entry of ev.kpiEntries || []) {
        counts.set(entry.kpiId, (counts.get(entry.kpiId) || 0) + 1);
      }
    }
    return counts;
  }, [evaluations]);

  // Weightage summary for selected team/profile/frequency filter
  const activeScopeSummary = useMemo(() => {
    if (teamFilter === 'all') return null;
    const freq: DynamicKPIFrequency = freqFilter === 'all' ? 'monthly' : freqFilter;
    const prof = profileFilter === 'all' || profileFilter === 'team_wide' ? '' : profileFilter;
    return {
      ...validateDynamicKPIWeights(dynamicKPIs, teamFilter, prof, freq),
      teamName: teams.find((t) => t.id === teamFilter)?.name || teamFilter,
      profileName: prof ? profiles.find((p) => p.id === prof)?.name : 'Team-Wide (No Profile)',
      freq,
    };
  }, [dynamicKPIs, teamFilter, profileFilter, freqFilter, teams, profiles]);

  // Live preview of weightage inside Add/Edit Modal
  const modalWeightValidation = useMemo(() => {
    if (!teamId) return null;
    const base = validateDynamicKPIWeights(
      dynamicKPIs,
      teamId,
      profileId,
      evaluationFrequency,
      editingKPI?.id
    );
    const inputWeight = Number(weightage) || 0;
    const projectedTotal =
      status === 'active' ? base.totalWeight + inputWeight : base.totalWeight;
    return {
      ...base,
      projectedTotal,
      exceeds: projectedTotal > 100.01,
    };
  }, [dynamicKPIs, teamId, profileId, evaluationFrequency, editingKPI?.id, weightage, status]);

  const filteredKPIs = useMemo(() => {
    return dynamicKPIs.filter((k) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        k.name.toLowerCase().includes(q) ||
        k.description.toLowerCase().includes(q);
      const matchesTeam = teamFilter === 'all' || k.teamId === teamFilter;
      const matchesProfile =
        profileFilter === 'all' ||
        (profileFilter === 'team_wide' ? !k.profileId : k.profileId === profileFilter);
      const matchesFreq = freqFilter === 'all' || k.evaluationFrequency === freqFilter;
      const matchesStatus = statusFilter === 'all' || k.status === statusFilter;
      return matchesSearch && matchesTeam && matchesProfile && matchesFreq && matchesStatus;
    });
  }, [dynamicKPIs, search, teamFilter, profileFilter, freqFilter, statusFilter]);

  const availableProfilesForModalTeam = useMemo(() => {
    if (!teamId) return profiles;
    return profiles.filter((p) => !p.teamId || p.teamId === teamId);
  }, [profiles, teamId]);

  const openCreateModal = () => {
    setEditingKPI(null);
    setName('');
    setDescription('');
    setTeamId(teamFilter !== 'all' ? teamFilter : teams[0]?.id || '');
    setProfileId(profileFilter !== 'all' && profileFilter !== 'team_wide' ? profileFilter : '');
    setKpiType('quantitative');
    setMeasurementUnit('Number');
    setCustomUnitLabel('');
    setTargetValue('10');
    setWeightage('20');
    setScoringMethod('linear_capped');
    setEvaluationFrequency(freqFilter !== 'all' ? freqFilter : 'monthly');
    setStatus('active');
    setMaxValue('5');
    setIsModalOpen(true);
  };

  const openEditModal = (kpi: DynamicKPIConfig) => {
    setEditingKPI(kpi);
    setName(kpi.name);
    setDescription(kpi.description || '');
    setTeamId(kpi.teamId);
    setProfileId(kpi.profileId || '');
    setKpiType(kpi.kpiType);
    setMeasurementUnit(kpi.measurementUnit);
    setCustomUnitLabel(kpi.customUnitLabel || '');
    setTargetValue(String(kpi.targetValue));
    setWeightage(String(kpi.weightage));
    setScoringMethod(kpi.scoringMethod);
    setEvaluationFrequency(kpi.evaluationFrequency);
    setStatus(kpi.status);
    setMaxValue(String(kpi.maxValue ?? 5));
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !teamId) return;
    setIsSaving(true);
    try {
      const saved = await saveDynamicKPI({
        id: editingKPI?.id,
        name: name.trim(),
        description: description.trim(),
        teamId,
        profileId,
        kpiType,
        measurementUnit,
        customUnitLabel: measurementUnit === 'Custom' ? customUnitLabel.trim() : undefined,
        targetValue: Number(targetValue) || 0,
        weightage: Number(weightage) || 0,
        scoringMethod,
        evaluationFrequency,
        status,
        maxValue: scoringMethod === 'rating_scale' ? Number(maxValue) || 5 : undefined,
      });
      if (saved) {
        setIsModalOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const getTeamName = (tid: string) => {
    const t = teams.find((item) => item.id === tid);
    return t ? `${t.name} (${t.code})` : tid;
  };

  const getProfileBadge = (pid?: string) => {
    if (!pid) return 'Team-Wide';
    const p = profiles.find((item) => item.id === pid);
    return p ? `${p.name} (${p.code})` : pid;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
              <Target className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Organization Settings → KPI Management
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Configure team-specific and profile-specific KPIs, measurement units, targets, weightages, scoring methods, and evaluation frequencies. Future KPI edits never rewrite historical evaluations.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={teams.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 transition-all disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create New KPI</span>
          </button>
        )}
      </div>

      {/* Legacy Preservation Notice */}
      <div className="bg-[#f3f8ef] border border-[#8cc540]/40 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#3d591d]">
        <Info className="w-4 h-4 text-[#598327] shrink-0 mt-0.5" />
        <span>
          Existing Project Management and Sales KPI calculations remain intact inside their dedicated modules. Use this section to manage dynamic KPIs across all custom teams, profiles, and Individual Evaluations.
        </span>
      </div>

      {/* Filters & Weightage Meter */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#e2ebd9] shadow-sm space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search KPIs by name or description..."
              className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl pl-9 pr-8 py-2 text-xs font-bold text-[#101010]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#888888]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={teamFilter}
            onChange={(e) => {
              setTeamFilter(e.target.value);
              setProfileFilter('all');
            }}
            aria-label="Filter by Team"
            className="bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
          >
            <option value="all">All Teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>

          <select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            aria-label="Filter by Profile"
            className="bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010]"
          >
            <option value="all">All Profiles</option>
            <option value="team_wide">Team-Wide Only (No Profile)</option>
            {profiles
              .filter((p) => teamFilter === 'all' || !p.teamId || p.teamId === teamFilter)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={freqFilter}
              onChange={(e) => setFreqFilter(e.target.value as any)}
              aria-label="Filter by Frequency"
              className="flex-1 bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-xs font-bold text-[#101010]"
            >
              <option value="all">All Periods</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              aria-label="Filter by Status"
              className="flex-1 bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-2.5 py-2 text-xs font-bold text-[#101010]"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        {/* Live Scope Weightage Meter */}
        {activeScopeSummary && (
          <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <span className="font-black text-[#101010]">
                Active Weightage Allocation ({activeScopeSummary.teamName} •{' '}
                {activeScopeSummary.profileName} • {activeScopeSummary.freq.toUpperCase()})
              </span>
              <p className="text-[11px] text-[#666666] mt-0.5">
                {activeScopeSummary.count} active KPI(s). Remaining capacity:{' '}
                <strong>{activeScopeSummary.remainingWeight}%</strong>
              </p>
            </div>
            <div className="flex items-center gap-3 min-w-[200px]">
              <div className="flex-1 h-2.5 bg-[#e2ebd9] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    activeScopeSummary.exceeds100
                      ? 'bg-rose-500'
                      : activeScopeSummary.isExact100
                      ? 'bg-emerald-500'
                      : 'bg-[#8cc540]'
                  }`}
                  style={{ width: `${Math.min(100, activeScopeSummary.totalWeight)}%` }}
                />
              </div>
              <span
                className={`text-xs font-black px-2.5 py-1 rounded-lg border ${
                  activeScopeSummary.exceeds100
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : activeScopeSummary.isExact100
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {activeScopeSummary.totalWeight}% / 100%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Table or Empty State */}
      {isLoadingOrg ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-sm font-bold text-[#666666]">
          Loading dynamic KPIs...
        </div>
      ) : teams.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-2 shadow-sm">
          <Target className="w-10 h-10 text-[#598327]/50 mx-auto" />
          <h3 className="text-base font-black text-[#101010]">Create a Team first</h3>
          <p className="text-xs text-[#666666] max-w-md mx-auto">
            KPIs are assigned to specific teams (and optionally profiles). Create at least one team in Team Management before configuring dynamic KPIs.
          </p>
        </div>
      ) : filteredKPIs.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-3 shadow-sm">
          <Target className="w-10 h-10 text-amber-500/60 mx-auto" />
          <h3 className="text-base font-black text-[#101010]">
            {dynamicKPIs.length === 0 ? 'No dynamic KPIs configured yet' : 'No matching KPIs found'}
          </h3>
          <p className="text-xs text-[#666666] max-w-md mx-auto">
            {dynamicKPIs.length === 0
              ? 'Define team and profile KPIs with custom targets, units, weightages, and scoring methods.'
              : 'Adjust your search or team/profile/status filters.'}
          </p>
          {dynamicKPIs.length === 0 && canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First KPI
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                  <th className="py-4 px-5">KPI Name & Type</th>
                  <th className="py-4 px-4">Team & Profile</th>
                  <th className="py-4 px-4">Target & Unit</th>
                  <th className="py-4 px-4">Weightage</th>
                  <th className="py-4 px-4">Scoring & Frequency</th>
                  <th className="py-4 px-4">Status</th>
                  <th className="py-4 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf3e7] text-xs">
                {filteredKPIs.map((kpi) => {
                  const deps = kpiDependencyCounts.get(kpi.id) || 0;
                  return (
                    <tr key={kpi.id} className="hover:bg-[#f8faf6] transition-colors">
                      <td className="py-4 px-5">
                        <p className="font-black text-[#101010] text-sm">{kpi.name}</p>
                        <p className="text-[11px] text-[#666666] line-clamp-1 max-w-xs mt-0.5">
                          {kpi.description || 'No description'}
                        </p>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[#f0f4ec] text-[#436320] text-[10px] font-bold capitalize">
                          {kpi.kpiType}
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          <span className="block font-bold text-[#101010]">
                            {getTeamName(kpi.teamId)}
                          </span>
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                            {getProfileBadge(kpi.profileId)}
                          </span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <span className="font-black text-[#101010]">
                          {formatDynamicKPIValue(
                            kpi.targetValue,
                            kpi.measurementUnit,
                            kpi.customUnitLabel
                          )}
                        </span>
                        <span className="block text-[10px] text-[#666666]">
                          Unit: {kpi.measurementUnit}
                          {kpi.customUnitLabel ? ` (${kpi.customUnitLabel})` : ''}
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#8cc540]/20 text-[#2d4317] font-black">
                          {kpi.weightage}%
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        <span className="block font-bold text-[#333333]">
                          {getScoringMethodLabel(kpi.scoringMethod)}
                        </span>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold capitalize">
                          {kpi.evaluationFrequency}
                        </span>
                      </td>

                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black border capitalize ${
                              kpi.status === 'active'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : kpi.status === 'archived'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {kpi.status}
                          </span>
                          {deps > 0 && (
                            <span
                              className="flex items-center gap-1 text-[10px] text-[#666666]"
                              title="Referenced by historical evaluations"
                            >
                              <Lock className="w-3 h-3 text-amber-600" />
                              {deps} eval(s)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(kpi)}
                              className="p-2 rounded-xl text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                              title="Edit KPI"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canManage && kpi.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={() =>
                                setDynamicKPIStatus(
                                  kpi.id,
                                  kpi.status === 'active' ? 'inactive' : 'active'
                                )
                              }
                              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                                kpi.status === 'active'
                                  ? 'text-amber-600 hover:bg-amber-50'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={kpi.status === 'active' ? 'Deactivate KPI' : 'Activate KPI'}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          )}
                          {canManage && kpi.status !== 'archived' && (
                            <button
                              type="button"
                              onClick={() => setDynamicKPIStatus(kpi.id, 'archived')}
                              className="p-2 rounded-xl text-orange-600 hover:bg-orange-50 transition-colors cursor-pointer"
                              title="Archive KPI"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => deleteDynamicKPI(kpi.id)}
                              disabled={deps > 0}
                              className={`p-2 rounded-xl transition-colors ${
                                deps > 0
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-rose-600 hover:bg-rose-50 cursor-pointer'
                              }`}
                              title={
                                deps > 0
                                  ? `Protected: ${deps} historical evaluation(s) use this KPI. Archive instead.`
                                  : 'Delete KPI permanently'
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit KPI Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-800">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#101010]">
                    {editingKPI ? `Edit KPI: ${editingKPI.name}` : 'Create Dynamic KPI'}
                  </h3>
                  <p className="text-[11px] text-[#666666]">
                    Changes apply to future evaluations only and never alter historical records.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    1. KPI Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Sprint Velocity, First Response Time"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-bold text-[#101010]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    2. KPI Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="How this KPI is measured & evaluated"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-medium text-[#101010]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    3. Associated Team *
                  </label>
                  <select
                    required
                    value={teamId}
                    onChange={(e) => {
                      setTeamId(e.target.value);
                      setProfileId('');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="">Select Team...</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    4. Associated Profile (Optional)
                  </label>
                  <select
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="">All Team Members (No Specific Profile)</option>
                    {availableProfilesForModalTeam.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    5. KPI Type
                  </label>
                  <select
                    value={kpiType}
                    onChange={(e) => setKpiType(e.target.value as DynamicKPIType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="quantitative">Quantitative</option>
                    <option value="qualitative">Qualitative</option>
                    <option value="binary">Binary (Yes/No)</option>
                    <option value="milestone">Milestone</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    6. Measurement Unit
                  </label>
                  <select
                    value={measurementUnit}
                    onChange={(e) => setMeasurementUnit(e.target.value as DynamicKPIUnit)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="Number">Number</option>
                    <option value="Percentage">Percentage (%)</option>
                    <option value="Currency">Currency ($)</option>
                    <option value="Hours">Hours</option>
                    <option value="Rating">Rating (Stars)</option>
                    <option value="Yes/No">Yes/No</option>
                    <option value="Custom">Custom Value</option>
                  </select>
                </div>

                {measurementUnit === 'Custom' ? (
                  <div>
                    <label className="block text-xs font-bold text-[#333333] mb-1">
                      Custom Unit Label *
                    </label>
                    <input
                      type="text"
                      required
                      value={customUnitLabel}
                      onChange={(e) => setCustomUnitLabel(e.target.value)}
                      placeholder="e.g., Tickets, Story Points"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-[#333333] mb-1">
                      7. Target Value *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-black text-[#101010]"
                    />
                  </div>
                )}
              </div>

              {measurementUnit === 'Custom' && (
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    7. Target Value *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-black text-[#101010]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    8. Weightage (%) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="100"
                    required
                    value={weightage}
                    onChange={(e) => setWeightage(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-black text-[#101010]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    9. Scoring Method *
                  </label>
                  <select
                    value={scoringMethod}
                    onChange={(e) => setScoringMethod(e.target.value as DynamicKPIScoringMethod)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="linear_capped">Linear (Capped at 100%)</option>
                    <option value="linear_uncapped">Linear (Uncapped Bonus)</option>
                    <option value="threshold">Threshold (All-or-Nothing)</option>
                    <option value="binary_pass_fail">Binary (Yes/No Pass/Fail)</option>
                    <option value="rating_scale">Rating Scale (0 - Max)</option>
                    <option value="inverse_lower_better">Inverse (Lower Actual is Better)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    10. Evaluation Frequency *
                  </label>
                  <select
                    value={evaluationFrequency}
                    onChange={(e) => setEvaluationFrequency(e.target.value as DynamicKPIFrequency)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    11. Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as DynamicKPIStatus)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                {scoringMethod === 'rating_scale' && (
                  <div>
                    <label className="block text-xs font-bold text-[#333333] mb-1">
                      Max Rating Scale
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={maxValue}
                      onChange={(e) => setMaxValue(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-black text-[#101010]"
                    />
                  </div>
                )}
              </div>

              {/* Weightage Validation Indicator */}
              {modalWeightValidation && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
                    modalWeightValidation.exceeds
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : Math.abs(modalWeightValidation.projectedTotal - 100) < 0.01
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-[#f8faf6] border-[#e2ebd9] text-[#333333]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {modalWeightValidation.exceeds ? (
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#598327] shrink-0" />
                    )}
                    <span>
                      {modalWeightValidation.exceeds
                        ? `Total active weightage would reach ${modalWeightValidation.projectedTotal.toFixed(1)}% (exceeds 100% limit).`
                        : `Projected scope weightage: ${modalWeightValidation.projectedTotal.toFixed(1)}% / 100% (${Math.max(0, 100 - modalWeightValidation.projectedTotal).toFixed(1)}% remaining).`}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e2ebd9]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#f5f5f5] hover:bg-[#e8ece4] text-[#333333] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !!modalWeightValidation?.exceeds}
                  className="px-5 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Saving...' : editingKPI ? 'Save KPI Changes' : 'Create KPI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
