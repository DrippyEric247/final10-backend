const SECRET_PATTERNS = [
  /vck_[A-Za-z0-9]+/g,
  /Bearer\s+[A-Za-z0-9._\-]+/gi,
  /AI_GATEWAY_API_KEY\s*[:=]\s*\S+/gi,
];

export function redactSecrets(value) {
  let text = String(value == null ? "" : value);
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, "[redacted]");
  }
  return text;
}

export function assertNoSecrets(value) {
  const text = String(value == null ? "" : value);
  return !/vck_[A-Za-z0-9]+/.test(text) && !/AI_GATEWAY_API_KEY\s*[:=]\s*\S+/.test(text);
}
