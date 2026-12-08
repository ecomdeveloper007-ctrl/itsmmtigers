import React from 'react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../context/PermissionContext';
import { TeamDashboardSwitcher } from '../dashboard/TeamDashboardSwitcher';
import {
  FileText,
  Printer,
  Download,
  Layers,
} from 'lucide-react';
import { DataService } from '../../services/dataService';
import { ALL_PROFILES, KPIScoreBreakdown, PMPeriodType } from '../../types';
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

export const MonthlyReportView: React.FC = () => {
  const { currentUser, allUsers } = useAuth();
  const {
    roles,
    hasPermission,
    isScopeRestricted,
    filterLeaderboardTeams,
    canViewAllTeamLeaderboards,
    canViewTeamLeaderboard,
    filterScopedUsers,
  } = usePermissions();
  const {
    leaderboardData,
    selectedMonth,
    selectedYear,
    selectedPeriodType,
    setSelectedPeriodType,
    selectedDate,
    selectedPeriodId,
    periods,
    settings,
    records,
    kpis,
    teams,
    profiles,
    addToast,
  } = useApp();
  const { winner, rankings, teamStats, revenueSummary } = leaderboardData;

  const sym = settings.currencySymbol || '$';
  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const scopedUsers = filterScopedUsers(allUsers);
  const monthRange = getEffectiveMonthDateRange(selectedMonth, selectedYear);
  const activeWeekObj =
    selectedPeriodId && selectedPeriodId !== 'all'
      ? periods.find((p) => p.id === selectedPeriodId && normalizePMEntryType(p.periodType) === 'weekly')
      : undefined;

  const periodModeTitle =
    selectedPeriodType === 'daily'
      ? 'Daily'
      : selectedPeriodType === 'monthly'
      ? 'Monthly'
      : 'Weekly';

  const periodDisplayWindow =
    selectedPeriodType === 'daily'
      ? selectedDate && selectedDate !== 'all'
        ? formatISODateShort(selectedDate)
        : `All Days · ${monthRange.label}`
      : selectedPeriodType === 'monthly'
      ? `${selectedMonth} ${selectedYear} (${monthRange.label})`
      : activeWeekObj
      ? `${activeWeekObj.weekName} · ${selectedMonth} ${selectedYear}`
      : monthRange.isCurrentMonth
      ? `All Weeks · ${monthRange.label}`
      : `All Weeks · ${selectedMonth} ${selectedYear}`;

  const entryUnitLabel =
    selectedPeriodType === 'daily'
      ? 'day(s)'
      : selectedPeriodType === 'monthly'
      ? 'month(s)'
      : 'week(s)';

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    if (!hasPermission('pm.reports', 'export')) {
      addToast('error', 'Unauthorized', 'You do not have permission to export raw team data.');
      return;
    }
    try {
      const excludeFuture =
        isCurrentISTMonth(selectedMonth, selectedYear) ||
        isFutureISTMonth(selectedMonth, selectedYear);
      const periodRecords = records.filter((r) => {
        if (normalizePMEntryType(r.entryType) !== selectedPeriodType) return false;
        if (excludeFuture && isRecordFutureForIST(r)) return false;
        if (selectedPeriodType === 'daily') {
          if (selectedDate && selectedDate !== 'all') {
            return (r.entryDate || r.startDate || '').trim() === selectedDate.trim();
          }
          return r.month.toLowerCase() === selectedMonth.toLowerCase() && r.year === selectedYear;
        }
        if (selectedPeriodType === 'monthly') {
          return r.month.toLowerCase() === selectedMonth.toLowerCase() && r.year === selectedYear;
        }
        if (r.month.toLowerCase() !== selectedMonth.toLowerCase() || r.year !== selectedYear) return false;
        if (selectedPeriodId && selectedPeriodId !== 'all') {
          return r.periodId === selectedPeriodId;
        }
        return true;
      });
      const csv = DataService.generateCSV(periodRecords, scopedUsers, kpis, {
        user: currentUser,
        roles,
        teams,
        profiles,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute(
        'download',
        `IT_SMM_Tigers_${periodModeTitle}_RR_Report_${selectedMonth}_${selectedYear}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      addToast('success', 'Report Export Complete', `Exported ${periodRecords.length} ${selectedPeriodType} record(s).`);
    } catch (e) {
      console.error(e);
      addToast('error', 'Export Failed');
    }
  };

  const dynamicGroups = revenueSummary?.dynamicTeams || [
    ...(revenueSummary?.itTeam ? [revenueSummary.itTeam] : []),
    ...(revenueSummary?.smmTeam ? [revenueSummary.smmTeam] : []),
  ];

  const visibleGroups = dynamicGroups
    .filter((g) => {
      if (!canViewTeamLeaderboard(g.team)) return false;
      const teamDef = activeTeams.find(
        (t) => t.code.toLowerCase() === g.team.toLowerCase() || t.id.toLowerCase() === g.team.toLowerCase()
      );
      if (!canViewAllTeamLeaderboards || isScopeRestricted) {
        return Boolean(teamDef);
      }
      return Boolean(teamDef) || (g.grossRevenue ?? 0) > 0 || (g.memberCount ?? 0) > 0;
    })
    .map((g) => ({
      ...g,
      profiles: g.profiles || [],
    }));

  const grandMembers =
    canViewAllTeamLeaderboards && !isScopeRestricted && revenueSummary?.grandTotal?.memberCount !== undefined
      ? revenueSummary.grandTotal.memberCount
      : visibleGroups.reduce((sum, g) => sum + (g.activeMembers ?? g.memberCount ?? 0), 0);
  const grandProjects =
    canViewAllTeamLeaderboards && !isScopeRestricted && revenueSummary?.grandTotal?.projectCount !== undefined
      ? revenueSummary.grandTotal.projectCount
      : visibleGroups.reduce((sum, g) => sum + (g.totalProjects ?? g.projectCount ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-[#e2ebd9] shadow-sm print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              <FileText className="w-5 h-5" />
            </span>
            <h2 className="text-lg font-black text-[#101010]">{periodModeTitle} Rewards &amp; Recognition Report</h2>
          </div>
          <p className="text-xs text-[#666666] mt-1 font-medium">
            Official {periodModeTitle} Performance &amp; Winner Audit Document for{' '}
            <strong className="text-[#101010]">{periodDisplayWindow}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#f0f4ec] border border-[#e2ebd9] gap-1">
            {(['daily', 'weekly', 'monthly'] as PMPeriodType[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSelectedPeriodType(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-black capitalize transition-all cursor-pointer ${
                  selectedPeriodType === mode
                    ? 'bg-[#101010] text-[#8cc540] shadow-xs'
                    : 'text-[#666666] hover:text-[#101010]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {hasPermission('pm.reports', 'export') && (
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-[#f5f5f5] hover:bg-[#eaeaea] text-[#101010] border border-[#e2ebd9] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#436320]" />
              <span>Export CSV Data</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db438] text-[#101010] flex items-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Print Report / PDF</span>
          </button>
        </div>
      </div>

      <TeamDashboardSwitcher />

      {/* Printable Report Document Card */}
      <div className="rounded-3xl border border-[#e2ebd9] bg-white p-8 sm:p-12 shadow-sm space-y-8 print:p-0 print:border-none print:shadow-none print:bg-white text-[#101010]">
        {/* Document Header */}
        <div className="border-b border-[#e2ebd9] print:border-black pb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#8cc540] flex items-center justify-center text-[#101010] font-black text-xl shadow-sm">
              🐅
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-wider uppercase text-[#101010]">
                {settings.applicationName || 'IT SMM TIGERS'}
              </h1>
              <p className="text-xs font-black text-[#436320] uppercase tracking-widest print:text-black">
                {periodModeTitle} Performance, Rewards &amp; Recognition Report
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right text-xs">
            <p className="text-[#666666] print:text-gray-600">
              Period: <strong className="text-[#101010] print:text-black">{periodDisplayWindow}</strong>
            </p>
            <p className="text-[#666666] print:text-gray-600">
              Generated: <strong className="text-[#101010] print:text-black">{formatISODateShort(getTodayISODate())}</strong>
            </p>
            <p className="text-[#436320] print:text-green-700 font-bold mt-0.5">
              Status: Verified &amp; Audited
            </p>
          </div>
        </div>

        {/* Winner Highlight Box */}
        {winner && (
          <div className="p-6 rounded-2xl bg-[#f8faf6] border-2 border-[#8cc540] print:border-black print:bg-gray-50 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-20 h-20 rounded-2xl p-1 bg-gradient-to-tr from-[#8cc540] to-amber-400 shadow-sm shrink-0">
                <img
                  src={
                    winner.avatarUrl ||
                    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80'
                  }
                  alt={winner.userName}
                  className="w-full h-full rounded-xl object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#8cc540] text-[#101010] uppercase tracking-wider">
                  🥇{' '}
                  {selectedPeriodType === 'daily'
                    ? 'WINNER OF THE DAY'
                    : selectedPeriodType === 'weekly' && activeWeekObj
                    ? 'WINNER OF THE WEEK'
                    : 'WINNER OF THE MONTH'}
                </span>
                <h2 className="text-2xl sm:text-3xl font-black text-[#101010] mt-1">
                  {winner.userName}
                </h2>
                <p className="text-xs text-[#666666] print:text-gray-600 font-medium tabular-nums">
                  {winner.teamName || winner.team} · {winner.profileCode || 'PR'} Profile ·{' '}
                  {winner.entriesSubmitted ?? winner.weeksSubmitted} {entryUnitLabel} evaluated · Overall Achievement:{' '}
                  {winner.achievementPercentage.toFixed(1)}%
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 tabular-nums">
              <div className="text-center sm:text-right px-4 py-2.5 rounded-xl bg-[#f3f8ef] print:bg-gray-100 border border-[#8cc540]/40 print:border-gray-300">
                <span className="text-[10px] font-black text-[#436320] uppercase tracking-wider block">
                  Positive Score
                </span>
                <span className="text-2xl font-black text-[#436320] print:text-black">
                  {winner.positiveScoreDisplay ?? winner.finalScoreDisplay}
                </span>
              </div>

              <div className="text-center sm:text-right px-4 py-2.5 rounded-xl bg-rose-50 print:bg-gray-100 border border-rose-200 print:border-gray-300">
                <span className="text-[10px] font-black text-rose-800 uppercase tracking-wider block">
                  Total Penalty
                </span>
                <span className="text-xl font-black text-rose-700 print:text-black">
                  -{(winner.totalPenalty ?? 0).toFixed(2)}
                </span>
                <span className="text-[9px] font-bold text-rose-700 block">
                  Cancel: -{(winner.cancellationPenalty ?? 0).toFixed(2)} · Rev: -
                  {(winner.reviewPenalty ?? 0).toFixed(2)}
                </span>
              </div>

              <div className="text-center sm:text-right px-6 py-3 rounded-xl bg-white print:bg-gray-100 border border-[#e2ebd9] print:border-gray-300 shadow-sm">
                <span className="text-[11px] font-black text-[#555555] uppercase tracking-wider block">
                  Final Score
                </span>
                <div className="flex items-baseline justify-center sm:justify-end gap-1">
                  <span className="text-3xl font-black text-[#101010] print:text-black">
                    {winner.finalScoreDisplay}
                  </span>
                  <span className="text-sm font-bold text-[#888888]">/ 100</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Team Executive Summary Cards */}
        {(() => {
          const grossRev = revenueSummary?.totalGrossRevenue ?? revenueSummary?.grandTotal?.grossRevenue ?? teamStats?.totalRevenue ?? 0;
          const feeAmount = revenueSummary?.totalPlatformFee ?? revenueSummary?.grandTotal?.platformFeeAmount ?? Math.round(grossRev * 0.2);
          const netRev = revenueSummary?.totalNetRevenue ?? revenueSummary?.grandTotal?.finalNetRevenue ?? Math.round(grossRev * 0.8);
          return (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center tabular-nums">
              <div className="p-3.5 rounded-xl bg-[#f8faf6] print:bg-gray-100 border border-[#e2ebd9] print:border-gray-300">
                <span className="text-[10px] text-[#666666] print:text-gray-600 uppercase font-black">Gross Revenue</span>
                <p className="text-base sm:text-lg font-black text-[#101010]">
                  {sym}
                  {(grossRev || 0).toLocaleString()}
                </p>
                <span className="text-[9px] text-[#888888] font-medium">Before Fee</span>
              </div>
              <div className="p-3.5 rounded-xl bg-rose-50 print:bg-red-50 border border-rose-200 print:border-red-300">
                <span className="text-[10px] text-rose-800 print:text-red-700 uppercase font-black">Platform Fee (-20%)</span>
                <p className="text-base sm:text-lg font-black text-rose-700 print:text-red-600">
                  -{sym}
                  {(feeAmount || 0).toLocaleString()}
                </p>
                <span className="text-[9px] text-rose-600 font-medium">20% Deduction</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#f3f8ef] print:bg-emerald-50 border-2 border-[#8cc540] print:border-emerald-700">
                <span className="text-[10px] text-[#436320] print:text-emerald-800 uppercase font-black">Month-End Net</span>
                <p className="text-base sm:text-lg font-black text-[#436320] print:text-emerald-700">
                  {sym}
                  {(netRev || 0).toLocaleString()}
                </p>
                <span className="text-[9px] text-[#436320] font-black">Final Settlement</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#f8faf6] print:bg-gray-100 border border-[#e2ebd9] print:border-gray-300">
                <span className="text-[10px] text-[#666666] print:text-gray-600 uppercase font-black">Projects Closed</span>
                <p className="text-base sm:text-lg font-black text-[#101010]">{teamStats?.totalProjects ?? 0}</p>
                <span className="text-[9px] text-[#888888] font-medium">All Profiles</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#f8faf6] print:bg-gray-100 border border-[#e2ebd9] print:border-gray-300">
                <span className="text-[10px] text-[#666666] print:text-gray-600 uppercase font-black">Total Upsells</span>
                <p className="text-base sm:text-lg font-black text-purple-700 print:text-black">{teamStats?.totalUpsells ?? 0}</p>
                <span className="text-[9px] text-[#888888] font-medium">Client Expansions</span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#f8faf6] print:bg-gray-100 border border-[#e2ebd9] print:border-gray-300">
                <span className="text-[10px] text-[#666666] print:text-gray-600 uppercase font-black">Avg Score</span>
                <p className="text-base sm:text-lg font-black text-[#101010]">
                  {(teamStats?.avgTeamScore ?? 0).toFixed(2)} / 100
                </p>
                <span className="text-[9px] text-[#888888] font-medium">Weighted Performance</span>
              </div>
            </div>
          );
        })()}

        {/* Profile-Wise Month-End Revenue Breakdown Audit Table */}
        {revenueSummary && (
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#436320] print:text-black" />
                <h3 className="text-sm font-black text-[#101010] print:text-black uppercase tracking-wider">
                  Month-End Profile-Wise Revenue Audit (-20% Automated Platform Fee)
                </h3>
              </div>
              <span className="text-[11px] text-[#666666] font-medium print:text-gray-600">
                Net Revenue = Gross Revenue - 20% Platform Charge
              </span>
            </div>

            <div className="rounded-2xl border border-[#e2ebd9] print:border-black overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e2ebd9] print:border-black bg-[#f5f5f5] print:bg-gray-200 text-[10px] font-black text-[#555555] print:text-black uppercase tracking-wider">
                    <th className="py-2.5 px-4">Division</th>
                    <th className="py-2.5 px-4">Profile Code</th>
                    <th className="py-2.5 px-4">Profile Designation</th>
                    <th className="py-2.5 px-4 text-center">Active Members</th>
                    <th className="py-2.5 px-4 text-center">Projects</th>
                    <th className="py-2.5 px-4 text-right">Gross Billing ({sym})</th>
                    <th className="py-2.5 px-4 text-right">Platform Fee (-20%)</th>
                    <th className="py-2.5 px-4 text-right font-black">Month-End Net ({sym})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2ebd9] print:divide-gray-300 tabular-nums">
                  {visibleGroups.map((group) => {
                    const teamDef = activeTeams.find(
                      (t) => t.code.toLowerCase() === group.team.toLowerCase() || t.id.toLowerCase() === group.team.toLowerCase()
                    );
                    const isIT = group.team.toUpperCase() === 'IT';
                    const isSMM = group.team.toUpperCase() === 'SMM';
                    const teamTextCls = isIT ? 'text-blue-700' : isSMM ? 'text-purple-700' : 'text-emerald-700';
                    const badgeCls = isIT
                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                      : isSMM
                      ? 'bg-purple-50 text-purple-800 border-purple-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200';
                    const groupProfiles = group.profiles || [];
                    const codesLabel = groupProfiles.map((p) => p.profileCode).join(' + ');

                    return (
                      <React.Fragment key={group.team}>
                        {groupProfiles.map((item) => {
                          const pCode = item.profileCode;
                          const profDef = profiles.find((p) => p.code.toUpperCase() === pCode.toUpperCase());
                          const legacyInfo = ALL_PROFILES[pCode];
                          return (
                            <tr key={`${group.team}_${pCode}`} className="hover:bg-[#f8faf6] print:hover:bg-transparent">
                              <td className={`py-2 px-4 font-black ${teamTextCls}`}>
                                {teamDef?.name || group.teamName}
                              </td>
                              <td className="py-2 px-4 font-black">
                                <span className={`px-2 py-0.5 rounded border ${badgeCls}`}>{pCode}</span>
                              </td>
                              <td className="py-2 px-4 text-[#101010] print:text-black font-semibold">
                                {profDef?.fullName || profDef?.name || legacyInfo?.title || `${pCode} Profile`}
                              </td>
                              <td className="py-2 px-4 text-center text-[#555555] font-bold">
                                {item.memberCount ?? 0}
                              </td>
                              <td className="py-2 px-4 text-center text-[#555555] font-bold">
                                {item.projectCount ?? 0}
                              </td>
                              <td className="py-2 px-4 text-right text-[#101010] font-bold">
                                {sym}
                                {(item.grossRevenue ?? 0).toLocaleString()}
                              </td>
                              <td className="py-2 px-4 text-right text-rose-700 font-bold">
                                -{sym}
                                {(item.platformFee ?? item.platformFeeAmount ?? 0).toLocaleString()}
                              </td>
                              <td className="py-2 px-4 text-right text-[#436320] font-black">
                                {sym}
                                {(item.netRevenue ?? item.finalNetRevenue ?? 0).toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}

                        <tr className="bg-[#f8faf6] print:bg-gray-100 font-black border-t border-b border-[#e2ebd9] print:border-gray-400">
                          <td colSpan={3} className="py-2 px-4 text-[#101010] uppercase text-[11px]">
                            Subtotal — {teamDef?.name || group.teamName}
                            {codesLabel ? ` (${codesLabel})` : ''}
                          </td>
                          <td className="py-2 px-4 text-center text-[#101010]">
                            {group.activeMembers ?? group.memberCount ?? 0}
                          </td>
                          <td className="py-2 px-4 text-center text-[#101010]">
                            {group.totalProjects ?? group.projectCount ?? 0}
                          </td>
                          <td className="py-2 px-4 text-right text-[#101010] font-black">
                            {sym}
                            {(group.grossRevenue ?? 0).toLocaleString()}
                          </td>
                          <td className="py-2 px-4 text-right text-rose-700 font-black">
                            -{sym}
                            {(group.platformFee ?? group.platformFeeAmount ?? 0).toLocaleString()}
                          </td>
                          <td className="py-2 px-4 text-right text-[#436320] font-black text-sm">
                            {sym}
                            {(group.netRevenue ?? group.finalNetRevenue ?? 0).toLocaleString()}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}

                  {/* Grand Total All Teams */}
                  <tr className="bg-[#f3f8ef] print:bg-gray-200 font-black text-sm border-t-2 border-[#8cc540] print:border-black">
                    <td colSpan={3} className="py-3 px-4 text-[#101010] uppercase">
                      Grand Total — All Teams ({activeTeams.map((t) => t.code).join(' + ')})
                    </td>
                    <td className="py-3 px-4 text-center text-[#101010]">{grandMembers}</td>
                    <td className="py-3 px-4 text-center text-[#101010]">{grandProjects}</td>
                    <td className="py-3 px-4 text-right text-[#101010] font-black">
                      {sym}
                      {(revenueSummary.totalGrossRevenue ?? revenueSummary.grandTotal?.grossRevenue ?? 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right text-rose-700 font-black">
                      -{sym}
                      {(revenueSummary.totalPlatformFee ?? revenueSummary.grandTotal?.platformFeeAmount ?? 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right text-[#436320] text-base font-black">
                      {sym}
                      {(revenueSummary.totalNetRevenue ?? revenueSummary.grandTotal?.finalNetRevenue ?? 0).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Official Rankings Table */}
        <div className="space-y-3">
          <h3 className="text-sm font-black text-[#101010] print:text-black uppercase tracking-wider">
            Complete Team Standings &amp; Scores
          </h3>

          <div className="rounded-2xl border border-[#e2ebd9] print:border-black overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#e2ebd9] print:border-black bg-[#f5f5f5] print:bg-gray-200 text-[10px] font-black text-[#555555] print:text-black uppercase tracking-wider">
                  <th className="py-3 px-3">Rank</th>
                  <th className="py-3 px-3">Team Member</th>
                  <th className="py-3 px-2">Profile</th>
                  <th className="py-3 px-2 text-right">Pos. Score</th>
                  <th className="py-3 px-2 text-right">Cancel Pen.</th>
                  <th className="py-3 px-2 text-right">Review Pen.</th>
                  <th className="py-3 px-2 text-right">Total Pen.</th>
                  <th className="py-3 px-3 text-right">Final Score</th>
                  <th className="py-3 px-3">Achievement %</th>
                  <th className="py-3 px-3 text-right">Gross Rev ({sym})</th>
                  <th className="py-3 px-3 text-right">Net Rev (-20%)</th>
                  <th className="py-3 px-3 text-center">Projects</th>
                  <th className="py-3 px-3 text-center">Upsells</th>
                  <th className="py-3 px-3 text-center">Rating</th>
                  <th className="py-3 px-3 text-center">Follow-ups</th>
                  <th className="py-3 px-3 text-center">Repeat</th>
                  <th className="py-3 px-3">Band</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2ebd9] print:divide-gray-300 tabular-nums">
                {rankings.map((m) => {
                  const gross = m.revenueGenerated ?? 0;
                  const net = Math.round(gross * 0.8);
                  const customKpis = (Object.values(m.breakdown || {}) as KPIScoreBreakdown[]).filter(
                    (b) => b.kpiKey && !LEGACY_KEYS.has(b.kpiKey)
                  );
                  const teamUpper = (m.team || '').toUpperCase();
                  const isITTeam = teamUpper === 'IT';
                  const isSMMTeam = teamUpper === 'SMM';

                  return (
                    <tr key={m.userId} className={m.rank === 1 ? 'bg-[#f3f8ef] font-bold' : 'hover:bg-[#f8faf6]'}>
                      <td className="py-3 px-3 font-black">
                        {m.rank === 1 ? '🥇 #1' : m.rank === 2 ? '🥈 #2' : m.rank === 3 ? '🥉 #3' : `#${m.rank}`}
                      </td>
                      <td className="py-3 px-3 font-bold text-[#101010]">
                        <div>{m.userName}</div>
                        <div className="text-[10px] text-[#666666] font-normal">
                          {m.teamName || m.department || m.team}
                        </div>
                        {customKpis.length > 0 && (
                          <div className="text-[10px] text-[#436320] font-semibold">
                            {customKpis.map((ck) => `${ck.kpiName}: ${ck.actual}`).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                            isITTeam
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : isSMMTeam
                              ? 'bg-purple-50 text-purple-800 border border-purple-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {m.profileCode || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-bold text-[#436320]">
                        {m.positiveScoreDisplay ?? m.finalScoreDisplay}
                      </td>
                      <td className="py-3 px-2 text-right font-semibold text-rose-600">
                        {(m.cancellationPenalty ?? 0) > 0 ? `-${(m.cancellationPenalty ?? 0).toFixed(2)}` : '0.00'}
                      </td>
                      <td className="py-3 px-2 text-right font-semibold text-rose-600">
                        {(m.reviewPenalty ?? 0) > 0 ? `-${(m.reviewPenalty ?? 0).toFixed(2)}` : '0.00'}
                      </td>
                      <td className="py-3 px-2 text-right font-bold text-rose-700">
                        {(m.totalPenalty ?? 0) > 0 ? `-${(m.totalPenalty ?? 0).toFixed(2)}` : '0.00'}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-[#101010]">{m.finalScoreDisplay}</td>
                      <td className="py-3 px-3 font-bold text-[#436320]">{m.achievementPercentage.toFixed(1)}%</td>
                      <td className="py-3 px-3 text-right text-[#101010] font-semibold">
                        {sym}
                        {gross.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right text-[#436320] font-black">
                        {sym}
                        {net.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-center font-semibold">{m.projectClosed}</td>
                      <td className="py-3 px-3 text-center font-semibold">{m.upsells}</td>
                      <td className="py-3 px-3 text-center font-semibold text-amber-600">
                        {m.clientRating > 0 ? `${m.clientRating.toFixed(1)} ★` : '0 ★'}
                      </td>
                      <td className="py-3 px-3 text-center">{m.followupsCompleted}</td>
                      <td className="py-3 px-3 text-center">{m.repeatClients}</td>
                      <td className="py-3 px-3 font-bold text-[#101010]">{m.performanceBand}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Corporate Signatures & Authentication Stamp */}
        <div className="pt-8 border-t border-[#e2ebd9] print:border-black grid grid-cols-2 gap-8 text-xs text-[#666666] print:text-black">
          <div>
            <p className="font-bold text-[#101010] print:text-black">Prepared By:</p>
            <p className="mt-6 border-t border-[#e2ebd9] print:border-black pt-1 font-medium">
              {settings.applicationName || 'IT SMM Tigers'} Automated Scoring Engine
            </p>
          </div>
          <div className="text-right">
            <p className="font-bold text-[#101010] print:text-black">Authorized &amp; Approved:</p>
            <p className="mt-6 border-t border-[#e2ebd9] print:border-black pt-1 font-medium">
              Leadership &amp; Operations Command
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
