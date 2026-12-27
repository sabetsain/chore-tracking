import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Household, Member, MemberMe, AuthResponse } from '../types';
import { api, ApiError, getStoredToken, setStoredToken } from '../api/client';

export interface AuthContextType {
  token: string | null;
  member: Member | null;
  household: Household | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (data: { nickname: string; pin?: string; invite_code?: string; household_id?: string }) => Promise<void>;
  join: (data: { invite_code: string; nickname: string; pin?: string }) => Promise<void>;
  createHousehold: (data: { name: string; timezone?: string; nickname: string; pin?: string }) => Promise<void>;
  logout: () => Promise<void>;
  updateStatus: (status: 'active' | 'away', away_until?: string | null) => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [member, setMember] = useState<Member | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const hasBootstrappedRef = useRef<boolean>(false);

  const refreshMe = useCallback(async () => {
    try {
      const data: MemberMe = await api.getMe();
      // Legacy localStorage token has now been exchanged for an HttpOnly cookie
      if (getStoredToken()) {
        setStoredToken(null);
        setToken(null);
      }
      setMember(data);
      setHousehold(data.household);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredToken(null);
        setToken(null);
        setMember(null);
        setHousehold(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasBootstrappedRef.current) return;
    hasBootstrappedRef.current = true;
    void refreshMe();
  }, [refreshMe]);

  const handleAuthSuccess = (res: AuthResponse) => {
    // Session JWT is persisted in an HttpOnly cookie set by the server.
    // Clear any legacy localStorage token left over from earlier versions.
    setStoredToken(null);
    setToken(null);
    setMember(res.member);
    setHousehold(res.household);
    setIsLoading(false);
  };

  const login = async (data: { nickname: string; pin?: string; invite_code?: string; household_id?: string }) => {
    const res = await api.login(data);
    handleAuthSuccess(res);
  };

  const join = async (data: { invite_code: string; nickname: string; pin?: string }) => {
    const res = await api.joinHousehold(data);
    handleAuthSuccess(res);
  };

  const createHousehold = async (data: { name: string; timezone?: string; nickname: string; pin?: string }) => {
    const res = await api.createHousehold(data);
    handleAuthSuccess(res);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session state even if network/server logout fails.
    }
    setStoredToken(null);
    setToken(null);
    setMember(null);
    setHousehold(null);
    queryClient.clear();
  };

  const updateStatus = async (status: 'active' | 'away', away_until?: string | null) => {
    const updated = await api.updateMyStatus({ status, away_until });
    setMember(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        member,
        household,
        isAuthenticated: !!member,
        isLoading,
        login,
        join,
        createHousehold,
        logout,
        updateStatus,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

