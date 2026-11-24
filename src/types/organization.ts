export type DynamicKPIType = 'quantitative' | 'qualitative' | 'binary' | 'milestone' | 'custom';

export type DynamicKPIUnit =
  | 'Number'
  | 'Percentage'
  | 'Currency'
  | 'Hours'
  | 'Rating'
  | 'Yes/No'
  | 'Custom';

export type DynamicKPIScoringMethod =
  | 'linear_capped'
  | 'linear_uncapped'
  | 'threshold'
  | 'binary_pass_fail'
  | 'rating_scale'
  | 'inverse_lower_better';

export type DynamicKPIFrequency = 'daily' | 'weekly' | 'monthly';

export type DynamicKPIStatus = 'active' | 'inactive' | 'archived';

export type EvaluationStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface OrgTeam {
  id: string;
  name: string;
  code: string;
  description: string;
  managerIds: string[]; // User UIDs authorized to manage/evaluate this team
  memberIds: string[]; // User UIDs assigned to this team
  profileIds: string[]; // Associated OrgProfile IDs
  kpiIds: string[]; // Associated DynamicKPIConfig IDs
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface OrgProfile {
  id: string;
  name: string;
  code: string;
  description: string;
  teamId: string; // Associated OrgTeam ID (empty string if unassigned/global)
  teamName?: string;
  teamCode?: string;
  memberIds: string[]; // User UIDs assigned to this profile
  kpiIds: string[]; // Applicable DynamicKPIConfig IDs
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface DynamicKPIConfig {
  id: string;
  name: string;
  description: string;
  teamId: string; // Associated OrgTeam ID
  teamName?: string;
  profileId?: string; // Optional Associated OrgProfile ID
  profileCode?: string;
  kpiType: DynamicKPIType;
  measurementUnit: DynamicKPIUnit;
  customUnitLabel?: string;
  targetValue: number;
  weightage: number; // Percentage (0 - 100)
  scoringMethod: DynamicKPIScoringMethod;
  evaluationFrequency: DynamicKPIFrequency;
  status: DynamicKPIStatus;
  minValue?: number;
  maxValue?: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface EvaluationKPIEntry {
  kpiId: string;
  kpiName: string;
  kpiDescription?: string;
  kpiType: DynamicKPIType;
  measurementUnit: DynamicKPIUnit;
  customUnitLabel?: string;
  scoringMethod: DynamicKPIScoringMethod;
  targetValue: number; // Snapshot of target at evaluation time
  weightage: number; // Snapshot of weightage at evaluation time
  actualValue: number;
  achievementPct: number;
  weightedScore: number;
  notes?: string;
}

export interface IndividualEvaluation {
  id: string;
  employeeId: string; // User uid
  employeeUserId: string; // User userId
  employeeName: string;
  employeeEmail?: string;
  employeeAvatar?: string;
  // Historical snapshot of team and profile at the time of evaluation
  teamId: string;
  teamName: string;
  teamCode: string;
  profileId?: string;
  profileName?: string;
  profileCode?: string;
  // Evaluation Period
  frequency: DynamicKPIFrequency;
  periodLabel: string;
  month: string;
  year: number;
  weekName?: string;
  evaluationDate?: string;
  // KPI Snapshots & Scores
  kpiEntries: EvaluationKPIEntry[];
  totalWeightage: number;
  overallScore: number;
  performanceBand: 'Excellent' | 'Very Good' | 'Good' | 'Needs Improvement';
  // Evaluator & Review Metadata
  evaluatorId: string;
  evaluatorName: string;
  evaluatorRole: string;
  comments: string;
  reviewComments?: string;
  reviewedById?: string;
  reviewedByName?: string;
  status: EvaluationStatus;
  submittedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  createdAt: string;
  updatedAt: string;
}
