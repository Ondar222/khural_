import React from "react";
import NextLink from "next/link";

/**
 * Универсальная ссылка проекта.
 *
 * В Vite-версии это был самописный SPA-переход через history.pushState.
 * В Next.js внутренние ссылки отдаём next/link: он делает клиентскую
 * навигацию, сохраняет layout и умеет prefetch. Внешние ссылки, якоря
 * и ссылки на скачивание оставляем обычными <a>.
 */
export default function Link({ to, href, children, onClick, ...rest }) {
  const target = typeof (to ?? href) === "string" ? to ?? href : "";
  const isExternal = /^(https?:)?\/\//i.test(target);
  const isHash = target.startsWith("#");
  const isSpecial = isExternal || isHash || rest.target === "_blank" || rest.download;

  if (isSpecial) {
    return (
      <a href={target} onClick={onClick} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <NextLink href={target || "/"} onClick={onClick} {...rest}>
      {children}
    </NextLink>
  );
}
