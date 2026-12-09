"use client";

import RouteParams from "@/src/next/RouteParams.jsx";
import Page from "@/src/views/DeputiesHistoryRedirect.jsx";

export default function RoutePage() {
  return (
    <RouteParams>
        <Page />
      </RouteParams>
  );
}
