'use client';

import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  signInWithGoogle,
  signOutUser,
  onIdTokenChangedListener,
  getUserToken,
} from './firebase';
import { User } from 'firebase/auth';
import { upsertUser } from './api-client';
import { useRouter } from 'next/navigation';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const unsubscribe = onIdTokenChangedListener(async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      if (nextUser) {
        const userToken = await getUserToken(false);
        if (!active) return;
        setToken(userToken);
      } else {
        setToken(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = async () => {
    const { user: newUser, error } = await signInWithGoogle();
    if (error) {
      throw error;
    }
    if (newUser) {
      setUser(newUser);
      const userToken = await getUserToken();
      setToken(userToken);

      // Upsert user to Firestore
      if (userToken) {
        try {
          await upsertUser(userToken);
        } catch (upsertError) {
          console.warn('Failed to upsert user:', upsertError);
        }
      }
    }
  };

  const signOut = async () => {
    const { error } = await signOutUser();
    if (error) {
      throw error;
    }
    setUser(null);
    setToken(null);
    router.push('/login');
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
