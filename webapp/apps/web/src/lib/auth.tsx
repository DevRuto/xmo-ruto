import type { UserDto } from "@xmo/shared";
import { LogIn, Play, RefreshCw, UserPlus } from "lucide-react";
import {
  createContext,
  type FormEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Button, Field, Input, Spinner } from "../components/ui";
import { api, setUnauthorizedHandler } from "./api";
import { errorMessage } from "./format";

interface AuthContextValue {
  user: UserDto;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

type AuthMode = "loading" | "setup" | "login" | "error";

function BrandMark() {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#ffb35c] to-[#ff8a3c] text-[#1a1208] shadow-[0_8px_24px_-10px_rgba(255,159,67,0.85)]">
        <Play className="ml-0.5 h-5 w-5 fill-current" />
      </span>
      <div>
        <div className="font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-indigo-300">
          XMO-RUTO / LOCKED
        </div>
        <div className="text-xs text-zinc-500">replay deck</div>
      </div>
    </div>
  );
}

function AuthScreen({
  mode,
  initialError,
  onSubmit,
  onRetry,
}: {
  mode: "setup" | "login" | "error";
  initialError?: string | null;
  onSubmit?: (username: string, password: string) => Promise<void>;
  onRetry?: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!onSubmit || busy) return;
    if (!username.trim() || !password) {
      setError("Enter a username and password.");
      return;
    }
    if (mode === "setup" && password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(username.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  if (mode === "error") {
    return (
      <div className="flex h-full items-center justify-center overflow-y-auto p-6">
        <div className="card w-full max-w-sm space-y-4 p-6">
          <BrandMark />
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] text-[#f4efe6]">
              Can&apos;t reach the server.
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              {error ?? "The server did not answer the auth check."}
            </p>
          </div>
          <Button variant="primary" className="w-full" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        </div>
      </div>
    );
  }

  const isSetup = mode === "setup";
  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-6">
      <div className="w-full max-w-sm">
        <BrandMark />
        <h1 className="mt-8 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.035em] text-[#f4efe6]">
          {isSetup ? "Claim your deck." : "Welcome back."}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          {isSetup
            ? "Create the owner account for this xmo-ruto server. It is the only login the web UI needs; add API keys in Settings for scripts and the Android app."
            : "This xmo-ruto server is locked. Sign in with your account, or use an API key from Settings."}
        </p>

        <form onSubmit={(event) => void submit(event)} className="card mt-6 space-y-4 p-5">
          <Field label="Username">
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              autoFocus
              spellCheck={false}
              placeholder="admin"
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isSetup ? "new-password" : "current-password"}
              placeholder="••••••••"
            />
          </Field>
          {isSetup && (
            <Field label="Confirm password">
              <Input
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                placeholder="••••••••"
              />
            </Field>
          )}
          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}
          <Button type="submit" variant="primary" className="h-10 w-full" disabled={busy}>
            {busy ? (
              <Spinner />
            ) : isSetup ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {busy ? "Checking…" : isSetup ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="mt-4 text-[11px] leading-relaxed text-zinc-500">
          {isSetup ? (
            "The server seed account is admin / ruto when it starts with an empty database."
          ) : (
            <>
              Default account: <code className="font-mono text-zinc-400">admin</code> /{" "}
              <code className="font-mono text-zinc-400">ruto</code> until you change it in Settings
              → Account.
            </>
          )}{" "}
          For scripts, create an API key in Settings and send{" "}
          <code className="font-mono text-zinc-400">Authorization: Bearer &lt;key&gt;</code>.
        </p>
      </div>
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AuthMode>("loading");
  const [user, setUser] = useState<UserDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const status = await api.authStatus();
      if (status.setupRequired) {
        setUser(null);
        setMode("setup");
        setLoadError(null);
      } else if (status.authenticated && status.user) {
        setUser(status.user);
        setMode("login");
        setLoadError(null);
      } else {
        setUser(null);
        setMode("login");
        setLoadError(null);
      }
    } catch (err) {
      setLoadError(errorMessage(err));
      setMode("error");
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setMode("login");
    });
    void refresh();
    return () => setUnauthorizedHandler(null);
  }, [refresh]);

  const handleLogin = useCallback(async (username: string, password: string) => {
    const result = await api.login(username, password);
    setUser(result.user);
    setMode("login");
  }, []);

  const handleSetup = useCallback(async (username: string, password: string) => {
    const result = await api.setup(username, password);
    setUser(result.user);
    setMode("login");
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore network failures while signing out
    }
    setUser(null);
    setMode("login");
  }, []);

  if (mode === "loading") {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="h-6 w-6 text-indigo-400" />
      </div>
    );
  }

  if (mode === "error") {
    return <AuthScreen mode="error" initialError={loadError} onRetry={() => void refresh()} />;
  }

  if (!user) {
    return (
      <AuthScreen
        mode={mode === "setup" ? "setup" : "login"}
        onSubmit={mode === "setup" ? handleSetup : handleLogin}
      />
    );
  }

  return <AuthContext.Provider value={{ user, logout, refresh }}>{children}</AuthContext.Provider>;
}
