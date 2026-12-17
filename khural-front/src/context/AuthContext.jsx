import { env } from "@/src/env.js";
import React from "react";
import {
  AuthApi,
  setAuthToken,
  getAuthToken,
  setRefreshToken,
  getRefreshToken,
  refreshAccessToken,
} from "../api/client.js";

const AuthContext = React.createContext({
  user: null,
  token: "",
  refreshToken: "",
  isAuthenticated: false,
  register: async () => {},
  login: async () => {},
  logout: () => {},
});

export function useAuth() {
  return React.useContext(AuthContext);
}

function toRoleString(role) {
  if (!role) return "";
  if (typeof role === "string" || typeof role === "number") return String(role);
  if (typeof role === "object") {
    return String(role?.name || role?.id || role?.role || "");
  }
  return String(role);
}

function normalizeRoleToken(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function normalizeUser(u) {
  if (!u || typeof u !== "object") return null;
  // Поддержка полей из Swagger API: surname, name, phone, email, password, role
  const firstName = u.name || u.firstName || u.firstname || "";
  const lastName = u.surname || u.lastName || u.lastname || "";
  const roleStr =
    toRoleString(u?.role) ||
    toRoleString(u?.role_id) ||
    toRoleString(u?.roleId) ||
    "user";
  const normalizedRole = normalizeRoleToken(roleStr);
  const newsEditor = ["news_editor", "newseditor", "news", "editor_news"].includes(normalizedRole);
  const adminAccess =
    newsEditor ||
    Boolean(u?.admin) ||
    Boolean(u?.isAdmin) ||
    Boolean(u?.admin_access) ||
    Boolean(u?.role?.admin_access) ||
    ["admin", "administrator", "админ", "администратор", "superadmin", "суперадмин", "root", "content_manager", "contentmanager", "full", "fullaccess"].includes(normalizedRole);
  
  // Формируем полное имя из surname и name; если имя и фамилия совпадают — показываем один раз
  const last = String(lastName).trim();
  const first = String(firstName).trim();
  const combined =
    last && first && last.toLowerCase() === first.toLowerCase()
      ? first
      : [lastName, firstName].filter(Boolean).join(" ").trim();
  const fullName = combined || u?.name || u?.email || "";
  
  return {
    ...u,
    surname: u.surname || u.lastName || u.lastname || "",
    name: fullName, // Полное имя для отображения (surname + name)
    firstName: firstName, // Имя отдельно
    phone: u.phone || "",
    email: u.email || "",
    role: roleStr,
    admin: adminAccess,
  };
}

const STORED_USER_KEY = "auth_user";

function getStoredUser() {
  try {
    const raw = sessionStorage.getItem(STORED_USER_KEY);
    return raw ? normalizeUser(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function isInAdminArea() {
  try {
    if (typeof window === "undefined") return false;
    const hash = String(window.location?.hash || "");
    // hash-router: #/admin...
    return hash.includes("/admin");
  } catch {
    return false;
  }
}

function friendlyAuthError(e, fallback) {
  let errorMessage = e?.message || fallback;
  if (e?.status === 405) {
    errorMessage = "Ошибка подключения к серверу. Пожалуйста, обратитесь к администратору.";
  } else if (e?.status === 0 || e?.networkError) {
    errorMessage = "Не удалось подключиться к серверу. Проверьте подключение к интернету.";
  } else if (e?.status === 401) {
    errorMessage = "Неверный email или пароль.";
  } else if (e?.status === 409) {
    errorMessage = "Пользователь с таким email уже существует.";
  } else if (
    typeof errorMessage === "string" &&
    (errorMessage.includes("VITE_API_BASE_URL") || errorMessage.includes("API base URL"))
  ) {
    errorMessage = "Ошибка конфигурации сервера. Пожалуйста, обратитесь к администратору.";
  }
  return errorMessage || fallback;
}

/** JWT с истёкшим exp не восстанавливаем: иначе первый же запрос даёт 401. */
function isTokenFresh(token) {
  const raw = String(token || "");
  const parts = raw.split(".");
  if (parts.length !== 3) return true; // не JWT (dev/session-*): доверяем как есть
  try {
    const json = atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"));
    const payload = JSON.parse(json);
    if (!payload?.exp) return true;
    // 30 секунд запаса, чтобы не отправить уже протухающий токен.
    return payload.exp * 1000 > Date.now() + 30_000;
  } catch {
    return true;
  }
}

export default function AuthProvider({ children }) {
  // Сессию восстанавливаем после гидратации, а не в инициализаторе:
  // localStorage недоступен на сервере, иначе SSR/клиент расходятся.
  const [token, setToken] = React.useState("");
  const [refreshToken, setRefresh] = React.useState("");
  const [user, setUser] = React.useState(null);
  // Пока сессия не восстановлена, RequireAdmin/RequireAuth ничего не решают.
  const [authLoading, setAuthLoading] = React.useState(true);
  const [sessionReady, setSessionReady] = React.useState(false);
  const isAuthenticated = Boolean(token);

  React.useEffect(() => {
    let storedToken = getAuthToken();
    if (storedToken && !isTokenFresh(storedToken)) {
      // Просроченная сессия: чистим, чтобы не ловить 401 на каждом запросе.
      setAuthToken("");
      setRefreshToken("");
      storedToken = "";
    }
    if (storedToken) {
      setToken(storedToken);
      setRefresh(getRefreshToken());
      setUser(getStoredUser());
    }
    setSessionReady(true);
    if (!storedToken) setAuthLoading(false);
  }, []);

  React.useEffect(() => {
    try {
      if (user) sessionStorage.setItem(STORED_USER_KEY, JSON.stringify(user));
      else sessionStorage.removeItem(STORED_USER_KEY);
    } catch {
      // sessionStorage может быть недоступен — просто не сохраняем профиль.
    }
  }, [user]);

  // Отслеживание активности пользователя для keep-alive
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    
    const updateLastActivity = () => {
      sessionStorage.setItem("user_last_activity", String(Date.now()));
    };
    
    // Устанавливаем начальное значение
    updateLastActivity();
    
    // Отслеживаем события активности
    const events = ["mousedown", "mousemove", "keypress", "scroll", "touchstart", "click"];
    events.forEach(event => {
      window.addEventListener(event, updateLastActivity, { passive: true, capture: true });
    });
    
    return () => {
      events.forEach(event => {
        window.removeEventListener(event, updateLastActivity, { capture: true });
      });
    };
  }, []);

  const applySessionFromResponse = React.useCallback((payload) => {
    const p = payload?.data ? payload.data : payload;
    const newToken = p?.access_token || p?.accessToken || p?.token || p?.jwt || "";
    const newRefresh = p?.refresh_token || p?.refreshToken || "";
    const maybeUser = p?.user || p?.profile || null;
  
    if (!newToken) return false; // <-- ВАЖНО: без токена НЕ логиним
  
    setToken(newToken);
    setAuthToken(newToken);
    setRefresh(newRefresh);
    setRefreshToken(newRefresh);
    setAuthLoading(false);
    if (maybeUser) setUser(normalizeUser(maybeUser));
    return true;
  }, []);

  const setFakeDevSession = React.useCallback(
    (profile = {}) => {
      // Dev-only offline admin fallback to unblock UI when backend is unavailable.
      if (!env.DEV) return false;
      const fakeToken = "dev-fake-token";
      setToken(fakeToken);
      setAuthToken(fakeToken);
      setRefresh("");
      setRefreshToken("");
      setAuthLoading(false);
      setUser(
        normalizeUser({
          id: "dev",
          email: profile.email || "dev@example.org",
          firstName: profile.firstName || "Dev",
          lastName: profile.lastName || "Admin",
          role: "admin",
        })
      );
      return true;
    },
    []
  );

  const saveAuth = React.useCallback((payload) => {
    const p = payload?.data ? payload.data : payload;
    const newToken = p?.access_token || p?.accessToken || p?.token || p?.accessToken || "";
    const newRefresh = p?.refresh_token || p?.refreshToken || "";
    setToken(newToken);
    setAuthToken(newToken);
    setRefresh(newRefresh);
    setRefreshToken(newRefresh);
    setAuthLoading(false);
  }, []);

  // Listen for token expiration events from apiFetch
  React.useEffect(() => {
    const handleTokenExpired = () => {
      setToken("");
      setAuthToken("");
      setRefresh("");
      setRefreshToken("");
      setUser(null);
      setAuthLoading(false);
    };
    
    if (typeof window !== "undefined") {
      window.addEventListener("auth:token-expired", handleTokenExpired);
      return () => {
        window.removeEventListener("auth:token-expired", handleTokenExpired);
      };
    }
  }, []);

  // Load current user profile when we have an access token
  React.useEffect(() => {
    if (!sessionReady) return;
    if (!token) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    // For locally generated dummy tokens, skip calling backend. The profile is
    // restored from sessionStorage (or recreated for the dev fallback), so the
    // admin role is known immediately after a reload.
    if (token === "dev-fake-token" || String(token).startsWith("session-")) {
      setUser((current) => {
        if (current) return current;
        if (token === "dev-fake-token" && env.DEV) {
          return normalizeUser({
            id: "dev",
            email: "dev@example.org",
            firstName: "Dev",
            lastName: "Admin",
            role: "admin",
          });
        }
        return null;
      });
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const me = await AuthApi.me();
        if (!cancelled) setUser(normalizeUser(me));
      } catch (e) {
        // Only hard-reset on auth errors; keep session for transient network errors.
        if (e?.status === 401 || e?.status === 403) {
          setToken("");
          setAuthToken("");
          setRefresh("");
          setRefreshToken("");
          setUser(null);
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, sessionReady]);

  // Keep-alive механизм: обновляем токен каждые 10 минут при активности пользователя
  React.useEffect(() => {
    if (!token || !refreshToken) return;
    
    // Интервал обновления токена (10 минут)
    const KEEP_ALIVE_INTERVAL = 10 * 60 * 1000;
    
    const keepAliveTimer = setInterval(async () => {
      // Проверяем активность пользователя (движение мыши, клики, скролл)
      const lastActivity = sessionStorage.getItem("user_last_activity");
      const now = Date.now();
      
      // Если пользователь был активен в последние 5 минут, обновляем токен
      if (lastActivity && (now - parseInt(lastActivity, 10)) < 5 * 60 * 1000) {
        try {
          const refreshed = await refreshAccessToken();
          if (refreshed) {
            const newToken = refreshed?.access_token || refreshed?.accessToken || refreshed?.token || "";
            const newRefresh = refreshed?.refresh_token || refreshed?.refreshToken || "";
            if (newToken) {
              setToken(newToken);
              setAuthToken(newToken);
              if (newRefresh) {
                setRefresh(newRefresh);
                setRefreshToken(newRefresh);
              }
            }
          }
        } catch (e) {
          // Тихо игнорируем ошибки обновления токена
          console.warn("Keep-alive token refresh failed:", e);
        }
      }
    }, KEEP_ALIVE_INTERVAL);

    return () => {
      clearInterval(keepAliveTimer);
    };
  }, [token, refreshToken]);

  const register = React.useCallback(async (form) => {
    try {
      const res = await AuthApi.register(form);
      // Some backends return tokens on registration; preserve session if so.
      if (res) {
        applySessionFromResponse(res);
        if (res?.user) setUser(normalizeUser(res.user));
        // If backend didn't return user, try to load it with the new token.
        if (!res?.user) {
          try {
            const me = await AuthApi.me();
            setUser(normalizeUser(me));
          } catch {
            // ignore
          }
        }
      }
      // Message notification is handled by the calling component to avoid context warnings
      return res;
    } catch (e) {
      const errorMessage = friendlyAuthError(e, "Ошибка регистрации");
      // Error notification is handled by the calling component to avoid context warnings
      if (e && typeof e === "object") e.message = errorMessage;
      throw e;
    }
  }, [applySessionFromResponse]);

  const login = React.useCallback(
    async ({ email, password }) => {
      let res;
      try {
        res = await AuthApi.loginWithPassword({ email, password });
      } catch (e) {
        // Dev-only fallback: allow working locally without backend when specific creds are used
        if (
          env.DEV &&
          String(email).toLowerCase() === "arslanondar2003@gmail.com" &&
          String(password) === "Tc7yf6rt!"
        ) {
          setFakeDevSession({
            email,
            firstName: "Арслан",
            lastName: "Одар",
          });
          return { token: "dev-fake-token" };
        }
        const errorMessage = friendlyAuthError(e, "Ошибка входа");
        // Error notification is handled by the calling component to avoid context warnings
        if (e && typeof e === "object") e.message = errorMessage;
        throw e;
      }

      applySessionFromResponse(res);
      const resUser = res?.user ? normalizeUser(res.user) : null;
      if (resUser) setUser(resUser);
      // Ensure we have a real user object (backend returns only credentials)
      let meUser = resUser;
      try {
        const me = await AuthApi.me();
        meUser = normalizeUser(me);
        setUser(meUser);
      } catch {
        // ignore; token may still be valid, user will be loaded by effect
      }
      // Success notification is handled by the calling component to avoid context warnings
      // Return user info for immediate role-based routing in UI
      return { ...(res || {}), user: meUser || resUser || null };
    },
    [applySessionFromResponse, setFakeDevSession]
  );

  const logout = React.useCallback(() => {
    saveAuth({});
    setUser(null);
    setAuthLoading(false);
  }, [saveAuth]);

  const value = React.useMemo(
    () => ({ user, token, refreshToken, isAuthenticated, authLoading, register, login, logout }),
    [user, token, refreshToken, isAuthenticated, authLoading, register, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
