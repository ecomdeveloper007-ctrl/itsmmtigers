import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import {
  Trophy,
  PlusCircle,
  TrendingUp,
  DollarSign,
  Briefcase,
  Star,
  Users,
  Repeat,
  Calendar,
  Lock,
  Edit,
  CheckCircle,
  Clock,
  Sparkles,
  Camera,
  Target,
} from 'lucide-react';
import { KPIConfig, PMPeriodType } from '../../types';
import { EditProfileModal } from '../common/EditProfileModal';
import { MultiModulePerformanceCard } from '../common/MultiModulePerformanceCard';
import {
  getEffectiveKPITarget,
  resolveUserProfileCode,
  resolveUserTeam,
  resolveUserTeamId,
} from '../../services/calculationService';
import {
  formatISODateShort,
  getEffectiveMonthDateRange,
  getTodayISODate,
  isCurrentISTMonth,
  isFutureISTMonth,
  isRecordFutureForIST,
  normalizePMEntryType,
} from '../../utils/monthUtils';

const LEGACY_KEYS = new Set([
  'projectClosed',
  'revenueGenerated',
  'upsells',
  'clientRating',
  'followupsCompleted',
  'repeatClients',
]);

export const MemberDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const [isEditProfileOpen, setIsEditProfileOpen] = useState<boolean>(false);
  const {
    records,
    periods,
    settings,
    teams,
    profiles,
    selectedMonth,
    selectedYear,
    selectedPeriodId,
    selectedPeriodType,
    setSelectedPeriodType,
    selectedDate,
    setSelectedDate,
    openDataEntryModal,
    getMemberSummary,
    getKPIsForMember,
    isEntryLocked,
  } = useApp();

  if (!currentUser) return null;

  const normSelectedType = normalizePMEntryType(selectedPeriodType);
  const cadenceLabel =
    normSelectedType === 'daily'
      ? 'Daily'
      : normSelectedType === 'monthly'
      ? 'Monthly'
      : 'Weekly';

  const activeWeeklyPeriod =
    normSelectedType === 'weekly' && selectedPeriodId && selectedPeriodId !== 'all'
      ? periods.find((p) => p.id === selectedPeriodId)
      : undefined;

  const monthRange = getEffectiveMonthDateRange(selectedMonth, selectedYear);
  const excludeFuture =
    isCurrentISTMonth(selectedMonth, selectedYear) ||
    isFutureISTMonth(selectedMonth, selectedYear);

  const periodSummaryLabel =
    normSelectedType === 'daily'
      ? selectedDate && selectedDate !== 'all'
        ? formatISODateShort(selectedDate)
        : `${selectedMonth} ${selectedYear} (All Days · ${monthRange.label})`
      : normSelectedType === 'monthly'
      ? `${selectedMonth} ${selectedYear} (${monthRange.label})`
      : activeWeeklyPeriod
      ? `${activeWeeklyPeriod.weekName} · ${selectedMonth} ${selectedYear}`
      : `${selectedMonth} ${selectedYear} (${monthRange.label})`;

  const summary =
    getMemberSummary(currentUser.uid) ||
    getMemberSummary(currentUser.userId) ||
    (currentUser.legacyUid ? getMemberSummary(currentUser.legacyUid) : undefined) ||
    (currentUser.legacyDocId ? getMemberSummary(currentUser.legacyDocId) : undefined);
  const memberKPIs = getKPIsForMember(currentUser);
  const totalKPIWeight = memberKPIs.reduce((sum, k) => sum + (Number(k.weight) || 0), 0);
  const resolvedTeam = resolveUserTeam(currentUser, teams);
  const resolvedTeamId = resolveUserTeamId(currentUser, teams);
  const resolvedTeamObj = teams.find((t) => t.id === resolvedTeamId);
  const resolvedProfile = resolveUserProfileCode(currentUser, teams, profiles);

  const userRecords = records
    .filter((r) => {
      const matchesUser =
        r.userId === currentUser.uid ||
        r.userId === currentUser.userId ||
        (currentUser.legacyUid && r.userId === currentUser.legacyUid) ||
        (currentUser.legacyDocId && r.userId === currentUser.legacyDocId);
      if (!matchesUser) return false;
      const recType = normalizePMEntryType(r.entryType);
      if (recType !== normSelectedType) return false;
      if (excludeFuture && isRecordFutureForIST(r)) return false;

      if (normSelectedType === 'daily') {
        if (selectedDate && selectedDate !== 'all') {
          const recDate = String(r.entryDate || r.startDate || '').trim();
          return recDate === selectedDate;
        }
        return (
          r.month?.toLowerCase() === selectedMonth.toLowerCase() &&
          Number(r.year) === Number(selectedYear)
        );
      }

      if (normSelectedType === 'weekly') {
        const monthMatch =
          r.month?.toLowerCase() === selectedMonth.toLowerCase() &&
          Number(r.year) === Number(selectedYear);
        if (!monthMatch) return false;
        if (selectedPeriodId && selectedPeriodId !== 'all') {
          return r.periodId === selectedPeriodId;
        }
        return true;
      }

      return (
        r.month?.toLowerCase() === selectedMonth.toLowerCase() &&
        Number(r.year) === Number(selectedYear)
      );
    })
    .sort((a, b) => (b.entryDate || b.createdAt).localeCompare(a.entryDate || a.createdAt));

  const sym = settings.currencySymbol || '$';

  const getKpiTheme = (kpi: KPIConfig) => {
    switch (kpi.key) {
      case 'revenueGenerated':
        return { icon: DollarSign, iconCls: 'text-[#598327]', textCls: 'text-[#436320]', barCls: 'bg-[#8cc540]' };
      case 'projectClosed':
        return { icon: Briefcase, iconCls: 'text-blue-600', textCls: 'text-blue-700', barCls: 'bg-blue-500' };
      case 'upsells':
        return { icon: TrendingUp, iconCls: 'text-purple-600', textCls: 'text-purple-700', barCls: 'bg-purple-500' };
      case 'clientRating':
        return { icon: Star, iconCls: 'text-amber-500 fill-amber-500', textCls: 'text-amber-600', barCls: 'bg-amber-500' };
      case 'followupsCompleted':
        return { icon: Users, iconCls: 'text-indigo-600', textCls: 'text-indigo-700', barCls: 'bg-indigo-500' };
      case 'repeatClients':
        return { icon: Repeat, iconCls: 'text-emerald-600', textCls: 'text-emerald-700', barCls: 'bg-emerald-500' };
      default:
        return kpi.isCurrency
          ? { icon: DollarSign, iconCls: 'text-[#598327]', textCls: 'text-[#436320]', barCls: 'bg-[#8cc540]' }
          : kpi.isRating || kpi.scoringMethod === 'rating_scale'
          ? { icon: Star, iconCls: 'text-amber-500 fill-amber-500', textCls: 'text-amber-600', barCls: 'bg-amber-500' }
          : { icon: Target, iconCls: 'text-emerald-600', textCls: 'text-emerald-700', barCls: 'bg-emerald-500' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome Card */}
      <div className="relative rounded-3xl bg-white border border-[#e2ebd9] p-6 sm:p-8 shadow-sm overflow-hidden">
        <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
          <Trophy className="w-48 h-48 text-[#8cc540]" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="relative group shrink-0">
              <img
                src={
                  currentUser.avatarUrl ||
                  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
                }
                alt={currentUser.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover ring-2 ring-[#8cc540] shadow-sm"
                referrerPolicy="no-referrer"
              />
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="absolute inset-0 bg-black/50 rounded-2xl opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition-opacity cursor-pointer p-1"
                title="Update Profile Photo"
              >
                <Camera className="w-5 h-5 text-[#8cc540]" />
                <span className="text-[9px] font-bold mt-0.5">Edit Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="absolute -bottom-1 -right-1 p-1 rounded-full bg-[#8cc540] text-[#101010] shadow-xs hover:scale-110 transition-transform cursor-pointer"
                title="Change Photo"
              >
                <Camera className="w-3 h-3" />
              </button>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black text-[#101010]">{currentUser.name}</h1>
                <span className="text-xs font-bold text-[#436320]">
                  {resolvedTeamObj?.name || currentUser.department || resolvedTeam} · {resolvedProfile} Profile
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(true)}
                  className="text-xs font-bold text-[#436320] hover:text-[#101010] bg-[#f0f4ec] hover:bg-[#e2ebd9] px-2.5 py-1 rounded-lg border border-[#8cc540]/30 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Camera className="w-3 h-3 text-[#598327]" />
                  <span>Update Photo</span>
                </button>
              </div>
              <p className="text-xs text-[#666666] mt-1 font-medium">
                Individual {cadenceLabel} Performance Dashboard for{' '}
                <strong className="text-[#101010]">{periodSummaryLabel}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="text-xs font-bold text-[#555555]">
                  Status Band:{' '}
                  <span className="text-[#436320] font-black">
                    {summary?.performanceBand || 'Good'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-start md:justify-end">
            <div className="inline-flex items-center rounded-xl bg-[#f3f8ef] p-1 border border-[#d7e5c8]">
              {(['daily', 'weekly', 'monthly'] as PMPeriodType[]).map((mode) => {
                const active = normSelectedType === mode;
                const label = mode === 'daily' ? 'Daily' : mode === 'monthly' ? 'Monthly' : 'Weekly';
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setSelectedPeriodType(mode);
                      if (mode === 'daily' && (!selectedDate || selectedDate === 'all')) {
                        setSelectedDate(getTodayISODate());
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      active
                        ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                        : 'text-[#436320] hover:bg-white/70'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {normSelectedType === 'daily' && (
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={selectedDate && selectedDate !== 'all' ? selectedDate : ''}
                  onChange={(e) => setSelectedDate(e.target.value || 'all')}
                  aria-label="Filter daily performance by date"
                  className="px-2.5 py-2 rounded-xl border border-[#d7e5c8] bg-[#f8faf6] text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDate(
                      selectedDate === 'all' ? getTodayISODate() : 'all'
                    )
                  }
                  className={`px-2.5 py-2 rounded-xl text-[11px] font-black border transition-colors cursor-pointer ${
                    selectedDate === 'all'
                      ? 'bg-[#101010] text-white border-[#101010]'
                      : 'bg-white text-[#436320] border-[#d7e5c8] hover:bg-[#f3f8ef]'
                  }`}
                >
                  {selectedDate === 'all' ? 'All Days' : 'All'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => openDataEntryModal()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db438] text-[#101010] shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              <span>+ Enter {cadenceLabel} Performance</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cross-Module Performance Tracker */}
      <MultiModulePerformanceCard user={currentUser} />

      {/* Main Scorecard / KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#555555] uppercase tracking-wider">
              Current Rank
            </span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
              <Trophy className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#101010]">
              {summary ? `#${summary.rank}` : 'N/A'}
            </span>
            {summary?.rank === 1 && (
              <span className="text-xs font-black text-[#436320]">🥇 Gold Leader</span>
            )}
            {summary?.rank === 2 && (
              <span className="text-xs font-black text-slate-700">🥈 Silver</span>
            )}
            {summary?.rank === 3 && (
              <span className="text-xs font-black text-amber-800">🥉 Bronze</span>
            )}
          </div>
          <p className="text-[11px] text-[#666666] font-medium">
            Based on {normSelectedType} weighted score
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#555555] uppercase tracking-wider">
              My Final Score
            </span>
            <div className="p-2 rounded-xl bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              <Sparkles className="w-4 h-4 text-[#598327]" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-black text-[#101010]">
              {summary?.finalScoreDisplay || '0.00'}
            </span>
            <span className="text-xs font-bold text-[#888888]">/ 100</span>
          </div>
          <div className="text-[11px] text-[#555555] font-semibold space-y-0.5 pt-1 border-t border-[#f0f4ec]">
            <div className="flex justify-between">
              <span>Positive Score:</span>
              <span className="font-black text-[#436320]">
                {summary?.positiveScoreDisplay || summary?.finalScoreDisplay || '0.00'}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Cancel / Review Pen:</span>
              <span className="font-bold text-rose-600">
                -{(summary?.cancellationPenalty ?? 0).toFixed(2)} / -{(summary?.reviewPenalty ?? 0).toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Total Penalty:</span>
              <span className="font-black text-rose-700">
                -{(summary?.totalPenalty ?? 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#555555] uppercase tracking-wider">
              Achievement Rate
            </span>
            <div className="p-2 rounded-xl bg-[#f3f8ef] text-[#436320] border border-[#8cc540]/30">
              <TrendingUp className="w-4 h-4 text-[#598327]" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#436320]">
              {summary?.achievementPercentage ? summary.achievementPercentage.toFixed(1) : '0.0'}%
            </span>
          </div>
          <p className="text-[11px] text-[#666666] font-medium">Capped at {settings.achievementCap || 100}% per metric</p>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-[#555555] uppercase tracking-wider">
              {normSelectedType === 'daily'
                ? 'Days Logged'
                : normSelectedType === 'monthly'
                ? 'Months Logged'
                : 'Weeks Logged'}
            </span>
            <div className="p-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#101010]">
              {userRecords.length}{' '}
              {normSelectedType === 'daily'
                ? userRecords.length === 1
                  ? 'Day'
                  : 'Days'
                : normSelectedType === 'monthly'
                ? userRecords.length === 1
                  ? 'Month'
                  : 'Months'
                : userRecords.length === 1
                ? 'Week'
                : 'Weeks'}
            </span>
          </div>
          <p className="text-[11px] text-[#666666] font-medium">
            Active for {periodSummaryLabel}
          </p>
        </div>
      </div>

      {/* Dynamic KPI Progress Bars against Configured Targets */}
      <div className="rounded-3xl bg-white border border-[#e2ebd9] p-6 shadow-sm space-y-5">
        <div className="border-b border-[#e2ebd9] pb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-[#101010]">
              KPI Target Performance &amp; Progress ({cadenceLabel})
            </h3>
            <p className="text-xs text-[#666666] font-medium">
              Visual breakdown of actual results against {resolvedTeamObj?.name || resolvedTeam} ({resolvedProfile}) {normSelectedType} targets
            </p>
          </div>
          <span className="text-xs font-black text-[#436320] tabular-nums">
            Total Weight: {totalKPIWeight}%
          </span>
        </div>

        {memberKPIs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#666666] bg-[#f8faf6] rounded-2xl border border-[#e2ebd9]">
            No KPIs are currently assigned to {resolvedTeamObj?.name || resolvedTeam} / {resolvedProfile}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {memberKPIs.map((kpi) => {
              const theme = getKpiTheme(kpi);
              const Icon = theme.icon;
              const kpiBreak = summary?.breakdown?.[kpi.id];
              const actual = kpiBreak?.actual ?? summary?.dynamicMetricTotals?.[kpi.key] ?? 0;
              const target =
                kpiBreak?.target ??
                getEffectiveKPITarget(kpi, {
                  month: selectedMonth,
                  year: selectedYear,
                  team: resolvedTeam,
                  teamId: resolvedTeamId,
                  profileCode: resolvedProfile,
                  periodType: normSelectedType,
                  entryDate:
                    normSelectedType === 'daily' && selectedDate && selectedDate !== 'all'
                      ? selectedDate
                      : undefined,
                });
              const achPct = kpiBreak?.achievementPercentage ?? 0;
              const score = kpiBreak?.score ?? 0;
              const isCurrency = Boolean(kpi.isCurrency || kpi.unit === '$' || kpi.key === 'revenueGenerated');
              const isRating = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale' || kpi.key === 'clientRating');
              const maxScale = kpi.max && kpi.max > 0 ? kpi.max : 5;

              const actualLabel = isCurrency
                ? `${sym}${actual.toLocaleString()}`
                : isRating
                ? `${actual > 0 ? actual.toFixed(1) : '0'} ★`
                : `${actual}`;
              const targetLabel = isCurrency
                ? `${sym}${Number(target).toLocaleString()}`
                : isRating
                ? `${Number(target).toFixed(1)} ★`
                : `${target} ${kpi.unit || ''}`.trim();

              return (
                <div key={kpi.id} className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2 tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${theme.iconCls}`} />
                      <span className="text-xs font-black text-[#101010] truncate">
                        {kpi.name} (Weight: {kpi.weight}%)
                      </span>
                    </div>
                    <span className={`text-xs font-black shrink-0 ${theme.textCls}`}>
                      {actualLabel} / {isRating ? `${maxScale}.0 ★` : targetLabel}
                    </span>
                  </div>
                  <div className="w-full h-3 bg-[#e8efe2] rounded-full overflow-hidden p-0.5 border border-[#e2ebd9]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${theme.barCls}`}
                      style={{ width: `${Math.min(achPct, 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-[#666666] font-medium">
                    <span>Progress: {achPct.toFixed(1)}%</span>
                    <span className={`font-black ${theme.textCls}`}>
                      Score: {score.toFixed(2)} / {kpi.weight}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Data Entry History Table */}
      <div className="rounded-3xl bg-white border border-[#e2ebd9] overflow-hidden shadow-sm">
        <div className="p-6 border-b border-[#e2ebd9] flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-base font-black text-[#101010]">
              My Submitted {cadenceLabel} Performance History
            </h3>
            <p className="text-xs text-[#666666] font-medium">
              Historical logs retain their original period cadence, team, profile, and KPI snapshot associations
            </p>
          </div>
          <button
            type="button"
            onClick={() => openDataEntryModal()}
            className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-[#8cc540] text-[#101010] hover:bg-[#7db438] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            + Log {cadenceLabel} Entry
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#e2ebd9] bg-[#f5f5f5] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                <th className="py-3.5 px-4">Period / Scope</th>
                <th className="py-3.5 px-4">Projects</th>
                <th className="py-3.5 px-4">Revenue</th>
                <th className="py-3.5 px-4">Upsells</th>
                <th className="py-3.5 px-4">Rating</th>
                <th className="py-3.5 px-4">Follow-ups</th>
                <th className="py-3.5 px-4">Repeat</th>
                <th className="py-3.5 px-4 text-right">Penalties / Score</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e4ece0] text-xs tabular-nums">
              {userRecords.map((rec) => {
                const recType = normalizePMEntryType(rec.entryType);
                const recDate = String(rec.entryDate || rec.startDate || '').trim();
                const periodLocked = isEntryLocked({
                  entryType: recType,
                  periodId: rec.periodId,
                  month: rec.month,
                  year: rec.year,
                  weekName: rec.weekName,
                  entryDate: recDate,
                });
                const isApproved = rec.approvalStatus === 'approved';
                const isRejected = rec.approvalStatus === 'rejected';
                const recordLocked = Boolean(rec.isLocked);
                const locked = periodLocked || recordLocked || isApproved;
                const canEdit = !locked;
                const customSnaps = (rec.kpiSnapshot || []).filter((s) => !LEGACY_KEYS.has(s.key));
                const customMetricsEntries =
                  customSnaps.length > 0
                    ? customSnaps.map((s) => `${s.name}: ${s.actual}${s.unit ? ` ${s.unit}` : ''}`)
                    : Object.entries(rec.metrics || {})
                        .filter(([k]) => !LEGACY_KEYS.has(k) && !k.startsWith('kpi_'))
                        .map(([k, v]) => `${k}: ${v}`);

                const negSnaps = (rec.negativeKpiSnapshot || []).filter((s) => (s.count ?? 0) > 0);
                const cancelPen = rec.cancellationPenalty ?? 0;
                const revPen = rec.reviewPenalty ?? 0;
                const totPen = rec.totalPenalty ?? 0;

                const recMonthInfo = getEffectiveMonthDateRange(rec.month, rec.year);
                const primaryPeriodTitle =
                  recType === 'daily'
                    ? formatISODateShort(recDate || rec.createdAt.slice(0, 10))
                    : recType === 'monthly'
                    ? `${rec.month} ${rec.year}`
                    : `${rec.weekName} (${rec.month} ${rec.year})`;

                const secondaryPeriodSub =
                  recType === 'daily'
                    ? `${rec.weekName || ''} · ${rec.month} ${rec.year}`.replace(/^\s*·\s*/, '')
                    : recType === 'monthly'
                    ? `${formatISODateShort(rec.startDate || recMonthInfo.startDate)} – ${formatISODateShort(rec.endDate || recMonthInfo.endDate)}`
                    : '';

                return (
                  <tr key={rec.id} className="hover:bg-[#f3f8ef]/60 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[#101010]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                            recType === 'daily'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : recType === 'monthly'
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : 'bg-[#f3f8ef] text-[#436320] border-[#d7e5c8]'
                          }`}
                        >
                          {recType}
                        </span>
                        <span className="whitespace-nowrap">{primaryPeriodTitle}</span>
                      </div>
                      {secondaryPeriodSub && (
                        <div className="text-[10px] text-[#666666] font-medium mt-0.5">
                          {secondaryPeriodSub}
                        </div>
                      )}
                      {(rec.teamName || rec.profileCode) && (
                        <div className="text-[10px] text-[#666666] font-medium mt-0.5">
                          {[rec.teamName || rec.department, rec.profileCode ? `${rec.profileCode} Profile` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {customMetricsEntries.length > 0 && (
                        <div className="text-[10px] text-[#436320] font-semibold mt-0.5">
                          {customMetricsEntries.join(' · ')}
                        </div>
                      )}
                      {negSnaps.length > 0 && (
                        <div className="text-[10px] text-rose-700 font-semibold mt-0.5">
                          {negSnaps.map((s) => `${s.name}: ${s.count} (-${s.penaltyDeducted.toFixed(2)})`).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-[#101010]">{rec.projectClosed}</td>
                    <td className="py-3.5 px-4 font-black text-[#436320]">
                      {sym}
                      {(rec.revenueGenerated ?? 0).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-purple-700">{rec.upsells}</td>
                    <td className="py-3.5 px-4 font-bold text-amber-600">
                      {rec.clientRating > 0 ? `${rec.clientRating.toFixed(1)} ★` : '0 ★'}
                    </td>
                    <td className="py-3.5 px-4 text-[#555555] font-medium">{rec.followupsCompleted}</td>
                    <td className="py-3.5 px-4 text-[#555555] font-medium">{rec.repeatClients}</td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {rec.finalScore !== undefined ? (
                        <div>
                          <div className="font-black text-[#101010]">
                            {rec.finalScore.toFixed(2)}{' '}
                            <span className="text-[10px] text-[#666666] font-semibold">
                              (Pos {(rec.positiveScore ?? rec.finalScore).toFixed(2)})
                            </span>
                          </div>
                          {totPen > 0 ? (
                            <div className="text-[10px] font-bold text-rose-600">
                              -{totPen.toFixed(2)} pen (C: -{cancelPen.toFixed(2)} · R: -{revPen.toFixed(2)})
                            </div>
                          ) : (
                            <div className="text-[10px] text-[#888888]">0.00 pen</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#888888] font-medium">0.00 pen</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {isApproved ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-300">
                          <CheckCircle className="w-3 h-3" /> Approved
                        </span>
                      ) : periodLocked || recordLocked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-amber-50 text-amber-800 border border-amber-300">
                          <Lock className="w-3 h-3" /> Locked
                        </span>
                      ) : isRejected ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200">
                          Rejected · Editable
                        </span>
                      ) : rec.approvalStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-sky-50 text-sky-700 border border-sky-200">
                          <Clock className="w-3 h-3" /> Pending · Editable
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
                          <CheckCircle className="w-3 h-3" /> Editable
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openDataEntryModal(rec, rec.periodId)}
                        disabled={!canEdit}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-black transition-colors cursor-pointer ${
                          canEdit
                            ? 'bg-[#101010] hover:bg-[#333333] text-white'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Edit className="w-3.5 h-3.5" />
                        {canEdit ? 'Edit' : isApproved ? 'Approved' : 'Locked'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {userRecords.length === 0 && (
          <div className="text-center py-10 text-[#666666]">
            <Clock className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#8cc540]" />
            <p className="text-sm font-bold text-[#101010]">
              No {normSelectedType} performance logs found for {periodSummaryLabel}.
            </p>
            <p className="text-xs text-[#888888] mt-1">
              Click &quot;+ Log {cadenceLabel} Entry&quot; to record your progress.
            </p>
          </div>
        )}
      </div>

      {isEditProfileOpen && (
        <EditProfileModal
          isOpen={isEditProfileOpen}
          onClose={() => setIsEditProfileOpen(false)}
        />
      )}
    </div>
  );
};
