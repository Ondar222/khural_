import React from "react";
import { App, Button, Input } from "antd";
import AdminShell from "./AdminShell.jsx";
import AdminDashboard from "./AdminDashboard.jsx";
import { useAdminData } from "../../hooks/useAdminData.js";
import { useBroadcastLinks } from "../../hooks/useBroadcastLinks.js";
import { AboutApi, MenuApi, PhotoAlbumApi } from "../../api/client.js";
import { countAdminPageRows } from "../../utils/adminPagesCatalog.js";
import {
  readPortalsOverrides,
  mergePortalsWithOverrides,
  PORTALS_OVERRIDES_EVENT_NAME,
  PORTALS_OVERRIDES_STORAGE_KEY,
} from "../../utils/portalsOverrides.js";
import { DEFAULT_PORTALS } from "./AdminPortalsPage.jsx";
import { useI18n } from "../../context/I18nContext.jsx";
import { useData } from "../../context/DataContext.jsx";

export default function AdminDashboardPage() {
  const adminData = useAdminData();
  const { t } = useI18n();
  const { factions, loading: dataLoading } = useData();
  const { items: broadcasts, loading: broadcastsLoading, reload: reloadBroadcasts } =
    useBroadcastLinks();
  const { message } = App.useApp();
  const [adminPagesCount, setAdminPagesCount] = React.useState(null);
  const [adminPagesLoading, setAdminPagesLoading] = React.useState(true);
  const [portalsCount, setPortalsCount] = React.useState(null);
  const [photoAlbumsCount, setPhotoAlbumsCount] = React.useState(null);
  const [photoAlbumsLoading, setPhotoAlbumsLoading] = React.useState(true);
  const [menuItemsCount, setMenuItemsCount] = React.useState(null);
  const [menuItemsLoading, setMenuItemsLoading] = React.useState(true);

  const reloadPortalsCount = React.useCallback(() => {
    try {
      const overrides = readPortalsOverrides();
      setPortalsCount(mergePortalsWithOverrides(DEFAULT_PORTALS, overrides).length);
    } catch {
      setPortalsCount(null);
    }
  }, []);

  React.useEffect(() => {
    reloadPortalsCount();
    const onStorage = (e) => {
      if (!e || e.key === PORTALS_OVERRIDES_STORAGE_KEY) reloadPortalsCount();
    };
    window.addEventListener(PORTALS_OVERRIDES_EVENT_NAME, reloadPortalsCount);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PORTALS_OVERRIDES_EVENT_NAME, reloadPortalsCount);
      window.removeEventListener("storage", onStorage);
    };
  }, [reloadPortalsCount]);

  const reloadAdminPagesCount = React.useCallback(async () => {
    setAdminPagesLoading(true);
    try {
      const pages = adminData.isAuthenticated
        ? await AboutApi.listAdminPages()
        : await AboutApi.listPages();
      setAdminPagesCount(countAdminPageRows(pages));
    } catch (error) {
      setAdminPagesCount(null);
      message.error(
        `${t("adminDashboardPagesCountError")}: ${error?.message || "ошибка API"}`
      );
    } finally {
      setAdminPagesLoading(false);
    }
  }, [adminData.isAuthenticated, message, t]);

  const reloadPhotoAlbumsCount = React.useCallback(async () => {
    setPhotoAlbumsLoading(true);
    try {
      const albums = await PhotoAlbumApi.list({ publishedOnly: false });
      setPhotoAlbumsCount(Array.isArray(albums) ? albums.length : 0);
    } catch {
      setPhotoAlbumsCount(null);
    } finally {
      setPhotoAlbumsLoading(false);
    }
  }, []);

  const reloadMenuItemsCount = React.useCallback(async () => {
    setMenuItemsLoading(true);
    try {
      const [headerMenu, footerMenu] = await Promise.all([
        MenuApi.list({ area: "header", includeHidden: true, tree: false }),
        MenuApi.list({ area: "footer", includeHidden: true, tree: false }),
      ]);
      const headerItems = Array.isArray(headerMenu?.items) ? headerMenu.items : Array.isArray(headerMenu) ? headerMenu : [];
      const footerItems = Array.isArray(footerMenu?.items) ? footerMenu.items : Array.isArray(footerMenu) ? footerMenu : [];
      setMenuItemsCount(headerItems.length + footerItems.length);
    } catch {
      setMenuItemsCount(null);
    } finally {
      setMenuItemsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    reloadAdminPagesCount();
    reloadPhotoAlbumsCount();
    reloadMenuItemsCount();
  }, [reloadAdminPagesCount, reloadPhotoAlbumsCount, reloadMenuItemsCount]);

  const loginCard = !adminData.isAuthenticated ? (
    <div className="admin-card" style={{ marginBottom: 16 }}>
      <div style={{ display: "grid", gap: 10, maxWidth: 520 }}>
        <div style={{ fontWeight: 900, fontSize: 16 }}>{t("adminLoginTitle")}</div>
        <div style={{ opacity: 0.8, fontSize: 13, lineHeight: 1.45 }}>
          {t("adminLoginHint")}
        </div>
        <Input
          placeholder={t("adminEmailPlaceholder")}
          value={adminData.email}
          onChange={(e) => adminData.setEmail(e.target.value)}
        />
        <Input.Password
          placeholder={t("adminPasswordPlaceholder")}
          value={adminData.password}
          onChange={(e) => adminData.setPassword(e.target.value)}
        />
        <Button type="primary" loading={adminData.loginBusy} onClick={adminData.handleLogin}>
          {t("adminLoginBtn")}
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <AdminShell
      activeKey="dashboard"
      title={t("adminNavDashboard")}
      subtitle={`${t("adminApiLabel")}: ${adminData.apiBase || "—"}${adminData.canWrite ? t("adminWriteAllowed") : t("adminViewOnly")}`}
      user={adminData.user}
      themeMode={adminData.themeMode}
      onToggleTheme={adminData.toggleTheme}
      onLogout={adminData.handleLogout}
    >
      {loginCard}
      <AdminDashboard
        stats={adminData.stats}
        statsReady={adminData.statsReady}
        onReload={async () => {
          await Promise.all([
            adminData.reload(),
            reloadBroadcasts(),
            reloadAdminPagesCount(),
            reloadPhotoAlbumsCount(),
            reloadMenuItemsCount(),
            Promise.resolve().then(reloadPortalsCount),
          ]);
        }}
        adminPagesCount={adminPagesCount}
        adminPagesLoading={adminPagesLoading}
        broadcastsCount={broadcasts.length}
        broadcastsLoading={broadcastsLoading}
        portalsCount={portalsCount}
        factionsCount={
          dataLoading.deputies || dataLoading.structure
            ? null
            : Array.isArray(factions)
              ? factions.length
              : 0
        }
        photoAlbumsCount={photoAlbumsCount}
        photoAlbumsLoading={photoAlbumsLoading}
        menuItemsCount={menuItemsCount}
        menuItemsLoading={menuItemsLoading}
        onReloadSuccess={() => message.success(t("adminDashboardRefreshDone"))}
      />
    </AdminShell>
  );
}
