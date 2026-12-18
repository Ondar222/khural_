import React from "react";
import { App, Button, Form, Input, Select, Upload, Modal, Checkbox } from "antd";
import { useHashRoute } from "../../Router.jsx";
import { CommitteesApi, ConvocationsApi, PersonsApi } from "../../api/client.js";
import { useData, enrichDeputyFromPersonInfo } from "../../context/DataContext.jsx";
import { buildFactionOptions, buildDistrictOptions } from "../../utils/deputyFilterOptions.js";
import { toPersonsApiBody } from "../../api/personsPayload.js";
import { readDeputiesOverrides, writeDeputiesOverrides } from "./deputiesOverrides.js";
import { decodeHtmlEntities } from "../../utils/html.js";
import TinyMCEEditor from "../../components/TinyMCEEditor.jsx";
import { normalizeFilesUrl } from "../../utils/filesUrl.js";
import { AlertIcon } from "../../components/icons/LinearIcons.jsx";
import { getConvocationNumber } from "../../utils/convocationIdentity.js";
import {
  loadDeputyStructureRoles,
  saveDeputyStructureRole,
} from "../../utils/deputyStructureRoles.js";
import {
  formatConvocationLabelWithYears,
  mapOldSiteConvocationIdToCanonical,
} from "../../utils/convocationLabels.js";
import { COUNCIL_GROUPS } from "../../data/councilSovete.js";

function pickFirstLink(v) {
  if (!v) return "";
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) {
    for (const item of v) {
      const got = pickFirstLink(item);
      if (got) return got;
    }
    return "";
  }
  if (typeof v === "object") {
    const direct =
      v.link ||
      v.url ||
      v.src ||
      v.path ||
      v.file?.link ||
      v.file?.url ||
      v.image?.link ||
      v.image?.url ||
      "";
    if (direct) return String(direct).trim();
    const id =
      v.id ||
      v.file?.id ||
      v.imageId ||
      v.image_id ||
      v.photoId ||
      v.photo_id ||
      v.avatarId ||
      v.avatar_id;
    if (id) return `/files/v2/${String(id).trim()}`;
  }
  return "";
}

const STRUCTURE_TYPE_OPTIONS = [
  { value: "committee", label: "Комитет" },
  { value: "parliament_leadership", label: "Руководство парламента" },
  { value: "commission", label: "Комиссия" },
  { value: "apparatus", label: "Аппарат" },
  {
    value: "municipal_council",
    label: "Совет по взаимодействию с представительными органами муниципальных образований",
  },
  { value: "youth_khural", label: "Молодежный Хурал" },
  { value: "federation_council", label: "Представительство в Совете Федерации" },
];

const ROLE_OPTIONS_BY_STRUCTURE = {
  committee: [
    { value: "member", label: "Член комитета" },
    { value: "chairman", label: "Председатель комитета" },
    { value: "vice_chairman", label: "Заместитель председателя комитета" },
  ],
  parliament_leadership: [
    { value: "member", label: "Член руководства" },
    { value: "chairman", label: "Председатель" },
    { value: "vice_chairman", label: "Заместитель председателя" },
  ],
  commission: [
    { value: "member", label: "Член комиссии" },
    { value: "chairman", label: "Председатель комиссии" },
    { value: "vice_chairman", label: "Заместитель председателя комиссии" },
  ],
  apparatus: [
    { value: "member", label: "Член аппарата" },
    { value: "leader", label: "Руководитель аппарата" },
  ],
  municipal_council: [
    { value: "member", label: "Член совета" },
    { value: "chairman", label: "Председатель совета" },
    { value: "vice_chairman", label: "Заместитель председателя совета" },
  ],
  youth_khural: [
    { value: "member", label: "Член Молодежного Хурала" },
    { value: "chairman", label: "Председатель Молодежного Хурала" },
    { value: "vice_chairman", label: "Заместитель председателя Молодежного Хурала" },
  ],
  federation_council: [
    { value: "member", label: "Член представительства" },
    { value: "leader", label: "Руководитель представительства" },
  ],
};

const APPARATUS_SUBDIVISION_OPTIONS = [
  "Руководитель Аппарата",
  "Заместитель Руководителя Аппарата",
  "Первый помощник Председателя",
  "Помощник Председателя",
  "Помощник заместителя Председателя",
  "Организационное управление",
  "Государственно-правовое управление",
  "Управление делами",
  "Информационно-аналитическое управление",
  "Управление финансов, бухгалтерского учета и отчетности",
  "Отдел технического и программного обеспечения",
  "Отдел кадров и государственной службы",
].map((label) => ({ value: label, label }));

const STATIC_SUBDIVISION_OPTIONS = {
  parliament_leadership: [
    "Председатель Верховного Хурала (парламента) Республики Тыва",
    "Заместитель Председателя Верховного Хурала (парламента) Республики Тыва",
  ],
  municipal_council: [
    "Совет по взаимодействию с представительными органами муниципальных образований",
    "Президиум Совета",
    "Структура Совета Хуралов",
    "Персональный состав ГРУПП",
    "Повестки заседаний Совета",
    ...COUNCIL_GROUPS.map((g) => `ГРУППА № ${g.num}`),
  ],
  youth_khural: [
    "Положение Молодежного Хурала",
    "Состав Молодежного Хурала",
    "Отчеты Молодежного Хурала",
    "Контакты",
    "Повестки заседаний сессий Молодежного Хурала",
    'Проект "Дуза"',
    "Регламент Молодежного Хурала",
  ],
};

function toOptions(values) {
  return Array.from(new Set((Array.isArray(values) ? values : []).map((v) => String(v || "").trim()).filter(Boolean)))
    .map((label) => ({ value: label, label }));
}

function entityTitle(item, fallback = "") {
  if (!item) return fallback;
  if (typeof item === "string") return item.trim() || fallback;
  return String(item.name || item.title || item.fullName || item.label || fallback).trim();
}

function getLocalDeputyById(list, id) {
  const arr = Array.isArray(list) ? list : [];
  return arr.find((x) => String(x?.id ?? "") === String(id)) || null;
}

/** Нормализация имени для сопоставления с persons_info (как в DataContext) */
function normName(s) {
  return String(s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Загружает биографию и приём из persons_info (deputaty.json, deputaty_vseh_sozyvov.json) — те же данные, что на странице «Депутаты» */
async function loadBiographyFromPersonsInfo(deputyId, deputyName, externalId) {
  try {
    const [vseh, deputaty] = await Promise.all([
      fetch("/persons_info/deputaty_vseh_sozyvov.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch("/persons_info/deputaty.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    const rows = [...(Array.isArray(vseh) ? vseh : []), ...(Array.isArray(deputaty) ? deputaty : [])];
    const idStr = String(deputyId ?? "").trim();
    const extIdStr = externalId != null ? String(externalId).trim() : "";
    const nameNorm = deputyName ? normName(deputyName) : "";

    for (const row of rows) {
      const ieId = row?.IE_ID ?? row?.IE_XML_ID;
      const ieIdStr = ieId != null ? String(ieId).trim() : "";
      const name = String(row?.IE_NAME ?? "").trim();
      const nameNormRow = normName(name);
      const bio = String(row?.IE_DETAIL_TEXT ?? "").trim();
      const reception = String(row?.IE_PREVIEW_TEXT ?? "").trim();

      const matchById = (idStr && ieIdStr === idStr) || (extIdStr && ieIdStr === extIdStr);
      const matchByName = nameNorm && nameNormRow === nameNorm;
      const matchByPartial = nameNorm && nameNormRow && (nameNormRow.includes(nameNorm) || nameNorm.includes(nameNormRow));

      if (!matchById && !matchByName && !matchByPartial) continue;

      return {
        biography: bio || "",
        bio: bio || "",
        description: bio || "",
        receptionSchedule: reception || "",
        reception: reception || "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Плоский текст с переносами строк → HTML для TinyMCE (если это ещё не HTML). */
function htmlFromPlainText(value) {
  const s = String(value ?? "");
  if (!s.trim()) return "";
  if (/<\/?[a-z][\s\S]*>/i.test(s)) return s;
  return s
    .split(/\n{2,}/)
    .map((block) =>
      `<p>${block
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n/g, "<br>")}</p>`
    )
    .join("");
}

function normalizeInitial(d) {
  const row = d && typeof d === "object" ? d : {};
  const biographyRaw = row.biography || row.bio || row.description || "";
  const receptionRaw = row.receptionSchedule || row.reception_schedule || "";
  const isActive = row.isActive ?? row.is_active;
  const receptionText = (() => {
    if (typeof receptionRaw === "string") return receptionRaw;
    if (!receptionRaw || typeof receptionRaw !== "object") return "";
    const direct =
      receptionRaw.notes ||
      receptionRaw.descriptionReception ||
      receptionRaw.description ||
      receptionRaw.text ||
      "";
    if (typeof direct === "string" && direct.trim()) return direct;
    const workingDays = Array.isArray(receptionRaw.workingDays) ? receptionRaw.workingDays : [];
    const dayNames = {
      monday: "Понедельник",
      tuesday: "Вторник",
      wednesday: "Среда",
      thursday: "Четверг",
      friday: "Пятница",
      saturday: "Суббота",
      sunday: "Воскресенье",
    };
    return workingDays
      .filter((day) => day?.isWorking === true)
      .map((day) => {
        const name = dayNames[day.dayOfWeek] || day.dayOfWeek || "";
        const time = day.startTime && day.endTime ? `${day.startTime}-${day.endTime}` : "";
        return [name, time].filter(Boolean).join(": ");
      })
      .filter(Boolean)
      .join("\n");
  })();
  return {
    fullName: row.fullName || row.full_name || row.name || "",
    faction: row.faction || "",
    electoralDistrict: row.electoralDistrict || row.electoral_district || row.district || "",
    convocationIds: (() => {
      // Prefer explicit IDs
      if (Array.isArray(row.convocationIds)) return row.convocationIds.map(String).filter(Boolean);
      if (Array.isArray(row.convocation_ids)) return row.convocation_ids.map(String).filter(Boolean);
      // From relation
      const fromRel = Array.isArray(row.convocations)
        ? row.convocations
            .map((c) => (typeof c === "string" ? "" : c?.id))
            .map((x) => String(x || "").trim())
            .filter(Boolean)
        : [];
      return [...new Set(fromRel)];
    })(),
    committeeIds: (() => {
      if (Array.isArray(row.committeeIds)) return row.committeeIds.map(String);
      if (Array.isArray(row.committees)) {
        return row.committees
          .map((c) => (typeof c === "string" ? c : c?.id || c?.name || ""))
          .map((x) => String(x || "").trim())
          .filter(Boolean);
      }
      return [];
    })(),
    mandateEnded:
      Boolean(row.mandateEnded ?? row.mandate_ended) || isActive === false || isActive === "false",
    isDeceased: Boolean(row.isDeceased ?? row.is_deceased),
    isActive: isActive !== undefined ? Boolean(isActive) : true,
    structureType: row.structureType || row.structure_type || "",
    role: row.role || "",
    structureSubdivision:
      row.structureSubdivision ||
      row.structure_subdivision ||
      row.subdivision ||
      row.unit ||
      "",
    // API can store HTML as escaped text; decode so admin sees real tags (<p>..</p>).
    biography: htmlFromPlainText(decodeHtmlEntities(biographyRaw)),
    email: row.email || row.contacts?.email || "",
    phoneNumber: row.phoneNumber || row.phone_number || row.contacts?.phone || row.phone || "",
    address: row.address || row.contacts?.address || "",
    receptionSchedule: htmlFromPlainText(decodeHtmlEntities(receptionText)),
  };
}

function getConvocationOptionLabel(convocation) {
  const rawId =
    convocation && typeof convocation === "object" ? convocation.id : convocation;
  const number =
    getConvocationNumber(convocation) ||
    mapOldSiteConvocationIdToCanonical(rawId);
  if (number) return formatConvocationLabelWithYears(number);
  if (typeof convocation === "string") return convocation;
  return String(convocation?.name || convocation?.title || convocation?.number || `Созыв ${convocation?.id ?? ""}`).trim();
}

export default function AdminDeputyEditor({ mode, deputyId, canWrite }) {
  const { message } = App.useApp();
  const { navigate } = useHashRoute();
  const { reload, deputies, factions, districts, committees, commissions, convocations, setFactions } = useData();
  const [form] = Form.useForm();
  const [loading, setLoading] = React.useState(mode === "edit");
  const [saving, setSaving] = React.useState(false);
  const [photoFile, setPhotoFile] = React.useState(null);
  const [currentPhotoUrl, setCurrentPhotoUrl] = React.useState("");
  const structureType = Form.useWatch("structureType", form);
  const isDeceased = Form.useWatch("isDeceased", form);
  const fullNameValue = Form.useWatch("fullName", form);
  // Исходный объект графика приёма (из API) — чтобы при сохранении не потерять его поля.
  const originalReceptionRef = React.useRef(null);
  // Актуальные списки из DataContext без перезапуска загрузки формы при их обновлении.
  const deputiesRef = React.useRef(deputies);
  React.useEffect(() => {
    deputiesRef.current = deputies;
  }, [deputies]);
  const [newFactionOpen, setNewFactionOpen] = React.useState(false);
  const [newFactionName, setNewFactionName] = React.useState("");
  const [newDistrictOpen, setNewDistrictOpen] = React.useState(false);
  const [newDistrictName, setNewDistrictName] = React.useState("");
  const [newConvocationOpen, setNewConvocationOpen] = React.useState(false);
  const [newConvocationName, setNewConvocationName] = React.useState("");
  const [newCommitteeOpen, setNewCommitteeOpen] = React.useState(false);
  const [newCommitteeName, setNewCommitteeName] = React.useState("");
  const [lookupBusy, setLookupBusy] = React.useState(false);
  const [factionEntities, setFactionEntities] = React.useState([]);
  const [districtEntities, setDistrictEntities] = React.useState([]);
  const [convocationEntities, setConvocationEntities] = React.useState([]);

  // Те же списки, что в фильтрах на странице «Депутаты»: API + структура + из депутатов (поле + биография)
  const factionOptions = React.useMemo(
    () => buildFactionOptions(factions, deputies),
    [factions, deputies]
  );
  const districtOptions = React.useMemo(
    () => buildDistrictOptions(districts, deputies),
    [districts, deputies]
  );

  // Подгруппы зависят от выбранного типа структуры. Списки берём из данных сайта,
  // чтобы в админке можно было привязать депутата к конкретной странице/подразделению.
  const subdivisionOptions = React.useMemo(() => {
    if (!structureType) return [];
    if (structureType === "apparatus") return APPARATUS_SUBDIVISION_OPTIONS;
    if (structureType === "committee") {
      return toOptions((Array.isArray(committees) ? committees : []).map((c) => entityTitle(c)).filter(Boolean));
    }
    if (structureType === "commission") {
      return toOptions((Array.isArray(commissions) ? commissions : []).map((c) => entityTitle(c)).filter(Boolean));
    }
    if (STATIC_SUBDIVISION_OPTIONS[structureType]) {
      return toOptions(STATIC_SUBDIVISION_OPTIONS[structureType]);
    }
    return [];
  }, [structureType, committees, commissions]);
  const subdivisionLabel = structureType === "apparatus"
    ? "Подгруппа (подразделение аппарата)"
    : "Подгруппа";
  const subdivisionPlaceholder = structureType === "apparatus"
    ? "Выберите подразделение аппарата"
    : "Выберите подгруппу";

  // Опции созывов: value = ID из API (как в convocationIds), label = название.
  // Если API-справочник ещё не загружен — fallback на строковые названия из DataContext.
  const convocationOptions = React.useMemo(() => {
    const source =
      Array.isArray(convocationEntities) && convocationEntities.length
        ? convocationEntities
        : Array.isArray(convocations)
          ? convocations
          : [];
    return source
      .map((c) => {
        if (c && typeof c === "object") {
          const id = String(c.id ?? c.name ?? "").trim();
          const label = String(c.name || c.title || `Созыв ${c.id}`).trim();
          return id ? { value: id, label } : null;
        }
        const s = String(c ?? "").trim();
        return s ? { value: s, label: s } : null;
      })
      .filter(Boolean);
  }, [convocationEntities, convocations]);

  const deputyIdNum = React.useMemo(() => {
    const n = Number(deputyId);
    const result = Number.isFinite(n) && n > 0 ? n : null;
    console.log("[AdminDeputyEditor] deputyIdNum:", { deputyId, n, result });
    return result;
  }, [deputyId]);

  const committeesMerged = React.useMemo(
    () => (Array.isArray(committees) ? committees : []),
    [committees]
  );
  const refreshCommitteeData = React.useCallback(() => {
    reload();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("khural:admin:reload"));
    }
  }, [reload]);

  const [participationConvocationId, setParticipationConvocationId] = React.useState("all");
  const [participationCommitteeId, setParticipationCommitteeId] = React.useState(null);
  const [participationRole, setParticipationRole] = React.useState("Член комитета");

  const committeesForSelectedConvocation = React.useMemo(() => {
    const list = Array.isArray(committeesMerged) ? committeesMerged : [];
    // Показываем ВСЕ комитеты независимо от выбранного созыва
    // Выбранный созыв будет использоваться только для добавления участия
    console.log("[AdminDeputyEditor] committeesForSelectedConvocation:", list.length);
    return list;
  }, [committeesMerged]);

  const myCommitteeMemberships = React.useMemo(() => {
    if (!deputyIdNum) return [];
    const list = Array.isArray(committeesMerged) ? committeesMerged : [];
    const out = [];
    for (const c of list) {
      const members = Array.isArray(c?.members) ? c.members : [];
      const found = members.find((m) => Number(m?.personId) === deputyIdNum || Number(m?.person?.id) === deputyIdNum);
      if (found) out.push({ committee: c, member: found });
    }
    return out;
  }, [committeesMerged, deputyIdNum]);

  const resolveApiCommittee = React.useCallback(async (committee) => {
    const apiRows = await CommitteesApi.list({ all: true });
    const committeeId = String(committee?.id ?? "");
    const committeeName = String(committee?.name || committee?.title || "").replace(/\s+/g, " ").trim().toLowerCase();
    let apiCommittee = apiRows.find((row) => String(row?.id ?? "") === committeeId);

    if (!apiCommittee && committeeName) {
      const committeeConvocation = getConvocationNumber(
        committee?.convocationComittees ?? committee?.convocation ?? committee?.convocationId ?? committee?.convocation_id
      );
      apiCommittee = apiRows.find((row) => {
        if (String(row?.name || row?.title || "").replace(/\s+/g, " ").trim().toLowerCase() !== committeeName) {
          return false;
        }
        return (
          !committeeConvocation ||
          getConvocationNumber(row?.convocationComittees ?? row?.convocation ?? row?.convocationId) === committeeConvocation
        );
      });
    }

    if (apiCommittee?.id != null) return apiCommittee;
    if (!committeeName) throw new Error("У комитета отсутствует название");

    const convocationValue =
      committee?.convocation?.id ??
      committee?.convocationComittees?.id ??
      committee?.convocationId ??
      committee?.convocation_id ??
      (participationConvocationId !== "all" ? participationConvocationId : null);
    let convocationId = convocationValue;

    if (convocationValue != null && convocationValue !== "") {
      const ordinal = getConvocationNumber(convocationValue);
      const apiConvocations = await ConvocationsApi.list({ activeOnly: false });
      let apiConvocation = apiConvocations.find(
        (row) =>
          String(row?.id ?? "") === String(convocationValue) ||
          (ordinal && getConvocationNumber(row) === ordinal)
      );

      if (!apiConvocation && ordinal) {
        const fallback = convocations.find((row) => getConvocationNumber(row) === ordinal);
        if (!fallback) throw new Error(`Созыв ${ordinal} отсутствует в списке`);

        const created = await ConvocationsApi.create({
          name: fallback.name || `Созыв ${ordinal}`,
          description: fallback.description || "",
          isActive: fallback.isActive !== false,
          is_active: fallback.isActive !== false,
        });
        apiConvocation =
          created?.data?.id != null
            ? created.data
            : created?.id != null
              ? created
              : (await ConvocationsApi.list({ activeOnly: false })).find(
                  (row) => getConvocationNumber(row) === ordinal
                );
        if (apiConvocation?.id == null) {
          throw new Error(`API не вернул ID созыва ${ordinal}`);
        }
      }

      convocationId = apiConvocation?.id ?? convocationValue;
    }

    const payload = {
      name: String(committee.name || committee.title).trim(),
      isActive: committee.isActive !== false,
    };
    if (convocationId != null && convocationId !== "") {
      const numericConvocationId = Number(convocationId);
      if (!Number.isInteger(numericConvocationId) || numericConvocationId <= 0) {
        throw new Error("Созыв должен быть сохранён в API перед созданием комитета");
      }
      payload.convocationId = numericConvocationId;
    }
    const created = await CommitteesApi.create(payload);
    apiCommittee =
      created?.data?.id != null
        ? created.data
        : created?.id != null
          ? created
          : null;
    if (apiCommittee?.id == null) {
      apiCommittee = (await CommitteesApi.list({ all: true })).find(
        (row) => String(row?.name || row?.title || "").replace(/\s+/g, " ").trim().toLowerCase() === committeeName
      );
    }
    if (apiCommittee?.id == null) {
      throw new Error("Сервер API не вернул ID созданного комитета");
    }
    return apiCommittee;
  }, [convocations, participationConvocationId]);

  const upsertMembershipLocal = React.useCallback(async () => {
    if (!canWrite) {
      message.error("Нет прав доступа");
      return;
    }
    if (!deputyIdNum) {
      message.error("Для участия нужен сохранённый депутат (ID)");
      return;
    }
    const selectedId = String(participationCommitteeId || "");
    const committee = committeesMerged.find((item) => String(item?.id ?? "") === selectedId);
    if (!committee) {
      message.error("Комитет не найден");
      return;
    }

    try {
      let apiCommittee = await resolveApiCommittee(committee);
      if (!Array.isArray(apiCommittee.members)) {
        const details = await CommitteesApi.getById(String(apiCommittee.id));
        apiCommittee = { ...apiCommittee, ...details };
      }
      if (!Array.isArray(apiCommittee.members)) {
        throw new Error("Сервер API не вернул состав комитета; изменения не сохранены");
      }
      const members = Array.isArray(apiCommittee.members) ? apiCommittee.members : [];
      const existingIndex = members.findIndex(
        (member) => Number(member?.personId) === deputyIdNum || Number(member?.person?.id) === deputyIdNum
      );
      const role = String(participationRole || "").trim() || "Член комитета";
      const nextMembers = members.map((member, index) => {
        const memberRole = String(member?.role || "").trim();
        if (!memberRole) {
          throw new Error("У существующего участника отсутствует роль; состав не изменён");
        }
        const personId = Number(member?.personId ?? member?.person?.id);
        const name = String(member?.name || member?.person?.fullName || member?.person?.name || "").trim();
        if ((!Number.isInteger(personId) || personId <= 0) && !name) {
          throw new Error("У существующего участника отсутствует ID депутата или имя; состав не изменён");
        }
        return {
          ...(Number.isInteger(personId) && personId > 0 ? { personId } : {}),
          ...(name ? { name } : {}),
          role: memberRole,
          order: Number.isFinite(Number(member?.order)) ? Number(member.order) : index,
        };
      });
      const nextMember = {
        personId: deputyIdNum,
        role,
        order: existingIndex >= 0
          ? (nextMembers[existingIndex]?.order ?? existingIndex)
          : nextMembers.length,
      };
      if (existingIndex >= 0) nextMembers[existingIndex] = nextMember;
      else nextMembers.push(nextMember);
      await CommitteesApi.patch(String(apiCommittee.id), { members: nextMembers });

      const convocationId =
        committee?.convocation?.id ??
        committee?.convocationComittees?.id ??
        committee?.convocationId ??
        committee?.convocation_id ??
        (participationConvocationId !== "all" ? participationConvocationId : null);
      if (convocationId != null && convocationId !== "") {
        const currentConvocationIds = Array.isArray(form.getFieldValue("convocationIds"))
          ? form.getFieldValue("convocationIds").map(String)
          : [];
        if (!currentConvocationIds.includes(String(convocationId))) {
          form.setFieldValue("convocationIds", [...currentConvocationIds, String(convocationId)]);
        }
      }
      const currentCommitteeIds = Array.isArray(form.getFieldValue("committeeIds"))
        ? form.getFieldValue("committeeIds").map(String)
        : [];
      if (!currentCommitteeIds.includes(String(apiCommittee.id))) {
        form.setFieldValue("committeeIds", [...currentCommitteeIds, String(apiCommittee.id)]);
      }
      refreshCommitteeData();
      message.success("Участие сохранено в API");
    } catch (error) {
      message.error(error?.message || "Не удалось сохранить участие в комитете через API");
    }
  }, [
    canWrite,
    committeesMerged,
    deputyIdNum,
    form,
    message,
    participationCommitteeId,
    participationRole,
    participationConvocationId,
    refreshCommitteeData,
    resolveApiCommittee,
  ]);

  const removeMembershipLocal = React.useCallback(async (committeeIdToUpdate) => {
    if (!canWrite || !deputyIdNum) return;
    const committee = committeesMerged.find(
      (item) => String(item?.id ?? "") === String(committeeIdToUpdate || "")
    );
    if (!committee) return;

    try {
      let apiCommittee = await resolveApiCommittee(committee);
      if (!Array.isArray(apiCommittee.members)) {
        const details = await CommitteesApi.getById(String(apiCommittee.id));
        apiCommittee = { ...apiCommittee, ...details };
      }
      const member = (Array.isArray(apiCommittee.members) ? apiCommittee.members : []).find(
        (item) => Number(item?.personId) === deputyIdNum || Number(item?.person?.id) === deputyIdNum
      );
      if (member?.id == null) {
        throw new Error("Сервер API не вернул ID участия депутата в комитете");
      }
      await CommitteesApi.removeMember(String(apiCommittee.id), String(member.id));

      const currentCommitteeIds = Array.isArray(form.getFieldValue("committeeIds"))
        ? form.getFieldValue("committeeIds").map(String)
        : [];
      form.setFieldValue(
        "committeeIds",
        currentCommitteeIds.filter((id) => id !== String(apiCommittee.id))
      );
      refreshCommitteeData();
      message.success("Участие в комитете удалено");
    } catch (error) {
      message.error(error?.message || "Не удалось удалить участие через API");
    }
  }, [canWrite, committeesMerged, deputyIdNum, form, message, refreshCommitteeData, resolveApiCommittee]);

  const refreshLookups = React.useCallback(async () => {
    setLookupBusy(true);
    try {
      const [fs, ds, convs] = await Promise.all([
        PersonsApi.listFactionsAll().catch(() => []),
        PersonsApi.listDistrictsAll().catch(() => []),
        ConvocationsApi.list({ activeOnly: false }).catch(() => []),
      ]);
      setFactionEntities(Array.isArray(fs) ? fs : []);
      setDistrictEntities(Array.isArray(ds) ? ds : []);
      setConvocationEntities(Array.isArray(convs) ? convs : []);
    } finally {
      setLookupBusy(false);
    }
  }, []);

  React.useEffect(() => {
    refreshLookups();
  }, [refreshLookups]);

  const isActive = Form.useWatch("isActive", form);
  
  React.useEffect(() => {
    if (isDeceased) {
      form.setFieldValue("mandateEnded", true);
      form.setFieldValue("isActive", false);
    }
  }, [isDeceased, form]);
  
  React.useEffect(() => {
    if (isActive === false) {
      form.setFieldValue("mandateEnded", true);
    }
  }, [isActive, form]);

  const normKey = React.useCallback((v) => {
    return String(v || "")
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }, []);

  const findEntityByName = React.useCallback(
    (list, name) => {
      const n = normKey(name);
      if (!n) return null;
      const arr = Array.isArray(list) ? list : [];
      return arr.find((x) => normKey(x?.name) === n) || null;
    },
    [normKey]
  );

  const ensureFaction = React.useCallback(
    async (name) => {
      const s = String(name || "").trim();
      if (!s) return null;
      const found = findEntityByName(factionEntities, s);
      if (found) return found;
      if (!canWrite) return null;
      await PersonsApi.createFaction({ name: s });
      await refreshLookups();
      return findEntityByName(factionEntities, s);
    },
    [canWrite, factionEntities, findEntityByName, refreshLookups]
  );

  const ensureDistrict = React.useCallback(
    async (name) => {
      const s = String(name || "").trim();
      if (!s) return null;
      const found = findEntityByName(districtEntities, s);
      if (found) return found;
      if (!canWrite) return null;
      await PersonsApi.createDistrict({ name: s });
      await refreshLookups();
      return findEntityByName(districtEntities, s);
    },
    [canWrite, districtEntities, findEntityByName, refreshLookups]
  );

  const enrichRelations = React.useCallback(
    async (raw) => {
      const body = raw && typeof raw === "object" ? { ...raw } : {};

      // Explicitly preserve status fields as booleans
      body.mandateEnded = Boolean(body.mandateEnded);
      body.isDeceased = Boolean(body.isDeceased);
      body.isActive = !body.mandateEnded && !body.isDeceased;
      if (body.isDeceased) {
        body.mandateEnded = true;
        body.isActive = false;
      }
      if (!body.isActive) {
        body.mandateEnded = true;
      }

      // factionIds
      const factionName = String(body.faction || "").trim();
      if (factionName) {
        const f = await ensureFaction(factionName).catch(() => null);
        if (f?.id) body.factionIds = [String(f.id)];
      }

      // districtIds
      const districtName = String(body.electoralDistrict || "").trim();
      if (districtName) {
        const d = await ensureDistrict(districtName).catch(() => null);
        if (d?.id) body.districtIds = [String(d.id)];
      }

      // convocationIds (multi) - prefer IDs from UI
      if (Array.isArray(body.convocationIds)) {
        body.convocationIds = body.convocationIds.map(String).filter(Boolean);
      } else if (Array.isArray(body.convocation_ids)) {
        body.convocationIds = body.convocation_ids.map(String).filter(Boolean);
      }

      // committeeIds (multi) - сохраняем как есть, если это массив ID
      if (Array.isArray(body.committeeIds)) {
        body.committeeIds = body.committeeIds.map(String).filter(Boolean);
      }

      return body;
    },
    [ensureFaction, ensureDistrict]
  );

  React.useEffect(() => {
    if (mode !== "edit") return;
    const id = String(deputyId || "");
    if (!id) return;
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const fromApi = await PersonsApi.getById(id).catch(() => null);
        const fromLocal = getLocalDeputyById(deputiesRef.current, id);
        const ov = readDeputiesOverrides();
        const patch = ov?.updatedById && typeof ov.updatedById === "object" ? ov.updatedById[String(id)] : null;
        // База — локальный список (биография, контакты из DataContext); поверх — непустые поля из API, затем patch
        let base = fromLocal && typeof fromLocal === "object" ? { ...fromLocal } : (fromApi || fromLocal || patch);
        if (fromApi && typeof fromApi === "object") {
          for (const k of Object.keys(fromApi)) {
            const v = fromApi[k];
            if (v !== undefined && v !== null && (typeof v !== "string" || v.trim() !== "")) {
              base[k] = v;
            }
          }
        }
        let src = patch && base && typeof base === "object" ? { ...base, ...patch } : base;
        // 1) Биография из persons_info (deputaty.json, deputaty_vseh_sozyvov.json) — те же данные, что на странице «Депутаты»
        if (src && typeof src === "object") {
          const name = src.name || src.fullName || src.full_name || "";
          const fromPersonsInfo = await loadBiographyFromPersonsInfo(id, name, src.externalId);
          if (!alive) return;
          if (fromPersonsInfo) {
            if (!src.biography && fromPersonsInfo.biography) src.biography = fromPersonsInfo.biography;
            if (!src.bio && fromPersonsInfo.bio) src.bio = fromPersonsInfo.bio;
            if (!src.description && fromPersonsInfo.description) src.description = fromPersonsInfo.description;
            if (!src.receptionSchedule && fromPersonsInfo.receptionSchedule) src.receptionSchedule = fromPersonsInfo.receptionSchedule;
            if (!src.reception && fromPersonsInfo.reception) src.reception = fromPersonsInfo.reception;
          }
        }
        // 2) Данные из /data/deputies.json по id или по имени
        if (src && typeof src === "object") {
          try {
            const localList = await fetch("/data/deputies.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
            const arr = Array.isArray(localList) ? localList : [];
            const byId = arr.find((d) => String(d?.id ?? "") === id);
            const name = src.name || src.fullName || src.full_name || "";
            const byName = name ? arr.find((d) => String(d?.name ?? "").trim().toLowerCase() === String(name).trim().toLowerCase()) : null;
            const fromJson = byId || byName;
            if (fromJson && typeof fromJson === "object") {
              const fill = (key, keys) => {
                const val = keys.reduce((v, k) => v ?? fromJson[k], undefined);
                if (val !== undefined && val !== null && (typeof val !== "string" || val.trim() !== "")) {
                  src[key] = src[key] ?? val;
                }
              };
              fill("biography", ["biography", "bio", "description"]);
              fill("bio", ["bio", "biography", "description"]);
              fill("description", ["description", "biography", "bio"]);
              fill("receptionSchedule", ["receptionSchedule", "reception_schedule", "reception", "schedule"]);
              if (fromJson.contacts && typeof fromJson.contacts === "object") {
                if (!src.contacts) src.contacts = {};
                src.contacts.phone = src.contacts?.phone || fromJson.contacts.phone || "";
                src.contacts.email = src.contacts?.email || fromJson.contacts.email || "";
              }
              fill("address", ["address"]);
            }
          } catch (_) {}
          if (!alive) return;
        }
        // 3) Обогащение из DataContext (по externalId и имени) — фото, контакты, биография
        if (src && typeof src === "object" && (src.name || src.fullName || src.full_name || src.externalId != null || src.id)) {
          const forEnrich = { ...src, name: src.name || src.fullName || src.full_name };
          src = await enrichDeputyFromPersonInfo(forEnrich);
          if (!alive) return;
        }
        if (!alive) return;
        
        // 4) Применяем localStorage overrides ПОСЛЕ всех enrichment шагов для критичных полей
        if (patch && typeof patch === "object") {
          // Сохраняем convocationIds из overrides (пользовательские изменения)
          if (Array.isArray(patch.convocationIds)) {
            src.convocationIds = patch.convocationIds;
          }
          // Сохраняем другие важные поля из overrides
          if (patch.faction !== undefined) src.faction = patch.faction;
          if (patch.electoralDistrict !== undefined) src.electoralDistrict = patch.electoralDistrict;
          if (Array.isArray(patch.committeeIds)) {
            src.committeeIds = patch.committeeIds;
          }
        }

        // 5) Тип структуры и роль: в API Person таких полей нет — берём из настроек сайта
        const storedStructureRoles = await loadDeputyStructureRoles().catch(() => ({}));
        if (!alive) return;
        const storedRole = storedStructureRoles[String(id)] || {};
        if (src && typeof src === "object") {
          if (!src.structureType && storedRole.structureType) src.structureType = storedRole.structureType;
          if (!src.role && storedRole.role) src.role = storedRole.role;
          if (!src.structureSubdivision && (storedRole.subdivision || storedRole.unit)) {
            src.structureSubdivision = storedRole.subdivision || storedRole.unit;
          }
        }
        // Запоминаем исходный объект графика приёма, чтобы не потерять его поля при сохранении
        const receptionSource = src?.receptionSchedule ?? src?.reception_schedule ?? null;
        originalReceptionRef.current =
          receptionSource && typeof receptionSource === "object" && !Array.isArray(receptionSource)
            ? receptionSource
            : null;

        const normalized = normalizeInitial(src);
        form.setFieldsValue(normalized);
        // Если созывы не заданы в API/overrides — подставляем из deputy_convocation_mapping.json по ФИО
        if (
          (!Array.isArray(normalized.convocationIds) || normalized.convocationIds.length === 0) &&
          normalized.fullName &&
          String(normalized.fullName).trim()
        ) {
          // Созывы всегда берём из API-справочника (актуальные ID), а не из строк DataContext.
          const convList = await ConvocationsApi.list({ activeOnly: false }).catch(() => []);
          if (!alive) return;
          if (Array.isArray(convList) && convList.length > 0) {
            try {
              const mapping = await fetch("/data/deputy_convocation_mapping.json")
                .then((r) => (r.ok ? r.json() : {}))
                .catch(() => ({}));
              const order = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
              const byName = new Map();
              for (const conv of order) {
                const names = Array.isArray(mapping[conv]) ? mapping[conv] : [];
                for (const n of names) {
                  const key = String(n ?? "").replace(/\s+/g, " ").trim().toLowerCase();
                  if (!key) continue;
                  if (!byName.has(key)) byName.set(key, []);
                  const arr = byName.get(key);
                  if (!arr.includes(conv)) arr.push(conv);
                }
              }
              const key = String(normalized.fullName).replace(/\s+/g, " ").trim().toLowerCase();
              const convTokens = byName.get(key);
              if (convTokens && convTokens.length > 0) {
                const resolvedIds = [];
                for (const token of convTokens) {
                  const c = convList.find((it) => getConvocationNumber(it) === token);
                  if (c && c.id != null) resolvedIds.push(String(c.id));
                }
                if (resolvedIds.length > 0 && alive) form.setFieldValue("convocationIds", resolvedIds);
              }
            } catch (_) {}
          }
        }
        // Извлекаем текущее фото для отображения (та же логика, что в Government.jsx)
        const currentPhoto = normalizeFilesUrl(
          pickFirstLink(src?.image) ||
            pickFirstLink(src?.photo) ||
            pickFirstLink(src?.avatar) ||
            pickFirstLink(src?.media) ||
            pickFirstLink(src?.files) ||
            pickFirstLink(src?.attachments) ||
            String(src?.photoUrl || src?.photo_url || "").trim() ||
            (src?.imageId || src?.image_id || src?.photoId || src?.photo_id
              ? `/files/v2/${String(src?.imageId || src?.image_id || src?.photoId || src?.photo_id).trim()}`
              : "")
        );
        setCurrentPhotoUrl(currentPhoto);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [mode, deputyId, form]);

  // Загружаем committeeIds из текущего участия в комитетах после загрузки данных
  React.useEffect(() => {
    if (mode !== "edit" || !deputyIdNum) return;
    const committeeIdsFromMemberships = myCommitteeMemberships.map(({ committee: c }) => String(c?.id ?? ""));
    if (committeeIdsFromMemberships.length > 0) {
      form.setFieldValue("committeeIds", committeeIdsFromMemberships);
    }
  }, [mode, deputyIdNum, myCommitteeMemberships, form]);

  React.useEffect(() => {
    if (!structureType) return;
    const allowed = new Set((ROLE_OPTIONS_BY_STRUCTURE[structureType] || []).map((o) => o.value));
    const current = form.getFieldValue("role");
    if (current && !allowed.has(current)) form.setFieldValue("role", undefined);
    const allowedSubdivisions = new Set(
      (structureType === "apparatus"
        ? APPARATUS_SUBDIVISION_OPTIONS
        : structureType === "committee"
          ? toOptions((Array.isArray(committees) ? committees : []).map((c) => entityTitle(c)).filter(Boolean))
          : structureType === "commission"
            ? toOptions((Array.isArray(commissions) ? commissions : []).map((c) => entityTitle(c)).filter(Boolean))
            : toOptions(STATIC_SUBDIVISION_OPTIONS[structureType] || [])
      ).map((o) => o.value)
    );
    const sub = form.getFieldValue("structureSubdivision");
    // Сбрасываем подгруппу только если у новой структуры она недоступна.
    if (sub && allowedSubdivisions.size > 0 && !allowedSubdivisions.has(sub)) {
      form.setFieldValue("structureSubdivision", undefined);
    }
  }, [structureType, committees, commissions, form]);

  const clearOverridesUpdate = React.useCallback((id) => {
    const key = String(id || "");
    if (!key) return;
    const next = readDeputiesOverrides();
    const updatedById = next.updatedById && typeof next.updatedById === "object" ? next.updatedById : {};
    delete updatedById[key];
    writeDeputiesOverrides({
      ...next,
      updatedById,
    });
  }, []);

  const onSave = async () => {
    if (!canWrite) return;
    setSaving(true);
    try {
      const values = await form.validateFields();
      // committeeIds не привязано к видимому Form.Item — берём значение из стора формы.
      const committeeIds = form.getFieldValue("committeeIds");
      const receptionValue = values.receptionSchedule;
      // Если у графика приёма в API были доп. поля (descriptionReception и т.д.) — сохраняем их.
      // При пустом значении отправляем null, чтобы старый текст затирался (PATCH merge не стирает поля).
      const receptionSchedule =
        originalReceptionRef.current && typeof receptionValue === "string"
          ? receptionValue.trim()
            ? { ...originalReceptionRef.current, notes: receptionValue }
            : null
          : receptionValue;
      const bodyRaw = {
        ...values,
        committeeIds: Array.isArray(committeeIds) ? committeeIds : [],
        receptionSchedule,
        // The API stores biography in its description field.
        description: values.biography || "",
        bio: undefined,
      };
      const body = await enrichRelations(bodyRaw);

      const persistStructureRole = async (personId) => {
        if (!personId) return;
        try {
          await saveDeputyStructureRole(personId, {
            structureType: values.structureType,
            role: values.role,
            subdivision: values.structureSubdivision,
          });
        } catch (e) {
          message.warning(
            `Тип структуры/роль не сохранены: ${e?.message || "ошибка API"}`
          );
        }
      };

      if (mode === "create") {
        const created = await PersonsApi.create(toPersonsApiBody(body));
        const id = created?.id ?? created?._id ?? created?.personId;
        await persistStructureRole(id);
        if (photoFile && id) {
          try {
            await PersonsApi.uploadMedia(id, photoFile);
          } catch (e) {
            message.error(`Депутат создан, но фото не загружено: ${e?.message || "ошибка API"}`);
          }
        } else if (photoFile) {
          message.warning("Депутат создан, но сервер не вернул ID для загрузки фото");
        }
        message.success("Депутат создан");
        reload();
        navigate("/admin/deputies");
        return;
      }

      const id = String(deputyId || "");
      if (!id) throw new Error("Не удалось определить ID депутата");
      await PersonsApi.patch(id, toPersonsApiBody(body));
      clearOverridesUpdate(id);
      await persistStructureRole(id);
      if (photoFile) {
        try {
          await PersonsApi.uploadMedia(id, photoFile);
          const updated = await PersonsApi.getById(id).catch(() => null);
          if (updated) {
            const newPhoto = normalizeFilesUrl(
              pickFirstLink(updated?.image) ||
                pickFirstLink(updated?.photo) ||
                pickFirstLink(updated?.avatar) ||
                String(updated?.photoUrl || updated?.photo_url || "").trim() ||
                (updated?.imageId || updated?.image_id
                  ? `/files/v2/${String(updated?.imageId || updated?.image_id).trim()}`
                  : "")
            );
            setCurrentPhotoUrl(newPhoto);
          }
        } catch (e) {
          message.error(`Данные депутата сохранены, но фото не загружено: ${e?.message || "ошибка API"}`);
          reload();
          return;
        }
      }
      message.success("Депутат обновлён");
      reload();
      navigate("/admin/deputies");
    } catch (e) {
      message.error(e?.message || "Не удалось сохранить депутата в API");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-deputy-editor">
      <div className="admin-deputy-editor__hero">
        <div className="admin-deputy-editor__hero-row">
          <div className="admin-deputy-editor__hero-left">
            <div className="admin-deputy-editor__kicker">Депутаты</div>
            <div className="admin-deputy-editor__title">
              {mode === "create" ? "Создание депутата" : "Редактирование депутата"}
            </div>
            {mode === "edit" && fullNameValue ? (
              <div className="admin-deputy-editor__subtitle">{String(fullNameValue)}</div>
            ) : null}
          </div>
          <div className="admin-deputy-editor__hero-actions">
            <Button onClick={() => navigate("/admin/deputies")}>Отмена</Button>
            <Button type="primary" onClick={onSave} disabled={!canWrite} loading={saving}>
              Сохранить
            </Button>
          </div>
        </div>
      </div>

      <Form
        layout="vertical"
        form={form}
        initialValues={{
          biography: "",
          structureType: undefined,
          role: undefined,
          convocationIds: [],
          committeeIds: [],
          mandateEnded: false,
          isDeceased: false,
          isActive: true,
        }}
      >
        <div className="admin-deputy-editor__grid">
          <div className="admin-card">
            <div className="admin-deputy-editor__section-title">Основное</div>
            <Form.Item label="ФИО" name="fullName" rules={[{ required: true, message: "Укажите ФИО" }]}>
              <Input disabled={loading || saving} />
            </Form.Item>
            <div className="admin-split">
              <Form.Item label="Фракция" name="faction">
                <Select
                  disabled={loading || saving}
                  placeholder="Выберите фракцию"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  options={(Array.isArray(factionOptions) ? factionOptions : [])
                    .filter((x) => x && String(x).trim() !== "")
                    .map((x) => ({ value: String(x), label: String(x) }))}
                  dropdownRender={(menu) => (
                    <div>
                      {menu}
                      <div style={{ padding: 8, borderTop: "1px solid #f0f0f0" }}>
                        <Button type="dashed" block onClick={() => setNewFactionOpen(true)} disabled={!canWrite}>
                          + Добавить новую фракцию
                        </Button>
                      </div>
                    </div>
                  )}
                />
              </Form.Item>
              <Form.Item label="Округ" name="electoralDistrict">
                <Select
                  disabled={loading || saving}
                  placeholder="Выберите округ"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  options={(Array.isArray(districtOptions) ? districtOptions : [])
                    .filter((x) => x && String(x).trim() !== "")
                    .map((x) => ({ value: String(x), label: String(x) }))}
                  dropdownRender={(menu) => (
                    <div>
                      {menu}
                      <div style={{ padding: 8, borderTop: "1px solid #f0f0f0" }}>
                        <Button type="dashed" block onClick={() => setNewDistrictOpen(true)} disabled={!canWrite}>
                          + Добавить округ
                        </Button>
                      </div>
                    </div>
                  )}
                />
              </Form.Item>
            </div>
          </div>

          {false && mode === "edit" ? (
            <div className="admin-card">
              <div className="admin-deputy-editor__section-title">Участие в комитетах</div>
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ opacity: 0.75, fontSize: 13, lineHeight: 1.45 }}>
                  Выберите созыв → комитет → роль, чтобы добавить участие депутата.
                </div>
                
                {/* Проверка: есть ли комитеты */}
                {committeesMerged.length === 0 ? (
                  <div style={{ 
                    padding: 12, 
                    background: "#fff7e6", 
                    border: "1px solid #ffd591",
                    borderRadius: 8,
                    fontSize: 13,
                    color: "#d46b08"
                  }}>
                    <AlertIcon size={14} /> Комитеты не загружены. Проверьте, существует ли файл /data/committees.json или доступен ли API комитетов.
                  </div>
                ) : null}

                <div className="admin-split">
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Созыв</div>
                    <Select
                      value={participationConvocationId}
                      onChange={setParticipationConvocationId}
                      disabled={saving || loading}
                      options={[
                        { value: "all", label: "Все созывы" },
                        ...(Array.isArray(convocations) ? convocations : []).map((c) => {
                          // Поддерживаем оба формата: строки и объекты
                          if (typeof c === "string") {
                            return { value: c, label: getConvocationOptionLabel(c) };
                          }
                          if (c && typeof c === "object") {
                            const id = String(c.id ?? c.name ?? "");
                            return { value: id, label: getConvocationOptionLabel(c) };
                          }
                          return null;
                        }).filter((c) => c && c.value),
                      ]}
                    />
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Комитет</div>
                    <Select
                      value={participationCommitteeId}
                      onChange={setParticipationCommitteeId}
                      disabled={saving || loading}
                      placeholder="Выберите комитет"
                      showSearch
                      optionFilterProp="label"
                      options={(Array.isArray(committeesForSelectedConvocation) ? committeesForSelectedConvocation : [])
                        .map((c) => ({
                          value: String(c?.id),
                          label: String(c?.name || c?.title || `Комитет ${c?.id}`),
                        }))}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>Роль</div>
                  <Select
                    value={participationRole}
                    onChange={setParticipationRole}
                    disabled={saving || loading}
                    options={[
                      { value: "Председатель комитета", label: "Председатель комитета" },
                      { value: "Заместитель председателя комитета", label: "Заместитель председателя" },
                      { value: "Член комитета", label: "Член комитета" },
                    ]}
                  />
                </div>

                <Button
                  type="primary"
                  disabled={!canWrite}
                  onClick={upsertMembershipLocal}
                  style={{ color: "#fff" }}
                >
                  Добавить / обновить участие
                </Button>

                <div style={{ marginTop: 6, fontWeight: 800 }}>Текущее участие</div>
                {myCommitteeMemberships.length ? (
                  <div style={{ display: "grid", gap: 10 }}>
                    {myCommitteeMemberships.map(({ committee: c, member: m }) => {
                      return (
                        <div
                          key={String(c?.id)}
                          style={{
                            border: "1px solid rgba(10, 31, 68, 0.08)",
                            borderRadius: 12,
                            padding: 12,
                            background: "rgba(255,255,255,0.55)",
                            display: "grid",
                            gap: 8,
                          }}
                        >
                          <div style={{ fontWeight: 900 }}>{c?.name || c?.title || "Комитет"}</div>
                          <div style={{ opacity: 0.8 }}>
                            <strong>Роль:</strong> {String(m?.role || "—")}
                          </div>
                          <Button
                            danger
                            disabled={!canWrite}
                            onClick={() => removeMembershipLocal(String(c?.id))}
                          >
                            Удалить из комитета
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ opacity: 0.65 }}>Пока не добавлено</div>
                )}
              </div>
            </div>
          ) : null}

          <div className="admin-card">
            <div className="admin-deputy-editor__section-title">Статус</div>
            <div className="admin-split">
              <Form.Item
                label="Созывы"
                name="convocationIds"
                tooltip="Выберите один или несколько созывов, в которых участвует депутат."
              >
                <Select
                  disabled={loading || saving || lookupBusy}
                  mode="multiple"
                  placeholder="Выберите созывы"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  options={convocationOptions}
                />
              </Form.Item>
              <Form.Item label="Тип структуры" name="structureType">
                <Select disabled={loading || saving} placeholder="Выберите тип структуры" allowClear>
                  {STRUCTURE_TYPE_OPTIONS.map((opt) => (
                    <Select.Option key={opt.value} value={opt.value}>
                      {opt.label}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
            </div>
            <div className="admin-split" style={{ marginTop: 6 }}>
              <Form.Item name="mandateEnded" valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox disabled={loading || saving}>Созыв завершен (прекратил полномочия)</Checkbox>
              </Form.Item>
        
            </div>
            {structureType ? (
              <Form.Item label="Роль" name="role">
                <Select disabled={loading || saving} placeholder="Выберите роль" allowClear>
                  {(ROLE_OPTIONS_BY_STRUCTURE[structureType] || []).map((opt) => (
                    <Select.Option key={opt.value} value={opt.value}>
                      {opt.label}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
            ) : null}
            {subdivisionOptions.length > 0 ? (
              <Form.Item
                label={subdivisionLabel}
                name="structureSubdivision"
                tooltip="Выберите конкретную подгруппу/подразделение. Это определяет, где депутат появится на сайте."
              >
                <Select
                  disabled={loading || saving}
                  placeholder={subdivisionPlaceholder}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  options={subdivisionOptions}
                />
              </Form.Item>
            ) : null}
            {/* Комитеты задаются через блок "Участие в комитетах" (созыв → комитет → роль) */}
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-deputy-editor__section-title">Биография</div>
          <Form.Item
            label="Биография"
            name="biography"
            tooltip="Любой HTML: p, h1-h6, strong/em, ul/ol/li, a, img и т.д. Сохраняется как есть."
          >
            <TinyMCEEditor
              height={400}
              disabled={loading || saving}
              placeholder="Биография..."
            />
          </Form.Item>
        </div>

        <div className="admin-deputy-editor__grid">
          <div className="admin-card">
            <div className="admin-deputy-editor__section-title">Контакты</div>
            <div className="admin-split">
              <Form.Item label="Электронная почта" name="email">
                <Input type="email" disabled={loading || saving} />
              </Form.Item>
              <Form.Item label="Телефон" name="phoneNumber">
                <Input disabled={loading || saving} />
              </Form.Item>
            </div>
            <Form.Item label="Адрес" name="address">
              <Input.TextArea disabled={loading || saving} autoSize={{ minRows: 2, maxRows: 4 }} />
            </Form.Item>
          </div>

          <div className="admin-card">
            <div className="admin-deputy-editor__section-title">Приём граждан</div>
            <Form.Item
              label="График приема граждан"
              name="receptionSchedule"
              tooltip="Описание"
            >
              <TinyMCEEditor
                height={300}
                disabled={loading || saving}
                placeholder="<p>Пн–Пт: 09:00–18:00</p>\n<p>Сб: 10:00–14:00</p>"
              />
            </Form.Item>
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-deputy-editor__section-title">Фото</div>
          <Form.Item
            label="Фото"
            tooltip="Фото загружается через API /persons/{id}/media (после сохранения)"
          >
            {currentPhotoUrl && !photoFile ? (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13, marginBottom: 8, opacity: 0.7 }}>Текущее фото:</div>
                <img
                  src={currentPhotoUrl}
                  alt="Текущее фото депутата"
                  style={{
                    maxWidth: 200,
                    maxHeight: 200,
                    borderRadius: 8,
                    border: "1px solid rgba(0,0,0,0.1)",
                    objectFit: "cover",
                  }}
                  onError={(e) => {
                    e.target.style.display = "none";
                  }}
                />
              </div>
            ) : null}
            <Upload
              accept="image/*"
              maxCount={1}
              beforeUpload={(file) => {
                setPhotoFile(file);
                setCurrentPhotoUrl(URL.createObjectURL(file));
                return false;
              }}
              showUploadList={true}
              onRemove={() => {
                setPhotoFile(null);
                // Очищаем превью нового файла, но сохраняем оригинальное фото
                if (mode === "edit" && deputyId) {
                  // Перезагружаем данные, чтобы восстановить оригинальное фото
                  const id = String(deputyId || "");
                  if (id) {
                    PersonsApi.getById(id)
                      .then((data) => {
                        const originalPhoto = normalizeFilesUrl(
                          pickFirstLink(data?.image) ||
                            pickFirstLink(data?.photo) ||
                            String(data?.photoUrl || data?.photo_url || "").trim() ||
                            (data?.imageId || data?.image_id
                              ? `/files/v2/${String(data?.imageId || data?.image_id).trim()}`
                              : "")
                        );
                        setCurrentPhotoUrl(originalPhoto);
                      })
                      .catch(() => {
                        setCurrentPhotoUrl("");
                      });
                  }
                } else {
                  setCurrentPhotoUrl("");
                }
              }}
            >
              <Button disabled={loading || saving}>
                {photoFile ? "Изменить фото" : "Выбрать фото"}
              </Button>
            </Upload>
            <div className="admin-hint">
              Для режима “создать” фото загрузится сразу после создания записи на сервере. Если запись создана локально —
              фото не загрузится, пока не будет синхронизации в API.
            </div>
          </Form.Item>
        </div>
      </Form>

      <Modal
        title="Добавить новую фракцию"
        open={newFactionOpen}
        onCancel={() => {
          setNewFactionOpen(false);
          setNewFactionName("");
        }}
        okText="Добавить"
        cancelText="Отмена"
        okButtonProps={{ disabled: !canWrite || !String(newFactionName || "").trim() }}
        onOk={async () => {
          const name = String(newFactionName || "").trim();
          if (!name) return;
          try {
            await PersonsApi.createFaction({ name });
            await refreshLookups();
            setFactions((prev) => {
              const arr = Array.isArray(prev) ? prev : [];
              const next = Array.from(new Set([...arr.map(String), name]));
              return next;
            });
            form.setFieldValue("faction", name);
            message.success("Фракция добавлена");
            setNewFactionOpen(false);
            setNewFactionName("");
          } catch (e) {
            message.error(e?.message || "Не удалось добавить фракцию");
          }
        }}
      >
        <Input
          placeholder="Например: Фракция «Единая Тыва»"
          value={newFactionName}
          onChange={(e) => setNewFactionName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <div className="admin-hint" style={{ marginTop: 8 }}>
          Фракция будет сохранена в API и появится в выпадающем списке.
        </div>
      </Modal>

      <Modal
        title="Добавить округ"
        open={newDistrictOpen}
        onCancel={() => {
          setNewDistrictOpen(false);
          setNewDistrictName("");
        }}
        okText="Добавить"
        cancelText="Отмена"
        okButtonProps={{ disabled: !canWrite || !String(newDistrictName || "").trim() }}
        onOk={async () => {
          const name = String(newDistrictName || "").trim();
          if (!name) return;
          try {
            await PersonsApi.createDistrict({ name });
            await refreshLookups();
            form.setFieldValue("electoralDistrict", name);
            message.success("Округ добавлен");
            setNewDistrictOpen(false);
            setNewDistrictName("");
          } catch (e) {
            message.error(e?.message || "Не удалось добавить округ");
          }
        }}
      >
        <Input
          placeholder="Например: Тере-Холь"
          value={newDistrictName}
          onChange={(e) => setNewDistrictName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <div className="admin-hint" style={{ marginTop: 8 }}>
          Округ будет сохранен в API и появится в выпадающем списке.
        </div>
      </Modal>

      <Modal
        title="Добавить созыв"
        open={newConvocationOpen}
        onCancel={() => {
          setNewConvocationOpen(false);
          setNewConvocationName("");
        }}
        okText="Добавить"
        cancelText="Отмена"
        okButtonProps={{ disabled: !canWrite || !String(newConvocationName || "").trim() }}
        onOk={async () => {
          const name = String(newConvocationName || "").trim();
          if (!name) return;
          try {
            await PersonsApi.createConvocation({ name });
            await refreshLookups();
            const currentConvocations = form.getFieldValue("convocations") || [];
            form.setFieldValue("convocations", [...currentConvocations, name]);
            message.success("Созыв добавлен");
            setNewConvocationOpen(false);
            setNewConvocationName("");
          } catch (e) {
            message.error(e?.message || "Не удалось добавить созыв");
          }
        }}
      >
        <Input
          placeholder="Например: VIII"
          value={newConvocationName}
          onChange={(e) => setNewConvocationName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <div className="admin-hint" style={{ marginTop: 8 }}>
          Созыв будет сохранен в API и появится в выпадающем списке.
        </div>
      </Modal>

      <Modal
        title="Добавить комитет"
        open={newCommitteeOpen}
        onCancel={() => {
          setNewCommitteeOpen(false);
          setNewCommitteeName("");
        }}
        okText="Добав��ть"
        cancelText="Отмена"
        okButtonProps={{ disabled: !canWrite || !String(newCommitteeName || "").trim() }}
        onOk={async () => {
          const name = String(newCommitteeName || "").trim();
          if (!name) return;
          try {
            const key = name.replace(/\s+/g, " ").toLowerCase();
            const apiRows = await CommitteesApi.list({ all: true });
            let newCommittee = apiRows.find(
              (row) => String(row?.name || row?.title || "").replace(/\s+/g, " ").trim().toLowerCase() === key
            );
            if (!newCommittee) {
              const created = await CommitteesApi.create({ name, isActive: true });
              newCommittee = created?.data?.id != null
                ? created.data
                : created?.id != null
                  ? created
                  : null;
            }
            if (newCommittee?.id == null) {
              newCommittee = (await CommitteesApi.list({ all: true })).find(
                (row) => String(row?.name || row?.title || "").replace(/\s+/g, " ").trim().toLowerCase() === key
              );
            }
            if (newCommittee?.id == null) {
              throw new Error("Сервер API не вернул ID созданного комитета");
            }
            const currentCommittees = Array.isArray(form.getFieldValue("committeeIds"))
              ? form.getFieldValue("committeeIds")
              : [];
            const currentIds = currentCommittees.map(String);
            if (!currentIds.includes(String(newCommittee.id))) {
              form.setFieldValue("committeeIds", [...currentCommittees, String(newCommittee.id)]);
            }
            refreshCommitteeData();
            message.success("Комитет сохранён в API");
            setNewCommitteeOpen(false);
            setNewCommitteeName("");
          } catch (e) {
            message.error(e?.message || "Не удалось сохранить комитет в API");
          }
        }}
      >
        <Input
          placeholder="Например: Комитет по экономике"
          value={newCommitteeName}
          onChange={(e) => setNewCommitteeName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <div className="admin-hint" style={{ marginTop: 8 }}>
          Комитет будет сохранён в API и станет доступен другим администраторам.
        </div>
      </Modal>
    </div>
  );
}
