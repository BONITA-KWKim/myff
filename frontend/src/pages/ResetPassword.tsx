import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { supabase, useSession } from "../auth";

/** 재설정 메일의 링크로 들어오는 화면. 링크를 열면 Supabase가 로그인 상태로 만들어 준다. */
export default function ResetPassword() {
  const session = useSession();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    const { error } = await supabase.auth.updateUser({ password });
    if (error) setMessage(`비밀번호를 바꾸지 못했습니다. (${error.message})`);
    else navigate("/", { replace: true });
  }

  if (session === undefined) return null;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-5">
      <h1 className="text-2xl font-bold">새 비밀번호</h1>
      {session ? (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            새 비밀번호(8자 이상)
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <button className="btn btn-primary">비밀번호 바꾸기</button>
          <p role="status" className="min-h-6 text-sm text-muted">
            {message}
          </p>
        </form>
      ) : (
        <p>
          링크가 만료되었습니다.{" "}
          <Link to="/" className="underline">
            로그인 화면
          </Link>
          에서 다시 요청해 주세요.
        </p>
      )}
    </main>
  );
}
