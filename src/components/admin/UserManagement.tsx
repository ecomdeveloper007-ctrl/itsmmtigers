import React, { useState, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import {
  Users,
  UserPlus,
  Shield,
  User,
  KeyRound,
  Edit2,
  CheckCircle,
  XCircle,
  Search,
  X,
  Save,
  Clock,
  Check,
  Ban,
  UserCheck,
  AlertCircle,
  Copy,
  Eye,
  Trash2,
  AlertTriangle,
  Briefcase,
  Layers,
  Building2,
  ArrowRight,
  Filter,
  Camera,
  Upload,
  Lock,
  Plus,
  Power,
  UserCog,
} from 'lucide-react';
import { getTodayISODate } from '../../utils/monthUtils';
import {
  UserProfile,
  UserRole,
  UserStatus,
  ProfileCode,
  ModuleAssignment,
  TeamDefinition,
  ProfileDefinitionConfig,
  ALL_PROFILES,
  PROFILE_DEPARTMENT_PRESETS,
  getDefaultDepartmentForProfile,
} from '../../types';
import { DataService } from '../../services/dataService';
import { SalesDataService } from '../../services/salesDataService';
import { resolveUserTeamId, resolveUserTeam } from '../../services/calculationService';
import { MemberProfileAdminModal } from './MemberProfileAdminModal';
import { usePermissions } from '../../context/PermissionContext';
import { TeamVisibilityMode } from '../../types/permissions';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth, provisionMemberAuthAccount } from '../../firebase';

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
];

export const UserManagement: React.FC = () => {
  const {
    currentUser,
    allUsers,
    refreshUsers,
    approveUser,
    rejectUser,
    deleteUser,
    pendingUsers,
    isSuperAdmin,
    updateUserDepartmentAndProfile,
  } = useAuth();
  const { addToast, teams, profiles, saveTeams, saveProfiles } = useApp();
  const {
    roles,
    activeRoles,
    userDataScope,
    isScopeRestricted,
    hasPermission,
    canManageTeamsAndProfiles,
    getManagedTeams,
    isTeamManagerFor,
    canManageEmployeeInScope,
    filterScopedUsers,
    filterScopedTeams,
    filterScopedProfiles,
  } = usePermissions();

  const canManageGlobalTeamsProfiles = canManageTeamsAndProfiles();
  const managedTeams = getManagedTeams(teams);
  const scopedTeams = isScopeRestricted ? filterScopedTeams(teams) : teams;
  const activeScopedTeams = scopedTeams.filter((t) => t.isActive !== false);
  const scopedProfiles = isScopeRestricted ? filterScopedProfiles(profiles) : profiles;
  const activeScopedProfiles = scopedProfiles.filter((p) => p.isActive !== false);

  const actorContext = currentUser
    ? {
        id: currentUser.uid,
        uid: currentUser.uid,
        userId: currentUser.userId,
        email: currentUser.email,
        name: currentUser.name,
        role: currentUser.role,
      }
    : undefined;

  const getRoleLabel = (roleId?: string) => {
    if (!roleId) return 'Team Member';
    const found = roles.find((r) => r.id === roleId);
    return found?.name || roleId.replace(/_/g, ' ');
  };

  // Primary navigation: 'members' vs 'approvals'
  const [primaryTab, setPrimaryTab] = useState<'members' | 'approvals'>('members');
  // Secondary subview inside 'members': 'profile_matrix' | 'teams_management' | 'directory'
  const [membersView, setMembersView] = useState<'profile_matrix' | 'teams_management' | 'directory'>('profile_matrix');

  const [selectedProfileFilter, setSelectedProfileFilter] = useState<string>('ALL');
  const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [moduleFilter, setModuleFilter] = useState<'ALL' | 'pm' | 'sales' | 'both'>('ALL');

  const [isAddUserOpen, setIsAddUserOpen] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [resetPasswordUser, setResetPasswordUser] = useState<UserProfile | null>(null);
  const [provisionPassword, setProvisionPassword] = useState<string>('');
  const [isProvisioningAuth, setIsProvisioningAuth] = useState<boolean>(false);
  const [isBulkProvisioning, setIsBulkProvisioning] = useState<boolean>(false);
  const [inspectingUser, setInspectingUser] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Team Management Modal states
  const [teamModalOpen, setTeamModalOpen] = useState<boolean>(false);
  const [editingTeam, setEditingTeam] = useState<TeamDefinition | null>(null);
  const [teamFormName, setTeamFormName] = useState<string>('');
  const [teamFormCode, setTeamFormCode] = useState<string>('');
  const [teamFormColor, setTeamFormColor] = useState<string>('emerald');
  const [teamFormDesc, setTeamFormDesc] = useState<string>('');
  const [teamFormManagerId, setTeamFormManagerId] = useState<string>('');
  const [assignTeamMembersTarget, setAssignTeamMembersTarget] = useState<TeamDefinition | null>(null);
  const [selectedTeamMemberUids, setSelectedTeamMemberUids] = useState<string[]>([]);
  const [isSavingConfig, setIsSavingConfig] = useState<boolean>(false);

  // Profile Management Modal states
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [editingProfileDef, setEditingProfileDef] = useState<ProfileDefinitionConfig | null>(null);
  const [profFormCode, setProfFormCode] = useState<string>('');
  const [profFormName, setProfFormName] = useState<string>('');
  const [profFormTeamId, setProfFormTeamId] = useState<string>('it');
  const [profFormDesc, setProfFormDesc] = useState<string>('');
  const [profFormColor, setProfFormColor] = useState<string>('blue');
  const [assignProfileMembersTarget, setAssignProfileMembersTarget] = useState<ProfileDefinitionConfig | null>(null);
  const [selectedProfileMemberUids, setSelectedProfileMemberUids] = useState<string[]>([]);

  // Quick Department & Module Modal state
  const [quickDeptUser, setQuickDeptUser] = useState<UserProfile | null>(null);
  const [quickDeptTeamId, setQuickDeptTeamId] = useState<string>('it');
  const [quickDeptProfileCode, setQuickDeptProfileCode] = useState<ProfileCode>('PR');
  const [quickDepartment, setQuickDepartment] = useState<string>('');
  const [quickModuleAssignment, setQuickModuleAssignment] = useState<ModuleAssignment>('both');
  const [isCustomDept, setIsCustomDept] = useState<boolean>(false);
  const [isSavingQuickDept, setIsSavingQuickDept] = useState<boolean>(false);

  // Pending role, module, team & profile assignment mapping
  const [pendingApprovalRoles, setPendingApprovalRoles] = useState<Record<string, UserRole>>({});
  const [pendingApprovalModules, setPendingApprovalModules] = useState<
    Record<
      string,
      {
        module: ModuleAssignment;
        teamId: string;
        profileCode: string;
      }
    >
  >({});
  const [approvingUserId, setApprovingUserId] = useState<string | null>(null);

  // Form State
  const [formName, setFormName] = useState<string>('');
  const [formUserId, setFormUserId] = useState<string>('');
  const [formEmail, setFormEmail] = useState<string>('');
  const [formPassword, setFormPassword] = useState<string>('');
  const [formRole, setFormRole] = useState<UserRole>('team_member');
  const [formTeamId, setFormTeamId] = useState<string>('it');
  const [formProfileCode, setFormProfileCode] = useState<ProfileCode>('PR');
  const [formAssignedTeams, setFormAssignedTeams] = useState<string[]>([]);
  const [formAssignedProfiles, setFormAssignedProfiles] = useState<string[]>([]);
  const [formDepartment, setFormDepartment] = useState<string>('');
  const [formModuleAssignment, setFormModuleAssignment] = useState<ModuleAssignment>('both');
  const [formSalesDepartment, setFormSalesDepartment] = useState<string>('');
  const [formSalesProfileCode, setFormSalesProfileCode] = useState<string>('');
  const [formStatus, setFormStatus] = useState<UserStatus>('active');
  const [formAvatarUrl, setFormAvatarUrl] = useState<string>(PRESET_AVATARS[0]);
  const [formLeaderboardVisibilityMode, setFormLeaderboardVisibilityMode] =
    useState<TeamVisibilityMode>('own_only');
  const [formVisibleLeaderboardTeams, setFormVisibleLeaderboardTeams] = useState<string[]>([]);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      addToast('error', 'Invalid File', 'Please select an image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast('error', 'File Too Large', 'Please select an image smaller than 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const result = uploadEvent.target?.result as string;
      if (result) {
        setFormAvatarUrl(result);
        addToast('success', 'Photo Loaded', 'Profile photo preview updated.');
      }
    };
    reader.readAsDataURL(file);
  };

  // Reject modal state
  const [rejectingUser, setRejectingUser] = useState<UserProfile | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Incomplete details or unverified member');

  const [viewCredentialsUser, setViewCredentialsUser] = useState<UserProfile | null>(null);

  // Scope-filtered base user list enforced via PermissionService
  const scopedUsers = filterScopedUsers(allUsers);
  const scopedPendingUsers = filterScopedUsers(pendingUsers);
  const scopedPendingCount = scopedPendingUsers.length;
  const unlinkedActiveUsers = allUsers.filter(
    (u) => u && u.status === 'active' && !u.authUid && !u.authProvider && u.email && u.email.includes('@')
  );

  const handleBulkActivateLogins = async () => {
    if (!isSuperAdmin || isBulkProvisioning || unlinkedActiveUsers.length === 0) return;
    setIsBulkProvisioning(true);
    try {
      const res = await DataService.syncLegacyUserAuthAccounts(unlinkedActiveUsers);
      await refreshUsers();
      if (res.providerDisabled) {
        addToast(
          'error',
          'Email/Password Disabled',
          'Please enable Email/Password under Firebase Console → Authentication → Sign-in method first.'
        );
      } else if (res.rateLimited) {
        addToast(
          'warning',
          'Partial Activation',
          `Activated ${res.provisioned} account(s), ${res.alreadyExisted} already linked. Wait a moment and click again for the rest.`
        );
      } else {
        addToast(
          'success',
          'Registered Logins Activated',
          `Activated ${res.provisioned} new login(s) and linked ${res.alreadyExisted} existing account(s).`
        );
      }
    } catch (err: any) {
      addToast('error', 'Activation Failed', err?.message || 'Unable to activate registered logins.');
    } finally {
      setIsBulkProvisioning(false);
    }
  };

  // Filtered members for directory table
  const filteredUsers = scopedUsers
    .filter((u) => {
      if (selectedTeamFilter === 'ALL') return true;
      return resolveUserTeamId(u, teams).toLowerCase() === selectedTeamFilter.toLowerCase();
    })
    .filter((u) => {
      if (moduleFilter === 'ALL') return true;
      const userMod = u.moduleAssignment || 'both';
      return userMod === moduleFilter;
    })
    .filter((u) => {
      if (statusFilter === 'ALL') return true;
      return (u.status || 'active') === statusFilter;
    })
    .filter(
      (u) =>
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.userId.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase())
    );

  // ================= TEAM MANAGEMENT HANDLERS =================
  const openCreateTeamModal = () => {
    setEditingTeam(null);
    setTeamFormName('');
    setTeamFormCode('');
    setTeamFormColor('emerald');
    setTeamFormDesc('');
    setTeamFormManagerId('');
    setTeamModalOpen(true);
  };

  const openEditTeamModal = (team: TeamDefinition) => {
    setEditingTeam(team);
    setTeamFormName(team.name);
    setTeamFormCode(team.code);
    setTeamFormColor(team.color || 'emerald');
    setTeamFormDesc(team.description || '');
    setTeamFormManagerId(team.managerId || '');
    setTeamModalOpen(true);
  };

  const handleSaveTeamModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageGlobalTeamsProfiles) return;
    if (!teamFormName.trim()) {
      addToast('error', 'Team Name Required', 'Please provide a team or department name.');
      return;
    }
    const code = (teamFormCode || teamFormName.slice(0, 4)).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    const id = editingTeam
      ? editingTeam.id
      : code.toLowerCase().replace(/[^a-z0-9_]+/g, '_');

    const managerUser = allUsers.find((u) => u.uid === teamFormManagerId || u.userId === teamFormManagerId);
    const now = new Date().toISOString();

    let updatedTeams: TeamDefinition[];
    if (editingTeam) {
      updatedTeams = teams.map((t) =>
        t.id === editingTeam.id
          ? {
              ...t,
              name: teamFormName.trim(),
              code: code || t.code,
              color: teamFormColor,
              description: teamFormDesc.trim(),
              managerId: managerUser?.uid || undefined,
              managerName: managerUser?.name || undefined,
              updatedAt: now,
            }
          : t
      );
    } else {
      if (teams.some((t) => t.id.toLowerCase() === id || t.code.toUpperCase() === code)) {
        addToast('error', 'Duplicate Team', `A team with code "${code}" already exists.`);
        return;
      }
      const newTeam: TeamDefinition = {
        id,
        code,
        name: teamFormName.trim(),
        description: teamFormDesc.trim(),
        color: teamFormColor,
        managerId: managerUser?.uid || undefined,
        managerName: managerUser?.name || undefined,
        isActive: true,
        isSystem: false,
        createdAt: now,
        updatedAt: now,
      };
      updatedTeams = [...teams, newTeam];
    }

    setIsSavingConfig(true);
    try {
      await saveTeams(updatedTeams);
      setTeamModalOpen(false);
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleToggleTeamActive = async (team: TeamDefinition) => {
    if (!canManageGlobalTeamsProfiles) return;
    const next = teams.map((t) =>
      t.id === team.id ? { ...t, isActive: !t.isActive, updatedAt: new Date().toISOString() } : t
    );
    await saveTeams(next);
  };

  const openAssignTeamMembers = (team: TeamDefinition) => {
    setAssignTeamMembersTarget(team);
    const currentUids = allUsers
      .filter((u) => resolveUserTeamId(u, teams).toLowerCase() === team.id.toLowerCase())
      .map((u) => u.uid);
    setSelectedTeamMemberUids(currentUids);
  };

  const handleSaveTeamMemberAssignments = async () => {
    if (!assignTeamMembersTarget || !currentUser || !actorContext) return;
    const canAssign = canManageGlobalTeamsProfiles || isTeamManagerFor(assignTeamMembersTarget, teams);
    if (!canAssign) {
      addToast('error', 'Forbidden', 'You can only assign members to teams you manage.');
      return;
    }

    setIsSavingConfig(true);
    try {
      const defaultProf = profiles.find((p) => p.teamId.toLowerCase() === assignTeamMembersTarget.id.toLowerCase() && p.isActive);
      const selectedSet = new Set(selectedTeamMemberUids);

      for (const u of allUsers) {
        const isSelected = selectedSet.has(u.uid);
        const currentlyInTeam = resolveUserTeamId(u, teams).toLowerCase() === assignTeamMembersTarget.id.toLowerCase();
        if (isSelected && !currentlyInTeam) {
          const teamCode = assignTeamMembersTarget.code;
          const nextAssignedTeams = Array.from(
            new Set([...(u.assignedTeams || []), assignTeamMembersTarget.id])
          );
          await DataService.saveUser(
            {
              ...u,
              team: teamCode,
              teamId: assignTeamMembersTarget.id,
              department: assignTeamMembersTarget.name,
              profileCode: defaultProf?.code || u.profileCode || '',
              assignedTeams: nextAssignedTeams,
              managerId: assignTeamMembersTarget.managerId || u.managerId,
              managerName: assignTeamMembersTarget.managerName || u.managerName,
              updatedAt: new Date().toISOString(),
            },
            actorContext
          );
        }
      }
      await refreshUsers();
      addToast('success', 'Team Members Assigned', `Updated assignments for ${assignTeamMembersTarget.name}.`);
      setAssignTeamMembersTarget(null);
    } catch (e: any) {
      addToast('error', 'Assignment Failed', e?.message || 'Could not update team assignments.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  // ================= PROFILE MANAGEMENT HANDLERS =================
  const openCreateProfileModal = () => {
    setEditingProfileDef(null);
    setProfFormCode('');
    setProfFormName('');
    setProfFormTeamId(teams.find((t) => t.isActive)?.id || 'it');
    setProfFormDesc('');
    setProfFormColor('blue');
    setProfileModalOpen(true);
  };

  const openEditProfileModal = (prof: ProfileDefinitionConfig) => {
    setEditingProfileDef(prof);
    setProfFormCode(prof.code);
    setProfFormName(prof.name);
    setProfFormTeamId(prof.teamId || 'it');
    setProfFormDesc(prof.description || '');
    setProfFormColor(prof.color || 'blue');
    setProfileModalOpen(true);
  };

  const handleSaveProfileModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageGlobalTeamsProfiles) return;
    const cleanCode = profFormCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (!cleanCode || !profFormName.trim()) {
      addToast('error', 'Validation Error', 'Profile code and name are required.');
      return;
    }
    const linkedTeam = teams.find((t) => t.id.toLowerCase() === profFormTeamId.toLowerCase());
    const now = new Date().toISOString();

    let updatedProfiles: ProfileDefinitionConfig[];
    if (editingProfileDef) {
      updatedProfiles = profiles.map((p) =>
        p.code.toUpperCase() === editingProfileDef.code.toUpperCase()
          ? {
              ...p,
              name: profFormName.trim(),
              fullName: `${profFormName.trim()} (${linkedTeam?.name || profFormTeamId.toUpperCase()})`,
              teamId: linkedTeam?.id || profFormTeamId,
              teamName: linkedTeam?.name || profFormTeamId.toUpperCase(),
              description: profFormDesc.trim(),
              color: profFormColor,
              updatedAt: now,
            }
          : p
      );
    } else {
      if (profiles.some((p) => p.code.toUpperCase() === cleanCode)) {
        addToast('error', 'Duplicate Profile Code', `Profile "${cleanCode}" already exists.`);
        return;
      }
      const newProf: ProfileDefinitionConfig = {
        code: cleanCode,
        name: profFormName.trim(),
        fullName: `${profFormName.trim()} (${linkedTeam?.name || profFormTeamId.toUpperCase()})`,
        teamId: linkedTeam?.id || profFormTeamId,
        teamName: linkedTeam?.name || profFormTeamId.toUpperCase(),
        description: profFormDesc.trim(),
        color: profFormColor,
        isActive: true,
        isSystem: false,
        createdAt: now,
        updatedAt: now,
      };
      updatedProfiles = [...profiles, newProf];
    }

    setIsSavingConfig(true);
    try {
      await saveProfiles(updatedProfiles);
      setProfileModalOpen(false);
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleToggleProfileActive = async (prof: ProfileDefinitionConfig) => {
    if (!canManageGlobalTeamsProfiles) return;
    const next = profiles.map((p) =>
      p.code.toUpperCase() === prof.code.toUpperCase()
        ? { ...p, isActive: !p.isActive, updatedAt: new Date().toISOString() }
        : p
    );
    await saveProfiles(next);
  };

  const openAssignProfileMembers = (prof: ProfileDefinitionConfig) => {
    setAssignProfileMembersTarget(prof);
    const currentUids = allUsers
      .filter((u) => (u.profileCode || '').toUpperCase() === prof.code.toUpperCase())
      .map((u) => u.uid);
    setSelectedProfileMemberUids(currentUids);
  };

  const handleSaveProfileMemberAssignments = async () => {
    if (!assignProfileMembersTarget || !currentUser || !actorContext) return;
    const linkedTeam = teams.find((t) => t.id.toLowerCase() === assignProfileMembersTarget.teamId.toLowerCase());
    setIsSavingConfig(true);
    try {
      const selectedSet = new Set(selectedProfileMemberUids);
      for (const u of allUsers) {
        const isSelected = selectedSet.has(u.uid);
        const currentlyHasProf = (u.profileCode || '').toUpperCase() === assignProfileMembersTarget.code.toUpperCase();
        if (isSelected && !currentlyHasProf) {
          const nextAssignedProfiles = Array.from(
            new Set([...(u.assignedProfiles || []), assignProfileMembersTarget.code])
          );
          await DataService.saveUser(
            {
              ...u,
              profileCode: assignProfileMembersTarget.code,
              teamId: linkedTeam?.id || u.teamId,
              team: linkedTeam?.code || u.team,
              department: assignProfileMembersTarget.fullName || linkedTeam?.name || u.department,
              assignedProfiles: nextAssignedProfiles,
              updatedAt: new Date().toISOString(),
            },
            actorContext
          );
        }
      }
      await refreshUsers();
      addToast('success', 'Profile Members Updated', `Assigned members to ${assignProfileMembersTarget.code} Profile.`);
      setAssignProfileMembersTarget(null);
    } catch (e: any) {
      addToast('error', 'Failed', e?.message || 'Could not update profile assignments.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const openQuickDeptModal = (user: UserProfile) => {
    const teamId = resolveUserTeamId(user, teams) || activeScopedTeams[0]?.id || '';
    const code: ProfileCode =
      user.profileCode ||
      activeScopedProfiles.find((p) => p.teamId.toLowerCase() === teamId.toLowerCase())?.code ||
      activeScopedProfiles[0]?.code ||
      '';
    const matchedProf = profiles.find((p) => p.code.toUpperCase() === code.toUpperCase());
    const matchedTeam = teams.find((t) => t.id.toLowerCase() === teamId.toLowerCase());
    setQuickDeptUser(user);
    setQuickDeptTeamId(teamId);
    setQuickDeptProfileCode(code);
    setQuickDepartment(
      user.department || matchedProf?.fullName || matchedTeam?.name || getDefaultDepartmentForProfile(code)
    );
    setQuickModuleAssignment(user.moduleAssignment || 'both');
    const presets = PROFILE_DEPARTMENT_PRESETS[code] || [];
    setIsCustomDept(presets.length === 0);
  };

  const handleQuickSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDeptUser || !currentUser || !actorContext) return;
    if (!quickDepartment.trim()) {
      addToast('error', 'Department Required', 'Please choose or type a department.');
      return;
    }

    setIsSavingQuickDept(true);
    try {
      const selectedTeamObj = teams.find((t) => t.id.toLowerCase() === quickDeptTeamId.toLowerCase());
      const resolvedTeamCode = selectedTeamObj?.code || resolveUserTeam({ profileCode: quickDeptProfileCode }, teams);
      const resolvedTeamId = selectedTeamObj?.id || quickDeptTeamId.toLowerCase();

      const updatedProfile: UserProfile = {
        ...quickDeptUser,
        profileCode: quickDeptProfileCode,
        department: quickDepartment.trim(),
        team: resolvedTeamCode,
        teamId: resolvedTeamId,
        assignedTeams: resolvedTeamId ? [resolvedTeamId] : quickDeptUser.assignedTeams,
        assignedProfiles: quickDeptProfileCode ? [quickDeptProfileCode] : quickDeptUser.assignedProfiles,
        managerId: selectedTeamObj?.managerId || quickDeptUser.managerId,
        managerName: selectedTeamObj?.managerName || quickDeptUser.managerName,
        moduleAssignment: quickModuleAssignment,
        updatedAt: new Date().toISOString(),
      };

      await DataService.saveUser(updatedProfile, actorContext);

      if (quickModuleAssignment === 'both' || quickModuleAssignment === 'sales') {
        await SalesDataService.syncUserToSales({
          ...updatedProfile,
          salesDepartment: resolvedTeamCode,
          salesProfileCode: quickDeptProfileCode,
        });
      }
      addToast(
        'success',
        'Team & Profile Updated',
        `${quickDeptUser.name} is now assigned to ${selectedTeamObj?.name || resolvedTeamCode}${quickDeptProfileCode ? ` • ${quickDeptProfileCode} profile` : ''}.`
      );
      setQuickDeptUser(null);
      await refreshUsers();
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Error Saving', err?.message || 'Network error.');
    } finally {
      setIsSavingQuickDept(false);
    }
  };

  const handleInlineModuleChange = async (user: UserProfile, newMod: ModuleAssignment) => {
    if (!currentUser || !actorContext) return;
    if (!canManageEmployeeInScope(user, teams, 'edit')) {
      addToast('error', '403 Forbidden', 'You do not have permission to update this member.');
      return;
    }
    try {
      const resolvedTeamObj = teams.find(
        (t) => t.id.toLowerCase() === resolveUserTeamId(user, teams).toLowerCase()
      );
      const updated: UserProfile = {
        ...user,
        moduleAssignment: newMod,
        updatedAt: new Date().toISOString(),
      };
      await DataService.saveUser(updated, actorContext);
      if (newMod === 'both' || newMod === 'sales') {
        await SalesDataService.syncUserToSales({
          ...updated,
          salesDepartment: user.salesDepartment || resolvedTeamObj?.code || resolveUserTeam(user, teams),
          salesProfileCode: user.salesProfileCode || user.profileCode,
        });
      }
      addToast('success', 'Access Scope Updated', `${user.name} access updated to ${newMod.toUpperCase()}.`);
      await refreshUsers();
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Error', err?.message || 'Could not update module.');
    }
  };

  const handleApprove = async (
    user: UserProfile,
    role: UserRole = 'team_member',
    moduleAssignment: ModuleAssignment = 'both',
    teamIdOverride?: string,
    profileCodeOverride?: string
  ) => {
    setApprovingUserId(user.uid);
    try {
      // Only Super Admin can assign a custom or elevated role; defaults to team_member for all others
      const effectiveRole: UserRole = isSuperAdmin ? role : 'team_member';
      const resolvedTeamId =
        teamIdOverride || resolveUserTeamId(user, teams) || activeScopedTeams[0]?.id || '';
      const matchedTeam = teams.find((t) => t.id.toLowerCase() === resolvedTeamId.toLowerCase());
      const resolvedProfCode =
        profileCodeOverride ||
        user.profileCode ||
        profiles.find((p) => p.teamId.toLowerCase() === resolvedTeamId.toLowerCase() && p.isActive)?.code ||
        '';
      const matchedProf = profiles.find((p) => p.code.toUpperCase() === resolvedProfCode.toUpperCase());

      const res = await approveUser(user.uid, effectiveRole, {
        profileCode: resolvedProfCode || undefined,
        moduleAssignment,
        teamId: matchedTeam?.id || resolvedTeamId,
        team: matchedTeam?.code || user.team,
        department: matchedProf?.fullName || matchedTeam?.name || user.department,
        assignedTeams: matchedTeam?.id ? [matchedTeam.id] : user.assignedTeams,
        assignedProfiles: resolvedProfCode ? [resolvedProfCode] : user.assignedProfiles,
      });
      if (res.success) {
        if (!user.authUid && user.email && user.email.includes('@')) {
          const provRes = await provisionMemberAuthAccount(user.email, user.password || 'tiger2026');
          if (provRes.success && (provRes.authUid || provRes.alreadyExists) && actorContext) {
            await DataService.saveUser(
              {
                ...user,
                status: 'active',
                role: effectiveRole,
                teamId: matchedTeam?.id || resolvedTeamId,
                team: matchedTeam?.code || user.team,
                department: matchedProf?.fullName || matchedTeam?.name || user.department,
                profileCode: resolvedProfCode || user.profileCode,
                moduleAssignment,
                ...(provRes.authUid ? { authUid: provRes.authUid } : {}),
                authProvider: 'password',
              },
              actorContext
            ).catch(() => {});
          }
        }
        if (moduleAssignment === 'both' || moduleAssignment === 'sales') {
          await SalesDataService.syncUserToSales({
            ...user,
            teamId: matchedTeam?.id || resolvedTeamId,
            team: matchedTeam?.code || user.team,
            profileCode: resolvedProfCode,
            moduleAssignment,
            status: 'active',
            salesDepartment: matchedTeam?.code || user.salesDepartment || user.team,
            salesProfileCode: resolvedProfCode || user.salesProfileCode,
          });
        }
        addToast('success', 'Member Approved', `${user.name} has been approved and granted access.`);
        await refreshUsers();
      } else {
        addToast('error', 'Approval Failed', res.message || 'Could not approve member.');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Approval Error', err.message || 'Could not approve member.');
    } finally {
      setApprovingUserId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectingUser) return;
    try {
      const res = await rejectUser(rejectingUser.uid, rejectReason);
      if (res.success) {
        addToast('info', 'Registration Declined', `${rejectingUser.name}'s registration has been declined.`);
        setRejectingUser(null);
        await refreshUsers();
      } else {
        addToast('error', 'Action Failed', res.message || 'Could not decline registration.');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Decline Error', err.message || 'Could not decline registration.');
    }
  };

  const handleCreateUser = () => {
    setEditingUser(null);
    setFormName('');
    setFormUserId('');
    setFormEmail('');
    setFormPassword('');
    const defaultRole = activeRoles.find((r) => r.id === 'team_member')?.id || activeRoles[0]?.id || 'team_member';
    setFormRole(defaultRole);
    const defaultTeam = activeScopedTeams[0] || managedTeams[0] || teams.find((t) => t.isActive) || teams[0];
    const defaultTeamId = defaultTeam?.id || '';
    const defaultProf =
      activeScopedProfiles.find((p) => p.teamId.toLowerCase() === defaultTeamId.toLowerCase())?.code ||
      activeScopedProfiles[0]?.code ||
      '';
    setFormTeamId(defaultTeamId);
    setFormProfileCode(defaultProf);
    setFormAssignedTeams(defaultTeamId ? [defaultTeamId] : []);
    setFormAssignedProfiles(defaultProf ? [defaultProf] : []);
    setFormDepartment(defaultTeam?.name || getDefaultDepartmentForProfile(defaultProf));
    setFormModuleAssignment('both');
    setFormSalesDepartment(defaultTeam?.code || '');
    setFormSalesProfileCode(defaultProf);
    setFormStatus('active');
    setFormAvatarUrl(PRESET_AVATARS[0]);
    setFormLeaderboardVisibilityMode('own_only');
    setFormVisibleLeaderboardTeams([]);
    setIsAddUserOpen(true);
  };

  const openEditModal = (user: UserProfile) => {
    setEditingUser(user);
    setFormName(user.name);
    setFormUserId(user.userId);
    setFormEmail(user.email);
    setFormPassword(user.password || '');
    setFormRole(user.role);
    const resolvedTeamId = resolveUserTeamId(user, teams);
    const resolvedProfCode = user.profileCode || '';
    setFormTeamId(resolvedTeamId);
    setFormProfileCode(resolvedProfCode);
    setFormAssignedTeams(
      user.assignedTeams && user.assignedTeams.length > 0
        ? user.assignedTeams
        : resolvedTeamId
        ? [resolvedTeamId]
        : []
    );
    setFormAssignedProfiles(
      user.assignedProfiles && user.assignedProfiles.length > 0
        ? user.assignedProfiles
        : resolvedProfCode
        ? [resolvedProfCode]
        : []
    );
    setFormDepartment(user.department || getDefaultDepartmentForProfile(resolvedProfCode));
    setFormModuleAssignment(user.moduleAssignment || 'both');
    setFormSalesDepartment(user.salesDepartment || resolveUserTeam(user, teams));
    setFormSalesProfileCode(user.salesProfileCode || resolvedProfCode);
    setFormStatus(user.status || 'active');
    setFormAvatarUrl(user.avatarUrl || PRESET_AVATARS[0]);
    setFormLeaderboardVisibilityMode(user.leaderboardVisibilityMode || 'own_only');
    setFormVisibleLeaderboardTeams(user.visibleLeaderboardTeams || []);
    setIsAddUserOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formUserId.trim()) {
      addToast('error', 'Validation Error', 'Full name and User ID are required.');
      return;
    }

    const selectedTeamObj = teams.find((t) => t.id.toLowerCase() === formTeamId.toLowerCase());
    const resolvedTeamCode = selectedTeamObj?.code || resolveUserTeam({ profileCode: formProfileCode }, teams);
    const resolvedTeamId = selectedTeamObj?.id || formTeamId.toLowerCase();

    // Only Super Admin can change user roles; if not super admin, preserve existing role (or default to team_member)
    const effectiveRole: UserRole = isSuperAdmin
      ? formRole
      : (editingUser ? editingUser.role : 'team_member');

    const finalAssignedTeams =
      formAssignedTeams.length > 0
        ? Array.from(new Set(formAssignedTeams))
        : resolvedTeamId
        ? [resolvedTeamId]
        : [];
    const finalAssignedProfiles =
      formAssignedProfiles.length > 0
        ? Array.from(new Set(formAssignedProfiles))
        : formProfileCode
        ? [formProfileCode]
        : [];

    const targetEmail = formEmail.trim().toLowerCase() || `${formUserId.trim().toLowerCase()}@coozmoo.com`;
    const effectivePassword = formPassword.trim() || (editingUser?.password || 'tiger2026');

    let provisionedAuthUid: string | undefined = editingUser?.authUid;
    let authProvider: string | undefined = editingUser?.authProvider;
    let authProvisionWarning: string | null = null;

    if ((!editingUser || !editingUser.authUid) && effectivePassword.length >= 6) {
      const provRes = await provisionMemberAuthAccount(targetEmail, effectivePassword);
      if (provRes.authUid) {
        provisionedAuthUid = provRes.authUid;
        authProvider = 'password';
      } else if (!provRes.success) {
        if (provRes.errorCode === 'auth/operation-not-allowed') {
          authProvisionWarning =
            'Profile saved, but Email/Password authentication must be enabled in Firebase Console (Authentication → Sign-in method) before this user can sign in.';
        } else if (provRes.message) {
          authProvisionWarning = `Profile saved, but login provisioning returned: ${provRes.message}`;
        }
      }
    }

    const updatedUser: UserProfile = {
      uid: editingUser ? editingUser.uid : provisionedAuthUid || `user_${Date.now()}`,
      userId: formUserId.trim().toLowerCase(),
      ...(provisionedAuthUid ? { authUid: provisionedAuthUid } : {}),
      ...(authProvider ? { authProvider } : {}),
      name: formName.trim(),
      email: targetEmail,
      password: effectivePassword,
      role: effectiveRole,
      status: formStatus,
      profileCode: formProfileCode,
      department: formDepartment.trim() || selectedTeamObj?.name || getDefaultDepartmentForProfile(formProfileCode),
      team: resolvedTeamCode,
      teamId: resolvedTeamId,
      assignedTeams: finalAssignedTeams,
      assignedProfiles: finalAssignedProfiles,
      managerId: selectedTeamObj?.managerId || editingUser?.managerId,
      managerName: selectedTeamObj?.managerName || editingUser?.managerName,
      moduleAssignment: formModuleAssignment,
      salesDepartment: formSalesDepartment || resolvedTeamCode,
      salesProfileCode: formSalesProfileCode || formProfileCode,
      avatarUrl: formAvatarUrl,
      leaderboardVisibilityMode: isSuperAdmin
        ? formLeaderboardVisibilityMode
        : editingUser?.leaderboardVisibilityMode,
      visibleLeaderboardTeams: isSuperAdmin
        ? formLeaderboardVisibilityMode === 'custom'
          ? Array.from(new Set(formVisibleLeaderboardTeams))
          : []
        : editingUser?.visibleLeaderboardTeams,
      joiningDate: editingUser?.joiningDate || getTodayISODate(),
      createdAt: editingUser?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      await DataService.saveUser(updatedUser, actorContext);
      if (formModuleAssignment === 'both' || formModuleAssignment === 'sales') {
        await SalesDataService.syncUserToSales({
          ...updatedUser,
          salesDepartment: updatedUser.salesDepartment,
          salesProfileCode: updatedUser.salesProfileCode,
        });
      }
      if (authProvisionWarning) {
        addToast('warning', 'Saved with Auth Notice', authProvisionWarning);
      } else {
        addToast(
          'success',
          editingUser ? 'Profile Updated' : 'Member Created',
          `${updatedUser.name} has been ${editingUser ? 'updated' : 'created'} successfully.`
        );
      }
      setIsAddUserOpen(false);
      await refreshUsers();
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Save Failed', err.message || 'Could not save member profile.');
    }
  };

  const handleResetPassword = async () => {
    if (!resetPasswordUser) return;
    try {
      const email = resetPasswordUser.email?.trim();
      if (!email || !email.includes('@')) {
        addToast('error', 'Missing Email', 'This member does not have a valid email address for Firebase password reset.');
        return;
      }
      await sendPasswordResetEmail(auth, email);
      addToast(
        'success',
        'Password Reset Link Sent',
        `A secure Firebase password reset link has been sent to ${email}.`
      );
      setResetPasswordUser(null);
      setProvisionPassword('');
    } catch (err: any) {
      console.error(err);
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        addToast(
          'warning',
          'Login Account Not Provisioned Yet',
          'This member exists in the directory but does not have a Firebase login yet. Enter a password below and click "Activate Login Credentials".'
        );
      } else if (code === 'auth/operation-not-allowed') {
        addToast(
          'error',
          'Provider Disabled',
          'Please enable Email/Password under Firebase Console → Authentication → Sign-in method.'
        );
      } else {
        addToast('error', 'Reset Failed', err.message || 'Could not dispatch reset email.');
      }
    }
  };

  const handleProvisionLoginAccount = async () => {
    if (!resetPasswordUser) return;
    const email = resetPasswordUser.email?.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      addToast('error', 'Invalid Email', 'Member must have a valid email address.');
      return;
    }
    if (provisionPassword.trim().length < 6) {
      addToast('error', 'Password Too Short', 'Password must be at least 6 characters long.');
      return;
    }
    setIsProvisioningAuth(true);
    try {
      const provRes = await provisionMemberAuthAccount(email, provisionPassword.trim());
      if (!provRes.success) {
        addToast(
          'error',
          'Activation Failed',
          provRes.errorCode === 'auth/operation-not-allowed'
            ? 'Enable Email/Password in Firebase Console → Authentication → Sign-in method first.'
            : provRes.message || 'Could not create login credentials.'
        );
        return;
      }
      if (provRes.alreadyExists) {
        addToast(
          'info',
          'Account Already Exists',
          `${email} is already registered in Firebase Auth. Use "Send Reset Email" so they can set a new password.`
        );
      } else {
        const updated: UserProfile = {
          ...resetPasswordUser,
          authUid: provRes.authUid,
          authProvider: 'password',
          password: provisionPassword.trim(),
          updatedAt: new Date().toISOString(),
        };
        await DataService.saveUser(updated, actorContext);
        await refreshUsers();
        addToast(
          'success',
          'Login Credentials Activated',
          `${resetPasswordUser.name} can now log in using ${email} and the password you set.`
        );
        setResetPasswordUser(null);
        setProvisionPassword('');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Activation Error', err.message || 'Could not save activated login details.');
    } finally {
      setIsProvisioningAuth(false);
    }
  };

  const handleToggleStatus = async (user: UserProfile) => {
    const nextStatus: UserStatus = user.status === 'active' ? 'disabled' : 'active';
    try {
      const updated = { ...user, status: nextStatus };
      await DataService.saveUser(updated, actorContext);
      addToast('info', 'Status Changed', `${user.name} is now ${nextStatus}.`);
      await refreshUsers();
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Error', err.message || 'Could not change status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    setIsDeleting(true);
    try {
      const res = await deleteUser(deletingUser.uid);
      if (res.success) {
        addToast('success', 'User Deleted', `${deletingUser.name} was permanently removed.`);
        setDeletingUser(null);
        await refreshUsers();
      } else {
        addToast('error', 'Delete Failed', res.message || 'Could not delete user.');
      }
    } catch (err: any) {
      console.error(err);
      addToast('error', 'Delete Error', err.message || 'Could not delete user.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#8cc540]/15 text-[#436320] border border-[#8cc540]/30 shadow-xs">
              <Users className="w-5 h-5 text-[#598327]" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Team Members & Approvals
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {scopedUsers.length} Visible User{scopedUsers.length === 1 ? '' : 's'}
            </span>
            {isScopeRestricted && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                <Lock className="w-3 h-3" />
                {userDataScope.scopeType === 'team'
                  ? 'Team-Scoped View'
                  : userDataScope.scopeType === 'profile'
                  ? 'Profile-Scoped View'
                  : 'Team & Profile Scoped'}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Manage member profile specializations, system access roles, team assignments, and pending registration approvals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasPermission('pm.members', 'create') && (
            <button
              onClick={handleCreateUser}
              className="px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 shadow-md shadow-[#8cc540]/25 transition-all cursor-pointer transform hover:scale-[1.02] active:scale-[0.98]"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Bulk Activation Banner for Pre-Existing Registered Users without Firebase Auth */}
      {isSuperAdmin && unlinkedActiveUsers.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 text-blue-700 rounded-xl border border-blue-200">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-black text-blue-950">
                {unlinkedActiveUsers.length} Registered Member{unlinkedActiveUsers.length === 1 ? '' : 's'} Pending Login Activation
              </h4>
              <p className="text-xs text-blue-900/80 font-medium">
                Activate Firebase Email/Password sign-in for previously registered directory accounts so they can log in immediately.
              </p>
            </div>
          </div>
          <button
            onClick={handleBulkActivateLogins}
            disabled={isBulkProvisioning}
            className="px-4 py-2 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shadow-xs transition-colors disabled:opacity-50"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{isBulkProvisioning ? 'Activating Logins...' : `Activate All Registered Logins (${unlinkedActiveUsers.length})`}</span>
          </button>
        </div>
      )}

      {/* Immediate Attention Callout Banner if Pending Registrations Exist */}
      {scopedPendingCount > 0 && primaryTab !== 'approvals' && hasPermission('pm.members', 'approve') && (
        <div className="bg-amber-50 border border-amber-300/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-100 text-amber-800 rounded-xl border border-amber-300">
              <Clock className="w-5 h-5 animate-pulse text-amber-700" />
            </div>
            <div>
              <h4 className="text-sm font-black text-amber-900">
                {scopedPendingCount} Registration Request{scopedPendingCount === 1 ? '' : 's'} Awaiting Review
              </h4>
              <p className="text-xs text-amber-800/90 font-medium">
                New team members have registered and are waiting for role approval and department assignments.
              </p>
            </div>
          </div>
          <button
            onClick={() => setPrimaryTab('approvals')}
            className="px-4 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shadow-xs transition-colors"
          >
            <span>Review Pending Approvals ({scopedPendingCount})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Primary Navigation Separation: [Team Members] vs [Approvals] */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-[#e2ebd9] pb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPrimaryTab('members')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
              primaryTab === 'members'
                ? 'bg-[#8cc540] text-[#101010] shadow-sm'
                : 'bg-white text-[#666666] hover:text-[#101010] hover:bg-[#f0f4ec] border border-[#e2ebd9]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Team Members</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#101010]/10">
              {scopedUsers.filter((u) => u.status !== 'pending_approval').length}
            </span>
          </button>

          {hasPermission('pm.members', 'approve') && (
            <button
              onClick={() => setPrimaryTab('approvals')}
              className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer relative ${
                primaryTab === 'approvals'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'bg-white text-[#666666] hover:text-[#101010] hover:bg-amber-50/50 border border-[#e2ebd9]'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Approvals</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  scopedPendingCount > 0
                    ? 'bg-amber-600 text-white animate-pulse'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {scopedPendingCount}
              </span>
            </button>
          )}
        </div>

        {/* View Toggle if on Members Tab */}
        {primaryTab === 'members' && (
          <div className="flex flex-wrap items-center gap-1.5 bg-[#f8faf6] p-1 rounded-xl border border-[#e2ebd9] self-start sm:self-auto">
            <span className="text-[10px] text-[#888888] font-bold uppercase px-2">View:</span>
            <button
              onClick={() => setMembersView('profile_matrix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                membersView === 'profile_matrix'
                  ? 'bg-white text-[#101010] border border-[#e2ebd9] shadow-xs'
                  : 'text-[#666666] hover:text-[#101010]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#598327]" />
              <span>Profiles ({scopedProfiles.length})</span>
            </button>
            <button
              onClick={() => setMembersView('teams_management')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                membersView === 'teams_management'
                  ? 'bg-white text-[#101010] border border-[#e2ebd9] shadow-xs'
                  : 'text-[#666666] hover:text-[#101010]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-[#598327]" />
              <span>Teams ({scopedTeams.length})</span>
            </button>
            <button
              onClick={() => setMembersView('directory')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                membersView === 'directory'
                  ? 'bg-white text-[#101010] border border-[#e2ebd9] shadow-xs'
                  : 'text-[#666666] hover:text-[#101010]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-[#598327]" />
              <span>All Members Table</span>
            </button>
          </div>
        )}
      </div>

      {/* ========================================================
          TAB 1: TEAM MEMBERS
          ======================================================== */}
      {primaryTab === 'members' && (
        <div className="space-y-6">
          {/* VIEW A: DYNAMIC PROFILE MANAGEMENT & MATRIX */}
          {membersView === 'profile_matrix' && (
            <div className="space-y-6">
              {/* Explanatory Banner & Add Profile CTA */}
              <div className="bg-white border border-[#e2ebd9] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                      <Layers className="w-5 h-5" />
                    </span>
                    <h3 className="text-base font-black text-[#101010]">
                      Profile Management & Specialization Matrix
                    </h3>
                  </div>
                  <p className="text-xs text-[#666666] max-w-2xl font-normal leading-relaxed">
                    Manage active profiles (PR, WR, HW, RR, DR or custom profiles), link them to Teams/Departments, and assign employees directly.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-stretch md:self-auto shrink-0">
                  {canManageGlobalTeamsProfiles && (
                    <button
                      type="button"
                      onClick={openCreateProfileModal}
                      className="px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add New Profile</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Profile Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  onClick={() => setSelectedProfileFilter('ALL')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    selectedProfileFilter === 'ALL'
                      ? 'bg-[#8cc540] text-[#101010] font-black shadow-xs'
                      : 'bg-white border border-[#e2ebd9] text-[#555555] hover:text-[#101010]'
                  }`}
                >
                  All Profiles ({scopedUsers.length})
                </button>
                {scopedProfiles.map((profDef) => {
                  const code = profDef.code;
                  const count = scopedUsers.filter(
                    (u) => (u.profileCode || '').toUpperCase() === code.toUpperCase()
                  ).length;
                  const isSelected = selectedProfileFilter.toUpperCase() === code.toUpperCase();
                  const isSMM = profDef.teamId.toLowerCase() === 'smm';
                  return (
                    <button
                      key={code}
                      onClick={() => setSelectedProfileFilter(code)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? isSMM
                            ? 'bg-purple-600 text-white font-black shadow-sm'
                            : 'bg-blue-600 text-white font-black shadow-sm'
                          : 'bg-white border border-[#e2ebd9] text-[#555555] hover:text-[#101010]'
                      } ${!profDef.isActive ? 'opacity-60' : ''}`}
                    >
                      <span>{profDef.name}</span>
                      {!profDef.isActive && <span className="text-[9px] uppercase">(Inactive)</span>}
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          isSelected ? 'bg-black/20 text-white' : 'bg-[#f0f4ec] text-[#436320]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Profile Groups */}
              <div className="space-y-6">
                {scopedProfiles
                  .filter((p) => selectedProfileFilter === 'ALL' || selectedProfileFilter.toUpperCase() === p.code.toUpperCase())
                  .map((profDef) => {
                    const code = profDef.code;
                    const sysProf = ALL_PROFILES[code as keyof typeof ALL_PROFILES];
                    const linkedTeam = teams.find((t) => t.id.toLowerCase() === profDef.teamId.toLowerCase());
                    const isSMM = profDef.teamId.toLowerCase() === 'smm';
                    const members = scopedUsers.filter(
                      (u) => (u.profileCode || '').toUpperCase() === code.toUpperCase()
                    );

                    return (
                      <div
                        key={code}
                        className={`rounded-3xl border border-[#e2ebd9] bg-white overflow-hidden shadow-sm ${
                          !profDef.isActive ? 'opacity-75' : ''
                        }`}
                      >
                        {/* Profile Header */}
                        <div
                          className={`p-4 sm:p-5 border-b border-[#e2ebd9] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isSMM ? 'bg-purple-50/50' : 'bg-blue-50/50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider ${
                                isSMM
                                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                  : 'bg-blue-100 text-blue-800 border border-blue-200'
                              }`}
                            >
                              {code} Profile
                            </span>
                            <div>
                              <h4 className="text-sm font-black text-[#101010] flex flex-wrap items-center gap-2">
                                {profDef.fullName || sysProf?.title || profDef.name}
                                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase bg-white text-[#436320] border border-[#e2ebd9]">
                                  {linkedTeam?.name || profDef.teamName || profDef.teamId}
                                </span>
                                {!profDef.isActive && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase bg-slate-200 text-slate-700">
                                    Inactive
                                  </span>
                                )}
                              </h4>
                              <p className="text-xs text-[#666666] mt-0.5 line-clamp-1">
                                {profDef.description || sysProf?.description || ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
                            <span className="text-xs text-[#555555] font-semibold mr-1">
                              {members.length} {members.length === 1 ? 'member' : 'members'}
                            </span>
                            {canManageGlobalTeamsProfiles && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openAssignProfileMembers(profDef)}
                                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white hover:bg-[#f0f4ec] text-[#436320] border border-[#e2ebd9] flex items-center gap-1 cursor-pointer"
                                >
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>Assign Employees</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditProfileModal(profDef)}
                                  className="p-1.5 rounded-xl bg-white hover:bg-[#f0f4ec] text-[#555555] border border-[#e2ebd9] cursor-pointer"
                                  title="Edit Profile"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProfileActive(profDef)}
                                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center gap-1 ${
                                    profDef.isActive
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-300'
                                  }`}
                                >
                                  <Power className="w-3 h-3" />
                                  <span>{profDef.isActive ? 'Active' : 'Inactive'}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Members List in this profile */}
                        {members.length === 0 ? (
                          <div className="p-8 text-center text-[#888888]">
                            <p className="text-xs font-medium">No members currently assigned to {code} profile.</p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#edf3e7]">
                            {members.map((u) => (
                              <div
                                key={u.uid}
                                className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#f8faf6] transition-colors"
                              >
                                <div className="flex items-center gap-3.5">
                                  <img
                                    src={u.avatarUrl || PRESET_AVATARS[0]}
                                    alt={u.name}
                                    className="w-10 h-10 rounded-2xl object-cover ring-1 ring-[#e2ebd9]"
                                  />
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h5 className="text-sm font-black text-[#101010]">{u.name}</h5>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#f0f4ec] text-[#436320] font-bold">
                                        {u.userId}
                                      </span>
                                      <span
                                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                                          u.role === 'super_admin'
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : u.role === 'admin'
                                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                                            : u.role === 'viewer'
                                            ? 'bg-purple-50 text-purple-800 border-purple-200'
                                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        }`}
                                      >
                                        {getRoleLabel(u.role)}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#666666] mt-1">
                                      <span className="text-[#333333] font-medium">{u.email}</span>
                                      <span>•</span>
                                      <span className="text-[#101010] font-semibold">
                                        {linkedTeam?.name || u.department || resolveUserTeam(u, teams)}
                                      </span>
                                      <span>•</span>
                                      <span
                                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                          (u.moduleAssignment || 'both') === 'both'
                                            ? 'bg-purple-50 text-purple-700'
                                            : (u.moduleAssignment || 'both') === 'pm'
                                            ? 'bg-blue-50 text-blue-700'
                                            : 'bg-emerald-50 text-emerald-700'
                                        }`}
                                      >
                                        {(u.moduleAssignment || 'both') === 'both'
                                          ? '⚡ Both Modules'
                                          : (u.moduleAssignment || 'both') === 'pm'
                                          ? '💻 PM Only'
                                          : '💼 Sales Only'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 self-end md:self-auto">
                                  {canManageEmployeeInScope(u, teams, 'edit') && (
                                    <>
                                      <button
                                        onClick={() => openQuickDeptModal(u)}
                                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-[#f0f4ec] text-[#101010] border border-[#e2ebd9] flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                                      >
                                        <Building2 className="w-3.5 h-3.5 text-[#598327]" />
                                        <span>Update Team & Profile</span>
                                      </button>

                                      <button
                                        onClick={() => openEditModal(u)}
                                        className="p-1.5 rounded-xl bg-white hover:bg-[#f0f4ec] text-[#555555] hover:text-[#101010] border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                                        title="Edit User Details"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* VIEW B: TEAMS & DEPARTMENTS MANAGEMENT */}
          {membersView === 'teams_management' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#e2ebd9] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-[#8cc540]/15 text-[#436320] border border-[#8cc540]/30">
                      <Building2 className="w-5 h-5" />
                    </span>
                    <h3 className="text-base font-black text-[#101010]">
                      Teams & Departments Configuration
                    </h3>
                  </div>
                  <p className="text-xs text-[#666666] max-w-2xl leading-relaxed">
                    Create departments (IT, SMM, SEO, Development, Design, etc.), assign Team Managers, activate/deactivate divisions, and assign employees.
                  </p>
                </div>

                {canManageGlobalTeamsProfiles && (
                  <button
                    type="button"
                    onClick={openCreateTeamModal}
                    className="px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Team</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {scopedTeams.map((team) => {
                    const teamMembers = scopedUsers.filter(
                      (u) => resolveUserTeamId(u, teams).toLowerCase() === team.id.toLowerCase()
                    );
                    const linkedProfiles = profiles.filter(
                      (p) => p.teamId.toLowerCase() === team.id.toLowerCase()
                    );
                    const canAssignThisTeam = canManageGlobalTeamsProfiles || isTeamManagerFor(team, teams);

                    return (
                      <div
                        key={team.id}
                        className={`rounded-3xl border border-[#e2ebd9] bg-white p-5 space-y-4 shadow-sm ${
                          !team.isActive ? 'opacity-70 bg-slate-50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase bg-[#f0f4ec] text-[#436320] border border-[#e2ebd9]">
                                {team.code}
                              </span>
                              <h4 className="text-base font-black text-[#101010]">{team.name}</h4>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  team.isActive
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {team.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </div>
                            <p className="text-xs text-[#666666] mt-1">{team.description || 'Configured CRM department'}</p>
                          </div>

                          {canManageGlobalTeamsProfiles && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditTeamModal(team)}
                                className="p-2 rounded-xl bg-[#f8faf6] hover:bg-[#edf3e7] text-[#555555] border border-[#e2ebd9] cursor-pointer"
                                title="Edit Team & Manager"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleTeamActive(team)}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer flex items-center gap-1 ${
                                  team.isActive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-300'
                                }`}
                              >
                                <Power className="w-3 h-3" />
                                <span>{team.isActive ? 'Active' : 'Off'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Manager & Metrics */}
                        <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] text-xs">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#666666] block">
                              Team Manager
                            </span>
                            <span className="font-bold text-[#101010] flex items-center gap-1.5 mt-0.5">
                              <UserCog className="w-3.5 h-3.5 text-[#598327]" />
                              {team.managerName || 'Unassigned'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-[#666666] block">
                              Team Roster
                            </span>
                            <span className="font-black text-[#101010] mt-0.5 block">
                              {teamMembers.length} member{teamMembers.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>

                        {/* Linked Profiles */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-[#666666] mr-1">Profiles:</span>
                          {linkedProfiles.length === 0 ? (
                            <span className="text-[#888888]">None linked yet</span>
                          ) : (
                            linkedProfiles.map((p) => (
                              <span
                                key={p.code}
                                className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold"
                              >
                                {p.code}
                              </span>
                            ))
                          )}
                        </div>

                        {canAssignThisTeam && (
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => openAssignTeamMembers(team)}
                              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#f8faf6] hover:bg-[#8cc540] text-[#101010] border border-[#e2ebd9] flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Assign Employees to {team.code}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* VIEW B: ALL MEMBERS TABLE DIRECTORY */}
          {membersView === 'directory' && (
            <div className="space-y-4">
              {/* Search & Filter Bar */}
              <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#e2ebd9] shadow-xs">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search || ''}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name, user ID, or email..."
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl pl-9 pr-4 py-2 text-xs text-[#101010] placeholder-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-medium"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Dynamic Team Filter */}
                  <select
                    value={selectedTeamFilter}
                    onChange={(e) => setSelectedTeamFilter(e.target.value)}
                    className="bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-[#101010] cursor-pointer"
                  >
                    <option value="ALL">All Scoped Teams</option>
                    {scopedTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                  </select>

                  {/* Module Scope Filter */}
                  <div className="flex items-center gap-1 bg-[#f8faf6] p-1 rounded-xl border border-[#e2ebd9]">
                    <span className="text-[10px] text-[#888888] font-bold uppercase px-1.5">Scope:</span>
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'both', label: '⚡ Both' },
                        { id: 'pm', label: '💻 PM' },
                        { id: 'sales', label: '💼 Sales' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setModuleFilter(t.id)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          moduleFilter === t.id
                            ? 'bg-white text-[#101010] border border-[#e2ebd9] shadow-2xs'
                            : 'text-[#666666] hover:text-[#101010]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center gap-1 bg-[#f8faf6] p-1 rounded-xl border border-[#e2ebd9]">
                    <span className="text-[10px] text-[#888888] font-bold uppercase px-1.5">Status:</span>
                    {[
                      { id: 'ALL', label: 'All' },
                      { id: 'active', label: 'Active' },
                      { id: 'disabled', label: 'Disabled' },
                      { id: 'rejected', label: 'Rejected' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setStatusFilter(s.id)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          statusFilter === s.id
                            ? 'bg-white text-[#101010] border border-[#e2ebd9] shadow-2xs'
                            : 'text-[#666666] hover:text-[#101010]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Members Table */}
              <div className="rounded-3xl border border-[#e2ebd9] bg-white overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                        <th className="py-3.5 px-4">Name</th>
                        <th className="py-3.5 px-4">User ID / Email</th>
                        <th className="py-3.5 px-4">Role</th>
                        <th className="py-3.5 px-4">Module Assignment</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Department & Profile</th>
                        <th className="py-3.5 px-4">Joining Date</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf3e7] text-xs">
                      {filteredUsers.map((user) => (
                        <tr key={user.uid} className="hover:bg-[#f8faf6] transition-colors">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <img
                                src={user.avatarUrl || PRESET_AVATARS[0]}
                                alt={user.name}
                                className="w-9 h-9 rounded-xl object-cover ring-1 ring-[#e2ebd9]"
                              />
                              <div>
                                <span className="font-bold text-[#101010] text-sm block">{user.name}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div>
                              <p className="font-mono text-xs font-bold text-[#436320]">{user.userId}</p>
                              <p className="text-[11px] text-[#666666]">{user.email}</p>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {(() => {
                              const roleDef = roles.find((r) => r.id === user.role);
                              const isInactive = roleDef && roleDef.status !== 'active';
                              const roleColor =
                                user.role === 'super_admin'
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : user.role === 'admin'
                                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                                  : user.role === 'viewer'
                                  ? 'bg-purple-50 text-purple-800 border-purple-200'
                                  : user.role === 'team_member'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-[#f0f4ec] text-[#436320] border-[#d6e3cd]';
                              return (
                                <div className="space-y-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${roleColor}`}
                                  >
                                    {user.role === 'viewer' ? (
                                      <Eye className="w-3 h-3" />
                                    ) : user.role === 'super_admin' || user.role === 'admin' ? (
                                      <Shield className="w-3 h-3" />
                                    ) : (
                                      <User className="w-3 h-3" />
                                    )}
                                    {getRoleLabel(user.role)}
                                    {isInactive && ' (Inactive)'}
                                  </span>
                                  {((user.assignedTeams && user.assignedTeams.length > 0) ||
                                    (user.assignedProfiles && user.assignedProfiles.length > 0)) && (
                                    <div className="flex flex-wrap gap-1">
                                      {user.assignedTeams && user.assignedTeams.length > 0 && (
                                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold">
                                          Teams: {user.assignedTeams.join(', ')}
                                        </span>
                                      )}
                                      {user.assignedProfiles && user.assignedProfiles.length > 0 && (
                                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-semibold">
                                          Profiles: {user.assignedProfiles.join(', ')}
                                        </span>
                                      )}
                                      {user.role !== 'super_admin' && (
                                        <span
                                          className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
                                            user.leaderboardVisibilityMode === 'all'
                                              ? 'bg-amber-100 text-amber-900'
                                              : user.leaderboardVisibilityMode === 'custom'
                                              ? 'bg-purple-100 text-purple-900'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                        >
                                          Leaderboard:{' '}
                                          {user.leaderboardVisibilityMode === 'all'
                                            ? 'All Teams'
                                            : user.leaderboardVisibilityMode === 'custom'
                                            ? (user.visibleLeaderboardTeams || []).map((t) => t.toUpperCase()).join(', ') || 'Custom'
                                            : 'Own Team Only'}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {(!user.assignedTeams || user.assignedTeams.length === 0) &&
                                    (!user.assignedProfiles || user.assignedProfiles.length === 0) &&
                                    user.role !== 'super_admin' && (
                                      <div>
                                        <span
                                          className={`text-[9px] px-1.5 py-0.2 rounded font-bold ${
                                            user.leaderboardVisibilityMode === 'all'
                                              ? 'bg-amber-100 text-amber-900'
                                              : user.leaderboardVisibilityMode === 'custom'
                                              ? 'bg-purple-100 text-purple-900'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                        >
                                          Leaderboard:{' '}
                                          {user.leaderboardVisibilityMode === 'all'
                                            ? 'All Teams'
                                            : user.leaderboardVisibilityMode === 'custom'
                                            ? (user.visibleLeaderboardTeams || []).map((t) => t.toUpperCase()).join(', ') || 'Custom'
                                            : 'Own Team Only'}
                                        </span>
                                      </div>
                                    )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  (user.moduleAssignment || 'both') === 'both'
                                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                    : (user.moduleAssignment || 'both') === 'pm'
                                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {(user.moduleAssignment || 'both') === 'both'
                                  ? '⚡ Both'
                                  : (user.moduleAssignment || 'both') === 'pm'
                                  ? '💻 PM'
                                  : '💼 Sales'}
                              </span>
                              {canManageEmployeeInScope(user, teams, 'edit') && (
                                <div className="flex items-center gap-1">
                                  {(
                                    [
                                      { id: 'pm', label: 'PM' },
                                      { id: 'sales', label: 'Sales' },
                                      { id: 'both', label: 'Both' },
                                    ] as const
                                  ).map((m) => (
                                    <button
                                      key={m.id}
                                      onClick={() => handleInlineModuleChange(user, m.id)}
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold transition-all cursor-pointer ${
                                        (user.moduleAssignment || 'both') === m.id
                                          ? 'bg-[#8cc540] text-[#101010] font-black'
                                          : 'bg-[#f8faf6] text-[#666666] hover:text-[#101010] border border-[#e2ebd9]'
                                      }`}
                                      title={`Switch to ${m.label}`}
                                    >
                                      {m.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {user.status === 'active' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle className="w-3 h-3" /> Active
                              </span>
                            )}
                            {user.status === 'pending_approval' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                                <Clock className="w-3 h-3" /> Pending Review
                              </span>
                            )}
                            {user.status === 'rejected' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <Ban className="w-3 h-3" /> Rejected
                              </span>
                            )}
                            {user.status === 'disabled' && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                                <XCircle className="w-3 h-3" /> Disabled
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-[#101010]">
                            <div className="flex items-center gap-2">
                              <div>
                                <span className="font-semibold text-[#101010] block text-xs">
                                  {resolveUserTeam(user, teams) || user.department || 'Unassigned'}
                                </span>
                                {user.profileCode && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded font-black uppercase inline-block mt-0.5 bg-blue-50 text-blue-700 border border-blue-200">
                                    {user.profileCode} Profile
                                  </span>
                                )}
                              </div>
                              {canManageEmployeeInScope(user, teams, 'edit') && (
                                <button
                                  onClick={() => openQuickDeptModal(user)}
                                  className="p-1 px-2 rounded-lg bg-white hover:bg-[#f0f4ec] text-[#555555] hover:text-[#101010] border border-[#e2ebd9] transition-colors cursor-pointer text-[10px] font-bold flex items-center gap-1 shrink-0 shadow-2xs"
                                  title="Update Department & Profile"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Update</span>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-[#666666] font-medium">
                            {user.joiningDate || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                            {user.status === 'pending_approval' ? (
                              hasPermission('pm.members', 'approve') && (
                                <button
                                  onClick={() => handleApprove(user)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                                >
                                  Approve
                                </button>
                              )
                            ) : (
                              <>
                                {isSuperAdmin && (
                                  <button
                                    onClick={() => setInspectingUser(user)}
                                    className="p-1.5 rounded-lg bg-white hover:bg-indigo-50 text-[#666666] hover:text-indigo-700 border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                                    title="Inspect Member Profile"
                                  >
                                    <User className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  onClick={() => setViewCredentialsUser(user)}
                                  className="p-1.5 rounded-lg bg-white hover:bg-amber-50 text-[#666666] hover:text-amber-700 border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                                  title="View & Copy Login Credentials"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {canManageEmployeeInScope(user, teams, 'edit') && (
                                  <button
                                    onClick={() => openEditModal(user)}
                                    className="p-1.5 rounded-lg bg-white hover:bg-[#f0f4ec] text-[#666666] hover:text-[#101010] border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                                    title="Edit User"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canManageEmployeeInScope(user, teams, 'edit') && (
                                  <button
                                    onClick={() => {
                                      setResetPasswordUser(user);
                                    }}
                                    className="p-1.5 rounded-lg bg-white hover:bg-amber-50 text-[#666666] hover:text-amber-700 border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs"
                                    title="Reset Password"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {user.uid !== currentUser?.uid && (
                                  <>
                                    {canManageEmployeeInScope(user, teams, 'edit') && (
                                      <button
                                        onClick={() => handleToggleStatus(user)}
                                        className={`p-1.5 rounded-lg border border-[#e2ebd9] transition-colors cursor-pointer shadow-2xs ${
                                          user.status === 'active'
                                            ? 'bg-white hover:bg-rose-50 text-[#666666] hover:text-rose-600'
                                            : 'bg-white hover:bg-emerald-50 text-[#666666] hover:text-emerald-600'
                                        }`}
                                        title={user.status === 'active' ? 'Disable Account' : 'Enable Account'}
                                      >
                                        {user.status === 'active' ? (
                                          <XCircle className="w-3.5 h-3.5" />
                                        ) : (
                                          <CheckCircle className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    )}

                                    {canManageEmployeeInScope(user, teams, 'delete') && (
                                      <button
                                        onClick={() => setDeletingUser(user)}
                                        className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-[#888888] hover:text-rose-600 border border-[#e2ebd9] hover:border-rose-200 transition-colors cursor-pointer shadow-2xs"
                                        title="Delete Member Profile"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredUsers.length === 0 && (
                  <div className="text-center py-12 text-[#888888]">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#8cc540]" />
                    <p className="text-sm font-bold text-[#101010]">No members found.</p>
                    <p className="text-xs text-[#666666]">Try adjusting your search query or status filter.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          TAB 2: PENDING APPROVALS
          ======================================================== */}
      {primaryTab === 'approvals' && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="bg-amber-50/70 border border-amber-200 rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-300">
                  <Clock className="w-5 h-5" />
                </span>
                <h3 className="text-base font-black text-amber-950">
                  Pending Registration Approval Requests
                </h3>
              </div>
              <p className="text-xs text-amber-900/80 max-w-2xl font-medium leading-relaxed">
                Review self-registered team members, assign their authorized access role (Team Member, Admin, Viewer), designate their project management and sales scope, and verify their department profile.
              </p>
            </div>

            <div className="px-4 py-2 rounded-2xl bg-white border border-amber-200 font-bold text-xs text-amber-900 shadow-2xs">
              {scopedPendingCount} Pending Request{scopedPendingCount === 1 ? '' : 's'}
            </div>
          </div>

          {/* Pending Users Grid */}
          {scopedPendingUsers.length === 0 ? (
            <div className="bg-white border border-[#e2ebd9] rounded-3xl p-12 text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h4 className="text-base font-black text-[#101010]">All Caught Up!</h4>
              <p className="text-xs text-[#666666] max-w-md mx-auto">
                There are currently no pending registration requests awaiting administrative approval.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {scopedPendingUsers.map((user) => {
                const defaultTeamId = resolveUserTeamId(user, teams) || activeScopedTeams[0]?.id || '';
                const defaultProfCode =
                  user.profileCode ||
                  activeScopedProfiles.find((p) => p.teamId.toLowerCase() === defaultTeamId.toLowerCase())?.code ||
                  '';
                const currentPending = pendingApprovalModules[user.uid] || {
                  module: user.moduleAssignment || 'both',
                  teamId: defaultTeamId,
                  profileCode: defaultProfCode,
                };
                return (
                <div
                  key={user.uid}
                  className="bg-white border-2 border-amber-300 rounded-3xl p-5 sm:p-6 shadow-md space-y-5 relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 bg-amber-400 text-slate-950 text-[10px] font-black uppercase px-3 py-1 rounded-bl-xl tracking-wider">
                    Awaiting Approval
                  </div>

                  {/* Member Details */}
                  <div className="flex items-start gap-4">
                    <img
                      src={user.avatarUrl || PRESET_AVATARS[0]}
                      alt={user.name}
                      className="w-12 h-12 rounded-2xl object-cover ring-2 ring-amber-300"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-base font-black text-[#101010] truncate">{user.name}</h4>
                      <p className="text-xs font-mono font-bold text-[#436320]">{user.userId}</p>
                      <p className="text-xs text-[#666666] truncate mt-0.5">{user.email}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-[#f0f4ec] text-[#436320]">
                          Requested: {user.department || resolveUserTeam(user, teams) || 'Unassigned'}
                        </span>
                        <span className="text-[10px] text-[#888888]">
                          {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Recent'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Approval Configuration Controls */}
                  <div className="bg-[#f8faf6] p-4 rounded-2xl border border-[#e2ebd9] space-y-3.5 text-xs">
                    {/* Role Selection */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-black uppercase tracking-wider text-[#666666]">
                          Assign Access Role:
                        </label>
                        {!isSuperAdmin && (
                          <span className="text-[10px] text-amber-700 font-bold flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Super Admin Only
                          </span>
                        )}
                      </div>
                      {isSuperAdmin ? (
                        <select
                          value={pendingApprovalRoles[user.uid] || 'team_member'}
                          onChange={(e) =>
                            setPendingApprovalRoles((prev) => ({
                              ...prev,
                              [user.uid]: e.target.value as UserRole,
                            }))
                          }
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-3 py-2 text-xs font-bold text-[#101010] focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer"
                        >
                          {activeRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} {r.isSystem ? '(System)' : '(Custom)'}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="w-full bg-[#f0f4ec] border border-[#d6e3cd] rounded-xl px-3 py-2 text-xs font-bold text-[#333333] flex items-center justify-between">
                          <span>Team Member (Default)</span>
                          <span className="text-[10px] bg-white border border-[#c3d6b6] px-1.5 py-0.5 rounded text-[#598327]">Standard Role</span>
                        </div>
                      )}
                    </div>

                    {/* Dynamic Team & Profile Selection */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-[#666666] mb-1">
                          Assign Team:
                        </label>
                        <select
                          value={currentPending.teamId}
                          onChange={(e) => {
                            const tid = e.target.value;
                            const firstProf =
                              activeScopedProfiles.find((p) => p.teamId.toLowerCase() === tid.toLowerCase())?.code || '';
                            setPendingApprovalModules((prev) => ({
                              ...prev,
                              [user.uid]: {
                                ...currentPending,
                                teamId: tid,
                                profileCode: firstProf || currentPending.profileCode,
                              },
                            }));
                          }}
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#101010] cursor-pointer"
                        >
                          {activeScopedTeams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase tracking-wider text-[#666666] mb-1">
                          Assign Profile:
                        </label>
                        <select
                          value={currentPending.profileCode}
                          onChange={(e) =>
                            setPendingApprovalModules((prev) => ({
                              ...prev,
                              [user.uid]: {
                                ...currentPending,
                                profileCode: e.target.value,
                              },
                            }))
                          }
                          className="w-full bg-white border border-[#e2ebd9] rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#101010] cursor-pointer"
                        >
                          <option value="">— Team Default —</option>
                          {activeScopedProfiles.map((p) => (
                            <option key={p.code} value={p.code}>
                              {p.code} — {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Module Assignment */}
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-wider text-[#666666] mb-1">
                        Module Access Scope:
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'both', label: '⚡ Both' },
                          { id: 'pm', label: '💻 PM Only' },
                          { id: 'sales', label: '💼 Sales Only' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setPendingApprovalModules((prev) => ({
                                ...prev,
                                [user.uid]: {
                                  ...currentPending,
                                  module: m.id as ModuleAssignment,
                                },
                              }))
                            }
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer text-center ${
                              currentPending.module === m.id
                                ? 'bg-[#8cc540] text-[#101010] font-black shadow-2xs'
                                : 'bg-white text-[#666666] hover:text-[#101010] border border-[#e2ebd9]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      onClick={() => setRejectingUser(user)}
                      className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Decline / Reject</span>
                    </button>

                    <button
                      disabled={approvingUserId === user.uid}
                      onClick={() => {
                        const assignedRole = pendingApprovalRoles[user.uid] || 'team_member';
                        handleApprove(
                          user,
                          assignedRole,
                          currentPending.module,
                          currentPending.teamId,
                          currentPending.profileCode
                        );
                      }}
                      className="px-5 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center gap-1.5 shadow-md shadow-[#8cc540]/25 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {approvingUserId === user.uid ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-[#101010] border-t-transparent rounded-full animate-spin" />
                          <span>Approving...</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-4 h-4" />
                          <span>Approve & Grant Access</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );})}
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          MODALS (Clean Light Aesthetic)
          ======================================================== */}

      {/* Add / Edit User Modal */}
      {isAddUserOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setIsAddUserOpen(false)}
        >
          <div
            className="relative w-full max-w-lg max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-shrink-0 flex items-center justify-between p-4 sm:p-6 border-b border-[#e2ebd9] bg-[#f8faf6] z-10">
              <h3 className="text-base font-black text-[#101010]">
                {editingUser ? 'Edit Team Member Profile' : 'Add New Team Member'}
              </h3>
              <button
                onClick={() => setIsAddUserOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-[#edf3e7] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
                {/* Profile Avatar Selection */}
              <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2.5">
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider">
                  Member Profile Photo
                </label>
                <div className="flex items-center gap-3.5">
                  <div className="relative group shrink-0">
                    <img
                      src={formAvatarUrl || PRESET_AVATARS[0]}
                      alt="Avatar Preview"
                      className="w-14 h-14 rounded-xl object-cover ring-2 ring-[#8cc540] shadow-xs"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = PRESET_AVATARS[0];
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      className="absolute inset-0 bg-black/50 rounded-xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                      title="Upload Photo"
                    >
                      <Camera className="w-4 h-4 text-[#8cc540]" />
                    </button>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="file"
                      ref={avatarFileInputRef}
                      onChange={handleAvatarFileUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#8cc540]/15 text-[#3d591d] border border-[#8cc540]/30 hover:bg-[#8cc540]/30 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3 text-[#598327]" />
                        <span>Upload Photo</span>
                      </button>
                      <input
                        type="url"
                        placeholder="Or paste image URL"
                        value={formAvatarUrl || ''}
                        onChange={(e) => setFormAvatarUrl(e.target.value)}
                        className="flex-1 min-w-[130px] bg-white border border-[#e2ebd9] rounded-lg px-2.5 py-1 text-xs text-[#101010] placeholder-[#888888] focus:outline-none focus:ring-1 focus:ring-[#8cc540]"
                      />
                    </div>
                    {/* Preset Avatars Row */}
                    <div className="flex items-center gap-1.5 pt-1 overflow-x-auto pb-1">
                      <span className="text-[10px] text-[#666666] font-semibold shrink-0">Presets:</span>
                      {PRESET_AVATARS.slice(0, 7).map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setFormAvatarUrl(url)}
                          className={`w-6 h-6 rounded-lg overflow-hidden shrink-0 ring-1 transition-all cursor-pointer ${
                            formAvatarUrl === url ? 'ring-2 ring-[#8cc540] scale-110' : 'ring-[#e2ebd9] opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img src={url} alt={`preset-${idx}`} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Divya Bhardwaj"
                  value={formName || ''}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] placeholder-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                    User ID (Username) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. divya.bhardwaj"
                    value={formUserId || ''}
                    onChange={(e) => setFormUserId(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] placeholder-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-mono font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="e.g. divya@coozmoo.com"
                    value={formEmail || ''}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] placeholder-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                  Login Password
                </label>
                <input
                  type="text"
                  placeholder="Set account password (defaults to tiger2026)"
                  value={formPassword || ''}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] placeholder-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider">
                      Role
                    </label>
                    {!isSuperAdmin && (
                      <span className="text-[10px] text-amber-700 font-bold flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Super Admin Only
                      </span>
                    )}
                  </div>
                  {isSuperAdmin ? (
                    <>
                      <select
                        value={formRole}
                        onChange={(e) => setFormRole(e.target.value as UserRole)}
                        className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium cursor-pointer focus:ring-2 focus:ring-[#8cc540]/40"
                      >
                        {activeRoles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} {r.isSystem ? '(System)' : '(Custom)'}
                            {r.scopeType && r.scopeType !== 'global' ? ` • ${r.scopeType.toUpperCase()}-Scoped` : ''}
                          </option>
                        ))}
                      </select>
                      {(() => {
                        const selectedRoleDef = roles.find((r) => r.id === formRole);
                        if (!selectedRoleDef || !selectedRoleDef.scopeType || selectedRoleDef.scopeType === 'global') {
                          return null;
                        }
                        return (
                          <div className="mt-2 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 space-y-1">
                            <p className="font-bold">
                              Role Scope: {selectedRoleDef.scopeType.toUpperCase()}
                            </p>
                            {selectedRoleDef.assignedTeams && selectedRoleDef.assignedTeams.length > 0 && (
                              <p>Allowed Teams: {selectedRoleDef.assignedTeams.join(', ')}</p>
                            )}
                            {selectedRoleDef.assignedProfiles && selectedRoleDef.assignedProfiles.length > 0 && (
                              <p>Allowed Profiles: {selectedRoleDef.assignedProfiles.join(', ')}</p>
                            )}
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <div className="w-full bg-[#f0f4ec] border border-[#d6e3cd] rounded-xl px-3.5 py-2.5 text-xs text-[#333333] font-semibold flex items-center justify-between">
                      <span>{getRoleLabel(formRole)}</span>
                      <span className="text-[10px] bg-white border border-[#c3d6b6] px-2 py-0.5 rounded text-[#598327] font-bold">Locked</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                    Primary Team / Division
                  </label>
                  <select
                    value={formTeamId}
                    onChange={(e) => {
                      const nextTeamId = e.target.value;
                      setFormTeamId(nextTeamId);
                      if (nextTeamId && !formAssignedTeams.includes(nextTeamId)) {
                        setFormAssignedTeams((prev) => Array.from(new Set([nextTeamId, ...prev])));
                      }
                      const matchedTeam = teams.find((t) => t.id.toLowerCase() === nextTeamId.toLowerCase());
                      const teamProf = activeScopedProfiles.find(
                        (p) => p.teamId.toLowerCase() === nextTeamId.toLowerCase()
                      );
                      if (teamProf) {
                        setFormProfileCode(teamProf.code);
                      }
                      if (matchedTeam) {
                        setFormDepartment(matchedTeam.name);
                        setFormSalesDepartment(matchedTeam.code);
                      }
                    }}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium cursor-pointer"
                  >
                    {scopedTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code}){!t.isActive ? ' [Inactive]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                    Primary Profile Code
                  </label>
                  <select
                    value={formProfileCode}
                    onChange={(e) => {
                      const code = e.target.value as ProfileCode;
                      setFormProfileCode(code);
                      if (code && !formAssignedProfiles.includes(code)) {
                        setFormAssignedProfiles((prev) => Array.from(new Set([code, ...prev])));
                      }
                      const profObj = profiles.find((p) => p.code.toUpperCase() === code.toUpperCase());
                      if (profObj) {
                        setFormTeamId(profObj.teamId);
                        setFormDepartment(profObj.fullName || getDefaultDepartmentForProfile(code));
                      } else {
                        setFormDepartment(getDefaultDepartmentForProfile(code));
                      }
                    }}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium cursor-pointer"
                  >
                    <option value="">— No Specific Profile —</option>
                    {scopedProfiles.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.name} ({p.teamName || p.teamId.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Multi-Team & Multi-Profile Assignments */}
              <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-3">
                <div>
                  <label className="block text-[11px] font-black text-[#101010] uppercase tracking-wider mb-1.5">
                    Assigned Teams (Scope Coverage)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeScopedTeams.map((t) => {
                      const checked = formAssignedTeams.some((id) => id.toLowerCase() === t.id.toLowerCase());
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setFormAssignedTeams((prev) =>
                              checked ? prev.filter((id) => id.toLowerCase() !== t.id.toLowerCase()) : [...prev, t.id]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            checked
                              ? 'bg-[#101010] text-[#8cc540] border-[#101010]'
                              : 'bg-white text-[#555555] border-[#e2ebd9] hover:border-[#8cc540]'
                          }`}
                        >
                          {t.code} — {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-black text-[#101010] uppercase tracking-wider mb-1.5">
                    Assigned Profiles (Scope Coverage)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {activeScopedProfiles.map((p) => {
                      const checked = formAssignedProfiles.some((code) => code.toUpperCase() === p.code.toUpperCase());
                      return (
                        <button
                          key={p.code}
                          type="button"
                          onClick={() =>
                            setFormAssignedProfiles((prev) =>
                              checked
                                ? prev.filter((code) => code.toUpperCase() !== p.code.toUpperCase())
                                : [...prev, p.code]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                            checked
                              ? 'bg-[#8cc540] text-[#101010] border-[#8cc540]'
                              : 'bg-white text-[#555555] border-[#e2ebd9] hover:border-[#8cc540]'
                          }`}
                        >
                          {p.code} — {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                  Department
                </label>
                <input
                  type="text"
                  value={formDepartment || ''}
                  onChange={(e) => setFormDepartment(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                  Module Assignment
                </label>
                <select
                  value={formModuleAssignment}
                  onChange={(e) => setFormModuleAssignment(e.target.value as ModuleAssignment)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium cursor-pointer"
                >
                  <option value="both">Both (Project Management & Sales)</option>
                  <option value="pm">PM Only (Project Management)</option>
                  <option value="sales">Sales Only (Sales CRM)</option>
                </select>
              </div>

              {isSuperAdmin && formRole !== 'super_admin' && (
                <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="block text-[11px] font-black text-[#101010] uppercase tracking-wider">
                        Team Leaderboard &amp; Achievement Visibility
                      </label>
                      <p className="text-[10px] text-[#666666]">
                        Defaults to Own Team Only. Grant additional or all teams for this user only.
                      </p>
                    </div>
                    {formLeaderboardVisibilityMode !== 'own_only' && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormLeaderboardVisibilityMode('own_only');
                          setFormVisibleLeaderboardTeams([]);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer shrink-0"
                      >
                        Revoke Extra Access
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'own_only', label: 'Own Team Only' },
                        { id: 'custom', label: 'Additional Teams' },
                        { id: 'all', label: 'All Leaderboards' },
                      ] as { id: TeamVisibilityMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setFormLeaderboardVisibilityMode(opt.id);
                          if (opt.id === 'custom' && formVisibleLeaderboardTeams.length === 0 && formTeamId) {
                            setFormVisibleLeaderboardTeams([formTeamId]);
                          } else if (opt.id !== 'custom') {
                            setFormVisibleLeaderboardTeams([]);
                          }
                        }}
                        className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          formLeaderboardVisibilityMode === opt.id
                            ? 'bg-[#101010] text-[#8cc540] border-[#101010]'
                            : 'bg-white text-[#555555] border-[#e2ebd9] hover:border-[#8cc540]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {formLeaderboardVisibilityMode === 'custom' && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {teams
                        .filter((t) => t.isActive !== false)
                        .map((t) => {
                          const isPrimary = t.id.toLowerCase() === formTeamId.toLowerCase();
                          const checked =
                            isPrimary ||
                            formVisibleLeaderboardTeams.some(
                              (id) =>
                                id.toLowerCase() === t.id.toLowerCase() ||
                                id.toLowerCase() === t.code.toLowerCase()
                            );
                          return (
                            <button
                              key={t.id}
                              type="button"
                              disabled={isPrimary}
                              onClick={() =>
                                setFormVisibleLeaderboardTeams((prev) =>
                                  checked
                                    ? prev.filter(
                                        (id) =>
                                          id.toLowerCase() !== t.id.toLowerCase() &&
                                          id.toLowerCase() !== t.code.toLowerCase()
                                      )
                                    : [...prev, t.id]
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                isPrimary
                                  ? 'bg-[#e8f2dc] text-[#3d591d] border-[#8cc540] cursor-default'
                                  : checked
                                  ? 'bg-[#8cc540] text-[#101010] border-[#8cc540] cursor-pointer'
                                  : 'bg-white text-[#555555] border-[#e2ebd9] hover:border-[#8cc540] cursor-pointer'
                              }`}
                            >
                              {t.code} — {t.name}
                              {isPrimary ? ' (Primary)' : ''}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pinned Footer */}
            <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 sm:p-5 border-t border-[#e2ebd9] bg-[#f8faf6] z-10">
              <button
                type="button"
                onClick={() => setIsAddUserOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] hover:bg-[#f0f4ec] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 inline mr-1" />
                Save User
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

      {/* Quick Department & Profile Modal */}
      {quickDeptUser && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setQuickDeptUser(null)}
        >
          <div
            className="relative w-full max-w-lg max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-shrink-0 flex items-center justify-between p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6] z-10">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-[#8cc540]/15 text-[#436320] border border-[#8cc540]/30">
                  <Building2 className="w-5 h-5 text-[#598327]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#101010]">Update Member Department</h3>
                  <p className="text-xs text-[#666666]">
                    Assign profile-wise department for <span className="text-[#101010] font-bold">{quickDeptUser.name}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setQuickDeptUser(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-[#edf3e7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickSaveDept} className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
                {/* User Summary Card */}
              <div className="flex items-center gap-3 bg-[#f8faf6] p-3 rounded-2xl border border-[#e2ebd9]">
                <img
                  src={quickDeptUser.avatarUrl || PRESET_AVATARS[0]}
                  alt={quickDeptUser.name}
                  className="w-11 h-11 rounded-xl object-cover ring-1 ring-[#e2ebd9] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-black text-[#101010] truncate">{quickDeptUser.name}</h4>
                    <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-[#f0f4ec] text-[#436320] font-bold">
                      {quickDeptUser.userId}
                    </span>
                  </div>
                  <p className="text-xs text-[#666666] truncate mt-0.5">
                    Current: <span className="text-[#101010] font-medium">{quickDeptUser.department || 'N/A'}</span> ({quickDeptUser.profileCode || 'PR'})
                  </p>
                </div>
              </div>

              {/* 0. Select Team / Division */}
              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1.5">
                  1. Select Team / Department
                </label>
                <select
                  value={quickDeptTeamId}
                  onChange={(e) => {
                    const tid = e.target.value;
                    setQuickDeptTeamId(tid);
                    const matchedTeam = teams.find((t) => t.id.toLowerCase() === tid.toLowerCase());
                    const matchingProf = profiles.find((p) => p.teamId.toLowerCase() === tid.toLowerCase() && p.isActive);
                    if (matchingProf) setQuickDeptProfileCode(matchingProf.code);
                    if (!isCustomDept && matchedTeam) {
                      setQuickDepartment(matchedTeam.name);
                    }
                  }}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-bold cursor-pointer"
                >
                  {activeScopedTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code})
                      </option>
                    ))}
                </select>
              </div>

              {/* 1. Select Profile Code */}
              <div>
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-2">
                  2. Select Member Profile
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeScopedProfiles.map((profDef) => {
                    const code = profDef.code;
                    const sysProf = ALL_PROFILES[code as keyof typeof ALL_PROFILES];
                    const isSelected = quickDeptProfileCode.toUpperCase() === code.toUpperCase();
                    const isSMM = profDef.teamId.toLowerCase() === 'smm';
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          setQuickDeptProfileCode(code);
                          setQuickDeptTeamId(profDef.teamId);
                          if (!isCustomDept) {
                            setQuickDepartment(profDef.fullName || getDefaultDepartmentForProfile(code));
                          }
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer relative ${
                          isSelected
                            ? isSMM
                              ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-300'
                              : 'bg-blue-50 border-blue-400 ring-2 ring-blue-300'
                            : 'bg-[#f8faf6] border-[#e2ebd9] hover:border-[#8cc540]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-black px-2 py-0.5 rounded uppercase ${
                              isSMM ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {code} Profile
                          </span>
                          <span className="text-[10px] text-[#666666] font-semibold">
                            {profDef.teamName || profDef.teamId.toUpperCase()}
                          </span>
                        </div>
                        <h5 className="text-xs font-bold text-[#101010] mt-1 truncate">
                          {profDef.name || sysProf?.title || code}
                        </h5>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Select Department Preset or Enter Custom */}
              {(() => {
                const presets = PROFILE_DEPARTMENT_PRESETS[quickDeptProfileCode] || [];
                const showPresetSelect = presets.length > 0 && !isCustomDept;
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider">
                        2. Department Assignment
                      </label>
                      {presets.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIsCustomDept(!isCustomDept)}
                          className="text-[11px] text-[#598327] hover:underline font-bold cursor-pointer"
                        >
                          {isCustomDept ? '← Use Presets' : '✏️ Type Custom Department'}
                        </button>
                      )}
                    </div>

                    {showPresetSelect ? (
                      <select
                        value={quickDepartment || ''}
                        onChange={(e) => setQuickDepartment(e.target.value)}
                        className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium cursor-pointer"
                      >
                        {presets.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        value={quickDepartment || ''}
                        onChange={(e) => setQuickDepartment(e.target.value)}
                        placeholder="e.g. SEO Growth & Search Operations"
                        className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] font-medium"
                      />
                    )}
                  </div>
                );
              })()}

              {/* 3. Module Assignment */}
              <div className="space-y-2 pt-2 border-t border-[#e2ebd9]">
                <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider">
                  3. Module Assignment (Access Scope)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'both', label: '⚡ Both', desc: 'PM + Sales' },
                    { id: 'pm', label: '💻 PM Only', desc: 'Project Mgmt' },
                    { id: 'sales', label: '💼 Sales Only', desc: 'Sales CRM' },
                  ].map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setQuickModuleAssignment(mod.id as ModuleAssignment)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        quickModuleAssignment === mod.id
                          ? 'bg-[#8cc540]/20 border-[#8cc540] text-[#101010] ring-1 ring-[#8cc540]'
                          : 'bg-[#f8faf6] border-[#e2ebd9] text-[#666666]'
                      }`}
                    >
                      <span className="text-xs font-bold block text-[#101010]">{mod.label}</span>
                      <span className="text-[10px] text-[#666666] block mt-0.5">{mod.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Submit & Cancel (Pinned) */}
            <div className="flex-shrink-0 flex items-center justify-end gap-3 p-4 sm:p-5 border-t border-[#e2ebd9] bg-[#f8faf6] z-10">
              <button
                type="button"
                onClick={() => setQuickDeptUser(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] hover:bg-[#f0f4ec] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingQuickDept}
                className="px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] disabled:opacity-50 text-[#101010] shadow-md shadow-[#8cc540]/25 flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingQuickDept ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-[#101010] border-t-transparent rounded-full animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Update Department & Profile
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

      {/* Reject Request Modal */}
      {rejectingUser && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setRejectingUser(null)}
        >
          <div
            className="relative w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-6 space-y-4 overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200">
                <Ban className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#101010]">Decline Registration</h3>
                <p className="text-xs text-[#666666]">For {rejectingUser.name} ({rejectingUser.email})</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#101010] uppercase tracking-wider mb-1">
                Reason for Declining
              </label>
              <input
                type="text"
                value={rejectReason || ''}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setRejectingUser(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] hover:bg-[#f0f4ec] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 shadow-md cursor-pointer"
              >
                Confirm Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password & Provision Login Modal */}
      {resetPasswordUser && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => {
            setResetPasswordUser(null);
            setProvisionPassword('');
          }}
        >
          <div
            className="relative w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-6 space-y-4 overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#101010]">Manage Member Login &amp; Password</h3>
                <p className="text-xs text-[#666666]">For {resetPasswordUser.name} ({resetPasswordUser.userId})</p>
              </div>
            </div>

            <div className="p-3.5 bg-[#f8faf6] border border-[#e2ebd9] rounded-xl text-xs text-[#101010] space-y-1.5">
              <p className="font-semibold">
                Email: <span className="font-mono text-[#436320]">{resetPasswordUser.email}</span>
              </p>
              <p className="text-[#666666]">
                Send a Firebase password reset email to an already-activated member, or activate login credentials below if this member was added manually without Firebase login.
              </p>
            </div>

            <div className="p-3.5 bg-white border border-[#e2ebd9] rounded-xl space-y-2.5">
              <label className="block text-[11px] font-black text-[#101010] uppercase tracking-wider">
                Activate / Provision Login Password (for unactivated members)
              </label>
              <input
                type="text"
                placeholder="Enter password (min 6 characters)"
                value={provisionPassword}
                onChange={(e) => setProvisionPassword(e.target.value)}
                className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3.5 py-2 text-xs text-[#101010] font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
              />
              <button
                type="button"
                disabled={isProvisioningAuth || provisionPassword.trim().length < 6}
                onClick={handleProvisionLoginAccount}
                className="w-full py-2 rounded-xl text-xs font-black bg-[#101010] hover:bg-[#2a2a2a] text-[#8cc540] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {isProvisioningAuth ? 'Activating Login...' : 'Activate Login Credentials'}
              </button>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                onClick={() => {
                  setResetPasswordUser(null);
                  setProvisionPassword('');
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] hover:bg-[#f0f4ec] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleResetPassword}
                className="px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 cursor-pointer"
              >
                Send Reset Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View & Copy Account Info Modal */}
      {viewCredentialsUser && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setViewCredentialsUser(null)}
        >
          <div
            className="relative w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-6 space-y-5 overflow-y-auto my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#101010]">Member Account Details</h3>
                  <p className="text-xs text-[#666666]">{viewCredentialsUser.name}</p>
                </div>
              </div>
              <button
                onClick={() => setViewCredentialsUser(null)}
                className="p-1.5 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 bg-[#f8faf6] p-4 rounded-2xl border border-[#e2ebd9] text-xs">
              <div className="flex items-center justify-between py-1 border-b border-[#e2ebd9]">
                <span className="text-[#666666]">User ID (Username):</span>
                <span className="font-mono font-bold text-[#101010]">{viewCredentialsUser.userId}</span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-[#e2ebd9]">
                <span className="text-[#666666]">Email Address:</span>
                <span className="font-mono font-semibold text-[#101010]">{viewCredentialsUser.email}</span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-[#e2ebd9]">
                <span className="text-[#666666]">Authentication:</span>
                <span className="font-semibold text-[#436320]">
                  {viewCredentialsUser.authProvider || 'Email & Password'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-[#e2ebd9]">
                <span className="text-[#666666]">Assigned Department:</span>
                <span className="font-semibold text-[#101010]">
                  {viewCredentialsUser.department || resolveUserTeam(viewCredentialsUser, teams) || 'Unassigned'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#666666]">Account Status:</span>
                <span className="font-bold text-emerald-700 uppercase text-[10px]">
                  {viewCredentialsUser.status || 'active'}
                </span>
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900">
              💡 <strong>Login Tip:</strong> The member can sign in with <strong>Email &amp; Password</strong> using <code>{viewCredentialsUser.email}</code>.
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                onClick={() => {
                  const teamDisplay =
                    viewCredentialsUser.department || resolveUserTeam(viewCredentialsUser, teams) || 'Unassigned';
                  const creds = `IT SMM Tigers Account Info:\nName: ${viewCredentialsUser.name}\nUser ID: ${viewCredentialsUser.userId}\nEmail: ${viewCredentialsUser.email}\nTeam: ${teamDisplay}\nSign-in: Email & Password (use Forgot Password if needed)`;
                  navigator.clipboard.writeText(creds);
                  addToast('success', 'Copied to Clipboard', 'Account details copied to clipboard!');
                }}
                className="w-full py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] flex items-center justify-center gap-1.5 shadow-md shadow-[#8cc540]/20 cursor-pointer transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Account Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Super Admin Restricted Member Profile Modal */}
      {inspectingUser && (
        <MemberProfileAdminModal
          member={inspectingUser}
          onClose={() => setInspectingUser(null)}
          onEditUser={(user) => {
            setInspectingUser(null);
            openEditModal(user);
          }}
        />
      )}

      {/* Delete Member Confirmation Modal */}
      {deletingUser && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setDeletingUser(null)}
        >
          <div
            className="relative w-full max-w-md max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3rem)] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden my-auto flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-6 border-b border-[#e2ebd9] bg-rose-50 flex items-center gap-3 flex-shrink-0">
              <div className="p-3 rounded-2xl bg-rose-100 text-rose-600 border border-rose-200">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#101010]">Delete Member Profile</h3>
                <p className="text-xs text-rose-600 font-semibold">Permanent Action Warning</p>
              </div>
            </div>

            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto overscroll-contain flex-1">
              <p className="text-[#555555] leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <strong className="text-[#101010] font-bold">{deletingUser.name}</strong> (
                <span className="font-mono text-[#436320]">{deletingUser.userId}</span>)?
              </p>

              <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                <div className="flex justify-between">
                  <span className="text-[#666666]">Email:</span>
                  <span className="font-mono text-[#101010] font-medium">{deletingUser.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#666666]">Department:</span>
                  <span className="text-[#101010] font-medium">
                    {deletingUser.department || resolveUserTeam(deletingUser, teams) || 'Unassigned'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#666666]">Role:</span>
                  <span className="text-[#101010] capitalize font-medium">{deletingUser.role.replace('_', ' ')}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                ⚠️ This will permanently remove their credentials and access profile from both local storage and cloud database.
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeletingUser(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#f8faf6] hover:bg-[#edf3e7] text-[#555555] border border-[#e2ebd9] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-5 py-2.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/30 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  {isDeleting ? 'Deleting...' : 'Permanently Delete Member'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Team Modal */}
      {teamModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setTeamModalOpen(false)}
        >
          <div
            className="relative w-full max-w-md bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <h3 className="text-base font-black text-[#101010]">
                {editingTeam ? `Edit Team (${editingTeam.code})` : 'Add New Team / Department'}
              </h3>
              <button
                type="button"
                onClick={() => setTeamModalOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTeamModal} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-bold text-[#555555] uppercase mb-1">Team Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SEO Team, Design Studio"
                    value={teamFormName}
                    onChange={(e) => setTeamFormName(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-bold text-[#101010]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#555555] uppercase mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingTeam?.isSystem)}
                    placeholder="e.g. SEO"
                    value={teamFormCode}
                    onChange={(e) => setTeamFormCode(e.target.value.toUpperCase())}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-mono font-bold text-[#101010] disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#555555] uppercase mb-1">Assign Team Manager</label>
                <select
                  value={teamFormManagerId}
                  onChange={(e) => setTeamFormManagerId(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-bold text-[#101010] cursor-pointer"
                >
                  <option value="">— No Team Manager Assigned —</option>
                  {scopedUsers
                    .filter((u) => u.status === 'active')
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.name} ({u.role.replace(/_/g, ' ')})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#555555] uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Department responsibilities..."
                  value={teamFormDesc}
                  onChange={(e) => setTeamFormDesc(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-[#101010]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTeamModalOpen(false)}
                  className="px-4 py-2 rounded-xl font-bold text-[#666666] hover:bg-[#edf3e7] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  className="px-5 py-2 rounded-xl font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
                >
                  {isSavingConfig ? 'Saving...' : editingTeam ? 'Save Team' : 'Create Team'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Employees to Team Modal */}
      {assignTeamMembersTarget && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setAssignTeamMembersTarget(null)}
        >
          <div
            className="relative w-full max-w-lg max-h-[85vh] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6] flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-[#101010]">
                  Assign Employees to {assignTeamMembersTarget.name}
                </h3>
                <p className="text-xs text-[#666666]">
                  Selected employees will be assigned to {assignTeamMembersTarget.code} Team.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTeamMembersTarget(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {scopedUsers
                .filter((u) => u.status === 'active')
                .map((u) => {
                  const checked = selectedTeamMemberUids.includes(u.uid);
                  return (
                    <label
                      key={u.uid}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        checked ? 'bg-[#f0f4ec] border-[#8cc540]' : 'bg-white border-[#e2ebd9]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedTeamMemberUids((prev) =>
                              checked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                            )
                          }
                        />
                        <div>
                          <span className="text-xs font-black text-[#101010] block">{u.name}</span>
                          <span className="text-[11px] text-[#666666]">
                            Current: {resolveUserTeam(u, teams) || 'Unassigned'} • {u.profileCode || 'No Profile'}
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
            </div>
            <div className="p-4 border-t border-[#e2ebd9] bg-[#f8faf6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignTeamMembersTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingConfig}
                onClick={handleSaveTeamMemberAssignments}
                className="px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
              >
                {isSavingConfig ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Profile Modal */}
      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            className="relative w-full max-w-md bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <h3 className="text-base font-black text-[#101010]">
                {editingProfileDef ? `Edit Profile (${editingProfileDef.code})` : 'Add New Specialization Profile'}
              </h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfileModal} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#555555] uppercase mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingProfileDef)}
                    placeholder="e.g. SEO"
                    value={profFormCode}
                    onChange={(e) => setProfFormCode(e.target.value.toUpperCase())}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-mono font-bold text-[#101010] disabled:opacity-60"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-[#555555] uppercase mb-1">Profile Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SEO Specialist"
                    value={profFormName}
                    onChange={(e) => setProfFormName(e.target.value)}
                    className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-bold text-[#101010]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#555555] uppercase mb-1">Assign to Team *</label>
                <select
                  value={profFormTeamId}
                  onChange={(e) => setProfFormTeamId(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 font-bold text-[#101010] cursor-pointer"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#555555] uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Role & deliverable focus..."
                  value={profFormDesc}
                  onChange={(e) => setProfFormDesc(e.target.value)}
                  className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-2 text-[#101010]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="px-4 py-2 rounded-xl font-bold text-[#666666] hover:bg-[#edf3e7] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  className="px-5 py-2 rounded-xl font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
                >
                  {isSavingConfig ? 'Saving...' : editingProfileDef ? 'Save Profile' : 'Create Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Employees to Profile Modal */}
      {assignProfileMembersTarget && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setAssignProfileMembersTarget(null)}
        >
          <div
            className="relative w-full max-w-lg max-h-[85vh] bg-white border border-[#e2ebd9] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-[#e2ebd9] bg-[#f8faf6] flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-[#101010]">
                  Assign Employees to {assignProfileMembersTarget.code} Profile
                </h3>
                <p className="text-xs text-[#666666]">
                  Updates profile specialization and aligns team to {assignProfileMembersTarget.teamName}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignProfileMembersTarget(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {scopedUsers
                .filter((u) => u.status === 'active')
                .map((u) => {
                  const checked = selectedProfileMemberUids.includes(u.uid);
                  return (
                    <label
                      key={u.uid}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        checked ? 'bg-[#f0f4ec] border-[#8cc540]' : 'bg-white border-[#e2ebd9]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedProfileMemberUids((prev) =>
                              checked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid]
                            )
                          }
                        />
                        <div>
                          <span className="text-xs font-black text-[#101010] block">{u.name}</span>
                          <span className="text-[11px] text-[#666666]">
                            Current: {u.profileCode || 'No Profile'} ({resolveUserTeam(u, teams) || 'Unassigned'})
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
            </div>
            <div className="p-4 border-t border-[#e2ebd9] bg-[#f8faf6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignProfileMembersTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#666666] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingConfig}
                onClick={handleSaveProfileMemberAssignments}
                className="px-5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
              >
                {isSavingConfig ? 'Saving...' : 'Save Assignments'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
