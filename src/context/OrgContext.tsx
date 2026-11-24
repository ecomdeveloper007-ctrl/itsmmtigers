import React, { createContext, useContext, useEffect, useMemo, useState, ReactNode, useCallback } from 'react';
import {
  DynamicKPIConfig,
  IndividualEvaluation,
  OrgProfile,
  OrgTeam,
} from '../types';
import { OrgService } from '../services/orgService';
import { useAuth } from './AuthContext';
import { useApp } from './AppContext';

export type OrgModuleTab =
  | 'org-evaluations'
  | 'org-reports'
  | 'org-teams'
  | 'org-profiles'
  | 'org-kpis';

interface OrgContextType {
  teams: OrgTeam[];
  profiles: OrgProfile[];
  dynamicKPIs: DynamicKPIConfig[];
  evaluations: IndividualEvaluation[];
  authorizedTeams: OrgTeam[];
  visibleEvaluations: IndividualEvaluation[];
  isLoadingOrg: boolean;
  orgActiveTab: OrgModuleTab;
  setOrgActiveTab: (tab: OrgModuleTab) => void;
  refreshOrgData: () => Promise<void>;
  saveTeam: (team: Partial<OrgTeam> & { name: string; code: string }) => Promise<OrgTeam | null>;
  toggleTeamStatus: (teamId: string, status: 'active' | 'inactive') => Promise<boolean>;
  saveProfile: (profile: Partial<OrgProfile> & { name: string; code: string }) => Promise<OrgProfile | null>;
  toggleProfileStatus: (profileId: string, status: 'active' | 'inactive') => Promise<boolean>;
  saveDynamicKPI: (
    kpi: Partial<DynamicKPIConfig> & {
      name: string;
      teamId: string;
      targetValue: number;
      weightage: number;
      scoringMethod: DynamicKPIConfig['scoringMethod'];
      evaluationFrequency: DynamicKPIConfig['evaluationFrequency'];
    }
  ) => Promise<DynamicKPIConfig | null>;
  setDynamicKPIStatus: (kpiId: string, status: DynamicKPIConfig['status']) => Promise<boolean>;
  deleteDynamicKPI: (kpiId: string) => Promise<boolean>;
  saveEvaluation: (evaluation: IndividualEvaluation) => Promise<IndividualEvaluation | null>;
  reviewEvaluation: (
    evaluationId: string,
    decision: 'approved' | 'rejected',
    reviewComments: string
  ) => Promise<boolean>;
  deleteEvaluation: (evaluationId: string) => Promise<boolean>;
}

const OrgContext = createContext<OrgContextType | undefined>(undefined);

export const OrgProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser, isSuperAdmin, refreshUsers } = useAuth();
  const { addToast } = useApp();

  const [teams, setTeams] = useState<OrgTeam[]>([]);
  const [profiles, setProfiles] = useState<OrgProfile[]>([]);
  const [dynamicKPIs, setDynamicKPIs] = useState<DynamicKPIConfig[]>([]);
  const [evaluations, setEvaluations] = useState<IndividualEvaluation[]>([]);
  const [isLoadingOrg, setIsLoadingOrg] = useState<boolean>(true);
  const [orgActiveTab, setOrgActiveTab] = useState<OrgModuleTab>('org-evaluations');

  const refreshOrgData = useCallback(async () => {
    setIsLoadingOrg(true);
    try {
      const [fetchedTeams, fetchedProfiles, fetchedKpis, fetchedEvaluations] =
        await Promise.all([
          OrgService.getTeams(),
          OrgService.getProfiles(),
          OrgService.getDynamicKPIs(),
          OrgService.getEvaluations(),
        ]);
      setTeams(fetchedTeams);
      setProfiles(fetchedProfiles);
      setDynamicKPIs(fetchedKpis);
      setEvaluations(fetchedEvaluations);
    } catch (e) {
      console.warn('Error refreshing org data:', e);
    } finally {
      setIsLoadingOrg(false);
    }
  }, []);

  useEffect(() => {
    refreshOrgData();

    const unsubTeams = OrgService.subscribeToTeams((data) => setTeams(data));
    const unsubProfiles = OrgService.subscribeToProfiles((data) => setProfiles(data));
    const unsubKpis = OrgService.subscribeToDynamicKPIs((data) => setDynamicKPIs(data));
    const unsubEvaluations = OrgService.subscribeToEvaluations((data) =>
      setEvaluations(data)
    );

    return () => {
      unsubTeams();
      unsubProfiles();
      unsubKpis();
      unsubEvaluations();
    };
  }, [refreshOrgData]);

  const authorizedTeams = useMemo(() => {
    if (!currentUser) return [];
    if (isSuperAdmin) return teams;
    return OrgService.getAuthorizedTeams(currentUser, teams);
  }, [currentUser, isSuperAdmin, teams]);

  const visibleEvaluations = useMemo(() => {
    if (!currentUser) return [];
    if (isSuperAdmin) return evaluations;
    return evaluations.filter((ev) =>
      OrgService.canViewEvaluation(currentUser, ev, teams)
    );
  }, [currentUser, isSuperAdmin, evaluations, teams]);

  const saveTeam = async (
    teamInput: Partial<OrgTeam> & { name: string; code: string }
  ): Promise<OrgTeam | null> => {
    if (!currentUser) return null;
    try {
      const saved = await OrgService.saveTeam(teamInput, currentUser);
      await Promise.all([refreshOrgData(), refreshUsers()]);
      addToast(
        'success',
        teamInput.id ? 'Team Updated' : 'Team Created',
        `${saved.name} (${saved.code}) saved successfully.`
      );
      return saved;
    } catch (e: any) {
      addToast('error', 'Team Save Failed', e?.message || 'Could not save team.');
      return null;
    }
  };

  const toggleTeamStatus = async (
    teamId: string,
    status: 'active' | 'inactive'
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const updated = await OrgService.toggleTeamStatus(teamId, status, currentUser);
      await refreshOrgData();
      addToast(
        status === 'active' ? 'success' : 'warning',
        status === 'active' ? 'Team Activated' : 'Team Deactivated',
        `${updated.name} is now ${status}.`
      );
      return true;
    } catch (e: any) {
      addToast('error', 'Status Update Failed', e?.message || 'Unable to change team status.');
      return false;
    }
  };

  const saveProfile = async (
    profileInput: Partial<OrgProfile> & { name: string; code: string }
  ): Promise<OrgProfile | null> => {
    if (!currentUser) return null;
    try {
      const saved = await OrgService.saveProfile(profileInput, currentUser);
      await Promise.all([refreshOrgData(), refreshUsers()]);
      addToast(
        'success',
        profileInput.id ? 'Profile Updated' : 'Profile Created',
        `${saved.name} (${saved.code}) saved successfully.`
      );
      return saved;
    } catch (e: any) {
      addToast('error', 'Profile Save Failed', e?.message || 'Could not save profile.');
      return null;
    }
  };

  const toggleProfileStatus = async (
    profileId: string,
    status: 'active' | 'inactive'
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const updated = await OrgService.toggleProfileStatus(profileId, status, currentUser);
      await refreshOrgData();
      addToast(
        status === 'active' ? 'success' : 'warning',
        status === 'active' ? 'Profile Activated' : 'Profile Deactivated',
        `${updated.name} (${updated.code}) is now ${status}.`
      );
      return true;
    } catch (e: any) {
      addToast('error', 'Status Update Failed', e?.message || 'Unable to change profile status.');
      return false;
    }
  };

  const saveDynamicKPI = async (
    kpiInput: Partial<DynamicKPIConfig> & {
      name: string;
      teamId: string;
      targetValue: number;
      weightage: number;
      scoringMethod: DynamicKPIConfig['scoringMethod'];
      evaluationFrequency: DynamicKPIConfig['evaluationFrequency'];
    }
  ): Promise<DynamicKPIConfig | null> => {
    if (!currentUser) return null;
    try {
      const saved = await OrgService.saveDynamicKPI(kpiInput, currentUser);
      await refreshOrgData();
      addToast(
        'success',
        kpiInput.id ? 'KPI Updated' : 'KPI Created',
        `${saved.name} (${saved.weightage}%) saved successfully.`
      );
      return saved;
    } catch (e: any) {
      addToast('error', 'KPI Save Failed', e?.message || 'Could not save KPI.');
      return null;
    }
  };

  const setDynamicKPIStatus = async (
    kpiId: string,
    status: DynamicKPIConfig['status']
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const updated = await OrgService.setDynamicKPIStatus(kpiId, status, currentUser);
      await refreshOrgData();
      addToast(
        status === 'active' ? 'success' : 'info',
        `KPI ${status === 'archived' ? 'Archived' : status === 'active' ? 'Activated' : 'Deactivated'}`,
        `${updated.name} status updated to ${status}.`
      );
      return true;
    } catch (e: any) {
      addToast('error', 'KPI Status Update Failed', e?.message || 'Unable to change KPI status.');
      return false;
    }
  };

  const deleteDynamicKPI = async (kpiId: string): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      await OrgService.deleteDynamicKPI(kpiId, currentUser);
      await refreshOrgData();
      addToast('info', 'KPI Deleted', 'KPI removed permanently.');
      return true;
    } catch (e: any) {
      addToast('error', 'Cannot Delete KPI', e?.message || 'KPI could not be deleted.');
      return false;
    }
  };

  const saveEvaluation = async (
    evaluation: IndividualEvaluation
  ): Promise<IndividualEvaluation | null> => {
    if (!currentUser) return null;
    try {
      const saved = await OrgService.saveEvaluation(evaluation, currentUser);
      await refreshOrgData();
      addToast(
        'success',
        saved.status === 'submitted' ? 'Evaluation Submitted' : 'Draft Saved',
        `${saved.employeeName} (${saved.teamName}) — ${saved.overallScore}%`
      );
      return saved;
    } catch (e: any) {
      addToast('error', 'Evaluation Failed', e?.message || 'Could not save evaluation.');
      return null;
    }
  };

  const reviewEvaluation = async (
    evaluationId: string,
    decision: 'approved' | 'rejected',
    reviewComments: string
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const updated = await OrgService.reviewEvaluation(
        evaluationId,
        decision,
        reviewComments,
        currentUser
      );
      await refreshOrgData();
      addToast(
        decision === 'approved' ? 'success' : 'warning',
        decision === 'approved' ? 'Evaluation Approved' : 'Evaluation Rejected',
        `${updated.employeeName} (${updated.periodLabel}) marked as ${decision}.`
      );
      return true;
    } catch (e: any) {
      addToast('error', 'Review Failed', e?.message || 'Could not complete evaluation review.');
      return false;
    }
  };

  const deleteEvaluation = async (evaluationId: string): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      await OrgService.deleteEvaluation(evaluationId, currentUser);
      await refreshOrgData();
      addToast('info', 'Evaluation Deleted', 'The evaluation record was deleted.');
      return true;
    } catch (e: any) {
      addToast('error', 'Delete Failed', e?.message || 'Could not delete evaluation.');
      return false;
    }
  };

  return (
    <OrgContext.Provider
      value={{
        teams,
        profiles,
        dynamicKPIs,
        evaluations,
        authorizedTeams,
        visibleEvaluations,
        isLoadingOrg,
        orgActiveTab,
        setOrgActiveTab,
        refreshOrgData,
        saveTeam,
        toggleTeamStatus,
        saveProfile,
        toggleProfileStatus,
        saveDynamicKPI,
        setDynamicKPIStatus,
        deleteDynamicKPI,
        saveEvaluation,
        reviewEvaluation,
        deleteEvaluation,
      }}
    >
      {children}
    </OrgContext.Provider>
  );
};

export const useOrg = () => {
  const ctx = useContext(OrgContext);
  if (!ctx) {
    throw new Error('useOrg must be used within an OrgProvider');
  }
  return ctx;
};
