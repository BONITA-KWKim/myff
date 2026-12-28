import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

declare global {
  interface Window {
    SUPABASE?: { url: string; key: string };
  }
}

// 화면은 로그인할 때만 Supabase를 직접 부른다. 데이터는 모두 /api를 거친다.
// 배포에서는 서버가 index.html에 넣어 준 값을, 개발 서버에서는 .env 값을 쓴다.
const { url, key } = window.SUPABASE ?? {
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
};
export const supabase = createClient(url, key);

/** 확인하는 동안은 undefined, 로그인하지 않았으면 null */
export function useSession() {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
