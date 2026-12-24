/** Reads judging categories the way people type them: "Innovation 10, Design - 20 marks, Pitch (25%)". */
export type ParsedCategory = { name: string; maxScore: number | null; weight: number | null };

const TAIL = /[\s:=(\-–—/]+(\d{1,3})\s*(%|percent|marks?|points?|pts?)?\s*\)?\s*$/i;

export function parseCategories(text: string): ParsedCategory[] {
  const parts = text.split(/[\n,;]+/).map((p) => p.replace(/^\s*and\s+/i, ""));
  // "Innovation, design and pitch" on one line: the last "and" separates two categories.
  // In a list with one per line it's part of the name ("Research and development").
  if (!/\n/.test(text.trim())) parts.push(...parts.pop()!.split(/\s+and\s+/i));
  const seen = new Set<string>();
  const out: ParsedCategory[] = [];
  for (const raw of parts) {
    let name = raw.replace(/^\s*(?:[-*•]|\(?\d{1,2}[.)])\s*/, "").trim();
    let maxScore: number | null = null;
    let weight: number | null = null;
    // Marks and a percentage can both be there: "Innovation 10 marks 25%".
    for (let i = 0; i < 2; i++) {
      const m = TAIL.exec(name);
      if (!m) break;
      const n = Number(m[1]);
      if (/%|percent/i.test(m[2] ?? "")) weight = n;
      else maxScore = n;
      name = name.slice(0, m.index).trim();
    }
    name = name.replace(/\s+/g, " ").replace(/[\s:(\-–—]+$/, "").slice(0, 60);
    if (name.length < 2 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name: name[0]!.toUpperCase() + name.slice(1), maxScore, weight });
  }
  return out;
}
