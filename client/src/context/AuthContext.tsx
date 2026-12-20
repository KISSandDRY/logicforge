import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { safeParseUserDto, type UserDTO } from '@logicforge/shared-types';
import { ApiError, api, getStoredToken, isOfflineApiError, setStoredToken } from '../services/api';

const USER_STORAGE_KEY = 'logicforge_user';

interface AuthContextValue {
  user: UserDTO | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    username: string;
    fullName: string;
    password: string;
  }) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function createOfflineStudentUser(email: string, username?: string, fullName?: string): UserDTO {
  const fallbackName = email.split('@')[0] || 'engineer';
  const safeUsername = username?.trim() || fallbackName;
  const safeFullName =
    fullName?.trim() || safeUsername.charAt(0).toUpperCase() + safeUsername.slice(1);
  return {
    id: `u-local-${safeUsername}`,
    email,
    username: safeUsername,
    fullName: safeFullName,
    role: 'STUDENT',
    createdAt: new Date().toISOString(),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserDTO | null>(() => {
    try {
      return safeParseUserDto(localStorage.getItem(USER_STORAGE_KEY));
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(true);

  const clearLocalSession = useCallback(() => {
    setStoredToken(null);
    try {
      localStorage.removeItem(USER_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setUser(null);
  }, []);

  const saveSession = useCallback((token: string, nextUser: UserDTO) => {
    setStoredToken(token);
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    } catch {
      // ignore storage quota errors
    }
    setUser(nextUser);
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    if (token.startsWith('local-session-')) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((res) => {
        if (res?.user) {
          saveSession(token, res.user);
        }
      })
      .catch((err) => {
        // Invalid or expired token must invalidate the stale local user immediately
        if (
          err instanceof ApiError &&
          (err.status === 401 || err.status === 403 || err.status === 404)
        ) {
          clearLocalSession();
        }
      })
      .finally(() => setLoading(false));
  }, [clearLocalSession, saveSession]);

  const login = async (email: string, password: string) => {
    try {
      const res = await api.login({ email, password });
      if (!res?.user || !res?.token) {
        throw new ApiError('API unavailable: invalid response payload', {
          isOfflineUnavailable: true,
        });
      }
      saveSession(res.token, res.user);
    } catch (err) {
      if (isOfflineApiError(err)) {
        saveSession(`local-session-${Date.now()}`, createOfflineStudentUser(email));
        return;
      }
      throw err;
    }
  };

  const register = async (payload: {
    email: string;
    username: string;
    fullName: string;
    password: string;
  }) => {
    try {
      const res = await api.register(payload);
      if (!res?.user || !res?.token) {
        throw new ApiError('API unavailable: invalid response payload', {
          isOfflineUnavailable: true,
        });
      }
      saveSession(res.token, res.user);
    } catch (err) {
      if (isOfflineApiError(err)) {
        saveSession(
          `local-session-${Date.now()}`,
          createOfflineStudentUser(payload.email, payload.username, payload.fullName),
        );
        return;
      }
      throw err;
    }
  };

  const loginDemo = async () => {
    try {
      const res = await api.demoLogin();
      saveSession(res.token, res.user);
    } catch (err) {
      if (isOfflineApiError(err)) {
        saveSession('local-session-token', {
          id: 'u-demo-lpnu-001',
          email: 'engineer@logicforge.eda',
          username: 'digital_engineer',
          fullName: 'Інженер-схемотехнік',
          role: 'STUDENT',
          createdAt: new Date().toISOString(),
        });
        return;
      }
      throw err;
    }
  };

  const logout = () => {
    clearLocalSession();
    void api.logout().catch(() => {});
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, loginDemo, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
