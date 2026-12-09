import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth } from '../firebase';
import { UserProfile, UserRole, UserStatus, ProfileCode } from '../types';
import { DataService } from '../services/dataService';
import { isUserSuperAdmin } from '../utils/salesAuthUtils';

interface AuthContextType {
  currentUser: UserProfile | null;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (userIdOrEmail: string, password?: string, rememberMe?: boolean) => Promise<{ success: boolean; message?: string }>;
  loginWithGoogle: () => Promise<{ success: boolean; message?: string }>;
  loginWithMicrosoft: () => Promise<{ success: boolean; message?: string }>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; message?: string }>;
  register: (data: {
    name: string;
    userId: string;
    email: string;
    password?: string;
    department?: string;
    team?: string;
    teamId?: string;
    profileCode?: ProfileCode;
    assignedTeams?: string[];
    assignedProfiles?: string[];
    avatarUrl?: string;
    notes?: string;
  }) => Promise<{ success: boolean; message?: string }>;
  approveUser: (
    userId: string,
    assignedRole?: UserRole,
    assignedProfileCodeOrOptions?:
      | ProfileCode
      | {
          profileCode?: ProfileCode;
          moduleAssignment?: 'pm' | 'sales' | 'both';
          teamId?: string;
          team?: string;
          department?: string;
          assignedTeams?: string[];
          assignedProfiles?: string[];
        }
  ) => Promise<{ success: boolean; message?: string }>;
  rejectUser: (userId: string, reason?: string) => Promise<{ success: boolean; message?: string }>;
  deleteUser: (userId: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  switchUser: (userId: string) => void;
  updateCurrentUserProfile: (profile: Partial<UserProfile>) => void;
  updateUserDepartmentAndProfile: (
    userId: string,
    department: string,
    profileCode: ProfileCode,
    team?: string,
    teamId?: string,
    assignedTeams?: string[],
    assignedProfiles?: string[]
  ) => Promise<boolean>;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isTeamMember: boolean;
  isViewer: boolean;
  allUsers: UserProfile[];
  pendingUsers: UserProfile[];
  pendingCount: number;
  refreshUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const CURRENT_USER_KEY = 'tiger_current_user_v3';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const authActionInProgressRef = useRef<boolean>(false);
  const legacyAuthSyncedRef = useRef<boolean>(false);

  // Initialize Auth state listener with real Firebase Auth
  useEffect(() => {
    let isCancelled = false;

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (authActionInProgressRef.current) {
        return;
      }
      setFirebaseUser(fbUser);

      if (fbUser) {
        try {
          const profile = await DataService.resolveAuthenticatedUserProfile(fbUser);
          if (!isCancelled) {
            if (profile.status === 'active' || isUserSuperAdmin(profile)) {
              setCurrentUser(profile);
              localStorage.setItem(CURRENT_USER_KEY, profile.uid);
              // With auth.currentUser present, we can now fetch full users roster
              try {
                const users = await DataService.getUsers();
                if (!isCancelled) setAllUsers(users);
              } catch (usersErr) {
                console.warn('Non-fatal getUsers sync warning on auth state change:', usersErr);
              }
            } else {
              // Status pending, disabled, or rejected: keep signed out so protected Firestore listeners never attach
              await signOut(auth).catch(() => {});
              setCurrentUser(null);
              setFirebaseUser(null);
              localStorage.removeItem(CURRENT_USER_KEY);
              const cached = await DataService.getUsers();
              if (!isCancelled) setAllUsers(cached);
            }
          }
        } catch (err) {
          console.error('Error in onAuthStateChanged profile resolution:', err);
        }
      } else {
        if (!isCancelled) {
          setCurrentUser(null);
          localStorage.removeItem(CURRENT_USER_KEY);
          legacyAuthSyncedRef.current = false;
          // When unauthenticated, load cached users without firing network requests
          const cached = await DataService.getUsers();
          if (!isCancelled) setAllUsers(cached);
        }
      }

      if (!isCancelled) {
        setIsLoading(false);
      }
    });

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, []);

  // Real-time user roster listener when authenticated
  useEffect(() => {
    if (!currentUser?.uid || !auth.currentUser) return;
    const unsub = DataService.subscribeToUsers((users) => {
      if (users && users.length > 0) {
        setAllUsers(users);
        const matched = users.find(
          (u) =>
            u.uid === currentUser.uid ||
            (u.authUid && u.authUid === currentUser.uid) ||
            (u.email && currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase())
        );
        if (matched && (matched.status === 'active' || isUserSuperAdmin(matched))) {
          setCurrentUser(matched);
        }
      }
    });
    return () => unsub();
  }, [currentUser?.uid]);

  // One-time per-session legacy user Firebase Auth sync when Super Admin is signed in
  useEffect(() => {
    if (!currentUser?.uid || !auth.currentUser || !isUserSuperAdmin(currentUser)) return;
    if (legacyAuthSyncedRef.current || allUsers.length === 0) return;

    const unlinked = allUsers.filter(
      (u) => u && u.status === 'active' && !u.authUid && !u.authProvider && u.email && u.email.includes('@')
    );
    if (unlinked.length === 0) {
      legacyAuthSyncedRef.current = true;
      return;
    }

    legacyAuthSyncedRef.current = true;
    DataService.syncLegacyUserAuthAccounts(unlinked, { maxBatch: 30 })
      .then(async (res) => {
        if (res.provisioned > 0 || res.alreadyExisted > 0) {
          const refreshed = await DataService.getUsers();
          setAllUsers(refreshed);
        }
      })
      .catch((err) => {
        console.warn('Non-fatal legacy user Auth sync warning:', err);
      });
  }, [currentUser, allUsers]);

  const refreshUsers = async () => {
    const users = await DataService.getUsers();
    setAllUsers(users);
    if (currentUser) {
      const updated = users.find(
        (u) =>
          u.uid === currentUser.uid ||
          (u.authUid && u.authUid === currentUser.uid) ||
          (u.userId && currentUser.userId && u.userId.toLowerCase() === currentUser.userId.toLowerCase()) ||
          (u.email && currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase())
      );
      if (updated && (updated.status === 'active' || isUserSuperAdmin(updated))) {
        setCurrentUser(updated);
      } else if (updated && updated.status !== 'active') {
        logout();
      }
    }
  };

  /**
   * Multi-Provider Option 1: Microsoft 365 OAuth
   */
  const loginWithMicrosoft = async (): Promise<{ success: boolean; message?: string }> => {
    try {
      authActionInProgressRef.current = true;
      const provider = new OAuthProvider('microsoft.com');
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const profile = await DataService.resolveAuthenticatedUserProfile(result.user);

      if (profile.status === 'disabled') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: 'This account has been deactivated by Super Admin. Please contact leadership.' };
      }
      if (profile.status === 'rejected') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: `Your account request was declined (${profile.rejectionReason || 'Contact administration'}).` };
      }
      if (profile.status === 'pending_approval' && !isUserSuperAdmin(profile)) {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return {
          success: false,
          message: 'Your Microsoft account has been registered and is pending approval by Super Admin. You will be able to access the dashboard once approved.',
        };
      }

      setFirebaseUser(result.user);
      setCurrentUser(profile);
      localStorage.setItem(CURRENT_USER_KEY, profile.uid);
      try {
        const freshUsers = await DataService.getUsers();
        setAllUsers(freshUsers);
      } catch (usersErr) {
        console.warn('Non-fatal getUsers sync warning after login:', usersErr);
      }
      return { success: true };
    } catch (err: any) {
      console.warn('Microsoft sign-in error:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        return { success: false, message: 'Microsoft sign-in was closed before completing.' };
      }
      return { success: false, message: err?.message || 'Microsoft authentication failed.' };
    } finally {
      authActionInProgressRef.current = false;
    }
  };

  /**
   * Multi-Provider Option 2: Google Sign-In
   */
  const loginWithGoogle = async (): Promise<{ success: boolean; message?: string }> => {
    try {
      authActionInProgressRef.current = true;
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const profile = await DataService.resolveAuthenticatedUserProfile(result.user);

      if (profile.status === 'disabled') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: 'This account has been deactivated by Super Admin. Please contact leadership.' };
      }
      if (profile.status === 'rejected') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: `Your account request was declined (${profile.rejectionReason || 'Contact administration'}).` };
      }
      if (profile.status === 'pending_approval' && !isUserSuperAdmin(profile)) {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return {
          success: false,
          message: 'Your Google account has been registered and is pending review by Super Admin. You will be able to log in once approved.',
        };
      }

      setFirebaseUser(result.user);
      setCurrentUser(profile);
      localStorage.setItem(CURRENT_USER_KEY, profile.uid);
      try {
        const freshUsers = await DataService.getUsers();
        setAllUsers(freshUsers);
      } catch (usersErr) {
        console.warn('Non-fatal getUsers sync warning after login:', usersErr);
      }
      return { success: true };
    } catch (err: any) {
      console.warn('Google sign-in error:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        return { success: false, message: 'Google sign-in was closed before completing.' };
      }
      return { success: false, message: err?.message || 'Google authentication failed.' };
    } finally {
      authActionInProgressRef.current = false;
    }
  };

  /**
   * Manual Registered User Sign-In (Email / User ID + Password)
   */
  const login = async (
    userIdOrEmail: string,
    password?: string,
    rememberMe: boolean = true
  ): Promise<{ success: boolean; message?: string }> => {
    const cleanInput = userIdOrEmail.trim().toLowerCase();
    const cleanPass = password ? password.trim() : '';

    if (!cleanInput) {
      return { success: false, message: 'Please provide your registered Email Address or User ID.' };
    }
    if (!cleanPass) {
      return { success: false, message: 'Please enter your account password.' };
    }

    const isBareUserId = !cleanInput.includes('@');
    const normalizedSlug = cleanInput.replace(/[._-]/g, '');

    // Resolve target email address
    let resolvedEmail = cleanInput;
    let resolvedFromCache = false;
    if (isBareUserId) {
      if (
        cleanInput === 'prakash.choudhary' ||
        cleanInput === 'prakashchoudhary' ||
        cleanInput === 'user_superadmin_prakash'
      ) {
        resolvedEmail = 'prakash.choudhary@coozmoo.com';
        resolvedFromCache = true;
      } else if (
        cleanInput === 'ecomdeveloper007' ||
        cleanInput === 'user_superadmin_ecomdev'
      ) {
        resolvedEmail = 'ecomdeveloper007@gmail.com';
        resolvedFromCache = true;
      } else {
        let localRoster = allUsers;
        if (localRoster.length === 0) {
          try {
            const raw = localStorage.getItem('tiger_users_v2');
            if (raw) localRoster = JSON.parse(raw);
          } catch {
            // ignore storage errors
          }
        }
        const cached = localRoster.find(
          (u) =>
            u.userId?.toLowerCase() === cleanInput ||
            u.userId?.toLowerCase().replace(/[._-]/g, '') === normalizedSlug ||
            u.uid?.toLowerCase() === cleanInput ||
            u.legacyUid?.toLowerCase() === cleanInput ||
            u.name?.toLowerCase().replace(/\s+/g, '.') === cleanInput ||
            u.name?.toLowerCase().replace(/\s+/g, '') === normalizedSlug
        );
        if (cached?.email) {
          resolvedEmail = cached.email.toLowerCase();
          resolvedFromCache = true;
        } else {
          resolvedEmail = `${cleanInput}@coozmoo.com`;
        }
      }
    }

    try {
      authActionInProgressRef.current = true;
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      ).catch(() => {});

      let cred;
      try {
        cred = await signInWithEmailAndPassword(auth, resolvedEmail, cleanPass);
      } catch (firstErr: any) {
        const firstCode = firstErr?.code || '';
        // If user entered a bare User ID that wasn't cached locally, also probe @itsmmtigers.com
        if (
          isBareUserId &&
          !resolvedFromCache &&
          (firstCode === 'auth/user-not-found' || firstCode === 'auth/invalid-credential')
        ) {
          cred = await signInWithEmailAndPassword(auth, `${cleanInput}@itsmmtigers.com`, cleanPass);
        } else {
          throw firstErr;
        }
      }

      const profile = await DataService.resolveAuthenticatedUserProfile(cred.user);

      if (profile.status === 'disabled') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: 'This account has been deactivated by Super Admin. Please contact leadership.' };
      }

      if (profile.status === 'rejected') {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return { success: false, message: `Your registration request was declined (${profile.rejectionReason || 'Contact administration'}).` };
      }

      if (profile.status === 'pending_approval' && !isUserSuperAdmin(profile)) {
        await signOut(auth);
        setCurrentUser(null);
        setFirebaseUser(null);
        return {
          success: false,
          message: 'Your registration is currently pending review by Super Admin. You will be able to log in once your request is approved.',
        };
      }

      setFirebaseUser(cred.user);
      setCurrentUser(profile);
      localStorage.setItem(CURRENT_USER_KEY, profile.uid);
      try {
        const freshUsers = await DataService.getUsers();
        setAllUsers(freshUsers);
      } catch (usersErr) {
        console.warn('Non-fatal getUsers sync warning after login:', usersErr);
      }

      return { success: true };
    } catch (fbErr: any) {
      console.warn('Firebase signInWithEmailAndPassword error:', fbErr?.code, fbErr);
      const code = fbErr?.code || '';

      if (code === 'auth/operation-not-allowed') {
        return {
          success: false,
          message: 'Email/Password sign-in is not enabled in Firebase Console yet. Enable Email/Password under Authentication → Sign-in method.',
        };
      }
      if (code === 'auth/user-disabled') {
        return {
          success: false,
          message: 'This login account has been disabled. Please contact your Super Admin.',
        };
      }
      if (code === 'auth/invalid-email') {
        return {
          success: false,
          message: 'Please enter a valid registered email address (for example, name@company.com).',
        };
      }
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        if (isBareUserId && !resolvedFromCache) {
          return {
            success: false,
            message: 'Could not find a cached account for that User ID on this browser. Please sign in using your full registered Email Address.',
          };
        }
        return {
          success: false,
          message: 'Invalid email or password. Please verify your credentials, create an account, or use "Forgot password?" to reset it.',
        };
      }
      if (code === 'auth/wrong-password') {
        return {
          success: false,
          message: 'Incorrect password entered. Please check your password or click "Forgot password?".',
        };
      }
      if (code === 'auth/too-many-requests') {
        return {
          success: false,
          message: 'Access temporarily disabled due to multiple failed login attempts. Please reset your password or try again later.',
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          success: false,
          message: 'Network error while reaching authentication service. Please check your connection and try again.',
        };
      }

      return {
        success: false,
        message: fbErr.message || 'Authentication failed. Please check your credentials.',
      };
    } finally {
      authActionInProgressRef.current = false;
    }
  };

  /**
   * Password Reset functionality
   */
  const sendPasswordReset = async (emailOrUserId: string): Promise<{ success: boolean; message?: string }> => {
    const cleanInput = emailOrUserId.trim().toLowerCase();
    let cleanEmail = cleanInput;
    if (cleanInput && !cleanInput.includes('@')) {
      const cached = allUsers.find(
        (u) => u.userId?.toLowerCase() === cleanInput || u.uid?.toLowerCase() === cleanInput
      );
      if (cached?.email) {
        cleanEmail = cached.email.toLowerCase();
      }
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, message: 'Please provide a valid registered email address.' };
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return {
        success: true,
        message: `Password reset link sent to ${cleanEmail}. Please check your inbox and spam folder.`,
      };
    } catch (err: any) {
      console.warn('Password reset error:', err);
      const code = err?.code || '';
      if (code === 'auth/user-not-found') {
        return { success: false, message: 'No registered account found with that email address.' };
      }
      if (code === 'auth/operation-not-allowed') {
        return {
          success: false,
          message: 'Email/Password sign-in must be enabled in Firebase Console → Authentication → Sign-in method.',
        };
      }
      if (code === 'auth/invalid-email') {
        return { success: false, message: 'Please provide a valid email address.' };
      }
      return {
        success: false,
        message: err?.message || 'Could not send password reset email. Please contact an administrator.',
      };
    }
  };

  /**
   * Manual Account Registration
   */
  const register = async (data: {
    name: string;
    userId: string;
    email: string;
    password?: string;
    department?: string;
    team?: string;
    teamId?: string;
    profileCode?: ProfileCode;
    assignedTeams?: string[];
    assignedProfiles?: string[];
    avatarUrl?: string;
    notes?: string;
  }): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = data.email.trim().toLowerCase();
    const cleanPassword = (data.password || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, message: 'Please enter a valid email address.' };
    }
    if (cleanPassword.length < 6) {
      return { success: false, message: 'Password must be at least 6 characters long.' };
    }

    try {
      authActionInProgressRef.current = true;
      let authUser: FirebaseUser;
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        authUser = cred.user;
      } catch (authErr: any) {
        const code = authErr?.code || '';
        if (code === 'auth/email-already-in-use') {
          return {
            success: false,
            message: 'An account with this email address already exists. Please log in or use "Forgot password?".',
          };
        }
        if (code === 'auth/operation-not-allowed') {
          return {
            success: false,
            message: 'Email/Password registration is not enabled in Firebase Console yet. Enable Email/Password under Authentication → Sign-in method.',
          };
        }
        if (code === 'auth/weak-password') {
          return {
            success: false,
            message: 'Password is too weak. Please choose a stronger password with at least 6 characters.',
          };
        }
        if (code === 'auth/invalid-email') {
          return {
            success: false,
            message: 'Please provide a valid email address.',
          };
        }
        throw authErr;
      }

      try {
        await DataService.resolveAuthenticatedUserProfile(authUser, data);
      } finally {
        await signOut(auth).catch(() => {}); // Keep pending approval until authorized
        setCurrentUser(null);
        setFirebaseUser(null);
      }
      return { success: true };
    } catch (err: any) {
      console.error('Registration error:', err);
      return {
        success: false,
        message: err?.message || 'Registration failed. Please check your details and try again.',
      };
    } finally {
      authActionInProgressRef.current = false;
    }
  };

  const approveUser = async (
    userId: string,
    assignedRole: UserRole = 'team_member',
    assignedProfileCodeOrOptions?:
      | ProfileCode
      | {
          profileCode?: ProfileCode;
          moduleAssignment?: 'pm' | 'sales' | 'both';
          teamId?: string;
          team?: string;
          department?: string;
          assignedTeams?: string[];
          assignedProfiles?: string[];
        }
  ): Promise<{ success: boolean; message?: string }> => {
    if (!currentUser) {
      return { success: false, message: '403 Forbidden: Authentication required.' };
    }
    try {
      const effectiveRole: UserRole = isUserSuperAdmin(currentUser) ? assignedRole : 'team_member';
      const options =
        typeof assignedProfileCodeOrOptions === 'object' && assignedProfileCodeOrOptions !== null
          ? assignedProfileCodeOrOptions
          : undefined;
      const assignedProfileCode =
        typeof assignedProfileCodeOrOptions === 'string'
          ? assignedProfileCodeOrOptions
          : options?.profileCode;

      const res = await DataService.approveRegistration(
        userId,
        effectiveRole,
        {
          id: currentUser.uid,
          uid: currentUser.uid,
          userId: currentUser.userId,
          email: currentUser.email,
          name: currentUser.name,
          role: currentUser.role,
        },
        assignedProfileCode,
        options
      );
      await refreshUsers();
      return res;
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || '403 Forbidden: Unable to approve user.',
      };
    }
  };

  const rejectUser = async (
    userId: string,
    reason: string = 'Declined by Super Admin'
  ): Promise<{ success: boolean; message?: string }> => {
    if (!currentUser) {
      return { success: false, message: '403 Forbidden: Authentication required.' };
    }
    try {
      await DataService.rejectRegistration(userId, reason, {
        id: currentUser.uid,
        uid: currentUser.uid,
        userId: currentUser.userId,
        email: currentUser.email,
        name: currentUser.name,
        role: currentUser.role,
      });
      await refreshUsers();
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || '403 Forbidden: Unable to reject user.',
      };
    }
  };

  const deleteUser = async (userId: string): Promise<{ success: boolean; message?: string }> => {
    if (!currentUser) {
      return { success: false, message: '403 Forbidden: Authentication required.' };
    }
    try {
      await DataService.deleteUser(userId, {
        id: currentUser.uid,
        uid: currentUser.uid,
        userId: currentUser.userId,
        email: currentUser.email,
        name: currentUser.name,
        role: currentUser.role,
      });
      await refreshUsers();
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || '403 Forbidden: Unable to delete user.',
      };
    }
  };

  const logout = () => {
    void signOut(auth).catch((e) => console.warn('SignOut warning:', e));
    setCurrentUser(null);
    setFirebaseUser(null);
    localStorage.removeItem(CURRENT_USER_KEY);
  };

  const switchUser = (userIdOrUid: string) => {
    if (!isSuperAdmin) {
      const errorMsg = '403 Forbidden\nYou do not have permission to access this feature.';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }
    const user = allUsers.find((u) => u.uid === userIdOrUid || u.userId === userIdOrUid);
    if (user && user.status === 'active') {
      setCurrentUser(user);
      localStorage.setItem(CURRENT_USER_KEY, user.uid);
    }
  };

  const updateCurrentUserProfile = (profile: Partial<UserProfile>) => {
    if (!currentUser) return;
    const updated = { ...currentUser, ...profile };
    setCurrentUser(updated);
    DataService.saveUser(updated, {
      id: currentUser.uid,
      uid: currentUser.uid,
      userId: currentUser.userId,
      email: currentUser.email,
      name: currentUser.name,
      role: currentUser.role,
    });
  };

  const updateUserDepartmentAndProfile = async (
    userId: string,
    department: string,
    profileCode: ProfileCode,
    team?: string,
    teamId?: string,
    assignedTeams?: string[],
    assignedProfiles?: string[]
  ): Promise<boolean> => {
    if (!currentUser) return false;
    try {
      const res = await DataService.updateUserDepartmentAndProfile(
        userId,
        department,
        profileCode,
        {
          id: currentUser.uid,
          uid: currentUser.uid,
          userId: currentUser.userId,
          email: currentUser.email,
          name: currentUser.name,
          role: currentUser.role,
        },
        team,
        teamId,
        undefined,
        undefined,
        assignedTeams,
        assignedProfiles
      );

      await refreshUsers();
      return !!res;
    } catch (err) {
      console.error('updateUserDepartmentAndProfile error:', err);
      return false;
    }
  };

  const isSuperAdmin = isUserSuperAdmin(currentUser);
  const isAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.role === 'administrator' ||
    isSuperAdmin;
  const isTeamMember = currentUser?.role === 'team_member';
  const isViewer = currentUser?.role === 'viewer';

  const pendingUsers = allUsers.filter((u) => u.status === 'pending_approval');
  const pendingCount = pendingUsers.length;

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        firebaseUser,
        isAuthenticated: !!currentUser,
        isLoading,
        login,
        loginWithGoogle,
        loginWithMicrosoft,
        sendPasswordReset,
        register,
        approveUser,
        rejectUser,
        deleteUser,
        logout,
        switchUser,
        updateCurrentUserProfile,
        updateUserDepartmentAndProfile,
        isSuperAdmin,
        isAdmin,
        isTeamMember,
        isViewer,
        allUsers,
        pendingUsers,
        pendingCount,
        refreshUsers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
