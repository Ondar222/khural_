import React from "react";
import { App, Button, Form, Input, Alert, Card, Space, Divider, Select } from "antd";
import AdminShell from "./AdminShell.jsx";
import { useAdminData } from "../../hooks/useAdminData.js";
import { SettingsApi, UsersApi } from "../../api/client.js";
import {
  ADMIN_ROLE_FULL,
  ADMIN_ROLE_NEWS,
  normalizeAdminRole,
  adminRoleLabel,
} from "../../utils/adminAccess.js";

export default function AdminSettingsPage() {
  const adminData = useAdminData();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [settings, setSettings] = React.useState(null);
  const [appealsEmailForm] = Form.useForm();

  // Управление доступами (роли)
  const [newUserForm] = Form.useForm();
  const [creatingUser, setCreatingUser] = React.useState(false);
  const [users, setUsers] = React.useState([]);
  const [usersLoading, setUsersLoading] = React.useState(false);
  const [userQuery, setUserQuery] = React.useState("");

  const loadUsers = React.useCallback(async () => {
    if (!adminData.isAuthenticated) return;
    setUsersLoading(true);
    try {
      const data = await UsersApi.find({ many: true });
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.users)
            ? data.users
            : [];
      setUsers(list);
    } catch (error) {
      console.error("Failed to load users:", error);
      message.error("Не удалось загрузить список пользователей");
    } finally {
      setUsersLoading(false);
    }
  }, [adminData.isAuthenticated, message]);

  React.useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const copyAccessHint = async (role) => {
    const hint =
      role === ADMIN_ROLE_FULL
        ? 'Роль "admin" — полный доступ ко всему контенту. Выдаётся при создании пользователя (POST /api/user, поле role).'
        : 'Роль "news_editor" — доступ только к разделу «Новости». Выдаётся при создании пользователя (POST /api/user, поле role).';
    try {
      await navigator.clipboard.writeText(hint);
      message.success("Подсказка скопирована");
    } catch {
      message.info(hint);
    }
  };

  const createAdminUser = async (values) => {
    if (!adminData.isAuthenticated) {
      message.warning("Сначала войдите в админку");
      return;
    }
    try {
      setCreatingUser(true);
      const payload = {};
      ["surname", "name", "email", "phone", "password", "role"].forEach((key) => {
        const v = values[key];
        if (v !== undefined && v !== null && String(v).trim() !== "") {
          payload[key] = String(v).trim();
        }
      });
      await UsersApi.create(payload);
      message.success(
        `Пользователь создан с ролью «${adminRoleLabel(payload.role)}»`
      );
      newUserForm.resetFields();
      loadUsers();
    } catch (error) {
      message.error(error?.message || "Не удалось создать пользователя");
    } finally {
      setCreatingUser(false);
    }
  };

  // Загружаем настройки
  React.useEffect(() => {
    const loadSettings = async () => {
      if (!adminData.isAuthenticated) return;
      
      setLoading(true);
      try {
        const data = await SettingsApi.getAll();
        setSettings(data);
        
        // Заполняем форму, если есть данные
        if (data && typeof data === "object") {
          const formValues = {};
          Object.keys(data).forEach((key) => {
            // Пропускаем специальные ключи
            if (key === "appeals-recipient-email") return;
            
            const value = data[key];
            // Сохраняем значение как есть (может быть строка, число, объект)
            formValues[key] = value;
          });
          form.setFieldsValue(formValues);
        }
      } catch (error) {
        console.error("Failed to load settings:", error);
        message.error("Не удалось загрузить настройки");
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, [adminData.isAuthenticated, form, message]);

  // Загружаем email для уведомлений о обращениях
  React.useEffect(() => {
    const loadAppealsEmail = async () => {
      if (!adminData.isAuthenticated) return;
      
      try {
        const data = await SettingsApi.getByKey("appeals-recipient-email").catch(() => null);
        if (data?.email) {
          appealsEmailForm.setFieldsValue({ email: data.email });
        }
      } catch (error) {
        // Игнорируем ошибку, если ключ не существует
      }
    };

    loadAppealsEmail();
  }, [adminData.isAuthenticated, appealsEmailForm]);

  const handleSave = async () => {
    if (!adminData.canWrite) {
      message.warning("Нет прав на запись");
      return;
    }

    try {
      const values = await form.validateFields();
      setSaving(true);

      // Преобразуем значения в формат для API
      const updateData = {};
      Object.keys(values).forEach((key) => {
        // Пропускаем пустые значения
        if (values[key] === undefined || values[key] === null || values[key] === "") return;
        
        const value = values[key];
        // Если значение - объект или массив, сериализуем в JSON
        if (value && typeof value === "object" && !(value instanceof Date) && !Array.isArray(value)) {
          updateData[key] = JSON.stringify(value);
        } else if (Array.isArray(value)) {
          updateData[key] = JSON.stringify(value);
        } else {
          updateData[key] = value;
        }
      });

      await SettingsApi.update(updateData);
      message.success("Настройки сохранены");
      
      // Перезагружаем настройки
      const updated = await SettingsApi.getAll();
      setSettings(updated);
    } catch (error) {
      if (error?.errorFields) return;
      message.error(error?.message || "Не удалось сохранить настройки");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAppealsEmail = async () => {
    if (!adminData.canWrite) {
      message.warning("Нет прав на запись");
      return;
    }

    try {
      const values = await appealsEmailForm.validateFields();
      setSaving(true);

      await SettingsApi.setAppealsRecipientEmail(values.email);
      message.success("Адрес электронной почты для уведомлений сохранён");
    } catch (error) {
      if (error?.errorFields) return;
      message.error(error?.message || "Не удалось сохранить адрес электронной почты");
    } finally {
      setSaving(false);
    }
  };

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

  return (
    <AdminShell
      activeKey="settings"
      title="Настройки"
      subtitle={`API: ${adminData.apiBase || "—"} • ${adminData.canWrite ? "доступ на запись" : "только просмотр"}`}
      user={adminData.user}
      themeMode={adminData.themeMode}
      onToggleTheme={adminData.toggleTheme}
      onLogout={adminData.handleLogout}
    >
      {loginCard}

      {loading ? (
        <div className="admin-card" style={{ padding: 40, textAlign: "center" }}>
          <div style={{ fontWeight: 900 }}>Загрузка настроек…</div>
        </div>
      ) : (
        <div className="admin-grid">
          <Card title="Общие настройки" className="admin-card">
            <Form layout="vertical" form={form}>
              {settings && typeof settings === "object" && Object.keys(settings).length > 0 ? (
                Object.keys(settings)
                  .filter((key) => key !== "appeals-recipient-email") // Пропускаем специальные ключи
                  .map((key) => {
                    const value = settings[key];
                    const isJsonString = typeof value === "string" && 
                      (value.trim().startsWith("{") || value.trim().startsWith("["));
                    const displayValue = isJsonString ? value : String(value || "");
                    
                    return (
                      <Form.Item
                        key={key}
                        label={<span style={{ fontFamily: "monospace", fontSize: 13 }}>{key}</span>}
                        name={key}
                        rules={[{ required: false }]}
                        help={isJsonString ? "JSON значение" : undefined}
                      >
                        {isJsonString ? (
                          <Input.TextArea
                            rows={6}
                            placeholder="JSON значение"
                            disabled={!adminData.canWrite || saving}
                            style={{ fontFamily: "monospace", fontSize: 12 }}
                          />
                        ) : (
                          <Input
                            placeholder="Значение"
                            disabled={!adminData.canWrite || saving}
                          />
                        )}
                      </Form.Item>
                    );
                  })
              ) : (
                <div style={{ color: "#6b7280", padding: 20, textAlign: "center" }}>
                  Настройки не найдены или пусты
                </div>
              )}
              
              <Form.Item>
                <Button
                  type="primary"
                  onClick={handleSave}
                  loading={saving}
                  disabled={!adminData.canWrite}
                >
                  Сохранить настройки
                </Button>
              </Form.Item>
            </Form>
          </Card>

          <Card title="Электронная почта для уведомлений о обращениях" className="admin-card">
            <Form layout="vertical" form={appealsEmailForm}>
              <Form.Item
                label="Электронная почта"
                name="email"
                rules={[
                  { required: false },
                  { type: "email", message: "Введите корректный адрес электронной почты" }
                ]}
                help="Электронная почта для получения уведомлений о новых обращениях"
              >
                <Input
                  type="email"
                  placeholder="например: имя@пример.рф"
                  disabled={!adminData.canWrite || saving}
                />
              </Form.Item>
              
              <Form.Item>
                <Button
                  type="primary"
                  onClick={handleSaveAppealsEmail}
                  loading={saving}
                  disabled={!adminData.canWrite}
                >
                  Сохранить email
                </Button>
              </Form.Item>
            </Form>
          </Card>
        </div>
      )}

      <div style={{ marginTop: 24 }}>
        <Card
          title="Доступы и роли"
          extra={
            <Space>
              <Button onClick={() => copyAccessHint(ADMIN_ROLE_NEWS)}>Подсказка: только новости</Button>
              <Button onClick={() => copyAccessHint(ADMIN_ROLE_FULL)}>Подсказка: полный доступ</Button>
            </Space>
          }
        >
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="Как это работает"
            description={
              <div>
                Доступ выдаётся через роль пользователя в API. В Swagger есть создание пользователя (<code>POST /api/user</code>) с полем <code>role</code> и поиск (<code>GET /api/user/find</code>).
                Отдельного метода изменения роли существующего пользователя в Swagger нет, поэтому роль надёжно задаётся при создании аккаунта (для существующего аккаунта — создайте новый с нужной ролью).
                <br />
                Рекомендуемые роли: <b>admin</b> — полный доступ ко всему контенту; <b>news_editor</b> — доступ только к разделу «Новости».
              </div>
            }
          />

          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 420px) minmax(0, 1fr)", gap: 16 }}>
            <Card size="small" title="Создать пользователя с ролью">
              <Form
                form={newUserForm}
                layout="vertical"
                onFinish={createAdminUser}
                initialValues={{ role: ADMIN_ROLE_NEWS }}
              >
                <Form.Item label="Фамилия" name="surname">
                  <Input placeholder="Иванов" />
                </Form.Item>
                <Form.Item label="Имя" name="name">
                  <Input placeholder="Иван" />
                </Form.Item>
                <Form.Item label="Email" name="email">
                  <Input placeholder="editor@example.com" />
                </Form.Item>
                <Form.Item label="Телефон" name="phone" rules={[{ required: true, message: "Укажите телефон (требование API)" }]}>
                  <Input placeholder="+79991234567" />
                </Form.Item>
                <Form.Item label="Пароль" name="password" rules={[{ required: true, message: "Введите пароль" }, { min: 6, message: "Минимум 6 символов" }]}>
                  <Input.Password placeholder="Минимум 6 символов" />
                </Form.Item>
                <Form.Item label="Роль" name="role" rules={[{ required: true, message: "Выберите роль" }]}>
                  <Select
                    options={[
                      { value: ADMIN_ROLE_FULL, label: "admin — полный доступ ко всему контенту" },
                      { value: ADMIN_ROLE_NEWS, label: "news_editor — только раздел «Новости»" },
                    ]}
                  />
                </Form.Item>
                <Space>
                  <Button type="primary" htmlType="submit" loading={creatingUser} disabled={!adminData.isAuthenticated}>
                    Создать пользователя
                  </Button>
                  <Button onClick={() => newUserForm.resetFields()}>Очистить</Button>
                </Space>
              </Form>
            </Card>

            <Card
              size="small"
              title="Пользователи (поиск через API)"
              extra={<Button onClick={loadUsers} loading={usersLoading}>Обновить</Button>}
            >
              <Space style={{ marginBottom: 12 }} wrap>
                <Input
                  placeholder="Поиск по имени / email / телефону / роли"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  style={{ width: 320 }}
                />
                <span style={{ color: "#6b7280", fontSize: 12 }}>
                  Источник: <code>GET /api/user/find?many=true</code>
                </span>
              </Space>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>
                      <th style={{ padding: "8px 6px" }}>ID</th>
                      <th style={{ padding: "8px 6px" }}>Имя</th>
                      <th style={{ padding: "8px 6px" }}>Email</th>
                      <th style={{ padding: "8px 6px" }}>Телефон</th>
                      <th style={{ padding: "8px 6px" }}>Роль</th>
                      <th style={{ padding: "8px 6px" }}>Доступ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(Array.isArray(users) ? users : [])
                      .filter((u) => {
                        const q = userQuery.trim().toLowerCase();
                        if (!q) return true;
                        const hay = [u?.id, u?.name, u?.surname, u?.email, u?.phone, u?.role]
                          .map((v) => String(v ?? "").toLowerCase())
                          .join(" ");
                        return hay.includes(q);
                      })
                      .slice(0, 100)
                      .map((u) => {
                        const role = normalizeAdminRole(u);
                        const key = String(u?.id ?? u?.email ?? u?.phone ?? JSON.stringify(u));
                        return (
                          <tr key={key} style={{ borderBottom: "1px solid #f1f5f9" }}>
                            <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }}>{String(u?.id ?? "—")}</td>
                            <td style={{ padding: "8px 6px" }}>{[u?.surname, u?.name].filter(Boolean).join(" ") || "—"}</td>
                            <td style={{ padding: "8px 6px" }}>{u?.email || "—"}</td>
                            <td style={{ padding: "8px 6px" }}>{u?.phone || "—"}</td>
                            <td style={{ padding: "8px 6px" }}><code>{String(u?.role ?? "—")}</code></td>
                            <td style={{ padding: "8px 6px" }}>{adminRoleLabel(role || u?.role)}</td>
                          </tr>
                        );
                      })}
                    {(!usersLoading && (Array.isArray(users) ? users.filter((u) => {
                      const q = userQuery.trim().toLowerCase();
                      if (!q) return true;
                      const hay = [u?.id, u?.name, u?.surname, u?.email, u?.phone, u?.role].map((v) => String(v ?? "").toLowerCase()).join(" ");
                      return hay.includes(q);
                    }).length : 0) === 0) && (
                      <tr>
                        <td colSpan={6} style={{ padding: "14px 6px", color: "#6b7280" }}>
                          Пользователи не найдены (или у API нет доступа к списку этим токеном).
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </Card>
      </div>

      {!adminData.canWrite && adminData.isAuthenticated ? (
        <div className="admin-card admin-card--warning" style={{ marginTop: 16 }}>
          Для записи в API войдите (или настройте API базу).
        </div>
      ) : null}
    </AdminShell>
  );
}
