import React from "react";
import { App, Button, Checkbox, Form, Input, Modal, Popconfirm, Space, Switch, Table } from "antd";
import AdminShell from "./AdminShell.jsx";
import { PersonsApi, SettingsApi } from "../../api/client.js";
import { useAdminData } from "../../hooks/useAdminData.js";
import { useData } from "../../context/DataContext.jsx";
import {
  extractSectionStructureSetting,
  normalizeSectionStructureLayout,
  SECTION_STRUCTURE_SETTINGS_KEY,
  SECTION_STRUCTURE_UPDATED_EVENT,
  updateFactionStructureLayout,
} from "../../utils/sectionStructureLayout.js";
import {
  buildSectionStructureItems,
  getFactionStructureItemId,
  isDefaultFactionStructureItem,
} from "../../utils/sectionStructureItems.js";
import { OFFICIAL_FACTIONS } from "../../utils/deputyFilterOptions.js";

function factionNameKey(name) {
  return String(name || "").replace(/\s+/g, " ").trim().toLocaleLowerCase("ru");
}

function normalizeFactions(payload) {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.items)
      ? payload.items
      : null;

  if (!rows) throw new Error("API вернул неверный формат списка фракций");

  const factions = rows
    .map((item, index) => {
      const name =
        typeof item === "string"
          ? item.trim()
          : String(item?.name ?? item?.title ?? item?.label ?? "").trim();
      if (!name) return null;

      const id =
        item && typeof item === "object"
          ? item.id ?? item._id ?? null
          : null;

      return {
        key: id != null ? String(id) : `name:${name.toLowerCase()}:${index}`,
        id,
        name,
        isDefaultEntry: false,
      };
    })
    .filter(Boolean);

  const byName = new Map(
    factions.map((item) => [factionNameKey(item.name), item])
  );
  for (const [index, name] of OFFICIAL_FACTIONS.entries()) {
    const key = factionNameKey(name);
    if (!byName.has(key)) {
      byName.set(key, {
        key: `default:${index}`,
        id: null,
        name,
        isDefaultEntry: true,
      });
    }
  }

  return [...byName.values()].sort((left, right) =>
    left.name.localeCompare(right.name, "ru")
  );
}

function isFactionInStructure(layout, name) {
  const itemId = getFactionStructureItemId(name);
  return Object.values(layout?.groups || {}).some(
    (entries) =>
      Array.isArray(entries) && entries.some((entry) => String(entry) === itemId)
  );
}

export default function AdminFactionsPage() {
  const adminData = useAdminData();
  const { message } = App.useApp();
  const { factions: contextFactions, setFactions: setContextFactions } = useData();
  const contextFactionsRef = React.useRef(contextFactions);
  contextFactionsRef.current = contextFactions;
  const [form] = Form.useForm();
  const [items, setItems] = React.useState([]);
  const [sectionLayout, setSectionLayout] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState(null);
  const [visibilityBusyId, setVisibilityBusyId] = React.useState(null);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState(null);

  const loadFactions = React.useCallback(async () => {
    setLoading(true);
    try {
      const [factionPayload, settings] = await Promise.all([
        PersonsApi.listFactionsAll(),
        SettingsApi.getAll(),
      ]);
      const rows = normalizeFactions(factionPayload);
      const structureItems = buildSectionStructureItems({
        committees: adminData.committees,
        commissions: adminData.commissions,
        factions: [
          ...contextFactionsRef.current,
          ...rows.map((row) => row.name),
        ],
      });
      const layout = normalizeSectionStructureLayout(
        extractSectionStructureSetting(settings),
        structureItems
      );
      setItems(rows);
      setSectionLayout(layout);
      // Merge with existing context factions to avoid count flicker (don't drop API/context-only items)
      setContextFactions((prev) => {
        const next = [...(Array.isArray(prev) ? prev : []), ...rows.map((row) => row.name)];
        const seen = new Set();
        return next.filter((name) => {
          const key = factionNameKey(name);
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      });
    } finally {
      setLoading(false);
    }
  }, [adminData.committees, adminData.commissions, setContextFactions]);

  React.useEffect(() => {
    loadFactions().catch((error) => {
      message.error(error?.message || "Не удалось загрузить список фракций");
    });
  }, [loadFactions, message]);

  const openCreate = () => {
    setEditingItem(null);
    form.setFieldsValue({ name: "", showInStructure: false });
    setModalOpen(true);
  };

  const openEdit = (item) => {
    if (item.id == null) {
      message.error("У фракции отсутствует ID API, редактирование недоступно");
      return;
    }
    setEditingItem(item);
    form.setFieldsValue({
      name: item.name,
      showInStructure: isFactionInStructure(sectionLayout, item.name),
    });
    setModalOpen(true);
  };

  const persistStructureLayout = async (layout) => {
    await SettingsApi.update({
      [SECTION_STRUCTURE_SETTINGS_KEY]: JSON.stringify(layout),
    });
    setSectionLayout(layout);
    window.dispatchEvent(
      new CustomEvent(SECTION_STRUCTURE_UPDATED_EVENT, { detail: layout })
    );
  };

  const saveVisibility = async (item, showInStructure) => {
    if (!sectionLayout) return;
    const itemId = getFactionStructureItemId(item.name);
    const nextLayout = updateFactionStructureLayout(sectionLayout, {
      previousId: itemId,
      nextId: itemId,
      showInStructure,
      defaultVisible: isDefaultFactionStructureItem(itemId),
    });

    setVisibilityBusyId(item.key);
    try {
      await persistStructureLayout(nextLayout);
      message.success(
        showInStructure
          ? "Фракция добавлена в структуру"
          : "Фракция скрыта из структуры"
      );
    } catch (error) {
      message.error(error?.message || "Не удалось изменить отображение фракции в структуре");
    } finally {
      setVisibilityBusyId(null);
    }
  };

  const handleSave = async ({ name: value, showInStructure }) => {
    const name = String(value || "").trim();
    const duplicate = items.some(
      (item) =>
        !item.isDefaultEntry &&
        item.key !== editingItem?.key &&
        item.name.localeCompare(name, "ru", { sensitivity: "base" }) === 0
    );

    if (duplicate) {
      message.error("Фракция с таким названием уже существует");
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        await PersonsApi.updateFaction(editingItem.id, { name });
      } else {
        await PersonsApi.createFaction({ name });
      }
    } catch (error) {
      message.error(error?.message || "Не удалось сохранить фракцию");
      setSaving(false);
      return;
    }

    const previousId = editingItem
      ? getFactionStructureItemId(editingItem.name)
      : null;
    const nextId = getFactionStructureItemId(name);
    const nextLayout = updateFactionStructureLayout(sectionLayout, {
      previousId,
      nextId,
      showInStructure: Boolean(showInStructure),
      defaultVisible: isDefaultFactionStructureItem(nextId),
      previousDefaultVisible: isDefaultFactionStructureItem(previousId),
    });

    try {
      await persistStructureLayout(nextLayout);
      message.success(editingItem ? "Фракция обновлена" : "Фракция добавлена");
    } catch (error) {
      message.error(
        `Фракция сохранена, но не удалось обновить её отображение в структуре: ${error?.message || "ошибка API"}`
      );
    }

    setModalOpen(false);
    try {
      await loadFactions();
    } catch (error) {
      message.error(
        `Фракция сохранена, но список не обновился: ${error?.message || "ошибка API"}`
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteFaction = async (item) => {
    if (item.id == null) {
      message.error("У фракции отсутствует ID API, удаление недоступно");
      return;
    }

    setDeletingId(item.key);
    try {
      await PersonsApi.deleteFaction(item.id);
      try {
        const itemId = getFactionStructureItemId(item.name);
        const nextLayout = updateFactionStructureLayout(sectionLayout, {
          previousId: itemId,
          nextId: itemId,
          showInStructure: false,
          defaultVisible: isDefaultFactionStructureItem(itemId),
        });
        await persistStructureLayout(nextLayout);
        message.success("Фракция удалена");
      } catch (error) {
        message.error(
          `Фракция удалена, но не удалось обновить её отображение в структуре: ${error?.message || "ошибка API"}`
        );
      }
      try {
        await loadFactions();
      } catch (error) {
        message.error(`Удалено, но список не обновился: ${error?.message || "ошибка API"}`);
      }
    } catch (error) {
      message.error(error?.message || "Не удалось удалить фракцию");
    } finally {
      setDeletingId(null);
    }
  };

  const columns = [
    {
      title: "Название фракции",
      dataIndex: "name",
      key: "name",
    },
    {
      title: "Показывать на /section",
      key: "showInStructure",
      width: 190,
      render: (_, item) => {
        const checked = isFactionInStructure(sectionLayout, item.name);
        return (
          <Switch
            checked={checked}
            disabled={!adminData.canWrite || !sectionLayout}
            loading={visibilityBusyId === item.key}
            onChange={(value) => saveVisibility(item, value)}
            aria-label={`Показывать фракцию ${item.name} на странице /section`}
          />
        );
      },
    },
    {
      title: "Действия",
      key: "actions",
      width: 220,
      render: (_, item) => (
        <Space wrap>
          <Button
            disabled={!adminData.canWrite || !sectionLayout || item.id == null}
            onClick={() => openEdit(item)}
          >
            Редактировать
          </Button>
          <Popconfirm
            title="Удалить фракцию?"
            description="Связанные с фракцией данные могут повлиять на возможность удаления."
            okText="Удалить"
            cancelText="Отмена"
            okButtonProps={{ loading: deletingId === item.key }}
            onConfirm={() => deleteFaction(item)}
          >
            <Button
              danger
              disabled={!adminData.canWrite || !sectionLayout || item.id == null}
              loading={deletingId === item.key}
            >
              Удалить
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const loginCard = !adminData.isAuthenticated ? (
    <div className="admin-card" style={{ marginBottom: 16 }}>
      <div style={{ display: "grid", gap: 10, maxWidth: 520 }}>
        <div style={{ fontWeight: 900, fontSize: 16 }}>Вход в админку</div>
        <div style={{ opacity: 0.8, fontSize: 13, lineHeight: 1.45 }}>
          Чтобы добавлять, редактировать и удалять фракции, выполните вход.
        </div>
        <Input
          placeholder="Электронная почта"
          value={adminData.email}
          onChange={(event) => adminData.setEmail(event.target.value)}
        />
        <Input.Password
          placeholder="Пароль"
          value={adminData.password}
          onChange={(event) => adminData.setPassword(event.target.value)}
        />
        <Button type="primary" loading={adminData.loginBusy} onClick={adminData.handleLogin}>
          Войти
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <AdminShell
      activeKey="factions"
      title="Фракции"
      subtitle={`API: ${adminData.apiBase || "—"} • ${adminData.canWrite ? "доступ на запись" : "только просмотр"}`}
      user={adminData.user}
      themeMode={adminData.themeMode}
      onToggleTheme={adminData.toggleTheme}
      onLogout={adminData.handleLogout}
    >
      {loginCard}
      <div className="admin-grid">
        <div className="admin-card admin-toolbar">
          <Button
            type="primary"
            disabled={!adminData.canWrite || !sectionLayout}
            onClick={openCreate}
          >
            + Добавить фракцию
          </Button>
          <Button
            onClick={() =>
              loadFactions().catch((error) =>
                message.error(error?.message || "Не удалось обновить список")
              )
            }
          >
            Обновить
          </Button>
        </div>
        <div className="admin-card admin-table">
          <Table
            dataSource={items}
            columns={columns}
            rowKey="key"
            loading={loading}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            locale={{ emptyText: "Фракций нет" }}
          />
        </div>
      </div>
      <Modal
        title={editingItem ? "Редактировать фракцию" : "Добавить фракцию"}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={saving}
        okText="Сохранить"
        cancelText="Отмена"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Form.Item
            name="name"
            label="Название фракции"
            rules={[{ required: true, whitespace: true, message: "Введите название фракции" }]}
          >
            <Input maxLength={120} autoFocus />
          </Form.Item>
          <Form.Item name="showInStructure" valuePropName="checked">
            <Checkbox>Показывать фракцию в структуре на странице /section</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </AdminShell>
  );
}
