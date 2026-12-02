const ALLOWED_TAGS = new Set([
  "A",
  "B",
  "BLOCKQUOTE",
  "BR",
  "DIV",
  "EM",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HR",
  "I",
  "LI",
  "OL",
  "P",
  "S",
  "SPAN",
  "STRONG",
  "TABLE",
  "TBODY",
  "TD",
  "TH",
  "THEAD",
  "TR",
  "U",
  "UL",
]);

const DROP_CONTENT_TAGS = new Set(["IFRAME", "OBJECT", "SCRIPT", "STYLE", "SVG"]);
const ALLOWED_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

function getSafeHref(value) {
  const href = String(value || "").trim();
  if (!href) return "";
  if (href.startsWith("#") || href.startsWith("/") || href.startsWith("?")) return href;

  try {
    const url = new URL(href, window.location.origin);
    return ALLOWED_LINK_PROTOCOLS.has(url.protocol) ? href : "";
  } catch {
    return "";
  }
}

export function sanitizeConvocationDescription(value) {
  const template = document.createElement("template");
  template.innerHTML = String(value || "");

  const comments = document.createTreeWalker(template.content, NodeFilter.SHOW_COMMENT);
  const commentNodes = [];
  while (comments.nextNode()) commentNodes.push(comments.currentNode);
  commentNodes.forEach((node) => node.remove());

  const elements = Array.from(template.content.querySelectorAll("*")).reverse();
  elements.forEach((element) => {
    if (DROP_CONTENT_TAGS.has(element.tagName)) {
      element.remove();
      return;
    }

    if (!ALLOWED_TAGS.has(element.tagName)) {
      element.replaceWith(...element.childNodes);
      return;
    }

    if (element.tagName === "A") {
      const href = getSafeHref(element.getAttribute("href"));
      const title = element.getAttribute("title");
      const target = element.getAttribute("target");
      Array.from(element.attributes).forEach((attribute) => element.removeAttribute(attribute.name));
      if (href) element.setAttribute("href", href);
      if (title) element.setAttribute("title", title);
      if (target === "_blank") {
        element.setAttribute("target", "_blank");
        element.setAttribute("rel", "noopener noreferrer");
      }
    } else {
      const colSpan = Number(element.getAttribute("colspan"));
      const rowSpan = Number(element.getAttribute("rowspan"));
      Array.from(element.attributes).forEach((attribute) => element.removeAttribute(attribute.name));
      if (element.tagName === "TABLE") {
        element.style.borderCollapse = "collapse";
        element.style.width = "100%";
      } else if (element.tagName === "TD" || element.tagName === "TH") {
        if (Number.isInteger(colSpan) && colSpan > 1) element.setAttribute("colspan", String(colSpan));
        if (Number.isInteger(rowSpan) && rowSpan > 1) element.setAttribute("rowspan", String(rowSpan));
        element.style.border = "1px solid #d9d9d9";
        element.style.padding = "6px";
        if (element.tagName === "TH") element.style.fontWeight = "700";
      }
    }
  });

  return template.innerHTML;
}
