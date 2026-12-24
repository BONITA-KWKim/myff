import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

// 화면은 로그인할 때만 Supabase를 직접 부른다. 데이터는 모두 /api를 거친다.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

/** 확인하는 동안은 undefined, 로그인하지 않았으면 null */
export function useSession() {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
