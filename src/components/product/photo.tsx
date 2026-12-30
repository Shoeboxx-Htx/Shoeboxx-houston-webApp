"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

/** next/image that shows `fallback` when the photo can't load (deleted, bad upload). */
export function Photo({ fallback, alt, ...props }: ImageProps & { fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <Image
      {...props}
      alt={alt}
      // The photo may already have failed before React took over the page.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
      onError={() => setFailed(true)}
    />
  );
}
