"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Совместимый слой для старого SPA-роутера.
 *
 * Раньше useHashRoute читал window.location и слушал самописное событие
 * app:navigate. Теперь источник истины — next/navigation, но событие
 * app:navigate и прямые history.pushState в существующих компонентах
 * продолжают работать: мы перечитываем адрес и отдаём его как route.
 */
function readLocation() {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname || "/"}${window.location.search || ""}${window.location.hash || ""}`;
}

export function useHashRoute() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [route, setRoute] = React.useState(pathname);

  React.useEffect(() => {
    const sync = () => setRoute(readLocation());
    const onNavigate = () => sync();
    const onPopState = () => sync();
    const onHashChange = () => sync();

    sync();
    window.addEventListener("app:navigate", onNavigate);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);

    // Старые адреса вида /#/news?id=1 → /news?id=1
    const hash = window.location.hash || "";
    if (hash.startsWith("#/")) {
      router.replace(hash.slice(1));
    }

    return () => {
      window.removeEventListener("app:navigate", onNavigate);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [router]);

  // Next.js обновил путь — синхронизируем route (с query/hash).
  React.useEffect(() => {
    setRoute(readLocation());
  }, [pathname]);

  const navigate = React.useCallback(
    (path) => {
      const target = typeof path === "string" ? path : String(path || "");
      if (!target) return;

      if (target.startsWith("#")) {
        window.location.hash = target;
        return;
      }

      if (/^https?:\/\//i.test(target)) {
        try {
          const url = new URL(target);
          if (url.origin === window.location.origin) {
            router.push(`${url.pathname}${url.search}${url.hash}`);
          } else {
            window.location.href = target;
          }
        } catch {
          window.location.href = target;
        }
        return;
      }

      router.push(target);
    },
    [router],
  );

  return React.useMemo(() => ({ route, navigate }), [route, navigate]);
}

function matchRoute(path, routePattern) {
  if (routePattern === path) return { match: true, params: {} };
  if (!routePattern.includes(":")) return null;

  const patternParts = routePattern.split("/");
  const pathParts = path.split("/");
  const lastPattern = patternParts[patternParts.length - 1];
  const canConsumeRest = lastPattern && lastPattern.startsWith(":");
  if (patternParts.length !== pathParts.length) {
    if (!(canConsumeRest && patternParts.length < pathParts.length)) return null;
  }

  const params = {};
  let match = true;

  for (let i = 0; i < patternParts.length; i += 1) {
    const patternPart = patternParts[i];
    const isLast = i === patternParts.length - 1;
    const pathPart =
      isLast && canConsumeRest && pathParts.length > patternParts.length
        ? pathParts.slice(i).join("/")
        : pathParts[i];

    if (patternPart.startsWith(":")) {
      params[patternPart.slice(1)] = pathPart;
      if (isLast && canConsumeRest && pathParts.length > patternParts.length) break;
    } else if (patternPart !== pathPart) {
      match = false;
      break;
    }
  }

  return match ? { match: true, params } : null;
}

/**
 * Легаси-роутер оставлен только для обратной совместимости импортов.
 * В Next.js маршрутизацией занимается app/.
 */
export default function Router({ routes }) {
  const { route } = useHashRoute();
  const base = route.split("?")[0];

  let Component = routes[base];
  let routeParams = {};

  if (!Component) {
    const entries = Object.entries(routes).sort(([a], [b]) => {
      const aHasParam = a.includes(":");
      const bHasParam = b.includes(":");
      if (aHasParam && !bHasParam) return -1;
      if (!aHasParam && bHasParam) return 1;
      if (a === "*") return 1;
      if (b === "*") return -1;
      if (a === "/") return 1;
      if (b === "/") return -1;
      if (aHasParam && bHasParam) return b.split("/").length - a.split("/").length;
      return 0;
    });

    for (const [pattern, component] of entries) {
      if (pattern === "*" || pattern === "/") continue;
      const result = matchRoute(base, pattern);
      if (result?.match) {
        Component = component;
        routeParams = result.params || {};
        break;
      }
    }
  }

  React.useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, [base]);

  if (!Component) return null;

  if (Object.keys(routeParams).length > 0) {
    return <Component {...routeParams} />;
  }
  return <Component />;
}
