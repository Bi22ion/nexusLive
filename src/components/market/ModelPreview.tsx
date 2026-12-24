"use client";

import * as React from "react";
import type { StripcashModel } from "@/lib/modelFilters";
import { modelPreviewSources } from "@/lib/stripcashUtils";

const PLACEHOLDER_IMAGE = "/images/preview-unavailable.webp";

interface ModelPreviewProps {
  model: StripcashModel;
  alt: string;
  eager?: boolean;
  className?: string;
}

export function ModelPreview({ model, alt, eager = false, className }: ModelPreviewProps) {
  const sources = React.useMemo(() => {
    const list = modelPreviewSources(model);
    list.push(PLACEHOLDER_IMAGE);
    return list;
  }, [model]);

  const sourceKey = sources.join("|");
  const [failedIndex, setFailedIndex] = React.useState(0);

  React.useEffect(() => {
    setFailedIndex(0);
  }, [sourceKey]);

  const activeIndex = Math.min(failedIndex, sources.length - 1);
  const src = sources[activeIndex] ?? PLACEHOLDER_IMAGE;
  const isPlaceholder = src === PLACEHOLDER_IMAGE;

  return (
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={eager ? "high" : "auto"}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => {
        setFailedIndex((index) => (index < sources.length - 1 ? index + 1 : index));
      }}
      className={className}
      data-preview-fallback={isPlaceholder ? "true" : undefined}
    />
  );
}
