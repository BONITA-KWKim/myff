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

/** /api를 부른다. body에는 JSON으로 보낼 객체나 FormData(파일)를 넣는다. */
export async function api<T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: object } = {},
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      ...(body && !isForm && { "Content-Type": "application/json" }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  if (res.ok) return res.json();

  // 로그인이 풀리면 그 자리에 로그인 화면이 뜨고, 다시 로그인하면 보던 화면이 열린다.
  if (res.status === 401) await supabase.auth.signOut({ scope: "local" });
  const detail = await res.json().then(
    (json) => json.detail,
    () => null,
  );
  const message = Array.isArray(detail) ? detail[0]?.msg : detail;
  throw new ApiError(res.status, message ?? "서버에 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.");
}
