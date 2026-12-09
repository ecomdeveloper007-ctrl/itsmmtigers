# End-to-End QA Audit, Security & Functional Verification Report
**Application:** IT SMM Tigers — Rewards & Recognition + Sales CRM Platform  
**Audit Date:** December 7, 2026  
**Audit Mode:** Strict Read-Only Code, Architecture, Security & In-Memory Execution Audit  
**Constraint Compliance:** Zero application source code (`src/`, `firestore.rules`, `package.json`) and zero Firestore production records were modified.

---

## Phase 1: Complete Application Inventory

### 1.1 Tech Stack & Third-Party Dependencies (`package.json`)
- **Frontend:** React `19.0.1`, Vite `6.2.3`, TypeScript `~5.8.2`, Tailwind CSS `4.1.14` (`@tailwindcss/vite`)
- **Animation & UI:** `lucide-react` (`^0.546.0`), `motion` (`^12.23.24`), `canvas-confetti` (`^1.9.4`)
- **Backend / Database SDK:** `firebase` (`^12.18.0`, Cloud Firestore named database `ai-studio-***` — no Cloud Functions, Express API endpoints, or server-side middleware active in `dev` script `vite`)
- **AI / Unused Deps:** `@google/genai` (`^2.4.0`), `express` (`^4.21.2`), `dotenv` (`^17.2.3`) installed in `package.json` but unused by client SPA.

### 1.2 Modules & Navigation Architecture (`src/App.tsx`, `Header.tsx`)
Client-side state routing via `activeModule` (`'pm' | 'sales'`), `activeTab` (PM), and `salesActiveTab` (Sales).
- **Authentication View:** `LoginPage.tsx` (Sign-In & Self-Registration Request modes) + `HeroIllustration.tsx`
- **PM Module Tabs (`activeTab`):**
  1. `dashboard` — `CRMHomePage` + `TeamDashboardSwitcher` + `KPISummaryCards` + `TeamComparisonCard` + `ProfileRevenueAnalysisCard` + `LeaderboardTable` + `PerformanceCharts` + `SalesWinnerSection` + `MultiModulePerformanceCard`
  2. `my-performance` — `MemberDashboard`
  3. `leaderboard` — `LeaderboardTable` (full view)
  4. `reports` — `MonthlyReportView`
  5. `data` — `DataManagement` (records table, CSV/JSON modal trigger)
  6. `periods` — `PeriodManagement`
  7. `kpis` — `KPISettings`
  8. `users` — `UserManagement`
  9. `roles` — `RolesPermissionsManagement`
  10. `audit` — `AuditLogsView`
- **Sales Module Tabs (`salesActiveTab`):**
  1. `sales-dashboard` — `SalesDashboard`
  2. `sales-my-performance` — `SalesMyPerformanceView`
  3. `sales-performance` — `SalesPerformanceView` (entry log table)
  4. `sales-leaderboard` — `SalesLeaderboardView`
  5. `sales-department` — `SalesDepartmentPerformanceView`
  6. `sales-profiles` — `SalesProfilePerformanceView`
  7. `sales-history` — `SalesMonthlyHistoryView`
  8. `sales-reports` — `SalesReportsView`
  9. `sales-employees` — `SalesEmployeesView`
  10. `sales-settings` — `SalesSettingsView` (embeds `SalesKPITargetsEditor`)
  11. `sales-audit-logs` — `SalesAuditLogsView`
- **Global / Shared Modals:** `WeeklyDataEntryModal`, `SalesPerformanceEntryModal`, `WinnerModal`, `EditProfileModal`, `MemberProfileAdminModal`, `ImportExportModal`, `SalesImportExportModal`, `SalesEmployeeModal`, `SalesEmployeeDetailModal`.

### 1.3 Firestore Collections & Client Persistence
**Firestore Collections (`firebase-blueprint.json`, `firestore.rules`):**
- Core / PM: `users`, `roles`, `kpiSettings`, `performancePeriods`, `performanceRecords`, `settings`, `auditLogs`
- Sales: `sales_employees`, `sales_records`, `sales_settings`, `sales_audit_logs`
- Org / Rules Extra Collections: `org_teams`, `org_profiles`, `individual_evaluations`

**LocalStorage Keys (`AuthContext`, `dataService`, `salesDataService`, `permissionService`):**
- `tiger_current_user_v3`, `tiger_users_v2`, `tiger_kpis_v2`, `tiger_periods_v2`, `tiger_records_v2`, `tiger_settings_v2`, `tiger_audit_v2`, `tiger_deleted_records`, `tiger_deleted_users`, `tiger_roles_v1`, `tiger_sales_employees_v1`, `tiger_sales_records_v1`, `tiger_sales_settings_v1`, `tiger_sales_audit_v1`.

### 1.4 Roles, Permissions & Business Rules
- **Built-in Roles (`src/data/defaultRoles.ts`):** `super_admin` (`global`), `admin` (`global`), `team_member` (`team`), `sales_member` (`team`), `viewer` (`global`), plus custom/system-managed `team_manager` roles configurable in `RolesPermissionsManagement`.
- **RBAC Sections (`src/types/permissions.ts`):** 23 granular sections across `pm.*` (10), `sales.*` (11), and `admin.*` (3) with actions `view`, `create`, `edit`, `delete`, `approve`, `import`, `export`, `manage`.
- **Core Formulas:**
  - **PM Positive:** `Weighted Score = SUM(Achievement% × Weight / 100)` across active positive KPIs (`100%` weight per team/profile scope).
  - **PM & Sales Negative KPIs:** Independent penalty deductions (`per_occurrence`, `fixed_deduction`, `percentage`) with optional `maxPenalty` cap; `Final Score = MAX(0, MIN(PositiveScore, PositiveScore - TotalPenalty))`. Historical records freeze `negativeKpiSnapshot`.
  - **PM Net Revenue:** `Platform Fee = 20%`, `Net Revenue = Gross * 0.80` (default).
  - **PM IST Periods:** `Asia/Kolkata` timezone; Month-to-Date effective cutoff (`01 MMM – Today`), Daily (`YYYY-MM-DD`), Weekly (Mon–Sun), Monthly (`1st – Last Day`), excluding future IST dates from active MTD totals.
  - **Sales Scoring:** `Conversion Rate = (Conversions / Reachouts) * 100`; `Weighted Score = (50% Conv + 20% Follow-up + 30% Order Value)` minus Negative KPI penalty; Reachouts = `0%` weight.

---

## Section A: Overall Application Health Summary

| Category | Result | Notes |
|---|---|---|
| **TypeScript Check (`npm run lint`)** | **PASS** | `tsc --noEmit` completed with 0 errors. |
| **Production Build (`npm run build`)** | **PASS** | `vite build` succeeded cleanly. |
| **Dev Server Health (`localhost:3000`)** | **PASS** | Responds HTTP `200`. |
| **Security Posture** | **CRITICAL RISK (FAIL)** | Wide-open Firestore rules (`allow read: if true; allow write: if ... || true`), plaintext client-cached passwords, hardcoded backdoor passwords, unsigned `localStorage` session UID escalation. |
| **Calculation Integrity** | **MEDIUM-HIGH RISK (FAIL)** | PM rating `0` distortion, PM weight validator wildcard bug, Sales `targetConversionRate` UI-engine disconnect, Sales daily empty-date duplicate rows, Sales monthly eligibility-vs-payout contradiction, Sales `aggregateMonthlyRecords` daily+weekly double counting. |
| **RBAC & Team Visibility** | **MEDIUM-HIGH RISK (FAIL)** | Team-wise leaderboard filtering works for standard single/multi-team managers and members (`own_only`/`custom`/`all`), EXCEPT disjoint role/user intersection fails open, `create` implies `edit` in `canSubmitForEmployee`, and PM Audit Logs lack team scoping. |
| **Live Browser & Live DB Writes** | **BLOCKED / NOT TESTED** | No Chromium/Playwright binary available for DOM click automation; production Firestore writes prohibited during read-only audit. |

**Confirmed Defects Count:** **33** (**4 Critical**, **14 High**, **12 Medium**, **3 Low**).

---

## Section B: Module-Wise Testing Report

### B.1 Authentication & Session Security (`AuthContext.tsx`, `LoginPage.tsx`, `firestore.rules`)
- **Login & Self-Registration UI:** Loads, handles invalid credentials toast, pending approval/rejection messaging, and password eye toggle. **CRITICAL SECURITY FAIL:** Because `firebase/auth` is never called (`auth.currentUser === null`), `firestore.rules` permits unauthenticated global read/write (`|| true`), plaintext passwords for ALL users are fetched into browser memory and persisted in `localStorage` (`tiger_users_v2`) and `auditLogs`, session identity trusts an unsigned UID string in `tiger_current_user_v3`, and 5 hardcoded backdoor passwords allow trivial client-side impersonation.

### B.2 RBAC & Team-Wise Leaderboard Visibility (`PermissionService`, `RolesPermissionsManagement.tsx`, `UserManagement.tsx`)
- **Verified In-Memory Runtime Behavior (`PASS`):**
  - 1-Team Manager (`team_manager`, `assignedTeams: ['it']`): IT=`true`, SMM=`false`, All=`false`.
  - 2-Team Manager (`assignedTeams: ['it', 'smm']`): IT=`true`, SMM=`true`, All=`false`.
  - Team Member (`own_only`): Own IT=`true`, SMM=`false`.
  - Team Member (`custom` + `['smm']`): IT=`true`, SMM=`true`.
  - Team Member (`all`): `isAllTeams=true`, SMM=`true`.
  - Inactive role (`status: 'inactive'`): `checkUserPermission` returns `false`, `resolveUserDataScope().isInactiveRole = true`.
- **Confirmed Failures (`FAIL`):**
  - `resolveUserDataScope` fails open on disjoint intersection (`role.assignedTeams = ['it']` + `user.assignedTeams = ['smm']` resolves to `['it']` instead of `[]`).
  - `canSubmitForEmployee` treats `pm.submissions:create` (with `edit: false`) as granting full submission/edit permission.
  - `RolesPermissionsManagement.tsx:656` calls `window.confirm()`, which fails silently / gets blocked inside sandboxed iframes.
  - PM `AuditLogsView` does not scope entries by team/profile and displays plaintext password fields inside `oldValue`/`newValue`.

### B.3 PM Dashboard, Leaderboards, Reports & IST Dates (`AppContext`, `CRMHomePage`, `MonthlyReportView`, `MemberDashboard`, `monthUtils`)
- **Verified Runtime (`PASS`):** `getCurrentISTMonthAndYear()`, `getMondayToSundayWeekRange()`, `getMonthDateRange()` (including leap year Feb 29), `getEffectiveMonthDateRange()` (MTD cutoff), and `isRecordFutureForIST()` return exact IST values (`2026-12-07`, `December 2026`).
- **Confirmed Failures (`FAIL`):**
  - `MemberDashboard.tsx:103` looks up personal KPI rank card from `leaderboardData` filtered by `selectedTeam`; switching `selectedTeam` via extra team visibility blanks personal Scorecard/Rank to `N/A` while history rows still show. Also `clientRating` progress renders `/ maxScale` instead of target stars.
  - Hardcoded `-20%` fee strings/fallbacks appear across `CRMHomePage`, `KPISummaryCards`, `ProfileRevenueAnalysisCard`, `LeaderboardTable`, `MonthlyReportView`, and `DataManagement` instead of reading `settings.platformFeePercent`.
  - `MonthlyReportView.tsx:513` displays `"Grand Total — All Teams"` even when a single team (`selectedTeam === 'it'`) is selected; CSV export omits `selectedTeam` filtering.

### B.4 PM Performance Entry & Positive/Negative KPIs (`WeeklyDataEntryModal`, `KPISettings`, `PeriodManagement`, `calculationService`)
- **Verified Runtime (`PASS`):** Negative KPI default penalties (`2, 5, 3, 1, 0, 0`), `per_occurrence`, `fixed_deduction`, `percentage`, `maxPenalty` cap, score floor at `0`, and frozen `negativeKpiSnapshot` preservation all compute accurately. All 6 positive scoring methods compute accurately when inputs are valid.
- **Confirmed Failures (`FAIL`):**
  - `DataService.consolidateRecords` converts missing `clientRating` to `0`, and `aggregateMemberRecords` pushes explicit `0` into `ratings[]`, halving a `5.0` average across an unrated entry to `2.5` (inflating/distorting score).
  - `validateKPIWeights` includes profile-specific KPIs (`IT/PR = 20%`) inside team-wide (`IT/All Profiles`) summation (`120%` false failure) and skips unrepresented combinations.
  - `WeeklyDataEntryModal.tsx:341,927,1416`: Matches existing records by display `userName`, coerces blank `clientRating` to `0`, and lacks a `max={todayISO}` / future-date validation guard on the Daily date input.
  - `KPISettings.tsx:704-727,783,1280`: Managers with `pm.kpis:edit` (without `admin.settings:edit`) partially save KPIs then hit `403` on `saveAppSettings`; Matrix/modal omit `Week 5`; Reset Defaults overwrites global settings.
  - `PeriodManagement.tsx:133-188`: Deterministic weekly ID silently overwrites locked/existing periods; lacks `endDate >= startDate` validation.

### B.5 User Management & Data Import/Export (`UserManagement`, `EditProfileModal`, `DataManagement`, `ImportExportModal`, `dataService`)
- **Confirmed Failures (`FAIL`):**
  - `UserManagement.tsx:370-393, 506-526`: Team & Manager assignment modals add newly checked users but **ignore unchecking existing members** (cannot unassign users via these modals), and list `allUsers` instead of `scopedUsers`.
  - Switching `moduleAssignment` away from Sales does not deactivate the `sales_employees` record.
  - `saveUser` allows duplicate `userId`/`email` creation; password reset permits 1-char passwords; default email domain mismatch (`@coozmoo.com` vs `@itsmmtigers.com`).
  - `EditProfileModal.tsx:365`: Renders a profile dropdown whose edits are silently discarded by `saveUser(..., true)` while displaying a success toast.
  - `DataManagement.tsx:392`: Week filter missing `Week 5`; `ImportExportModal` CSV lacks Negative KPI columns, has fragile positional fallback mapping, and lacks spreadsheet formula-injection escaping (`=`, `+`, `-`, `@`).
  - `dataService.ts:1703`: Auto-deletes Firestore documents matching browser-local `tiger_deleted_records`.
  - Dual Firestore listeners on `roles` (`PermissionContext` + `AppContext`) and double initial `getDocs` + `onSnapshot` reads.

### B.6 Sales Module (`SalesContext`, `SalesDashboard`, `SalesKPITargetsEditor`, `SalesSettingsView`, `SalesPerformanceEntryModal`, `SalesEmployeeModal`, `SalesReportsView`, `SalesAuditLogsView`, `salesCalculationService`)
- **Confirmed Failures (`FAIL`):**
  - **`SalesSettingsView.tsx:372-374` State Desync:** Hosts `formData` alongside independent `localSettings` inside `<SalesKPITargetsEditor />`; clicking top `"Save All Settings"` discards edits in Tab 1, and saving Tab 1 clobbers unsaved edits in Tabs 2–4 via `useEffect`.
  - **`SalesSettingsView.tsx:517` vs `salesCalculationService.ts:173` Dead Conversion Target Field:** Tab 2 (`Weights`) edits `targetConversionRate` & `reachoutTarget`, whereas `getProfileSettings()` reads `conversionTarget` (`orderConvertTarget ? 10 : 10` dead ternary) and `reachoutBenchmark` — target conversion edits in Tab 2 are completely ignored in scoring!
  - **`SalesKPITargetsEditor.tsx:321-353` Math Mismatch:** `"Auto-Divide to 4 Weeks (/4)"` divides monthly goal by `4` and writes it to all `5` weeks (`5 × Monthly/4 = 125%`).
  - **`salesCalculationService.ts:929-934, 1025-1138` Leaderboard Bugs:**
    1. Daily leaderboard with empty `selectedDate` (`""`) returns all daily rows across the month (`sr1`, `sr2`) as duplicate rows per rep.
    2. Overall multi-profile view sums `rewardAmount` (`4000`) while averaging `totalPenalty` (`2`).
    3. Monthly mode marks low-reachout rep `'Not Eligible'` while still outputting full `rewardLevel` (`'Platinum'`) and `rewardAmount` (`5000`).
    4. `validateSalesPerformanceInputs` allows `conversions > 0` when `reachouts === 0`.
  - **`salesCalculationService.ts:766-849` Double Counting:** `aggregateMonthlyRecords` (used in `SalesDashboard` & `SalesMyPerformanceView`) sums both `daily` and `weekly` records together instead of normalizing daily-into-weekly first (`300` reachouts & `140000` revenue vs `200`/`100000`).
  - **`SalesContext.tsx:814-821` Retroactive Overwrite:** Saving settings loops and rewrites ALL historical `sales_records` in Firestore; `importSalesCSV` (`line 868`) omits active `kpis`; `getWeekFromDate` (`line 533`) uses calendar day chunks (`1..7`, `8..14`) inconsistent with PM Mon–Sun weeks.
  - **`SalesPerformanceEntryModal.tsx` & `SalesEmployeeModal.tsx`:** Switching employee/profile/date keeps stale inputs; `SalesEmployeeModal` ignores `department` dropdown and derives from `assignedProfiles[0]`; duplicate email unchecked; `SalesAuditLogsView.tsx:134` uses `encodeURI` CSV download (breaks on `#`) and skips formula sanitization (`SalesReportsView` & `SalesImportExportModal` also omit formula sanitization).
  - **`Header.tsx:238, 676-724` Broken Cross-Module Nav:** Notification/Admin dropdown links set `activeTab` without `setActiveModule('pm')`, appearing dead from inside the Sales module.
  - **`MultiModulePerformanceCard.tsx`:** Hardcodes `$` currency symbol and `"50%/20%/30%"` weights.

---

## Section C: Full Error Register

### Critical Severity

- **BUG-001 [CRITICAL] — Wide-Open Firestore Security Rules Allowing Unauthenticated Data Read/Write/Delete**
  - **Location:** `firestore.rules:39–105`
  - **Reproduction:** Query any collection (`/users`, `/performanceRecords`, `/sales_records`, `/roles`) using the public Firebase project config without Firebase Auth (`auth.currentUser === null`).
  - **Expected:** Unauthenticated requests denied; authenticated writes restricted to scoped roles and owner rules.
  - **Actual:** Global rule `allow read: if true; allow write: if isAuthenticated() || true;` plus `|| true` on `sales_*`, `org_*`, and `individual_evaluations` exposes 100% of PII, passwords, and records to unauthenticated reads and tampering.
  - **Root Cause:** Intentional bypass `|| true` added because app login uses custom Firestore `/users` comparison without `firebase/auth`.
  - **Fix Recommendation:** Integrate Firebase Authentication (`signInWithEmailAndPassword` / Custom Tokens via backend endpoint), store auth claims, and remove all `|| true` bypasses from `firestore.rules`.
  - **Evidence:** Static audit of `firestore.rules:39–105` (`allow read: if true` / `|| true`).

- **BUG-002 [CRITICAL] — Plaintext Passwords Synced to Client Memory, `localStorage`, and `auditLogs`**
  - **Location:** `src/context/AuthContext.tsx:79–165`, `src/services/dataService.ts:343, 518, 1149`
  - **Reproduction:** Log in as any user (including read-only viewer), inspect DevTools Application -> LocalStorage (`tiger_users_v2`) or open PM `AuditLogsView` (`oldValue`/`newValue`).
  - **Expected:** Passwords never leave the server/auth provider; password fields hashed (`bcrypt`/`scrypt`/Firebase Auth) and redacted from client payloads and audit diffs.
  - **Actual:** Entire `/users` collection including plaintext `password` is downloaded to every browser, cached in `tiger_users_v2`, and written verbatim into `auditLogs`.
  - **Root Cause:** Client-side credential comparison architecture (`matched.password === password`) + logging full `UserProfile` object in audit diffs.
  - **Fix Recommendation:** Move authentication verification server-side or to Firebase Auth; strip `password` from all client DTOs, `localStorage`, and audit log snapshots.
  - **Evidence:** Static audit of `AuthContext.tsx:79–165` and `dataService.ts:518,1149`.

- **BUG-003 [CRITICAL] — Hardcoded Universal Client-Bundle Backdoor Passwords & Failed-Login Info Disclosure**
  - **Location:** `src/context/AuthContext.tsx:253–267`
  - **Reproduction:** Enter any `super_admin` or target username with backdoor password (`Coozmoo***`, `tiger2026***`, `tiger2026` + username, or literally the username itself `matched.userId`) in `LoginPage`.
  - **Expected:** Only valid user credentials accepted; no hardcoded master passwords; generic invalid-credential message without leaking account state.
  - **Actual:** Hardcoded strings inside compiled JS grant instant login (including `super_admin`) and accept `username === password` case-insensitively; failed logins also reveal rejection reason/status.
  - **Root Cause:** Legacy dev/demo bypasses left in production login check.
  - **Fix Recommendation:** Delete lines `253–267` immediately and rotate/invalidate all existing default credentials.
  - **Evidence:** Static inspection of `src/context/AuthContext.tsx:253–267`.

- **BUG-004 [CRITICAL] — Unsigned `localStorage` Session Identity Enables Trivial Privilege Escalation**
  - **Location:** `src/context/AuthContext.tsx:168–190, 442`
  - **Reproduction:** Open DevTools Console -> set `localStorage.setItem('tiger_current_user_v3', '<super_admin_uid>')` -> reload page.
  - **Expected:** Tampered session rejected by cryptographic server token / Firebase Auth state.
  - **Actual:** `AuthContext` blindly loads whichever UID string is stored in `tiger_current_user_v3` and grants full `super_admin` session & RBAC capabilities.
  - **Root Cause:** Absence of signed session tokens / Firebase Auth ID token verification.
  - **Fix Recommendation:** Rely exclusively on `onAuthStateChanged(auth, ...)` with Firebase Auth ID tokens.
  - **Evidence:** Static inspection of `AuthContext.tsx:168–190`.

---

### High Severity

- **BUG-005 [HIGH] — `resolveUserDataScope` Fails Open on Disjoint Role vs User Teams**
  - **Location:** `src/services/permissionService.ts:728–731` (and `771–773` for profiles)
  - **Reproduction:** Assign a user `assignedTeams: ['smm']` with a role whose `assignedTeams: ['it']`. Evaluate `PermissionService.resolveUserDataScope(...)`.
  - **Expected:** Intersection is empty `[]` (no team access).
  - **Actual:** Verified via script: returns `allowedTeamKeys: ['it']` because `intersected.length > 0 ? intersected : roleTeamKeys` falls back to the role's teams!
  - **Root Cause:** Non-empty fallback `roleTeamKeys` / `roleProfiles` on empty set intersection.
  - **Fix Recommendation:** Return `intersected` (`[]`) whenever both `roleTeamKeys` and `userExplicitTeams` (or `roleProfiles` and `userExplicitProfiles`) are non-empty.
  - **Evidence:** Executed `tsx` proof (`allowedTeamKeys: [ 'it' ]`).

- **BUG-006 [HIGH] — `pm.submissions:create` (Without `edit`) Grants Full Edit UI & Service Bypass**
  - **Location:** `src/services/permissionService.ts:1663–1664`, `src/components/admin/DataManagement.tsx:576, 647`
  - **Reproduction:** Create a custom role with `pm.submissions = { view: true, create: true, edit: false }`. Call `canSubmitForEmployee` or inspect Edit button state.
  - **Expected:** `create` allows new submissions only; Edit disabled (`edit: false`).
  - **Actual:** Verified via script: `canSubmitForEmployee` returns `true` for editing because it ORs `create || edit`.
  - **Root Cause:** `canSubmitForEmployee` collapses `create` and `edit` into a single boolean check.
  - **Fix Recommendation:** Separate `canCreateSubmission` and `canEditSubmission(record)` checking `'create'` vs `'edit'` explicitly.
  - **Evidence:** Executed `tsx` proof (`canSubmitForEmployee = true` when `edit = false`).

- **BUG-007 [HIGH] — PM `clientRating: 0` Coercion Halves Member Rating Average**
  - **Location:** `src/services/calculationService.ts:1225–1232, 1647`, `src/components/member/WeeklyDataEntryModal.tsx:927`
  - **Reproduction:** Submit Week 1 with `clientRating: 5.0` and Week 2 with optional `clientRating` left blank (`undefined`).
  - **Expected:** Unrated record ignored; `clientRating` average = `5.00`.
  - **Actual:** Verified via script: `WeeklyDataEntryModal` / `consolidateRecords` saves `0`, and `aggregateMemberRecords` pushes explicit `0` into `ratings[]`, producing `avgRating: 2.5` (dropping `positiveScore` to `95`).
  - **Root Cause:** Blank rating converted to `0`, and `rec.clientRating !== undefined` treats `0` as an entered rating.
  - **Fix Recommendation:** Store `null`/`undefined` when rating is not entered and ignore `rating <= 0` in average calculation.
  - **Evidence:** Executed `tsx` proof (`avgRating: 2.5, positiveScore: 95`).

- **BUG-008 [HIGH] — Sales Settings Tab 2 (`Weights`) Edits `targetConversionRate` & `reachoutTarget` Ignored by Scoring Engine**
  - **Location:** `src/components/sales/SalesSettingsView.tsx:492, 517`, `src/services/salesCalculationService.ts:173–176`
  - **Reproduction:** Open Sales Settings -> Tab 2 (`Scoring Weights & Hurdle`), change `Target Conversion Rate (%)` from `10` to `25`. Save settings. Call `getProfileSettings(settings, 'PR')`.
  - **Expected:** Resolved `conversionTarget` updates to `25`.
  - **Actual:** Verified via script: UI mutates `targetConversionRate`, whereas `getProfileSettings` (`line 173`: `config.conversionTarget || (config.orderConvertTarget ? 10 : 10)`) still returns `10`.
  - **Root Cause:** Field name drift between `SalesSettingsView` (`targetConversionRate` / `reachoutTarget`) and `salesCalculationService` (`conversionTarget` / `reachoutBenchmark`).
  - **Fix Recommendation:** Synchronize `conversionTarget` and `reachoutBenchmark` in `SalesSettingsView` and unify property resolution in `getProfileSettings`.
  - **Evidence:** Executed `tsx` proof (`conversionTarget: 10` despite `targetConversionRate: 25`).

- **BUG-009 [HIGH] — `SalesSettingsView` & Embedded `SalesKPITargetsEditor` Hold Disconnected State & Overwrite Each Other**
  - **Location:** `src/components/sales/SalesSettingsView.tsx:74, 279, 372–374`, `src/components/sales/SalesKPITargetsEditor.tsx:80, 600`
  - **Reproduction:** In Sales Settings Tab 1 (`KPI Targets`), edit a weekly target, then click the top-right `"Save All Settings"` button in `SalesSettingsView` (instead of `"Save KPI Targets"` inside the child component).
  - **Expected:** Edited KPI targets persist.
  - **Actual:** `SalesSettingsView` saves its stale `formData`, ignoring/reverting changes inside `SalesKPITargetsEditor.localSettings`. Conversely, saving inside child overwrites unsaved edits in `formData` tabs.
  - **Root Cause:** Duplicate isolated state copies of `SalesRewardSettings` across parent and child components.
  - **Fix Recommendation:** Lift state up so `SalesKPITargetsEditor` accepts controlled `settings` + `onChange` from `SalesSettingsView` (or hide duplicate Save/Reset buttons when Tab 1 is active).
  - **Evidence:** Static analysis of `SalesSettingsView.tsx:74–90, 279, 373` & `SalesKPITargetsEditor.tsx:80–91`.

- **BUG-010 [HIGH] — Sales Monthly Leaderboard Marks Low-Reachout Rep `'Not Eligible'` While Paying Full Cash Reward**
  - **Location:** `src/services/salesCalculationService.ts:1005–1007`
  - **Reproduction:** Evaluate Monthly Sales Leaderboard for a rep hitting high conversion/follow-up/value (`score: 95`) with reachouts `< 50%` of monthly benchmark (`20` vs `200`).
  - **Expected:** `'Not Eligible'` suppresses monetary payout (`rewardAmount: 0`) or mirrors `calculateReward()` eligibility rules.
  - **Actual:** Verified via script: returns `{ score: 95, eligibility: 'Not Eligible', rewardLevel: 'Platinum', rewardAmount: 5000 }`.
  - **Root Cause:** Line `1005` computes `rewardEligibility` using reachout hurdle independently of lines `1006–1007` calling `calculateReward(totScore, config)`.
  - **Fix Recommendation:** Zero out `rewardAmount` (`0`) and clarify status when `rewardEligibility === 'Not Eligible'`.
  - **Evidence:** Executed `tsx` proof (`eligibility: 'Not Eligible', rewardAmount: 5000`).

- **BUG-011 [HIGH] — Sales Daily Leaderboard Empty `selectedDate` Produces Duplicate Rows Per Employee**
  - **Location:** `src/services/salesCalculationService.ts:929–934, 1025–1065`
  - **Reproduction:** Call `calculateSalesLeaderboard` with `periodType: 'daily'`, `selectedDate: ''` (or a date with no entries), and `profileFilter: 'PR'` when an employee has 2 daily entries (`2026-12-01` and `2026-12-02`).
  - **Expected:** Either filter strictly to selected date or aggregate per employee into a single ranked row.
  - **Actual:** Verified via script: returns 2 separate leaderboard rows for `Rep One` (`sr2` and `sr1`) in the same leaderboard table.
  - **Root Cause:** Fallback on `selectedDate` loads all month daily entries and `profileFilter !== 'all'` maps 1-to-1 without grouping by employee.
  - **Fix Recommendation:** Require explicit date match for single-day mode or aggregate per employee+profile when viewing month-to-date daily summaries.
  - **Evidence:** Executed `tsx` proof (2 rows returned for `Rep One`).

- **BUG-012 [HIGH] — Sales `aggregateMonthlyRecords` Double-Counts When Daily and Weekly Records Coexist**
  - **Location:** `src/services/salesCalculationService.ts:766–800`, `src/components/sales/SalesDashboard.tsx:125`, `src/components/sales/SalesMyPerformanceView.tsx:139`
  - **Reproduction:** Employee has 2 daily records (`₹20,000` each) and 1 weekly record (`₹100,000`) in December 2026. Call `aggregateMonthlyRecords`.
  - **Expected:** Calls `normalizeAndAggregateRecords` first so daily entries roll up into weekly without double counting (`₹40,000` or `₹100,000`).
  - **Actual:** Verified via script: sums all 3 records (`weeksCount: 3`, `totalReachouts: 300`, `totalOrderValue: 140000`). `SalesDashboard` & `SalesMyPerformanceView` also sum un-normalized `myRecords`.
  - **Root Cause:** `aggregateMonthlyRecords` filters raw `weeklyRecords` directly without calling `normalizeAndAggregateRecords`.
  - **Fix Recommendation:** Normalize via `normalizeAndAggregateRecords` before summing monthly KPI totals.
  - **Evidence:** Executed `tsx` proof (`weeksCount: 3, totalOrderValue: 140000`).

- **BUG-013 [HIGH] — Sales Overall Leaderboard Sums `rewardAmount` Across Entries While Averaging `totalPenalty`**
  - **Location:** `src/services/salesCalculationService.ts:1096–1128`
  - **Reproduction:** Employee submits across `PR` (`reward: 2000, penalty: 0`) and `WR` (`reward: 2000, penalty: 4`). View Overall (`profileFilter = 'all'`) leaderboard.
  - **Expected:** Consistent aggregation semantics for scores, penalties, and payout amounts.
  - **Actual:** Verified via script: returns `rewardAmount: 4000` (summed), `totalPenalty: 2` (averaged across `empRecs.length`), `finalScore: 73`.
  - **Root Cause:** Mixed sum vs average rules in the overall aggregation loop (`lines 1096, 1124`).
  - **Fix Recommendation:** Document and standardize multi-profile reward cap/payout rules vs penalty deduction math.
  - **Evidence:** Executed `tsx` proof (`rewardAmount: 4000, totalPenalty: 2`).

- **BUG-014 [HIGH] — User Management Team/Manager Assignment Modals Cannot Unassign Existing Members & Expose Unscoped Users**
  - **Location:** `src/components/admin/UserManagement.tsx:351, 370–393, 494, 506–526`
  - **Reproduction:** Open "Assign Members to Team" or "Assign Manager" modal, uncheck an already-checked user, and click Save.
  - **Expected:** Unchecked user is removed from the team/manager assignment; checkbox list only includes `scopedUsers`.
  - **Actual:** Loop checks `if (isSelected && !currentlyInTeam)` only; unchecked users are silently ignored, and list reads `allUsers` instead of `scopedUsers`.
  - **Root Cause:** Missing `else if (!isSelected && currentlyInTeam)` unassignment branch.
  - **Fix Recommendation:** Handle both check (assign) and uncheck (remove) transitions and source checkboxes from `scopedUsers`.
  - **Evidence:** Static analysis of `UserManagement.tsx:351–393, 494–526`.

- **BUG-015 [HIGH] — PM KPI Weight Validator Produces False Positives/Negatives on Wildcard Scopes**
  - **Location:** `src/services/calculationService.ts:1457–1505`
  - **Reproduction:** Configure `IT / All Profiles` KPIs totaling `100%` plus an additional `IT / PR` KPI of `20%`. Run `validateKPIWeights`.
  - **Expected:** Evaluate each effective `(team, profile)` tuple independently.
  - **Actual:** Verified via script: `scopeGroups` generates `it__*` and matches the `IT/PR` KPI into `IT / All Profiles` (`total: 120%`) while simultaneously evaluating `IT / PR` without global team KPIs (`total: 20%`).
  - **Root Cause:** Wildcard `*` on `scopeKey` (`profPart === '*'`) bi-directionally matches profile-scoped KPIs.
  - **Fix Recommendation:** Expand all active `(team, profile)` combinations explicitly instead of wildcard `*` scope keys.
  - **Evidence:** Executed `tsx` proof (`IT / All Profiles (120%), IT / PR (20%)`).

- **BUG-016 [HIGH] — PM `AuditLogsView` Missing Team/Profile Scope Isolation**
  - **Location:** `src/context/AppContext.tsx:310–351`, `src/components/admin/AuditLogsView.tsx`
  - **Reproduction:** Log in as a team-scoped manager with `pm.audit_logs:view` and inspect PM Audit Logs.
  - **Expected:** Audit logs scoped to authorized team/profile targets (similar to Sales audit filtering) with sensitive fields scrubbed.
  - **Actual:** Full cross-team audit history (including user creation diffs with plaintext passwords) is visible.
  - **Root Cause:** `scopedAuditLogs` in `AppContext` / `AuditLogsView` does not enforce team-level entity filtering.
  - **Fix Recommendation:** Filter PM audit logs by `PermissionService.canAccessTargetEntity` and scrub credential properties before saving/rendering diffs.
  - **Evidence:** Static inspection of `AppContext.tsx` & `AuditLogsView.tsx`.

- **BUG-017 [HIGH] — `SalesContext.saveSalesRewardSettings` Retroactively Mutates All Historical Sales Records in Firestore**
  - **Location:** `src/context/SalesContext.tsx:814–821`
  - **Reproduction:** Admin updates a target or slab in `SalesSettingsView` and saves.
  - **Expected:** Settings apply prospectively or only to unlocked current periods; closed past months remain immutable.
  - **Actual:** Loops over `existing = await SalesDataService.getRecords()` and overwrites every historical document in Firestore.
  - **Root Cause:** Unbounded recalculation loop in `saveSalesRewardSettings`.
  - **Fix Recommendation:** Limit recalibration to unlocked/current-period records unless an explicit "Recalculate Selected Period" admin action is confirmed.
  - **Evidence:** Static inspection of `SalesContext.tsx:814–821`.

- **BUG-018 [HIGH] — `KPISettings` Partial Save Failure & `403` Crash for KPI-Scoped Managers**
  - **Location:** `src/components/admin/KPISettings.tsx:704–727, 783`
  - **Reproduction:** Log in as a role with `pm.kpis:edit` but without `admin.settings:edit`. Save changes in `KPISettings`.
  - **Expected:** Either save KPI changes only (skip `saveAppSettings`) or disable Settings-only fields cleanly.
  - **Actual:** Calls `saveKPIConfig` (succeeds) then calls `saveAppSettings`, which fails with `403`, leaving partial state and triggering an error toast; Reset Defaults (`line 783`) also resets global `DEFAULT_SETTINGS`.
  - **Root Cause:** Unconditional call to `saveAppSettings` inside `KPISettings.handleSave`.
  - **Fix Recommendation:** Guard `saveAppSettings` call with `hasPermission('admin.settings', 'edit')`.
  - **Evidence:** Static inspection of `KPISettings.tsx:704–727, 783`.

---

### Medium Severity

- **BUG-019 [MEDIUM] — `SalesKPITargetsEditor` Auto-Divide Divides Monthly Target by 4 and Writes to 5 Weeks**
  - **Location:** `src/components/sales/SalesKPITargetsEditor.tsx:315–365, 697, 1131`
  - **Reproduction:** Switch to Monthly Targets, set Follow-ups = `400`, click `"Auto-Divide to 4 Weeks (/4)"`. View Matrix.
  - **Expected:** Weekly targets sum consistently to the monthly goal (or divide by active week count, e.g., 4 or 5), and view label matches 5 columns.
  - **Actual:** Writes `100` into `Week 1..Week 5` (`5 × 100 = 500`, `125%` of monthly target), while UI header still says `"4-Week Matrix View"`.
  - **Root Cause:** `WEEKS_LIST` has 5 weeks while divisor/copy text hardcodes `4`.
  - **Fix Recommendation:** Compute dynamic week count or clarify `Week 5` remainder proration and rename `"5-Week Matrix View"`.
  - **Evidence:** Static inspection of `SalesKPITargetsEditor.tsx:41, 331–353, 697`.

- **BUG-020 [MEDIUM] — `SalesContext.importSalesCSV` Drops Active Negative KPI Rules & Uses Fragile Comma Split**
  - **Location:** `src/context/SalesContext.tsx:868`, `src/services/salesDataService.ts:1122–1135`, `src/components/sales/SalesImportExportModal.tsx:41–53`
  - **Reproduction:** Import a Sales CSV containing quoted remarks with commas (e.g. `"Closed 2 deals, big account"`) or negative KPI counts.
  - **Expected:** RFC-4180 CSV quote parsing, active `kpis` passed to `computeCompleteSalesRecord`, and negative KPI/Order Value columns included in template.
  - **Actual:** `salesDataService.ts:1129` splits lines on raw `','` (corrupting column offsets); `computeCompleteSalesRecord` is invoked without active `kpis`; `SalesImportExportModal` sample omits `Order Value` and Negative KPIs.
  - **Root Cause:** Naive `split(',')` parser and missing `kpis` argument.
  - **Fix Recommendation:** Use a proper quoted-CSV parser (`parseCSVRow` matching `DataService`), pass `kpis` to `importSalesCSV`, and update sample template headers.
  - **Evidence:** Grep + static inspection of `salesDataService.ts:1122,1129` & `SalesContext.tsx:868`.

- **BUG-021 [MEDIUM] — Missing CSV Spreadsheet Formula-Injection Sanitization & `encodeURI` Export Truncation**
  - **Location:** `src/services/dataService.ts:2780–2860`, `src/components/sales/SalesReportsView.tsx:93–107`, `src/components/sales/SalesImportExportModal.tsx:123`, `src/components/sales/SalesAuditLogsView.tsx:133–136`
  - **Reproduction:** Export CSV when remarks/names start with `=`, `+`, `-`, `@`, or export Sales Audit Logs containing `#` in details/URLs.
  - **Expected:** Values neutralized against Excel formula injection (`'=`) and exported via `Blob` with proper CSV quote escaping.
  - **Actual:** Formula prefixes are exported unescaped; `SalesImportExportModal:123` doesn't escape double quotes in remarks; `SalesAuditLogsView:134` uses `encodeURI('data:text/csv...')` which truncates output at `#`.
  - **Root Cause:** Raw string template concatenation instead of sanitized `Blob` CSV builder.
  - **Fix Recommendation:** Add a shared `escapeCsvCell(val)` helper (`'` prefix on `^[=+\-@\t\r]` + `""` escaping) and replace `encodeURI` with `Blob`.
  - **Evidence:** Static audit of all 4 files.

- **BUG-022 [MEDIUM] — `validateSalesPerformanceInputs` Accepts Positive Conversions With Zero Reachouts**
  - **Location:** `src/services/salesCalculationService.ts:724–726`
  - **Reproduction:** Enter `reachouts = 0`, `conversions = 5` in `SalesPerformanceEntryModal` or service validator.
  - **Expected:** Validation error rejected: Conversions cannot exceed Reachouts when `reachouts === 0`.
  - **Actual:** Verified via script: returns `{ isValid: true, errors: [] }` because condition requires `&& inputs.reachouts > 0`.
  - **Root Cause:** Erroneous guard `inputs.reachouts > 0` on line `724`.
  - **Fix Recommendation:** Change to `if (inputs.conversions > inputs.reachouts)`.
  - **Evidence:** Executed `tsx` proof (`{ isValid: true, errors: [] }`).

- **BUG-023 [MEDIUM] — `Header` Notification & Administration Quick Links Do Not Switch Out of Sales Module**
  - **Location:** `src/components/common/Header.tsx:238, 676–724`
  - **Reproduction:** Switch to `Sales CRM` module -> open Notifications or User Administration dropdown -> click a PM route link (e.g. `User Management` / `KPI Settings`).
  - **Expected:** Calls `setActiveModule('pm')` and navigates to the chosen tab.
  - **Actual:** Only calls `setActiveTab(...)` without resetting `activeModule('pm')`; UI stays stuck in Sales module.
  - **Root Cause:** Missing `setActiveModule('pm')` in dropdown item click handlers.
  - **Fix Recommendation:** Call `setActiveModule('pm')` before `setActiveTab(...)` on PM navigation triggers.
  - **Evidence:** Static analysis of `Header.tsx:238, 676–724`.

- **BUG-024 [MEDIUM] — `EditProfileModal` Allows Editing Profile Code While `saveUser` Silently Discards It**
  - **Location:** `src/components/common/EditProfileModal.tsx:365`, `src/services/dataService.ts:440–470`
  - **Reproduction:** Non-admin opens Edit Profile, selects a different Profile Code from hardcoded `['PR','WR','HW','RR','DR']`, saves.
  - **Expected:** Either profile code is read-only for self-profile updates or change persists.
  - **Actual:** Toast reports "Profile Updated", while `saveUser(..., isSelfLoginOrProfileUpdate=true)` ignores privilege/profile mutations on self-update, reverting silently. Also dropdown omits custom dynamic profiles.
  - **Root Cause:** UI exposes editable hardcoded `<select>` for a field locked by self-update policy.
  - **Fix Recommendation:** Render Profile Code as read-only in self-profile modal (and show dynamic profile name).
  - **Evidence:** Static inspection of `EditProfileModal.tsx:365` & `dataService.ts`.

- **BUG-025 [MEDIUM] — `RolesPermissionsManagement` Uses Blocked `window.confirm` Inside Iframes**
  - **Location:** `src/components/admin/RolesPermissionsManagement.tsx:656`
  - **Reproduction:** Edit a role permission without saving, then click another role inside the AI Studio sandboxed iframe.
  - **Expected:** Custom in-app confirmation modal prompts to discard changes.
  - **Actual:** Calls `window.confirm(...)`, which is auto-blocked (`false`) in sandboxed iframes, locking role switching.
  - **Root Cause:** Browser native dialog call instead of React modal state.
  - **Fix Recommendation:** Replace `window.confirm` with an inline state-driven confirmation dialog (matching `Delete` confirmations elsewhere).
  - **Evidence:** Grep match + `RolesPermissionsManagement.tsx:656`.

- **BUG-026 [MEDIUM] — `WeeklyDataEntryModal` Missing Future-Date Guard & Matches Records by Display Name**
  - **Location:** `src/components/member/WeeklyDataEntryModal.tsx:341, 1416–1422`
  - **Reproduction:** Select `Daily` period mode -> enter a future date (e.g. `2026-12-25`) -> submit; or have two members with the same display name.
  - **Expected:** Input sets `max={todayIST}` and validation rejects future IST dates; records match strictly by `uid`/`userId`.
  - **Actual:** `<input type="date">` lacks `max` attribute and allows future-date submissions (which MTD leaderboard later hides!); fallback matches `userName`.
  - **Root Cause:** Missing `max` attribute + name fallback matching.
  - **Fix Recommendation:** Add `max={getTodayISODate()}` + form validation guard, and match strictly on `uid`/`userId`.
  - **Evidence:** Static analysis of `WeeklyDataEntryModal.tsx:341, 1416–1422`.

- **BUG-027 [MEDIUM] — `MemberDashboard` Personal Scorecard Blanks Out When Switching Extra Visible Team**
  - **Location:** `src/components/member/MemberDashboard.tsx:103, 496`
  - **Reproduction:** Grant a `team_member` in `IT` `custom` visibility to `SMM`, open "My Performance", and switch team filter to `SMM`.
  - **Expected:** Personal KPI summary computes from the user's own records regardless of leaderboard team switcher.
  - **Actual:** Reads `getMemberSummary` from `leaderboardData.rankings` (filtered by `selectedTeam`), turning personal Rank/Score into `N/A` / `0.00` while history rows still render below. Also rating KPI progress bar divides by `maxScale` (`5`) instead of target (`4.5`).
  - **Root Cause:** Coupling personal summary lookup to `leaderboardData` instead of user-owned records.
  - **Fix Recommendation:** Compute personal summary directly via `aggregateMemberRecords(myRecords, ...)` independent of `selectedTeam`.
  - **Evidence:** Static inspection of `MemberDashboard.tsx:103, 496`.

- **BUG-028 [MEDIUM] — `PeriodManagement` Overwrites Deterministic Weekly IDs & Skips Date Range Validation**
  - **Location:** `src/components/admin/PeriodManagement.tsx:133–188`
  - **Reproduction:** Create `December 2026 - Week 1` when an existing locked period exists, or set `endDate < startDate`.
  - **Expected:** Duplicate period rejected/prompted; `endDate >= startDate` enforced.
  - **Actual:** Deterministic period ID silently overwrites existing/locked period document in Firestore; inverted dates allowed.
  - **Root Cause:** Missing uniqueness & `startDate <= endDate` validation before `savePeriod`.
  - **Fix Recommendation:** Reject duplicate active/locked periods and enforce `startDate <= endDate`.
  - **Evidence:** Static analysis of `PeriodManagement.tsx:133–188`.

- **BUG-029 [MEDIUM] — `SalesEmployeeModal` Ignores Department Selection & `SalesPerformanceEntryModal` Retains Stale Fields**
  - **Location:** `src/components/sales/SalesEmployeeModal.tsx:70, 142, 146`, `src/components/sales/SalesPerformanceEntryModal.tsx`
  - **Reproduction:** Pick a different Department in `SalesEmployeeModal` or switch Employee/Profile/Date in `SalesPerformanceEntryModal` after entering numbers.
  - **Expected:** Explicit department saved (and duplicate email checked); switching employee/profile/date clears stale unsaved metric inputs or loads matched record cleanly.
  - **Actual:** `SalesEmployeeModal` overwrites `department` with `assignedProfiles[0]` metadata; `SalesPerformanceEntryModal` carries stale metric values when switching to an empty slot.
  - **Root Cause:** Missing reset effect on key selection change and hardcoded department derivation.
  - **Fix Recommendation:** Reset metric states when switching target slot and honor explicit `department` + unique email check.
  - **Evidence:** Static inspection of both modals.

- **BUG-030 [MEDIUM] — `MonthlyReportView` Header & CSV Export Mismatch Selected Team Scope**
  - **Location:** `src/components/reports/MonthlyReportView.tsx:102–134, 513–528`
  - **Reproduction:** Select a single team (`IT`) in `MonthlyReportView`, view `"Grand Total — All Teams"` row, and click Export CSV.
  - **Expected:** Row label reflects active filter (`IT` vs `All Teams`) and CSV exports `selectedTeam` filtered records.
  - **Actual:** Grand Total row displays `"All Teams (IT + SMM)"` label while displaying single-team figures, and CSV exports all teams accessible to user regardless of `selectedTeam`.
  - **Root Cause:** Label uses `activeTeams` and `handleExportCSV` ignores `selectedTeam`.
  - **Fix Recommendation:** Align Grand Total label and CSV record filter with `selectedTeam`.
  - **Evidence:** Static analysis of `MonthlyReportView.tsx:102–134, 513–528`.

---

### Low Severity

- **BUG-031 [LOW] — Hardcoded `-20%` Platform Fee, `"50%/20%/30%"` Weights & `$` Symbol in UI Labels**
  - **Location:** `CRMHomePage.tsx:168-182`, `KPISummaryCards.tsx:83,92`, `ProfileRevenueAnalysisCard.tsx:472`, `LeaderboardTable.tsx:488`, `DataManagement.tsx:293,526`, `MonthlyReportView.tsx:349,568`, `MultiModulePerformanceCard.tsx`, `SalesDashboard.tsx`, `SalesPerformanceView.tsx`, `SalesLeaderboardView.tsx`
  - **Expected:** Dynamically read `settings.platformFeePercent`, `settings.currencySymbol`, and profile weights.
  - **Actual:** Hardcoded strings (`"-20%"`, `"50%/20%/30%"`, `"$"`) persist in JSX labels/fallbacks.
  - **Fix Recommendation:** Interpolate configured percentages and currency symbols everywhere.

- **BUG-032 [LOW] — Missing `"Week 5"` Filter/Columns in PM Data & KPI Matrix Views**
  - **Location:** `src/components/admin/DataManagement.tsx:392`, `src/components/admin/KPISettings.tsx:1280–1479, 2445–2474`
  - **Expected:** Filter/matrix includes Week 1–Week 5 (matching 31-day months).
  - **Actual:** Hardcodes 4 weeks only; 5th-week records cannot be filtered by week in `DataManagement`.
  - **Fix Recommendation:** Include `'Week 5'` dynamically across PM filters and target matrix.

- **BUG-033 [LOW] — Cross-Module Calendar Alignment (`Mon–Sun` in PM vs `Day 1–7` in Sales), Dual `roles` Listeners & Local Tombstone Resync**
  - **Location:** `src/services/salesCalculationService.ts:533–542`, `PermissionContext` + `AppContext`, `dataService.ts:1703`
  - **Expected:** Shared week definition if cross-module rollup desired; single `roles` listener; server-side soft-delete flag instead of browser-local `tiger_deleted_records` auto-purging shared Firestore docs on mount.
  - **Actual:** `salesCalculationService.getWeekFromDate` uses days `1–7..29–31`; `roles` subscribed twice; local `tiger_deleted_records` replays deletes across sessions.
  - **Fix Recommendation:** Centralize `roles` snapshot, remove `tiger_deleted_records` remote replay, and align week boundary docs.

---

## Section D: Calculation Verification Results

All mathematical assertions below were verified by running real TypeScript exports in memory via `npx tsx` against `calculationService.ts`, `salesCalculationService.ts`, `monthUtils.ts`, and `permissionService.ts`:

| Test Case | Formula / Input | Expected | Actual Output (`tsx`) | Status |
|---|---|---|---|---|
| **PM Positive: `percentage_capped`** | Actual `10`, Target `5`, Weight `25` | Ach `100%`, Score `25` | `{ capped: 100, raw: 200 }`, Score `25` | **PASS** |
| **PM Positive: `percentage_uncapped`** | Actual `10`, Target `5`, Weight `25` | Ach `200%`, Score `50` | `{ capped: 200, raw: 200 }`, Score `50` | **PASS** |
| **PM Positive: `higher_is_better_linear`** | Actual `7`, Target `10`, Weight `20` | Ach `70%`, Score `14` | `{ capped: 70, raw: 70 }`, Score `14` | **PASS** |
| **PM Positive: `lower_is_better`** | Actual `2` & `8`, Target `4`, Weight `20` | `20` & `10` | `20` & `10` | **PASS** |
| **PM Positive: `rating_scale`** | Actual `5.0`, Target `4.5`, Max `5`, Wt `15` | Ach `100%` (cap), Score `15` | `{ capped: 100, raw: 111.11 }`, Score `15` | **PASS** |
| **PM Positive: `binary_target`** | Actual `1` / `0`, Target `1`, Weight `10` | `10` / `0` | `10` / `0` | **PASS** |
| **PM Rating Missing `0` Aggregation** | Week 1 = `5.0`, Week 2 = `0` (blank) | Avg `5.00` | `avgRating: 2.5, positiveScore: 95` | **FAIL (BUG-007)** |
| **PM KPI Weight Scope Validation** | `IT/all = 100%` + `IT/PR = 20%` | Validates scopes cleanly | False `IT/All Profiles (120%), IT/PR (20%)` | **FAIL (BUG-015)** |
| **PM Month-End Net Revenue** | Gross `10,000`, Fee `20%` | Fee `2,000`, Net `8,000` | `{ gross: 10000, fee: 2000, net: 8000 }` | **PASS** |
| **PM Negative KPIs (Default Rules)** | Cancel `2` (`-2`), 1★ `1` (`-5`), 2★ `1` (`-3`), 3★ `2` (`-1`), 4★ `3` (`0`), 5★ `5` (`0`) | Cancel `4`, Review `10`, Total `14` | `{ cancellation: 4, review: 10, total: 14 }` | **PASS** |
| **PM Negative Custom (Cap / Fixed / %)** | Cancel `3` (cap `3`), 1★ `2` (fixed `10`), SLA `2` (`5%` of `80` = `8`) | Total `21` | `{ cancellation: 3, review: 18, total: 21 }` | **PASS** |
| **PM Score Floor at `0`** | Pos `13.67`, Penalty `135` | `finalScore: 0` | `{ positiveScore: 13.67, totalPenalty: 135, finalScore: 0 }` | **PASS** |
| **IST Month & MTD Detection** | System TZ `Asia/Kolkata` | `December 2026`, MTD `01–07 Dec` | `December 2026`, `2026-12-01`..`2026-12-07` | **PASS** |
| **IST Week & Leap Feb Bounds** | `2026-12-09`, `February 2024`, Future `2099-01-01` | Mon–Sun `Dec 7–13`, `29` days, future=`true` | `2026-12-07`..`2026-12-13`, `29`, `true` | **PASS** |
| **Sales Complete Score + Neg KPIs** | `100%` pos (`20/200`, `100` fol, `100k` val) - `1` cancel (`-2`) - `1` 1★ (`-5`) | Pos `100`, Pen `7`, Final `93`, Platinum `5000` | `{ pos: 100, cancel: 2, rev: 5, totalPen: 7, final: 93, Platinum, 5000 }` | **PASS** |
| **Sales Tab 2 Target Edit Propagation** | Set `targetConversionRate = 25` | `conversionTarget: 25` | `conversionTarget: 10` (ignored) | **FAIL (BUG-008)** |
| **Sales Input Validation `reachouts=0`** | `reachouts: 0, conversions: 5` | `isValid: false` | `{ isValid: true, errors: [] }` | **FAIL (BUG-022)** |
| **Sales Monthly Reachout Hurdle vs Payout** | Reachout `< 50%` benchmark, Score `95` | Either Eligible OR `rewardAmount: 0` | `eligibility: 'Not Eligible', rewardAmount: 5000` | **FAIL (BUG-010)** |
| **Sales Daily Leaderboard `selectedDate=""`** | 2 daily entries (`Dec 1`, `Dec 2`) for Rep One | Consolidated or single-date | Returns 2 duplicate rows (`sr2`, `sr1`) | **FAIL (BUG-011)** |
| **Sales `aggregateMonthlyRecords` Mix** | 2 daily (`20k` ea) + 1 weekly (`100k`) | Rolled up cleanly (`100k`) | `weeksCount: 3, orderValue: 140000` | **FAIL (BUG-012)** |
| **Sales Overall Reward vs Penalty** | Multi-profile (`PR` + `WR`, pen `0` & `4`, rew `2k` & `2k`) | Consistent math | `rewardAmount: 4000` (sum), `totalPenalty: 2` (avg) | **FAIL (BUG-013)** |
| **RBAC Team Manager & Member Visibility** | 1-team Mgr, 2-team Mgr, Member `own_only`/`custom`/`all`, Inactive Role | Strict isolation + grants | Exact match across all 6 assertions | **PASS** |
| **RBAC Disjoint Scope & Create-Only Edit** | Role=`it` & User=`smm`; `create=true, edit=false` | `[]` & `false` | `['it']` & `true` | **FAIL (BUG-005, 006)** |

---

## Section E: Security & Permission Audit Report

1. **Database Authorization Failure (`firestore.rules`):** Rules contain universal unauthenticated read/write bypasses (`allow read: if true`, `|| true` on writes). Because the app does not invoke `firebase/auth`, every collection (including `/users`, `/roles`, `/auditLogs`) is exposed to anonymous external reads and writes using the public project identifier in `firebase-applet-config.json`.
2. **Credential Storage & Backdoors (`AuthContext.tsx`):**
   - Passwords are stored in plaintext on `/users`, downloaded to all clients, cached in `localStorage` (`tiger_users_v2`), and embedded in `auditLogs`.
   - Client bundle ships hardcoded override passwords (`Coozmoo***`, `tiger2026***`, `tiger2026<id>`, and `matched.userId`) and reveals account rejection status/reason on failed login.
   - Session restoration trusts an unsigned UID string (`tiger_current_user_v3`).
3. **RBAC & Data Scope Bugs (`PermissionService`):**
   - Team Manager / Team Member leaderboard visibility isolation (`own_only`, `custom`, `all`, multi-team managers) **passes** runtime checks on properly configured users.
   - However, disjoint Role vs User scope intersection fails open (`BUG-005`), `pm.submissions:create` unlocks edit (`BUG-006`), and PM `AuditLogsView` lacks team-scoping (`BUG-016`).
4. **Input / Export Injection:**
   - Grep security scan across `src/` confirmed **0 occurrences** of `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function(`, or `window.alert`/`window.open`. Found 1 `window.confirm` (`RolesPermissionsManagement.tsx:656`, `BUG-025`).
   - CSV exports across PM and Sales do not neutralize leading spreadsheet formula characters (`=`, `+`, `-`, `@`), creating CSV formula injection risk (`BUG-021`).
5. **Dependency Vulnerability Scan (`npm audit`):** `BLOCKED` (`ENOLOCK` — project uses `bun.lock` without `package-lock.json`, and `bun pm scan` requires an external security scanner configured in `bunfig.toml`).

---

## Section F: Prioritized Remediation Roadmap

### Priority 0 — Immediate Critical Security Fixes
1. Replace custom plaintext `/users` login with **Firebase Authentication** (`firebase/auth` email/password or Custom Auth server endpoint), remove plaintext `password` fields from `/users` and `auditLogs`, purge `tiger_users_v2` credential cache, and remove all hardcoded backdoor passwords (`BUG-002`, `BUG-003`, `BUG-004`).
2. Lock down `firestore.rules` by removing all `|| true` rules and enforcing `request.auth != null` + role/scope claims (`BUG-001`).

### Priority 1 — High Data Integrity, Calculation & RBAC Fixes
3. Fix `PermissionService.resolveUserDataScope` disjoint intersection fail-open (`BUG-005`), split `create` vs `edit` in `canSubmitForEmployee` (`BUG-006`), and scope PM `AuditLogsView` (`BUG-016`).
4. Fix `clientRating: 0` coercion in `WeeklyDataEntryModal`, `consolidateRecords`, and `aggregateMemberRecords` (`BUG-007`), and rewrite `validateKPIWeights` without `*` wildcard cross-pollution (`BUG-015`).
5. Unify `SalesSettingsView` + `SalesKPITargetsEditor` state (`BUG-009`), wire `targetConversionRate` / `conversionTarget` & `reachoutBenchmark` cleanly (`BUG-008`), fix `aggregateMonthlyRecords` daily+weekly double counting (`BUG-012`), fix Daily leaderboard duplicate rows (`BUG-011`), align Monthly `'Not Eligible'` reward payout = `0` (`BUG-010`), standardize Overall penalty vs reward aggregation (`BUG-013`), and guard `SalesContext.saveSalesRewardSettings` against rewriting closed historical records (`BUG-017`).
6. Fix `UserManagement` unassignment modals (`BUG-014`) and `KPISettings` `403` partial save (`BUG-018`).

### Priority 2 — Medium Workflow, Validation & Export Fixes
7. Fix `SalesKPITargetsEditor` 4-vs-5 week divide-by-4 math (`BUG-019`), replace `split(',')` in `salesDataService` + pass `kpis` to `importSalesCSV` (`BUG-020`), add CSV formula-injection escaping & `Blob` export (`BUG-021`), enforce `conversions <= reachouts` when `reachouts === 0` (`BUG-022`), fix `Header` cross-module PM navigation (`BUG-023`), make `EditProfileModal` profile read-only (`BUG-024`), replace `window.confirm` (`BUG-025`), add future-date guard to `WeeklyDataEntryModal` (`BUG-026`), decouple `MemberDashboard` personal card from `selectedTeam` (`BUG-027`), fix `PeriodManagement` overwrite/dates (`BUG-028`), reset stale modal fields & honor department in Sales modals (`BUG-029`), and align `MonthlyReportView` CSV & Grand Total label (`BUG-030`).

### Priority 3 — Low Cleanup & Performance
8. Replace hardcoded `-20%`, `$`, and `50%/20%/30%` labels (`BUG-031`), add `Week 5` to PM Data/Matrix views (`BUG-032`), remove browser-local `tiger_deleted_records` auto-delete sync, deduplicate `roles` listeners, and unify week definitions (`BUG-033`).

---

## Section G: Testing Completion Matrix

| Audit Phase | Scope | Method Used | Status | Notes |
|---|---|---|---|---|
| **Phase 1: Application Inventory** | All modules, views, modals, collections, rules | Complete codebase read | **PASS** | All 30+ components & 5 core services inventoried. |
| **Phase 2: Authentication & Security** | Login, registration, rules, session, secrets, XSS | Static review + grep scan | **FAIL** | 4 Critical security bugs (`BUG-001`..`BUG-004`) + CSV injection (`BUG-021`). |
| **Phase 3: RBAC & Team Visibility** | Manager 1/2 teams, Member `own_only`/`custom`/`all`, inactive roles | Static review + `tsx` runtime verification | **FAIL (Partial)** | Visibility engine passes; 3 RBAC defects (`BUG-005`, `006`, `016`). |
| **Phase 4: PM Calculations & Negative KPIs** | All 6 positive formulas, weights, negative penalties, caps, floor, revenue | Static review + `tsx` runtime verification | **FAIL (Partial)** | Negative formulas & IST pass; Rating `0` & weights fail (`BUG-007`, `015`). |
| **Phase 5: PM Entry (Daily/Weekly/Monthly) & IST Dates** | `monthUtils` IST logic, `WeeklyDataEntryModal`, `PeriodManagement`, `MemberDashboard` | Static review + `tsx` runtime verification | **FAIL (Partial)** | IST math passes; future-date input, `clientRating=0`, period overwrite fail. |
| **Phase 6: Sales Calculations, Leaderboard & Settings** | Weighted score, neg KPIs, `SalesSettingsView`, `SalesKPITargetsEditor`, aggregation | Static review + `tsx` runtime verification | **FAIL** | 8 Sales calculation/state defects (`BUG-008`..`013`, `017`, `019`, `022`). |
| **Phase 7: User Management, CSV & Reporting** | Assignment modals, `EditProfileModal`, CSV import/export, reports | Static review + grep scan | **FAIL** | Unassignment broken, fragile `split(',')`, formula injection (`BUG-014`, `020`, `021`, `024`, `030`). |
| **Phase 8: Build & TypeScript Verification** | `vite build` & `tsc --noEmit` & HTTP `200` dev check | Tool execution | **PASS** | 0 TypeScript errors, clean bundle build. |
| **Phase 9: Dependency Vulnerability Scan** | `npm audit` / `bun pm scan` | CLI verification | **BLOCKED** | `ENOLOCK` (uses `bun.lock`; no `package-lock.json` or configured bun scanner). |
| **Phase 10: Live Interactive Browser Clicks / Responsive UI** | Full DOM click-through across viewports | N/A | **BLOCKED** | No headless browser / Chromium / Playwright binary installed in container. |
| **Phase 11: Live Firestore Read/Write/Persistence Tests** | Live Firestore mutations (`save`/`delete`/`rules` enforcement) | N/A | **NOT TESTED / BLOCKED** | Read-only production DB constraint (`ai-studio-***` untouched). |
