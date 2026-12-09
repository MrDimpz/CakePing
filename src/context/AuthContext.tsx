import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { SessionUser } from '../types/api';

interface AuthContextValue {
  user: SessionUser | null;
  sessionId: string | null;
  expiresAt: string | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Store JWT strictly in memory (never in localStorage/sessionStorage)
  const jwtTokenRef = useRef<string | null>(null);

  const exchangeFirebaseToken = useCallback(async (idToken: string) => {
    const response = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Failed to establish authenticated session.');
    }

    jwtTokenRef.current = data.token;
    setSessionId(data.sessionId);
    setExpiresAt(data.expiresAt);
    setUser(data.user);
    setAuthError(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        jwtTokenRef.current = null;
        setUser(null);
        setSessionId(null);
        setExpiresAt(null);
        setLoading(false);
        return;
      }

      try {
        const idToken = await firebaseUser.getIdToken();
        await exchangeFirebaseToken(idToken);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify session.');
        jwtTokenRef.current = null;
        setUser(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [exchangeFirebaseToken]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      await exchangeFirebaseToken(idToken);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
      setAuthError(message);
    } finally {
      setLoading(false);
    }
  }, [exchangeFirebaseToken]);

  const apiFetch = useCallback(async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = jwtTokenRef.current;
    if (!token) {
      throw new Error('You must sign in to access this resource.');
    }

    const headers = new Headers(init?.headers ?? {});
    headers.set('Authorization', `Bearer ${token}`);
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(path, {
      ...init,
      headers,
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) {
        jwtTokenRef.current = null;
        setUser(null);
      }
      throw new Error(payload.error || `Request failed (${res.status})`);
    }
    return payload as T;
  }, []);

  const refreshSession = useCallback(async () => {
    const data = await apiFetch<{
      token: string;
      sessionId: string;
      expiresAt: string;
    }>('/api/auth/refresh', { method: 'POST' });
    jwtTokenRef.current = data.token;
    setSessionId(data.sessionId);
    setExpiresAt(data.expiresAt);
  }, [apiFetch]);

  const signOut = useCallback(async () => {
    try {
      if (jwtTokenRef.current) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${jwtTokenRef.current}` },
        }).catch(() => undefined);
      }
    } finally {
      jwtTokenRef.current = null;
      setUser(null);
      setSessionId(null);
      setExpiresAt(null);
      await firebaseSignOut(auth);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionId,
        expiresAt,
        loading,
        authError,
        signInWithGoogle,
        refreshSession,
        signOut,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
