"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import RequireAdmin from "@/src/components/RequireAdmin.jsx";

export default function RoutePage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin");
  }, [router]);
  return <RequireAdmin><div /></RequireAdmin>;
}
