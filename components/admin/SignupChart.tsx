/**
 * Sign-ups per day: one series, so one colour and no legend.
 * Bars have 4px rounded tops, 2px gaps, a recessive baseline,
 * a hover tooltip per bar and a screen-reader table.
 */
export function SignupChart({ data }: { data: { day: string; n: number }[] }) {
  if (data.length === 0) return <p className="py-10 text-center text-sm text-muted">No sign-ups yet.</p>;
  const max = Math.max(...data.map((d) => d.n));
  const fmt = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <figure>
      <div className="flex h-40 items-end gap-[2px] border-b border-line" aria-hidden>
        {data.map((d) => (
          <div key={d.day} className="group relative flex h-full flex-1 items-end">
            <div className="w-full rounded-t-[4px] bg-brand transition-opacity group-hover:opacity-80" style={{ height: `${Math.max(2, (d.n / max) * 100)}%` }} />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] text-canvas shadow-pop group-hover:block">
              {fmt(d.day)} · <span className="tabular font-medium">{d.n}</span> sign-up{d.n === 1 ? "" : "s"}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted tabular">
        <span>{fmt(data[0]!.day)}</span>
        <span>peak {max}/day</span>
        <span>{fmt(data[data.length - 1]!.day)}</span>
      </div>
      <table className="sr-only">
        <caption>Sign-ups per day</caption>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.n}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
