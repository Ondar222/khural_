export const ADMIN_ROLE_FULL = "admin";
export const ADMIN_ROLE_NEWS = "news_editor";

const FULL_ROLE_ALIASES = new Set([
  "admin",
  "administrator",
  "админ",
  "администратор",
  "superadmin",
  "суперадмин",
  "root",
  "content_manager",
  "contentmanager",
  "full",
  "fullaccess",
]);

const NEWS_ROLE_ALIASES = new Set([
  "news_editor",
  "newseditor",
  "news",
  "редакторновостей",
  "новости",
  "editor_news",
]);

function normalizeRoleToken(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function normalizeAdminRole(userOrRole) {
  let rawRole =
    userOrRole && typeof userOrRole === "object"
      ? (userOrRole.role ?? userOrRole.role_id ?? userOrRole.roleId ?? "")
      : userOrRole;
  // API может вернуть роль как объект { id, name } — берём имя
  if (rawRole && typeof rawRole === "object") {
    rawRole = rawRole.name ?? rawRole.code ?? rawRole.slug ?? "";
  }
  const role = normalizeRoleToken(rawRole);

  if (NEWS_ROLE_ALIASES.has(role)) return ADMIN_ROLE_NEWS;
  if (FULL_ROLE_ALIASES.has(role)) return ADMIN_ROLE_FULL;

  if (userOrRole && typeof userOrRole === "object") {
    if (
      userOrRole.admin ||
      userOrRole.isAdmin ||
      userOrRole.admin_access ||
      userOrRole.role?.admin_access
    ) {
      return ADMIN_ROLE_FULL;
    }
  }
  return role || "";
}

export function hasAdminAccess(user) {
  const role = normalizeAdminRole(user);
  return role === ADMIN_ROLE_FULL || role === ADMIN_ROLE_NEWS;
}

export function canAccessAdminPath(user, path) {
  const role = normalizeAdminRole(user);
  if (role === ADMIN_ROLE_FULL) return true;
  if (role !== ADMIN_ROLE_NEWS) return false;

  const clean = String(path || "/").split("?")[0].split("#")[0] || "/";
  if (clean === "/admin/news" || clean.startsWith("/admin/news/")) return true;
  if (clean === "/admin/profile") return true;
  // Редактору новостей даём доступ к дашборду, но он покажет только новости.
  if (clean === "/admin") return true;
  return false;
}

export function defaultAdminPathForUser(user) {
  const role = normalizeAdminRole(user);
  if (role === ADMIN_ROLE_NEWS) return "/admin/news";
  if (role === ADMIN_ROLE_FULL) return "/admin";
  return "/cabinet/account";
}

export function adminRoleLabel(role) {
  const normalized = normalizeAdminRole(role);
  if (normalized === ADMIN_ROLE_FULL) return "Полный доступ";
  if (normalized === ADMIN_ROLE_NEWS) return "Только новости";
  return String(role || "Без роли");
}
