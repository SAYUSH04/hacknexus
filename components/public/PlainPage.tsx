import { Window } from "@/components/common/retro";

/** A page of plain text sections: privacy, terms, code of conduct. */
export function PlainPage({ title, intro, file, updated, sections }: { title: string; intro: string; file: string; updated: string; sections: { title: string; body: (string | string[])[] }[] }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-3 text-[15px] text-ink-2">{intro}</p>
      <p className="mt-1 text-xs text-muted">Last updated {updated}</p>
      <Window title={file} className="mt-8" bodyClassName="space-y-8 p-6 sm:p-8">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="mb-2 text-lg font-bold">{s.title}</h2>
            <div className="space-y-2.5 text-[15px] leading-relaxed text-ink-2">
              {s.body.map((b, i) => (Array.isArray(b) ? <ul key={i} className="list-disc space-y-1.5 pl-5">{b.map((x) => <li key={x}>{x}</li>)}</ul> : <p key={i}>{b}</p>))}
            </div>
          </section>
        ))}
      </Window>
    </div>
  );
}
