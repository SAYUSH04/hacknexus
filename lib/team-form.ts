// Pure helpers, shared by the import page and the server: what each column of a
// sign-up form holds, and which people one answer describes.

export const PERSON_FIELDS = ["name", "email", "phone", "organization"] as const;
export type PersonField = (typeof PERSON_FIELDS)[number];
/** Person 0 is the leader, 1 is the second member, and so on. */
export type ColumnTarget = "skip" | "note" | "team" | "members" | `p${number}.${PersonField}`;
export const MAX_PEOPLE = 10;
export const TARGET_PATTERN = /^(skip|note|team|members|p\d\.(name|email|phone|organization))$/;

export type FormPerson = { name: string; email: string; phone: string; organization: string };
export type FormTeam = { teamName: string; people: FormPerson[]; notes: { q: string; a: string }[]; warnings: string[] };

const FIELD_LABEL: Record<PersonField, string> = { name: "name", email: "email", phone: "phone", organization: "college" };
export const personLabel = (i: number) => (i === 0 ? "Leader" : `Member ${i + 1}`);
export const targetLabel = (t: ColumnTarget) => {
  if (t === "skip") return "Don't import";
  if (t === "note") return "Keep as a note";
  if (t === "team") return "Team name";
  if (t === "members") return "All member names in one cell";
  const [p, f] = t.slice(1).split(".") as [string, PersonField];
  return `${personLabel(Number(p))}: ${FIELD_LABEL[f]}`;
};
const splitTarget = (t: ColumnTarget) => {
  const m = /^p(\d)\.(\w+)$/.exec(t);
  return m ? { person: Number(m[1]), field: m[2] as PersonField } : null;
};

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const PEOPLE = "(?:team ?)?(?:member|participant|teammate|team mate|player|student|person)";

/** Which numbered member a heading talks about ("Member 2 Email", "3rd member name"), or null. */
function memberNumber(h: string): number | null {
  const m = new RegExp(`\\b${PEOPLE}s? ?(?:no\\.? ?|number ?)?[-#:(]? ?(\\d)\\b`).exec(h) ?? new RegExp(`\\b(\\d) ?(?:st|nd|rd|th)? ?${PEOPLE}\\b`).exec(h);
  if (m) return Number(m[1]);
  const word = ORDINALS.findIndex((o) => new RegExp(`\\b${o} ${PEOPLE}\\b`).test(h));
  return word >= 0 ? word + 1 : null;
}

function fieldOf(h: string): PersonField | null {
  if (/\b(e-?|g)?mail/.test(h)) return "email";
  if (/\b(roll|reg(istration)?|enrol\w*|usn|prn|admission|id|aadhaa?r|year|semester|sem|branch|department|dept|course|gender|age|size|count|github|linkedin|resume|address|city|state)\b/.test(h)) return null;
  if (/\b(phone|mobile|whats ?app|contact|cell|telephone|ph)\b/.test(h)) return "phone";
  if (/\b(college|university|institut\w*|school|organi[sz]ation|company)\b/.test(h)) return "organization";
  if (/\bnames?\b/.test(h)) return "name";
  return null;
}

/** A first guess at every column from its heading. The admin can correct it. */
export function guessColumns(headers: string[]): ColumnTarget[] {
  const out: ColumnTarget[] = headers.map(() => "note");
  const taken = new Map<ColumnTarget, number>();
  /** Which columns named their person ("Leader email"); those beat a plain "Email". */
  const explicit = new Set<number>();
  let current = 0;
  /** "Member 1 (Leader)" says which numbered member leads; their other columns may only say "Member 1". */
  let leaderNumber: number | null = null;
  const put = (i: number, person: number, field: PersonField, named: boolean) => {
    const t: ColumnTarget = `p${person}.${field}`;
    const before = taken.get(t);
    if (before !== undefined) {
      if (!named || explicit.has(before)) return false;
      out[before] = "note";
    }
    out[i] = t;
    taken.set(t, i);
    if (named) explicit.add(i);
    return true;
  };

  headers.forEach((raw, i) => {
    const h = raw.toLowerCase().replace(/[’']s\b/g, "").replace(/[^\p{L}\p{N}@.#:()-]+/gu, " ").trim();
    if (/^(timestamp|submitted at|score)$/.test(h)) { out[i] = "skip"; return; }
    // "Join the WhatsApp group and add your team members" is a yes or no, not a phone number or a list of people.
    if (/\bjoin(ed)?\b|\bwhat ?s? ?app (group|community|link)\b/.test(h)) return;
    const leads = /\b(leader|lead|captain|head)\b/.test(h);
    const field = fieldOf(h);
    const number = memberNumber(h);
    if (!leads && number === null) {
      if (/\bteam ?name\b|\bname of (the |your )?team\b|^team$/.test(h)) {
        if (!taken.has("team")) { out[i] = "team"; taken.set("team", i); }
        return;
      }
      if (/\b(members|participants|teammates|team mates|(member|participant|teammate) names)\b/.test(h) && !/\b(number|no|count|many|size|total)\b/.test(h)) {
        if (!taken.has("members") && (field === "name" || field === null)) { out[i] = "members"; taken.set("members", i); }
        return;
      }
    }
    if (leads || number !== null) {
      if (leads && number !== null) leaderNumber = number;
      current = leads || number === leaderNumber ? 0 : Math.min(number!, MAX_PEOPLE - 1);
      // "Team Leader" or "Member 2" on its own asks for the name.
      const bare = new RegExp(`^(team )?(leader|lead|captain)( \\(.*\\))?$|^${PEOPLE} ?[-#:(]? ?\\d ?\\)?(?: \\(.*\\))?$`).test(h);
      const f = field ?? (bare ? "name" : null);
      if (f) put(i, current, f, true);
      return;
    }
    if (!field) return;
    // A plain "Name" / "Email" is the leader's, then the person the last columns were
    // about, then the next person (forms often repeat the same questions).
    if (put(i, 0, field, false) || put(i, current, field, false)) return;
    if (field === "name" && current + 1 < MAX_PEOPLE) current++;
    put(i, current, field, false);
  });

  // "Member 1" is the leader when the form has no separate leader questions.
  const has = (p: number, f: PersonField = "name") => out.includes(`p${p}.${f}`);
  if (!has(0) && has(1)) {
    const shifted = out.map((t): ColumnTarget => {
      const s = splitTarget(t);
      if (!s) return t;
      if (s.person === 0) return has(1, s.field) ? "note" : t;
      return `p${s.person - 1}.${s.field}`;
    });
    return shifted;
  }
  // "Leader, Member 1, Member 2": member 1 is the second person, which is already how they are numbered.
  // "Leader, Member 2, Member 3" leaves a gap; close it so the labels match.
  const used = [...new Set(out.map((t) => splitTarget(t)?.person).filter((p): p is number => p !== undefined))].sort((a, b) => a - b);
  if (used[0] !== 0) return out;
  return out.map((t): ColumnTarget => {
    const s = splitTarget(t);
    return s ? `p${used.indexOf(s.person)}.${s.field}` : t;
  });
}

// Forms that make every member required get all sorts of fillers from smaller teams.
const BLANK = /^(n[./]?a\.?|nill?|none|no|null|not applicable|no (?:more )?(?:one|members?)|[-–—._x]+)$/i;
const value = (s: string | undefined) => (s && !BLANK.test(s.trim()) ? s.trim() : "");
const EMAIL = /[^\s<>(),;:|"']+@[^\s<>(),;:|"']+\.[a-z]{2,}/i;
const PHONE = /\+?\d[\d ()-]{7,16}\d/;

export const nameKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const tidyName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 80);

/** "1. Asha Rao - asha@x.com, 2. Ravi" → people. A piece holding only an email or phone belongs to the name before it. */
export function parseMemberList(cell: string): FormPerson[] {
  const people: FormPerson[] = [];
  for (const piece of cell.split(/[\n,;|]+|\s&\s|\sand\s/i)) {
    const email = EMAIL.exec(piece)?.[0] ?? "";
    let rest = piece.replace(email, " ");
    const phone = PHONE.exec(rest)?.[0] ?? "";
    rest = rest.replace(phone, " ");
    const name = value(tidyName(rest.replace(/^\s*(?:\(?\d{1,2}[.):]|\d{1,2}\s*-|[-•*])\s*/, "").replace(/[<>()[\]:]+/g, " ").replace(/\s[-–]+(?=\s|$)/g, " ")));
    const last = people.at(-1);
    if (name && /\p{L}/u.test(name)) people.push({ name, email, phone: phone.trim(), organization: "" });
    else if (last && (email || phone)) {
      last.email ||= email;
      last.phone ||= phone.trim();
    }
  }
  return people;
}

const VALID_EMAIL = /^[a-z0-9.!#$%&*+/=?^_{}~-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/;

/**
 * Whose answer each kept column is, when the same question is asked once per
 * person ("Diet choice" after each member's name). Null where it's asked once.
 */
function noteOwners(headers: string[], columns: ColumnTarget[]): (number | null)[] {
  const keys = headers.map((h) => nameKey(h));
  const times = new Map<string, number>();
  columns.forEach((t, i) => t === "note" && times.set(keys[i]!, (times.get(keys[i]!) ?? 0) + 1));
  let person: number | null = null;
  return columns.map((t, i) => {
    person = splitTarget(t)?.person ?? person;
    return t === "note" && times.get(keys[i]!)! > 1 ? person : null;
  });
}

/** Reads one answer using the chosen columns. */
export function readAnswer(headers: string[], row: string[], columns: ColumnTarget[]): FormTeam {
  const slots: FormPerson[] = [];
  const list: FormPerson[] = [];
  const kept: { q: string; a: string; person: number | null }[] = [];
  const owners = noteOwners(headers, columns);
  const warnings: string[] = [];
  let teamName = "";
  columns.forEach((t, i) => {
    const v = value(row[i]);
    if (!v || t === "skip") return;
    if (t === "note") kept.push({ q: headers[i]!, a: v, person: owners[i]! });
    else if (t === "team") teamName = v;
    else if (t === "members") list.push(...parseMemberList(v));
    else {
      const s = splitTarget(t)!;
      while (slots.length <= s.person) slots.push({ name: "", email: "", phone: "", organization: "" });
      slots[s.person]![s.field] = v;
    }
  });

  const notes = kept.map(({ q, a, person }) => ({ q: person === null ? q : `${q} (${tidyName(slots[person]?.name ?? "") || personLabel(person)})`, a }));

  const people: FormPerson[] = [];
  const lead = slots[0];
  if (lead && !lead.name && (lead.email || lead.phone)) warnings.push("The leader's name is missing.");
  for (const [i, p] of [...slots, ...list].entries()) {
    const isLeader = i === 0 && slots.length > 0;
    // College or phone alone isn't a person; forms often repeat the college.
    if (!p.name && !p.email && !isLeader) continue;
    let email = p.email.toLowerCase().replace(/^mailto:/, "").trim();
    const name = tidyName(p.name) || email.split("@")[0]!;
    if (email && (!VALID_EMAIL.test(email) || email.length > 200)) {
      warnings.push(`${name || "The leader"}'s email "${email.slice(0, 60)}" isn't valid, so it's left out.`);
      email = "";
    }
    const same = people.find((o) => (email && o.email === email) || (nameKey(o.name) === nameKey(name) && (!email || !o.email) && (!p.phone || !o.phone || p.phone === o.phone)));
    if (same) {
      if (nameKey(same.name) === nameKey(name)) {
        // The leader is often listed again among the members.
        same.email ||= email;
        same.phone ||= p.phone;
        continue;
      }
      warnings.push(`${name} has the same email as ${same.name}, so it's kept for ${same.name} only.`);
      email = "";
    }
    people.push({ name, email, phone: p.phone.replace(/\s+/g, " ").slice(0, 30), organization: tidyName(p.organization).slice(0, 100) });
  }
  // One "College" question covers the whole team unless members were asked too.
  const college = people[0]?.organization;
  if (college && !columns.some((t) => (splitTarget(t)?.person ?? 0) > 0 && t.endsWith(".organization"))) {
    for (const p of people) p.organization ||= college;
  }
  return { teamName: teamName.replace(/\s+/g, " ").slice(0, 80), people, notes, warnings };
}
