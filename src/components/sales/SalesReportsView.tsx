import React, { useState } from 'react';
import { useSales } from '../../context/SalesContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import { SalesProfileSummary } from '../../types/sales';
import {
  formatISODateShort,
  getEffectiveMonthDateRange,
  getTodayISODate,
} from '../../utils/monthUtils';
import {
  Download,
  Printer,
} from 'lucide-react';

export const SalesReportsView: React.FC = () => {
  const {
    salesLeaderboardData,
    salesSettings,
    itDepartmentSummary,
    smmDepartmentSummary,
    departmentSummaries,
    profileSummaries,
  } = useSales();

  const { selectedMonth, selectedYear, teams, addToast } = useApp();
  const {
    filterLeaderboardTeams,
    canViewAllTeamLeaderboards,
    canViewTeamLeaderboard,
    canAccessProfile,
    hasPermission,
    isScopeRestricted,
  } = usePermissions();
  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const canExport = hasPermission('sales.reports', 'export');
  const currSymbol = salesSettings.currencySymbol || '₹';
  const effectiveMonthRange = getEffectiveMonthDateRange(selectedMonth, selectedYear);

  const [reportType, setReportType] = useState<
    'leaderboard' | 'department' | 'profiles'
  >('leaderboard');

  const items = salesLeaderboardData.items;
  const profileList: SalesProfileSummary[] = (Object.values(profileSummaries) as SalesProfileSummary[]).filter(
    (p) =>
      canViewTeamLeaderboard(p.department) &&
      (!isScopeRestricted || canAccessProfile(p.profileCode) || canViewTeamLeaderboard(p.department))
  );

  const departmentList =
    activeTeams.length > 0
      ? activeTeams.map((t) => ({
          code: t.code,
          name: t.name,
          summary:
            departmentSummaries[t.code] ||
            (canViewAllTeamLeaderboards
              ? t.code === 'IT'
                ? itDepartmentSummary
                : t.code === 'SMM'
                ? smmDepartmentSummary
                : undefined
              : undefined),
        }))
      : canViewAllTeamLeaderboards && teams.length === 0
      ? [
          { code: 'IT', name: 'IT Sales Division', summary: itDepartmentSummary },
          { code: 'SMM', name: 'SMM Sales Division', summary: smmDepartmentSummary },
        ]
      : [];

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    if (!canExport) {
      addToast('error', '403 Forbidden', 'You do not have permission to export Sales reports.');
      return;
    }
    let csv = '';
    if (reportType === 'leaderboard') {
      csv = `Rank,Employee,Department,Profile,Reachouts,Conversions,Order Value,Followups,Conversion Rate,Positive Score,Cancellation Penalty,Negative Review Penalty,Total Penalty,Final Score\n`;
      items.forEach((i) => {
        const reachouts = i.reachouts ?? i.totalReachout ?? 0;
        const conversions = i.conversions ?? i.orderConvert ?? 0;
        const followups = i.followups ?? i.followupSent ?? 0;
        const posScore = i.positivePerformanceScore ?? i.totalPerformanceScore;
        const cancelPen = i.cancellationPenalty ?? 0;
        const revPen = i.reviewPenalty ?? 0;
        const totPen = i.totalPenalty ?? 0;
        csv += `${i.rank},"${i.employeeName}","${i.department}","${i.profileCode}",${reachouts},${conversions},${i.orderValue || 0},${followups},${i.conversionRate}%,${posScore},${cancelPen},${revPen},${totPen},${i.totalPerformanceScore}\n`;
      });
    } else if (reportType === 'department') {
      csv = `Department,Employees,Reachouts,Conversions,Order Value,Followups,Conversion Rate,Avg Score\n`;
      departmentList.forEach(({ name, summary }) => {
        if (!summary) return;
        csv += `"${name}",${summary.employeeCount},${summary.totalReachout},${summary.totalConversions},${summary.totalOrderValue},${summary.totalFollowups},${summary.overallConversionRate}%,${summary.avgScore}\n`;
      });
    } else if (reportType === 'profiles') {
      csv = `Profile,Department,Employees,Avg Reachout,Avg Conversions,Avg Order Value,Avg Conversion,Avg Score\n`;
      profileList.forEach((p) => {
        const convRate = p.conversionRate ?? p.avgConversionRate ?? 0;
        const avgConv = p.avgConversions ?? p.avgOrders ?? 0;
        csv += `"${p.profileCode}","${p.department}",${p.employeeCount},${p.avgReachout},${avgConv},${p.avgOrderValue},${convRate}%,${p.avgScore}\n`;
      });
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `sales_${reportType}_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              Executive Reporting
            </span>
            <span className="text-xs font-bold text-[#666666]">
              • {selectedMonth} {selectedYear} ({effectiveMonthRange.label})
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#101010] tracking-tight mt-1">
            Sales Performance & Analytics Reports
          </h1>
          <p className="text-xs sm:text-sm text-[#555555] mt-0.5">
            Export audit summaries, departmental KPIs, and profile analytics benchmarks
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handlePrint}
            className="px-4 py-2.5 rounded-2xl bg-[#f8faf6] hover:bg-[#edf4e8] text-[#101010] font-bold text-xs border border-[#e2ebd9] transition-all flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#598327]" />
            <span>Print Report</span>
          </button>
          {canExport && (
            <button
              onClick={handleExportCSV}
              className="px-5 py-2.5 rounded-2xl bg-[#8cc540] hover:bg-[#7db734] text-[#101010] font-black text-xs shadow-md shadow-[#8cc540]/30 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Report Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 print:hidden">
        <button
          onClick={() => setReportType('leaderboard')}
          className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer ${
            reportType === 'leaderboard'
              ? 'bg-[#101010] text-white shadow-sm'
              : 'bg-white text-[#555555] border border-[#e2ebd9] hover:bg-[#f8faf6]'
          }`}
        >
          Monthly Leaderboard Report
        </button>
        <button
          onClick={() => setReportType('department')}
          className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer ${
            reportType === 'department'
              ? 'bg-[#101010] text-white shadow-sm'
              : 'bg-white text-[#555555] border border-[#e2ebd9] hover:bg-[#f8faf6]'
          }`}
        >
          Department Summary
        </button>
        <button
          onClick={() => setReportType('profiles')}
          className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer ${
            reportType === 'profiles'
              ? 'bg-[#101010] text-white shadow-sm'
              : 'bg-white text-[#555555] border border-[#e2ebd9] hover:bg-[#f8faf6]'
          }`}
        >
          Profile Benchmarks ({profileList.length})
        </button>
      </div>

      {/* Printable Report Canvas */}
      <div className="bg-white rounded-3xl border border-[#e2ebd9] p-8 shadow-xs space-y-6 print:border-none print:p-0">
        {/* Report Header */}
        <div className="border-b border-[#e2ebd9] pb-6 flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black text-sm text-[#436320] tracking-wider uppercase">
                Sales CRM
              </span>
              <span className="text-xs text-[#777777]">• Official Performance Audit</span>
            </div>
            <h2 className="text-2xl font-black text-[#101010] tracking-tight mt-1">
              {reportType === 'leaderboard' && `Monthly Sales Leaderboard Audit - ${selectedMonth} ${selectedYear}`}
              {reportType === 'department' && `Department Comparative Analysis - ${selectedMonth} ${selectedYear}`}
              {reportType === 'profiles' && `Profile Benchmark Performance - ${selectedMonth} ${selectedYear}`}
            </h2>
            <p className="text-xs text-[#666666] mt-0.5">
              Period: {effectiveMonthRange.label} • Generated on {formatISODateShort(getTodayISODate())} • System Standard: 100-Point Target Model
            </p>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-[#777777] uppercase font-bold block">Active Sales Reps</span>
            <span className="text-2xl font-black text-[#436320] tabular-nums">
              {items.length} Reps
            </span>
          </div>
        </div>

        {/* Report Body based on type */}
        {reportType === 'leaderboard' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f8faf6] text-[#666666] font-bold uppercase text-[10px] border-b border-[#e2ebd9]">
                <tr>
                  <th className="p-3 text-center">Rank</th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Department</th>
                  <th className="p-3">Profile</th>
                  <th className="p-3 text-right">Reachouts</th>
                  <th className="p-3 text-right">Conversions</th>
                  <th className="p-3 text-right">Order Value</th>
                  <th className="p-3 text-right">Conv. Rate</th>
                  <th className="p-3 text-right">Pos. Score</th>
                  <th className="p-3 text-right">Cancel Pen.</th>
                  <th className="p-3 text-right">Review Pen.</th>
                  <th className="p-3 text-right">Total Pen.</th>
                  <th className="p-3 text-right">Final Score</th>
                  <th className="p-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f4ec]">
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="p-3 text-center font-black tabular-nums">#{i.rank}</td>
                    <td className="p-3 font-bold text-[#101010]">{i.employeeName}</td>
                    <td className="p-3">{i.department}</td>
                    <td className="p-3 font-black text-[#436320]">{i.profileCode}</td>
                    <td className="p-3 text-right tabular-nums">{i.reachouts ?? i.totalReachout ?? 0}</td>
                    <td className="p-3 text-right font-bold text-[#101010] tabular-nums">{i.conversions ?? i.orderConvert ?? 0}</td>
                    <td className="p-3 text-right font-bold text-amber-800 tabular-nums">{currSymbol}{(i.orderValue || 0).toLocaleString()}</td>
                    <td className="p-3 text-right font-black text-emerald-700 tabular-nums">{i.conversionRate}%</td>
                    <td className="p-3 text-right font-bold text-[#436320] tabular-nums">
                      {(i.positivePerformanceScore ?? i.totalPerformanceScore).toFixed(2)}
                    </td>
                    <td className="p-3 text-right font-semibold text-rose-600 tabular-nums">
                      {(i.cancellationPenalty ?? 0) > 0 ? `-${(i.cancellationPenalty ?? 0).toFixed(2)}` : '0.00'}
                    </td>
                    <td className="p-3 text-right font-semibold text-rose-600 tabular-nums">
                      {(i.reviewPenalty ?? 0) > 0 ? `-${(i.reviewPenalty ?? 0).toFixed(2)}` : '0.00'}
                    </td>
                    <td className="p-3 text-right font-bold text-rose-700 tabular-nums">
                      {(i.totalPenalty ?? 0) > 0 ? `-${(i.totalPenalty ?? 0).toFixed(2)}` : '0.00'}
                    </td>
                    <td className="p-3 text-right font-black text-base text-[#101010] tabular-nums">{i.totalPerformanceScore}</td>
                    <td className="p-3 text-center font-bold">
                      <span className={i.rewardEligibility === 'Eligible' ? 'text-emerald-700' : 'text-amber-600'}>
                        {i.rewardEligibility === 'Eligible' ? 'Eligible' : 'In Progress'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'department' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {departmentList.map(({ code, name, summary }) => (
              <div key={code} className="p-5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-base text-[#101010]">{name}</h3>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded border ${
                      code === 'IT'
                        ? 'text-blue-700 bg-blue-50 border-blue-200'
                        : 'text-purple-700 bg-purple-50 border-purple-200'
                    }`}
                  >
                    {summary?.employeeCount ?? 0} Reps
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs text-center">
                  <div className="p-2 rounded-xl bg-white border border-[#e2ebd9]">
                    <span className="text-[10px] text-[#777777] block">Conversion</span>
                    <span className="font-black text-emerald-700 tabular-nums">{summary?.overallConversionRate ?? 0}%</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-[#e2ebd9]">
                    <span className="text-[10px] text-[#777777] block">Order Value</span>
                    <span className="font-black text-amber-800 tabular-nums">{currSymbol}{(summary?.totalOrderValue || 0).toLocaleString()}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white border border-[#e2ebd9]">
                    <span className="text-[10px] text-[#777777] block">Avg Score</span>
                    <span className="font-black text-[#101010] tabular-nums">{summary?.avgScore ?? 0}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {reportType === 'profiles' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f8faf6] text-[#666666] font-bold uppercase text-[10px] border-b border-[#e2ebd9]">
                <tr>
                  <th className="p-3">Profile Code</th>
                  <th className="p-3">Profile Name</th>
                  <th className="p-3">Department</th>
                  <th className="p-3 text-center">Reps</th>
                  <th className="p-3 text-right">Avg Reachouts</th>
                  <th className="p-3 text-right">Avg Conversions</th>
                  <th className="p-3 text-right">Avg Order Value</th>
                  <th className="p-3 text-right">Conv. Rate</th>
                  <th className="p-3 text-right">Avg Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f4ec]">
                {profileList.map((p) => (
                  <tr key={p.profileCode}>
                    <td className="p-3 font-black text-[#436320]">{p.profileCode}</td>
                    <td className="p-3 font-bold text-[#101010]">{p.profileName}</td>
                    <td className="p-3">{p.department}</td>
                    <td className="p-3 text-center font-bold tabular-nums">{p.employeeCount}</td>
                    <td className="p-3 text-right tabular-nums">{p.avgReachout}</td>
                    <td className="p-3 text-right font-bold text-[#101010] tabular-nums">{p.avgConversions ?? p.avgOrders ?? 0}</td>
                    <td className="p-3 text-right font-bold text-amber-800 tabular-nums">{currSymbol}{(p.avgOrderValue || 0).toLocaleString()}</td>
                    <td className="p-3 text-right font-black text-emerald-700 tabular-nums">{p.conversionRate ?? p.avgConversionRate ?? 0}%</td>
                    <td className="p-3 text-right font-black text-[#101010] tabular-nums">{p.avgScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
