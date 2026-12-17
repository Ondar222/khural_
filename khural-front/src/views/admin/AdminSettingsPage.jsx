import React from "react";
import { App, Button, Collapse, Form, Input, Card, Space, Select } from "antd";
import AdminShell from "./AdminShell.jsx";
import { useAdminData } from "../../hooks/useAdminData.js";
import { SettingsApi, UsersApi } from "../../api/client.js";
import {
  ADMIN_ROLE_FULL,
  ADMIN_ROLE_NEWS,
  normalizeAdminRole,
  adminRoleLabel,
} from "../../utils/adminAccess.js";

// Понятные названия для технических ключей настроек сайта
const SETTINGS_META = {
  "section-layout": {
    title: "Раскладка разделов",
    help: "Порядок блоков на главной странице сайта",
  },
  broadcast_links: {
    title: "Архив трансляций",
    help: "Ссылки на записи прошедших трансляций",
  },
  broadcast: {
    title: "Трансляция",
    help: "Параметры текущей трансляции",
  },
};

const ROLE_CARD_STYLE = {
  border: "1px solid rgba(148, 163, 184, 0.35)",
  borderRadius: 14,
  padding: "12px 16px",
};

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

  // Нормализуем ответ /user/find в массив пользователей (формат может отличаться)
  const extractUsersList = React.useCallback((data) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.users)) return data.users;
    if (Array.isArray(data?.data)) return data.data;
    if (Array.isArray(data?.result)) return data.result;
    return [];
  }, []);

  const loadUsers = React.useCallback(async () => {
    if (!adminData.isAuthenticated) return;
    setUsersLoading(true);
    try {
      const data = await UsersApi.find({ many: true });
      const list = extractUsersList(data);
      // Ответ может прийти как объект-страница { data, meta, total, ... }
      const meta =
        data && !Array.isArray(data) && typeof data === "object"
          ? { total: data.total, count: data.count, keys: Object.keys(data) }
          : null;
      setUsers(list);
      console.info("Загружено пользователей:", list.length, meta ? JSON.stringify(meta) : "");
    } catch (error) {
      console.error("Failed to load users:", error);
      message.error(
        `Не удалось загрузить список пользователей: ${error?.message || "ошибка API"}`
      );
    } finally {
      setUsersLoading(false);
    }
  }, [adminData.isAuthenticated, message, extractUsersList]);

  React.useEffect(() => {
    loadUsers();
  }, [loadUsers]);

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
      const created = await UsersApi.create(payload);
      message.success(
        `Пользователь создан с ролью «${adminRoleLabel(payload.role)}»`
      );
      newUserForm.resetFields();

      // Добавляем созданного пользователя в таблицу сразу,
      // даже если общий список не перезагрузится
      const createdUser =
        created && typeof created === "object" && (created.id != null || created.email)
          ? created
          : null;
      if (createdUser) {
        setUsers((prev) => {
          const exists = prev.some(
            (u) => String(u?.id) === String(createdUser.id) ||
              (createdUser.email && u?.email === createdUser.email)
          );
          return exists ? prev : [createdUser, ...prev];
        });
      } else {
        loadUsers();
      }
    } catch (error) {
      message.error(error?.message || "Не удалось создать пользователя");
    } finally {
      setCreatingUser(false);
    }
  };

  const [roleChangeBusyId, setRoleChangeBusyId] = React.useState(null);

  const handleRoleChange = async (user, nextRole) => {
    const userId = user?.id;
    if (userId == null) {
      message.error("Неизвестный ID пользователя");
      return;
    }
    try {
      setRoleChangeBusyId(String(userId));
      await UsersApi.updateRole(userId, nextRole);
      message.success(
        `Роль изменена на «${adminRoleLabel(nextRole)}»`
      );
      loadUsers();
    } catch (error) {
      message.error(error?.message || "Не удалось изменить роль");
    } finally {
      setRoleChangeBusyId(null);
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

      // Основной способ: отдельный эндпоинт. Если его нет на сервере (404) —
      // сохраняем через общий PATCH /settings.
      try {
        await SettingsApi.setAppealsRecipientEmail(values.email);
      } catch (error) {
        if (error?.status === 404) {
          await SettingsApi.update({ "appeals-recipient-email": values.email });
        } else {
          throw error;
        }
      }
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

      {/* ===== Доступ к админке ===== */}
      <Card
        title="Доступ к админке"
        className="admin-card"
        style={{ marginBottom: 16 }}
      >
        <div style={{ marginBottom: 16, fontSize: 14, lineHeight: 1.55 }}>
          Здесь выдаётся доступ к редактированию сайта. Пользователь входит в админку по
          email и паролю, а его роль определяет, какие разделы будут ему доступны.
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div style={ROLE_CARD_STYLE}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Полный доступ</div>
            <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 6 }}>
              Все разделы: новости, депутаты, страницы, меню, настройки.
            </div>
            <code style={{ fontSize: 12 }}>admin</code>
          </div>
          <div style={ROLE_CARD_STYLE}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Только новости</div>
            <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 6 }}>
              Видит и редактирует только раздел «Новости».
            </div>
            <code style={{ fontSize: 12 }}>news_editor</code>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 400px) minmax(0, 1fr)",
            gap: 16,
          }}
        >
          <Card size="small" title="Новый сотрудник">
            <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 12 }}>
              Создайте аккаунт и сразу выберите роль.
            </div>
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
              <Form.Item
                label="Телефон"
                name="phone"
                rules={[{ required: true, message: "Укажите телефон" }]}
              >
                <Input placeholder="+79991234567" />
              </Form.Item>
              <Form.Item
                label="Пароль"
                name="password"
                rules={[
                  { required: true, message: "Введите пароль" },
                  { min: 6, message: "Минимум 6 символов" },
                ]}
              >
                <Input.Password placeholder="Минимум 6 символов" />
              </Form.Item>
              <Form.Item
                label="Что может делать"
                name="role"
                rules={[{ required: true, message: "Выберите роль" }]}
              >
                <Select
                  options={[
                    { value: ADMIN_ROLE_FULL, label: "Полный доступ — весь сайт" },
                    { value: ADMIN_ROLE_NEWS, label: "Только новости" },
                  ]}
                />
              </Form.Item>
              <Space>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={creatingUser}
                  disabled={!adminData.isAuthenticated}
                >
                  Создать
                </Button>
                <Button onClick={() => newUserForm.resetFields()}>Очистить</Button>
              </Space>
            </Form>
          </Card>

          <Card
            size="small"
            title="Действующие пользователи"
            extra={
              <Button size="small" onClick={loadUsers} loading={usersLoading}>
                Обновить
              </Button>
            }
          >
            <div style={{ fontSize: 13, opacity: 0.8, marginBottom: 12 }}>
              Чтобы дать или забрать доступ, выберите нужную роль в списке.
            </div>
            <Input
              placeholder="Поиск по имени, email или телефону"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              style={{ width: "100%", maxWidth: 360, marginBottom: 12 }}
            />
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>
                    <th style={{ padding: "8px 6px" }}>Имя</th>
                    <th style={{ padding: "8px 6px" }}>Email</th>
                    <th style={{ padding: "8px 6px" }}>Телефон</th>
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
                          <td style={{ padding: "8px 6px" }}>
                            {[u?.surname, u?.name].filter(Boolean).join(" ") || "—"}
                          </td>
                          <td style={{ padding: "8px 6px" }}>{u?.email || "—"}</td>
                          <td style={{ padding: "8px 6px" }}>{u?.phone || "—"}</td>
                          <td style={{ padding: "8px 6px" }}>
                            <Space size={8} wrap>
                              <Select
                                size="small"
                                style={{ minWidth: 190 }}
                                value={
                                  role === ADMIN_ROLE_FULL || role === ADMIN_ROLE_NEWS
                                    ? role
                                    : undefined
                                }
                                placeholder={
                                  typeof u?.role === "string" ? u.role : String(u?.role?.name ?? "—")
                                }
                                disabled={
                                  !adminData.isAuthenticated ||
                                  roleChangeBusyId === String(u?.id)
                                }
                                options={[
                                  { value: ADMIN_ROLE_FULL, label: "Полный доступ" },
                                  { value: ADMIN_ROLE_NEWS, label: "Только новости" },
                                ]}
                                onChange={(nextRole) => handleRoleChange(u, nextRole)}
                              />
                              <span style={{ fontSize: 12, color: "#6b7280" }}>
                                {adminRoleLabel(role || u?.role)}
                              </span>
                            </Space>
                          </td>
                        </tr>
                      );
                    })}
                  {(!usersLoading &&
                    (Array.isArray(users)
                      ? users.filter((u) => {
                          const q = userQuery.trim().toLowerCase();
                          if (!q) return true;
                          const hay = [
                            u?.id,
                            u?.name,
                            u?.surname,
                            u?.email,
                            u?.phone,
                            u?.role,
                          ]
                            .map((v) => String(v ?? "").toLowerCase())
                            .join(" ");
                          return hay.includes(q);
                        }).length
                      : 0) === 0) && (
                    <tr>
                      <td colSpan={4} style={{ padding: "14px 6px", color: "#6b7280" }}>
                        Пользователи не найдены.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Collapse
              ghost
              size="small"
              style={{ marginTop: 8 }}
              items={[
                {
                  key: "api",
                  label: (
                    <span style={{ fontSize: 12, color: "#6b7280" }}>
                      Технические детали (API)
                    </span>
                  ),
                  children: (
                    <div style={{ fontSize: 12, color: "#6b7280", lineHeight: 1.7 }}>
                      Создание пользователя: <code>POST /api/user</code> (поле <code>role</code>)
                      <br />
                      Смена роли: <code>PATCH /api/user/{"{id}"}/role</code>, тело{" "}
                      <code>{'{ "role": "news_editor" }'}</code>
                      <br />
                      Список пользователей: <code>GET /api/user/find?many=true</code>
                      <br />
                      Менять роли может только пользователь с ролью admin.
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      </Card>

      {loading ? (
        <div className="admin-card" style={{ padding: 40, textAlign: "center" }}>
          <div style={{ fontWeight: 900 }}>Загрузка настроек…</div>
        </div>
      ) : (
        <div className="admin-grid">
          <Card title="Настройки уведомлений" className="admin-card">
            <div style={{ fontSize: 14, opacity: 0.85, marginBottom: 12, lineHeight: 1.5 }}>
              На этот адрес будут приходить уведомления о новых обращениях с сайта.
            </div>
            <Form layout="vertical" form={appealsEmailForm}>
              <Form.Item
                label="Электронная почта"
                name="email"
                rules={[
                  { required: false },
                  { type: "email", message: "Введите корректный адрес электронной почты" }
                ]}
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
                  Сохранить
                </Button>
              </Form.Item>
            </Form>
          </Card>

          <Card title="Прочие настройки сайта" className="admin-card">
            <div style={{ fontSize: 14, opacity: 0.85, marginBottom: 12, lineHeight: 1.5 }}>
              Редко меняемые параметры сайта. Меняйте только если понимаете, что делаете.
            </div>
            <Form layout="vertical" form={form}>
              {settings && typeof settings === "object" && Object.keys(settings).length > 0 ? (
                Object.keys(settings)
                  .filter((key) => key !== "appeals-recipient-email") // отдельная карточка выше
                  .map((key) => {
                    const value = settings[key];
                    const isJsonString =
                      typeof value === "string" &&
                      (value.trim().startsWith("{") || value.trim().startsWith("["));
                    const meta = SETTINGS_META[key];

                    return (
                      <Form.Item
                        key={key}
                        label={
                          <span>
                            {meta ? <b>{meta.title}</b> : <code>{key}</code>}
                            {meta ? (
                              <code style={{ marginLeft: 8, fontSize: 11, opacity: 0.7 }}>
                                {key}
                              </code>
                            ) : null}
                          </span>
                        }
                        name={key}
                        rules={[{ required: false }]}
                        help={meta?.help ?? (isJsonString ? "Значение в формате JSON" : undefined)}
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
                  Сохранить
                </Button>
              </Form.Item>
            </Form>
          </Card>
        </div>
      )}

      {!adminData.canWrite && adminData.isAuthenticated ? (
        <div className="admin-card admin-card--warning" style={{ marginTop: 16 }}>
          Для записи в API войдите (или настройте API базу).
        </div>
      ) : null}
    </AdminShell>
  );
}
