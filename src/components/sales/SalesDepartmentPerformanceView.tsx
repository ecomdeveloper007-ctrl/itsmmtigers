import React from 'react';
import { useSales } from '../../context/SalesContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  Building,
  Sparkles,
  ChevronRight,
} from 'lucide-react';

export const SalesDepartmentPerformanceView: React.FC = () => {
  const {
    itDepartmentSummary,
    smmDepartmentSummary,
    departmentSummaries,
    salesSettings,
    setSelectedDepartment,
    setSalesActiveTab,
  } = useSales();

  const { selectedMonth, selectedYear, teams, profiles } = useApp();
  const { filterLeaderboardTeams, filterScopedProfiles, canViewAllTeamLeaderboards } = usePermissions();
  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const activeProfiles = filterScopedProfiles(profiles.filter((p) => p.isActive !== false));
  const currSymbol = salesSettings.currencySymbol || '₹';

  const departmentList =
    activeTeams.length > 0
      ? activeTeams
      : canViewAllTeamLeaderboards && teams.length === 0
      ? [
          { id: 'it', code: 'IT', name: 'IT Sales Division', description: 'PR (Solutions), WR (Web Eng), HW (Cloud Infra)' },
          { id: 'smm', code: 'SMM', name: 'SMM Sales Division', description: 'DR (Direct Response), RR (Retainers & Growth)' },
        ]
      : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              Department Performance Comparison
            </span>
            <span className="text-xs font-bold text-[#666666]">
              • {selectedMonth} {selectedYear}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#101010] tracking-tight mt-1">
            Department Sales Performance
          </h1>
          <p className="text-xs sm:text-sm text-[#555555] mt-0.5">
            Departmental analysis comparing sales conversion, follow-up cadence, and order value across active teams
          </p>
        </div>
      </div>

      {/* Dynamic Department Cards */}
      {departmentList.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-xs text-[#666666]">
          No departments available within your assigned team scope.
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {departmentList.map((team) => {
          const summary =
            departmentSummaries[team.code] ||
            (team.code === 'IT' && canViewAllTeamLeaderboards ? itDepartmentSummary : team.code === 'SMM' && canViewAllTeamLeaderboards ? smmDepartmentSummary : {
              department: team.code,
              employeeCount: 0,
              totalReachout: 0,
              totalConversions: 0,
              totalFollowups: 0,
              totalOrderValue: 0,
              overallConversionRate: 0,
              avgScore: 0,
              totalRewards: 0,
              profiles: [],
            });
          const isIT = team.code === 'IT';
          const teamProfileNames = activeProfiles
            .filter((p) => p.teamId === team.id || p.teamId === team.code || p.teamName === team.name)
            .map((p) => `${p.code} (${p.name})`)
            .join(', ');

          return (
            <div key={team.id} className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-xs space-y-6">
              <div className="flex items-center justify-between border-b border-[#e2ebd9] pb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                      isIT
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-purple-50 border-purple-200 text-purple-700'
                    }`}
                  >
                    {isIT ? <Building className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-[#101010]">{team.name}</h2>
                    <p className="text-xs text-[#666666]">
                      {teamProfileNames || team.description || `${team.code} Sales Profiles`}
                    </p>
                  </div>
                </div>

                <span
                  className={`px-3 py-1 rounded-full text-xs font-black border ${
                    isIT
                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                      : 'bg-purple-50 text-purple-800 border-purple-200'
                  }`}
                >
                  {summary.employeeCount} Reps
                </span>
              </div>

              {/* Primary Metrics */}
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <span className="text-[10px] font-bold text-[#666666] uppercase block">Conversion Rate</span>
                  <span className="text-2xl font-black text-emerald-700 tabular-nums">{summary.overallConversionRate}%</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#f3f8ef] border border-[#8cc540]/40">
                  <span className="text-[10px] font-bold text-[#436320] uppercase block">Avg Score</span>
                  <span className="text-2xl font-black text-[#101010] tabular-nums">
                    {summary.avgScore} <span className="text-xs text-[#598327]">/ 100</span>
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase block">Total Rewards</span>
                  <span className="text-2xl font-black text-emerald-950 tabular-nums">
                    {currSymbol}{(summary.totalRewards ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Metric Totals */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs text-center">
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#777777] block">Reachouts</span>
                  <span className="font-black text-sm text-[#101010] tabular-nums">{(summary.totalReachout ?? 0).toLocaleString()}</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#777777] block">Conversions</span>
                  <span className="font-black text-sm text-[#101010] tabular-nums">{summary.totalConversions ?? 0}</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#777777] block">Order Value</span>
                  <span className="font-black text-sm text-[#101010] tabular-nums">{currSymbol}{(summary.totalOrderValue ?? 0).toLocaleString()}</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#777777] block">Follow-ups</span>
                  <span className="font-black text-sm text-[#101010] tabular-nums">{summary.totalFollowups ?? 0}</span>
                </div>
              </div>

              {/* Profile Breakdowns */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-[#101010] uppercase tracking-wider">
                  {team.code} Profile Breakdown
                </h4>
                <div className="space-y-2 text-xs">
                  {summary.profiles.length > 0 ? (
                    summary.profiles.map((p) => (
                      <div
                        key={p.profileCode}
                        className="p-3 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] flex items-center justify-between"
                      >
                        <div>
                          <span className="font-black text-[#101010]">{p.profileCode} Profile</span>
                          <span className="text-[#666666] ml-2">({p.employeeCount} reps)</span>
                        </div>
                        <div className="text-right tabular-nums">
                          <span className="font-black text-[#101010]">{p.avgScore}</span>
                          <span className="text-[#598327] font-bold ml-2">({p.conversionRate ?? p.avgConversionRate ?? 0}%)</span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-3 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] text-[#666666] text-center">
                      No profiles mapped to {team.name} yet.
                    </div>
                  )}
                </div>
              </div>

              <button
                onClick={() => {
                  setSelectedDepartment(team.code);
                  setSalesActiveTab('sales-leaderboard');
                }}
                className="w-full py-2.5 rounded-xl bg-[#f8faf6] hover:bg-[#edf4e8] border border-[#e2ebd9] text-xs font-black text-[#436320] flex items-center justify-center gap-1 cursor-pointer transition-all"
              >
                <span>View {team.name} Leaderboard</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};
