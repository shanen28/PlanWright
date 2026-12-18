import { create } from "zustand";
import { getSupabase } from "../persistence/supabase";
import { SupabaseRepository } from "../persistence/supabaseRepository";
import { LocalRepository } from "../persistence/localRepository";
import { useProjectStore } from "./projectStore";

interface AuthState {
  /** False when Supabase env vars are missing: the app runs in local-only mode. */
  configured: boolean;
  user: { id: string; email: string } | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  configured: getSupabase() !== null,
  user: null,
  error: null,

  signIn: async (email, password) => {
    const { error } = (await getSupabase()?.auth.signInWithPassword({ email, password })) ?? { error: null };
    set({ error: error?.message ?? null });
  },
  signUp: async (email, password) => {
    const { error } = (await getSupabase()?.auth.signUp({ email, password })) ?? { error: null };
    set({ error: error?.message ?? "Check your email to confirm the account, then sign in." });
  },
  signOut: async () => { await getSupabase()?.auth.signOut(); },
}));

/** Follows the Supabase session and switches the project repository to match. Returns an unsubscribe. */
export function initAuth(): () => void {
  const db = getSupabase();
  if (!db) return () => undefined;
  const apply = (user: { id: string; email?: string | undefined } | null) => {
    const u = user ? { id: user.id, email: user.email ?? "" } : null;
    useAuthStore.setState({ user: u });
    useProjectStore.getState().setRepo(u ? new SupabaseRepository(db, u.id, u.email) : new LocalRepository());
    void useProjectStore.getState().refresh();
  };
  void db.auth.getSession().then(({ data }) => apply(data.session?.user ?? null));
  const { data } = db.auth.onAuthStateChange((_e, session) => apply(session?.user ?? null));
  return () => data.subscription.unsubscribe();
}
