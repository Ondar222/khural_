// В API Person нет полей structureType/role, поэтому храним их в настройках сайта
// (ключ deputies-structure-roles) как JSON-карту { [personId]: { structureType, role } }.
// Формат настроек — как у section-layout: значение хранится строкой JSON.
import { SettingsApi } from "../api/client.js";

export const DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY = "deputies-structure-roles";

export function parseDeputyStructureRoles(raw) {
  let value = raw;
  if (value && typeof value === "object" && !Array.isArray(value) && "value" in value) {
    value = value.value;
  }
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out = {};
  for (const [id, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== "object") continue;
    const structureType = typeof entry.structureType === "string" ? entry.structureType.trim() : "";
    const role = typeof entry.role === "string" ? entry.role.trim() : "";
    if (structureType || role) out[String(id)] = { structureType, role };
  }
  return out;
}

export async function loadDeputyStructureRoles() {
  try {
    const data = await SettingsApi.getByKey(DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY);
    return parseDeputyStructureRoles(data);
  } catch {
    return {};
  }
}

export async function saveDeputyStructureRole(personId, { structureType, role } = {}) {
  const id = String(personId ?? "").trim();
  if (!id) return;
  const current = await loadDeputyStructureRoles();
  const next = { ...current };
  const entry = {
    structureType: String(structureType || "").trim(),
    role: String(role || "").trim(),
  };
  if (entry.structureType || entry.role) next[id] = entry;
  else delete next[id];
  await SettingsApi.update({ [DEPUTY_STRUCTURE_ROLES_SETTINGS_KEY]: JSON.stringify(next) });
}
