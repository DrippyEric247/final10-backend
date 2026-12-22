import React from "react";
import { savvyCashbackPreviewCopy } from "@savvy/core/config/savvyCashback";
import { useAppConfig } from "../../lib/useAppConfig";

export default function SavvyCashbackPreview({ compact = false }) {
  const { cfg } = useAppConfig();
  if (!cfg?.savvyCashbackPreview) return null;
  const copy = savvyCashbackPreviewCopy();
  return (
    <aside
      className={compact ? "savvy-cashback-preview savvy-cashback-preview--compact" : "savvy-cashback-preview"}
      aria-label={copy.title}
    >
      <strong>{copy.title}</strong>
      <span>{copy.tagline}</span>
      <p>{copy.notice}</p>
    </aside>
  );
}
