import React from "react";
import { useRouter } from "next/navigation";
import NotFound from "./NotFound.jsx";
import { resolveLegacyCommissionTarget } from "../utils/legacyCommissionPaths.js";

/**
 * Запасная страница (маршрут "*"): если адрес — устаревшая ссылка на комиссию
 * (/struct/komissii/..., /commission-data-...), делаем мягкий redirect
 * на актуальный /commission?id=..., иначе показываем 404.
 */
export default function LegacyNotFound() {
  const router = useRouter();
  const [redirecting, setRedirecting] = React.useState(() =>
    Boolean(
      typeof window !== "undefined" &&
        resolveLegacyCommissionTarget(window.location.pathname),
    )
  );

  React.useEffect(() => {
    const tryRedirect = () => {
      const target = resolveLegacyCommissionTarget(window.location.pathname);
      if (!target) {
        setRedirecting(false);
        return;
      }
      router.replace(target);
    };

    tryRedirect();
    window.addEventListener("popstate", tryRedirect);
    window.addEventListener("app:navigate", tryRedirect);
    return () => {
      window.removeEventListener("popstate", tryRedirect);
      window.removeEventListener("app:navigate", tryRedirect);
    };
  }, [router]);

  if (redirecting) return null;
  return <NotFound />;
}