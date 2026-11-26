import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  DollarSign,
  TrendingDown,
  Layers,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ALL_PROFILES } from '../../types';

const TEAM_SECTION_STYLES: Record<
  string,
  {
    badgeBox: string;
    cardHover: string;
    codePill: string;
    barColor: string;
    filterBtn: string;
  }
> = {
  blue: {
    badgeBox: 'bg-blue-50 text-blue-700 border-blue-200',
    cardHover: 'hover:border-blue-300',
    codePill: 'bg-blue-100 text-blue-800 border-blue-300',
    barColor: 'bg-blue-600',
    filterBtn: 'bg-blue-600 text-white shadow-sm',
  },
  purple: {
    badgeBox: 'bg-purple-50 text-purple-700 border-purple-200',
    cardHover: 'hover:border-purple-300',
    codePill: 'bg-purple-100 text-purple-800 border-purple-300',
    barColor: 'bg-purple-600',
    filterBtn: 'bg-purple-600 text-white shadow-sm',
  },
  emerald: {
    badgeBox: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    cardHover: 'hover:border-emerald-300',
    codePill: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    barColor: 'bg-emerald-600',
    filterBtn: 'bg-emerald-600 text-white shadow-sm',
  },
  amber: {
    badgeBox: 'bg-amber-50 text-amber-700 border-amber-200',
    cardHover: 'hover:border-amber-300',
    codePill: 'bg-amber-100 text-amber-800 border-amber-300',
    barColor: 'bg-amber-500',
    filterBtn: 'bg-amber-600 text-white shadow-sm',
  },
  cyan: {
    badgeBox: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    cardHover: 'hover:border-cyan-300',
    codePill: 'bg-cyan-100 text-cyan-800 border-cyan-300',
    barColor: 'bg-cyan-600',
    filterBtn: 'bg-cyan-600 text-white shadow-sm',
  },
  rose: {
    badgeBox: 'bg-rose-50 text-rose-700 border-rose-200',
    cardHover: 'hover:border-rose-300',
    codePill: 'bg-rose-100 text-rose-800 border-rose-300',
    barColor: 'bg-rose-600',
    filterBtn: 'bg-rose-600 text-white shadow-sm',
  },
};

export const ProfileRevenueAnalysisCard: React.FC = () => {
  const { leaderboardData, settings, selectedTeam, teams, profiles } = useApp();
  const {
    filterLeaderboardTeams,
    canViewTeamLeaderboard,
    canViewAllTeamLeaderboards,
  } = usePermissions();
  const { revenueSummary, month, year, rankings } = leaderboardData;

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [showMemberDetails, setShowMemberDetails] = useState<boolean>(false);

  const sym = settings.currencySymbol || '$';

  if (!revenueSummary) {
    return null;
  }

  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const activeProfiles = profiles.filter(
    (p) =>
      p.isActive !== false &&
      activeTeams.some(
        (t) =>
          t.id.toLowerCase() === p.teamId.toLowerCase() ||
          t.code.toLowerCase() === p.teamId.toLowerCase()
      )
  );
  const dynamicGroups = revenueSummary.dynamicTeams || [
    ...(revenueSummary.itTeam ? [revenueSummary.itTeam] : []),
    ...(revenueSummary.smmTeam ? [revenueSummary.smmTeam] : []),
  ];

  // Active revenue context based on filter or selected team
  const effectiveDefaultFilter = canViewAllTeamLeaderboards
    ? activeFilter.toLowerCase()
    : activeFilter !== 'all' &&
      activeTeams.some(
        (t) =>
          t.id.toLowerCase() === activeFilter.toLowerCase() ||
          t.code.toLowerCase() === activeFilter.toLowerCase()
      )
    ? activeFilter.toLowerCase()
    : activeTeams[0]?.id.toLowerCase() || '__no_team__';

  const currentFilter = selectedTeam !== 'all' ? selectedTeam.toLowerCase() : effectiveDefaultFilter;

  const matchedTeamObj = activeTeams.find(
    (t) => t.id.toLowerCase() === currentFilter || t.code.toLowerCase() === currentFilter
  );

  const matchedGroup =
    currentFilter !== 'all'
      ? dynamicGroups.find(
          (g) =>
            g.team.toLowerCase() === currentFilter ||
            (matchedTeamObj && g.team.toLowerCase() === matchedTeamObj.code.toLowerCase())
        )
      : undefined;

  const displayGross =
    currentFilter === 'all' && canViewAllTeamLeaderboards
      ? revenueSummary.totalGrossRevenue ?? revenueSummary.grandTotal?.grossRevenue ?? 0
      : matchedGroup?.grossRevenue ?? 0;

  const displayFee =
    currentFilter === 'all' && canViewAllTeamLeaderboards
      ? revenueSummary.totalPlatformFee ?? revenueSummary.grandTotal?.platformFeeAmount ?? 0
      : matchedGroup?.platformFee ?? matchedGroup?.platformFeeAmount ?? 0;

  const displayNet =
    currentFilter === 'all' && canViewAllTeamLeaderboards
      ? revenueSummary.totalNetRevenue ?? revenueSummary.grandTotal?.finalNetRevenue ?? 0
      : matchedGroup?.netRevenue ?? matchedGroup?.finalNetRevenue ?? 0;

  const displayTitle =
    currentFilter === 'all'
      ? `Overall Organization (${activeTeams.map((t) => t.code).join(' + ')})`
      : matchedTeamObj?.name || matchedGroup?.teamName || currentFilter.toUpperCase();

  const visibleGroups = dynamicGroups
    .filter((group) => {
      if (!canViewTeamLeaderboard(group.team)) return false;
      const teamDef = activeTeams.find(
        (t) => t.code.toLowerCase() === group.team.toLowerCase() || t.id.toLowerCase() === group.team.toLowerCase()
      );
      if (!teamDef) return false;
      if (currentFilter === 'all') return true;
      return (
        group.team.toLowerCase() === currentFilter ||
        (matchedTeamObj && group.team.toLowerCase() === matchedTeamObj.code.toLowerCase())
      );
    })
    .map((group) => ({
      ...group,
      profiles: group.profiles || [],
    }));

  // Collect all unique profile codes for Member Breakdown toggle
  const allProfileCodes = Array.from(
    new Set([
      ...activeProfiles.map((p) => p.code.toUpperCase()),
      ...(rankings || []).map((m) => (m.profileCode || '').toUpperCase()).filter(Boolean),
    ])
  );

  return (
    <div
      id="profile-wise-revenue-section"
      className="rounded-3xl bg-white border border-[#e2ebd9] p-6 sm:p-8 shadow-xl space-y-6 relative overflow-hidden"
    >
      {/* Header Bar */}
      <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[#e2ebd9] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-black text-[#436320] uppercase tracking-wider mb-1.5">
            <Layers className="w-3.5 h-3.5 text-[#598327]" />
            <span>Profile-Wise Revenue &amp; Month-End Audit</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
            Month-End Final Revenue (-20% Platform Fee)
          </h2>
          <p className="text-xs text-[#666666] mt-0.5">
            Profile breakdown across active divisions with automated 20% platform charge deduction for {month} {year}
          </p>
        </div>

        {/* Filter Switcher */}
        {selectedTeam === 'all' && (canViewAllTeamLeaderboards || activeTeams.length > 1) && (
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#f5f5f5] border border-[#e2ebd9]">
            {canViewAllTeamLeaderboards && (
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  activeFilter === 'all'
                    ? 'bg-white text-[#101010] shadow-sm border border-[#e2ebd9]'
                    : 'text-[#666666] hover:text-[#101010]'
                }`}
              >
                Overall All Teams
              </button>
            )}
            {activeTeams.map((team) => {
              const tid = team.id.toLowerCase();
              const isSelected = currentFilter === tid;
              const paletteKey = team.color || (tid === 'smm' ? 'purple' : tid === 'it' ? 'blue' : 'emerald');
              const style = TEAM_SECTION_STYLES[paletteKey] || TEAM_SECTION_STYLES.emerald;
              return (
                <button
                  type="button"
                  key={team.id}
                  onClick={() => setActiveFilter(tid)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? tid === 'it'
                        ? 'bg-[#8cc540] text-[#101010] shadow-sm'
                        : style.filterBtn
                      : 'text-[#666666] hover:text-[#101010]'
                  }`}
                >
                  {team.name} Profiles
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Top 3 Executive Revenue Metric Blocks */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 relative z-10">
        {/* Gross Revenue */}
        <div className="p-5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-1.5">
          <div className="flex items-center justify-between text-xs font-black text-[#555555] uppercase tracking-wider">
            <span>Gross Revenue ({displayTitle})</span>
            <DollarSign className="w-4 h-4 text-[#598327]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#101010] tracking-tight tabular-nums">
            {sym}
            {displayGross.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#666666] font-medium">
            Aggregate client contracts &amp; project revenue before fee deduction
          </p>
        </div>

        {/* Platform Charge (-20%) */}
        <div className="p-5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-black text-rose-800 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <TrendingDown className="w-4 h-4 text-rose-600" />
              Platform Charge (-20%)
            </span>
            <span className="text-[10px] font-black text-rose-900">Fixed 20% Fee</span>
          </div>
          <p className="text-2xl sm:text-3xl font-black text-rose-600 tracking-tight tabular-nums">
            -{sym}
            {displayFee.toLocaleString()}
          </p>
          <p className="text-[11px] text-rose-700/80 font-medium">
            20% operational and platform infrastructure charge automatically deducted
          </p>
        </div>

        {/* Final Month-End Net Revenue */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-[#8cc540]/20 via-[#8cc540]/10 to-white border-2 border-[#8cc540] space-y-1.5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-black text-[#436320] uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <Sparkles className="w-4 h-4 text-[#598327]" />
              Month-End Final Revenue (Net)
            </span>
            <span className="text-[10px] font-black text-[#436320]">Take-Home / Net</span>
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#101010] tracking-tight tabular-nums">
            {sym}
            {displayNet.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#436320] font-bold">
            Final settlement revenue = Gross - 20% Platform Fee
          </p>
        </div>
      </div>

      {/* Team-by-Team Profile Cards */}
      {visibleGroups.map((group) => {
        const teamDef = activeTeams.find(
          (t) => t.code.toLowerCase() === group.team.toLowerCase() || t.id.toLowerCase() === group.team.toLowerCase()
        );
        const tid = teamDef?.id.toLowerCase() || group.team.toLowerCase();
        const paletteKey = teamDef?.color || (tid === 'smm' ? 'purple' : tid === 'it' ? 'blue' : 'emerald');
        const style = TEAM_SECTION_STYLES[paletteKey] || TEAM_SECTION_STYLES.emerald;
        const groupGross = group.grossRevenue ?? 0;
        const groupFee = group.platformFee ?? group.platformFeeAmount ?? 0;
        const groupNet = group.netRevenue ?? group.finalNetRevenue ?? 0;
        const groupMembers = group.activeMembers ?? group.memberCount ?? 0;
        const groupProjects = group.totalProjects ?? group.projectCount ?? 0;
        const groupProfiles = group.profiles || [];
        const profileCodesLabel = groupProfiles.map((p) => p.profileCode).join(', ');

        return (
          <div key={group.team} className="space-y-3 pt-2 relative z-10">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center flex-wrap gap-2">
                <span className={`px-2 py-1 rounded-lg border font-black text-xs ${style.badgeBox}`}>
                  {group.team}
                </span>
                <h3 className="text-base font-black text-[#101010] uppercase tracking-wide">
                  {teamDef?.name || group.teamName} Profiles{profileCodesLabel ? ` (${profileCodesLabel})` : ''}
                </h3>
                <span className="text-xs text-[#666666] font-medium tabular-nums">
                  Subtotal Gross: {sym}
                  {groupGross.toLocaleString()} · Fee (-20%): -{sym}
                  {groupFee.toLocaleString()} · Final Net:{' '}
                  <strong className="text-[#436320] font-black">
                    {sym}
                    {groupNet.toLocaleString()}
                  </strong>
                </span>
              </div>
              <span className="text-xs font-mono font-bold text-[#555555] tabular-nums">
                {groupMembers} Members · {groupProjects} Projects
              </span>
            </div>

            {groupProfiles.length === 0 ? (
              <div className="p-5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] text-xs text-[#666666]">
                No profiles configured for {teamDef?.name || group.teamName} yet.
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 ${
                  groupProfiles.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'
                } gap-4`}
              >
                {groupProfiles.map((item) => {
                  const code = item.profileCode;
                  const profConfig = activeProfiles.find((p) => p.code.toUpperCase() === code.toUpperCase());
                  const legacyMeta = ALL_PROFILES[code];
                  const itemGross = item.grossRevenue ?? 0;
                  const itemFee = item.platformFee ?? item.platformFeeAmount ?? 0;
                  const itemNet = item.netRevenue ?? item.finalNetRevenue ?? 0;
                  const share = groupGross > 0 ? (itemGross / groupGross) * 100 : 0;

                  return (
                    <div
                      key={code}
                      className={`p-5 rounded-2xl bg-white border border-[#e2ebd9] ${style.cardHover} hover:shadow-md transition-all space-y-3`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md text-xs font-black border uppercase ${style.codePill}`}>
                              {code} Profile
                            </span>
                            <span className="text-xs font-bold text-[#101010]">
                              {profConfig?.name || legacyMeta?.title || `${code} Profile`}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#666666] mt-1 font-medium leading-snug">
                            {profConfig?.description || legacyMeta?.description || ''}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1 pt-1 border-t border-[#e2ebd9] tabular-nums">
                        <div className="flex justify-between text-xs">
                          <span className="text-[#666666]">Gross Revenue:</span>
                          <span className="font-black text-[#101010]">
                            {sym}
                            {itemGross.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs text-rose-600">
                          <span>Platform Fee (-20%):</span>
                          <span className="font-bold">
                            -{sym}
                            {itemFee.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between text-sm pt-1 border-t border-dashed border-[#e2ebd9]">
                          <span className="font-black text-[#436320]">Month-End Net:</span>
                          <span className="font-black text-[#436320] text-base">
                            {sym}
                            {itemNet.toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="pt-1 flex items-center justify-between text-[11px] text-[#777777] font-medium tabular-nums">
                        <span>{item.memberCount ?? 0} Team Members</span>
                        <span>{item.projectCount ?? 0} Projects Closed</span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-bold text-[#666666] tabular-nums">
                          <span>{group.team} Share</span>
                          <span>{share.toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#f0f0f0] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${style.barColor} rounded-full`}
                            style={{ width: `${Math.min(share, 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {/* Toggle Details of Members in Each Profile */}
      <div className="pt-2 border-t border-[#e2ebd9] flex items-center justify-between">
        <button
          type="button"
          onClick={() => setShowMemberDetails(!showMemberDetails)}
          className="text-xs font-bold text-[#436320] hover:text-[#2d4315] flex items-center gap-1.5 cursor-pointer"
        >
          {showMemberDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          <span>{showMemberDetails ? 'Hide Profile Member Breakdown' : 'Show Members Assigned to Each Profile'}</span>
        </button>

        <span className="text-[11px] font-mono text-[#888888]">
          Automated -20% Platform Fee Calculation Active
        </span>
      </div>

      {showMemberDetails && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {allProfileCodes.map((pCode) => {
            const profileMembers = (rankings || []).filter(
              (m) => (m.profileCode || '').toUpperCase() === pCode
            );
            const profConfig = activeProfiles.find((p) => p.code.toUpperCase() === pCode);
            const legacyMeta = ALL_PROFILES[pCode];
            const teamLabel = profConfig?.teamName || legacyMeta?.team || 'Team';
            const titleLabel = profConfig?.name || legacyMeta?.title || `${pCode} Profile`;

            return (
              <div
                key={pCode}
                className="p-3.5 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-[#101010] flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#8cc540]/30 text-[#436320] text-[10px] font-black uppercase">
                      {pCode}
                    </span>
                    <span>
                      {teamLabel} · {titleLabel}
                    </span>
                  </span>
                  <span className="text-[10px] font-bold text-[#666666] tabular-nums">
                    {profileMembers.length} member(s)
                  </span>
                </div>

                {profileMembers.length === 0 ? (
                  <p className="text-[11px] text-[#888888] italic">No members assigned yet</p>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {profileMembers.map((m) => {
                      const net = Math.round((m.revenueGenerated ?? 0) * 0.8);
                      return (
                        <div
                          key={m.userId}
                          className="flex items-center justify-between text-[11px] py-1 border-b border-[#e4ece0] last:border-0"
                        >
                          <span className="font-bold text-[#101010]">{m.userName}</span>
                          <div className="text-right tabular-nums">
                            <span className="text-[#436320] font-black">
                              {sym}
                              {net.toLocaleString()} net
                            </span>
                            <span className="text-[10px] text-[#888888] block">
                              Gross: {sym}
                              {(m.revenueGenerated ?? 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
