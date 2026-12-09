"use client";

import { useParams } from "next/navigation";
import Page from "@/src/views/BudgetDynamicPage.jsx";

export default function RoutePage() {
  const params = useParams() || {};
  return (
    <Page initialSlug={decodeURIComponent(params.slug || "")} />
  );
}
