import React, { useEffect } from 'react';
import { ShieldAlert } from 'lucide-react';
import { OrgModuleTab, useOrg } from '../../context/OrgContext';
import { usePermissions } from '../../context/PermissionContext';
import { TeamManagementView } from './TeamManagementView';
import { ProfileManagementView } from './ProfileManagementView';
import { KPIManagementView } from './KPIManagementView';
import { IndividualEvaluationView } from '../evaluation/IndividualEvaluationView';
import { EvaluationReportsView } from '../evaluation/EvaluationReportsView';

const ORG_TAB_SECTION_ORDER: { tab: OrgModuleTab; sections: string[] }[] = [
  { tab: 'org-evaluations', sections: ['eval.evaluations'] },
  { tab: 'org-reports', sections: ['eval.reports'] },
  { tab: 'org-teams', sections: ['org.teams', 'org.team_members'] },
  { tab: 'org-profiles', sections: ['org.profiles'] },
  { tab: 'org-kpis', sections: ['org.kpis'] },
];

export const OrgModuleRoot: React.FC = () => {
  const { orgActiveTab, setOrgActiveTab } = useOrg();
  const { canAccessSection } = usePermissions();

  const canAccessOrgTab = (tab: OrgModuleTab) => {
    const def = ORG_TAB_SECTION_ORDER.find((t) => t.tab === tab);
    if (!def) return false;
    return def.sections.some((sec) => canAccessSection(sec));
  };

  useEffect(() => {
    if (!canAccessOrgTab(orgActiveTab)) {
      const firstAccessible = ORG_TAB_SECTION_ORDER.find((item) =>
        item.sections.some((sec) => canAccessSection(sec))
      );
      if (firstAccessible) {
        setOrgActiveTab(firstAccessible.tab);
      }
    }
  }, [orgActiveTab, canAccessSection, setOrgActiveTab]);

  if (!canAccessOrgTab(orgActiveTab)) {
    return (
      <div className="bg-white rounded-3xl p-12 border border-rose-200 text-center max-w-lg mx-auto my-12 shadow-sm space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-[#101010]">Access Restricted</h2>
        <p className="text-sm text-[#666666]">
          Your role is currently not authorized to access Organization Settings or Performance Evaluations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {orgActiveTab === 'org-evaluations' && <IndividualEvaluationView />}
      {orgActiveTab === 'org-reports' && <EvaluationReportsView />}
      {orgActiveTab === 'org-teams' && <TeamManagementView />}
      {orgActiveTab === 'org-profiles' && <ProfileManagementView />}
      {orgActiveTab === 'org-kpis' && <KPIManagementView />}
    </div>
  );
};
