"use client";

import RouteParams from "@/src/next/RouteParams.jsx";
import { PhotoAlbumDetailPage as Page } from "@/src/views/PhotoAlbums.jsx";

export default function RoutePage() {
  return (
    <RouteParams>
        <Page />
      </RouteParams>
  );
}
