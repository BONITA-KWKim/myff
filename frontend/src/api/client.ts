import { supabase } from "../auth";
import type { components } from "./schema";

export type Schemas = components["schemas"];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const OFFLINE = "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.";

/** /api를 부른다. body에는 JSON으로 보낼 객체나 FormData(파일)를 넣는다. */
export async function api<T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: object } = {},
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  // 연결이 나빠 로그인을 갱신하지 못한 것이다. 빈 토큰을 보내면 401을 받고 로그아웃된다.
  if (error) throw new Error(OFFLINE);
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      ...(body && !isForm && { "Content-Type": "application/json" }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  }).catch(() => {
    throw new Error(OFFLINE);
  });
  if (res.ok) return res.json();

  // 로그인이 풀리면 그 자리에 로그인 화면이 뜨고, 다시 로그인하면 보던 화면이 열린다.
  if (res.status === 401) await supabase.auth.signOut({ scope: "local" });
  const detail = await res.json().then(
    (json) => json.detail,
    () => null,
  );
  throw new ApiError(res.status, messageOf(detail));
}

function messageOf(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) return "서버에 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.";
  // 입력 검증 오류. 우리가 쓴 한국어 이유는 "Value error, " 뒤에 있고, 나머지는 영어라 보여 주지 않는다.
  const [, reason] = String(detail[0]?.msg).split("Value error, ");
  return reason ?? "입력한 내용을 확인해 주세요.";
}
