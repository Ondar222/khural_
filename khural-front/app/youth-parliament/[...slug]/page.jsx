import CmsRoute from "@/src/next/CmsRoute.jsx";
import { getPageBySlug, cmsMetadata } from "@/src/server/api.js";

export const revalidate = 60;

function buildSlug(params) {
  return "youth-parliament/" + params.slug.join("/");
}

export async function generateMetadata({ params }) {
  const resolved = await params;
  const page = await getPageBySlug(buildSlug(resolved));
  return cmsMetadata(page);
}

export default async function RoutePage({ params }) {
  const resolved = await params;
  const slug = buildSlug(resolved);
  const page = await getPageBySlug(slug);
  return <CmsRoute slug={slug} initialPage={page} />;
}
