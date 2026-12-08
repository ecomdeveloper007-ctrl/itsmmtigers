import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { usePermissions } from '../../context/PermissionContext';
import confetti from 'canvas-confetti';
import { SalesWinnerSection } from './SalesWinnerSection';
import { getKPIsForUser } from '../../services/calculationService';
import { formatISODateShort, getEffectiveMonthDateRange, normalizePMEntryType } from '../../utils/monthUtils';
import { PMPeriodType } from '../../types';
import {
  Trophy,
  Crown,
  Sparkles,
  X,
  Printer,
  TrendingUp,
  DollarSign,
  Briefcase,
  Star,
  Users,
  Repeat,
  Award,
  Layers,
} from 'lucide-react';

export const WinnerModal: React.FC = () => {
  const {
    isWinnerModalOpen,
    closeWinnerModal,
    winnerModalModule,
    setWinnerModalModule,
    leaderboardData,
    teamLeaderboards,
    teams,
    periods,
    selectedMonth,
    selectedYear,
    selectedPeriodType,
    setSelectedPeriodType,
    selectedDate,
    selectedPeriodId,
    settings,
    kpis,
  } = useApp();
  const {
    filterLeaderboardTeams,
    canViewAllTeamLeaderboards,
    canAccessSection,
    hasPermission,
  } = usePermissions();

  const sym = settings.currencySymbol || '$';

  const activeTeams = filterLeaderboardTeams(teams.filter((t) => t.isActive !== false));
  const [activeWinnerDivision, setActiveWinnerDivision] = React.useState<string>(() =>
    canViewAllTeamLeaderboards ? 'active' : activeTeams[0]?.id.toLowerCase() || '__no_team__'
  );

  const selectedDivTeam = activeTeams.find(
    (t) =>
      t.id.toLowerCase() === activeWinnerDivision.toLowerCase() ||
      t.code.toLowerCase() === activeWinnerDivision.toLowerCase()
  );

  useEffect(() => {
    if (canViewAllTeamLeaderboards) {
      if (activeWinnerDivision !== 'active' && !selectedDivTeam) {
        setActiveWinnerDivision('active');
      }
      return;
    }
    const firstId = activeTeams[0]?.id.toLowerCase() || '__no_team__';
    if (activeWinnerDivision === 'active' || !selectedDivTeam) {
      if (activeWinnerDivision !== firstId) {
        setActiveWinnerDivision(firstId);
      }
    }
  }, [activeWinnerDivision, activeTeams, canViewAllTeamLeaderboards, selectedDivTeam]);

  const canViewSalesWinner =
    canAccessSection('sales.winner') ||
    hasPermission('sales.dashboard', 'view') ||
    hasPermission('sales.rewards', 'manage');
  const canViewPMWinner =
    canAccessSection('pm.winner') || hasPermission('pm.leaderboard', 'view');

  const emptyDataset = {
    rankings: [],
    top3: [],
    winner: undefined,
  };

  const currentDataset =
    activeWinnerDivision === 'active' && canViewAllTeamLeaderboards
      ? leaderboardData
      : selectedDivTeam
      ? teamLeaderboards[selectedDivTeam.id.toLowerCase()] || emptyDataset
      : emptyDataset;

  const { winner, top3, rankings } = currentDataset;

  useEffect(() => {
    if (isWinnerModalOpen && winner) {
      const end = Date.now() + 2.5 * 1000;
      const colors = ['#8cc540', '#F59E0B', '#10B981', '#3B82F6', '#EC4899'];

      (function frame() {
        confetti({
          particleCount: 4,
          angle: 60,
          spread: 55,
          origin: { x: 0, y: 0.7 },
          colors,
        });
        confetti({
          particleCount: 4,
          angle: 120,
          spread: 55,
          origin: { x: 1, y: 0.7 },
          colors,
        });

        if (Date.now() < end) {
          requestAnimationFrame(frame);
        }
      })();
    }
  }, [isWinnerModalOpen, winner]);

  if (!isWinnerModalOpen) return null;

  const handlePrint = () => {
    window.print();
  };

  const championKPIs = winner
    ? getKPIsForUser(
        kpis,
        {
          team: winner.team,
          teamId: winner.teamId,
          department: winner.department,
          profileCode: winner.profileCode,
        },
        teams
      )
    : [];

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 print:p-0 print:bg-white animate-in fade-in duration-150"
      onClick={closeWinnerModal}
    >
      <div
        className="relative w-full max-w-4xl max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden print:border-none print:shadow-none print:bg-white print:max-h-none text-[#101010] my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex-shrink-0 relative flex flex-col sm:flex-row sm:items-center justify-between p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6] z-10 gap-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
              <Trophy className="w-5 h-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black uppercase tracking-wider text-[#101010]">
                  {settings.applicationName || 'IT SMM Tigers'} Recognition
                </h2>
                <span className="text-[10px] font-black uppercase text-[#436320]">
                  · {winnerModalModule === 'sales' ? 'Sales Module' : 'PM Module'}
                </span>
              </div>
              <p className="text-xs text-[#666666] font-medium">
                Official Performance Winner &amp; Podium Announcement
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#eaeaea] border border-[#d8d8d8]">
              {canViewSalesWinner && (
                <button
                  type="button"
                  onClick={() => setWinnerModalModule('sales')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    winnerModalModule === 'sales'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#666666] hover:text-[#101010]'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Sales Winner</span>
                </button>
              )}
              {canViewPMWinner && (
                <button
                  type="button"
                  onClick={() => setWinnerModalModule('pm')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    winnerModalModule === 'pm'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#666666] hover:text-[#101010]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>PM Winner</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-white hover:bg-[#f0f0f0] text-[#101010] border border-[#e2ebd9] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" /> <span className="hidden md:inline">Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={closeWinnerModal}
              className="p-2 rounded-xl text-[#666666] hover:text-[#101010] hover:bg-[#eaeaea] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-8 space-y-6 sm:space-y-8 print:p-6 print:text-black print:overflow-visible">
          {winnerModalModule === 'sales' ? (
            <SalesWinnerSection />
          ) : (
            <>
              {/* Headline Banner */}
              <div className="text-center space-y-2">
                <div className="inline-flex items-center gap-2 text-[#436320] text-xs font-black tracking-widest uppercase">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Rewards &amp; Recognition</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>

                {(() => {
                  const wkObj =
                    selectedPeriodId && selectedPeriodId !== 'all'
                      ? periods.find(
                          (p) => p.id === selectedPeriodId && normalizePMEntryType(p.periodType) === 'weekly'
                        )
                      : undefined;
                  const monthRange = getEffectiveMonthDateRange(selectedMonth, selectedYear);
                  const headlineTitle = selectedDivTeam
                    ? `${selectedDivTeam.name} ${
                        selectedPeriodType === 'daily'
                          ? 'Daily'
                          : selectedPeriodType === 'monthly'
                          ? 'Monthly'
                          : 'Weekly'
                      } Champion`
                    : selectedPeriodType === 'daily'
                    ? 'Winner of the Day'
                    : selectedPeriodType === 'monthly'
                    ? 'Winner of the Month'
                    : wkObj
                    ? 'Winner of the Week'
                    : 'Winner of the Month';

                  const periodSummaryText =
                    selectedPeriodType === 'daily'
                      ? selectedDate && selectedDate !== 'all'
                        ? `Daily Entry — ${formatISODateShort(selectedDate)}`
                        : `Daily Entries — All Days (${monthRange.label})`
                      : selectedPeriodType === 'monthly'
                      ? `Monthly Cycle — ${selectedMonth} ${selectedYear} (${monthRange.label})`
                      : wkObj
                      ? `${wkObj.weekName} — ${selectedMonth} ${selectedYear}`
                      : monthRange.isCurrentMonth
                      ? `Month-to-Date — ${selectedMonth} ${selectedYear} (${monthRange.label})`
                      : `Weekly Consolidated — ${selectedMonth} ${selectedYear} (${monthRange.label})`;

                  return (
                    <>
                      <h1 className="text-2xl sm:text-4xl font-black text-[#101010] uppercase tracking-tight">
                        {headlineTitle}
                      </h1>
                      <p className="text-sm text-[#666666] font-semibold">
                        Performance Period: <strong className="text-[#101010]">{periodSummaryText}</strong>
                      </p>
                    </>
                  );
                })()}

                {/* Cadence Switcher (Daily / Weekly / Monthly) */}
                <div className="flex items-center justify-center pt-1 print:hidden">
                  <div className="inline-flex items-center p-1 rounded-xl bg-[#f0f4ec] border border-[#e2ebd9] gap-1">
                    {(['daily', 'weekly', 'monthly'] as PMPeriodType[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSelectedPeriodType(mode)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-black capitalize transition-all cursor-pointer ${
                          selectedPeriodType === mode
                            ? 'bg-[#101010] text-[#8cc540] shadow-xs'
                            : 'text-[#666666] hover:text-[#101010]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dynamic Division Switching Buttons */}
                {(canViewAllTeamLeaderboards || activeTeams.length > 1) && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2 print:hidden">
                    {canViewAllTeamLeaderboards && (
                      <button
                        type="button"
                        onClick={() => setActiveWinnerDivision('active')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                          activeWinnerDivision === 'active'
                            ? 'bg-[#8cc540] text-[#101010] shadow-sm'
                            : 'bg-[#f5f5f5] text-[#666666] hover:text-[#101010] border border-[#e2ebd9]'
                        }`}
                      >
                        Overall Winner
                      </button>
                    )}
                    {activeTeams.map((team) => {
                      const tid = team.id.toLowerCase();
                      const isSelected = activeWinnerDivision.toLowerCase() === tid;
                      const activeColor =
                        tid === 'it'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : tid === 'smm'
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-emerald-600 text-white shadow-sm';
                      return (
                        <button
                          type="button"
                          key={team.id}
                          onClick={() => setActiveWinnerDivision(tid)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            isSelected
                              ? activeColor
                              : 'bg-[#f5f5f5] text-[#666666] hover:text-[#101010] border border-[#e2ebd9]'
                          }`}
                        >
                          {team.name} Winner
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {winner ? (
                <>
                  {/* Grand Champion Spotlight Card */}
                  <div className="relative rounded-2xl bg-[#f8faf6] border-2 border-[#8cc540] p-6 sm:p-8 shadow-sm overflow-hidden">
                    <div className="flex flex-col sm:flex-row items-center gap-6 relative z-10">
                      <div className="relative">
                        <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl p-1 bg-[#8cc540] shadow-md">
                          <img
                            src={
                              winner.avatarUrl ||
                              'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80'
                            }
                            alt={winner.userName}
                            className="w-full h-full rounded-xl object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div className="absolute -top-3 -right-3 w-10 h-10 rounded-full bg-amber-400 flex items-center justify-center shadow-lg text-[#101010] ring-4 ring-white">
                          <Crown className="w-6 h-6 text-[#101010] fill-[#101010]" />
                        </div>
                        <div className="absolute -bottom-2 inset-x-0 flex justify-center">
                          <span className="px-3 py-0.5 rounded-full text-xs font-black bg-amber-400 text-[#101010] shadow-sm uppercase tracking-wider">
                            🥇 Rank #1
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 text-center sm:text-left space-y-2">
                        <div className="inline-flex items-center gap-1.5 text-[#436320] text-xs font-black">
                          <Award className="w-3.5 h-3.5" />
                          <span>
                            {winner.teamName || winner.team} · {winner.profileCode || 'PR'} Profile
                          </span>
                        </div>
                        <h2 className="text-3xl sm:text-4xl font-black text-[#101010] tracking-tight">
                          {winner.userName}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#666666] font-medium">
                          Top Weighted Achievement across configured division KPIs
                        </p>

                        <div className="pt-3 flex flex-wrap items-center justify-center sm:justify-start gap-3 tabular-nums">
                          <div className="px-4 py-2 rounded-xl bg-white border border-[#e2ebd9] shadow-sm">
                            <span className="text-[11px] font-black text-[#666666] uppercase tracking-wider block">
                              Final Score
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-3xl sm:text-4xl font-black text-[#101010]">
                                {winner.finalScoreDisplay}
                              </span>
                              <span className="text-sm font-bold text-[#888888]">/ 100</span>
                            </div>
                          </div>

                          <div className="px-4 py-2 rounded-xl bg-[#f3f8ef] border border-[#8cc540]/40 shadow-sm">
                            <span className="text-[11px] font-black text-[#436320] uppercase tracking-wider block">
                              Positive Score
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-2xl sm:text-3xl font-black text-[#436320]">
                                {winner.positiveScoreDisplay ?? winner.finalScoreDisplay}
                              </span>
                            </div>
                          </div>

                          <div className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 shadow-sm">
                            <span className="text-[11px] font-black text-rose-800 uppercase tracking-wider block">
                              Penalties
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-xl sm:text-2xl font-black text-rose-700">
                                -{(winner.totalPenalty ?? 0).toFixed(2)}
                              </span>
                            </div>
                            <span className="text-[10px] text-rose-700 font-bold block">
                              Cancel: -{(winner.cancellationPenalty ?? 0).toFixed(2)} · Review: -
                              {(winner.reviewPenalty ?? 0).toFixed(2)}
                            </span>
                          </div>

                          <div className="px-4 py-2 rounded-xl bg-[#f3f8ef] border border-[#8cc540]/40 shadow-sm">
                            <span className="text-[11px] font-black text-[#436320] uppercase tracking-wider block">
                              Achievement
                            </span>
                            <div className="flex items-baseline gap-1">
                              <span className="text-2xl sm:text-3xl font-black text-[#436320]">
                                {winner.achievementPercentage.toFixed(1)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Champion KPI Metric Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-6 pt-6 border-t border-[#e2ebd9]">
                      {championKPIs.map((kpi) => {
                        const itemBreakdown = winner.breakdown[kpi.id] || {
                          actual:
                            winner.dynamicMetricTotals?.[kpi.key] ??
                            (winner as unknown as Record<string, number>)[kpi.key] ??
                            0,
                          target: kpi.defaultTarget,
                          score: 0,
                          achievementPercentage: 0,
                        };
                        const isCurrency = Boolean(kpi.isCurrency || kpi.unit === '$' || kpi.key === 'revenueGenerated');
                        const isRating = Boolean(
                          kpi.isRating || kpi.scoringMethod === 'rating_scale' || kpi.unit === 'Stars' || kpi.key === 'clientRating'
                        );
                        const maxScale = kpi.max && kpi.max > 0 ? kpi.max : 5;

                        let IconComponent = Award;
                        let colorClass = 'text-amber-600';
                        if (kpi.key === 'projectClosed') {
                          IconComponent = Briefcase;
                          colorClass = 'text-blue-600';
                        } else if (kpi.key === 'revenueGenerated' || isCurrency) {
                          IconComponent = DollarSign;
                          colorClass = 'text-[#436320]';
                        } else if (kpi.key === 'upsells') {
                          IconComponent = TrendingUp;
                          colorClass = 'text-purple-600';
                        } else if (kpi.key === 'clientRating' || isRating) {
                          IconComponent = Star;
                          colorClass = 'text-amber-600';
                        } else if (kpi.key === 'followupsCompleted') {
                          IconComponent = Users;
                          colorClass = 'text-indigo-600';
                        } else if (kpi.key === 'repeatClients') {
                          IconComponent = Repeat;
                          colorClass = 'text-pink-600';
                        }

                        return (
                          <div
                            key={kpi.id}
                            className="p-2.5 rounded-xl bg-white border border-[#e2ebd9] text-center shadow-xs tabular-nums"
                          >
                            <IconComponent className={`w-4 h-4 ${colorClass} mx-auto mb-1`} />
                            <p className="text-[10px] text-[#666666] uppercase font-black truncate">{kpi.name}</p>
                            <p className="text-lg font-black text-[#101010]">
                              {isCurrency
                                ? `${sym}${(itemBreakdown.actual ?? 0).toLocaleString()}`
                                : isRating
                                ? `${Number(itemBreakdown.actual ?? 0).toFixed(1)}/${maxScale}`
                                : itemBreakdown.actual}
                            </p>
                            <span className="text-[10px] text-[#436320] font-bold block truncate">
                              Target:{' '}
                              {isCurrency
                                ? `${sym}${Number(itemBreakdown.target ?? 0).toLocaleString()}`
                                : itemBreakdown.target}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Runners-Up Podium Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {top3[1] && (
                      <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm relative overflow-hidden">
                        <div className="flex items-center gap-4">
                          <div className="relative shrink-0">
                            <img
                              src={
                                top3[1].avatarUrl ||
                                'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80'
                              }
                              alt={top3[1].userName}
                              className="w-16 h-16 rounded-xl object-cover ring-2 ring-slate-300 shadow-sm"
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute -bottom-2 -right-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-200 text-[#101010] uppercase shadow-xs">
                              🥈 Rank 2
                            </span>
                          </div>

                          <div className="flex-1 min-w-0">
                            <span className="text-[10px] uppercase font-black text-[#666666]">1st Runner Up</span>
                            <h3 className="text-lg font-black text-[#101010] truncate">{top3[1].userName}</h3>
                            <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                              <span className="text-2xl font-black text-[#101010]">
                                {top3[1].finalScoreDisplay}
                              </span>
                              <span className="text-xs text-[#888888] font-bold">/ 100</span>
                            </div>
                            <p className="text-[10px] font-semibold text-[#555555] tabular-nums mt-0.5">
                              Pos: {top3[1].positiveScoreDisplay ?? top3[1].finalScoreDisplay} ·{' '}
                              <span className="text-rose-700 font-bold">
                                Pen: -{(top3[1].totalPenalty ?? 0).toFixed(2)} (C:-
                                {(top3[1].cancellationPenalty ?? 0).toFixed(2)} R:-
                                {(top3[1].reviewPenalty ?? 0).toFixed(2)})
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[#e2ebd9] text-center text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Revenue</span>
                            <span className="font-black text-[#101010]">
                              {sym}
                              {(top3[1].revenueGenerated ?? 0).toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Projects</span>
                            <span className="font-black text-[#101010]">{top3[1].projectClosed}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Upsells</span>
                            <span className="font-black text-[#101010]">{top3[1].upsells}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {top3[2] && (
                      <div className="p-5 rounded-2xl bg-white border border-[#e2ebd9] shadow-sm relative overflow-hidden">
                        <div className="flex items-center gap-4">
                          <div className="relative shrink-0">
                            <img
                              src={
                                top3[2].avatarUrl ||
                                'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80'
                              }
                              alt={top3[2].userName}
                              className="w-16 h-16 rounded-xl object-cover ring-2 ring-amber-600 shadow-sm"
                              referrerPolicy="no-referrer"
                            />
                            <span className="absolute -bottom-2 -right-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white uppercase shadow-xs">
                              🥉 Rank 3
                            </span>
                          </div>

                          <div className="flex-1 min-w-0">
                            <span className="text-[10px] uppercase font-black text-amber-700">2nd Runner Up</span>
                            <h3 className="text-lg font-black text-[#101010] truncate">{top3[2].userName}</h3>
                            <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                              <span className="text-2xl font-black text-[#101010]">
                                {top3[2].finalScoreDisplay}
                              </span>
                              <span className="text-xs text-[#888888] font-bold">/ 100</span>
                            </div>
                            <p className="text-[10px] font-semibold text-[#555555] tabular-nums mt-0.5">
                              Pos: {top3[2].positiveScoreDisplay ?? top3[2].finalScoreDisplay} ·{' '}
                              <span className="text-rose-700 font-bold">
                                Pen: -{(top3[2].totalPenalty ?? 0).toFixed(2)} (C:-
                                {(top3[2].cancellationPenalty ?? 0).toFixed(2)} R:-
                                {(top3[2].reviewPenalty ?? 0).toFixed(2)})
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[#e2ebd9] text-center text-xs tabular-nums">
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Revenue</span>
                            <span className="font-black text-[#101010]">
                              {sym}
                              {(top3[2].revenueGenerated ?? 0).toLocaleString()}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Projects</span>
                            <span className="font-black text-[#101010]">{top3[2].projectClosed}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#666666] font-medium block">Upsells</span>
                            <span className="font-black text-[#101010]">{top3[2].upsells}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Other Rankings */}
                  {rankings.length > 3 && (
                    <div className="p-4 rounded-xl bg-[#f8faf6] border border-[#e2ebd9]">
                      <h4 className="text-xs font-black text-[#666666] uppercase tracking-wider mb-2">
                        Other Rankings
                      </h4>
                      <div className="space-y-1.5">
                        {rankings.slice(3).map((item) => (
                          <div
                            key={item.userId}
                            className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#e2ebd9] text-xs tabular-nums"
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-black text-[#666666] w-6">#{item.rank}</span>
                              <span className="font-bold text-[#101010]">{item.userName}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-[#666666] font-medium hidden sm:inline">
                                Pos: {item.positiveScoreDisplay ?? item.finalScoreDisplay}
                              </span>
                              {(item.totalPenalty ?? 0) > 0 && (
                                <span className="text-rose-600 font-bold">
                                  -{(item.totalPenalty ?? 0).toFixed(2)} pen
                                </span>
                              )}
                              <span className="text-[#666666] font-medium">
                                {sym}
                                {(item.revenueGenerated ?? 0).toLocaleString()}
                              </span>
                              <span className="font-black text-[#436320]">{item.finalScoreDisplay}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-12 text-[#666666]">
                  <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30 text-[#8cc540]" />
                  <p className="text-sm font-bold text-[#101010]">No winner has been announced for this period.</p>
                  <p className="text-xs text-[#888888] mt-1">
                    No performance data has been submitted for this period.
                  </p>
                </div>
              )}

              <div className="text-center pt-2 border-t border-[#e2ebd9]">
                <p className="text-xs text-[#666666] font-medium">
                  Generated automatically by the{' '}
                  <strong className="text-[#101010]">{settings.applicationName || 'IT SMM Tigers'} Platform</strong>{' '}
                  based on verified KPI weights &amp; targets.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
