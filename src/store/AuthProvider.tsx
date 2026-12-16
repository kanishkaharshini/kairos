import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';

import { emailRedirectUrl, supabase, supabaseConfigured } from '@/lib/supabase';

type AuthContext = {
  /** False when no Supabase project is set up: the app runs on-device only. */
  enabled: boolean;
  /** True once the saved session (if any) has been loaded. */
  ready: boolean;
  session: Session | null;
  userId: string | null;
  email: string | null;
  /** Returns an error message, and whether it's because the email isn't confirmed yet. */
  signIn: (email: string, password: string) => Promise<{ error: string | null; unconfirmed: boolean }>;
  /** Returns an error, or a note such as "check your email". */
  signUp: (email: string, password: string) => Promise<{ error: string | null; note: string | null }>;
  /** Sends the confirmation email again. Returns an error message or null. */
  resendConfirmation: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthContext | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthContext>(
    () => ({
      enabled: supabaseConfigured,
      ready,
      session,
      userId: session?.user.id ?? null,
      email: session?.user.email ?? null,
      signIn: async (email, password) => {
        if (!supabase) return { error: 'Sync is not set up.', unconfirmed: false };
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (!error) return { error: null, unconfirmed: false };
        const unconfirmed = error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message);
        return { error: friendly(error.message), unconfirmed };
      },
      signUp: async (email, password) => {
        if (!supabase) return { error: 'Sync is not set up.', note: null };
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: emailRedirectUrl() },
        });
        if (error) return { error: friendly(error.message), note: null };
        // Supabase answers a sign-up for an existing email with a user that has no identities.
        if (data.user && data.user.identities?.length === 0) {
          return { error: null, note: 'You already have an account with this email. Sign in instead.' };
        }
        // With email confirmation on, there's no session until the link is clicked.
        return {
          error: null,
          note: data.session
            ? null
            : 'We sent you a confirmation link. Open it, then come back here and sign in.',
        };
      },
      resendConfirmation: async (email) => {
        if (!supabase) return 'Sync is not set up.';
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email,
          options: { emailRedirectTo: emailRedirectUrl() },
        });
        return error ? friendly(error.message) : null;
      },
      signOut: async () => {
        await supabase?.auth.signOut();
      },
    }),
    [ready, session],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.';
  if (/email not confirmed/i.test(message)) return "Your email isn't confirmed yet. Open the link we emailed you.";
  if (/rate limit|too many/i.test(message)) return 'Too many emails sent. Please wait a few minutes.';
  if (/network|fetch/i.test(message)) return "Can't reach the server. Check your connection.";
  return message;
}

export function useAuth(): AuthContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
