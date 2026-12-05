import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Briefcase,
  Layers,
} from 'lucide-react';
import { getEffectiveKPITarget } from '../../services/calculationService';

export const PerformanceCharts: React.FC = () => {
  const {
    leaderboardData,
    settings,
    kpis,
    selectedTeam,
    selectedMonth,
    selectedYear,
    selectedPeriodId,
    selectedPeriodType,
    selectedDate,
  } = useApp();
  const { rankings } = leaderboardData;

  const [activeChart, setActiveChart] = useState<'revenue' | 'score' | 'projects' | 'achievement'>('revenue');

  const sym = settings.currencySymbol || '$';

  const activeRankings = rankings.filter(
    (r) => (r.entriesSubmitted ?? r.weeksSubmitted ?? 0) > 0 || (r.revenueGenerated ?? 0) > 0 || (r.projectClosed ?? 0) > 0
  );

  const hasSubmissions = activeRankings.length > 0;

  if (activeRankings.length === 0 || !hasSubmissions) {
    return (
      <div className="bg-white border border-[#e2ebd9] rounded-3xl p-8 text-center text-[#666666]">
        <BarChart3 className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#8cc540]" />
        <p className="text-sm font-bold text-[#101010]">No performance data available yet.</p>
        <p className="text-xs text-[#888888] mt-1">
          Comparative analytics and charts will appear once performance records are submitted for this period.
        </p>
      </div>
    );
  }

  const revenueKpi = kpis.find((k) => k.key === 'revenueGenerated' || k.id === 'kpi_revenue');
  const projectsKpi = kpis.find((k) => k.key === 'projectClosed' || k.id === 'kpi_projects');

  const targetContext = {
    month: selectedMonth,
    year: selectedYear,
    periodId: selectedPeriodType === 'weekly' && selectedPeriodId !== 'all' ? selectedPeriodId : 'all',
    periodType: (
      selectedPeriodType === 'daily'
        ? selectedDate && selectedDate !== 'all'
          ? 'daily'
          : 'monthly'
        : selectedPeriodType === 'monthly'
        ? 'monthly'
        : selectedPeriodId !== 'all'
        ? 'weekly'
        : 'monthly'
    ) as 'daily' | 'weekly' | 'monthly',
    entryDate: selectedPeriodType === 'daily' && selectedDate !== 'all' ? selectedDate : undefined,
    team: selectedTeam !== 'all' ? selectedTeam : undefined,
    teamId: selectedTeam !== 'all' ? selectedTeam : undefined,
  };

  const revenueTarget = revenueKpi ? getEffectiveKPITarget(revenueKpi, targetContext) : 10000;
  const projectsTarget = projectsKpi ? getEffectiveKPITarget(projectsKpi, targetContext) : 25;

  // Max calculations for scaling
  const maxRevenue = Math.max(...activeRankings.map((r) => r.revenueGenerated), revenueTarget || 1);
  const maxProjects = Math.max(...activeRankings.map((r) => r.projectClosed), projectsTarget || 1);
  const maxScore = 100;

  return (
    <div className="bg-white border border-[#e2ebd9] rounded-3xl p-5 sm:p-6 shadow-sm space-y-6">
      {/* Chart Switcher Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[#e2ebd9] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#f3f8ef] text-[#598327] border border-[#8cc540]/30">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-[#101010]">Performance Analytics &amp; Insights</h3>
            <p className="text-xs text-[#666666] font-medium capitalize">
              Comparative {selectedPeriodType} visualization across team members
            </p>
          </div>
        </div>

        {/* Chart View Toggle Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-[#f5f5f5] rounded-xl border border-[#e2ebd9] overflow-x-auto w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveChart('revenue')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
              activeChart === 'revenue'
                ? 'bg-[#8cc540] text-[#101010] shadow-sm font-black'
                : 'text-[#666666] hover:text-[#101010]'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" /> Revenue Comparison
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('score')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
              activeChart === 'score'
                ? 'bg-[#8cc540] text-[#101010] shadow-sm font-black'
                : 'text-[#666666] hover:text-[#101010]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Final Scores
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('projects')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
              activeChart === 'projects'
                ? 'bg-[#8cc540] text-[#101010] shadow-sm font-black'
                : 'text-[#666666] hover:text-[#101010]'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" /> Projects Closed
          </button>
          <button
            type="button"
            onClick={() => setActiveChart('achievement')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 ${
              activeChart === 'achievement'
                ? 'bg-[#8cc540] text-[#101010] shadow-sm font-black'
                : 'text-[#666666] hover:text-[#101010]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> KPI Breakdown
          </button>
        </div>
      </div>

      {/* Chart 1: Revenue Generated */}
      {activeChart === 'revenue' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[#666666] font-medium tabular-nums">
            <span>Team Member</span>
            <span>
              Target Benchmark: {sym}
              {revenueTarget.toLocaleString()}
            </span>
          </div>

          <div className="space-y-3.5">
            {activeRankings.map((member) => {
              const rev = member.revenueGenerated ?? 0;
              const memberTarget = member.breakdown?.['kpi_revenue']?.target ?? revenueTarget;
              const pct = Math.min((rev / (maxRevenue || 1)) * 100, 100);
              const targetPct = ((memberTarget || 0) / (maxRevenue || 1)) * 100;
              const achievePct = member.breakdown?.['kpi_revenue']?.achievementPercentage ?? 0;
              return (
                <div key={member.userId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#101010]">{member.userName}</span>
                      <span className="text-[10px] text-[#666666]">
                        ({achievePct.toFixed(1)}% achieved)
                      </span>
                    </div>
                    <span className="font-black text-[#3d591d]">
                      {sym}
                      {rev.toLocaleString()}
                    </span>
                  </div>

                  <div className="relative w-full h-4 bg-[#f5f5f5] rounded-full overflow-hidden p-0.5 border border-[#e2ebd9]">
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-amber-500 z-10"
                      style={{ left: `${Math.min(targetPct, 100)}%` }}
                      title={`Target: ${sym}${memberTarget.toLocaleString()}`}
                    />
                    <div
                      className="h-full bg-[#8cc540] rounded-full transition-all duration-700"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chart 2: Final Scores */}
      {activeChart === 'score' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[#666666] font-medium tabular-nums">
            <span>Leaderboard Score Rating (Max 100)</span>
            <span>Excellence Threshold: {settings.excellenceThreshold || 90}+</span>
          </div>

          <div className="space-y-3.5">
            {activeRankings.map((member) => {
              const scorePct = Math.min((member.finalScore / maxScore) * 100, 100);
              return (
                <div key={member.userId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-[#888888] w-5">#{member.rank}</span>
                      <span className="font-bold text-[#101010]">{member.userName}</span>
                      <span className="text-[10px] text-[#436320] font-bold">
                        · {member.performanceBand}
                      </span>
                      {(member.totalPenalty ?? 0) > 0 && (
                        <span className="text-[10px] font-semibold text-rose-700">
                          (Pos {member.positiveScoreDisplay} · -{member.totalPenalty.toFixed(2)} pen)
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="font-black text-[#101010] text-sm">
                        {member.finalScoreDisplay}
                      </span>
                      <span className="text-[10px] text-[#888888] font-bold">/ 100</span>
                    </div>
                  </div>

                  <div className="w-full h-4 bg-[#f5f5f5] rounded-full overflow-hidden p-0.5 border border-[#e2ebd9]">
                    <div
                      className="h-full bg-[#8cc540] rounded-full transition-all duration-700"
                      style={{ width: `${scorePct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chart 3: Projects Closed */}
      {activeChart === 'projects' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[#666666] font-medium tabular-nums">
            <span>Projects Closed Comparison</span>
            <span>Target Benchmark: {projectsTarget} Projects</span>
          </div>

          <div className="space-y-3.5">
            {activeRankings.map((member) => {
              const memberProjTarget = member.breakdown?.['kpi_projects']?.target ?? projectsTarget;
              const projPct = Math.min((member.projectClosed / (maxProjects || 1)) * 100, 100);
              return (
                <div key={member.userId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-bold text-[#101010]">{member.userName}</span>
                    <span className="font-black text-[#598327]">
                      {member.projectClosed} / {memberProjTarget} Projects
                    </span>
                  </div>

                  <div className="w-full h-4 bg-[#f5f5f5] rounded-full overflow-hidden p-0.5 border border-[#e2ebd9]">
                    <div
                      className="h-full bg-[#8cc540] rounded-full transition-all duration-700"
                      style={{ width: `${projPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chart 4: KPI Breakdown & Distribution */}
      {activeChart === 'achievement' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeRankings.slice(0, 6).map((member) => (
            <div
              key={member.userId}
              className="p-4 rounded-2xl bg-white border border-[#e2ebd9] space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-[#e2ebd9] pb-2">
                <div>
                  <h4 className="font-bold text-[#101010] text-xs">{member.userName}</h4>
                  <p className="text-[10px] text-[#666666] tabular-nums">
                    Rank #{member.rank} · Score {member.finalScoreDisplay}
                  </p>
                </div>
                <span className="text-xs font-black text-[#436320] tabular-nums">
                  {member.achievementPercentage.toFixed(0)}% Avg
                </span>
              </div>

              <div className="space-y-2">
                {(Object.values(member.breakdown) as {
                  kpiId: string;
                  kpiName: string;
                  achievementPercentage: number;
                  score: number;
                }[]).map((kpi) => (
                  <div key={kpi.kpiId} className="space-y-1">
                    <div className="flex justify-between text-[10px] tabular-nums">
                      <span className="text-[#666666] font-medium">{kpi.kpiName}</span>
                      <span className="font-bold text-[#101010]">
                        {kpi.achievementPercentage.toFixed(0)}% ({kpi.score.toFixed(2)})
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#f5f5f5] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#8cc540] rounded-full"
                        style={{ width: `${Math.min(kpi.achievementPercentage, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
