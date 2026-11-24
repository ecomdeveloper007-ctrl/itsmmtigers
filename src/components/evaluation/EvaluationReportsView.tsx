import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  TrendingUp,
  Award,
  AlertTriangle,
  History,
  X,
  Building2,
  Target,
  Users,
} from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import { IndividualEvaluation } from '../../types';
import { roundToDecimals } from '../../services/orgCalculationService';

export const EvaluationReportsView: React.FC = () => {
  const { teams, authorizedTeams, visibleEvaluations, isLoadingOrg } = useOrg();
  const { isSuperAdmin } = useAuth();
  const { settings } = useApp();
  const { hasPermission } = usePermissions();

  const scopedTeams = useMemo(
    () => (isSuperAdmin ? teams : authorizedTeams),
    [isSuperAdmin, teams, authorizedTeams]
  );

  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [statusScope, setStatusScope] = useState<'approved_submitted' | 'approved' | 'all'>(
    'approved_submitted'
  );
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [historyEmployeeId, setHistoryEmployeeId] = useState<string | null>(null);

  const canExport = hasPermission('eval.reports', 'export');

  // Auto-select first team with data, or first team overall
  const activeTeamId = useMemo(() => {
    if (selectedTeamId && scopedTeams.some((t) => t.id === selectedTeamId)) {
      return selectedTeamId;
    }
    const teamWithData = scopedTeams.find((t) =>
      visibleEvaluations.some((ev) => ev.teamId === t.id)
    );
    return teamWithData?.id || scopedTeams[0]?.id || '';
  }, [selectedTeamId, scopedTeams, visibleEvaluations]);

  const activeTeam = useMemo(
    () => scopedTeams.find((t) => t.id === activeTeamId),
    [scopedTeams, activeTeamId]
  );

  const filterByStatusAndYear = (ev: IndividualEvaluation) => {
    if (statusScope === 'approved' && ev.status !== 'approved') return false;
    if (
      statusScope === 'approved_submitted' &&
      ev.status !== 'approved' &&
      ev.status !== 'submitted'
    ) {
      return false;
    }
    if (yearFilter !== 'all' && String(ev.year) !== yearFilter) return false;
    return true;
  };

  // Team-by-Team separate summaries (never mixes different teams into one universal formula)
  const teamSummaries = useMemo(() => {
    return scopedTeams.map((team) => {
      const teamEvals = visibleEvaluations.filter(
        (ev) => ev.teamId === team.id && filterByStatusAndYear(ev)
      );
      const avgScore =
        teamEvals.length > 0
          ? roundToDecimals(
              teamEvals.reduce((sum, ev) => sum + ev.overallScore, 0) / teamEvals.length,
              settings?.scoreDecimalPlaces ?? 2
            )
          : 0;
      const approvedCount = teamEvals.filter((e) => e.status === 'approved').length;
      return {
        team,
        count: teamEvals.length,
        approvedCount,
        avgScore,
      };
    });
  }, [scopedTeams, visibleEvaluations, statusScope, yearFilter, settings?.scoreDecimalPlaces]);

  const activeTeamEvaluations = useMemo(() => {
    if (!activeTeamId) return [];
    return visibleEvaluations.filter(
      (ev) => ev.teamId === activeTeamId && filterByStatusAndYear(ev)
    );
  }, [visibleEvaluations, activeTeamId, statusScope, yearFilter]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set<number>(visibleEvaluations.map((e) => Number(e.year)))).sort(
      (a, b) => b - a
    );
    return years;
  }, [visibleEvaluations]);

  // 1. Employee-wise performance inside selected team
  const employeeSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        employeeEmail: string;
        latestProfile: string;
        evaluations: IndividualEvaluation[];
        avgScore: number;
        latestScore: number;
        latestBand: string;
      }
    >();

    for (const ev of activeTeamEvaluations) {
      const existing = map.get(ev.employeeId);
      if (!existing) {
        map.set(ev.employeeId, {
          employeeId: ev.employeeId,
          employeeName: ev.employeeName,
          employeeEmail: ev.employeeEmail || ev.employeeUserId,
          latestProfile: ev.profileName ? `${ev.profileName} (${ev.profileCode})` : 'Team-Wide',
          evaluations: [ev],
          avgScore: ev.overallScore,
          latestScore: ev.overallScore,
          latestBand: ev.performanceBand,
        });
      } else {
        existing.evaluations.push(ev);
      }
    }

    const decimals = settings?.scoreDecimalPlaces ?? 2;
    const rows = Array.from(map.values()).map((item) => {
      const sorted = [...item.evaluations].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
      const avg = roundToDecimals(
        sorted.reduce((s, e) => s + e.overallScore, 0) / sorted.length,
        decimals
      );
      return {
        ...item,
        evaluations: sorted,
        avgScore: avg,
        latestScore: sorted[0].overallScore,
        latestBand: sorted[0].performanceBand,
        latestProfile: sorted[0].profileName
          ? `${sorted[0].profileName} (${sorted[0].profileCode})`
          : 'Team-Wide',
      };
    });

    return rows.sort((a, b) => b.avgScore - a.avgScore);
  }, [activeTeamEvaluations, settings?.scoreDecimalPlaces]);

  // 2. KPI-wise breakdown inside selected team
  const kpiBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        kpiId: string;
        kpiName: string;
        unit: string;
        count: number;
        totalTarget: number;
        totalActual: number;
        totalAchievement: number;
        totalWeighted: number;
      }
    >();

    for (const ev of activeTeamEvaluations) {
      for (const entry of ev.kpiEntries || []) {
        const cur = map.get(entry.kpiId) || {
          kpiId: entry.kpiId,
          kpiName: entry.kpiName,
          unit: entry.customUnitLabel || entry.measurementUnit,
          count: 0,
          totalTarget: 0,
          totalActual: 0,
          totalAchievement: 0,
          totalWeighted: 0,
        };
        cur.count += 1;
        cur.totalTarget += entry.targetValue;
        cur.totalActual += entry.actualValue;
        cur.totalAchievement += entry.achievementPct;
        cur.totalWeighted += entry.weightedScore;
        map.set(entry.kpiId, cur);
      }
    }

    return Array.from(map.values()).map((item) => ({
      ...item,
      avgTarget: roundToDecimals(item.totalTarget / item.count, 2),
      avgActual: roundToDecimals(item.totalActual / item.count, 2),
      avgAchievement: roundToDecimals(item.totalAchievement / item.count, 2),
      avgWeighted: roundToDecimals(item.totalWeighted / item.count, 2),
    }));
  }, [activeTeamEvaluations]);

  // 3. Monthly trends inside selected team
  const monthlyTrends = useMemo(() => {
    const map = new Map<string, { label: string; sum: number; count: number }>();
    for (const ev of activeTeamEvaluations) {
      const label = `${ev.month} ${ev.year}`;
      const cur = map.get(label) || { label, sum: 0, count: 0 };
      cur.sum += ev.overallScore;
      cur.count += 1;
      map.set(label, cur);
    }
    return Array.from(map.values()).map((m) => ({
      period: m.label,
      avgScore: roundToDecimals(m.sum / m.count, 2),
      evaluations: m.count,
    }));
  }, [activeTeamEvaluations]);

  // 4. Top Performers & Improvement Required
  const topPerformers = useMemo(() => {
    const threshold = settings?.veryGoodThreshold ?? 75;
    return employeeSummaries.filter((e) => e.avgScore >= threshold).slice(0, 5);
  }, [employeeSummaries, settings?.veryGoodThreshold]);

  const improvementList = useMemo(() => {
    const threshold = settings?.goodThreshold ?? 60;
    return employeeSummaries
      .filter((e) => e.avgScore < threshold)
      .sort((a, b) => a.avgScore - b.avgScore);
  }, [employeeSummaries, settings?.goodThreshold]);

  // Historical modal records for selected employee (across all historical teams/profiles!)
  const employeeHistory = useMemo(() => {
    if (!historyEmployeeId) return [];
    return visibleEvaluations
      .filter((ev) => ev.employeeId === historyEmployeeId)
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
  }, [historyEmployeeId, visibleEvaluations]);

  const handleExportCSV = () => {
    if (activeTeamEvaluations.length === 0) return;
    const headers = [
      'Evaluation ID',
      'Employee Name',
      'Employee Email',
      'Team',
      'Profile Snapshot',
      'Frequency',
      'Period',
      'Overall Score (%)',
      'Performance Band',
      'Status',
      'Evaluator',
      'Reviewer',
      'Comments',
    ];
    const rows = activeTeamEvaluations.map((ev) => [
      `"${ev.id}"`,
      `"${ev.employeeName}"`,
      `"${ev.employeeEmail || ev.employeeUserId}"`,
      `"${ev.teamName} (${ev.teamCode})"`,
      `"${ev.profileName ? `${ev.profileName} (${ev.profileCode})` : 'Team-Wide'}"`,
      `"${ev.frequency}"`,
      `"${ev.periodLabel}"`,
      ev.overallScore,
      `"${ev.performanceBand}"`,
      `"${ev.status}"`,
      `"${ev.evaluatorName}"`,
      `"${ev.reviewedByName || ''}"`,
      `"${(ev.comments || '').replace(/"/g, '""')}"`,
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `evaluations_${activeTeam?.code || 'team'}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
              <BarChart3 className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Performance Management → Evaluation Reports & Analytics
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Team-isolated performance analytics, employee scorecards, KPI achievement trends, and historical evaluation records. Teams are evaluated independently using their own configured KPIs.
          </p>
        </div>

        {canExport && activeTeamEvaluations.length > 0 && (
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-[#101010] hover:bg-[#252525] text-white shadow-sm cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4 text-[#8cc540]" />
            <span>Export Team Report (CSV)</span>
          </button>
        )}
      </div>

      {/* Team-by-Team Summary Cards (Isolated Per Team) */}
      {teamSummaries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {teamSummaries.map((item) => {
            const isSelected = item.team.id === activeTeamId;
            return (
              <button
                key={item.team.id}
                type="button"
                onClick={() => setSelectedTeamId(item.team.id)}
                className={`p-4 rounded-3xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#101010] text-white border-[#101010] shadow-md'
                    : 'bg-white text-[#101010] border-[#e2ebd9] hover:border-[#8cc540]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-lg font-mono text-[10px] font-black ${
                      isSelected
                        ? 'bg-[#8cc540] text-[#101010]'
                        : 'bg-[#f0f4ec] text-[#436320]'
                    }`}
                  >
                    {item.team.code}
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      isSelected ? 'text-[#aaaaaa]' : 'text-[#666666]'
                    }`}
                  >
                    {item.count} eval(s)
                  </span>
                </div>
                <p className="font-black text-sm mt-2 truncate">{item.team.name}</p>
                <div className="flex items-baseline justify-between mt-2">
                  <span
                    className={`text-2xl font-black ${
                      isSelected ? 'text-[#8cc540]' : 'text-[#101010]'
                    }`}
                  >
                    {item.count > 0 ? `${item.avgScore}%` : '—'}
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      isSelected ? 'text-[#cccccc]' : 'text-[#666666]'
                    }`}
                  >
                    {item.approvedCount} approved
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[#101010]">
            <Building2 className="w-4 h-4 text-[#598327]" />
            <span>Team Scope:</span>
          </div>
          <select
            value={activeTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
          >
            {scopedTeams.length === 0 ? (
              <option value="">No Teams Available</option>
            ) : (
              scopedTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusScope}
            onChange={(e) => setStatusScope(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
          >
            <option value="approved_submitted">Submitted + Approved</option>
            <option value="approved">Approved Only</option>
            <option value="all">All (Including Drafts)</option>
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010]"
          >
            <option value="all">All Years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty State or Team Analytics */}
      {isLoadingOrg ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-sm font-bold text-[#666666]">
          Loading evaluation analytics...
        </div>
      ) : activeTeamEvaluations.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-2 shadow-sm">
          <BarChart3 className="w-10 h-10 text-[#598327]/50 mx-auto" />
          <h3 className="text-base font-black text-[#101010]">
            No evaluation data available for {activeTeam ? activeTeam.name : 'this selection'} yet
          </h3>
          <p className="text-xs text-[#666666] max-w-md mx-auto">
            Reports and trends populate automatically from real evaluations submitted in Individual Evaluation. No synthetic or placeholder numbers are generated.
          </p>
        </div>
      ) : (
        <>
          {/* Monthly Trend Chart + Top Performers / Needs Improvement */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Monthly Trend Chart */}
            <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-[#e2ebd9] shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-[#101010] flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#598327]" />
                    Monthly Performance Trend — {activeTeam?.name}
                  </h3>
                  <p className="text-[11px] text-[#666666]">
                    Average weighted evaluation score per period
                  </p>
                </div>
              </div>
              <div className="space-y-3 pt-1">
                {monthlyTrends.map((trend) => (
                  <div key={trend.period} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#101010]">{trend.period}</span>
                      <span className="font-black text-[#436320]">
                        {trend.avgScore}%{' '}
                        <span className="text-[10px] font-medium text-[#666666]">
                          ({trend.evaluations} eval{trend.evaluations === 1 ? '' : 's'})
                        </span>
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-[#f0f4ec] overflow-hidden border border-[#e2ebd9]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#8cc540] to-[#6da525] transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, trend.avgScore))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Performers & Improvement Needed */}
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-3xl border border-[#e2ebd9] shadow-sm space-y-3">
                <h3 className="text-xs font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-emerald-600" />
                  Top Performers ({activeTeam?.code})
                </h3>
                {topPerformers.length === 0 ? (
                  <p className="text-xs text-[#888888]">
                    No employees above {settings?.veryGoodThreshold ?? 75}% yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {topPerformers.map((emp, idx) => (
                      <div
                        key={emp.employeeId}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#f3f8ef] border border-[#8cc540]/30 text-xs"
                      >
                        <div className="truncate pr-2">
                          <span className="font-black text-[#101010]">
                            #{idx + 1} {emp.employeeName}
                          </span>
                          <span className="block text-[10px] text-[#666666]">{emp.latestProfile}</span>
                        </div>
                        <span className="font-black text-[#436320] shrink-0">{emp.avgScore}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white p-5 rounded-3xl border border-[#e2ebd9] shadow-sm space-y-3">
                <h3 className="text-xs font-black text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Requiring Improvement (&lt;{settings?.goodThreshold ?? 60}%)
                </h3>
                {improvementList.length === 0 ? (
                  <p className="text-xs text-[#888888]">
                    All evaluated team members meet baseline threshold.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {improvementList.map((emp) => (
                      <div
                        key={emp.employeeId}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs"
                      >
                        <div className="truncate pr-2">
                          <span className="font-black text-[#101010]">{emp.employeeName}</span>
                          <span className="block text-[10px] text-[#666666]">{emp.latestProfile}</span>
                        </div>
                        <span className="font-black text-amber-900 shrink-0">{emp.avgScore}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Employee-wise Performance Table */}
          <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
            <div className="p-5 border-b border-[#e2ebd9] bg-[#f8faf6] flex items-center justify-between">
              <h3 className="text-sm font-black text-[#101010] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#598327]" />
                Employee-Wise Performance — {activeTeam?.name}
              </h3>
              <span className="text-xs text-[#666666] font-bold">
                {employeeSummaries.length} evaluated member(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[10px] font-black text-[#555555] uppercase">
                    <th className="py-3.5 px-5">Employee</th>
                    <th className="py-3.5 px-4">Latest Profile Snapshot</th>
                    <th className="py-3.5 px-4">Evaluations</th>
                    <th className="py-3.5 px-4">Average Score</th>
                    <th className="py-3.5 px-4">Latest Score & Band</th>
                    <th className="py-3.5 px-5 text-right">History</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf3e7]">
                  {employeeSummaries.map((emp) => (
                    <tr key={emp.employeeId} className="hover:bg-[#f8faf6]">
                      <td className="py-3.5 px-5">
                        <span className="font-black text-[#101010] block">{emp.employeeName}</span>
                        <span className="text-[10px] text-[#666666]">{emp.employeeEmail}</span>
                      </td>
                      <td className="py-3.5 px-4">{emp.latestProfile}</td>
                      <td className="py-3.5 px-4 font-bold">{emp.evaluations.length}</td>
                      <td className="py-3.5 px-4 font-black text-[#436320]">{emp.avgScore}%</td>
                      <td className="py-3.5 px-4">
                        <span className="font-black text-[#101010]">{emp.latestScore}%</span>
                        <span className="block text-[10px] text-[#666666]">{emp.latestBand}</span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => setHistoryEmployeeId(emp.employeeId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#f3f8ef] hover:bg-[#8cc540]/25 text-[#3d591d] font-bold cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Previous History</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* KPI-wise Achievement Breakdown */}
          <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
            <div className="p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <h3 className="text-sm font-black text-[#101010] flex items-center gap-2">
                <Target className="w-4 h-4 text-amber-600" />
                KPI-Wise Performance Breakdown — {activeTeam?.name}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[10px] font-black text-[#555555] uppercase">
                    <th className="py-3.5 px-5">KPI Name</th>
                    <th className="py-3.5 px-4">Unit</th>
                    <th className="py-3.5 px-4">Evaluated Count</th>
                    <th className="py-3.5 px-4">Avg Target</th>
                    <th className="py-3.5 px-4">Avg Actual</th>
                    <th className="py-3.5 px-4">Avg Achievement</th>
                    <th className="py-3.5 px-5 text-right">Avg Weighted Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf3e7]">
                  {kpiBreakdown.map((k) => (
                    <tr key={k.kpiId} className="hover:bg-[#f8faf6]">
                      <td className="py-3.5 px-5 font-black text-[#101010]">{k.kpiName}</td>
                      <td className="py-3.5 px-4">{k.unit}</td>
                      <td className="py-3.5 px-4 font-bold">{k.count}</td>
                      <td className="py-3.5 px-4">{k.avgTarget}</td>
                      <td className="py-3.5 px-4 font-bold">{k.avgActual}</td>
                      <td className="py-3.5 px-4 font-black text-[#436320]">{k.avgAchievement}%</td>
                      <td className="py-3.5 px-5 text-right font-black text-[#101010]">
                        {k.avgWeighted}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Employee Historical Evaluations Modal */}
      {historyEmployeeId && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setHistoryEmployeeId(null)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div>
                <h3 className="text-base font-black text-[#101010]">
                  Historical Evaluation Timeline — {employeeHistory[0]?.employeeName || 'Employee'}
                </h3>
                <p className="text-[11px] text-[#666666]">
                  Historical team and profile associations are preserved independently of current assignments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryEmployeeId(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              {employeeHistory.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-[#101010]">{ev.periodLabel}</span>
                      <span className="px-2 py-0.5 rounded bg-[#101010] text-[#8cc540] font-mono text-[10px] font-black">
                        {ev.teamName} ({ev.teamCode})
                      </span>
                      {ev.profileCode && (
                        <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[10px]">
                          {ev.profileName} ({ev.profileCode})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#666666] mt-1">
                      Evaluated by {ev.evaluatorName} • Status: <strong className="capitalize">{ev.status}</strong>
                      {ev.comments ? ` • "${ev.comments}"` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-lg font-black text-[#436320] block">
                      {ev.overallScore}%
                    </span>
                    <span className="text-[10px] font-bold text-[#555555]">
                      {ev.performanceBand}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
