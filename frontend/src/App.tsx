import { useQuery } from "@tanstack/react-query";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router";
import { api, type Schemas } from "./api/client";
import { useSession } from "./auth";
import CardEdit from "./pages/CardEdit";
import CardNew from "./pages/CardNew";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Settings from "./pages/Settings";
import Today from "./pages/Today";
import Words from "./pages/Words";

const MENU = [
  ["/", "오늘"],
  ["/cards/new", "카드 만들기"],
  ["/words", "단어장"],
  ["/settings", "설정"],
] as const;

/** 로그인한 사람만 보는 화면의 틀. 메뉴는 휴대폰에서 아래, 컴퓨터에서 위에 둔다. */
function Layout() {
  const session = useSession();
  const { pathname } = useLocation();
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => api<Schemas["SettingsOut"]>("/settings"),
    enabled: !!session,
  });

  if (session === undefined) return null;
  if (session === null) return <Login />;
  // 이미 불러온 뒤에는 다시 부르기가 실패해도 보던 화면을 그대로 둔다.
  if (!settings.data) {
    if (settings.isFetching || !settings.error) return <p className="p-5">불러오는 중…</p>;
    return (
      <div className="flex flex-col items-start gap-3 p-5">
        <p role="alert">{settings.error.message}</p>
        <button type="button" className="btn" onClick={() => settings.refetch()}>
          다시 불러오기
        </button>
      </div>
    );
  }
  if (!settings.data.language_code && pathname !== "/settings") {
    return <Navigate to="/settings" replace />;
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <main className="flex-1 p-5 pb-24 sm:order-2 sm:pb-5">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-line bg-sheet pb-[env(safe-area-inset-bottom)] sm:static sm:order-1 sm:flex sm:gap-6 sm:border-t-0 sm:border-b sm:bg-transparent sm:px-5">
        {MENU.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end
            className="flex min-h-14 items-center justify-center text-sm text-muted aria-[current=page]:font-bold aria-[current=page]:text-accent"
          >
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<Layout />}>
        <Route index element={<Today />} />
        <Route path="cards/new" element={<CardNew />} />
        <Route path="cards/:id" element={<CardEdit />} />
        <Route path="words" element={<Words />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
