import React from "react";
import { Alert, App, Button, Card, Select, Space, Tag, Typography } from "antd";
import {
  ApartmentOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  ReloadOutlined,
  SaveOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import AdminShell from "./AdminShell.jsx";
import { useAdminData } from "../../hooks/useAdminData.js";
import { SettingsApi } from "../../api/client.js";
import { useData } from "../../context/DataContext.jsx";
import {
  createDefaultSectionStructureLayout,
  extractSectionStructureSetting,
  normalizeSectionStructureLayout,
  SECTION_STRUCTURE_GROUPS,
  SECTION_STRUCTURE_SETTINGS_KEY,
  SECTION_STRUCTURE_UPDATED_EVENT,
} from "../../utils/sectionStructureLayout.js";
import { buildSectionStructureItems } from "../../utils/sectionStructureItems.js";

export default function AdminStructurePage() {
  const adminData = useAdminData();
  const { factions } = useData();
  const { message } = App.useApp();
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [savedLayout, setSavedLayout] = React.useState(null);

  const items = React.useMemo(
    () =>
      buildSectionStructureItems({
        committees: adminData.committees,
        commissions: adminData.commissions,
        factions,
      }),
    [adminData.committees, adminData.commissions, factions]
  );
  const layout = React.useMemo(
    () => normalizeSectionStructureLayout(savedLayout, items),
    [savedLayout, items]
  );
  const itemById = React.useMemo(
    () => new Map(items.map((item) => [String(item.id), item])),
    [items]
  );

  const load = React.useCallback(async () => {
    if (!adminData.isAuthenticated) return;
    setLoading(true);
    try {
      const settings = await SettingsApi.getAll();
      const rawLayout = extractSectionStructureSetting(settings);
      setSavedLayout(rawLayout);
      setDirty(false);
    } catch (error) {
      message.error(error?.message || "Не удалось загрузить схему структуры");
    } finally {
      setLoading(false);
    }
  }, [adminData.isAuthenticated, message]);

  React.useEffect(() => {
    load();
  }, [load]);

  const updateLayout = (update) => {
    setSavedLayout((current) => update(normalizeSectionStructureLayout(current, items)));
    setDirty(true);
  };

  const moveItem = (itemId, targetGroup) => {
    updateLayout((current) => {
      const groups = Object.fromEntries(
        SECTION_STRUCTURE_GROUPS.map(({ id }) => [
          id,
          current.groups[id].filter((idInGroup) => idInGroup !== itemId),
        ])
      );
      if (groups[targetGroup] && !groups[targetGroup].includes(itemId)) {
        groups[targetGroup].push(itemId);
      }
      return { ...current, groups };
    });
  };

  const moveWithinGroup = (groupId, index, offset) => {
    updateLayout((current) => {
      const entries = [...current.groups[groupId]];
      const target = index + offset;
      if (target < 0 || target >= entries.length) return current;
      [entries[index], entries[target]] = [entries[target], entries[index]];
      return { ...current, groups: { ...current.groups, [groupId]: entries } };
    });
  };

  const save = async () => {
    if (!adminData.canWrite) {
      message.warning("Нет прав на запись");
      return;
    }
    setSaving(true);
    try {
      await SettingsApi.update({
        [SECTION_STRUCTURE_SETTINGS_KEY]: JSON.stringify(layout),
      });
      setSavedLayout(layout);
      setDirty(false);
      window.dispatchEvent(
        new CustomEvent(SECTION_STRUCTURE_UPDATED_EVENT, { detail: layout })
      );
      message.success("Расположение схемы сохранено");
    } catch (error) {
      message.error(error?.message || "Не удалось сохранить схему структуры");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setSavedLayout(createDefaultSectionStructureLayout(items));
    setDirty(true);
  };

  return (
    <AdminShell
      activeKey="structure"
      title="Схема структуры"
      user={adminData.user}
      themeMode={adminData.themeMode}
      onToggleTheme={adminData.toggleTheme}
      onLogout={adminData.handleLogout}
    >
      <div className="admin-structure">
        <section className="admin-structure__hero">
          <div className="admin-structure__hero-icon" aria-hidden="true">
            <ApartmentOutlined />
          </div>
          <div className="admin-structure__hero-copy">
            <Typography.Title level={2} className="admin-structure__title">
              Редактор схемы
            </Typography.Title>
            <p>
              Настройте порядок карточек на странице <strong>/section</strong>.
              Перемещайте их внутри блока стрелками или выберите новый блок в списке.
            </p>
            <div className="admin-structure__steps">
              <span><b>1</b> Найдите нужную карточку</span>
              <span><b>2</b> Измените порядок или блок</span>
              <span><b>3</b> Сохраните изменения</span>
            </div>
          </div>
        </section>

        <Alert
          className="admin-structure__notice"
          type="success"
          showIcon
          message="Схема публикуется для всех посетителей"
          description="После сохранения порядок карточек появится на странице /section."
        />

        <div className="admin-structure__savebar">
          <div className="admin-structure__save-status" aria-live="polite">
            <span className={`admin-structure__status-dot${dirty ? " is-dirty" : ""}`} />
            {dirty ? "Есть несохранённые изменения" : "Все изменения сохранены"}
          </div>
          <Space wrap>
            <Button
              icon={<UndoOutlined />}
              disabled={saving || !adminData.canWrite}
              onClick={reset}
            >
              Стандартный порядок
            </Button>
            <Button
              icon={<ReloadOutlined />}
              disabled={saving}
              onClick={load}
            >
              Обновить
            </Button>
            <Button
              type="primary"
              className="admin-structure__save-button"
              icon={<SaveOutlined />}
              loading={saving}
              disabled={!adminData.canWrite}
              onClick={save}
            >
              Сохранить
            </Button>
          </Space>
        </div>

        <div className="admin-structure__groups">
        {SECTION_STRUCTURE_GROUPS.map((group) => {
          const entries = layout.groups[group.id] || [];
          return (
            <Card
              key={group.id}
              className="admin-structure__group"
              loading={loading}
            >
              <div className="admin-structure__group-heading">
                <div>
                  <Typography.Title level={4}>{group.label}</Typography.Title>
                  <Typography.Text type="secondary">{group.description}</Typography.Text>
                </div>
                <Tag className="admin-structure__count">{entries.length}</Tag>
              </div>
              {entries.length > 0 ? (
                <div className="admin-structure__list">
                  {entries.map((itemId, index) => {
                    const item = itemById.get(itemId);
                    if (!item) return null;
                    return (
                      <div
                        key={itemId}
                        className="admin-structure__item"
                      >
                        <span className="admin-structure__position">{index + 1}</span>
                        <div className="admin-structure__item-label">
                          <div className="admin-structure__item-title">
                            {item.label.replace(/\n/g, " — ")}
                          </div>
                        </div>
                        <div className="admin-structure__item-actions">
                          <Button
                            aria-label={`Переместить ${item.label} выше`}
                            title="Переместить выше"
                            icon={<ArrowUpOutlined />}
                            disabled={index === 0 || !adminData.canWrite}
                            size="small"
                            onClick={() => moveWithinGroup(group.id, index, -1)}
                          />
                          <Button
                            aria-label={`Переместить ${item.label} ниже`}
                            title="Переместить ниже"
                            icon={<ArrowDownOutlined />}
                            disabled={index === entries.length - 1 || !adminData.canWrite}
                            size="small"
                            onClick={() => moveWithinGroup(group.id, index, 1)}
                          />
                          <Select
                            aria-label={`Раздел для ${item.label}`}
                            value={group.id}
                            disabled={!adminData.canWrite}
                            className="admin-structure__destination"
                            popupMatchSelectWidth={false}
                            onChange={(nextGroup) => moveItem(itemId, nextGroup)}
                            options={SECTION_STRUCTURE_GROUPS.map(({ id, label }) => ({
                              value: id,
                              label,
                            }))}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="admin-structure__empty">Переместите сюда карточки из другого блока.</div>
              )}
            </Card>
          );
        })}
        </div>
      </div>
    </AdminShell>
  );
}
