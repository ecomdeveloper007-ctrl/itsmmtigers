import {
  KPIConfig,
  KPIScoringMethod,
  PerformanceRecord,
  KPIScoreBreakdown,
  MemberPerformanceSummary,
  UserProfile,
  AppSettings,
  LeaderboardData,
  TeamType,
  TeamStatsSummary,
  ProfileCode,
  ProfileRevenueItem,
  TeamRevenueGroup,
  MonthEndRevenueSummary,
  TeamDefinition,
  ProfileDefinitionConfig,
} from '../types';

/**
 * Built-in system Teams (derived in memory when settings.teams is not yet customized)
 */
export const DEFAULT_TEAMS: TeamDefinition[] = [
  {
    id: 'it',
    code: 'IT',
    name: 'IT Team',
    description: 'IT Solutions, Web Architecture, Cloud & Product Delivery',
    color: 'blue',
    isActive: true,
    isSystem: true,
  },
  {
    id: 'smm',
    code: 'SMM',
    name: 'SMM Team',
    description: 'Social Media Strategy, Direct Response & Client Retainers',
    color: 'purple',
    isActive: true,
    isSystem: true,
  },
];

/**
 * Built-in system Profiles (PR, WR, HW, RR, DR)
 */
export const DEFAULT_PROFILE_DEFINITIONS: ProfileDefinitionConfig[] = [
  {
    code: 'PR',
    name: 'PR Profile',
    fullName: 'PR Profile (IT Solutions & Product Delivery)',
    teamId: 'it',
    teamName: 'IT Team',
    description: 'IT PR, Solutions & Product Delivery',
    color: 'blue',
    isActive: true,
    isSystem: true,
  },
  {
    code: 'WR',
    name: 'WR Profile',
    fullName: 'WR Profile (IT Web Architecture & Engineering)',
    teamId: 'it',
    teamName: 'IT Team',
    description: 'IT Web Architecture & Full-Stack Engineering',
    color: 'cyan',
    isActive: true,
    isSystem: true,
  },
  {
    code: 'HW',
    name: 'HW Profile',
    fullName: 'HW Profile (IT Hardware, Cloud & Infra)',
    teamId: 'it',
    teamName: 'IT Team',
    description: 'IT Hardware, Cloud & Infrastructure',
    color: 'indigo',
    isActive: true,
    isSystem: true,
  },
  {
    code: 'RR',
    name: 'RR Profile',
    fullName: 'RR Profile (SMM Retainers & Audience Reach)',
    teamId: 'smm',
    teamName: 'SMM Team',
    description: 'SMM Retainers & Audience Reach',
    color: 'purple',
    isActive: true,
    isSystem: true,
  },
  {
    code: 'DR',
    name: 'DR Profile',
    fullName: 'DR Profile (SMM Direct Response & Conversions)',
    teamId: 'smm',
    teamName: 'SMM Team',
    description: 'SMM Direct Response & Conversions',
    color: 'pink',
    isActive: true,
    isSystem: true,
  },
];

/**
 * Standard default KPIs for IT SMM Tigers
 */
export const DEFAULT_KPIS: KPIConfig[] = [
  {
    id: 'kpi_projects',
    name: 'Project Closed',
    key: 'projectClosed',
    weight: 20,
    defaultTarget: 25,
    weeklyTarget: 6.25,
    itMonthlyTarget: 15,
    itWeeklyTarget: 3.75,
    smmMonthlyTarget: 25,
    smmWeeklyTarget: 6.25,
    unit: 'Projects',
    min: 0,
    active: true,
    status: 'active',
    scoringMethod: 'percentage_capped',
    order: 1,
  },
  {
    id: 'kpi_revenue',
    name: 'Revenue Generated',
    key: 'revenueGenerated',
    weight: 30,
    defaultTarget: 10000,
    weeklyTarget: 2500,
    itMonthlyTarget: 12000,
    itWeeklyTarget: 3000,
    smmMonthlyTarget: 10000,
    smmWeeklyTarget: 2500,
    unit: '$',
    isCurrency: true,
    min: 0,
    active: true,
    status: 'active',
    scoringMethod: 'percentage_capped',
    order: 2,
  },
  {
    id: 'kpi_upsells',
    name: 'Upsells',
    key: 'upsells',
    weight: 15,
    defaultTarget: 10,
    weeklyTarget: 2.5,
    itMonthlyTarget: 8,
    itWeeklyTarget: 2,
    smmMonthlyTarget: 10,
    smmWeeklyTarget: 2.5,
    unit: 'Upsells',
    min: 0,
    active: true,
    status: 'active',
    scoringMethod: 'percentage_capped',
    order: 3,
  },
  {
    id: 'kpi_rating',
    name: 'Client Rating',
    key: 'clientRating',
    weight: 10,
    defaultTarget: 5,
    weeklyTarget: 5,
    itMonthlyTarget: 5,
    itWeeklyTarget: 5,
    smmMonthlyTarget: 5,
    smmWeeklyTarget: 5,
    unit: '★',
    isRating: true,
    min: 0,
    max: 5,
    active: true,
    status: 'active',
    scoringMethod: 'rating_scale',
    order: 4,
  },
  {
    id: 'kpi_followup',
    name: 'Follow-up Completed',
    key: 'followupsCompleted',
    weight: 10,
    defaultTarget: 50,
    weeklyTarget: 12.5,
    itMonthlyTarget: 30,
    itWeeklyTarget: 7.5,
    smmMonthlyTarget: 50,
    smmWeeklyTarget: 12.5,
    unit: 'Follow-ups',
    min: 0,
    active: true,
    status: 'active',
    scoringMethod: 'percentage_capped',
    order: 5,
  },
  {
    id: 'kpi_repeat',
    name: 'Repeat Clients',
    key: 'repeatClients',
    weight: 15,
    defaultTarget: 10,
    weeklyTarget: 2.5,
    itMonthlyTarget: 6,
    itWeeklyTarget: 1.5,
    smmMonthlyTarget: 10,
    smmWeeklyTarget: 2.5,
    unit: 'Clients',
    min: 0,
    active: true,
    status: 'active',
    scoringMethod: 'percentage_capped',
    order: 6,
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  applicationName: 'IT SMM Tigers',
  currency: 'USD',
  currencySymbol: '$',
  scoreDecimalPlaces: 2,
  achievementCap: 100,
  excellenceThreshold: 90,
  veryGoodThreshold: 75,
  goodThreshold: 60,
  allowMemberEditPastWeeks: false,
  branding: {
    tagline: 'Rewards & Recognition Platform',
    primaryColor: '#F97316',
  },
};

/**
 * Derive active + configured Teams list cleanly in memory from AppSettings + existing users.
 * Never auto-writes to Firestore.
 */
export function resolveTeamsList(
  settingsTeams?: TeamDefinition[],
  users?: UserProfile[]
): TeamDefinition[] {
  const map = new Map<string, TeamDefinition>();

  const seedSource = settingsTeams && settingsTeams.length > 0 ? settingsTeams : DEFAULT_TEAMS;
  for (const t of seedSource) {
    if (!t) continue;
    const id = String(t.id || t.code || t.name).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const code = String(t.code || t.name || id).trim().toUpperCase();
    map.set(id, {
      ...t,
      id,
      code,
      name: t.name || `${code} Team`,
      isActive: t.isActive !== false,
    });
  }

  // Ensure built-in IT & SMM always exist unless explicitly deactivated in settingsTeams
  if (!settingsTeams || settingsTeams.length === 0) {
    for (const def of DEFAULT_TEAMS) {
      if (!map.has(def.id)) map.set(def.id, { ...def });
    }
  }

  // Discover any custom team codes already stored on existing user records
  if (users && users.length > 0) {
    for (const u of users) {
      const rawTeam = (u.teamId || u.team || '').trim();
      if (!rawTeam) continue;
      const lower = rawTeam.toLowerCase();
      if (lower === 'operations' || lower === 'leadership' || lower === 'all') continue;
      const normalizedId = lower.replace(/[^a-z0-9_]+/g, '_');
      if (!map.has(normalizedId) && !Array.from(map.values()).some((t) => t.code.toLowerCase() === lower || t.name.toLowerCase() === lower)) {
        const code = rawTeam.length <= 5 ? rawTeam.toUpperCase() : rawTeam.split(/\s+/)[0].toUpperCase();
        map.set(normalizedId, {
          id: normalizedId,
          code,
          name: rawTeam.toLowerCase().includes('team') ? rawTeam : `${rawTeam} Team`,
          description: `Configured ${rawTeam} division`,
          color: 'emerald',
          isActive: true,
          isSystem: false,
        });
      }
    }
  }

  return Array.from(map.values());
}

/**
 * Derive configured Profiles list cleanly in memory from AppSettings + Teams + existing users.
 */
export function resolveProfilesList(
  settingsProfiles?: ProfileDefinitionConfig[],
  teams: TeamDefinition[] = DEFAULT_TEAMS,
  users?: UserProfile[]
): ProfileDefinitionConfig[] {
  const map = new Map<string, ProfileDefinitionConfig>();
  const source = settingsProfiles && settingsProfiles.length > 0 ? settingsProfiles : DEFAULT_PROFILE_DEFINITIONS;

  for (const p of source) {
    if (!p || !p.code) continue;
    const code = p.code.trim().toUpperCase();
    const matchedTeam = teams.find(
      (t) =>
        t.id.toLowerCase() === (p.teamId || '').toLowerCase() ||
        t.code.toLowerCase() === (p.teamId || '').toLowerCase() ||
        t.name.toLowerCase() === (p.teamName || '').toLowerCase()
    );
    map.set(code, {
      ...p,
      code,
      name: p.name || `${code} Profile`,
      fullName: p.fullName || p.name || `${code} Profile`,
      teamId: matchedTeam?.id || (p.teamId || 'it').toLowerCase(),
      teamName: matchedTeam?.name || p.teamName || ((p.teamId || '').toLowerCase() === 'smm' ? 'SMM Team' : 'IT Team'),
      isActive: p.isActive !== false,
    });
  }

  if (users && users.length > 0) {
    for (const u of users) {
      const code = (u.profileCode || '').trim().toUpperCase();
      if (!code || map.has(code)) continue;
      const userTeamId = resolveUserTeamId(u, teams);
      const matchedTeam = teams.find((t) => t.id === userTeamId);
      map.set(code, {
        code,
        name: `${code} Profile`,
        fullName: `${code} Profile`,
        teamId: userTeamId,
        teamName: matchedTeam?.name || userTeamId.toUpperCase(),
        description: `Profile assigned to ${matchedTeam?.name || userTeamId}`,
        color: matchedTeam?.color || 'emerald',
        isActive: true,
        isSystem: false,
      });
    }
  }

  return Array.from(map.values());
}

/**
 * Safely parse any input value to a non-negative number.
 * Empty, null, undefined, or invalid inputs become 0.
 */
export function sanitizeNumber(value: any, isRating = false): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }
  const parsed = Number(value);
  if (isNaN(parsed) || !isFinite(parsed)) {
    return 0;
  }
  if (parsed < 0) {
    return 0;
  }
  if (isRating && parsed > 5) {
    return 5;
  }
  return parsed;
}

export function isKPIActive(kpi: KPIConfig): boolean {
  if (kpi.status === 'archived' || kpi.status === 'inactive') return false;
  if (kpi.status === 'active') return true;
  return kpi.active !== false;
}

export function isKPIArchived(kpi: KPIConfig): boolean {
  return kpi.status === 'archived';
}

export interface KPITargetContext {
  month?: string;
  year?: number;
  periodId?: string; // If 'all' or undefined, this is a monthly evaluation; if specific, this is a weekly evaluation
  weekName?: string;
  team?: string;
  teamId?: string;
  profileCode?: string;
  isWeekly?: boolean;
}

/**
 * Check if a KPI applies to a specific team + profile combination
 */
export function doesKPIApplyToUser(
  kpi: KPIConfig,
  user?: { team?: string; teamId?: string; department?: string; profileCode?: string },
  teams: TeamDefinition[] = DEFAULT_TEAMS
): boolean {
  if (!isKPIActive(kpi)) return false;

  const assignedTeams = (kpi.assignedTeams || []).filter((t) => Boolean(t && t.trim()));
  const assignedProfiles = (kpi.assignedProfiles || []).filter((p) => Boolean(p && p.trim()));

  // Team filter
  if (assignedTeams.length > 0 && !assignedTeams.some((t) => t.toLowerCase() === 'all')) {
    if (!user) return false;
    const uTeam = resolveUserTeam(user, teams).toLowerCase();
    const uTeamId = resolveUserTeamId(user, teams).toLowerCase();
    const uDept = (user.department || '').toLowerCase();
    const matchesTeam = assignedTeams.some((t) => {
      const tl = t.trim().toLowerCase();
      return tl === uTeam || tl === uTeamId || (uDept && tl === uDept);
    });
    if (!matchesTeam) return false;
  }

  // Profile filter
  if (assignedProfiles.length > 0 && !assignedProfiles.some((p) => p.toLowerCase() === 'all')) {
    if (!user) return false;
    const uProfile = resolveUserProfileCode(user, teams).toUpperCase();
    const matchesProfile = assignedProfiles.some((p) => p.trim().toUpperCase() === uProfile);
    if (!matchesProfile) return false;
  }

  return true;
}

/**
 * Return active non-archived KPIs applicable to a given employee/team/profile, sorted by order.
 */
export function getKPIsForUser(
  kpis: KPIConfig[] = DEFAULT_KPIS,
  user?: { team?: string; teamId?: string; department?: string; profileCode?: string },
  teams: TeamDefinition[] = DEFAULT_TEAMS
): KPIConfig[] {
  return [...kpis]
    .filter((k) => doesKPIApplyToUser(k, user, teams))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

/**
 * Dynamically resolves the effective target for any KPI based on:
 * - Monthly vs Weekly cadence
 * - Period overrides (specific month or specific week)
 * - Profile override (profileTargets / profileWeeklyTargets)
 * - Team division (IT, SMM, or any dynamic team in teamTargets / teamWeeklyTargets)
 * - Default baselines
 */
export function getEffectiveKPITarget(
  kpi: KPIConfig,
  context?: KPITargetContext
): number {
  const isWeekly = (context?.periodId && context?.periodId !== 'all') || context?.isWeekly;
  const team = context?.team;
  const teamKey = (context?.teamId || context?.team || '').trim().toLowerCase();
  const profileCode = (context?.profileCode || '').trim().toUpperCase();
  const month = context?.month;
  const year = context?.year;
  const weekName = context?.weekName;
  const periodId = context?.periodId;
  const pt = kpi.periodTargets || {};

  // 1. Direct Period ID Override (e.g. period_2026-08-w1)
  if (periodId && periodId !== 'all') {
    if (profileCode && pt[`period_${periodId}_${profileCode}`] !== undefined && pt[`period_${periodId}_${profileCode}`] !== null) {
      return sanitizeNumber(pt[`period_${periodId}_${profileCode}`]);
    }
    if (pt[`period_${periodId}`] !== undefined && pt[`period_${periodId}`] !== null) {
      return sanitizeNumber(pt[`period_${periodId}`]);
    }
  }

  // 2. Weekly evaluation context
  if (isWeekly) {
    // Week + Month + Year + Profile override
    if (weekName && month && year && profileCode) {
      const profWeekKey = `week_${month}_${year}_${weekName}_${profileCode.toLowerCase()}`;
      if (pt[profWeekKey] !== undefined && pt[profWeekKey] !== null) {
        return sanitizeNumber(pt[profWeekKey]);
      }
    }
    // Week + Month + Year + Team override
    if (weekName && month && year && teamKey) {
      const wkTeamKey = `week_${month}_${year}_${weekName}_${teamKey}`;
      if (pt[wkTeamKey] !== undefined && pt[wkTeamKey] !== null) {
        return sanitizeNumber(pt[wkTeamKey]);
      }
    }
    // Week + Month + Year override
    if (weekName && month && year) {
      const weekKey = `week_${month}_${year}_${weekName}`;
      if (pt[weekKey] !== undefined && pt[weekKey] !== null) {
        return sanitizeNumber(pt[weekKey]);
      }
    }
    // Profile weekly target override
    if (profileCode && kpi.profileWeeklyTargets?.[profileCode] !== undefined && kpi.profileWeeklyTargets[profileCode] > 0) {
      return sanitizeNumber(kpi.profileWeeklyTargets[profileCode]);
    }
    if (profileCode && kpi.profileTargets?.[profileCode] !== undefined && kpi.profileTargets[profileCode] > 0) {
      return kpi.isRating
        ? sanitizeNumber(kpi.profileTargets[profileCode], true)
        : Math.round((sanitizeNumber(kpi.profileTargets[profileCode]) / 4) * 100) / 100;
    }
    // Team weekly target (dynamic + legacy IT/SMM)
    if (teamKey && kpi.teamWeeklyTargets?.[teamKey] !== undefined && kpi.teamWeeklyTargets[teamKey] > 0) {
      return sanitizeNumber(kpi.teamWeeklyTargets[teamKey]);
    }
    if ((team === 'IT' || teamKey === 'it') && kpi.itWeeklyTarget !== undefined && kpi.itWeeklyTarget > 0) {
      return sanitizeNumber(kpi.itWeeklyTarget);
    }
    if ((team === 'SMM' || teamKey === 'smm') && kpi.smmWeeklyTarget !== undefined && kpi.smmWeeklyTarget > 0) {
      return sanitizeNumber(kpi.smmWeeklyTarget);
    }
    if (teamKey && kpi.teamTargets?.[teamKey] !== undefined && kpi.teamTargets[teamKey] > 0) {
      return kpi.isRating
        ? sanitizeNumber(kpi.teamTargets[teamKey], true)
        : Math.round((sanitizeNumber(kpi.teamTargets[teamKey]) / 4) * 100) / 100;
    }
    // General weekly target
    if (kpi.weeklyTarget !== undefined && kpi.weeklyTarget > 0) {
      return sanitizeNumber(kpi.weeklyTarget);
    }
    // Fallback: Monthly default / 4 (except rating which is constant)
    if (kpi.isRating || kpi.scoringMethod === 'rating_scale') {
      return sanitizeNumber(kpi.defaultTarget, kpi.isRating) || 5;
    }
    return Math.round((sanitizeNumber(kpi.defaultTarget) / 4) * 100) / 100;
  }

  // 3. Monthly evaluation context
  if (month && year && profileCode) {
    const monthProfKey = `month_${month}_${year}_${profileCode.toLowerCase()}`;
    if (pt[monthProfKey] !== undefined && pt[monthProfKey] !== null) {
      return sanitizeNumber(pt[monthProfKey]);
    }
  }
  if (month && year && teamKey) {
    const monthTeamKey = `month_${month}_${year}_${teamKey}`;
    if (pt[monthTeamKey] !== undefined && pt[monthTeamKey] !== null) {
      return sanitizeNumber(pt[monthTeamKey]);
    }
  }
  if (month && year) {
    const monthKey = `month_${month}_${year}`;
    if (pt[monthKey] !== undefined && pt[monthKey] !== null) {
      return sanitizeNumber(pt[monthKey]);
    }
  }
  // Profile monthly target override
  if (profileCode && kpi.profileTargets?.[profileCode] !== undefined && kpi.profileTargets[profileCode] > 0) {
    return sanitizeNumber(kpi.profileTargets[profileCode]);
  }
  // Team monthly target (dynamic + legacy IT/SMM)
  if (teamKey && kpi.teamTargets?.[teamKey] !== undefined && kpi.teamTargets[teamKey] > 0) {
    return sanitizeNumber(kpi.teamTargets[teamKey]);
  }
  if ((team === 'IT' || teamKey === 'it') && kpi.itMonthlyTarget !== undefined && kpi.itMonthlyTarget > 0) {
    return sanitizeNumber(kpi.itMonthlyTarget);
  }
  if ((team === 'SMM' || teamKey === 'smm') && kpi.smmMonthlyTarget !== undefined && kpi.smmMonthlyTarget > 0) {
    return sanitizeNumber(kpi.smmMonthlyTarget);
  }
  return sanitizeNumber(kpi.defaultTarget);
}

/**
 * Calculate Achievement Percentage for a KPI using configured scoring method.
 * Default ('percentage_capped'): MIN((actual / target) * 100, achievementCap)
 */
export function calculateAchievementPercentage(
  actual: number,
  target: number,
  cap: number = 100,
  scoringMethod: KPIScoringMethod = 'percentage_capped',
  maxScale?: number
): { capped: number; raw: number } {
  const cleanActual = sanitizeNumber(actual);
  const cleanTarget = sanitizeNumber(target);

  switch (scoringMethod) {
    case 'binary_target': {
      const achieved = cleanTarget <= 0 ? cleanActual > 0 : cleanActual >= cleanTarget;
      const pct = achieved ? 100 : 0;
      return { capped: pct, raw: pct };
    }
    case 'lower_is_better': {
      if (cleanTarget <= 0) {
        const pct = cleanActual === 0 ? cap : 0;
        return { capped: pct, raw: pct };
      }
      if (cleanActual <= cleanTarget) {
        return { capped: cap, raw: 100 };
      }
      const raw = (cleanTarget / cleanActual) * 100;
      return { capped: Math.max(0, Math.min(raw, cap)), raw: Math.max(0, raw) };
    }
    case 'percentage_uncapped': {
      if (cleanTarget <= 0) {
        const pct = cleanActual > 0 ? 100 : 0;
        return { capped: pct, raw: pct };
      }
      const raw = Math.max(0, (cleanActual / cleanTarget) * 100);
      return { capped: raw, raw };
    }
    case 'rating_scale': {
      const denom = cleanTarget > 0 ? cleanTarget : maxScale && maxScale > 0 ? maxScale : 5;
      const raw = Math.max(0, (cleanActual / denom) * 100);
      return { capped: Math.min(raw, cap), raw };
    }
    case 'higher_is_better_linear':
    case 'percentage_capped':
    default: {
      if (cleanTarget <= 0) {
        return {
          capped: cleanActual > 0 ? cap : 0,
          raw: cleanActual > 0 ? 100 : 0,
        };
      }
      const raw = (cleanActual / cleanTarget) * 100;
      const capped = Math.min(raw, cap);
      return {
        capped: Math.max(0, capped),
        raw: Math.max(0, raw),
      };
    }
  }
}

/**
 * Calculate KPI Score
 * Formula: Score = Achievement % * KPI Weight / 100
 */
export function calculateKPIScore(
  achievementPercentage: number,
  weight: number
): number {
  const cleanAch = sanitizeNumber(achievementPercentage);
  const cleanWeight = sanitizeNumber(weight);
  return (cleanAch * cleanWeight) / 100;
}

/**
 * Extract metric value for a KPI from a PerformanceRecord (supports legacy 6 fields + dynamic metrics map + historical kpiSnapshot)
 */
export function getMetricValueFromRecord(rec: PerformanceRecord, kpi: KPIConfig): number {
  const isRating = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');
  if (rec.metrics) {
    if (rec.metrics[kpi.key] !== undefined && rec.metrics[kpi.key] !== null) {
      return sanitizeNumber(rec.metrics[kpi.key], isRating && (kpi.max || 5) <= 5);
    }
    if (rec.metrics[kpi.id] !== undefined && rec.metrics[kpi.id] !== null) {
      return sanitizeNumber(rec.metrics[kpi.id], isRating && (kpi.max || 5) <= 5);
    }
  }

  switch (kpi.key) {
    case 'projectClosed':
      return sanitizeNumber(rec.projectClosed);
    case 'revenueGenerated':
      return sanitizeNumber(rec.revenueGenerated);
    case 'upsells':
      return sanitizeNumber(rec.upsells);
    case 'clientRating':
      return sanitizeNumber(rec.clientRating, true);
    case 'followupsCompleted':
      return sanitizeNumber(rec.followupsCompleted);
    case 'repeatClients':
      return sanitizeNumber(rec.repeatClients);
    default: {
      const snap = rec.kpiSnapshot?.find((s) => s.kpiId === kpi.id || s.key === kpi.key);
      return snap ? sanitizeNumber(snap.actual, isRating && (kpi.max || 5) <= 5) : 0;
    }
  }
}

/**
 * Aggregate weekly records for a member in a given period/month
 */
export function aggregateMemberRecords(
  records: PerformanceRecord[],
  kpis: KPIConfig[] = DEFAULT_KPIS,
  settings: AppSettings = DEFAULT_SETTINGS,
  context?: KPITargetContext,
  memberScope?: { team?: string; teamId?: string; department?: string; profileCode?: string },
  teams: TeamDefinition[] = DEFAULT_TEAMS
): {
  totals: {
    projectClosed: number;
    revenueGenerated: number;
    upsells: number;
    clientRating: number;
    followupsCompleted: number;
    repeatClients: number;
  };
  dynamicMetricTotals: Record<string, number>;
  applicableKpiIds: string[];
  weeksSubmitted: number;
  breakdown: Record<string, KPIScoreBreakdown>;
  finalScore: number;
  finalScoreDisplay: string;
  overallAchievement: number;
} {
  let projectClosed = 0;
  let revenueGenerated = 0;
  let upsells = 0;
  let followupsCompleted = 0;
  let repeatClients = 0;

  // For ratings: calculate true average of entered non-empty ratings
  const ratings: number[] = [];

  records.forEach((rec) => {
    projectClosed += sanitizeNumber(rec.projectClosed);
    revenueGenerated += sanitizeNumber(rec.revenueGenerated);
    upsells += sanitizeNumber(rec.upsells);
    followupsCompleted += sanitizeNumber(rec.followupsCompleted);
    repeatClients += sanitizeNumber(rec.repeatClients);

    const rating = sanitizeNumber(rec.clientRating, true);
    if (rating > 0) {
      ratings.push(rating);
    } else if (rec.clientRating !== undefined && rec.clientRating !== null) {
      // 0 explicitly entered
      ratings.push(0);
    }
  });

  const avgRating =
    ratings.length > 0
      ? ratings.reduce((a, b) => a + b, 0) / ratings.length
      : 0;

  const totals = {
    projectClosed,
    revenueGenerated,
    upsells,
    clientRating: avgRating,
    followupsCompleted,
    repeatClients,
  };

  const applicableKPIs = memberScope
    ? getKPIsForUser(kpis, memberScope, teams)
    : [...kpis].filter(isKPIActive).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const dynamicMetricTotals: Record<string, number> = {
    projectClosed,
    revenueGenerated,
    upsells,
    clientRating: avgRating,
    followupsCompleted,
    repeatClients,
  };

  const breakdown: Record<string, KPIScoreBreakdown> = {};
  let totalScore = 0;
  let totalAch = 0;
  let activeKpiCount = 0;

  applicableKPIs.forEach((kpi) => {
    let actual = 0;
    const isRatingMetric = Boolean(kpi.isRating || kpi.scoringMethod === 'rating_scale');

    switch (kpi.key) {
      case 'projectClosed':
        actual = totals.projectClosed;
        break;
      case 'revenueGenerated':
        actual = totals.revenueGenerated;
        break;
      case 'upsells':
        actual = totals.upsells;
        break;
      case 'clientRating':
        actual = totals.clientRating;
        break;
      case 'followupsCompleted':
        actual = totals.followupsCompleted;
        break;
      case 'repeatClients':
        actual = totals.repeatClients;
        break;
      default: {
        if (isRatingMetric) {
          const vals = records
            .map((r) => getMetricValueFromRecord(r, kpi))
            .filter((v, idx) => v > 0 || records[idx]?.metrics?.[kpi.key] !== undefined);
          actual = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        } else {
          actual = records.reduce((sum, r) => sum + getMetricValueFromRecord(r, kpi), 0);
        }
        break;
      }
    }

    dynamicMetricTotals[kpi.key] = actual;
    dynamicMetricTotals[kpi.id] = actual;

    const effectiveTarget = getEffectiveKPITarget(kpi, context);

    const { capped, raw } = calculateAchievementPercentage(
      actual,
      effectiveTarget,
      settings.achievementCap,
      kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped'),
      kpi.max
    );

    const score = calculateKPIScore(capped, kpi.weight);
    totalScore += score;
    totalAch += capped;
    activeKpiCount++;

    breakdown[kpi.id] = {
      kpiId: kpi.id,
      kpiKey: kpi.key,
      kpiName: kpi.name,
      unit: kpi.unit,
      scoringMethod: kpi.scoringMethod || (kpi.isRating ? 'rating_scale' : 'percentage_capped'),
      actual,
      target: effectiveTarget,
      weight: kpi.weight,
      achievementPercentage: capped,
      rawAchievementPercentage: raw,
      score,
    };
  });

  const decimals = settings.scoreDecimalPlaces ?? 2;
  const finalScoreDisplay = totalScore.toFixed(decimals);
  const overallAchievement =
    activeKpiCount > 0 ? totalAch / activeKpiCount : 0;

  return {
    totals,
    dynamicMetricTotals,
    applicableKpiIds: applicableKPIs.map((k) => k.id),
    weeksSubmitted: records.length,
    breakdown,
    finalScore: totalScore,
    finalScoreDisplay,
    overallAchievement,
  };
}

/**
 * Determine performance rating band
 */
export function getPerformanceBand(
  score: number,
  settings: AppSettings = DEFAULT_SETTINGS
): 'Excellent' | 'Very Good' | 'Good' | 'Needs Improvement' {
  if (score >= settings.excellenceThreshold) return 'Excellent';
  if (score >= settings.veryGoodThreshold) return 'Very Good';
  if (score >= settings.goodThreshold) return 'Good';
  return 'Needs Improvement';
}

/**
 * Validate KPI weights equal exactly 100% (legacy global or per-scope when team/profile scoped KPIs exist)
 */
export function validateKPIWeights(kpis: KPIConfig[]): {
  isValid: boolean;
  totalWeight: number;
  message?: string;
  invalidScopes?: { scope: string; total: number }[];
} {
  const activeKPIs = kpis.filter(isKPIActive);
  const hasScopedKPIs = activeKPIs.some(
    (k) =>
      (k.assignedTeams && k.assignedTeams.length > 0 && !k.assignedTeams.includes('all')) ||
      (k.assignedProfiles && k.assignedProfiles.length > 0 && !k.assignedProfiles.includes('all'))
  );

  if (!hasScopedKPIs) {
    const total = activeKPIs.reduce((sum, k) => sum + (Number(k.weight) || 0), 0);
    const roundedTotal = Math.round(total * 100) / 100;
    const isValid = Math.abs(roundedTotal - 100) < 0.001;
    return {
      isValid,
      totalWeight: roundedTotal,
      message: isValid ? undefined : 'Total KPI weight must equal 100%.',
    };
  }

  // When team/profile scoped KPIs are configured, validate each unique scope group
  const scopeGroups = new Set<string>();
  activeKPIs.forEach((k) => {
    const tList = k.assignedTeams?.length && !k.assignedTeams.includes('all') ? k.assignedTeams : ['*'];
    const pList = k.assignedProfiles?.length && !k.assignedProfiles.includes('all') ? k.assignedProfiles : ['*'];
    tList.forEach((t) => pList.forEach((p) => scopeGroups.add(`${t.toLowerCase()}__${p.toUpperCase()}`)));
  });

  const invalidScopes: { scope: string; total: number }[] = [];
  let representativeTotal = 100;

  scopeGroups.forEach((scopeKey) => {
    const [teamPart, profPart] = scopeKey.split('__');
    const matching = activeKPIs.filter((k) => {
      const kTeams = (k.assignedTeams || []).map((t) => t.toLowerCase());
      const kProfs = (k.assignedProfiles || []).map((p) => p.toUpperCase());
      const teamMatch =
        kTeams.length === 0 ||
        kTeams.includes('all') ||
        teamPart === '*' ||
        kTeams.includes(teamPart);
      const profMatch =
        kProfs.length === 0 ||
        kProfs.includes('all') ||
        profPart === '*' ||
        kProfs.includes(profPart);
      return teamMatch && profMatch;
    });

    const sum = Math.round(matching.reduce((s, k) => s + (Number(k.weight) || 0), 0) * 100) / 100;
    representativeTotal = sum;
    if (Math.abs(sum - 100) >= 0.001) {
      invalidScopes.push({
        scope: `${teamPart === '*' ? 'All Teams' : teamPart.toUpperCase()} / ${profPart === '*' ? 'All Profiles' : profPart}`,
        total: sum,
      });
    }
  });

  if (invalidScopes.length > 0) {
    return {
      isValid: false,
      totalWeight: invalidScopes[0].total,
      invalidScopes,
      message: `Scoped KPI weights must equal 100% for each active team/profile. Check: ${invalidScopes
        .slice(0, 2)
        .map((s) => `${s.scope} (${s.total}%)`)
        .join(', ')}`,
    };
  }

  return {
    isValid: true,
    totalWeight: representativeTotal,
  };
}

/**
 * Helper to determine team id (lowercase canonical key) from user object
 */
export function resolveUserTeamId(
  user: { team?: string; teamId?: string; department?: string; profileCode?: string },
  teams: TeamDefinition[] = DEFAULT_TEAMS
): string {
  const candidates = [user.teamId, user.team, user.department].filter(Boolean) as string[];
  for (const cand of candidates) {
    const clean = cand.trim().toLowerCase();
    const matched = teams.find(
      (t) =>
        t.id.toLowerCase() === clean ||
        t.code.toLowerCase() === clean ||
        t.name.toLowerCase() === clean
    );
    if (matched) return matched.id;
  }

  const teamName = resolveUserTeam(user, teams);
  const matched = teams.find(
    (t) => t.code.toLowerCase() === teamName.toLowerCase() || t.name.toLowerCase() === teamName.toLowerCase()
  );
  return matched?.id || teamName.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
}

/**
 * Helper to determine team display code/name from user object
 */
export function resolveUserTeam(
  user: { team?: string; teamId?: string; department?: string; profileCode?: string },
  teams: TeamDefinition[] = DEFAULT_TEAMS
): string {
  if (user.teamId) {
    const matched = teams.find((t) => t.id.toLowerCase() === user.teamId!.trim().toLowerCase());
    if (matched) return matched.code;
  }

  if (user.team) {
    const clean = user.team.trim();
    const lower = clean.toLowerCase();
    if (clean === 'IT' || clean === 'SMM' || clean === 'Operations' || clean === 'Leadership') {
      return clean;
    }
    const matched = teams.find(
      (t) =>
        t.id.toLowerCase() === lower ||
        t.code.toLowerCase() === lower ||
        t.name.toLowerCase() === lower
    );
    if (matched) return matched.code;
    return clean;
  }

  const dept = (user.department || '').toLowerCase();
  // Check dynamic teams first if department matches a team name/code
  for (const t of teams) {
    if (t.id !== 'it' && t.id !== 'smm') {
      if (dept === t.name.toLowerCase() || dept === t.code.toLowerCase() || dept.includes(t.code.toLowerCase())) {
        return t.code;
      }
    }
  }

  if (dept.includes('it') || dept.includes('tech') || dept.includes('dev') || dept.includes('engineer') || dept.includes('cloud') || dept.includes('support') || dept.includes('software')) {
    return 'IT';
  }
  if (dept.includes('leadership') || dept.includes('super')) {
    return 'Leadership';
  }
  if (dept.includes('ops') || dept.includes('operation')) {
    return 'Operations';
  }
  return 'SMM';
}

/**
 * Helper to determine profile code from user object
 * IT profiles: PR, WR, HW
 * SMM profiles: RR, DR
 * Plus any custom configured profiles
 */
export function resolveUserProfileCode(
  user: {
    profileCode?: ProfileCode;
    team?: string;
    teamId?: string;
    department?: string;
  },
  teams: TeamDefinition[] = DEFAULT_TEAMS,
  profiles: ProfileDefinitionConfig[] = DEFAULT_PROFILE_DEFINITIONS
): ProfileCode {
  if (user.profileCode && user.profileCode.trim()) {
    const upper = user.profileCode.trim().toUpperCase();
    if (
      upper === 'PR' ||
      upper === 'WR' ||
      upper === 'HW' ||
      upper === 'RR' ||
      upper === 'DR' ||
      profiles.some((p) => p.code.toUpperCase() === upper)
    ) {
      return upper;
    }
    return upper;
  }

  const team = resolveUserTeam(user, teams);
  const teamId = resolveUserTeamId(user, teams);
  const dept = (user.department || '').toLowerCase();

  // Check custom team profiles first
  const teamProfiles = profiles.filter((p) => p.teamId.toLowerCase() === teamId.toLowerCase() && p.isActive !== false);
  if (teamProfiles.length > 0 && team !== 'IT' && team !== 'SMM') {
    const matched = teamProfiles.find((p) => dept.includes(p.code.toLowerCase()) || dept.includes(p.name.toLowerCase()));
    return matched?.code || teamProfiles[0].code;
  }

  if (team === 'IT') {
    if (dept.includes('wr') || dept.includes('web') || dept.includes('frontend') || dept.includes('fullstack')) {
      return 'WR';
    }
    if (dept.includes('hw') || dept.includes('hardware') || dept.includes('cloud') || dept.includes('infra') || dept.includes('devops')) {
      return 'HW';
    }
    return 'PR';
  } else {
    if (dept.includes('dr') || dept.includes('direct') || dept.includes('conversion') || dept.includes('paid') || dept.includes('ad')) {
      return 'DR';
    }
    return 'RR';
  }
}

/**
 * Calculate Profile-Wise, Team-Wise, and Overall Revenue Breakdown
 * with automatic 20% platform charge deduction at month end.
 */
export function calculateMonthEndRevenueSummary(
  summaries: MemberPerformanceSummary[],
  platformFeePercent: number = 20,
  teams: TeamDefinition[] = DEFAULT_TEAMS,
  profiles: ProfileDefinitionConfig[] = DEFAULT_PROFILE_DEFINITIONS
): MonthEndRevenueSummary {
  const feeRate = platformFeePercent / 100; // 0.20

  const itSummaries = summaries.filter((m) => (m.team || '').toUpperCase() === 'IT');
  const smmSummaries = summaries.filter((m) => (m.team || '').toUpperCase() === 'SMM' || m.team === 'Operations');

  const itGross = itSummaries.reduce((s, m) => s + m.revenueGenerated, 0);
  const smmGross = smmSummaries.reduce((s, m) => s + m.revenueGenerated, 0);

  const buildProfileItem = (
    code: ProfileCode,
    label: string,
    fullName: string,
    teamCode: string,
    teamGross: number
  ): ProfileRevenueItem => {
    const matched = summaries.filter(
      (m) =>
        (m.profileCode || '').toUpperCase() === code.toUpperCase() &&
        ((m.team || '').toUpperCase() === teamCode.toUpperCase() ||
          (teamCode.toUpperCase() === 'SMM' && m.team === 'Operations'))
    );
    const memberCount = matched.length;
    const projectCount = matched.reduce((s, m) => s + m.projectClosed, 0);
    const grossRevenue = matched.reduce((s, m) => s + m.revenueGenerated, 0);
    const platformFeeAmount = Math.round(grossRevenue * feeRate * 100) / 100;
    const finalNetRevenue = Math.round((grossRevenue - platformFeeAmount) * 100) / 100;
    const contributionPct = teamGross > 0 ? Math.round((grossRevenue / teamGross) * 1000) / 10 : 0;

    return {
      profileCode: code,
      label,
      fullName,
      team: teamCode,
      memberCount,
      projectCount,
      grossRevenue,
      platformFeeRate: feeRate,
      platformFeeAmount,
      platformFee: platformFeeAmount,
      finalNetRevenue,
      netRevenue: finalNetRevenue,
      contributionPct,
    };
  };

  // Core built-in Profile Items
  const prItem = buildProfileItem('PR', 'PR', 'PR Profile', 'IT', itGross);
  const wrItem = buildProfileItem('WR', 'WR', 'WR Profile', 'IT', itGross);
  const hwItem = buildProfileItem('HW', 'HW', 'HW Profile', 'IT', itGross);
  const rrItem = buildProfileItem('RR', 'RR', 'RR Profile', 'SMM', smmGross);
  const drItem = buildProfileItem('DR', 'DR', 'DR Profile', 'SMM', smmGross);

  const profilesMap: Record<string, ProfileRevenueItem> = {
    PR: prItem,
    WR: wrItem,
    HW: hwItem,
    RR: rrItem,
    DR: drItem,
  };

  const buildTeamGroup = (teamDef: TeamDefinition, teamSummaries: MemberPerformanceSummary[]): TeamRevenueGroup => {
    const tGross = teamSummaries.reduce((s, m) => s + m.revenueGenerated, 0);
    const tMembers = teamSummaries.length;
    const tProjects = teamSummaries.reduce((s, m) => s + m.projectClosed, 0);
    const tFee = Math.round(tGross * feeRate * 100) / 100;
    const tNet = Math.round((tGross - tFee) * 100) / 100;

    const teamProfiles = profiles.filter(
      (p) =>
        p.teamId.toLowerCase() === teamDef.id.toLowerCase() ||
        p.teamId.toLowerCase() === teamDef.code.toLowerCase()
    );

    const profItems = teamProfiles.map((p) => {
      const item = buildProfileItem(p.code, p.code, p.fullName || p.name, teamDef.code, tGross);
      profilesMap[p.code] = item;
      return item;
    });

    return {
      team: teamDef.code,
      teamName:
        teamDef.id === 'it'
          ? 'IT Engineering Division'
          : teamDef.id === 'smm'
          ? 'SMM Strategy Division'
          : teamDef.name,
      memberCount: tMembers,
      activeMembers: tMembers,
      projectCount: tProjects,
      totalProjects: tProjects,
      grossRevenue: tGross,
      platformFeeRate: feeRate,
      platformFeeAmount: tFee,
      platformFee: tFee,
      finalNetRevenue: tNet,
      netRevenue: tNet,
      profiles: profItems,
    };
  };

  const itTeamDef = teams.find((t) => t.id === 'it' || t.code === 'IT') || DEFAULT_TEAMS[0];
  const smmTeamDef = teams.find((t) => t.id === 'smm' || t.code === 'SMM') || DEFAULT_TEAMS[1];

  const itRevenue = buildTeamGroup(itTeamDef, itSummaries);
  if (itRevenue.profiles.length === 0) {
    itRevenue.profiles = [prItem, wrItem, hwItem];
  }

  const smmRevenue = buildTeamGroup(smmTeamDef, smmSummaries);
  if (smmRevenue.profiles.length === 0) {
    smmRevenue.profiles = [rrItem, drItem];
  }

  const dynamicTeams: TeamRevenueGroup[] = [itRevenue, smmRevenue];
  for (const t of teams) {
    if (t.id === 'it' || t.id === 'smm' || t.code.toUpperCase() === 'IT' || t.code.toUpperCase() === 'SMM') {
      continue;
    }
    const tSummaries = summaries.filter(
      (m) =>
        (m.teamId || '').toLowerCase() === t.id.toLowerCase() ||
        (m.team || '').toLowerCase() === t.code.toLowerCase()
    );
    dynamicTeams.push(buildTeamGroup(t, tSummaries));
  }

  // Overall Grand Total across all summaries
  const grandGross = summaries.reduce((s, m) => s + m.revenueGenerated, 0);
  const grandProjects = summaries.reduce((s, m) => s + m.projectClosed, 0);
  const grandPlatformFee = Math.round(grandGross * feeRate * 100) / 100;
  const grandNet = Math.round((grandGross - grandPlatformFee) * 100) / 100;

  const grandTotal = {
    memberCount: summaries.length,
    projectCount: grandProjects,
    grossRevenue: grandGross,
    platformFeeRate: feeRate,
    platformFeeAmount: grandPlatformFee,
    finalNetRevenue: grandNet,
  };

  return {
    platformFeePercent,
    totalGrossRevenue: grandGross,
    totalPlatformFee: grandPlatformFee,
    totalNetRevenue: grandNet,
    itTeam: itRevenue,
    smmTeam: smmRevenue,
    itRevenue,
    smmRevenue,
    dynamicTeams,
    grandTotal,
    profiles: profilesMap,
    profileBreakdown: profilesMap,
  };
}

/**
 * Calculate team statistics summary for a subset of members
 */
function computeTeamStats(summaries: MemberPerformanceSummary[]): TeamStatsSummary {
  const totalMembers = summaries.length;
  const totalProjects = summaries.reduce((s, m) => s + m.projectClosed, 0);
  const totalRevenue = summaries.reduce((s, m) => s + m.revenueGenerated, 0);
  const totalUpsells = summaries.reduce((s, m) => s + m.upsells, 0);
  const validRatings = summaries.filter((m) => m.clientRating > 0);
  const avgClientRating =
    validRatings.length > 0
      ? validRatings.reduce((s, m) => s + m.clientRating, 0) / validRatings.length
      : 0;
  const totalFollowups = summaries.reduce((s, m) => s + m.followupsCompleted, 0);
  const totalRepeatClients = summaries.reduce((s, m) => s + m.repeatClients, 0);
  const avgTeamScore =
    totalMembers > 0
      ? summaries.reduce((s, m) => s + m.finalScore, 0) / totalMembers
      : 0;

  return {
    totalMembers,
    totalProjects,
    totalRevenue,
    totalUpsells,
    avgClientRating,
    totalFollowups,
    totalRepeatClients,
    avgTeamScore,
  };
}

/**
 * Sort summaries according to strict tie-breaking rules
 */
function sortRankings(summaries: MemberPerformanceSummary[]): MemberPerformanceSummary[] {
  return [...summaries].sort((a, b) => {
    // 1. Final Score DESC (with float precision)
    const scoreDiff = b.finalScore - a.finalScore;
    if (Math.abs(scoreDiff) > 0.0001) {
      return scoreDiff;
    }
    // 2. Higher Revenue DESC
    if (b.revenueGenerated !== a.revenueGenerated) {
      return b.revenueGenerated - a.revenueGenerated;
    }
    // 3. Higher Repeat Clients DESC
    if (b.repeatClients !== a.repeatClients) {
      return b.repeatClients - a.repeatClients;
    }
    // 4. Higher Client Rating DESC
    if (b.clientRating !== a.clientRating) {
      return b.clientRating - a.clientRating;
    }
    // 5. Higher Projects Closed DESC
    if (b.projectClosed !== a.projectClosed) {
      return b.projectClosed - a.projectClosed;
    }
    return 0;
  });
}

/**
 * Assign sequential ranks and mark ties
 */
function applyRanks(summaries: MemberPerformanceSummary[], isTeamRank = false): void {
  for (let i = 0; i < summaries.length; i++) {
    if (i > 0) {
      const prev = summaries[i - 1];
      const curr = summaries[i];
      const isIdentical =
        Math.abs(curr.finalScore - prev.finalScore) < 0.0001 &&
        curr.revenueGenerated === prev.revenueGenerated &&
        curr.repeatClients === prev.repeatClients &&
        curr.clientRating === prev.clientRating &&
        curr.projectClosed === prev.projectClosed;

      if (isIdentical) {
        if (isTeamRank) {
          curr.teamRank = prev.teamRank;
        } else {
          curr.rank = prev.rank;
          curr.isTie = true;
          prev.isTie = true;
        }
      } else {
        if (isTeamRank) {
          curr.teamRank = i + 1;
        } else {
          curr.rank = i + 1;
        }
      }
    } else {
      if (isTeamRank) {
        summaries[i].teamRank = 1;
      } else {
        summaries[i].rank = 1;
      }
    }
  }
}

/**
 * Calculate full Leaderboard with multi-tier tie-breakers:
 * 1. Final Score DESC
 * 2. Higher Revenue DESC
 * 3. Higher Repeat Clients DESC
 * 4. Higher Client Rating DESC
 * 5. Higher Projects Closed DESC
 */
export function calculateLeaderboard(
  users: UserProfile[],
  records: PerformanceRecord[],
  kpis: KPIConfig[] = DEFAULT_KPIS,
  settings: AppSettings = DEFAULT_SETTINGS,
  filterMonth?: string,
  filterYear?: number,
  filterPeriodId?: string,
  filterTeam: TeamType = 'all',
  teams?: TeamDefinition[],
  profiles?: ProfileDefinitionConfig[]
): LeaderboardData {
  const resolvedTeams = resolveTeamsList(teams || settings.teams, users);
  const resolvedProfiles = resolveProfilesList(profiles || settings.profiles, resolvedTeams, users);

  // Include active team members + active non-admin PM/hybrid custom role employees
  const eligibleUsers = users.filter((u) => {
    if (u.status !== 'active') return false;
    if (u.role === 'team_member') return true;
    // Allow custom employee roles explicitly assigned to PM or Both (never admins/super_admins/viewers/pure sales)
    const r = (u.role || '').toLowerCase();
    if (r === 'super_admin' || r === 'admin' || r === 'viewer' || r === 'sales_member') return false;
    return u.moduleAssignment === 'pm' || u.moduleAssignment === 'both';
  });

  const allSummaries: MemberPerformanceSummary[] = eligibleUsers.map((user) => {
    // Filter records for this user
    let userRecords = records.filter((r) => r.userId === user.uid || r.userId === user.userId);

    if (filterMonth) {
      userRecords = userRecords.filter((r) => r.month.toLowerCase() === filterMonth.toLowerCase());
    }
    if (filterYear) {
      userRecords = userRecords.filter((r) => r.year === filterYear);
    }
    if (filterPeriodId && filterPeriodId !== 'all') {
      userRecords = userRecords.filter((r) => r.periodId === filterPeriodId);
    }

    const userTeam = resolveUserTeam(user, resolvedTeams);
    const userTeamId = resolveUserTeamId(user, resolvedTeams);
    const matchedTeamObj = resolvedTeams.find((t) => t.id === userTeamId);
    const userProfileCode = resolveUserProfileCode(
      {
        profileCode: user.profileCode,
        team: userTeam,
        teamId: userTeamId,
        department: user.department,
      },
      resolvedTeams,
      resolvedProfiles
    );

    const {
      totals,
      dynamicMetricTotals,
      applicableKpiIds,
      weeksSubmitted,
      breakdown,
      finalScore,
      finalScoreDisplay,
      overallAchievement,
    } = aggregateMemberRecords(
      userRecords,
      kpis,
      settings,
      {
        month: filterMonth || 'August',
        year: filterYear || 2026,
        periodId: filterPeriodId,
        team: userTeam,
        teamId: userTeamId,
        profileCode: userProfileCode,
        isWeekly: filterPeriodId !== undefined && filterPeriodId !== 'all',
      },
      {
        team: userTeam,
        teamId: userTeamId,
        department: user.department,
        profileCode: userProfileCode,
      },
      resolvedTeams
    );

    return {
      userId: user.uid || user.userId,
      userName: user.name,
      userRole: user.role,
      userStatus: user.status,
      avatarUrl: user.avatarUrl,
      department: user.department || matchedTeamObj?.name || (userTeam === 'IT' ? 'IT Solutions' : 'SMM Strategy'),
      team: userTeam,
      teamId: userTeamId,
      teamName: matchedTeamObj?.name || `${userTeam} Team`,
      profileCode: userProfileCode,
      month: filterMonth || 'August',
      year: filterYear || 2026,
      periodId: filterPeriodId,
      projectClosed: totals.projectClosed,
      revenueGenerated: totals.revenueGenerated,
      upsells: totals.upsells,
      clientRating: totals.clientRating,
      followupsCompleted: totals.followupsCompleted,
      repeatClients: totals.repeatClients,
      dynamicMetricTotals,
      applicableKpiIds,
      weeksSubmitted,
      breakdown,
      finalScore,
      finalScoreDisplay,
      achievementPercentage: overallAchievement,
      rank: 0,
      performanceBand: getPerformanceBand(finalScore, settings),
    };
  });

  // Sort overall
  const sortedAll = sortRankings(allSummaries);
  applyRanks(sortedAll, false);

  // Group by IT Team & SMM Team + All Dynamic Teams
  const itSummaries = sortRankings(sortedAll.filter((m) => (m.team || '').toUpperCase() === 'IT'));
  applyRanks(itSummaries, true);

  const smmSummaries = sortRankings(sortedAll.filter((m) => (m.team || '').toUpperCase() === 'SMM' || m.team === 'Operations'));
  applyRanks(smmSummaries, true);

  const itTeamStats = computeTeamStats(itSummaries);
  const smmTeamStats = computeTeamStats(smmSummaries);
  const overallTeamStats = computeTeamStats(sortedAll);

  const hasSubmissions = (m?: MemberPerformanceSummary) => Boolean(m && m.weeksSubmitted > 0 && m.finalScore > 0);
  const itWinner = hasSubmissions(itSummaries[0]) ? itSummaries[0] : undefined;
  const smmWinner = hasSubmissions(smmSummaries[0]) ? smmSummaries[0] : undefined;

  const teamStatsMap: Record<string, TeamStatsSummary> = {
    it: itTeamStats,
    smm: smmTeamStats,
  };
  const teamRankingsMap: Record<string, MemberPerformanceSummary[]> = {
    it: itSummaries,
    smm: smmSummaries,
  };
  const teamWinnersMap: Record<string, MemberPerformanceSummary | undefined> = {
    it: itWinner,
    smm: smmWinner,
  };

  for (const t of resolvedTeams) {
    const tid = t.id.toLowerCase();
    if (tid === 'it' || tid === 'smm') continue;
    const tList = sortRankings(
      sortedAll.filter(
        (m) =>
          (m.teamId || '').toLowerCase() === tid ||
          (m.team || '').toLowerCase() === t.code.toLowerCase()
      )
    );
    applyRanks(tList, true);
    teamRankingsMap[tid] = tList;
    teamStatsMap[tid] = computeTeamStats(tList);
    teamWinnersMap[tid] = hasSubmissions(tList[0]) ? tList[0] : undefined;
  }

  // Compute comprehensive Month-End Revenue Breakdown with -20% platform charge
  const revenueSummary = calculateMonthEndRevenueSummary(sortedAll, 20, resolvedTeams, resolvedProfiles);

  // Choose the active dataset based on filterTeam
  let activeRankings: MemberPerformanceSummary[];
  let activeStats: TeamStatsSummary;
  let activeWinner: MemberPerformanceSummary | undefined;
  let activeTop3: MemberPerformanceSummary[];

  const filterTeamLower = (filterTeam || 'all').trim().toLowerCase();
  if (filterTeamLower === 'all') {
    activeRankings = sortedAll;
    activeStats = overallTeamStats;
    activeWinner = hasSubmissions(sortedAll[0]) ? sortedAll[0] : undefined;
    activeTop3 = sortedAll.slice(0, 3);
  } else if (filterTeamLower === 'it') {
    activeRankings = itSummaries;
    activeStats = itTeamStats;
    activeWinner = itWinner;
    activeTop3 = itSummaries.slice(0, 3);
  } else if (filterTeamLower === 'smm') {
    activeRankings = smmSummaries;
    activeStats = smmTeamStats;
    activeWinner = smmWinner;
    activeTop3 = smmSummaries.slice(0, 3);
  } else {
    const matchedTeam = resolvedTeams.find(
      (t) =>
        t.id.toLowerCase() === filterTeamLower ||
        t.code.toLowerCase() === filterTeamLower ||
        t.name.toLowerCase() === filterTeamLower
    );
    const key = matchedTeam ? matchedTeam.id.toLowerCase() : filterTeamLower;
    const dynRankings = teamRankingsMap[key] || sortRankings(
      sortedAll.filter(
        (m) =>
          (m.teamId || '').toLowerCase() === filterTeamLower ||
          (m.team || '').toLowerCase() === filterTeamLower
      )
    );
    activeRankings = dynRankings;
    activeStats = teamStatsMap[key] || computeTeamStats(dynRankings);
    activeWinner = hasSubmissions(dynRankings[0]) ? dynRankings[0] : undefined;
    activeTop3 = dynRankings.slice(0, 3);
  }

  return {
    month: filterMonth || 'August',
    year: filterYear || 2026,
    periodFilter: filterPeriodId || 'all',
    teamFilter: filterTeam,
    rankings: activeRankings,
    winner: activeWinner,
    top3: activeTop3,
    teamStats: activeStats,
    averageScore: activeStats.avgTeamScore.toFixed(2),
    itTeamStats,
    smmTeamStats,
    itRankings: itSummaries,
    smmRankings: smmSummaries,
    itWinner,
    smmWinner,
    teamStatsMap,
    teamRankingsMap,
    teamWinnersMap,
    revenueSummary,
  };
}
