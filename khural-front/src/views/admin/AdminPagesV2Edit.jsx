import React from "react";
import { App, Button, Form, Input, Select, Space, Card } from "antd";
import { PlusOutlined, DeleteOutlined, ArrowUpOutlined, ArrowDownOutlined } from "@ant-design/icons";
import { AboutApi, apiFetch, DocumentsApi } from "../../api/client.js";
import { useData } from "../../context/DataContext.jsx";
import {
  getPageOverrideForPage,
  pickMenuLabelInfo,
  upsertPageOverride,
} from "../../utils/pagesOverrides.js";
import { refreshPagesTree } from "../../utils/cmsPagesTree.js";
import { PAGE_STATUS_OPTIONS, pageStatusOf } from "../../utils/pageStatus.js";
import TinyMCEEditor from "../../components/TinyMCEEditor.jsx";
import ImageUploadField from "../../components/ImageUploadField.jsx";
import VideoUploadField from "../../components/VideoUploadField.jsx";
import DocumentUploadField from "../../components/DocumentUploadField.jsx";
import GalleryUploadField from "../../components/GalleryUploadField.jsx";
import { applyBlockUploads, collectBlockUploads } from "../../utils/cmsImages.js";
import { useTranslation } from "../../hooks/useTranslation.js";
import { FOR_MEDIA_HTML, FOR_MEDIA_SLUG, FOR_MEDIA_TITLE } from "../../content/forMedia.js";
import { HEADER_PARENT_SECTIONS, getHeaderSectionForSlug } from "../../data/sectionMenus.js";
import {
  resolveHeaderParentId,
  syncPageHeaderMenu,
} from "../../utils/headerParentMenu.js";
import BudgetDocumentsEditor from "./BudgetDocumentsEditor.jsx";

function normalizeList(res) {
  if (Array.isArray(res)) return res;
  if (res && typeof res === "object" && Array.isArray(res.items)) return res.items;
  return [];
}

/**
 * Локализованный контент страницы. Бэкенд отдаёт его и в `content`, и в
 * `localizedContent` (в зависимости от endpoint/версии). Берём первый массив,
 * чтобы редактор одинаково работал с обоими форматами ответа.
 */
function getPageContentEntries(page) {
  for (const source of [page?.content, page?.localizedContent]) {
    if (Array.isArray(source) && source.length > 0) return source;
    if (source && typeof source === "object" && source.locale) return [source];
  }
  return [];
}

function buildPageContentEntry({ locale, title, content, existing, blocks }) {
  return {
    locale,
    title: title || "—",
    content: content || "",
    // PATCH /pages/:id обнуляет description, если поле не передано. Сохраняем
    // уже существующее описание, даже если редактор его не показывает.
    ...(existing?.description != null ? { description: existing.description } : {}),
    ...(blocks !== undefined ? { blocks } : {}),
  };
}

async function getPageById(id) {
  // Try the obvious endpoint first
  try {
    return await apiFetch(`/pages/${encodeURIComponent(id)}`, {
      method: "GET",
      auth: true,
      cacheMode: "no-store",
    });
  } catch {
    // Fallback: load list and find
    const all = normalizeList(await apiFetch("/pages", { method: "GET", auth: true, cacheMode: "no-store" }));
    return all.find((p) => String(p.id) === String(id)) || null;
  }
}

const BLOCK_TYPES = [
  { value: "text", label: "Текст", description: "Форматированный текст страницы." },
  { value: "image", label: "Изображение", description: "Одна картинка с подписью." },
  { value: "gallery", label: "Галерея", description: "Несколько изображений в одном блоке." },
  { value: "file", label: "Документ", description: "Ссылка на загруженный или существующий документ." },
  { value: "link", label: "Ссылка", description: "Кликабельная ссылка с собственным текстом." },
  { value: "quote", label: "Цитата", description: "Выделенный текст с указанием автора." },
  { value: "video", label: "Видео", description: "Видео по ссылке или загруженный файл." },
];

/**
 * Для формы медиа храним значение как { fileId, file }:
 * уже загруженный файл (fileId) либо выбранный и ещё не загруженный (file).
 */
function normalizeBlocksForForm(blocks) {
  return (Array.isArray(blocks) ? blocks : []).map((block) => {
    const type = String(block?.type || "").toLowerCase();
    if (type === "file") {
      const fileId = block?.fileId ?? block?.file?.id ?? "";
      return {
        ...block,
        file: fileId ? { fileId: String(fileId) } : undefined,
        caption: block?.caption ?? block?.title ?? block?.file?.title ?? "",
      };
    }
    if (type !== "image" && type !== "video") return block;
    const fileId = block?.fileId ?? block?.file?.id ?? "";
    const media = fileId ? { fileId: String(fileId) } : undefined;
    return {
      ...block,
      ...(type === "image" ? { image: media } : { video: media }),
    };
  });
}

/** Slug страницы «Кодекс чести мужчины Тувы». */
const CODE_OF_HONOR_SLUG = "code-of-honor";
/** Контент для подстановки в админке (источник: khural.yurta.site). */
const CODE_OF_HONOR_DEFAULTS = {
  titleRu: "Кодекс чести мужчины Тувы",
  contentRu: `<p>Мы, мужчины Республики Тыва,</p>
<ul>
<li>выражая свои интересы и волю;</li>
<li>опираясь на исторические традиции и нравственные принципы предков, передавших нам веру в добро и справедливость;</li>
<li>признавая права и свободу женщин высшей ценностью, придерживаясь общепризнанных принципов развития демократического общества;</li>
<li>сознавая свою ответственность перед нынешним и будущими поколениями за нравственное воспитание мужчин;</li>
<li>руководствуясь тем, что проект Кодекса чести мужчины Тувы был одобрен на кожуунных и сумонных сходах мужчин,</li>
</ul>
<p>принимаем настоящий Кодекс Тувы и провозглашаем его для неукоснительного исполнения:</p>
<ol>
<li>Помни всегда и везде: ты – потомок древнего и благородного народа, а потому не имеешь права на недостойный поступок. Знай и помни свою родословную от основателей рода.</li>
<li>Изучай язык, обычаи, культуру и историю своего народа и края – эти знания укрепят твой дух, возвеличат душу, придадут силы в трудные минуты.</li>
<li>Постоянно работай над своим умственным и физическим развитием. Закаляй и укрепляй здоровье, не поддавайся пагубным пристрастиям, и будь достойным своих великих предков.</li>
<li>Трудись сам, уважай труд и не посягай на чужое добро.</li>
<li>Никогда не завидуй другим. Если ты истинный патриот, докажи это делом и благородным поступком. Будь способным оценить достижения других.</li>
<li>Никогда не оскорбляй ничьих национальных и религиозных чувств, при этом уважай веру своих предков.</li>
<li>Будь гордым и честным, сильным и благородным, готовым прийти на помощь. Береги и защищай младших, уважай и почитай старших, более всего родителей, даровавших тебе жизнь.</li>
<li>Дорожи именем и честью своей семьи, и своего рода, ибо по твоим поступкам и делам будут судить не только о тебе, но и о твоём народе.</li>
<li>Как высшую заповедь предков, усвой истину – величие настоящего мужчины никогда не измерялось богатством, а лишь ответственностью и долгом перед семьей, народом и Отечеством.</li>
</ol>`,
  titleTy: "Кодекс чести мужчины Тувы",
  contentTy: `<p>Бистер, Тыва Республиканың эр кижилери, боттарывыстың эрге-ажыктарывысты болгаш күзел-чүткүлдеривисти илеретпишаан;</p>
<ul>
<li>биске чаагай болгаш чөптүг чорукту, бүзүрелди дамчыткан өгбелеривистиң төөгүде езу-чаңчылдарынга болгаш мөзү-шынарының принциптеринге даянмышаан;</li>
<li>херээженнерниң эргелерин болгаш хосталгаларын эң дээди үнелел деп хүлээп көрбүшаан, демократтыг ниитилелди сайзырадырын бүгүдениң хүлээп көрген принциптерин сагывышаан;</li>
<li>амгы болгаш келир салгалдарның мурнунга эр кижилерниң мөзү-шынар кижизидилгези дээш бодувустуң харыысалгавысты медереп билбишаан;</li>
<li>Тывада Эр кижиниң ат-алдарының кодекизиниң төлевилелин кожууннарга болгаш сумуларга эр улус чыыштарынга деткээнин удуртулга болдурбушаан.</li>
</ul>
<p>Тываның бо кодекизин хүлээп ап, ону чайгылыш чок күүседир кылдыр чарлап тур бис:</p>
<ol>
<li>Сен бурунгу чаагай сеткилдиг чоннуң салгалы сен, а ынчангаш төлеп чок чорук кылыр эрге чок дээрзин кажан-даа, каяа-даа утпа. Бодуңнуң төрел салгалыңны билир болгаш сактып чор.</li>
<li>Бодуңнуң чонуңнуң болгаш булуңуңнуң дылын, чаңчылдарын, культуразын болгаш төөгүзүн өөрен, ол билиглер сээң сагыш-сеткилиңни быжыглаар, сүлдеңни бедидер, берге үелерде күштү немээр.</li>
<li>Бодуңнуң угаан-медерелиңни болгаш күш-дамырыңны доктаамал сайзырат. Кадыкшылды дадыктырар болгаш быжыктырар херек, хоралыг чаңчылдарга алыспа, бодуңнуң өндүр улуг өгбелериңге төлептиг бол.</li>
<li>Ажылды бодуң кыл, күш-ажылды хүндүле, өске кижиниң өнчүзүнче хол сукпа.</li>
<li>Өске кижиге кажан-даа адааргава. Бир эвес езулуг кижи болзуңза, ону бодуңнуң ажыл-херээң-биле, чаагай үүлең-биле бадытка. Өскелерниң чедиишкиннерин үнелеп өөрен.</li>
<li>Кымның-даа сөөк-язызын болгаш чүдүлгезин куду көрбе, ооң-биле чергелештир бодуңнуң өгбелериңниң чүдүлгезин хүндүлеп чор.</li>
<li>Чоргаар болгаш шынчы, күштүг болгаш чаагай сеткилдиг, дуза кадарынга кезээде белен бол. Бичиилерни хумагала база камгала, улугларны, ылаңгыя сеңээ амыдыралды чаяаган ада-иеңни, хүндүлеп база дыңнап чор.</li>
<li>Бодуңнуң өг-бүлеңниң, бодуңнуң ызыгуур салгалыңның адын болгаш алдарын сыкпайн чор, сээң ажыл-херээңден чүгле сени эвес, сээң чонуңну база үнелээр апаар.</li>
<li>Өгбелерниң чагыын дээди даңгырак кылдыр хүлээп ап, алыс шынны шиңгээдип ал — эр кижиниң өндүр улуун кажан-даа ооң бай-шыдалдыын эвес, а ооң өг-бүлезиниң, чонунуң болгаш Ада-чуртунуң мурнунга харыысалгазындан үнелеп чораан.</li>
</ol>`,
};

/** Slug страницы «Свод заповедей матерей Тувы». */
const MOTHERS_COMMANDMENTS_SLUG = "mothers-commandments";
const MOTHERS_COMMANDMENTS_DEFAULTS = {
  titleRu: "Свод заповедей матерей Тувы",
  contentRu: `<p>Мы, матери Тувы,</p>
<ul>
<li>осознавая свою священную обязанность по созданию и сохранению семьи, воспитанию детей,</li>
<li>с уверенностью утверждая, что только в согласии отец и мать могут выполнить эту важную миссию, которую поручило им общество,</li>
<li>опираясь на мудрые традиции своих предков,</li>
<li>руководствуясь тем, что проект свода заповедей матерей Тувы был одобрен на кожуунных и сумонных форумах матерей,</li>
</ul>
<p>принимаем настоящие заповеди для исполнения, передачи их от матери к дочери, от старшей к младшей. Эти заповеди призваны с раннего детства учить девочек простому правилу, что из всех житейских дел женщины самым священным является ее долг по отношению к детям и будущему своего рода.</p>
<ol>
<li>Помни: быть матерью – великое счастье, святая обязанность и большая ответственность.</li>
<li>Береги себя смолоду, мысли, чувства и поступки матери имеют могущественное влияние на наследие, которое она передаст детям.</li>
<li>Будь примером для своих детей во всем. От матери зависит, чтобы дети, выйдя из отчего дома, делали добро, а не зло.</li>
<li>Не перекладывай ответственность за воспитание своих детей на родителей, учителей или самих детей.</li>
<li>Содержи свой дом и душу в чистоте.</li>
<li>Делай так, чтобы дом для детей и мужа был тем местом, куда хотелось бы приходить, а не уходить из него.</li>
<li>Знай, что материнская доброта, милосердие и гостеприимность сближают родных и близких семьи.</li>
<li>Будь верной традициям предков. Обучение детей родному языку, обычаям своего народа – долг матери.</li>
<li>Помни, что алкоголь и курение – это зло. Здоровье матери, ее бережное отношение к себе – залог здоровья и счастливого будущего ее детей.</li>
</ol>`,
  titleTy: "ТЫВАНЫҢ ИЕЛЕРИНИҢ ЫДЫКТЫГ САГЫЛГАЛАРЫ",
  contentTy: `<p>Бис, Тываның иелери,</p>
<ul>
<li>өг-бүлени быжыглап тургузар болгаш кадагалаар, ажы-төлдү өстүрүп кижизидер талазы-биле бодувустуң ыдыктыг хүлээлгевисти медереп билбишаан,</li>
<li>чүгле ада болгаш иениң ийи бодунуң эп-чөптүү-биле, ниитилелдиң оларга дагзып кааны чугула хүлээлгени күүседип шыдаар дээрзин бүзүрелдии-биле бадыткавышаан,</li>
<li>өгбелеривистиң мерген угаанныг езу-чаңчылдарынга даянмышаан,</li>
<li>Тываның иелериниң ыдыктыг сагылгаларының чыынды төлевилели кожууннарның болгаш суурларның иелериниң шуулганынга деткимчени алганын барымдаалавышаан,</li>
</ul>
<p>бо ыдыктыг чагыгларны күүседири-биле, авазындан уруунга, улуг назылыглардан биче назылыгларга дамчыдары-биле, хүлээп ап тур бис. Бо ыдыктыг чагыглар херээжен кижиниң амыдырал-чуртталгазында ажыл-херектериниң эң-не ыдыктыы – ооң уругларынга болгаш келир үеде төрел-бөлүүнге хамаарыштыр хүлээлгези деп бөдүүн дүрүмге кыс уругларны бичии чажындан тура өөредирин кыйгырып турар.</p>
<ol>
<li>Мону сактып чор: ие болуру – өндүр улуг аас-кежик, ыдыктыг хүлээлге болгаш улуг харыысалга.</li>
<li>Аныяаңдан бодуңну камна, иениң бодалдары, угаан-медерели болгаш кылган херектери ооң ажы-төлүнге салгал кылдыр дамчыдып турар күчүлүг салдары болур.</li>
<li>Бодуңнуң уруг-дарыыңга бүгү тала-биле үлегер-чижек бол. Уруглар төрээн бажыңындан үнгеш, багай үүлгедиглер эвес, а буянныг херектерни кылыр ужурлуг, ындыг болганда, ол чүгле ие кижиден хамааржыр.</li>
<li>Бодуңнуң ажы-төлүңнүң кижизидилгези дээш харыысалганы ада-иеңче, башкыларже азы уругларның боттарынче чая кагба.</li>
<li>Бажыңыңны база сагыш-сеткилиңни арыг, чараш тудуп чор.</li>
<li>Бажыңыңны уругларыңга болгаш уруг-дарыыңның адазы өөң ээзинге оларның оон чоруксанчыг чери эвес, а эң-не келиксээр болгаш туруксаар чери кылдыр эдилеп чор.</li>
<li>Иениң буянныг чымчаа, эриг баарлыы болгаш экииргек хүндүлээчели өг-бүлениң кады төрээннерин болгаш чоок кижилерин чоокшулаштырып таныштырар дээрзин билип чор.</li>
<li>Өгбелерниң езу-чаңчылдарынга шынчы бол. Бак сөс эдип болбас. Уругларны төрээн дылынга, бодунуң чонунуң чаңчылдарынга өөредири – иениң хүлээлгези.</li>
<li>Арага болгаш таакпы – эң багай, ону сактып чор. Ие кижиниң кадыы, ооң бодунга камныг хамаарылгазы – ооң уругларының кадыының болгаш аас-кежиктиг келир үезиниң үндезини.</li>
</ol>`,
};

/** Контент для подстановки страницы «Для СМИ». */
const FOR_MEDIA_DEFAULTS = {
  titleRu: FOR_MEDIA_TITLE,
  contentRu: FOR_MEDIA_HTML,
  titleTy: "",
  contentTy: "",
};

export default function AdminPagesV2Edit({ id, canWrite, onDone }) {
  const { reload } = useData();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const originalPrefixRef = React.useRef("");
  const currentPageRef = React.useRef(null);
  const documentsLoadedRef = React.useRef(false);
  const documentsRequestRef = React.useRef(null);
  const [documents, setDocuments] = React.useState([]);
  const [allPages, setAllPages] = React.useState([]);
  const [loadingDocs, setLoadingDocs] = React.useState(false);
  const [pageSlug, setPageSlug] = React.useState("");
  const initialBlockIdsRef = React.useRef([]);
  const { translate, loading: translating, error: translationError, clearError } = useTranslation();

  React.useEffect(() => {
    if (translationError) {
      message.error("Ошибка при переводе: " + (translationError?.message || "Неизвестная ошибка"));
      clearError();
    }
  }, [translationError, message, clearError]);

  React.useEffect(() => {
    let alive = true;
    AboutApi.listAdminPages()
      .then((pages) => {
        if (alive) setAllPages(Array.isArray(pages) ? pages : []);
      })
      .catch(() => {
        if (alive) setAllPages([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const loadDocuments = React.useCallback(() => {
    if (documentsLoadedRef.current) return Promise.resolve();
    if (documentsRequestRef.current) return documentsRequestRef.current;

    setLoadingDocs(true);
    const request = DocumentsApi.listAll()
      .then((docs) => {
        if (!Array.isArray(docs)) {
          throw new Error("Сервер вернул некорректный список документов");
        }
        setDocuments(docs);
        documentsLoadedRef.current = true;
      })
      .finally(() => {
        setLoadingDocs(false);
        documentsRequestRef.current = null;
      });
    documentsRequestRef.current = request;
    return request;
  }, []);

  const onDocumentsDropdownOpen = React.useCallback(
    (open) => {
      if (!open) return;
      loadDocuments().catch((error) => {
        console.error("Failed to load documents:", error);
        message.error(error?.message || "Не удалось загрузить список документов");
      });
    },
    [loadDocuments, message]
  );

  React.useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const page = await getPageById(id);
        if (!alive) return;
        if (!page) throw new Error("Страница не найдена");
        currentPageRef.current = page;
        const slug = String(page.slug || "");
        setPageSlug(slug);
        const parts = slug.split("/").filter(Boolean);
        const headerSection = getHeaderSectionForSlug(slug);
        const isHeaderSectionRoot = Boolean(
          headerSection?.aliases.includes(slug.replace(/^\/+|\/+$/g, "").toLowerCase())
        );
        // Префикс может быть info/* или struct/*; остаток сохраняем целиком,
        // чтобы не терять вложенные страницы при сохранении.
        originalPrefixRef.current =
          headerSection && parts.length > 1 && headerSection.aliases.includes(parts[0].toLowerCase())
            ? parts[0]
            : "";
        const leaf = originalPrefixRef.current ? parts.slice(1).join("/") : slug;

        const contentArray = getPageContentEntries(page);
        console.log(
          "[AdminPagesV2Edit] Загрузка страницы",
          {
            id: page?.id,
            slug: page?.slug,
            locales: contentArray.map((c) => ({
              locale: c?.locale,
              title: c?.title,
              contentLen: String(c?.content || "").length,
            })),
          }
        );
        const ruContent = contentArray.find((c) => String(c?.locale || "").toLowerCase() === "ru") || contentArray[0] || {};
        const tyvContent = contentArray.find((c) => String(c?.locale || "").toLowerCase() === "tyv") || {};
        let blocksValue = ruContent?.blocks || [];
        if (contentArray.length && !Array.isArray(ruContent?.blocks) && contentArray[0]?.blocks) {
          blocksValue = contentArray[0].blocks;
        }
        if (typeof page.content === "string") {
          blocksValue = [];
        }

        const formBlocks = normalizeBlocksForForm(blocksValue);
        initialBlockIdsRef.current = formBlocks
          .map((block) => block?.id)
          .filter((blockId) => blockId != null)
          .map(String);

        const legacyContent = typeof page.content === "string" ? page.content : "";
        const isCodeOfHonor = leaf === CODE_OF_HONOR_SLUG;
        const isMothersCommandments = leaf === MOTHERS_COMMANDMENTS_SLUG;
        const ruTitle = ruContent?.title ?? page.title ?? page.name ?? "";
        const ruBody = ruContent?.content ?? legacyContent ?? "";
        const tyTitle = tyvContent?.title ?? "";
        const tyBody = tyvContent?.content ?? "";
        const useCodeOfHonorDefaults = isCodeOfHonor && (ruBody.length < 100 || !ruBody.trim());
        const useMothersCommandmentsDefaults = isMothersCommandments && (ruBody.length < 100 || !ruBody.trim());
        const isForMedia = leaf === FOR_MEDIA_SLUG;
        const useForMediaDefaults = isForMedia && (ruBody.length < 100 || !ruBody.trim());
        const defaults = useCodeOfHonorDefaults
          ? CODE_OF_HONOR_DEFAULTS
          : useMothersCommandmentsDefaults
            ? MOTHERS_COMMANDMENTS_DEFAULTS
            : useForMediaDefaults
              ? FOR_MEDIA_DEFAULTS
              : null;

        const ov = getPageOverrideForPage(page);
        // Даже если явной подписи не сохраняли, поля должны показывать то,
        // что реально выводится в меню/подменю (заголовок страницы).
        const effectiveMenuLabel = pickMenuLabelInfo(page, "ru", { prefer: "menu" }).label;
        const effectiveSubmenuLabel = pickMenuLabelInfo(page, "ru", { prefer: "submenu" }).label;

        form.setFieldsValue({
          titleRu: defaults ? defaults.titleRu : ruTitle,
          contentRu: defaults ? defaults.contentRu : ruBody,
          titleTy: defaults ? defaults.titleTy : tyTitle,
          contentTy: defaults ? defaults.contentTy : tyBody,
          status: pageStatusOf(page),
          menuTitle: ov?.menuTitle || effectiveMenuLabel || ruTitle,
          submenuTitle: ov?.submenuTitle || effectiveSubmenuLabel || effectiveMenuLabel || ruTitle,
          parentSection: isHeaderSectionRoot ? "" : headerSection?.value || "",
          slugLeaf: leaf,
          blocks: formBlocks,
        });
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [form, id]);

  const submit = React.useCallback(async () => {
    if (!canWrite) return;
    setBusy(true);
    try {
      const values = await form.validateFields();
      const sectionValue = String(values.parentSection || "");
      const parentSection = HEADER_PARENT_SECTIONS.find((s) => s.value === sectionValue) || null;
      const leaf = String(values.slugLeaf || "").trim().replace(/^\/+|\/+$/g, "");
      // Сохраняем уже существующий префикс (например, info/*), если пользователь
      // не менял родительский раздел — так не ломаются старые адреса страниц.
      const prefix =
        parentSection &&
        parentSection.aliases.includes(String(originalPrefixRef.current).toLowerCase())
          ? originalPrefixRef.current
          : parentSection?.slugPrefix || "";
      const fullSlug = prefix ? `${prefix}/${leaf}` : leaf;
      const parentId = parentSection
        ? resolveHeaderParentId(sectionValue, allPages, id)
        : null;

      // Блоки с новыми файлами сохраняются отдельно (batch-загрузка),
      // а блоки, которые заменили/удалили, нужно убрать со страницы.
      const { contentBlocks, uploadBlocks, files, replacedBlockIds } =
        collectBlockUploads(values.blocks);

      const currentBlockIds = new Set(
        (values.blocks || [])
          .map((block) => block?.id)
          .filter((blockId) => blockId != null)
          .map(String)
      );
      const removedBlockIds = Array.from(
        new Set([
          ...initialBlockIdsRef.current.filter((blockId) => !currentBlockIds.has(blockId)),
          ...replacedBlockIds.map(String),
        ])
      );

      const titleRu = String(values.titleRu ?? "").trim();
      const contentRu = String(values.contentRu ?? "").trim();
      const titleTy = String(values.titleTy ?? "").trim();
      const contentTy = String(values.contentTy ?? "").trim();

      const existingContent = getPageContentEntries(currentPageRef.current);
      const existingByLocale = new Map(
        existingContent.map((entry) => [String(entry?.locale || "").toLowerCase(), entry])
      );

      const contentArray = [];
      if (titleRu || contentRu) {
        contentArray.push(
          buildPageContentEntry({
            locale: "ru",
            title: titleRu,
            content: contentRu,
            existing: existingByLocale.get("ru"),
            blocks: contentBlocks,
          })
        );
      }
      if (titleTy || contentTy) {
        contentArray.push(
          buildPageContentEntry({
            locale: "tyv",
            title: titleTy,
            content: contentTy,
            existing: existingByLocale.get("tyv"),
          })
        );
      }
      if (contentArray.length === 0) {
        message.error("Заполните хотя бы заголовок или контент для русского языка");
        setBusy(false);
        return;
      }

      const menuTitle = String(values.menuTitle || "").trim();
      const submenuTitle = String(values.submenuTitle || "").trim();

      const nextStatus = values.status || pageStatusOf(currentPageRef.current);

      console.group("[AdminPagesV2Edit] Сохранение перевода");
      console.log(
        "Локали к отправке:",
        contentArray.map((entry) => ({
          locale: entry.locale,
          title: entry.title,
          contentLen: String(entry.content || "").length,
          titleLen: String(entry.title || "").length,
        }))
      );

      const saved = await AboutApi.updatePage(id, {
        title: titleRu || contentArray[0]?.title,
        slug: fullSlug,
        // Родитель пересчитывается по выбранному разделу шапки: если раздел
        // снят или у него нет CMS-страницы, явный null убирает старую связь.
        parentId: parentId ?? null,
        status: nextStatus,
        isPublished: nextStatus === "published",
        locale: "ru",
        content: contentArray,
        menuTitle,
        submenuTitle,
      });
      console.log("Ответ на PATCH /pages/:id:", saved);

      // Страховка для старых версий бэкенда: PATCH /pages/:id может перезаписать
      // только что сохранённые переводы значениями из памяти (cascade), из-за
      // чего TYV-перевод не сохранялся. Дублируем сохранение каждой локали через
      // отдельный endpoint — он меняет только запись своей локали.
      const savedPageId = saved?.id ?? id;
      for (const entry of contentArray) {
        try {
          if (typeof AboutApi.updatePageContentLocale !== "function") {
            console.warn(
              "[AdminPagesV2Edit] updatePageContentLocale отсутствует — вероятно, запущен старый бандл без per-locale сохранения"
            );
            break;
          }
          const localeResult = await AboutApi.updatePageContentLocale(savedPageId, entry.locale, {
            title: entry.title,
            content: entry.content,
            ...(entry.description !== undefined ? { description: entry.description } : {}),
          });
          console.log(`Ответ на PATCH /pages/${savedPageId}/content/${entry.locale}:`, localeResult);
        } catch (localeError) {
          console.warn(
            `[AdminPagesV2Edit] Не удалось сохранить локаль ${entry.locale}:`,
            localeError
          );
        }
      }

      // Проверяем, что перевод реально лёг в базу: перечитываем страницу и
      // сравниваем заголовок/контент каждой локали. Если бэкенд молча откатил
      // перевод, покажем это и в консоли, и в интерфейсе.
      try {
        const verifiedPage = await getPageById(id);
        const verifiedByLocale = new Map(
          getPageContentEntries(verifiedPage).map((entry) => [
            String(entry?.locale || "").toLowerCase(),
            entry,
          ])
        );
        const mismatches = [];
        for (const entry of contentArray) {
          const locale = String(entry.locale || "").toLowerCase();
          const actual = verifiedByLocale.get(locale);
          const expectedTitle = String(entry.title || "");
          const actualTitle = String(actual?.title || "");
          const expectedContent = String(entry.content || "").trim();
          const actualContent = String(actual?.content || "").trim();
          const expectedContentLen = expectedContent.length;
          const actualContentLen = actualContent.length;
          const titleOk = expectedTitle === actualTitle;
          const contentOk = expectedContent === actualContent;
          if (!actual || !titleOk || !contentOk) {
            mismatches.push({
              locale,
              expectedTitle,
              actualTitle,
              expectedContentLen,
              actualContentLen,
            });
          }
          console.log(
            `[AdminPagesV2Edit] Проверка локали ${locale}:`,
            {
              titleOk,
              contentOk,
              actualTitle,
              actualContentLen,
            }
          );
        }
        if (mismatches.length > 0) {
          console.error("[AdminPagesV2Edit] Перевод НЕ сохранился:", mismatches);
          message.warning(
            `Перевод не сохранился в базе (${mismatches
              .map((m) => m.locale)
              .join(", ")}). Подробности — в консоли браузера.`
          );
        } else {
          console.log("[AdminPagesV2Edit] Перевод сохранён и подтверждён базой.");
        }
      } catch (verifyError) {
        console.warn("[AdminPagesV2Edit] Не удалось проверить сохранение:", verifyError);
      }
      console.groupEnd();

      await applyBlockUploads({
        pageId: saved?.id ?? id,
        page: saved,
        locale: "ru",
        uploadBlocks,
        files,
        removedBlockIds,
        reloadPage: () => getPageById(id),
      });

      upsertPageOverride({
        id: saved?.id ?? id,
        slug: saved?.slug || fullSlug,
        menuTitle: menuTitle || null,
        submenuTitle: submenuTitle || null,
      });

      await syncPageHeaderMenu({
        page: {
          ...(currentPageRef.current || {}),
          ...(saved || {}),
          // Старый адрес помогает найти и перенести уже существующий пункт
          // меню, если страницу прикрепили к другому родителю.
          previousSlug: currentPageRef.current?.slug,
          id: saved?.id ?? id,
          status: nextStatus,
          isPublished: nextStatus === "published",
        },
        slug: saved?.slug || fullSlug,
        sectionValue,
        titleRu: submenuTitle || menuTitle || titleRu,
        titleTy: titleTy || submenuTitle || menuTitle || titleRu,
        isPublished: nextStatus === "published",
      });
      message.success("Страница сохранена");

      // Перечитываем страницу после сохранения: у новых блоков появляются id,
      // а выбранные файлы уже загружены. Без этого повторное сохранение
      // загрузило бы изображения ещё раз и создало дубли блоков.
      try {
        const updated = await getPageById(id);
        if (updated) {
          currentPageRef.current = updated;
          const updatedSlug = String(updated.slug || fullSlug);
          const updatedParts = updatedSlug.split("/").filter(Boolean);
          const updatedSection = getHeaderSectionForSlug(updatedSlug);
          originalPrefixRef.current =
            updatedSection &&
            updatedParts.length > 1 &&
            updatedSection.aliases.includes(updatedParts[0].toLowerCase())
              ? updatedParts[0]
              : "";
          const updatedOverride = getPageOverrideForPage(updated);
          setPageSlug(updatedSlug);
          form.setFieldsValue({
            parentSection: updatedSection?.value || "",
            slugLeaf: originalPrefixRef.current
              ? updatedParts.slice(1).join("/")
              : updatedSlug,
            menuTitle: updatedOverride?.menuTitle ?? menuTitle,
            submenuTitle: updatedOverride?.submenuTitle ?? submenuTitle,
          });
          const contentArrayReload = getPageContentEntries(updated);
          const ruReload = contentArrayReload.find((c) => String(c?.locale || "").toLowerCase() === "ru") || contentArrayReload[0] || {};
          const tyvReload = contentArrayReload.find((c) => String(c?.locale || "").toLowerCase() === "tyv");
          const blocksReload = normalizeBlocksForForm(ruReload?.blocks || []);
          initialBlockIdsRef.current = blocksReload
            .map((block) => block?.id)
            .filter((blockId) => blockId != null)
            .map(String);
          form.setFieldsValue({
            titleRu: ruReload?.title ?? "",
            contentRu: ruReload?.content ?? "",
            // TY-заполняем только если сервер вернул локаль tyv;
            // иначе сохраняем текущие значения (не стираем введённый перевод).
            ...(tyvReload
              ? {
                  titleTy: tyvReload?.title ?? "",
                  contentTy: tyvReload?.content ?? "",
                }
              : {}),
            blocks: blocksReload,
          });
        }
      } catch (e) {
        console.warn("Could not refetch page after save:", e);
      }

      reload();
      await refreshPagesTree();
      // Остаёмся в редакторе: выше уже перечитали страницу и обновили id блоков.
      await onDone?.({ stay: true });
    } catch (error) {
      console.error("Failed to save page:", error);
      message.error(error?.message || "Не удалось сохранить страницу");
    } finally {
      setBusy(false);
    }
  }, [allPages, canWrite, form, id, onDone, reload, message]);

  const handleTranslate = React.useCallback(
    async (fromLang, toLang) => {
      const values = form.getFieldsValue();
      const titleField = fromLang === "ru" ? "titleRu" : "titleTy";
      const contentField = fromLang === "ru" ? "contentRu" : "contentTy";
      const titleTarget = toLang === "tyv" ? "titleTy" : "titleRu";
      const contentTarget = toLang === "tyv" ? "contentTy" : "contentRu";

      const title = String(values[titleField] || "").trim();
      const content = String(values[contentField] || "").trim();

      if (!title && !content) {
        message.warning("Заполните поля для перевода");
        return;
      }

      try {
        const translations = await Promise.all([
          title ? translate(title, fromLang, toLang) : Promise.resolve({ translated: "" }),
          content ? translate(content, fromLang, toLang) : Promise.resolve({ translated: "" }),
        ]);
        const translatedTitle = String(
          translations[0]?.translated || (typeof translations[0] === "string" ? translations[0] : "") || ""
        );
        const translatedContent = String(
          translations[1]?.translated || (typeof translations[1] === "string" ? translations[1] : "") || ""
        );
        form.setFieldsValue({
          [titleTarget]: translatedTitle,
          [contentTarget]: translatedContent,
        });
        message.success("Перевод выполнен");
      } catch (e) {
        console.error("Translation error:", e);
        message.error("Ошибка при переводе текста");
      }
    },
    [form, translate, message]
  );

  const addBlock = React.useCallback(() => {
    const currentBlocks = form.getFieldValue("blocks") || [];
    form.setFieldValue("blocks", [
      ...currentBlocks,
      {
        type: "text",
        order: currentBlocks.length,
        content: "",
        caption: "",
        alt: "",
        fileId: null,
      },
    ]);
  }, [form]);

  const moveBlock = React.useCallback(
    (index, direction) => {
      const currentBlocks = form.getFieldValue("blocks") || [];
      const newIndex = direction === "up" ? index - 1 : index + 1;
      if (newIndex < 0 || newIndex >= currentBlocks.length) return;
      const newBlocks = [...currentBlocks];
      [newBlocks[index], newBlocks[newIndex]] = [newBlocks[newIndex], newBlocks[index]];
      newBlocks[index].order = index;
      newBlocks[newIndex].order = newIndex;
      form.setFieldValue("blocks", newBlocks);
    },
    [form]
  );

  return (
    <div className="admin-page-editor">
      <div className="admin-page-editor__hero">
        <div className="admin-page-editor__hero-row">
          <div className="admin-page-editor__hero-left">
            <div className="admin-page-editor__kicker">Страницы</div>
            <div className="admin-page-editor__title">Редактировать страницу</div>
            <div className="admin-page-editor__subtitle">{String(id || "")}</div>
          </div>
          <div className="admin-page-editor__hero-actions">
            <Button onClick={onDone}>Назад</Button>
            <Button type="primary" onClick={submit} loading={busy} disabled={!canWrite || loading || translating}>
              Сохранить
            </Button>
          </div>
        </div>
      </div>

      <div className="admin-card admin-page-editor__card">
        <Form
          layout="vertical"
          form={form}
          initialValues={{ titleRu: "", contentRu: "", titleTy: "", contentTy: "", blocks: [] }}
        >
          <Form.Item label="Статус страницы" name="status">
            <Select
              disabled={loading}
              options={PAGE_STATUS_OPTIONS}
            />
          </Form.Item>
          <Form.Item label="Название в меню" name="menuTitle">
            <Input disabled={loading} placeholder="Название в меню (если отличается от названия страницы)" />
          </Form.Item>
          <Form.Item label="Название в подменю" name="submenuTitle">
            <Input disabled={loading} placeholder="Название в подменю (если отличается от названия в меню)" />
          </Form.Item>
          <Form.Item
            label="Родитель (раздел шапки)"
            name="parentSection"
            extra="Выберите раздел шапки: опубликованная страница попадёт в его подменю. Раздел — не подпункт выпадающего списка."
          >
            <Select
              disabled={loading}
              allowClear
              showSearch
              placeholder="Без родителя"
              options={HEADER_PARENT_SECTIONS.map((section) => ({
                value: section.value,
                label: section.label,
              }))}
              filterOption={(input, option) =>
                String(option?.label || "").toLowerCase().includes(String(input || "").toLowerCase())
              }
            />
          </Form.Item>
          <Form.Item
            label="Адрес страницы (последняя часть)"
            name="slugLeaf"
            rules={[{ required: true, message: "Введите адрес страницы" }]}
          >
            <Input disabled={loading} />
          </Form.Item>

          <div className="admin-news-editor__lang-grid" style={{ marginTop: 16 }}>
            <div className="admin-card">
              <div className="admin-news-editor__lang-head">
                <div className="admin-news-editor__section-title" style={{ marginBottom: 0 }}>
                  Тувинский язык
                </div>
                <Button
                  type="default"
                  onClick={() => handleTranslate("ru", "tyv")}
                  loading={translating}
                  disabled={!canWrite || translating || loading}
                >
                  Получить автоматический перевод
                </Button>
              </div>
              <Form.Item label="Название на тувинском языке" name="titleTy">
                <Input disabled={loading} placeholder="Название страницы на тувинском" />
              </Form.Item>
              <Form.Item
                label="Содержимое на тувинском языке"
                name="contentTy"
                getValueFromEvent={(v) => v}
              >
                <TinyMCEEditor
                  height={400}
                  placeholder="Содержимое на тувинском"
                  disabled={loading}
                />
              </Form.Item>
            </div>

            <div className="admin-card">
              <div className="admin-news-editor__lang-head">
                <div className="admin-news-editor__section-title" style={{ marginBottom: 0 }}>
                  Русский язык
                </div>
                <Button
                  type="default"
                  onClick={() => handleTranslate("tyv", "ru")}
                  loading={translating}
                  disabled={!canWrite || translating || loading}
                >
                  Получить автоматический перевод
                </Button>
              </div>
              <Form.Item
                label="Название на русском языке *"
                name="titleRu"
                rules={[{ required: true, message: "Введите название" }]}
              >
                <Input disabled={loading} placeholder="Название страницы на русском" />
              </Form.Item>
              <Form.Item
                label="Содержимое на русском языке *"
                name="contentRu"
                getValueFromEvent={(v) => v}
                rules={[{ required: true, message: "Введите содержимое" }]}
              >
                <TinyMCEEditor
                  height={400}
                  placeholder="Содержимое на русском"
                  disabled={loading}
                />
              </Form.Item>
            </div>
          </div>

          <Form.Item
            label="Блоки контента (русский)"
            className="admin-page-blocks-field"
            style={{ marginTop: 16 }}
            extra="Каждый блок станет отдельной частью страницы. Порядок блоков можно менять стрелками."
          >
            <Form.List name="blocks">
              {(fields, { remove }) => (
                <div className="admin-page-block-list">
                  {fields.map((field, index) => {
                    return (
                      <Card
                        key={field.key}
                        className="admin-page-block-card"
                        size="small"
                        title={
                          <Space>
                            <span>Блок {index + 1}</span>
                            <Button
                              type="text"
                              size="small"
                              icon={<ArrowUpOutlined />}
                              title="Переместить блок вверх"
                              aria-label="Переместить блок вверх"
                              onClick={() => moveBlock(index, "up")}
                              disabled={index === 0}
                            />
                            <Button
                              type="text"
                              size="small"
                              icon={<ArrowDownOutlined />}
                              title="Переместить блок вниз"
                              aria-label="Переместить блок вниз"
                              onClick={() => moveBlock(index, "down")}
                              disabled={index === fields.length - 1}
                            />
                            <Button
                              type="text"
                              danger
                              size="small"
                              icon={<DeleteOutlined />}
                              title="Удалить блок"
                              aria-label="Удалить блок"
                              onClick={() => remove(field.name)}
                            />
                          </Space>
                        }
                      >
                        <Form.Item
                          name={[field.name, "type"]}
                          label="Тип блока"
                          className="admin-page-block-type-field"
                          extra="Выберите тип — нужные поля появятся ниже."
                          rules={[{ required: true }]}
                        >
                          <Select
                            placeholder="Выберите тип блока"
                            optionRender={(option) => (
                              <div className="admin-page-block-type-option">
                                <span className="admin-page-block-type-option__label">
                                  {option.data.label}
                                </span>
                                <span className="admin-page-block-type-option__description">
                                  {option.data.description}
                                </span>
                              </div>
                            )}
                            options={BLOCK_TYPES}
                          />
                        </Form.Item>

                        <Form.Item
                          noStyle
                          shouldUpdate={(previous, current) =>
                            previous?.blocks?.[field.name]?.type !==
                            current?.blocks?.[field.name]?.type
                          }
                        >
                          {() => {
                            const blockType =
                              form.getFieldValue(["blocks", field.name, "type"]) || "text";
                            return (
                              <>
                                {blockType === "text" && (
                                  <Form.Item name={[field.name, "content"]} label="Текст">
                                    <Input.TextArea
                                      autoSize={{ minRows: 4, maxRows: 12 }}
                                      placeholder="<p>Текст блока...</p>"
                                    />
                                  </Form.Item>
                                )}

                                {blockType === "image" && (
                                  <>
                                    <Form.Item
                                      name={[field.name, "image"]}
                                      label="Изображение"
                                      rules={[{ required: true, message: "Загрузите изображение" }]}
                                    >
                                      <ImageUploadField disabled={!canWrite || loading || busy} />
                                    </Form.Item>
                                    <Form.Item
                                      name={[field.name, "alt"]}
                                      label="Альтернативный текст"
                                      extra="Показывается под изображением, если подпись не заполнена"
                                    >
                                      <Input placeholder="Описание изображения" />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Подпись">
                                      <Input placeholder="Подпись к изображению" />
                                    </Form.Item>
                                  </>
                                )}

                                {blockType === "gallery" && (
                                  <>
                                    <Form.Item
                                      name={[field.name, "fileIds"]}
                                      label="Изображения"
                                      rules={[{ required: true, message: "Добавьте изображения в галерею" }]}
                                    >
                                      <GalleryUploadField
                                        documents={documents}
                                        loading={loadingDocs}
                                        disabled={!canWrite || loading || busy}
                                        onOpenChange={onDocumentsDropdownOpen}
                                      />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Подпись к галерее">
                                      <Input placeholder="Подпись к галерее" />
                                    </Form.Item>
                                  </>
                                )}

                                {blockType === "file" && (
                                  <>
                                    <Form.Item
                                      name={[field.name, "file"]}
                                      label="Документ"
                                      rules={[{ required: true, message: "Выберите или загрузите документ" }]}
                                    >
                                      <DocumentUploadField
                                        documents={documents}
                                        loading={loadingDocs}
                                        disabled={!canWrite || loading || busy}
                                        onOpenChange={onDocumentsDropdownOpen}
                                      />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Название документа">
                                      <Input placeholder="Название, которое будет видно на странице" />
                                    </Form.Item>
                                  </>
                                )}

                                {blockType === "link" && (
                                  <>
                                    <Form.Item name={[field.name, "content"]} label="Адрес ссылки" rules={[{ required: true }]}>
                                      <Input placeholder="Введите адрес сайта" />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Текст ссылки">
                                      <Input placeholder="Текст ссылки" />
                                    </Form.Item>
                                  </>
                                )}

                                {blockType === "quote" && (
                                  <>
                                    <Form.Item name={[field.name, "content"]} label="Текст цитаты" rules={[{ required: true }]}>
                                      <Input.TextArea
                                        autoSize={{ minRows: 3, maxRows: 8 }}
                                        placeholder="Текст цитаты..."
                                      />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Автор цитаты">
                                      <Input placeholder="Имя автора" />
                                    </Form.Item>
                                  </>
                                )}

                                {blockType === "video" && (
                                  <>
                                    <Form.Item
                                      name={[field.name, "content"]}
                                      label="Адрес видео"
                                      extra="Вставьте ссылку на YouTube или Rutube либо загрузите файл ниже"
                                      rules={[
                                        {
                                          validator: (_rule, value) => {
                                            const media = form.getFieldValue([
                                              "blocks",
                                              field.name,
                                              "video",
                                            ]);
                                            const hasFile =
                                              Boolean(media?.file) ||
                                              Boolean(String(media?.fileId || "").trim());
                                            return hasFile || String(value || "").trim()
                                              ? Promise.resolve()
                                              : Promise.reject(
                                                  new Error("Укажите ссылку или загрузите видеофайл")
                                                );
                                          },
                                        },
                                      ]}
                                    >
                                      <Input placeholder="https://www.youtube.com/watch?v=..." />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "video"]} label="Видеофайл">
                                      <VideoUploadField disabled={!canWrite || loading || busy} />
                                    </Form.Item>
                                    <Form.Item name={[field.name, "caption"]} label="Подпись к видео">
                                      <Input placeholder="Подпись к видео" />
                                    </Form.Item>
                                  </>
                                )}
                              </>
                            );
                          }}
                        </Form.Item>

                        <Form.Item name={[field.name, "order"]} hidden>
                          <Input type="number" />
                        </Form.Item>
                      </Card>
                    );
                  })}
                  <Button
                    type="dashed"
                    className="admin-page-block-add"
                    onClick={addBlock}
                    icon={<PlusOutlined />}
                    block
                  >
                    Добавить блок
                  </Button>
                </div>
              )}
            </Form.List>
          </Form.Item>
        </Form>
      </div>

      {pageSlug.startsWith("info/finansy/byudzhet") && canWrite && (
        <BudgetDocumentsEditor pageSlug={pageSlug} canWrite={canWrite} />
      )}
    </div>
  );
}
