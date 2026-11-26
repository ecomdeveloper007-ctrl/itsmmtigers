import React, { useState, useEffect } from 'react';
import { useSales } from '../../context/SalesContext';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  Sparkles,
  Building,
  Sliders,
  ChevronRight,
} from 'lucide-react';
import { SalesProfileCode, SALES_PROFILES_META } from '../../types/sales';
import { getProfileSettings } from '../../services/salesCalculationService';

export const SalesProfilePerformanceView: React.FC = () => {
  const {
    profileSummaries,
    salesSettings,
    salesEmployees,
    setSalesActiveTab,
    setSelectedProfile,
    setSelectedEmployeeForDetail,
  } = useSales();

  const { selectedMonth, selectedYear, teams, profiles } = useApp();
  const { filterScopedTeams, filterScopedProfiles, canAccessProfile, canAccessSection, isScopeRestricted } = usePermissions();
  const activeTeams = filterScopedTeams(teams.filter((t) => t.isActive));
  const activeProfiles = filterScopedProfiles(profiles.filter((p) => p.isActive));
  const currSymbol = salesSettings.currencySymbol || '₹';

  const [selectedDeptTab, setSelectedDeptTab] = useState<'all' | string>('all');

  useEffect(() => {
    if (selectedDeptTab !== 'all' && !activeTeams.some((t) => t.code.toUpperCase() === selectedDeptTab.toUpperCase())) {
      setSelectedDeptTab('all');
    }
  }, [activeTeams, selectedDeptTab]);

  const rawCodes: SalesProfileCode[] = isScopeRestricted
    ? Array.from(new Set([...activeProfiles.map((p) => p.code), ...Object.keys(profileSummaries || {})]))
    : Array.from(new Set(['PR', 'WR', 'HW', 'DR', 'RR', ...activeProfiles.map((p) => p.code), ...Object.keys(profileSummaries || {})]));

  const allProfileCodes: SalesProfileCode[] = rawCodes.filter((code) => !isScopeRestricted || canAccessProfile(code));

  const profileCodes = allProfileCodes.filter((code) => {
    if (selectedDeptTab === 'all') return true;
    const profDef = activeProfiles.find((p) => p.code === code);
    const matchedTeam = profDef
      ? activeTeams.find((t) => t.id === profDef.teamId || t.code === profDef.teamId || t.name === profDef.teamName)
      : undefined;
    const metaDept = matchedTeam?.code || profDef?.teamName || profDef?.teamId?.toUpperCase() || SALES_PROFILES_META[code]?.department || '';
    return metaDept.toUpperCase() === selectedDeptTab.toUpperCase();
  });

  const canAdjustSettings =
    canAccessSection('sales.rewards') ||
    canAccessSection('sales.targets') ||
    canAccessSection('sales.settings');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              Profile Performance Analysis
            </span>
            <span className="text-xs font-bold text-[#666666]">
              • {selectedMonth} {selectedYear}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#101010] tracking-tight mt-1">
            Sales Profiles & Fair Target Benchmarks
          </h1>
          <p className="text-xs sm:text-sm text-[#555555] mt-0.5">
            Role-specific evaluation targets ensuring fair comparisons across configured teams and profiles
          </p>
        </div>

        {canAdjustSettings && (
          <button
            onClick={() => setSalesActiveTab('sales-settings')}
            className="px-4 py-2.5 rounded-2xl bg-[#f8faf6] hover:bg-[#edf4e8] text-[#101010] font-black text-xs border border-[#e2ebd9] transition-all flex items-center gap-2 cursor-pointer"
          >
            <Sliders className="w-4 h-4 text-[#598327]" />
            <span>Adjust Profile Targets</span>
          </button>
        )}
      </div>

      {/* Department Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedDeptTab('all')}
          className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer ${
            selectedDeptTab === 'all'
              ? 'bg-[#101010] text-white shadow-sm'
              : 'bg-white text-[#555555] border border-[#e2ebd9] hover:bg-[#f8faf6]'
          }`}
        >
          All Profiles ({allProfileCodes.length})
        </button>
        {(activeTeams.length > 0 ? activeTeams : (!isScopeRestricted && teams.length === 0 ? [
          { id: 'it', code: 'IT', name: 'IT Sales' },
          { id: 'smm', code: 'SMM', name: 'SMM Sales' },
        ] : [])).map((team) => (
          <button
            key={team.id}
            onClick={() => setSelectedDeptTab(team.code)}
            className={`px-4 py-2 rounded-2xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
              selectedDeptTab === team.code
                ? 'bg-[#8cc540] text-[#101010] shadow-sm'
                : 'bg-white text-[#555555] border border-[#e2ebd9] hover:bg-[#f8faf6]'
            }`}
          >
            {team.code === 'IT' ? <Building className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{team.name}</span>
          </button>
        ))}
      </div>

      {/* Profile Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {profileCodes.map((code) => {
          const summary = profileSummaries[code];
          const config = getProfileSettings(salesSettings, code);
          const meta = SALES_PROFILES_META[code];
          const profDef = activeProfiles.find((p) => p.code === code);
          const matchedTeam = profDef
            ? activeTeams.find((t) => t.id === profDef.teamId || t.code === profDef.teamId || t.name === profDef.teamName)
            : undefined;
          const displayDept = matchedTeam?.code || profDef?.teamName || profDef?.teamId?.toUpperCase() || meta?.department || config.department || 'Sales';
          const displayName = meta?.name || profDef?.fullName || profDef?.name || `${code} Profile`;
          const displayDesc = meta?.description || profDef?.description || `Sales performance benchmarks for ${code}`;
          const emps = salesEmployees.filter(
            (e) =>
              e.status === 'active' &&
              ((e.assignedProfiles && e.assignedProfiles.includes(code)) || e.profileCode === code)
          );

          return (
            <div
              key={code}
              className="bg-white rounded-3xl border border-[#e2ebd9] p-6 shadow-xs space-y-5 hover:border-[#8cc540] transition-all"
            >
              {/* Header */}
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-[#f3f8ef] text-[#436320] border border-[#8cc540]/40">
                      {code} Profile
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        displayDept === 'IT'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-purple-50 text-purple-700 border border-purple-200'
                      }`}
                    >
                      {displayDept} Sales
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-[#101010] mt-1.5">{displayName}</h3>
                  <p className="text-xs text-[#666666] mt-0.5">{displayDesc}</p>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-[#777777] font-bold block">Assigned Reps</span>
                  <span className="text-xl font-black text-[#101010] tabular-nums">{summary?.employeeCount ?? emps.length}</span>
                </div>
              </div>

              {/* Performance Key Index */}
              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] text-center">
                <div>
                  <span className="text-[10px] font-bold text-[#666666] uppercase block">Avg Score</span>
                  <span className="text-lg font-black text-[#101010] tabular-nums">
                    {summary?.avgScore ?? 0} <span className="text-xs text-[#598327]">/ 100</span>
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#666666] uppercase block">Conversion Rate</span>
                  <span className="text-lg font-black text-emerald-700 tabular-nums">
                    {summary?.conversionRate ?? summary?.avgConversionRate ?? 0}%
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#666666] uppercase block">Total Rewards</span>
                  <span className="text-lg font-black text-[#436320] tabular-nums">
                    {currSymbol}{(summary?.totalRewards ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Targets vs Actual Averages */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#666666]">
                  <span>Metric Performance Breakdown</span>
                  <span>Avg Actual / Target (Weight)</span>
                </div>

                {/* Reachout */}
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9] flex items-center justify-between">
                  <span className="font-bold text-[#101010]">1. Total Reachouts</span>
                  <div className="text-right tabular-nums">
                    <span className="font-black text-[#101010]">{summary?.avgReachout ?? 0}</span>
                    <span className="text-[#666666]"> / {config.reachoutBenchmark || 200} (Weight: 0%)</span>
                  </div>
                </div>

                {/* Conversion Rate */}
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9] flex items-center justify-between">
                  <span className="font-bold text-[#101010]">2. Conversion Rate</span>
                  <div className="text-right tabular-nums">
                    <span className="font-black text-[#436320]">{summary?.conversionRate ?? 0}%</span>
                    <span className="text-[#666666]"> / {config.conversionTarget || 10}% (Weight: {config.conversionWeight ?? 50}%)</span>
                  </div>
                </div>

                {/* Follow-ups */}
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9] flex items-center justify-between">
                  <span className="font-bold text-[#101010]">3. Follow-ups Done</span>
                  <div className="text-right tabular-nums">
                    <span className="font-black text-[#101010]">{summary?.avgFollowups ?? 0}</span>
                    <span className="text-[#666666]"> / {config.followupTarget || 100} (Weight: {config.followupWeight ?? 20}%)</span>
                  </div>
                </div>

                {/* Order Value */}
                <div className="p-3 rounded-xl bg-white border border-[#e2ebd9] flex items-center justify-between">
                  <span className="font-bold text-[#101010]">4. Avg Order Value</span>
                  <div className="text-right tabular-nums">
                    <span className="font-black text-[#101010]">{currSymbol}{(summary?.avgOrderValue ?? 0).toLocaleString()}</span>
                    <span className="text-[#666666]"> / {currSymbol}{(config.orderValueTarget || 100000).toLocaleString()} (Weight: {config.orderValueWeight ?? 30}%)</span>
                  </div>
                </div>
              </div>

              {/* Roster & Quick Link */}
              <div className="pt-2 border-t border-[#e2ebd9] flex items-center justify-between">
                <div className="flex items-center -space-x-2">
                  {emps.map((e) => (
                    <img
                      key={e.id}
                      src={e.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                      alt={e.name}
                      title={e.name}
                      onClick={() => setSelectedEmployeeForDetail(e)}
                      className="w-7 h-7 rounded-full object-cover ring-2 ring-white cursor-pointer hover:scale-110 transition-transform"
                    />
                  ))}
                </div>

                <button
                  onClick={() => {
                    setSelectedProfile(code);
                    setSalesActiveTab('sales-leaderboard');
                  }}
                  className="text-xs font-bold text-[#436320] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>Filter Leaderboard</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
