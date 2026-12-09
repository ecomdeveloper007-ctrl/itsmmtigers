import { TeamVisibilityMode, UserPermissionOverride } from './permissions';

export type UserRole = 'super_admin' | 'admin' | 'team_member' | 'sales_member' | 'viewer' | string;

export type UserStatus = 'active' | 'disabled' | 'pending_approval' | 'rejected';

export type TeamType = string;

// IT Team Profile Codes: PR, WR, HW
export type ITProfileCode = 'PR' | 'WR' | 'HW';

// SMM Team Profile Codes: RR, DR
export type SMMProfileCode = 'RR' | 'DR';

export type ProfileCode = string;

export interface TeamDefinition {
  id: string; // e.g. 'it', 'smm', 'seo', 'development'
  code: string; // e.g. 'IT', 'SMM', 'SEO'
  name: string; // e.g. 'IT Team', 'SEO Team'
  description?: string;
  color?: string; // e.g. 'blue', 'purple', 'emerald', 'amber', 'cyan', 'rose'
  managerId?: string;
  managerName?: string;
  isActive: boolean;
  isSystem?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProfileDefinitionConfig {
  code: string; // e.g. 'PR', 'WR', 'HW', 'RR', 'DR', or custom code
  name: string; // short label e.g. 'PR Profile'
  fullName: string;
  teamId: string; // matches TeamDefinition.id or TeamDefinition.code
  teamName?: string;
  description?: string;
  isActive: boolean;
  isSystem?: boolean;
  color?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProfileDefinition {
  code: ProfileCode;
  label: string;
  fullName: string;
  title: string;
  team: string;
  description: string;
  badgeBg: string;
  badgeText: string;
  borderColor: string;
}

export const IT_PROFILES: ProfileDefinition[] = [
  {
    code: 'PR',
    label: 'PR',
    fullName: 'PR Profile',
    title: 'PR Profile',
    team: 'IT',
    description: 'IT PR, Solutions & Product Delivery',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    borderColor: 'border-blue-200',
  },
  {
    code: 'WR',
    label: 'WR',
    fullName: 'WR Profile',
    title: 'WR Profile',
    team: 'IT',
    description: 'IT Web Architecture & Engineering',
    badgeBg: 'bg-cyan-50',
    badgeText: 'text-cyan-700',
    borderColor: 'border-cyan-200',
  },
  {
    code: 'HW',
    label: 'HW',
    fullName: 'HW Profile',
    title: 'HW Profile',
    team: 'IT',
    description: 'IT Hardware, Cloud & Infrastructure',
    badgeBg: 'bg-indigo-50',
    badgeText: 'text-indigo-700',
    borderColor: 'border-indigo-200',
  },
];

export const SMM_PROFILES: ProfileDefinition[] = [
  {
    code: 'RR',
    label: 'RR',
    fullName: 'RR Profile',
    title: 'RR Profile',
    team: 'SMM',
    description: 'SMM Retainers & Audience Reach',
    badgeBg: 'bg-purple-50',
    badgeText: 'text-purple-700',
    borderColor: 'border-purple-200',
  },
  {
    code: 'DR',
    label: 'DR',
    fullName: 'DR Profile',
    title: 'DR Profile',
    team: 'SMM',
    description: 'SMM Direct Response & Conversions',
    badgeBg: 'bg-pink-50',
    badgeText: 'text-pink-700',
    borderColor: 'border-pink-200',
  },
];

export const ALL_PROFILES_LIST: ProfileDefinition[] = [...IT_PROFILES, ...SMM_PROFILES];

export const ALL_PROFILES: Record<string, ProfileDefinition> = {
  PR: IT_PROFILES[0],
  WR: IT_PROFILES[1],
  HW: IT_PROFILES[2],
  RR: SMM_PROFILES[0],
  DR: SMM_PROFILES[1],
};

export const PROFILE_DEPARTMENT_PRESETS: Record<string, string[]> = {
  PR: [
    'IT Solutions & Product Delivery (PR)',
    'IT Client Solutions & Delivery',
    'IT Technical Management (PR)',
    'IT Solutions Engineering',
    'IT Team - PR Profile',
  ],
  WR: [
    'IT Web Architecture & Engineering (WR)',
    'IT Full-Stack Web Development',
    'IT Frontend & Web Systems',
    'IT Web Applications (WR)',
    'IT Team - WR Profile',
  ],
  HW: [
    'IT Hardware & Cloud Infrastructure (HW)',
    'IT DevOps & Cloud Systems',
    'IT Server Operations & Hardware',
    'IT Systems & Infra (HW)',
    'IT Team - HW Profile',
  ],
  RR: [
    'SMM Retainers & Audience Reach (RR)',
    'SMM Social Management & Growth',
    'SMM Brand & Community Retainers',
    'SMM Retainer Strategy (RR)',
    'SMM Team - RR Profile',
  ],
  DR: [
    'SMM Direct Response & Conversions (DR)',
    'SMM Performance Marketing & Ads',
    'SMM Paid Acquisition & Funnels',
    'SMM Conversion Optimization (DR)',
    'SMM Team - DR Profile',
  ],
};

export function getDefaultDepartmentForProfile(profileCode: ProfileCode): string {
  return PROFILE_DEPARTMENT_PRESETS[profileCode]?.[0] || `${profileCode} Profile`;
}

export function getAllDepartmentPresets(): { profileCode: ProfileCode; team: string; department: string }[] {
  const result: { profileCode: ProfileCode; team: string; department: string }[] = [];
  (['PR', 'WR', 'HW', 'RR', 'DR'] as ProfileCode[]).forEach((code) => {
    const team = ['PR', 'WR', 'HW'].includes(code) ? 'IT' : 'SMM';
    (PROFILE_DEPARTMENT_PRESETS[code] || []).forEach((dept) => {
      result.push({ profileCode: code, team, department: dept });
    });
  });
  return result;
}

export type ModuleAssignment = 'pm' | 'sales' | 'both';

export interface UserProfile {
  uid: string;
  userId: string; // e.g., 'prakash.choudhary' or 'divya.bhardwaj'
  authUid?: string;
  legacyDocId?: string;
  legacyUid?: string;
  authProvider?: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  password?: string;
  avatarUrl?: string;
  department?: string;
  team?: string;
  teamId?: string;
  profileCode?: ProfileCode;
  assignedTeams?: string[];
  assignedProfiles?: string[];
  managerId?: string;
  managerName?: string;
  moduleAssignment?: ModuleAssignment;
  salesDepartment?: string;
  salesProfileCode?: string;
  salesAssignedProfiles?: string[];
  permissionOverride?: UserPermissionOverride;
  leaderboardVisibilityMode?: TeamVisibilityMode;
  visibleLeaderboardTeams?: string[];
  joiningDate?: string;
  lastLogin?: string;
  registrationNotes?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export type KPIScoringMethod =
  | 'percentage_capped'
  | 'percentage_uncapped'
  | 'higher_is_better_linear'
  | 'lower_is_better'
  | 'rating_scale'
  | 'binary_target';

export type KPIStatus = 'active' | 'inactive' | 'archived';

export type KPIType = 'positive' | 'negative';

export type NegativeKPICalculationType = 'per_occurrence' | 'fixed_deduction' | 'percentage';

export type NegativeKPICategory = 'cancellation' | 'review' | 'other';

export interface KPIConfig {
  id: string;
  name: string;
  key: string;
  kpiType?: KPIType; // defaults to 'positive'
  negativeCategory?: NegativeKPICategory; // 'cancellation' | 'review' | 'other'
  calculationType?: NegativeKPICalculationType; // 'per_occurrence' | 'fixed_deduction' | 'percentage'
  penaltyPoints?: number; // points deducted per occurrence, fixed amount, or percentage
  maxPenalty?: number; // optional cap (>0 caps penalty deduction per submission)
  weight: number; // e.g. 20 for 20% (positive KPIs only; 0 for negative KPIs)
  defaultTarget: number; // default monthly target
  weeklyTarget?: number; // default weekly target (e.g. defaultTarget / 4)
  dailyTarget?: number; // optional explicit daily target
  itMonthlyTarget?: number; // target for IT team
  smmMonthlyTarget?: number; // target for SMM team
  itWeeklyTarget?: number; // weekly target for IT team
  smmWeeklyTarget?: number; // weekly target for SMM team
  teamTargets?: Record<string, number>; // dynamic team monthly targets keyed by team id/code lowercase
  teamWeeklyTargets?: Record<string, number>; // dynamic team weekly targets keyed by team id/code lowercase
  teamDailyTargets?: Record<string, number>; // dynamic team daily targets keyed by team id/code lowercase
  profileTargets?: Record<string, number>; // profile monthly targets keyed by profileCode uppercase
  profileWeeklyTargets?: Record<string, number>; // profile weekly targets keyed by profileCode uppercase
  profileDailyTargets?: Record<string, number>; // profile daily targets keyed by profileCode uppercase
  unit: string; // e.g. 'projects', '$', 'rating', 'clients', 'upsells', 'orders', 'reviews'
  isCurrency?: boolean;
  isRating?: boolean;
  min: number;
  max?: number;
  active: boolean;
  status?: KPIStatus; // 'active' | 'inactive' | 'archived'
  assignedTeams?: string[]; // empty or ['all'] = all teams; otherwise team ids/codes
  assignedProfiles?: string[]; // empty or ['all'] = all profiles; otherwise profile codes
  scoringMethod?: KPIScoringMethod;
  description?: string;
  order: number;
  periodTargets?: Record<string, number>; // key: "month_August_2026", "period_2026-08-w1", "daily_2026-12-04", etc.
  createdAt?: string;
  updatedAt?: string;
  archivedAt?: string;
}

export type PMPeriodType = 'daily' | 'weekly' | 'monthly';

export type RecordApprovalStatus = 'pending' | 'approved' | 'rejected';

export type PeriodStatus = 'active' | 'locked' | 'completed';

export interface PerformancePeriod {
  id: string; // e.g., '2026-08-w1', 'daily_2026-12-04', 'monthly_2026_december'
  periodType?: PMPeriodType; // defaults to 'weekly' for historical records
  entryDate?: string; // YYYY-MM-DD when periodType === 'daily'
  month: string; // e.g., 'August'
  year: number; // e.g., 2026
  weekName: string; // e.g., 'Week 1', or 'Daily (04 Dec 2026)', or 'Full Month'
  weekNumber: number; // 1, 2, 3, 4, 5... (0 for monthly/daily locks)
  startDate: string;
  endDate: string;
  status: PeriodStatus;
  isManual?: boolean; // flag indicating if the period was manually added
  createdAt: string;
}

export interface KPISnapshotEntry {
  kpiId: string;
  key: string;
  name: string;
  unit: string;
  weight: number;
  target: number;
  scoringMethod?: KPIScoringMethod;
  actual: number;
  score: number;
}

export interface NegativeKPISnapshotEntry {
  kpiId: string;
  key: string;
  name: string;
  category: NegativeKPICategory;
  calculationType: NegativeKPICalculationType;
  count: number;
  penaltyPoints: number;
  maxPenalty?: number;
  penaltyDeducted: number;
}

export interface NegativeKPIScoreBreakdown {
  kpiId: string;
  kpiKey: string;
  kpiName: string;
  category: NegativeKPICategory;
  calculationType: NegativeKPICalculationType;
  count: number;
  penaltyPoints: number;
  maxPenalty?: number;
  penaltyDeducted: number;
  unit?: string;
}

export interface PerformanceRecord {
  id: string;
  userId: string;
  userName: string;
  teamId?: string;
  teamName?: string;
  department?: string;
  profileCode?: ProfileCode;
  entryType?: PMPeriodType; // defaults to 'weekly' for existing historical records
  entryDate?: string; // YYYY-MM-DD (required for Daily entries)
  startDate?: string; // YYYY-MM-DD start boundary of the entry period
  endDate?: string; // YYYY-MM-DD end boundary of the entry period
  periodId: string;
  month: string;
  year: number;
  weekName: string;
  projectClosed: number;
  revenueGenerated: number;
  upsells: number;
  clientRating: number;
  followupsCompleted: number;
  repeatClients: number;
  metrics?: Record<string, number>; // dynamic KPI values keyed by kpi.key / kpi.id
  kpiSnapshot?: KPISnapshotEntry[]; // preserved historical positive KPI targets & weights
  negativeMetrics?: Record<string, number>; // counts keyed by negative kpi.key / kpi.id
  negativeKpiSnapshot?: NegativeKPISnapshotEntry[]; // preserved historical negative KPI penalty rules & deductions
  positiveScore?: number; // exact positive KPI score before negative deductions
  cancellationPenalty?: number;
  reviewPenalty?: number;
  otherPenalty?: number;
  totalPenalty?: number;
  finalScore?: number; // max(0, positiveScore - totalPenalty)
  approvalStatus?: RecordApprovalStatus;
  approvedBy?: string;
  approvedAt?: string;
  isLocked?: boolean;
  notes?: string;
  submittedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface KPIScoreBreakdown {
  kpiId: string;
  kpiKey?: string;
  kpiName: string;
  unit?: string;
  scoringMethod?: KPIScoringMethod;
  actual: number;
  target: number;
  weight: number;
  achievementPercentage: number; // Capped at 100% (or uncapped if method allows)
  rawAchievementPercentage: number; // Before capping
  score: number;
}

export interface MemberPerformanceSummary {
  userId: string;
  userName: string;
  userRole: UserRole;
  userStatus: UserStatus;
  avatarUrl?: string;
  department?: string;
  team?: string;
  teamId?: string;
  teamName?: string;
  profileCode?: ProfileCode;
  month: string;
  year: number;
  periodId?: string; // If filtered by specific week
  periodType?: PMPeriodType;
  entryDate?: string;
  // Aggregated totals
  projectClosed: number;
  revenueGenerated: number;
  upsells: number;
  clientRating: number; // Average rating
  followupsCompleted: number;
  repeatClients: number;
  dynamicMetricTotals?: Record<string, number>;
  applicableKpiIds?: string[];
  // Submissions count
  weeksSubmitted: number;
  entriesSubmitted?: number;
  // Calculated metrics
  breakdown: Record<string, KPIScoreBreakdown>;
  positiveScore: number;
  positiveScoreDisplay: string;
  cancellationPenalty: number;
  reviewPenalty: number;
  otherPenalty: number;
  totalPenalty: number;
  negativeMetricsTotals?: Record<string, number>;
  negativeBreakdown?: NegativeKPIScoreBreakdown[];
  finalScore: number; // Exact float (bounded [0, positiveScore])
  finalScoreDisplay: string; // e.g., "68.02"
  achievementPercentage: number; // Overall average achievement %
  rank: number;
  teamRank?: number;
  isTie?: boolean;
  performanceBand: 'Excellent' | 'Very Good' | 'Good' | 'Needs Improvement';
}

export interface TeamStatsSummary {
  totalMembers: number;
  totalProjects: number;
  totalRevenue: number;
  totalUpsells: number;
  avgClientRating: number;
  totalFollowups: number;
  totalRepeatClients: number;
  avgTeamScore: number;
}

export interface ProfileRevenueItem {
  profileCode: ProfileCode;
  label: string;
  fullName: string;
  team: string;
  memberCount: number;
  projectCount: number;
  grossRevenue: number;
  platformFeeRate: number; // 0.20 (20%)
  platformFeeAmount: number; // grossRevenue * 0.20
  platformFee: number; // alias for platformFeeAmount
  finalNetRevenue: number; // grossRevenue * 0.80
  netRevenue: number; // alias for finalNetRevenue
  contributionPct: number; // % of team gross revenue
}

export interface TeamRevenueGroup {
  team: string;
  teamName: string;
  memberCount: number;
  activeMembers: number; // alias for memberCount
  projectCount: number;
  totalProjects: number; // alias for projectCount
  grossRevenue: number;
  platformFeeRate: number; // 0.20
  platformFeeAmount: number;
  platformFee: number; // alias for platformFeeAmount
  finalNetRevenue: number;
  netRevenue: number; // alias for finalNetRevenue
  profiles: ProfileRevenueItem[];
}

export interface MonthEndRevenueSummary {
  platformFeePercent: number; // 20
  totalGrossRevenue: number;
  totalPlatformFee: number;
  totalNetRevenue: number;
  itTeam: TeamRevenueGroup;
  smmTeam: TeamRevenueGroup;
  itRevenue: TeamRevenueGroup;
  smmRevenue: TeamRevenueGroup;
  dynamicTeams?: TeamRevenueGroup[];
  grandTotal: {
    memberCount: number;
    projectCount: number;
    grossRevenue: number;
    platformFeeRate: number;
    platformFeeAmount: number;
    finalNetRevenue: number;
  };
  profiles: Record<string, ProfileRevenueItem>;
  profileBreakdown: Record<string, ProfileRevenueItem>;
}

export interface LeaderboardData {
  month: string;
  year: number;
  periodFilter: string; // 'all' or periodId
  periodType?: PMPeriodType;
  dateFilter?: string;
  teamFilter: TeamType;
  rankings: MemberPerformanceSummary[];
  winner?: MemberPerformanceSummary;
  top3: MemberPerformanceSummary[];
  teamStats: TeamStatsSummary;
  averageScore?: string;
  itTeamStats?: TeamStatsSummary;
  smmTeamStats?: TeamStatsSummary;
  itRankings?: MemberPerformanceSummary[];
  smmRankings?: MemberPerformanceSummary[];
  itWinner?: MemberPerformanceSummary;
  smmWinner?: MemberPerformanceSummary;
  teamStatsMap?: Record<string, TeamStatsSummary>;
  teamRankingsMap?: Record<string, MemberPerformanceSummary[]>;
  teamWinnersMap?: Record<string, MemberPerformanceSummary | undefined>;
  revenueSummary?: MonthEndRevenueSummary;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: 'performance' | 'kpi' | 'user' | 'period' | 'settings';
  entityId: string;
  details: string;
  oldValue?: any;
  newValue?: any;
  timestamp: string;
}

export interface AppSettings {
  applicationName: string;
  currency: string;
  currencySymbol: string;
  scoreDecimalPlaces: number;
  achievementCap: number; // default 100
  excellenceThreshold: number; // default 90
  veryGoodThreshold: number; // default 75
  goodThreshold: number; // default 60
  allowMemberEditPastWeeks: boolean;
  branding: {
    tagline: string;
    primaryColor: string;
  };
  teams?: TeamDefinition[];
  profiles?: ProfileDefinitionConfig[];
}

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

export * from './sales';
export * from './permissions';
