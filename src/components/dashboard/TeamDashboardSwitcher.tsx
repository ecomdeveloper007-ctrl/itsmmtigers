import React from 'react';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  Code2,
  Share2,
  Sparkles,
  Layers,
  Award,
  Briefcase,
} from 'lucide-react';

const TEAM_COLOR_CLASSES: Record<
  string,
  { activeBtn: string; pill: string; barDot: string; winnerText: string; awardIcon: string }
> = {
  blue: {
    activeBtn: 'bg-blue-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-blue-50 text-blue-700',
    barDot: 'bg-blue-600',
    winnerText: 'text-blue-800',
    awardIcon: 'text-blue-600',
  },
  purple: {
    activeBtn: 'bg-purple-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-purple-50 text-purple-700',
    barDot: 'bg-purple-600',
    winnerText: 'text-purple-800',
    awardIcon: 'text-purple-600',
  },
  emerald: {
    activeBtn: 'bg-emerald-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-emerald-50 text-emerald-700',
    barDot: 'bg-emerald-600',
    winnerText: 'text-emerald-800',
    awardIcon: 'text-emerald-600',
  },
  amber: {
    activeBtn: 'bg-amber-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-amber-50 text-amber-800',
    barDot: 'bg-amber-500',
    winnerText: 'text-amber-800',
    awardIcon: 'text-amber-600',
  },
  cyan: {
    activeBtn: 'bg-cyan-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-cyan-50 text-cyan-800',
    barDot: 'bg-cyan-600',
    winnerText: 'text-cyan-800',
    awardIcon: 'text-cyan-600',
  },
  rose: {
    activeBtn: 'bg-rose-600 text-white shadow-sm scale-[1.02]',
    pill: 'bg-rose-50 text-rose-800',
    barDot: 'bg-rose-600',
    winnerText: 'text-rose-800',
    awardIcon: 'text-rose-600',
  },
};

export const TeamDashboardSwitcher: React.FC = () => {
  const {
    selectedTeam,
    setSelectedTeam,
    teams,
    teamLeaderboards,
    settings,
    selectedPeriodType,
  } = useApp();
  const { filterLeaderboardTeams, canViewAllTeamLeaderboards } = usePermissions();

  const sym = settings.currencySymbol || '$';
  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const selectedTeamObj = activeTeams.find(
    (t) =>
      t.id.toLowerCase() === selectedTeam.toLowerCase() ||
      t.code.toLowerCase() === selectedTeam.toLowerCase()
  );

  const getTeamIcon = (teamId: string) => {
    if (teamId === 'it') return Code2;
    if (teamId === 'smm') return Share2;
    return Briefcase;
  };

  const showSwitcher = canViewAllTeamLeaderboards || activeTeams.length > 1;

  return (
    <div className="bg-white border border-[#e2ebd9] rounded-3xl p-4 sm:p-5 shadow-sm">
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        {/* Title / Label */}
        <div className="flex items-center gap-3 px-1">
          <div className="p-2.5 rounded-2xl bg-[#8cc540] text-[#101010] font-black shadow-sm flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#436320]">
              <span>Team-Wise Dashboard</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#598327]">
                {selectedPeriodType} View
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#598327]">
                {showSwitcher ? 'Division Filter' : 'Assigned Team Scope'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-[#101010]">
              {selectedTeamObj
                ? `${selectedTeamObj.name} Performance Dashboard`
                : canViewAllTeamLeaderboards
                ? 'All Teams Consolidated Dashboard'
                : activeTeams[0]
                ? `${activeTeams[0].name} Performance Dashboard`
                : 'No Team Leaderboard Assigned'}
            </h3>
          </div>
        </div>

        {/* Team Selector Navigation Controls */}
        {showSwitcher ? (
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#f5f5f5] rounded-2xl border border-[#e2ebd9]">
            {canViewAllTeamLeaderboards && (
              <button
                type="button"
                onClick={() => setSelectedTeam('all')}
                className={`px-3 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedTeam === 'all'
                    ? 'bg-[#101010] text-white shadow-sm'
                    : 'text-[#555555] hover:text-[#101010] hover:bg-white'
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#8cc540]" />
                <span>All Teams</span>
              </button>
            )}

            {activeTeams.map((team) => {
              const tid = team.id.toLowerCase();
              const isSelected =
                selectedTeam.toLowerCase() === tid ||
                selectedTeam.toLowerCase() === team.code.toLowerCase();
              const palette =
                TEAM_COLOR_CLASSES[team.color || (tid === 'smm' ? 'purple' : tid === 'it' ? 'blue' : 'emerald')] ||
                TEAM_COLOR_CLASSES.emerald;
              const TeamIcon = getTeamIcon(tid);
              const tBoard = teamLeaderboards[tid];
              const memberCount = tBoard?.teamStats?.totalMembers ?? 0;

              return (
                <button
                  type="button"
                  key={team.id}
                  onClick={() => setSelectedTeam(tid)}
                  className={`px-3 py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? palette.activeBtn
                      : 'text-[#555555] hover:text-[#101010] hover:bg-white'
                  }`}
                >
                  <TeamIcon className="w-4 h-4" />
                  <span>{team.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${
                      isSelected ? 'bg-white/20 text-white' : palette.pill
                    }`}
                  >
                    {memberCount}
                  </span>
                </button>
              );
            })}
          </div>
        ) : activeTeams[0] ? (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#f3f8ef] border border-[#8cc540]/40 text-xs font-black text-[#436320]">
            <span>{activeTeams[0].name} Leaderboard Only</span>
          </div>
        ) : null}
      </div>

      {/* Division Snapshot Summary Strip */}
      {activeTeams.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3 mt-3 border-t border-[#e2ebd9]">
          {activeTeams.map((team) => {
            const tid = team.id.toLowerCase();
            const tBoard = teamLeaderboards[tid];
            const tStats = tBoard?.teamStats;
            const tWinner = tBoard?.winner;
            const palette =
              TEAM_COLOR_CLASSES[team.color || (tid === 'smm' ? 'purple' : tid === 'it' ? 'blue' : 'emerald')] ||
              TEAM_COLOR_CLASSES.emerald;

            return (
              <React.Fragment key={team.id}>
                <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${palette.barDot}`} />
                  <div className="text-xs min-w-0">
                    <span className="text-[#666666] text-[10px] uppercase font-bold block truncate">
                      {team.name} Output
                    </span>
                    <span className="font-bold text-[#101010] tabular-nums">
                      {sym}
                      {(tStats?.totalRevenue ?? 0).toLocaleString()} · {tStats?.totalProjects ?? 0} Projects
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#f8faf6] border border-[#e2ebd9]">
                  <Award className={`w-4 h-4 shrink-0 ${palette.awardIcon}`} />
                  <div className="text-xs min-w-0">
                    <span className="text-[#666666] text-[10px] uppercase font-bold block truncate">
                      {team.code} Top Performer
                    </span>
                    {tWinner ? (
                      <span className={`font-bold truncate block max-w-[170px] tabular-nums ${palette.winnerText}`}>
                        {tWinner.userName} ({tWinner.finalScoreDisplay})
                      </span>
                    ) : (
                      <span className="font-semibold text-[#777777] block">No winner yet</span>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
