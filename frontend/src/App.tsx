import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from "react-router";
import { api, type Schemas } from "./api/client";
import { useSession } from "./auth";
import AccountMenu from "./components/AccountMenu";
import CardEdit from "./pages/CardEdit";
import CardNew from "./pages/CardNew";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import Settings, { LANGUAGES, useSaveSettings } from "./pages/Settings";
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
    // 불러오지 못해도 다른 계정으로 바꿀 수 있게 회원 정보와 로그아웃은 보여 준다.
    return (
      <div className="mx-auto max-w-[820px]">
        <header className="band flex px-3 py-1.5 sm:px-5">
          <AccountMenu user={session.user} />
        </header>
        {settings.isFetching || !settings.error ? (
          <p className="p-5">불러오는 중…</p>
        ) : (
          <div className="flex flex-col items-start gap-3 p-5">
            <p role="alert">{settings.error.message}</p>
            <button type="button" className="btn" onClick={() => settings.refetch()}>
              다시 불러오기
            </button>
          </div>
        )}
      </div>
    );
  }
  if (!settings.data.language_code && pathname !== "/settings") {
    return <Navigate to="/settings" replace />;
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[820px] flex-col">
      <header className="sm:band sm:flex sm:items-center sm:justify-between sm:px-5">
        <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-line bg-sheet pb-[env(safe-area-inset-bottom)] sm:static sm:flex sm:gap-7 sm:border-0 sm:bg-transparent">
          {MENU.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className="flex min-h-14 items-center justify-center text-sm text-muted aria-[current=page]:font-bold aria-[current=page]:text-accent sm:text-[15px] sm:text-on-accent-muted sm:aria-[current=page]:text-on-accent sm:aria-[current=page]:shadow-[inset_0_-3px_var(--color-mist)]"
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="max-sm:band flex items-start gap-x-2 py-1.5 max-sm:px-3">
          <LanguageSwitch current={settings.data.language_code} />
          <AccountMenu user={session.user} />
        </div>
      </header>
      {/* 언어를 바꾸면 풀던 카드나 쓰던 카드가 다른 언어에 섞이지 않게 화면을 새로 연다. */}
      <main
        key={pathname === "/settings" ? pathname : settings.data.language_code}
        className="flex-1 p-5 pb-24 sm:pb-5"
      >
        <Outlet />
      </main>
    </div>
  );
}

/** 숨기지 않은 단어장을 고르는 드롭박스. 장수는 그 언어로 오늘 볼 카드 수다. */
function LanguageSwitch({ current }: { current: Schemas["SettingsOut"]["language_code"] }) {
  const { pathname } = useLocation();
  // 카드를 만들거나 복습하고 나오면 수가 바뀌므로 화면을 옮길 때마다 새로 센다.
  const courses = useQuery({
    queryKey: ["courses", pathname],
    queryFn: () => api<Schemas["CourseToday"][]>("/courses"),
    placeholderData: keepPreviousData,
  });
  const save = useSaveSettings();

  const shown = courses.data?.filter((course) => !course.hidden);
  if (!shown?.length) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
      {save.isError && (
        <p role="alert" className="w-full text-center text-sm sm:w-auto">
          {save.error.message}
        </p>
      )}
      <select
        aria-label="단어장 전환"
        className="min-h-11 w-full min-w-0 cursor-pointer rounded-lg border border-jade bg-accent px-2 text-[15px] tabular-nums text-on-accent sm:w-auto"
        value={current ?? ""}
        disabled={save.isPending}
        onChange={(e) => save.mutate({ language_code: e.target.value })}
      >
        {shown.map(({ language_code, today_count }) => (
          <option key={language_code} value={language_code}>
            {LANGUAGES[language_code]}
            {today_count > 0 && ` · ${today_count}장`}
          </option>
        ))}
      </select>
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
