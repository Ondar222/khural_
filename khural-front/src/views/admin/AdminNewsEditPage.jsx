"use client";

import React from "react";
import { App, Button, Input } from "antd";
import { useParams } from "next/navigation";
import AdminShell from "./AdminShell.jsx";
import AdminNewsEdit from "./AdminNewsEdit.jsx";
import { useAdminData } from "../../hooks/useAdminData.js";

export default function AdminNewsEditPage() {
  const adminData = useAdminData();
  const params = useParams() || {};
  const { message } = App.useApp();

  const newsId = React.useMemo(() => {
    const raw = params.id;
    const value = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : "";
    const id = parseInt(String(value), 10);
    return !isNaN(id) ? id : null;
  }, [params.id]);

  const loginCard = !adminData.isAuthenticated ? (
    <div className="admin-card" style={{ marginBottom: 16 }}>
      <div style={{ display: "grid", gap: 10, maxWidth: 520 }}>
        <div style={{ fontWeight: 900, fontSize: 16 }}>Вход в админку</div>
        <div style={{ opacity: 0.8, fontSize: 13, lineHeight: 1.45 }}>
          Чтобы редактировать, добавлять и удалять записи, выполните вход.
        </div>
        <Input
          placeholder="Электронная почта"
          value={adminData.email}
          onChange={(e) => adminData.setEmail(e.target.value)}
        />
        <Input.Password
          placeholder="Пароль"
          value={adminData.password}
          onChange={(e) => adminData.setPassword(e.target.value)}
        />
        <Button type="primary" loading={adminData.loginBusy} onClick={adminData.handleLogin}>
          Войти
        </Button>
      </div>
    </div>
  ) : null;

  if (!newsId) {
    return (
      <AdminShell
        activeKey="news"
        title="Ошибка"
        subtitle=""
        user={adminData.user}
        themeMode={adminData.themeMode}
        onToggleTheme={adminData.toggleTheme}
        onLogout={adminData.handleLogout}
      >
        <div className="admin-card">Неверный ID новости</div>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      activeKey="news"
      title="Редактирование новости"
      subtitle={`API: ${adminData.apiBase || "—"} • ${adminData.canWrite ? "доступ на запись" : "только просмотр"}`}
      user={adminData.user}
      themeMode={adminData.themeMode}
      onToggleTheme={adminData.toggleTheme}
      onLogout={adminData.handleLogout}
    >
      {loginCard}
      <AdminNewsEdit newsId={newsId} onUpdate={adminData.updateNews} busy={adminData.busy} canWrite={adminData.canWrite} />
    </AdminShell>
  );
}


