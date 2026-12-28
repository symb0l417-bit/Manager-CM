import { useEffect, useRef, useState } from "react";
import { useStudio } from "@/lib/store";
import { getServerUrl } from "@/lib/remote";
import { Button, fieldClass, Mark } from "@/components/ui";

export function LoginScreen() {
  const loginWithName = useStudio((state) => state.loginWithName);
  const [api, setApi] = useState(getServerUrl());
  const [loginName, setLoginName] = useState(() => localStorage.getItem("cm-login") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (localStorage.getItem("cm-login")) passwordRef.current?.focus();
  }, []);

  async function submit() {
    if (!api.trim()) {
      setError("Нужен адрес сервера");
      return;
    }
    setBusy(true);
    const ok = await loginWithName(loginName, password, api);
    setBusy(false);
    if (!ok) setError("Сервер не пустил. Проверьте адрес, логин и пароль");
  }

  return (
    <main className="min-h-dvh bg-bg text-ink">
      <div className="grid min-h-dvh lg:grid-cols-2">
        <section className="relative hidden lg:block">
          <img
            src="/covers/login.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="photo-scrim absolute inset-0" />
          <div className="relative flex h-full flex-col justify-between p-10 text-paper">
            <div className="flex items-center gap-3">
              <Mark />
              <span className="text-lg font-semibold">Менеджер ЦМ</span>
            </div>
            <div>
              <p className="text-sm">Студийный стол</p>
              <h1 className="mt-2 max-w-md text-4xl font-semibold text-balance">
                Папки, версии и обложки в одном месте.
              </h1>
            </div>
          </div>
        </section>
        <section className="flex items-center px-5 py-10 sm:px-10">
          <form
            className="mx-auto w-full max-w-md"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="flex items-center gap-3 lg:hidden">
              <Mark />
              <h1 className="text-2xl font-semibold">Менеджер ЦМ</h1>
            </div>
            <h2 className="mt-6 text-2xl font-semibold">Войти</h2>
            <p className="mt-1 text-sm text-muted">Без сервера программа не открывается. Все проекты и хранилища берутся с него.</p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-sm font-medium">API</span>
              <input
                className={fieldClass}
                value={api}
                placeholder="http://192.168.1.10:8787"
                autoComplete="url"
                onChange={(event) => {
                  setApi(event.target.value);
                  setError("");
                }}
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-medium">Логин</span>
              <input
                className={fieldClass}
                value={loginName}
                autoComplete="username"
                onChange={(event) => {
                  setLoginName(event.target.value);
                  setError("");
                }}
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-medium">Пароль</span>
              <input
                className={fieldClass}
                type="password"
                ref={passwordRef}
                value={password}
                autoComplete="current-password"
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
              />
            </label>
            {error && <p className="mt-2 text-sm text-danger">{error}</p>}
            <Button type="submit" className="mt-5 w-full" disabled={busy}>
              {busy ? "Вхожу…" : "Войти"}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}
