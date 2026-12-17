import React from "react";
import { resolveMoneyBackGuarantee } from "../../lib/ebayMoneyBackGuarantee";
import "./ebayMoneyBackGuarantee.css";

export function EbayMoneyBackGuaranteeChip({ item, intelligence, className = "", compact = false }) {
  const mbg = intelligence?.moneyBackGuarantee || resolveMoneyBackGuarantee(item);
  if (!mbg?.applicable) return null;
  const label = compact ? mbg.compactLabel || "MBG" : mbg.shortLabel;
  return (
    <span
      className={`ebay-mbg-chip ${compact ? "ebay-mbg-chip--compact" : ""} ${className}`.trim()}
      aria-label={`eBay ${mbg.shortLabel}. ${mbg.disclaimer}`}
    >
      <span className="ebay-mbg-chip__icon" aria-hidden>
        🛡
      </span>
      {label}
    </span>
  );
}

export function EbayMoneyBackGuaranteeBackSection({ moneyBackGuarantee: mbg }) {
  if (!mbg?.applicable) return null;
  return (
    <section className="scout-back-section scout-mbg-section" aria-label="eBay Money Back Guarantee">
      <h3>{mbg.sectionTitle}</h3>
      <p className="scout-back-insight">{mbg.summary}</p>
      <p className="scout-back-muted">
        <a href={mbg.policyUrl} target="_blank" rel="noreferrer">
          eBay Money Back Guarantee policy
        </a>
      </p>
      <p className="scout-back-muted">{mbg.disclaimer}</p>
      {mbg.coverageNote ? <p className="scout-back-muted">{mbg.coverageNote}</p> : null}
      {mbg.notAuthenticity ? <p className="scout-back-muted">{mbg.notAuthenticity}</p> : null}
    </section>
  );
}

export function EbayMoneyBackGuaranteeInline({ item, className = "" }) {
  const mbg = resolveMoneyBackGuarantee(item);
  if (!mbg.applicable) return null;
  return (
    <p className={`ebay-mbg-inline ${className}`.trim()}>
      <EbayMoneyBackGuaranteeChip item={item} compact />
      <span className="ebay-mbg-inline__hint"> Purchase protection — verify on eBay. </span>
      <a href={mbg.policyUrl} target="_blank" rel="noreferrer" className="ebay-mbg-inline__link">
        Policy
      </a>
    </p>
  );
}