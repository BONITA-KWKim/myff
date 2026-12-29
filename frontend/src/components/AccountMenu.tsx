import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "../auth";

const BUTTON = "min-h-11 cursor-pointer rounded-full px-2.5 text-sm text-on-accent";

/** 오른쪽 위의 회원 정보와 로그아웃. 서버나 DB에 문제가 있어도 쓸 수 있게 로그인 정보만 쓴다. */
export default function AccountMenu({ user }: { user: User }) {
  const queryClient = useQueryClient();

  // 이 기기에서만 로그아웃한다. 인터넷이 끊겨도 된다.
  async function logout() {
    await supabase.auth.signOut({ scope: "local" });
    queryClient.clear();
  }

  return (
    <div className="ml-auto flex shrink-0">
      <button type="button" className={BUTTON} popoverTarget="account">
        회원 정보
      </button>
      <button type="button" className={BUTTON} onClick={logout}>
        로그아웃
      </button>
      <section
        id="account"
        popover="auto"
        aria-label="회원 정보"
        className="sheet inset-auto top-16 right-[max(1rem,calc(50vw-390px))] w-72 text-ink shadow-lg"
      >
        <dl className="flex flex-col gap-3">
          <Item name="이메일" value={user.email} />
          <Item name="가입한 날" value={timeOf(user.created_at)} />
          <Item name="마지막 로그인" value={timeOf(user.last_sign_in_at)} />
        </dl>
      </section>
    </div>
  );
}

function Item({ name, value }: { name: string; value?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd>{value ?? "알 수 없음"}</dd>
    </div>
  );
}

function timeOf(iso?: string) {
  return iso && new Date(iso).toLocaleString("ko-KR", { dateStyle: "long", timeStyle: "short" });
}
