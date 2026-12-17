import React from "react";
import { App, Spin } from "antd";
import { useAuth } from "../context/AuthContext.jsx";
import { useHashRoute } from "../Router.jsx";

function safeNextPath(next) {
  const n = String(next || "");
  if (!n.startsWith("/")) return "/";
  if (n.startsWith("//")) return "/";
  return n;
}

import { canAccessAdminPath, defaultAdminPathForUser, hasAdminAccess } from "../utils/adminAccess.js";

function isAdminUser(u) {
  return hasAdminAccess(u);
}

export default function RequireAdmin({ children, allowRoles }) {
  const { message } = App.useApp();
  const { isAuthenticated, user, authLoading } = useAuth();
  const { navigate } = useHashRoute();
  const warnedRef = React.useRef(false);

  React.useEffect(() => {
    // Профиль ещё загружается после F5 — не принимаем решение по роли,
    // иначе админ попадает в /cabinet/account до окончания hydrating.
    if (authLoading) return;

    if (!isAuthenticated) {
      const hash = typeof window !== "undefined" ? String(window.location.hash || "") : "";
      const currentRoute =
        typeof window !== "undefined"
          ? hash.startsWith("#/")
            ? hash.slice(1)
            : window.location.pathname + window.location.search + hash
          : "/";
      const base = currentRoute.split("?")[0] || "/";
      navigate(`/login?next=${encodeURIComponent(safeNextPath(base))}`);
      return;
    }

    const hash = typeof window !== "undefined" ? String(window.location.hash || "") : "";
    const currentRoute =
      typeof window !== "undefined"
        ? hash.startsWith("#/")
          ? hash.slice(1)
          : window.location.pathname + window.location.search + hash
        : "/";
    const base = (currentRoute.split("?")[0] || "/").replace(/\/$/, "") || "/";

    if (!isAdminUser(user)) {
      if (!warnedRef.current) {
        warnedRef.current = true;
        message.warning("Доступ в админ-панель разрешён только администратору.");
      }
      navigate("/cabinet/account");
      return;
    }

    // Ограничение по ролям/разделам (например, редактор только новостей).
    const allowedByRole = Array.isArray(allowRoles) && allowRoles.length > 0
      ? allowRoles.includes(String(user?.role || "").trim().toLowerCase()) || allowRoles.includes((user?.admin ? "admin" : ""))
      : canAccessAdminPath(user, base);
    if (!allowedByRole) {
      if (!warnedRef.current) {
        warnedRef.current = true;
        message.warning("У вашей роли нет доступа к этому разделу.");
      }
      navigate(defaultAdminPathForUser(user));
    }
  }, [isAuthenticated, user, authLoading, navigate, message, allowRoles]);

  if (authLoading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 240 }}>
        <Spin size="large" />
      </div>
    );
  }
  if (!isAuthenticated) return null;
  if (!isAdminUser(user)) return null;
  // render-time guard too
  if (typeof window !== "undefined") {
    const hash = String(window.location.hash || "");
    const currentRoute = hash.startsWith("#/") ? hash.slice(1) : window.location.pathname;
    const base = (currentRoute.split("?")[0] || "/").replace(/\/$/, "") || "/";
    const allowedByRole = Array.isArray(allowRoles) && allowRoles.length > 0
      ? allowRoles.includes(String(user?.role || "").trim().toLowerCase())
      : canAccessAdminPath(user, base);
    if (!allowedByRole) return null;
  }
  return <>{children}</>;
}
