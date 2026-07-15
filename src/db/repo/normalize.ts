export function normalizeName(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
