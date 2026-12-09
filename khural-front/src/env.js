/**
 * Единая точка доступа к переменным окружения.
 *
 * Раньше проект собирался Vite и использовал import.meta.env.*.
 * В Next.js используем process.env: публичные переменные должны начинаться
 * с NEXT_PUBLIC_ и инлайнятся в клиентский бандл на этапе сборки.
 */
const read = (value) => (value === undefined || value === null ? "" : String(value));

export const env = {
  DEV: process.env.NODE_ENV !== "production",
  PROD: process.env.NODE_ENV === "production",
  VITE_API_BASE_URL: read(process.env.NEXT_PUBLIC_API_BASE_URL),
  VITE_FILES_BASE_URL: read(process.env.NEXT_PUBLIC_FILES_BASE_URL),
  VITE_SITES_ENABLED: read(process.env.NEXT_PUBLIC_SITES_ENABLED),
  VITE_YMAP_CONSTRUCTOR_ID: read(process.env.NEXT_PUBLIC_YMAP_CONSTRUCTOR_ID),
  VITE_API_PROXY_TARGET: read(process.env.API_PROXY_TARGET),
};

export default env;
