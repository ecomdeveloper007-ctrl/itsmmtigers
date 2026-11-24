import React, { useMemo, useState } from 'react';
import {
  Building2,
  Plus,
  Search,
  Edit3,
  Power,
  Users,
  ShieldCheck,
  Briefcase,
  Target,
  Calendar,
  X,
  Check,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../context/PermissionContext';
import { OrgService } from '../../services/orgService';
import { OrgTeam } from '../../types';

export const TeamManagementView: React.FC = () => {
  const { teams, profiles, dynamicKPIs, saveTeam, toggleTeamStatus, isLoadingOrg } = useOrg();
  const { allUsers, currentUser, isSuperAdmin } = useAuth();
  const { hasPermission } = usePermissions();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailTeam, setDetailTeam] = useState<OrgTeam | null>(null);
  const [editingTeam, setEditingTeam] = useState<OrgTeam | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Modal Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [managerIds, setManagerIds] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [userPickerSearch, setUserPickerSearch] = useState('');

  const canCreate = hasPermission('org.teams', 'create');
  const canEditGlobal = hasPermission('org.teams', 'edit');
  const canManageStatus = hasPermission('org.teams', 'manage');
  const canManageTeamMembers = hasPermission('org.team_members', 'manage');

  // If user is not Super Admin and lacks org.teams.view, scope to authorized teams
  const visibleTeams = useMemo(() => {
    const base =
      isSuperAdmin || hasPermission('org.teams', 'view')
        ? teams
        : OrgService.getAuthorizedTeams(currentUser, teams);

    return base.filter((t) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.code.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [teams, currentUser, isSuperAdmin, hasPermission, search, statusFilter]);

  const activeUsers = useMemo(
    () => allUsers.filter((u) => u.status === 'active').sort((a, b) => a.name.localeCompare(b.name)),
    [allUsers]
  );

  const filteredPickerUsers = useMemo(() => {
    const q = userPickerSearch.trim().toLowerCase();
    if (!q) return activeUsers;
    return activeUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q)
    );
  }, [activeUsers, userPickerSearch]);

  const stats = useMemo(() => {
    const activeCount = teams.filter((t) => t.status === 'active').length;
    const uniqueManagers = new Set(teams.flatMap((t) => t.managerIds || []));
    const uniqueMembers = new Set(teams.flatMap((t) => t.memberIds || []));
    return {
      total: teams.length,
      active: activeCount,
      managers: uniqueManagers.size,
      members: uniqueMembers.size,
    };
  }, [teams]);

  const openCreateModal = () => {
    setEditingTeam(null);
    setName('');
    setCode('');
    setDescription('');
    setStatus('active');
    setManagerIds([]);
    setMemberIds([]);
    setUserPickerSearch('');
    setIsModalOpen(true);
  };

  const openEditModal = (team: OrgTeam) => {
    setEditingTeam(team);
    setName(team.name);
    setCode(team.code);
    setDescription(team.description || '');
    setStatus(team.status);
    setManagerIds(team.managerIds || []);
    setMemberIds(team.memberIds || []);
    setUserPickerSearch('');
    setIsModalOpen(true);
  };

  const toggleId = (list: string[], setList: (next: string[]) => void, uid: string) => {
    if (list.includes(uid)) {
      setList(list.filter((id) => id !== uid));
    } else {
      setList([...list, uid]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setIsSaving(true);
    try {
      const saved = await saveTeam({
        id: editingTeam?.id,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        description: description.trim(),
        status,
        managerIds,
        memberIds,
      });
      if (saved) {
        setIsModalOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const getUserName = (uid: string) => {
    const found = allUsers.find((u) => u.uid === uid);
    return found ? found.name : uid;
  };

  const canEditSpecificTeam = (team: OrgTeam) => {
    if (isSuperAdmin || canEditGlobal) return true;
    return canManageTeamMembers && OrgService.isTeamManager(currentUser, team);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-[#8cc540]/15 text-[#436320] border border-[#8cc540]/30">
              <Building2 className="w-5 h-5 text-[#598327]" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Organization Settings → Team Management
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Dynamically create and manage teams or departments, assign team managers/evaluators, and map employees across one or multiple teams.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Team</span>
          </button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
          <span className="text-[10px] font-bold text-[#666666] uppercase tracking-wider block">
            Configured Teams
          </span>
          <span className="text-2xl font-black text-[#101010] mt-1 block">{stats.total}</span>
        </div>
        <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
          <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
            Active Teams
          </span>
          <span className="text-2xl font-black text-emerald-700 mt-1 block">{stats.active}</span>
        </div>
        <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
          <span className="text-[10px] font-bold text-indigo-800 uppercase tracking-wider block">
            Assigned Managers
          </span>
          <span className="text-2xl font-black text-indigo-700 mt-1 block">{stats.managers}</span>
        </div>
        <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm">
          <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block">
            Assigned Members
          </span>
          <span className="text-2xl font-black text-amber-700 mt-1 block">{stats.members}</span>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by team name, code, or description..."
            className="w-full bg-[#f8faf6] border border-[#e2ebd9] rounded-xl pl-9 pr-8 py-2 text-xs font-bold text-[#101010] placeholder:text-[#888888] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#888888] hover:text-[#101010]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(['all', 'active', 'inactive'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                statusFilter === s
                  ? 'bg-[#8cc540] text-[#101010] font-black shadow-xs'
                  : 'bg-[#f8faf6] text-[#666666] border border-[#e2ebd9] hover:text-[#101010]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Team List / Empty State */}
      {isLoadingOrg ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-sm font-bold text-[#666666]">
          Loading dynamic teams...
        </div>
      ) : visibleTeams.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-3 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#f3f8ef] border border-[#e2ebd9] flex items-center justify-center mx-auto text-[#598327]">
            <Building2 className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-[#101010]">
            {teams.length === 0 ? 'No teams created yet' : 'No matching teams found'}
          </h3>
          <p className="text-xs text-[#666666] max-w-md mx-auto">
            {teams.length === 0
              ? 'No dynamic teams or departments have been configured in the database yet. Create a team to assign managers, members, optional profiles, and KPIs.'
              : 'Try adjusting your search or status filter.'}
          </p>
          {teams.length === 0 && canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Team
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                  <th className="py-4 px-5">Team / Department</th>
                  <th className="py-4 px-4">Team Managers</th>
                  <th className="py-4 px-4">Members</th>
                  <th className="py-4 px-4">Profiles & KPIs</th>
                  <th className="py-4 px-4">Created</th>
                  <th className="py-4 px-4">Status</th>
                  <th className="py-4 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf3e7] text-xs">
                {visibleTeams.map((team) => {
                  const teamProfiles = profiles.filter((p) => p.teamId === team.id);
                  const teamKpis = dynamicKPIs.filter((k) => k.teamId === team.id && k.status !== 'archived');

                  return (
                    <tr key={team.id} className="hover:bg-[#f8faf6] transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-start gap-2.5">
                          <span className="px-2 py-1 rounded-lg bg-[#101010] text-[#8cc540] font-mono text-[11px] font-black shrink-0">
                            {team.code}
                          </span>
                          <div>
                            <p className="font-black text-[#101010] text-sm">{team.name}</p>
                            <p className="text-[11px] text-[#666666] line-clamp-2 mt-0.5 max-w-xs">
                              {team.description || 'No description'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        {(team.managerIds || []).length === 0 ? (
                          <span className="text-[11px] text-[#888888] italic">Unassigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {team.managerIds.slice(0, 2).map((mid) => (
                              <span
                                key={mid}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold"
                              >
                                <ShieldCheck className="w-3 h-3" />
                                {getUserName(mid)}
                              </span>
                            ))}
                            {team.managerIds.length > 2 && (
                              <span className="px-2 py-0.5 rounded-lg bg-[#f0f4ec] text-[#555555] text-[10px] font-bold">
                                +{team.managerIds.length - 2} more
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f8faf6] border border-[#e2ebd9] font-bold text-[#101010]">
                          <Users className="w-3.5 h-3.5 text-[#598327]" />
                          <span>{team.memberIds?.length || 0} members</span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-bold">
                            <Briefcase className="w-3 h-3" />
                            {teamProfiles.length} profiles
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                            <Target className="w-3 h-3" />
                            {teamKpis.length} KPIs
                          </span>
                        </div>
                      </td>

                      <td className="py-4 px-4 whitespace-nowrap text-[#666666]">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#888888]" />
                          <span>
                            {team.createdAt
                              ? new Date(team.createdAt).toLocaleDateString()
                              : '—'}
                          </span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                            team.status === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {team.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTeam(team)}
                            className="p-2 rounded-xl text-[#555555] hover:text-[#101010] hover:bg-[#f0f4ec] transition-colors cursor-pointer"
                            title="View Team Overview"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {canEditSpecificTeam(team) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(team)}
                              className="p-2 rounded-xl text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                              title="Edit Team & Assign Members"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {canManageStatus && (
                            <button
                              type="button"
                              onClick={() =>
                                toggleTeamStatus(
                                  team.id,
                                  team.status === 'active' ? 'inactive' : 'active'
                                )
                              }
                              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                                team.status === 'active'
                                  ? 'text-amber-600 hover:bg-amber-50'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={team.status === 'active' ? 'Deactivate Team' : 'Activate Team'}
                            >
                              <Power className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Team Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#8cc540]/20 text-[#436320]">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#101010]">
                    {editingTeam ? `Edit Team: ${editingTeam.name}` : 'Create Dynamic Team / Department'}
                  </h3>
                  <p className="text-[11px] text-[#666666]">
                    Configure team identity, authorized managers/evaluators, and member roster.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Team Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Development, Design, Customer Support"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Team Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g., DEV, SEO"
                    maxLength={16}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-black font-mono uppercase text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Team Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Scope, responsibilities, or business unit details"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-medium text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {/* Filter for User Assignments */}
              <div className="pt-2 border-t border-[#edf3e7] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#101010]">
                    Assign Team Managers & Team Members
                  </span>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-[#888888] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userPickerSearch}
                      onChange={(e) => setUserPickerSearch(e.target.value)}
                      placeholder="Filter employees..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs text-[#101010]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Managers Picker */}
                  <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-indigo-800 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        Team Managers / Evaluators ({managerIds.length})
                      </span>
                    </div>
                    <p className="text-[10px] text-[#666666]">
                      Authorized to evaluate members and review submissions for this team only.
                    </p>
                    <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                      {filteredPickerUsers.map((u) => {
                        const selected = managerIds.includes(u.uid);
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => toggleId(managerIds, setManagerIds, u.uid)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-indigo-100 text-indigo-950 font-bold border border-indigo-200'
                                : 'bg-white text-[#333333] hover:bg-[#f0f4ec] border border-transparent'
                            }`}
                          >
                            <div className="truncate pr-2">
                              <span className="block truncate">{u.name}</span>
                              <span className="block text-[10px] text-[#666666] truncate">
                                {u.email}
                              </span>
                            </div>
                            {selected && <Check className="w-3.5 h-3.5 text-indigo-700 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Members Picker */}
                  <div className="p-3.5 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-[#436320] flex items-center gap-1.5">
                        <Users className="w-4 h-4" />
                        Assigned Members ({memberIds.length})
                      </span>
                    </div>
                    <p className="text-[10px] text-[#666666]">
                      Employees can belong to one or multiple teams without affecting historical records.
                    </p>
                    <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                      {filteredPickerUsers.map((u) => {
                        const selected = memberIds.includes(u.uid);
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => toggleId(memberIds, setMemberIds, u.uid)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#8cc540]/25 text-[#101010] font-bold border border-[#8cc540]/50'
                                : 'bg-white text-[#333333] hover:bg-[#f0f4ec] border border-transparent'
                            }`}
                          >
                            <div className="truncate pr-2">
                              <span className="block truncate">{u.name}</span>
                              <span className="block text-[10px] text-[#666666] truncate">
                                {u.email}
                              </span>
                            </div>
                            {selected && <Check className="w-3.5 h-3.5 text-[#436320] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e2ebd9]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#f5f5f5] hover:bg-[#e8ece4] text-[#333333] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 disabled:opacity-60 cursor-pointer"
                >
                  {isSaving ? 'Saving...' : editingTeam ? 'Save Team Changes' : 'Create Team'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Team Overview Modal */}
      {detailTeam && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setDetailTeam(null)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-[#101010] text-[#8cc540] font-mono text-xs font-black">
                    {detailTeam.code}
                  </span>
                  <h3 className="text-lg font-black text-[#101010]">{detailTeam.name}</h3>
                </div>
                <p className="text-xs text-[#666666] mt-1">
                  {detailTeam.description || 'No description provided.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTeam(null)}
                className="p-2 rounded-xl text-[#888888] hover:text-[#101010] hover:bg-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div>
                <h4 className="font-black text-[#101010] mb-2">
                  Assigned Managers ({detailTeam.managerIds?.length || 0})
                </h4>
                {(detailTeam.managerIds || []).length === 0 ? (
                  <p className="text-[#888888]">No managers assigned.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {detailTeam.managerIds.map((id) => (
                      <span
                        key={id}
                        className="px-3 py-1 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold"
                      >
                        {getUserName(id)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-black text-[#101010] mb-2">
                  Assigned Members ({detailTeam.memberIds?.length || 0})
                </h4>
                {(detailTeam.memberIds || []).length === 0 ? (
                  <p className="text-[#888888]">No members assigned.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {detailTeam.memberIds.map((id) => (
                      <span
                        key={id}
                        className="px-3 py-1 rounded-xl bg-[#f3f8ef] text-[#3d591d] border border-[#8cc540]/30 font-bold"
                      >
                        {getUserName(id)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-black text-[#101010] mb-2">Associated Profiles</h4>
                {(() => {
                  const linked = profiles.filter((p) => p.teamId === detailTeam.id);
                  if (linked.length === 0) {
                    return (
                      <div className="p-3 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] text-[#666666] flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-[#598327]" />
                        <span>This team operates without profiles (team-level KPIs apply directly).</span>
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {linked.map((p) => (
                        <div
                          key={p.id}
                          className="p-3 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] flex items-center justify-between"
                        >
                          <div>
                            <span className="font-black text-[#101010]">{p.name}</span>
                            <span className="ml-2 font-mono text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold">
                              {p.code}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#666666]">
                            {p.memberIds?.length || 0} members
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div>
                <h4 className="font-black text-[#101010] mb-2">Configured KPIs</h4>
                {(() => {
                  const linkedKpis = dynamicKPIs.filter((k) => k.teamId === detailTeam.id);
                  if (linkedKpis.length === 0) {
                    return <p className="text-[#888888]">No KPIs assigned to this team yet.</p>;
                  }
                  return (
                    <div className="space-y-2">
                      {linkedKpis.map((k) => (
                        <div
                          key={k.id}
                          className="p-3 rounded-xl bg-[#f8faf6] border border-[#e2ebd9] flex items-center justify-between gap-3"
                        >
                          <div>
                            <span className="font-black text-[#101010]">{k.name}</span>
                            <span className="ml-2 text-[10px] text-[#666666]">
                              ({k.evaluationFrequency} • Target: {k.targetValue} {k.measurementUnit})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-[#436320]">{k.weightage}%</span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white border border-[#e2ebd9]">
                              {k.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
