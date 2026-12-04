import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { useSales } from '../../context/SalesContext';
import {
  Trophy,
  Users,
  LayoutDashboard,
  Shield,
  Sliders,
  Calendar,
  FileSpreadsheet,
  FileText,
  Activity,
  LogOut,
  ChevronDown,
  User,
  PlusCircle,
  Sparkles,
  Lock,
  Menu,
  X,
  Flame,
  Camera,
  Edit3,
  Eye,
  TrendingUp,
  Building,
  Target,
  Calculator,
  ShieldCheck,
  UserCheck,
  Award,
  UploadCloud,
  Layers,
  KeyRound,
  Crown,
} from 'lucide-react';
import { usePermissions } from '../../context/PermissionContext';
import { EditProfileModal } from './EditProfileModal';
import {
  MONTH_NAMES,
  getMonthDateRange,
  getMondayToSundayWeekRange,
  getTodayISODate,
  normalizePMEntryType,
} from '../../utils/monthUtils';
import { PMPeriodType } from '../../types';

export const Header: React.FC = () => {
  const { currentUser, logout, switchUser, allUsers, isSuperAdmin, isAdmin, isTeamMember, isViewer, pendingCount } = useAuth();
  const {
    selectedPeriodType,
    setSelectedPeriodType,
    selectedDate,
    setSelectedDate,
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear,
    selectedPeriodId,
    setSelectedPeriodId,
    availableMonths,
    availableYears,
    periods,
    isEntryLocked,
    openWinnerModal,
    activeTab,
    setActiveTab,
    openDataEntryModal,
    activeModule,
    setActiveModule,
  } = useApp();

  const { openSalesEntryModal, setSalesActiveTab, salesActiveTab, setIsSalesImportModalOpen } = useSales();
  const { hasPermission, canAccessSection, canAccessModule, roles, userDataScope, isScopeRestricted } = usePermissions();

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isDemoSwitchOpen, setIsDemoSwitchOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isSalesAdminMenuOpen, setIsSalesAdminMenuOpen] = useState(false);
  const [isSalesEntryDropdownOpen, setIsSalesEntryDropdownOpen] = useState(false);

  const salesEntryDropdownRef = useRef<HTMLDivElement>(null);
  const salesAdminMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        salesEntryDropdownRef.current &&
        !salesEntryDropdownRef.current.contains(event.target as Node)
      ) {
        setIsSalesEntryDropdownOpen(false);
      }
      if (
        salesAdminMenuRef.current &&
        !salesAdminMenuRef.current.contains(event.target as Node)
      ) {
        setIsSalesAdminMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const weeklyPeriods = periods.filter(
    (p) =>
      p.month === selectedMonth &&
      p.year === selectedYear &&
      normalizePMEntryType(p.periodType) === 'weekly'
  );
  const currentPeriod = weeklyPeriods.find((p) => p.id === selectedPeriodId);
  const isCurrentLocked =
    activeModule === 'pm' &&
    (selectedPeriodType === 'daily'
      ? selectedDate !== 'all' &&
        isEntryLocked({
          entryType: 'daily',
          month: selectedMonth,
          year: selectedYear,
          entryDate: selectedDate,
        })
      : selectedPeriodType === 'monthly'
      ? isEntryLocked({
          entryType: 'monthly',
          month: selectedMonth,
          year: selectedYear,
        })
      : currentPeriod?.status === 'locked');

  const monthSelectOptions = MONTH_NAMES.filter(
    (m) => availableMonths.includes(m) || m.toLowerCase() === selectedMonth.toLowerCase()
  );
  const yearSelectOptions = Array.from(new Set([...availableYears, selectedYear])).sort((a, b) => b - a);
  const activeMonthRange = getMonthDateRange(selectedMonth, selectedYear);

  const handleDailyDateChange = (nextDate: string) => {
    setSelectedDate(nextDate || getTodayISODate());
    if (nextDate && nextDate !== 'all') {
      const info = getMondayToSundayWeekRange(nextDate);
      setSelectedMonth(info.month);
      setSelectedYear(info.year);
    }
  };

  const getRoleDisplayName = (roleId?: string) => {
    if (!roleId) return 'Member';
    const roleDef = roles.find((r) => r.id === roleId);
    if (roleDef?.name) return roleDef.name;
    return roleId.replace(/_/g, ' ');
  };

  const getRoleBadge = (roleId?: string) => {
    const label = getRoleDisplayName(roleId);
    const scopeSuffix =
      roleId === currentUser?.role && isScopeRestricted
        ? ` • ${
            userDataScope.scopeType === 'team'
              ? 'Team-Scoped'
              : userDataScope.scopeType === 'profile'
              ? 'Profile-Scoped'
              : 'Team + Profile'
          }`
        : '';

    switch (roleId) {
      case 'super_admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-[#8cc540]/20 text-[#436320] border border-[#8cc540]/40">
            <Shield className="w-3 h-3" /> {label}
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-50 text-blue-700 border border-blue-200">
            <Shield className="w-3 h-3" /> {label}
            {scopeSuffix}
          </span>
        );
      case 'sales_member':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <User className="w-3 h-3" /> {label}
            {scopeSuffix}
          </span>
        );
      case 'viewer':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
            <Eye className="w-3 h-3" /> {label}
            {scopeSuffix}
          </span>
        );
      case 'team_member':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#8cc540]/15 text-[#3d591d] border border-[#8cc540]/30">
            <User className="w-3 h-3" /> {label}
            {scopeSuffix}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#f0f4ec] text-[#436320] border border-[#e2ebd9]">
            <ShieldCheck className="w-3 h-3" /> {label}
            {scopeSuffix}
          </span>
        );
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#e2ebd9] shadow-xs">
      {/* Super Admin / Active Session Bar */}
      <div className="bg-[#101010] border-b border-[#222222] px-4 py-1.5 text-xs text-[#e0e0e0] flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 font-semibold text-[#8cc540]">
            <Flame className="w-3.5 h-3.5 text-[#8cc540] animate-pulse" />
            Active Session:
          </span>
          <span className="text-[#cccccc]">
            <strong className="text-white font-bold">{currentUser?.name}</strong>{' '}
            <span className="text-[#888888] font-mono text-[11px]">({currentUser?.email})</span>
          </span>
          {isSuperAdmin && (
            <span className="px-2 py-0.2 rounded text-[10px] font-black bg-[#8cc540]/20 text-[#8cc540] border border-[#8cc540]/40">
              Super Admin
            </span>
          )}
        </div>

        {/* Super Admin Pending Approvals Alert Badge */}
        {isSuperAdmin && pendingCount > 0 && (
          <button
            onClick={() => setActiveTab('user-management')}
            className="px-3 py-0.5 rounded-full text-xs font-black bg-[#8cc540] text-[#101010] hover:bg-[#7db734] flex items-center gap-1.5 animate-pulse shadow-sm cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{pendingCount} Pending Registration Requests</span>
          </button>
        )}

        {/* Super Admin Switch View Tool (Strictly restricted to Super Admin) */}
        {isSuperAdmin && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <span className="hidden sm:inline text-[11px] text-[#888888] mr-1">Switch View:</span>
            {allUsers
              .filter((u) => u.status === 'active')
              .slice(0, 4)
              .map((user) => (
                <button
                  key={user.uid}
                  onClick={() => switchUser(user.uid)}
                  className={`px-2 py-0.5 rounded-md font-medium text-xs transition-all flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                    currentUser?.uid === user.uid
                      ? 'bg-[#8cc540] text-[#101010] font-black shadow-xs'
                      : 'bg-[#222222] text-[#cccccc] hover:bg-[#333333] hover:text-white'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8cc540]"></span>
                  {user.name.split(' ')[0]} ({getRoleDisplayName(user.role)})
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Main Header Navbar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo & Brand Identity */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 cursor-pointer py-1" onClick={() => { setActiveTab('dashboard'); setActiveModule('pm'); }}>
              <img
                src="https://framerusercontent.com/images/mRMK3iRhUP61hmrTIjXC0oPQ0U.webp?width=451&height=125"
                alt="IT SMM Tigers"
                className="h-8 sm:h-9 w-auto object-contain"
              />
              <span className="hidden xl:inline-block text-[10px] px-2 py-0.5 rounded-full bg-[#f3f8ef] text-[#436320] font-black border border-[#8cc540]/30 uppercase tracking-wider">
                Rewards & Recognition
              </span>
            </div>

            {/* Global Team/Module Switcher: PM vs Sales */}
            {(canAccessModule('pm') || canAccessModule('sales')) && (
              <div className="flex items-center bg-[#f0f4ec] p-1 rounded-2xl border border-[#e2ebd9] shadow-inner ml-1">
                {canAccessModule('pm') && (
                  <button
                    onClick={() => setActiveModule('pm')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                      activeModule === 'pm'
                        ? 'bg-[#101010] text-white shadow-xs'
                        : 'text-[#666666] hover:text-[#101010]'
                    }`}
                    title="Project Management (PM) Module"
                  >
                    <Building className="w-3.5 h-3.5 text-[#8cc540]" />
                    <span className="hidden sm:inline">Project Mgmt</span>
                    <span className="sm:hidden">PM</span>
                  </button>
                )}
                {canAccessModule('sales') && (
                  <button
                    onClick={() => setActiveModule('sales')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                      activeModule === 'sales'
                        ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                        : 'text-[#666666] hover:text-[#101010]'
                    }`}
                    title="Sales Division (IT & SMM Sales)"
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-[#101010]" />
                    <span className="hidden sm:inline">Sales Team</span>
                    <span className="sm:hidden">Sales</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Period Selector Controls (Daily / Weekly / Monthly) */}
          <div className="hidden lg:flex items-center gap-1.5 bg-[#f5f5f5] border border-[#e2ebd9] rounded-xl p-1 shadow-inner">
            {activeModule === 'pm' ? (
              <div className="flex items-center bg-white border border-[#e2ebd9] rounded-lg p-0.5">
                {(['daily', 'weekly', 'monthly'] as PMPeriodType[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setSelectedPeriodType(mode);
                      if (mode === 'daily' && !selectedDate) {
                        setSelectedDate(getTodayISODate());
                      }
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-black capitalize transition-all cursor-pointer ${
                      selectedPeriodType === mode
                        ? 'bg-[#101010] text-[#8cc540] shadow-xs'
                        : 'text-[#666666] hover:text-[#101010]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1 px-2 text-xs font-bold text-[#555555]">
                <Calendar className="w-3.5 h-3.5 text-[#598327]" />
                <span>Period:</span>
              </div>
            )}

            {activeModule === 'pm' && selectedPeriodType === 'daily' ? (
              <>
                {selectedDate !== 'all' ? (
                  <>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => handleDailyDateChange(e.target.value)}
                      aria-label="Select Performance Date"
                      className="bg-white text-xs font-bold text-[#101010] rounded-lg px-2 py-1 border border-[#e2ebd9] hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedDate('all')}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white text-[#436320] border border-[#e2ebd9] hover:border-[#8cc540] cursor-pointer whitespace-nowrap"
                      title="Show all daily submissions in the selected month"
                    >
                      All Days
                    </button>
                  </>
                ) : (
                  <>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      aria-label="Select Performance Month"
                      className="bg-white text-xs font-semibold text-[#101010] rounded-lg px-2 py-1 border border-[#e2ebd9] hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                    >
                      {monthSelectOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                      aria-label="Select Performance Year"
                      className="bg-white text-xs font-semibold text-[#101010] rounded-lg px-2 py-1 border border-[#e2ebd9] hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                    >
                      {yearSelectOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDailyDateChange(getTodayISODate())}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-black bg-[#f3f8ef] text-[#2d4317] border border-[#8cc540]/40 hover:border-[#8cc540] cursor-pointer whitespace-nowrap"
                    >
                      Pick Date
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Select Performance Month"
                  className="bg-white text-xs font-semibold text-[#101010] rounded-lg px-2.5 py-1.5 border border-[#e2ebd9] hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                >
                  {monthSelectOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  aria-label="Select Performance Year"
                  className="bg-white text-xs font-semibold text-[#101010] rounded-lg px-2.5 py-1.5 border border-[#e2ebd9] hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                >
                  {yearSelectOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>

                {activeModule === 'pm' && selectedPeriodType === 'weekly' && (
                  <select
                    value={selectedPeriodId}
                    onChange={(e) => setSelectedPeriodId(e.target.value)}
                    aria-label="Select Performance Week"
                    className="bg-[#f3f8ef] text-xs font-bold text-[#2d4317] rounded-lg px-2.5 py-1.5 border border-[#8cc540]/40 hover:border-[#8cc540] focus:outline-none focus:ring-2 focus:ring-[#8cc540]/40 cursor-pointer shadow-xs"
                  >
                    <option value="all">Entire Month (All Weeks)</option>
                    {weeklyPeriods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.weekName} {p.status === 'locked' ? '🔒 (Locked)' : ''}
                      </option>
                    ))}
                  </select>
                )}

                {activeModule === 'pm' && selectedPeriodType === 'monthly' && (
                  <span className="text-[11px] font-bold text-[#2d4317] bg-[#f3f8ef] border border-[#8cc540]/40 rounded-lg px-2 py-1 whitespace-nowrap">
                    {activeMonthRange.daysInMonth}d Cycle
                  </span>
                )}
              </>
            )}

            {isCurrentLocked && (
              <span className="flex items-center gap-1 text-[11px] px-2 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg font-bold">
                <Lock className="w-3 h-3 text-amber-600" /> Locked
              </span>
            )}
          </div>

          {/* Action Buttons & Profile */}
          <div className="flex items-center gap-3">
            {/* Quick Submit Buttons */}
            {activeModule === 'pm' &&
              !isViewer &&
              (hasPermission('pm.submissions', 'create') || hasPermission('pm.my_performance', 'create')) && (
              <button
                onClick={() => openDataEntryModal()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-[#101010] hover:bg-[#252525] text-white shadow-md shadow-[#101010]/20 transition-all cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[#8cc540]" />
                Submit Performance
              </button>
            )}

            {activeModule === 'sales' &&
              !isViewer &&
              hasPermission('sales.performance_entry', 'create') && (
              <button
                onClick={() => openSalesEntryModal()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/30 transition-all cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                + Enter Sales Record
              </button>
            )}

            {/* View-Only Indicator Badge for Viewers */}
            {isViewer && (
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200">
                <Eye className="w-3.5 h-3.5 text-purple-600" />
                <span>View-Only Access</span>
              </div>
            )}

            {/* Announce Winner Button for PM */}
            {activeModule === 'pm' && (isSuperAdmin || canAccessSection('pm.winner')) && (
              <button
                onClick={() => openWinnerModal('pm')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/30 transition-all transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-[#101010] animate-bounce" />
                <span>🏆 Announce Winner</span>
              </button>
            )}

            {/* Announce Winner Button for Sales */}
            {activeModule === 'sales' &&
              (isSuperAdmin || isAdmin || canAccessSection('pm.winner') || hasPermission('sales.rewards', 'manage')) && (
              <button
                onClick={() => openWinnerModal('sales')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-[#8cc540] hover:bg-[#7db734] text-[#101010] shadow-md shadow-[#8cc540]/30 transition-all transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-[#101010] animate-bounce" />
                <span>🏆 Announce Sales Winner</span>
              </button>
            )}

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-2.5 p-1.5 rounded-xl bg-[#f5f5f5] border border-[#e2ebd9] hover:border-[#8cc540]/50 text-left transition-all cursor-pointer"
              >
                <img
                  src={
                    currentUser?.avatarUrl ||
                    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
                  }
                  alt={currentUser?.name || 'User'}
                  className="w-8 h-8 rounded-lg object-cover ring-1 ring-[#8cc540]/40"
                />
                <div className="hidden md:block text-left pr-1">
                  <p className="text-xs font-black text-[#101010] leading-none truncate max-w-[120px]">
                    {currentUser?.name}
                  </p>
                  <p className="text-[10px] text-[#666666] mt-1 leading-none font-medium truncate max-w-[140px]">
                    {getRoleDisplayName(currentUser?.role)}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#666666] hidden sm:block" />
              </button>

              {/* Profile Dropdown Menu */}
              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-[#e2ebd9] rounded-2xl shadow-xl p-2 z-50 divide-y divide-[#f0f4ec]">
                  <div className="p-3">
                    <p className="text-sm font-bold text-[#101010]">{currentUser?.name}</p>
                    <p className="text-xs text-[#666666] truncate">{currentUser?.email}</p>
                    <div className="mt-2">{getRoleBadge(currentUser?.role)}</div>
                    <button
                      onClick={() => {
                        setIsEditProfileOpen(true);
                        setIsProfileOpen(false);
                      }}
                      className="mt-2.5 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg bg-[#f3f8ef] text-[#3d591d] hover:bg-[#8cc540]/20 border border-[#8cc540]/30 transition-all cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Edit Profile & Photo
                    </button>
                  </div>

                  {/* Project Management Quick Navigation */}
                  {canAccessModule('pm') && (
                    <div className="py-2 space-y-1">
                      <p className="px-3 text-[10px] font-black text-[#888888] uppercase tracking-wider">
                        Project Management
                      </p>
                      {canAccessSection('pm.dashboard') && (
                        <button
                          onClick={() => {
                            setActiveModule('pm');
                            setActiveTab('dashboard');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <LayoutDashboard className="w-4 h-4 text-[#598327]" />
                          PM Dashboard
                        </button>
                      )}
                      {canAccessSection('pm.leaderboard') && (
                        <button
                          onClick={() => {
                            setActiveModule('pm');
                            setActiveTab('leaderboard');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Trophy className="w-4 h-4 text-amber-500" />
                          PM Leaderboard
                        </button>
                      )}
                      {canAccessSection('pm.my_performance') && (
                        <button
                          onClick={() => {
                            setActiveModule('pm');
                            setActiveTab('my-performance');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <User className="w-4 h-4 text-[#598327]" />
                          My PM Scorecard
                        </button>
                      )}
                      {canAccessSection('pm.reports') && (
                        <button
                          onClick={() => {
                            setActiveModule('pm');
                            setActiveTab('reports');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <FileText className="w-4 h-4 text-blue-600" />
                          PM R&R Report
                        </button>
                      )}
                    </div>
                  )}

                  {/* Sales Division Quick Navigation */}
                  {canAccessModule('sales') && (
                    <div className="py-2 space-y-1">
                      <p className="px-3 text-[10px] font-black text-[#888888] uppercase tracking-wider">
                        Sales Division
                      </p>
                      {canAccessSection('sales.dashboard') && (
                        <button
                          onClick={() => {
                            setActiveModule('sales');
                            setSalesActiveTab('sales-dashboard');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <TrendingUp className="w-4 h-4 text-[#598327]" />
                          Sales Dashboard
                        </button>
                      )}
                      {canAccessSection('sales.leaderboard') && (
                        <button
                          onClick={() => {
                            setActiveModule('sales');
                            setSalesActiveTab('sales-leaderboard');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Trophy className="w-4 h-4 text-amber-500" />
                          Sales Leaderboard
                        </button>
                      )}
                      {canAccessSection('sales.rewards') && (
                        <button
                          onClick={() => {
                            setActiveModule('sales');
                            setSalesActiveTab('sales-settings');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Sliders className="w-4 h-4 text-[#598327]" />
                          Sales Reward Settings
                        </button>
                      )}
                    </div>
                  )}

                  {/* Administration Controls */}
                  {(canAccessSection('pm.members') ||
                    canAccessSection('pm.kpis') ||
                    canAccessSection('pm.week_lock') ||
                    canAccessSection('pm.audit_logs') ||
                    isSuperAdmin) && (
                    <div className="py-2 space-y-1">
                      <p className="px-3 text-[10px] font-black text-[#888888] uppercase tracking-wider">
                        Administration
                      </p>
                      {canAccessSection('pm.members') && (
                        <button
                          onClick={() => {
                            setActiveTab('user-management');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Users className="w-3.5 h-3.5 text-indigo-600" />
                          Manage Team Members
                        </button>
                      )}
                      {canAccessSection('pm.kpis') && (
                        <button
                          onClick={() => {
                            setActiveTab('kpi-settings');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Sliders className="w-3.5 h-3.5 text-pink-600" />
                          KPI Weights & Targets
                        </button>
                      )}
                      {canAccessSection('pm.week_lock') && (
                        <button
                          onClick={() => {
                            setActiveTab('period-management');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Calendar className="w-3.5 h-3.5 text-teal-600" />
                          Weeks & Lock Periods
                        </button>
                      )}
                      {canAccessSection('pm.audit_logs') && (
                        <button
                          onClick={() => {
                            setActiveTab('audit-logs');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg text-[#101010] hover:bg-[#f5f5f5]"
                        >
                          <Activity className="w-3.5 h-3.5 text-amber-600" />
                          Audit History Logs
                        </button>
                      )}
                      {isSuperAdmin && (
                        <button
                          onClick={() => {
                            setActiveTab('roles-permissions');
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg text-[#436320] bg-[#f3f8ef] hover:bg-[#8cc540]/20"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#598327]" />
                          Roles & Permissions
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      onClick={() => {
                        logout();
                        setIsProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-2 text-[#101010] hover:text-[#8cc540] rounded-xl bg-[#f5f5f5] border border-[#e2ebd9]"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Desktop Navigation Tabs */}
        <div className="hidden lg:flex items-center space-x-1 border-t border-[#f0f4ec] py-2 overflow-visible relative z-30">
          {activeModule === 'pm' ? (
            <>
              {canAccessSection('pm.dashboard') && (
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'dashboard'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  Main Dashboard
                </button>
              )}

              {canAccessSection('pm.leaderboard') && (
                <button
                  onClick={() => setActiveTab('leaderboard')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'leaderboard'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5" />
                  Leaderboard
                </button>
              )}

              {canAccessSection('pm.my_performance') && (
                <button
                  onClick={() => setActiveTab('my-performance')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'my-performance'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  My Performance
                </button>
              )}

              {canAccessSection('pm.submissions') && (
                <button
                  onClick={() => setActiveTab('admin-data')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'admin-data'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Team Submissions & Data
                </button>
              )}

              {canAccessSection('pm.reports') && (
                <button
                  onClick={() => setActiveTab('reports')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'reports'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  R&amp;R Report
                </button>
              )}

              {(canAccessSection('pm.members') ||
                canAccessSection('pm.kpis') ||
                canAccessSection('pm.week_lock') ||
                canAccessSection('pm.audit_logs') ||
                isSuperAdmin) && (
                <>
                  <div className="h-4 w-px bg-[#e2ebd9] mx-1"></div>

                  {canAccessSection('pm.members') && (
                    <button
                      onClick={() => setActiveTab('user-management')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === 'user-management'
                          ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                          : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Team Members & Approvals</span>
                      {pendingCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-[#101010] text-[#8cc540]">
                          {pendingCount}
                        </span>
                      )}
                    </button>
                  )}

                  {canAccessSection('pm.kpis') && (
                    <button
                      onClick={() => setActiveTab('kpi-settings')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === 'kpi-settings'
                          ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                          : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      KPI Config
                    </button>
                  )}

                  {canAccessSection('pm.week_lock') && (
                    <button
                      onClick={() => setActiveTab('period-management')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === 'period-management'
                          ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                          : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Week Lock
                    </button>
                  )}

                  {canAccessSection('pm.audit_logs') && (
                    <button
                      onClick={() => setActiveTab('audit-logs')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === 'audit-logs'
                          ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                          : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                      }`}
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Audit
                    </button>
                  )}

                  {isSuperAdmin && (
                    <button
                      onClick={() => setActiveTab('roles-permissions')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === 'roles-permissions'
                          ? 'bg-[#101010] text-white shadow-xs'
                          : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                      }`}
                      title="Settings → Roles & Permissions"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#8cc540]" />
                      <span>Roles & Permissions</span>
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {/* Sales Module Clean Structured Navigation */}
              {/* 1. Dashboard (Main Landing Page) */}
              {canAccessSection('sales.dashboard') && (
                <button
                  onClick={() => setSalesActiveTab('sales-dashboard')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    salesActiveTab === 'sales-dashboard'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Dashboard</span>
                </button>
              )}

              {/* 2. My Performance */}
              {canAccessSection('sales.my_performance') && (
                <button
                  onClick={() => setSalesActiveTab('sales-my-performance')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    salesActiveTab === 'sales-my-performance'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>My Performance</span>
                </button>
              )}

              {/* 3. Performance Entry Dropdown (Daily / Weekly) */}
              {canAccessSection('sales.performance_entry') && (
                <div className="relative" ref={salesEntryDropdownRef}>
                  <button
                    type="button"
                    id="sales-entry-dropdown-btn"
                    onClick={() => setIsSalesEntryDropdownOpen(!isSalesEntryDropdownOpen)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer border ${
                      isSalesEntryDropdownOpen
                        ? 'bg-[#f0f4ec] border-[#8cc540]/60 text-[#101010] shadow-xs'
                        : 'border-transparent text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                    }`}
                  >
                    <PlusCircle className="w-3.5 h-3.5 text-[#598327]" />
                    <span>Performance Entry</span>
                    <ChevronDown className={`w-3 h-3 text-[#888888] transition-transform duration-150 ${isSalesEntryDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isSalesEntryDropdownOpen && (
                    <div
                      id="sales-entry-dropdown-menu"
                      className="absolute left-0 top-full mt-1 w-52 bg-white border border-[#cbd5e1] rounded-xl shadow-2xl p-1.5 z-[100] divide-y divide-[#f0f4ec]"
                    >
                      <div className="py-1">
                        <button
                          type="button"
                          onClick={() => {
                            openSalesEntryModal(undefined, undefined, undefined, 'daily');
                            setIsSalesEntryDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg text-[#101010] hover:bg-[#f3f8ef] hover:text-[#2d4317] text-left cursor-pointer transition-colors"
                        >
                          <Calendar className="w-4 h-4 text-[#8cc540]" />
                          <div>
                            <span className="block font-bold">Daily Entry</span>
                            <span className="block text-[10px] text-[#666666] font-normal">Log daily reachouts & closes</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openSalesEntryModal(undefined, undefined, undefined, 'weekly');
                            setIsSalesEntryDropdownOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg text-[#101010] hover:bg-[#f3f8ef] hover:text-[#2d4317] text-left cursor-pointer transition-colors"
                        >
                          <Layers className="w-4 h-4 text-blue-600" />
                          <div>
                            <span className="block font-bold">Weekly Entry</span>
                            <span className="block text-[10px] text-[#666666] font-normal">Log weekly performance targets</span>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 4. Performance Records */}
              {canAccessSection('sales.performance_records') && (
                <button
                  onClick={() => setSalesActiveTab('sales-performance')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    salesActiveTab === 'sales-performance'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Performance Records</span>
                </button>
              )}

              {/* 5. Leaderboard */}
              {canAccessSection('sales.leaderboard') && (
                <button
                  onClick={() => setSalesActiveTab('sales-leaderboard')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                    salesActiveTab === 'sales-leaderboard'
                      ? 'bg-[#8cc540] text-[#101010] shadow-xs'
                      : 'text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-500" />
                  <span>Leaderboard</span>
                </button>
              )}

              {/* 6. Administration */}
              {(canAccessSection('sales.members') ||
                canAccessSection('sales.targets') ||
                canAccessSection('sales.rewards') ||
                canAccessSection('sales.reports') ||
                canAccessSection('sales.import_export') ||
                canAccessSection('sales.audit_logs')) && (
                <div className="relative" ref={salesAdminMenuRef}>
                  <button
                    type="button"
                    id="sales-admin-menu-btn"
                    onClick={() => setIsSalesAdminMenuOpen(!isSalesAdminMenuOpen)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer border ${
                      isSalesAdminMenuOpen || ['sales-employees', 'sales-analytics', 'sales-settings', 'sales-reports', 'sales-audit', 'sales-history'].includes(salesActiveTab)
                        ? 'bg-[#101010] text-white border-[#101010] shadow-xs'
                        : 'border-transparent text-[#555555] hover:text-[#101010] hover:bg-[#f5f5f5]'
                    }`}
                  >
                    <ShieldCheck className={`w-3.5 h-3.5 ${
                      isSalesAdminMenuOpen || ['sales-employees', 'sales-analytics', 'sales-settings', 'sales-reports', 'sales-audit', 'sales-history'].includes(salesActiveTab)
                        ? 'text-[#8cc540]'
                        : 'text-[#598327]'
                    }`} />
                    <span>Administration</span>
                    <ChevronDown className={`w-3 h-3 text-[#888888] transition-transform duration-150 ${isSalesAdminMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isSalesAdminMenuOpen && (
                    <div
                      id="sales-admin-dropdown-menu"
                      className="absolute left-0 top-full mt-1 w-64 bg-white border border-[#cbd5e1] rounded-xl shadow-2xl p-1.5 z-[100] divide-y divide-[#f0f4ec]"
                    >
                      <div className="py-1">
                        {canAccessSection('sales.members') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesActiveTab('sales-employees');
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              salesActiveTab === 'sales-employees' ? 'bg-[#8cc540]/20 text-[#101010]' : 'text-[#101010] hover:bg-[#f5f5f5]'
                            }`}
                          >
                            <Users className="w-4 h-4 text-indigo-600" />
                            <div className="text-left">
                              <span className="block font-bold">Sales Members</span>
                              <span className="block text-[10px] text-[#666666] font-normal">Manage team roster & profiles</span>
                            </div>
                          </button>
                        )}
                        {canAccessSection('sales.targets') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesActiveTab('sales-analytics');
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              salesActiveTab === 'sales-analytics' ? 'bg-[#8cc540]/20 text-[#101010]' : 'text-[#101010] hover:bg-[#f5f5f5]'
                            }`}
                          >
                            <Target className="w-4 h-4 text-pink-600" />
                            <div className="text-left">
                              <span className="block font-bold">Profiles & Targets</span>
                              <span className="block text-[10px] text-[#666666] font-normal">IT & SMM profile benchmarks</span>
                            </div>
                          </button>
                        )}
                        {canAccessSection('sales.rewards') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesActiveTab('sales-settings');
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              salesActiveTab === 'sales-settings' ? 'bg-[#8cc540]/20 text-[#101010]' : 'text-[#101010] hover:bg-[#f5f5f5]'
                            }`}
                          >
                            <Target className="w-4 h-4 text-amber-600" />
                            <div className="text-left">
                              <span className="block font-bold">KPI Targets (Weekly / Monthly)</span>
                              <span className="block text-[10px] text-[#666666] font-normal">Configure KPI weights, tiers & rewards</span>
                            </div>
                          </button>
                        )}
                        {canAccessSection('sales.reports') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesActiveTab('sales-reports');
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              salesActiveTab === 'sales-reports' ? 'bg-[#8cc540]/20 text-[#101010]' : 'text-[#101010] hover:bg-[#f5f5f5]'
                            }`}
                          >
                            <FileText className="w-4 h-4 text-emerald-600" />
                            <div className="text-left">
                              <span className="block font-bold">Reports & Analytics</span>
                              <span className="block text-[10px] text-[#666666] font-normal">Reward & performance breakdowns</span>
                            </div>
                          </button>
                        )}
                      </div>

                      <div className="py-1">
                        {canAccessSection('sales.import_export') && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsSalesImportModalOpen(true);
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg text-[#101010] hover:bg-[#f5f5f5] cursor-pointer transition-colors"
                          >
                            <UploadCloud className="w-4 h-4 text-blue-600" />
                            <div className="text-left">
                              <span className="block font-bold">Import / Export Data</span>
                              <span className="block text-[10px] text-[#666666] font-normal">CSV and Excel data management</span>
                            </div>
                          </button>
                        )}
                        {canAccessSection('sales.audit_logs') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesActiveTab('sales-audit');
                              setIsSalesAdminMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                              salesActiveTab === 'sales-audit' ? 'bg-[#8cc540]/20 text-[#101010]' : 'text-[#101010] hover:bg-[#f5f5f5]'
                            }`}
                          >
                            <ShieldCheck className="w-4 h-4 text-purple-600" />
                            <div className="text-left">
                              <span className="block font-bold">Audit Logs</span>
                              <span className="block text-[10px] text-[#666666] font-normal">Track all changes & submissions</span>
                            </div>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Mobile Navigation Menu */}
        {isMobileMenuOpen && (
          <div className="lg:hidden border-t border-[#e2ebd9] py-3 space-y-3 bg-white">
            {/* Mobile User Profile Bar with Edit Photo Button */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-[#f8faf6] border border-[#e2ebd9]">
              <div className="flex items-center gap-2.5">
                <img
                  src={
                    currentUser?.avatarUrl ||
                    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'
                  }
                  alt={currentUser?.name || 'User'}
                  className="w-10 h-10 rounded-xl object-cover ring-2 ring-[#8cc540]"
                />
                <div>
                  <p className="text-xs font-black text-[#101010]">{currentUser?.name}</p>
                  <p className="text-[10px] text-[#666666]">{currentUser?.email}</p>
                  <div className="mt-0.5">{getRoleBadge(currentUser?.role)}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsEditProfileOpen(true);
                  setIsMobileMenuOpen(false);
                }}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[#8cc540]/15 text-[#3d591d] border border-[#8cc540]/30 hover:bg-[#8cc540]/30 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Camera className="w-3.5 h-3.5 text-[#598327]" />
                <span>Update Photo</span>
              </button>
            </div>

            {/* Mobile Module Switcher */}
            {(canAccessModule('pm') || canAccessModule('sales')) && (
              <div className="flex items-center bg-[#f0f4ec] p-1 rounded-xl border border-[#e2ebd9] gap-1">
                {canAccessModule('pm') && (
                  <button
                    onClick={() => setActiveModule('pm')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      activeModule === 'pm' ? 'bg-[#101010] text-white shadow-xs' : 'text-[#666666]'
                    }`}
                  >
                    <Building className="w-3.5 h-3.5 text-[#8cc540]" />
                    <span>PM</span>
                  </button>
                )}
                {canAccessModule('sales') && (
                  <button
                    onClick={() => setActiveModule('sales')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      activeModule === 'sales' ? 'bg-[#8cc540] text-[#101010] shadow-xs' : 'text-[#666666]'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-[#101010]" />
                    <span>Sales</span>
                  </button>
                )}
              </div>
            )}

            {/* Mobile Period Selectors */}
            <div className="space-y-2 pb-3 border-b border-[#e2ebd9]">
              {activeModule === 'pm' && (
                <div className="flex items-center bg-[#f0f4ec] p-1 rounded-xl border border-[#e2ebd9] gap-1">
                  {(['daily', 'weekly', 'monthly'] as PMPeriodType[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setSelectedPeriodType(mode);
                        if (mode === 'daily' && !selectedDate) {
                          setSelectedDate(getTodayISODate());
                        }
                      }}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-black capitalize transition-all cursor-pointer ${
                        selectedPeriodType === mode
                          ? 'bg-[#101010] text-[#8cc540] shadow-xs'
                          : 'text-[#666666]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              )}

              {activeModule === 'pm' && selectedPeriodType === 'daily' ? (
                <div className="grid grid-cols-2 gap-2">
                  {selectedDate !== 'all' ? (
                    <>
                      <input
                        type="date"
                        value={selectedDate}
                        onChange={(e) => handleDailyDateChange(e.target.value)}
                        aria-label="Select Date for Mobile"
                        className="bg-[#f5f5f5] text-xs text-[#101010] font-semibold rounded-lg p-2 border border-[#e2ebd9]"
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedDate('all')}
                        className="bg-[#f3f8ef] text-xs text-[#2d4317] font-bold rounded-lg p-2 border border-[#8cc540]/40"
                      >
                        All Days in Month
                      </button>
                    </>
                  ) : (
                    <>
                      <select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        aria-label="Select Month for Mobile"
                        className="bg-[#f5f5f5] text-xs text-[#101010] font-semibold rounded-lg p-2 border border-[#e2ebd9]"
                      >
                        {monthSelectOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleDailyDateChange(getTodayISODate())}
                        className="bg-[#f3f8ef] text-xs text-[#2d4317] font-bold rounded-lg p-2 border border-[#8cc540]/40"
                      >
                        Pick Specific Date
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    aria-label="Select Month for Mobile"
                    className="bg-[#f5f5f5] text-xs text-[#101010] font-semibold rounded-lg p-2 border border-[#e2ebd9]"
                  >
                    {monthSelectOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    aria-label="Select Year for Mobile"
                    className="bg-[#f5f5f5] text-xs text-[#101010] font-semibold rounded-lg p-2 border border-[#e2ebd9]"
                  >
                    {yearSelectOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>

                  {activeModule === 'pm' && selectedPeriodType === 'weekly' ? (
                    <select
                      value={selectedPeriodId}
                      onChange={(e) => setSelectedPeriodId(e.target.value)}
                      aria-label="Select Week for Mobile"
                      className="bg-[#f3f8ef] text-xs text-[#2d4317] font-bold rounded-lg p-2 border border-[#8cc540]/40"
                    >
                      <option value="all">All Weeks</option>
                      {weeklyPeriods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.weekName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="bg-[#f3f8ef] text-xs text-[#2d4317] font-bold rounded-lg p-2 border border-[#8cc540]/40 text-center flex items-center justify-center">
                      Monthly
                    </div>
                  )}
                </div>
              )}
            </div>

            {activeModule === 'pm' ? (
              <div className="grid grid-cols-2 gap-1.5">
                {canAccessSection('pm.dashboard') && (
                  <button
                    onClick={() => {
                      setActiveTab('dashboard');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <LayoutDashboard className="w-4 h-4 text-[#598327]" /> Main Dashboard
                  </button>
                )}
                {canAccessSection('pm.leaderboard') && (
                  <button
                    onClick={() => {
                      setActiveTab('leaderboard');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <Trophy className="w-4 h-4 text-amber-500" /> Leaderboard
                  </button>
                )}
                {canAccessSection('pm.my_performance') && (
                  <button
                    onClick={() => {
                      setActiveTab('my-performance');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <User className="w-4 h-4 text-[#598327]" /> My Performance
                  </button>
                )}
                {canAccessSection('pm.reports') && (
                  <button
                    onClick={() => {
                      setActiveTab('reports');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <FileText className="w-4 h-4 text-blue-600" /> R&R Report
                  </button>
                )}
                {canAccessSection('pm.submissions') && (
                  <button
                    onClick={() => {
                      setActiveTab('admin-data');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-blue-600" /> Submissions
                  </button>
                )}
                {canAccessSection('pm.members') && (
                  <button
                    onClick={() => {
                      setActiveTab('user-management');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <Users className="w-4 h-4 text-indigo-600" /> Team Members
                  </button>
                )}
                {canAccessSection('pm.kpis') && (
                  <button
                    onClick={() => {
                      setActiveTab('kpi-settings');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <Sliders className="w-4 h-4 text-pink-600" /> KPI Weights
                  </button>
                )}
                {canAccessSection('pm.week_lock') && (
                  <button
                    onClick={() => {
                      setActiveTab('period-management');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <Calendar className="w-4 h-4 text-teal-600" /> Weeks / Lock
                  </button>
                )}
                {canAccessSection('pm.audit_logs') && (
                  <button
                    onClick={() => {
                      setActiveTab('audit-logs');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20"
                  >
                    <Activity className="w-4 h-4 text-amber-600" /> Audit Logs
                  </button>
                )}
                {isSuperAdmin && (
                  <button
                    onClick={() => {
                      setActiveTab('roles-permissions');
                      setIsMobileMenuOpen(false);
                    }}
                    className="p-2 rounded-lg text-left text-xs font-bold bg-[#101010] text-[#8cc540] flex items-center gap-2 hover:bg-[#222222]"
                  >
                    <KeyRound className="w-4 h-4 text-[#8cc540]" /> Roles & Permissions
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {canAccessSection('sales.dashboard') && (
                    <button
                      onClick={() => {
                        setSalesActiveTab('sales-dashboard');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`p-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-dashboard' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010] hover:bg-[#8cc540]/20'}`}
                    >
                      <LayoutDashboard className="w-4 h-4 text-[#598327]" />
                      <span>Dashboard</span>
                    </button>
                  )}
                  {canAccessSection('sales.my_performance') && (
                    <button
                      onClick={() => {
                        setSalesActiveTab('sales-my-performance');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`p-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-my-performance' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010] hover:bg-[#8cc540]/20'}`}
                    >
                      <UserCheck className="w-4 h-4 text-[#598327]" />
                      <span>My Performance</span>
                    </button>
                  )}
                </div>

                {canAccessSection('sales.performance_entry') && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() => {
                        openSalesEntryModal(undefined, undefined, undefined, 'daily');
                        setIsMobileMenuOpen(false);
                      }}
                      className="p-2.5 rounded-xl text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20 cursor-pointer"
                    >
                      <Calendar className="w-4 h-4 text-[#8cc540]" />
                      <span>+ Daily Entry</span>
                    </button>
                    <button
                      onClick={() => {
                        openSalesEntryModal(undefined, undefined, undefined, 'weekly');
                        setIsMobileMenuOpen(false);
                      }}
                      className="p-2.5 rounded-xl text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2 hover:bg-[#8cc540]/20 cursor-pointer"
                    >
                      <Layers className="w-4 h-4 text-blue-600" />
                      <span>+ Weekly Entry</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {canAccessSection('sales.performance_records') && (
                    <button
                      onClick={() => {
                        setSalesActiveTab('sales-performance');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`p-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-performance' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010] hover:bg-[#8cc540]/20'}`}
                    >
                      <Calculator className="w-4 h-4 text-[#598327]" />
                      <span>Performance Records</span>
                    </button>
                  )}
                  {canAccessSection('sales.leaderboard') && (
                    <button
                      onClick={() => {
                        setSalesActiveTab('sales-leaderboard');
                        setIsMobileMenuOpen(false);
                      }}
                      className={`p-2.5 rounded-xl text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-leaderboard' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010] hover:bg-[#8cc540]/20'}`}
                    >
                      <Trophy className="w-4 h-4 text-amber-500" />
                      <span>Leaderboard</span>
                    </button>
                  )}
                  {(isSuperAdmin || isAdmin || canAccessSection('pm.winner') || hasPermission('sales.rewards', 'manage')) && (
                    <button
                      onClick={() => {
                        openWinnerModal('sales');
                        setIsMobileMenuOpen(false);
                      }}
                      className="p-2.5 rounded-xl text-left text-xs font-black flex items-center gap-2 bg-[#f3f8ef] text-[#2d4317] border border-[#8cc540]/30 hover:bg-[#8cc540]/20"
                    >
                      <Crown className="w-4 h-4 text-amber-500" />
                      <span>Sales Winner</span>
                    </button>
                  )}
                </div>

                {(canAccessSection('sales.members') ||
                  canAccessSection('sales.targets') ||
                  canAccessSection('sales.rewards') ||
                  canAccessSection('sales.reports') ||
                  canAccessSection('sales.import_export') ||
                  canAccessSection('sales.audit_logs')) && (
                  <div className="mt-2 pt-2 border-t border-[#e2ebd9] space-y-1">
                    <p className="px-2 text-[10px] font-black text-[#888888] uppercase tracking-wider">
                      Sales Administration
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {canAccessSection('sales.members') && (
                        <button
                          onClick={() => {
                            setSalesActiveTab('sales-employees');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-employees' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010]'}`}
                        >
                          <Users className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Sales Members</span>
                        </button>
                      )}
                      {canAccessSection('sales.targets') && (
                        <button
                          onClick={() => {
                            setSalesActiveTab('sales-analytics');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-analytics' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010]'}`}
                        >
                          <Target className="w-3.5 h-3.5 text-pink-600" />
                          <span>Profiles & Targets</span>
                        </button>
                      )}
                      {canAccessSection('sales.rewards') && (
                        <button
                          onClick={() => {
                            setSalesActiveTab('sales-settings');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-settings' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010]'}`}
                        >
                          <Target className="w-3.5 h-3.5 text-amber-600" />
                          <span>KPI Targets & Settings</span>
                        </button>
                      )}
                      {canAccessSection('sales.reports') && (
                        <button
                          onClick={() => {
                            setSalesActiveTab('sales-reports');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-reports' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010]'}`}
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>Reports</span>
                        </button>
                      )}
                      {canAccessSection('sales.import_export') && (
                        <button
                          onClick={() => {
                            setIsSalesImportModalOpen(true);
                            setIsMobileMenuOpen(false);
                          }}
                          className="p-2 rounded-lg text-left text-xs font-bold bg-[#f5f5f5] text-[#101010] flex items-center gap-2"
                        >
                          <UploadCloud className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Import / Export</span>
                        </button>
                      )}
                      {canAccessSection('sales.audit_logs') && (
                        <button
                          onClick={() => {
                            setSalesActiveTab('sales-audit');
                            setIsMobileMenuOpen(false);
                          }}
                          className={`p-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 ${salesActiveTab === 'sales-audit' ? 'bg-[#8cc540] text-[#101010]' : 'bg-[#f5f5f5] text-[#101010]'}`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-rose-600" />
                          <span>Audit Logs</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {/* Edit Profile Modal */}
        {isEditProfileOpen && (
          <EditProfileModal isOpen={isEditProfileOpen} onClose={() => setIsEditProfileOpen(false)} />
        )}
      </div>
    </header>
  );
};
