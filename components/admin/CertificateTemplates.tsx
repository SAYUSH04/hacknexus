"use client";

import { useRef, useState } from "react";
import { FileDown, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/utils";
import { pageSize, qrPlate, TEMPLATE_FONTS, TEMPLATE_MAX_BYTES, TEMPLATE_PIXELS, type TemplateKind, type TemplateLayout } from "@/lib/certificate-template";
import { useRouter } from "next/navigation";

type Template = { kind: TemplateKind; fileId: string; width: number; height: number; layout: TemplateLayout };

const TEXT: Record<TemplateKind, { title: string; what: string }> = {
  PARTICIPATION: { title: "Participation", what: "HackNexus adds each person's name and a QR code that proves the certificate is real." },
  AWARD: { title: "Finalists and winners", what: "HackNexus adds each person's name, their award (such as “First place”) and the QR code." },
};

export function CertificateTemplates({ hackathonId, templates }: { hackathonId: string; templates: Template[] }) {
  return (
    <div className="divide-y divide-line">
      {(["PARTICIPATION", "AWARD"] as const).map((kind) => {
        const template = templates.find((t) => t.kind === kind);
        return (
          <section key={kind} aria-label={`${TEXT[kind].title} design`} className="py-5 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold">{TEXT[kind].title}</h4>
                <p className="mt-0.5 text-[13px] text-muted">{template ? "Drag the name, award and QR code to where they belong." : <>Using HackNexus&apos; own design. {TEXT[kind].what}</>}</p>
              </div>
              <UploadDesign hackathonId={hackathonId} kind={kind} replace={!!template} />
            </div>
            {template && <Editor key={template.fileId} hackathonId={hackathonId} template={template} />}
          </section>
        );
      })}
    </div>
  );
}

/** Turns the first page of a PDF, or a picture, into a JPEG small enough to put on every certificate. */
async function toJpeg(file: File) {
  if (/\.(pptx?|docx?|odp|odt|key)$/i.test(file.name)) throw new Error("Save the design as a PDF first (in PowerPoint or Word: File, Save as, PDF), then upload the PDF.");
  const { pagesOf } = await import("@/lib/score-sheets/scan");
  for await (const page of pagesOf([file], TEMPLATE_PIXELS)) {
    if ("error" in page) throw new Error(page.error);
    for (const quality of [0.92, 0.85, 0.75, 0.6, 0.45]) {
      const blob = await new Promise<Blob | null>((done) => page.canvas.toBlob(done, "image/jpeg", quality));
      if (blob && blob.size <= TEMPLATE_MAX_BYTES) return { blob, pixels: Math.max(page.canvas.width, page.canvas.height) };
    }
  }
  throw new Error("The design couldn't be converted. Try saving it as a JPG first.");
}

function UploadDesign({ hackathonId, kind, replace }: { hackathonId: string; kind: TemplateKind; replace: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input
        ref={input}
        type="file"
        className="hidden"
        aria-label={`${TEXT[kind].title} design file`}
        accept="application/pdf,image/png,image/jpeg,image/webp,.pptx,.ppt,.docx,.doc"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            const { blob, pixels } = await toJpeg(file);
            const body = new FormData();
            body.append("kind", kind);
            body.append("file", blob, "design.jpg");
            const res = await fetch(`/api/hackathons/${hackathonId}/certificate-template`, { method: "POST", body });
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Upload failed. Try again.");
            if (pixels < 1500) toast.warning("Design uploaded, but it's a small picture and may look blurry in print.");
            else toast.success("Design uploaded. Check where the name goes.");
            router.refresh();
          } catch (err) {
            toast.error((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}>
        <Upload /> {replace ? "Replace design" : "Upload design"}
      </Button>
    </>
  );
}

function download(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.click();
}

type Item = keyof TemplateLayout;

function Editor({ hackathonId, template: t }: { hackathonId: string; template: Template }) {
  const { run, busy } = useAction();
  const [layout, setLayout] = useState(t.layout);
  const [saved, setSaved] = useState(t.layout);
  const [sample, setSample] = useState("Aisha Rahman");
  const grabbed = useRef<{ dx: number; dy: number } | null>(null);
  const page = pageSize(t);
  const plate = qrPlate(layout, page);
  const dirty = JSON.stringify(layout) !== JSON.stringify(saved);
  const url = `/api/hackathons/${hackathonId}/certificate-template`;

  const change = <K extends Item>(item: K, patch: Partial<TemplateLayout[K]>) => setLayout((l) => ({ ...l, [item]: { ...l[item], ...patch } }));
  const place = (item: Item, x: number, y: number) => {
    const tidy = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    // Snaps to the middle, where names nearly always go.
    change(item, { x: Math.abs(x - 0.5) < 0.008 ? 0.5 : tidy(x), y: tidy(y) });
  };
  const at = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const handle = (item: Item, label: string) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": `${label}. Drag it, or use the arrow keys.`,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const p = at(e);
      grabbed.current = { dx: layout[item].x - p.x, dy: layout[item].y - p.y };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!grabbed.current) return;
      const p = at(e);
      place(item, p.x + grabbed.current.dx, p.y + grabbed.current.dy);
    },
    onPointerUp: () => { grabbed.current = null; },
    onPointerCancel: () => { grabbed.current = null; },
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step) return;
      e.preventDefault();
      // Not through place(), whose snap would hold the item at the middle.
      const nudge = (v: number, d: number) => Math.min(1, Math.max(0, Math.round((v + d * 0.005) * 1000) / 1000));
      change(item, { x: nudge(layout[item].x, step[0]!), y: nudge(layout[item].y, step[1]!) });
    },
  });
  const grip = "absolute -translate-x-1/2 -translate-y-1/2 cursor-move touch-none select-none outline-1 outline-dashed outline-[#4b58c8] focus-visible:outline-2 focus-visible:outline-solid";
  const percent = (v: number) => `${v * 100}%`;

  /** `cqw` is a hundredth of the preview's width, so the text keeps its place and size on any screen. */
  const text = (item: "name" | "award", value: string) => {
    const box = layout[item];
    // About how wide these letters are; the PDF measures exactly.
    const size = Math.min(box.size, (box.w * page.width) / (Math.max(1, value.length) * 0.52));
    return (
      <div {...handle(item, item === "name" ? "Name" : "Award")} className={cn(grip, "flex items-center justify-center whitespace-nowrap")} style={{ left: percent(box.x), top: percent(box.y), width: percent(box.w), height: `${(box.size * 1.15 * 100) / page.width}cqw`, fontSize: `${(size * 100) / page.width}cqw`, color: box.color }}>
        <span style={{ font: TEMPLATE_FONTS[box.font].css, lineHeight: 1 }}>{value}</span>
      </div>
    );
  };

  const save = async () => {
    const done = await run(url, { method: "PATCH", body: { kind: t.kind, layout }, success: "Placement saved", refresh: false });
    if (done) setSaved(layout);
    return !!done;
  };

  return (
    <div className="mt-4 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="relative w-full overflow-hidden rounded-md border border-line-strong bg-white" style={{ aspectRatio: `${t.width} / ${t.height}`, containerType: "inline-size" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private file, already the right size */}
        <img src={`/api/files/${t.fileId}`} alt="Your certificate design" draggable={false} className="absolute inset-0 size-full" />
        {text("name", sample || "Name")}
        {t.kind === "AWARD" && layout.award.show && text("award", "First place")}
        {layout.qr.show && (
          <div {...handle("qr", "QR code")} className={cn(grip, "flex flex-col items-center justify-between bg-white text-[#16181d]")} style={{ left: percent(plate.x / page.width), top: percent(plate.y / page.height), width: percent(plate.width / page.width), height: percent(plate.height / page.height), padding: `${(plate.pad * 100) / page.width}cqw` }}>
            <svg viewBox="0 0 7 7" className="w-full" aria-hidden><path fill="currentColor" d="M0 0h3v3H0zM4 0h3v3H4zM0 4h3v3H0zM4 4h1v1H4zM6 4h1v1H6zM5 5h1v1H5zM4 6h1v1H4zM6 6h1v1H6z" /><path fill="#fff" d="M.5.5h2v2h-2zM4.5.5h2v2h-2zM.5 4.5h2v2h-2z" /><path fill="currentColor" d="M1 1h1v1H1zM5 1h1v1H5zM1 5h1v1H1z" /></svg>
            <span style={{ font: TEMPLATE_FONTS.sans.css, fontSize: `${(plate.code * 100) / page.width}cqw`, lineHeight: 1 }}>HNX-TEST-0000</span>
          </div>
        )}
      </div>

      <div className="grid gap-4">
        <TextControls label="Name" id={`${t.kind}-name`} box={layout.name} onChange={(p) => change("name", p)} />
        {t.kind === "AWARD" && (
          <>
            <Checkbox checked={layout.award.show} onChange={(e) => change("award", { show: e.target.checked })} label="Print the award" />
            {layout.award.show && <TextControls label="Award" id={`${t.kind}-award`} box={layout.award} onChange={(p) => change("award", p)} />}
          </>
        )}
        <Checkbox checked={layout.qr.show} onChange={(e) => change("qr", { show: e.target.checked })} label={<>Print the QR code <span className="text-muted">(without it, nobody can check that a certificate is real)</span></>} />
        {layout.qr.show && <Slider id={`${t.kind}-qr`} label="QR code size" value={layout.qr.w * 100} min={6} max={25} step={0.5} onChange={(v) => change("qr", { w: v / 100 })} />}
        <Field label="Try a name" htmlFor={`${t.kind}-sample`} hint="Only for the preview and the test. Try your longest name."><Input id={`${t.kind}-sample`} value={sample} maxLength={80} onChange={(e) => setSample(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="brand" loading={busy} disabled={!dirty} onClick={save}><Save /> Save placement</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={async () => { if (!dirty || (await save())) download(`${url}?kind=${t.kind}&name=${encodeURIComponent(sample)}`); }}><FileDown /> {dirty ? "Save and test" : "Test certificate"}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => confirm("Remove your design? These certificates go back to HackNexus' own design.") && run(url, { method: "DELETE", body: { kind: t.kind }, success: "Design removed" })}><Trash2 /> Remove design</Button>
        </div>
        {dirty && <p role="status" className="text-xs font-medium text-danger">The new placement isn&apos;t saved yet.</p>}
      </div>
    </div>
  );
}

function TextControls({ label, id, box, onChange }: { label: string; id: string; box: TemplateLayout["name"]; onChange: (patch: Partial<TemplateLayout["name"]>) => void }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-[13px] font-semibold">{label}</legend>
      <Slider id={`${id}-size`} label="Text size" value={box.size} min={8} max={90} step={1} onChange={(size) => onChange({ size })} />
      <Slider id={`${id}-width`} label="Widest it may get (longer text shrinks)" value={box.w * 100} min={10} max={100} step={1} onChange={(v) => onChange({ w: v / 100 })} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lettering" htmlFor={`${id}-font`}>
          <Select id={`${id}-font`} value={box.font} onChange={(e) => onChange({ font: e.target.value as typeof box.font })}>
            {Object.entries(TEMPLATE_FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
          </Select>
        </Field>
        <Field label="Colour" htmlFor={`${id}-color`}><Input id={`${id}-color`} type="color" value={box.color} onChange={(e) => onChange({ color: e.target.value })} className="h-9 p-1" /></Field>
      </div>
    </fieldset>
  );
}

function Slider({ id, label, value, onChange, ...range }: { id: string; label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return <Field label={label} htmlFor={id}><input id={id} type="range" className="w-full accent-brand" value={value} onChange={(e) => onChange(Number(e.target.value))} {...range} /></Field>;
}
