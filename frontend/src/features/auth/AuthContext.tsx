import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from 'react';
import {
  fetchAuthConfig,
  fetchAuthMe,
  submitSignup,
  submitLogin,
  submitLogout,
  type AuthUser,
  type AuthConfigResponse,
  type SignupResult,
} from './authApi.js';

export interface AuthContextType {
  status: 'loading' | 'ready';
  enforced: boolean;
  signupEnabled: boolean;
  emailRequired: boolean;
  user: AuthUser | null;
  login: (username: string, password: string) => Promise<AuthUser>;
  signup: (username: string, password: string, email?: string) => Promise<SignupResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function useAuthSafe(): AuthContextType | null {
  return useContext(AuthContext);
}

export interface AuthProviderProps {
  children: ReactNode;
  initialConfig?: Partial<AuthConfigResponse>;
  initialUser?: AuthUser | null;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  initialConfig,
  initialUser,
}) => {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [enforced, setEnforced] = useState<boolean>(initialConfig?.enforced ?? false);
  const [signupEnabled, setSignupEnabled] = useState<boolean>(
    initialConfig?.signupEnabled ?? true
  );
  const [emailRequired, setEmailRequired] = useState<boolean>(
    initialConfig?.emailRequired ?? false
  );
  const [user, setUser] = useState<AuthUser | null>(initialUser ?? null);

  const initAuth = useCallback(async () => {
    try {
      const cfg = await fetchAuthConfig();
      const effectiveEnforced =
        initialConfig?.enforced !== undefined ? initialConfig.enforced : cfg.enforced;
      setEnforced(effectiveEnforced);
      setSignupEnabled(initialConfig?.signupEnabled !== undefined ? initialConfig.signupEnabled : cfg.signupEnabled);
      setEmailRequired(initialConfig?.emailRequired !== undefined ? initialConfig.emailRequired : cfg.emailRequired);

      // Check current session only when accounts are enforced
      const meUser = effectiveEnforced ? await fetchAuthMe().catch(() => null) : null;
      setUser(initialUser !== undefined ? initialUser : meUser);
    } catch {
      // Fallback on network failure
      setEnforced(initialConfig?.enforced ?? false);
      setSignupEnabled(initialConfig?.signupEnabled ?? true);
      setEmailRequired(initialConfig?.emailRequired ?? false);
      setUser(initialUser ?? null);
    } finally {
      setStatus('ready');
    }
  }, [initialConfig?.enforced, initialConfig?.signupEnabled, initialConfig?.emailRequired, initialUser]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  // Listen for global 401 login-required event to clear user session
  useEffect(() => {
    const handleLoginRequired = () => {
      setUser(null);
    };

    window.addEventListener('ripple:user_login_required', handleLoginRequired);
    return () => window.removeEventListener('ripple:user_login_required', handleLoginRequired);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await submitLogin(username, password);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = useCallback(async (username: string, password: string, email?: string) => {
    const res = await submitSignup(username, password, email);
    if ('user' in res && res.user) {
      setUser(res.user);
    }
    return res;
  }, []);

  const logout = useCallback(async () => {
    await submitLogout();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const meUser = await fetchAuthMe();
      setUser(meUser);
    } catch {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        status,
        enforced,
        signupEnabled,
        emailRequired,
        user,
        login,
        signup,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
