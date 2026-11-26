import React from 'react';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import {
  Code2,
  Share2,
  Trophy,
  ArrowRight,
  Zap,
  Briefcase,
} from 'lucide-react';

const TEAM_CARD_STYLES: Record<
  string,
  {
    border: string;
    divider: string;
    iconBox: string;
    pill: string;
    revText: string;
    champBox: string;
    champLabel: string;
    viewBtn: string;
    barColor: string;
    openBtn: string;
  }
> = {
  blue: {
    border: 'border-blue-200',
    divider: 'border-blue-100',
    iconBox: 'bg-blue-50 text-blue-700 border-blue-200',
    pill: 'bg-blue-50 text-blue-700 border-blue-200',
    revText: 'text-blue-700',
    champBox: 'bg-blue-50 border-blue-200',
    champLabel: 'text-blue-800',
    viewBtn: 'text-blue-700 hover:text-blue-800',
    barColor: 'bg-blue-500',
    openBtn: 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200',
  },
  purple: {
    border: 'border-purple-200',
    divider: 'border-purple-100',
    iconBox: 'bg-purple-50 text-purple-700 border-purple-200',
    pill: 'bg-purple-50 text-purple-700 border-purple-200',
    revText: 'text-purple-700',
    champBox: 'bg-purple-50 border-purple-200',
    champLabel: 'text-purple-800',
    viewBtn: 'text-purple-700 hover:text-purple-800',
    barColor: 'bg-purple-500',
    openBtn: 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200',
  },
  emerald: {
    border: 'border-emerald-200',
    divider: 'border-emerald-100',
    iconBox: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    revText: 'text-emerald-700',
    champBox: 'bg-emerald-50 border-emerald-200',
    champLabel: 'text-emerald-800',
    viewBtn: 'text-emerald-700 hover:text-emerald-800',
    barColor: 'bg-emerald-500',
    openBtn: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200',
  },
  amber: {
    border: 'border-amber-200',
    divider: 'border-amber-100',
    iconBox: 'bg-amber-50 text-amber-700 border-amber-200',
    pill: 'bg-amber-50 text-amber-800 border-amber-200',
    revText: 'text-amber-700',
    champBox: 'bg-amber-50 border-amber-200',
    champLabel: 'text-amber-800',
    viewBtn: 'text-amber-700 hover:text-amber-800',
    barColor: 'bg-amber-500',
    openBtn: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200',
  },
  cyan: {
    border: 'border-cyan-200',
    divider: 'border-cyan-100',
    iconBox: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    pill: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    revText: 'text-cyan-700',
    champBox: 'bg-cyan-50 border-cyan-200',
    champLabel: 'text-cyan-800',
    viewBtn: 'text-cyan-700 hover:text-cyan-800',
    barColor: 'bg-cyan-500',
    openBtn: 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border-cyan-200',
  },
  rose: {
    border: 'border-rose-200',
    divider: 'border-rose-100',
    iconBox: 'bg-rose-50 text-rose-700 border-rose-200',
    pill: 'bg-rose-50 text-rose-800 border-rose-200',
    revText: 'text-rose-700',
    champBox: 'bg-rose-50 border-rose-200',
    champLabel: 'text-rose-800',
    viewBtn: 'text-rose-700 hover:text-rose-800',
    barColor: 'bg-rose-500',
    openBtn: 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200',
  },
};

export const TeamComparisonCard: React.FC = () => {
  const { teams, teamLeaderboards, setSelectedTeam, settings } = useApp();
  const { filterLeaderboardTeams } = usePermissions();
  const sym = settings.currencySymbol || '$';

  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  if (activeTeams.length <= 1) return null;

  const teamRows = activeTeams.map((team) => {
    const tid = team.id.toLowerCase();
    const board = teamLeaderboards[tid];
    const stats = board?.teamStats || {
      totalMembers: 0,
      totalProjects: 0,
      totalRevenue: 0,
      totalUpsells: 0,
      avgClientRating: 0,
      totalFollowups: 0,
      totalRepeatClients: 0,
      avgTeamScore: 0,
    };
    const paletteKey = team.color || (tid === 'smm' ? 'purple' : tid === 'it' ? 'blue' : 'emerald');
    const style = TEAM_CARD_STYLES[paletteKey] || TEAM_CARD_STYLES.emerald;
    const Icon = tid === 'it' ? Code2 : tid === 'smm' ? Share2 : Briefcase;

    return { team, tid, board, stats, style, Icon };
  });

  const totalCombinedRevenue = teamRows.reduce((s, r) => s + (r.stats.totalRevenue ?? 0), 0);

  return (
    <div className="rounded-3xl bg-white border border-[#e2ebd9] p-6 sm:p-8 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[#e2ebd9] pb-5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#436320] uppercase tracking-wider">
            <Zap className="w-3.5 h-3.5 text-[#598327]" />
            <span>Division Comparison</span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black text-[#101010]">
            {teamRows.map((r) => r.team.name).join(' vs ')} Benchmark
          </h3>
          <p className="text-xs text-[#666666]">
            Side-by-side breakdown of productivity, revenue generation, and quality metrics across active teams
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {teamRows.map(({ team, tid, style, Icon }) => (
            <button
              type="button"
              key={team.id}
              onClick={() => setSelectedTeam(tid)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black border flex items-center gap-1.5 transition-all cursor-pointer shadow-xs whitespace-nowrap shrink-0 ${style.openBtn}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>Open {team.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Revenue Share Bar */}
      <div className="space-y-2 bg-[#f5f5f5] p-4 rounded-2xl border border-[#e2ebd9]">
        <div className="flex flex-wrap justify-between items-center gap-3 text-xs font-black">
          {teamRows.map(({ team, stats, style, Icon }) => {
            const rev = stats.totalRevenue ?? 0;
            const pct = totalCombinedRevenue > 0 ? Math.round((rev / totalCombinedRevenue) * 100) : 0;
            return (
              <div key={team.id} className={`flex items-center gap-1.5 tabular-nums ${style.revText}`}>
                <Icon className="w-4 h-4" />
                <span>
                  {team.name} Revenue: {sym}
                  {rev.toLocaleString()} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
        <div className="h-3.5 w-full bg-white rounded-full overflow-hidden flex p-0.5 border border-[#e2ebd9] gap-0.5">
          {totalCombinedRevenue > 0 ? (
            teamRows.map(({ team, stats, style }) => {
              const rev = stats.totalRevenue ?? 0;
              const pct = (rev / totalCombinedRevenue) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={team.id}
                  className={`h-full ${style.barColor} first:rounded-l-full last:rounded-r-full transition-all duration-700`}
                  style={{ width: `${pct}%` }}
                  title={`${team.name}: ${Math.round(pct)}%`}
                />
              );
            })
          ) : (
            <div className="h-full w-full bg-[#e4ece0] rounded-full" />
          )}
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className={`grid grid-cols-1 ${teamRows.length >= 2 ? 'md:grid-cols-2' : ''} gap-6`}>
        {teamRows.map(({ team, tid, board, stats, style, Icon }) => {
          const avgScore = stats.avgTeamScore ?? 0;
          return (
            <div
              key={team.id}
              className={`relative rounded-2xl bg-white border-2 ${style.border} p-5 space-y-4 shadow-sm`}
            >
              <div className={`flex items-center justify-between border-b ${style.divider} pb-3`}>
                <div className="flex items-center gap-2.5">
                  <div className={`p-2.5 rounded-xl border ${style.iconBox}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-black text-[#101010]">{team.name}</h4>
                    <p className="text-xs text-[#666666] tabular-nums">
                      {stats.totalMembers} Active Member{stats.totalMembers === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-black border tabular-nums ${style.pill}`}>
                  Avg: {avgScore.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#f5f5f5] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#888888] uppercase font-bold block">
                    Projects Delivered
                  </span>
                  <span className="text-lg font-black text-[#101010] tabular-nums">
                    {stats.totalProjects}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f5f5f5] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#888888] uppercase font-bold block">
                    Total Revenue
                  </span>
                  <span className={`text-lg font-black tabular-nums ${style.revText}`}>
                    {sym}
                    {(stats.totalRevenue ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f5f5f5] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#888888] uppercase font-bold block">
                    Total Upsells
                  </span>
                  <span className="text-lg font-black text-[#101010] tabular-nums">
                    {stats.totalUpsells}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f5f5f5] border border-[#e2ebd9]">
                  <span className="text-[10px] text-[#888888] uppercase font-bold block">
                    Avg Rating
                  </span>
                  <span className="text-lg font-black text-amber-600 tabular-nums">
                    {(stats.avgClientRating ?? 0).toFixed(2)} ★
                  </span>
                </div>
              </div>

              {board?.winner && (
                <div className={`flex items-center justify-between p-3 rounded-xl border ${style.champBox}`}>
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-500" />
                    <div>
                      <span className={`text-[10px] font-bold uppercase block ${style.champLabel}`}>
                        {team.code} Division Champion
                      </span>
                      <span className="text-xs font-black text-[#101010]">{board.winner.userName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTeam(tid)}
                    className={`text-xs font-bold flex items-center gap-1 cursor-pointer ${style.viewBtn}`}
                  >
                    View {team.code} Dashboard <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
