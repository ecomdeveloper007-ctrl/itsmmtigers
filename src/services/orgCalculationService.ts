import {
  AppSettings,
  DynamicKPIConfig,
  DynamicKPIFrequency,
  DynamicKPIUnit,
  EvaluationKPIEntry,
} from '../types';
import { DEFAULT_SETTINGS } from './calculationService';

export function roundToDecimals(value: number, decimals = 2): number {
  if (!isFinite(value) || isNaN(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function sanitizeDynamicNumber(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  if (!isFinite(parsed) || isNaN(parsed) || parsed < 0) return 0;
  return parsed;
}

/**
 * Calculate achievement percentage & weighted score for a single Dynamic KPI entry.
 */
export function calculateDynamicKPIScore(
  kpi: Pick<
    DynamicKPIConfig,
    | 'id'
    | 'name'
    | 'description'
    | 'kpiType'
    | 'measurementUnit'
    | 'customUnitLabel'
    | 'scoringMethod'
    | 'targetValue'
    | 'weightage'
    | 'minValue'
    | 'maxValue'
  >,
  rawActualValue: number,
  decimals = 2,
  notes?: string
): EvaluationKPIEntry {
  const actualValue = sanitizeDynamicNumber(rawActualValue);
  const targetValue = sanitizeDynamicNumber(kpi.targetValue);
  const weightage = sanitizeDynamicNumber(kpi.weightage);
  let achievementPct = 0;

  switch (kpi.scoringMethod) {
    case 'linear_capped': {
      if (targetValue <= 0) {
        achievementPct = actualValue > 0 ? 100 : 0;
      } else {
        achievementPct = Math.min(100, Math.max(0, (actualValue / targetValue) * 100));
      }
      break;
    }

    case 'linear_uncapped': {
      if (targetValue <= 0) {
        achievementPct = actualValue > 0 ? 100 : 0;
      } else {
        achievementPct = Math.max(0, (actualValue / targetValue) * 100);
      }
      break;
    }

    case 'threshold': {
      achievementPct = actualValue >= targetValue ? 100 : 0;
      break;
    }

    case 'binary_pass_fail': {
      const passThreshold = targetValue > 0 ? targetValue : 1;
      achievementPct = actualValue >= passThreshold ? 100 : 0;
      break;
    }

    case 'rating_scale': {
      const scaleMax =
        kpi.maxValue && kpi.maxValue > 0
          ? kpi.maxValue
          : targetValue > 0
          ? targetValue
          : 5;
      const bounded = Math.min(scaleMax, Math.max(0, actualValue));
      achievementPct = scaleMax > 0 ? (bounded / scaleMax) * 100 : 0;
      break;
    }

    case 'inverse_lower_better': {
      if (targetValue <= 0) {
        achievementPct = actualValue <= 0 ? 100 : 0;
      } else if (actualValue <= targetValue) {
        achievementPct = 100;
      } else {
        achievementPct = Math.max(0, Math.min(100, (targetValue / actualValue) * 100));
      }
      break;
    }

    default: {
      achievementPct =
        targetValue > 0 ? Math.min(100, Math.max(0, (actualValue / targetValue) * 100)) : 0;
      break;
    }
  }

  const roundedAchievement = roundToDecimals(achievementPct, decimals);
  const weightedScore = roundToDecimals((roundedAchievement * weightage) / 100, decimals);

  return {
    kpiId: kpi.id,
    kpiName: kpi.name,
    kpiDescription: kpi.description || '',
    kpiType: kpi.kpiType,
    measurementUnit: kpi.measurementUnit,
    customUnitLabel: kpi.customUnitLabel,
    scoringMethod: kpi.scoringMethod,
    targetValue,
    weightage,
    actualValue,
    achievementPct: roundedAchievement,
    weightedScore,
    notes: notes || '',
  };
}

/**
 * Calculate overall score and performance band from KPI entries.
 * Never combines scores from different teams.
 */
export function calculateEvaluationSummary(
  entries: EvaluationKPIEntry[],
  settings: AppSettings = DEFAULT_SETTINGS
): {
  totalWeightage: number;
  overallScore: number;
  performanceBand: 'Excellent' | 'Very Good' | 'Good' | 'Needs Improvement';
} {
  const decimals = settings?.scoreDecimalPlaces ?? 2;
  const totalWeightage = roundToDecimals(
    entries.reduce((sum, e) => sum + sanitizeDynamicNumber(e.weightage), 0),
    decimals
  );
  const rawWeightedSum = entries.reduce(
    (sum, e) => sum + sanitizeDynamicNumber(e.weightedScore),
    0
  );

  // When totalWeightage is 100, overallScore equals rawWeightedSum directly.
  // If an evaluation uses a partial active KPI set (> 0 and != 100), normalize proportionally.
  const overallScore =
    totalWeightage > 0
      ? roundToDecimals((rawWeightedSum / totalWeightage) * 100, decimals)
      : 0;

  const excellence = settings?.excellenceThreshold ?? 90;
  const veryGood = settings?.veryGoodThreshold ?? 75;
  const good = settings?.goodThreshold ?? 60;

  let performanceBand: 'Excellent' | 'Very Good' | 'Good' | 'Needs Improvement' =
    'Needs Improvement';
  if (overallScore >= excellence) {
    performanceBand = 'Excellent';
  } else if (overallScore >= veryGood) {
    performanceBand = 'Very Good';
  } else if (overallScore >= good) {
    performanceBand = 'Good';
  }

  return {
    totalWeightage,
    overallScore,
    performanceBand,
  };
}

/**
 * Validate active KPI weightage sum for a specific team + profile + frequency scope.
 */
export function validateDynamicKPIWeights(
  kpis: DynamicKPIConfig[],
  teamId: string,
  profileId: string | undefined,
  frequency: DynamicKPIFrequency,
  excludeKpiId?: string
): {
  totalWeight: number;
  remainingWeight: number;
  isExact100: boolean;
  exceeds100: boolean;
  count: number;
} {
  const normalizedProfileId = (profileId || '').trim();
  const scoped = kpis.filter(
    (k) =>
      k.status === 'active' &&
      k.teamId === teamId &&
      (k.profileId || '').trim() === normalizedProfileId &&
      k.evaluationFrequency === frequency &&
      k.id !== excludeKpiId
  );

  const totalWeight = roundToDecimals(
    scoped.reduce((sum, k) => sum + sanitizeDynamicNumber(k.weightage), 0),
    2
  );
  const remainingWeight = roundToDecimals(Math.max(0, 100 - totalWeight), 2);

  return {
    totalWeight,
    remainingWeight,
    isExact100: Math.abs(totalWeight - 100) < 0.01,
    exceeds100: totalWeight > 100.01,
    count: scoped.length,
  };
}

/**
 * Resolve active KPIs applicable for an employee in a team/profile/frequency evaluation.
 * Includes team-wide KPIs (no profileId) and profile-specific KPIs (if profileId is provided).
 */
export function resolveApplicableKPIsForEvaluation(
  kpis: DynamicKPIConfig[],
  teamId: string,
  profileId: string | undefined,
  frequency: DynamicKPIFrequency
): DynamicKPIConfig[] {
  const normalizedProfile = (profileId || '').trim();
  return kpis.filter((k) => {
    if (k.status !== 'active') return false;
    if (k.teamId !== teamId) return false;
    if (k.evaluationFrequency !== frequency) return false;
    const kpiProfile = (k.profileId || '').trim();
    if (!normalizedProfile) {
      return kpiProfile === '';
    }
    return kpiProfile === '' || kpiProfile === normalizedProfile;
  });
}

export function formatDynamicKPIValue(
  value: number,
  unit: DynamicKPIUnit,
  customUnitLabel?: string,
  currencySymbol = '$'
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  switch (unit) {
    case 'Currency':
      return `${currencySymbol}${safeVal.toLocaleString()}`;
    case 'Percentage':
      return `${roundToDecimals(safeVal, 2)}%`;
    case 'Hours':
      return `${roundToDecimals(safeVal, 2)} hrs`;
    case 'Rating':
      return `${roundToDecimals(safeVal, 2)} ★`;
    case 'Yes/No':
      return safeVal >= 1 ? 'Yes (Pass)' : 'No (Fail)';
    case 'Custom':
      return customUnitLabel ? `${safeVal.toLocaleString()} ${customUnitLabel}` : `${safeVal}`;
    case 'Number':
    default:
      return safeVal.toLocaleString();
  }
}

export function getScoringMethodLabel(method: DynamicKPIConfig['scoringMethod']): string {
  switch (method) {
    case 'linear_capped':
      return 'Linear (Capped at 100%)';
    case 'linear_uncapped':
      return 'Linear (Uncapped Bonus)';
    case 'threshold':
      return 'Threshold (All-or-Nothing at Target)';
    case 'binary_pass_fail':
      return 'Binary (Yes/No Pass/Fail)';
    case 'rating_scale':
      return 'Rating Scale (0 - Max Stars)';
    case 'inverse_lower_better':
      return 'Inverse (Lower Actual is Better)';
    default:
      return method;
  }
}
