import { type FormEvent, useState } from "react";
import { supabase } from "../auth";

export default function Login() {
  const [resetting, setResetting] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setBusy(true);
    setMessage("");
    const { error } = resetting
      ? await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}/reset-password`,
        })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error?.code === "invalid_credentials") setMessage("이메일이나 비밀번호가 맞지 않습니다.");
    else if (error) setMessage(`요청을 처리하지 못했습니다. (${error.message})`);
    else if (resetting) setMessage("비밀번호를 새로 정할 수 있는 링크를 메일로 보냈습니다.");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-5">
      <h1 className="text-2xl font-bold">{resetting ? "비밀번호 재설정" : "로그인"}</h1>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          이메일
          <input
            className="field"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {!resetting && (
          <label className="flex flex-col gap-1.5">
            비밀번호
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </label>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {resetting ? "재설정 링크 받기" : "로그인"}
        </button>
        <p role="status" className="min-h-6 text-sm text-muted">
          {message}
        </p>
      </form>
      <button
        className="cursor-pointer self-start text-sm underline"
        onClick={() => {
          setResetting(!resetting);
          setMessage("");
        }}
      >
        {resetting ? "로그인으로 돌아가기" : "비밀번호를 잊었어요"}
      </button>
    </main>
  );
}
