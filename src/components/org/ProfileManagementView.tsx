import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Plus,
  Search,
  Edit3,
  Power,
  Users,
  Target,
  Building2,
  X,
  Check,
} from 'lucide-react';
import { useOrg } from '../../context/OrgContext';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../context/PermissionContext';
import { OrgProfile } from '../../types';

export const ProfileManagementView: React.FC = () => {
  const { profiles, teams, dynamicKPIs, saveProfile, toggleProfileStatus, isLoadingOrg } = useOrg();
  const { allUsers } = useAuth();
  const { hasPermission } = usePermissions();

  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<OrgProfile | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Modal Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [teamId, setTeamId] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');

  const canCreate = hasPermission('org.profiles', 'create');
  const canEdit = hasPermission('org.profiles', 'edit');
  const canManage = hasPermission('org.profiles', 'manage');

  const activeUsers = useMemo(
    () => allUsers.filter((u) => u.status === 'active').sort((a, b) => a.name.localeCompare(b.name)),
    [allUsers]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return activeUsers;
    return activeUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q)
    );
  }, [activeUsers, userSearch]);

  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      const matchesTeam =
        teamFilter === 'all' ||
        (teamFilter === 'unassigned' ? !p.teamId : p.teamId === teamFilter);
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchesSearch && matchesTeam && matchesStatus;
    });
  }, [profiles, search, teamFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingProfile(null);
    setName('');
    setCode('');
    setDescription('');
    setTeamId('');
    setStatus('active');
    setMemberIds([]);
    setUserSearch('');
    setIsModalOpen(true);
  };

  const openEditModal = (profile: OrgProfile) => {
    setEditingProfile(profile);
    setName(profile.name);
    setCode(profile.code);
    setDescription(profile.description || '');
    setTeamId(profile.teamId || '');
    setStatus(profile.status);
    setMemberIds(profile.memberIds || []);
    setUserSearch('');
    setIsModalOpen(true);
  };

  const toggleMember = (uid: string) => {
    if (memberIds.includes(uid)) {
      setMemberIds(memberIds.filter((id) => id !== uid));
    } else {
      setMemberIds([...memberIds, uid]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim()) return;
    setIsSaving(true);
    try {
      const saved = await saveProfile({
        id: editingProfile?.id,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        description: description.trim(),
        teamId,
        status,
        memberIds,
      });
      if (saved) {
        setIsModalOpen(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const getTeamLabel = (tid: string) => {
    if (!tid) return 'Team-Independent (Optional)';
    const t = teams.find((item) => item.id === tid);
    return t ? `${t.name} (${t.code})` : tid;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 sm:p-7 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
              <Briefcase className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#101010] tracking-tight">
              Organization Settings → Profile Management
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#666666] mt-1.5">
            Create dynamic role profiles (such as PR, WR, RR, DR, HW or new custom roles), link single or multiple profiles to teams, and assign employees. Teams can also operate without profiles.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/25 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Profile</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-3xl border border-[#e2ebd9] shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by profile name, code, or description..."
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

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter by Team"
            className="bg-[#f8faf6] border border-[#e2ebd9] rounded-xl px-3 py-1.5 text-xs font-bold text-[#101010]"
          >
            <option value="all">All Teams</option>
            <option value="unassigned">No Team Assigned</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>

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

      {/* Table / Empty State */}
      {isLoadingOrg ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center text-sm font-bold text-[#666666]">
          Loading dynamic profiles...
        </div>
      ) : filteredProfiles.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] p-12 text-center space-y-3 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-200 flex items-center justify-center mx-auto text-purple-700">
            <Briefcase className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-[#101010]">
            {profiles.length === 0 ? 'No profiles configured yet' : 'No matching profiles found'}
          </h3>
          <p className="text-xs text-[#666666] max-w-md mx-auto">
            {profiles.length === 0
              ? 'Profiles are optional—teams can operate with or without profiles. Create a profile when you want specialized KPIs or role sub-groups within a team.'
              : 'Try clearing or adjusting your filters.'}
          </p>
          {profiles.length === 0 && canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Profile
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-[#e2ebd9] overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e2ebd9] bg-[#f8faf6] text-[11px] font-black text-[#555555] uppercase tracking-wider">
                  <th className="py-4 px-5">Profile Name & Code</th>
                  <th className="py-4 px-4">Associated Team</th>
                  <th className="py-4 px-4">Assigned Members</th>
                  <th className="py-4 px-4">Applicable KPIs</th>
                  <th className="py-4 px-4">Status</th>
                  <th className="py-4 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf3e7] text-xs">
                {filteredProfiles.map((profile) => {
                  const applicableKpis = dynamicKPIs.filter(
                    (k) => k.profileId === profile.id && k.status !== 'archived'
                  );

                  return (
                    <tr key={profile.id} className="hover:bg-[#f8faf6] transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-start gap-2.5">
                          <span className="px-2 py-1 rounded-lg bg-purple-100 text-purple-900 font-mono text-[11px] font-black shrink-0">
                            {profile.code}
                          </span>
                          <div>
                            <p className="font-black text-[#101010] text-sm">{profile.name}</p>
                            <p className="text-[11px] text-[#666666] line-clamp-2 mt-0.5 max-w-xs">
                              {profile.description || 'No description'}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f8faf6] border border-[#e2ebd9] font-bold text-[#101010]">
                          <Building2 className="w-3.5 h-3.5 text-[#598327]" />
                          <span>{getTeamLabel(profile.teamId)}</span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f3f8ef] border border-[#8cc540]/30 font-bold text-[#3d591d]">
                          <Users className="w-3.5 h-3.5" />
                          <span>{profile.memberIds?.length || 0} members</span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 font-bold text-amber-800">
                          <Target className="w-3.5 h-3.5" />
                          <span>{applicableKpis.length} KPIs</span>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                            profile.status === 'active'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {profile.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(profile)}
                              className="p-2 rounded-xl text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                              title="Edit Profile & Assign Members"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              onClick={() =>
                                toggleProfileStatus(
                                  profile.id,
                                  profile.status === 'active' ? 'inactive' : 'active'
                                )
                              }
                              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                                profile.status === 'active'
                                  ? 'text-amber-600 hover:bg-amber-50'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={
                                profile.status === 'active'
                                  ? 'Deactivate Profile'
                                  : 'Activate Profile'
                              }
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

      {/* Create / Edit Profile Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[calc(100vh-2rem)] bg-white border border-[#e2ebd9] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-[#e2ebd9] bg-[#f8faf6]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-100 text-purple-800">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#101010]">
                    {editingProfile ? `Edit Profile: ${editingProfile.name}` : 'Create Dynamic Profile'}
                  </h3>
                  <p className="text-[11px] text-[#666666]">
                    Link to any team (optional) and assign employees to this profile.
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

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Profile Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Paid Reachouts, SEO Specialist, Frontend Lead"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Profile Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="e.g., PR, WR, SEO1"
                    maxLength={12}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-black font-mono uppercase text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#333333] mb-1">
                    Associated Team (Optional)
                  </label>
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] text-xs font-bold text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                  >
                    <option value="">No Specific Team (Independent)</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.code}) {t.status === 'inactive' ? '[Inactive]' : ''}
                      </option>
                    ))}
                  </select>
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

              <div>
                <label className="block text-xs font-bold text-[#333333] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Role focus and responsibilities"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2ebd9] bg-[#f8faf6] focus:bg-white text-xs font-medium text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40"
                />
              </div>

              {/* Member Assignment */}
              <div className="p-4 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9] space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#101010] flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#598327]" />
                    Assign Members to Profile ({memberIds.length})
                  </span>
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter employees..."
                    className="px-3 py-1 rounded-lg border border-[#e2ebd9] bg-white text-xs text-[#101010]"
                  />
                </div>
                <p className="text-[10px] text-[#666666]">
                  An employee can be assigned to one or multiple profiles without modifying historical evaluations.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {filteredUsers.map((u) => {
                    const selected = memberIds.includes(u.uid);
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => toggleMember(u.uid)}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#8cc540]/25 text-[#101010] font-bold border border-[#8cc540]/50'
                            : 'bg-white text-[#333333] hover:bg-[#f0f4ec] border border-transparent'
                        }`}
                      >
                        <div className="truncate pr-2">
                          <span className="block truncate">{u.name}</span>
                          <span className="block text-[10px] text-[#666666] truncate">{u.email}</span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-[#436320] shrink-0" />}
                      </button>
                    );
                  })}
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
                  {isSaving ? 'Saving...' : editingProfile ? 'Save Profile Changes' : 'Create Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
