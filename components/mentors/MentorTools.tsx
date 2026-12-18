"use client";

import { useState } from "react";
import { CalendarPlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { DateTime, RelativeTime } from "@/components/common/date-time";
import { StatusBadge } from "@/components/common/status";
import { useAction } from "@/hooks/use-action";
import { localToIso } from "@/lib/client";

type Slot = { id: string; startsAt: string | Date; endsAt: string | Date; topic: string | null; location: string | null; team: { id: string; name: string } | null; mentor?: { id: string; name: string } };
type Request = {
  id: string; topic: string; details: string; status: string; response: string | null; createdAt: string | Date; mentorId: string | null;
  team: { id: string; name: string }; requester: { name: string }; session: { startsAt: string | Date } | null;
};

const t = (d: string | Date) => new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** Mentor: publish office hours as bookable slots. */
export function SlotCreator({ hackathonId }: { hackathonId: string }) {
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const ok = await run<{ created: number }>(`/api/hackathons/${hackathonId}/mentor-slots`, {
          body: {
            startsAt: localToIso(String(f.get("startsAt"))), endsAt: localToIso(String(f.get("endsAt"))),
            slotMinutes: Number(f.get("slotMinutes")), topic: f.get("topic"), location: f.get("location"),
          },
          success: "Office hours published",
        });
        if (ok) form.reset();
      }}
    >
      <div className="grid gap-3 [&_input]:min-w-0">
        <Field label="From" htmlFor="mFrom"><Input id="mFrom" name="startsAt" type="datetime-local" required /></Field>
        <Field label="Until" htmlFor="mTo"><Input id="mTo" name="endsAt" type="datetime-local" required /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
        <Field label="Each slot" htmlFor="mLen">
          <Select id="mLen" name="slotMinutes" defaultValue="20">{[15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select>
        </Field>
        <Field label="Topic" htmlFor="mTopic"><Input id="mTopic" name="topic" maxLength={120} placeholder="Backend, ML, pitching" /></Field>
      </div>
      <Field label="Where" htmlFor="mLoc"><Input id="mLoc" name="location" maxLength={200} placeholder="Mentor corner or a call link" /></Field>
      <div><Button type="submit" variant="brand" loading={busy}><CalendarPlus /> Publish slots</Button></div>
    </form>
  );
}

export function MentorSlotList({ slots }: { slots: Slot[] }) {
  const { run, busy } = useAction();
  if (!slots.length) return <p className="text-sm text-muted">No upcoming slots. Publish a block of office hours above.</p>;
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {slots.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
          <div className="min-w-0">
            <p><DateTime value={s.startsAt} format="short" /> <span className="tabular" suppressHydrationWarning>{t(s.startsAt)}–{t(s.endsAt)}</span>{s.topic && <span className="text-muted"> · {s.topic}</span>}</p>
            <p className="text-xs text-muted">{s.team ? <>Booked by <span className="font-medium text-ink">{s.team.name}</span></> : "Open"}{s.location ? ` · ${s.location}` : ""}</p>
          </div>
          <Button size="icon-sm" variant="ghost" aria-label="Remove slot" disabled={busy}
            onClick={() => confirm(s.team ? `${s.team.name} booked this. Cancel it and tell them?` : "Remove this slot?") && run(`/api/mentor-slots/${s.id}`, { method: "DELETE", success: "Slot removed" })}>
            <Trash2 />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Mentor: the request queue. */
export function MentorRequestQueue({ requests, mySlots, meId }: { requests: Request[]; mySlots: Slot[]; meId: string }) {
  if (!requests.length) return <p className="text-sm text-muted">No requests yet. Teams can ask for help from their event page.</p>;
  return (
    <ul className="space-y-3">
      {requests.map((r) => <RequestCard key={r.id} r={r} mySlots={mySlots} meId={meId} />)}
    </ul>
  );
}

function RequestCard({ r, mySlots, meId }: { r: Request; mySlots: Slot[]; meId: string }) {
  const { run, busy } = useAction();
  const [accepting, setAccepting] = useState(false);
  const free = mySlots.filter((s) => !s.team || s.team.id === r.team.id);
  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{r.topic}</p>
          <p className="text-xs text-muted">{r.team.name} · {r.requester.name} · <RelativeTime value={r.createdAt} />{r.mentorId === meId && r.status === "OPEN" ? " · sent to you" : ""}</p>
        </div>
        <StatusBadge status={r.status} />
      </div>
      <p className="prose-plain mt-2 text-[13px] text-ink-2">{r.details}</p>
      {r.response && <p className="mt-2 rounded bg-sunken px-2.5 py-1.5 text-[13px]"><span className="font-medium">Reply: </span>{r.response}</p>}
      {r.session && <p className="mt-1 text-xs text-muted">Session <DateTime value={r.session.startsAt} /></p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {r.status === "OPEN" && !accepting && <Button size="sm" variant="brand" onClick={() => setAccepting(true)}>Take this</Button>}
        {r.status === "ACCEPTED" && <Button size="sm" variant="outline" loading={busy} onClick={() => run(`/api/mentor-requests/${r.id}`, { method: "PATCH", body: { action: "resolve" }, success: "Marked as resolved" })}>Mark resolved</Button>}
      </div>
      {accepting && (
        <form
          className="mt-3 grid gap-2 border-t border-line pt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ok = await run(`/api/mentor-requests/${r.id}`, { method: "PATCH", body: { action: "accept", response: f.get("response"), sessionId: f.get("sessionId") || null }, success: "The team has been told" });
            if (ok) setAccepting(false);
          }}
        >
          <Textarea name="response" rows={2} maxLength={1000} placeholder="Where to find you, or a first pointer" aria-label="Reply to the team" />
          {free.length > 0 && (
            <Select name="sessionId" defaultValue="" aria-label="Book one of your slots">
              <option value="">Don&apos;t book a slot</option>
              {free.map((s) => <option key={s.id} value={s.id} suppressHydrationWarning>{new Date(s.startsAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</option>)}
            </Select>
          )}
          <div className="flex gap-2"><Button type="submit" size="sm" variant="brand" loading={busy}>Accept</Button><Button type="button" size="sm" variant="ghost" onClick={() => setAccepting(false)}>Cancel</Button></div>
        </form>
      )}
    </li>
  );
}

/** Participant: book a mentor slot for your team. */
export function SlotBooking({ slots, teamId, mentors }: { slots: Slot[]; teamId: string | null; mentors: { id: string; name: string; expertise: string | null; skills: string[] }[] }) {
  const { run, busy } = useAction();
  const [mentor, setMentor] = useState("");
  const shown = slots.filter((s) => (!mentor || s.mentor?.id === mentor) && (!s.team || s.team.id === teamId));
  return (
    <div className="space-y-3">
      {mentors.length > 1 && (
        <Select value={mentor} onChange={(e) => setMentor(e.target.value)} className="h-8 max-w-xs text-[13px]" aria-label="Filter by mentor">
          <option value="">All mentors</option>
          {mentors.map((m) => <option key={m.id} value={m.id}>{m.name}{m.expertise ? ` · ${m.expertise}` : ""}</option>)}
        </Select>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-muted">No open slots right now. Send a request instead and a mentor will pick it up.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {shown.slice(0, 24).map((s) => {
            const mine = s.team?.id === teamId;
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-md border border-line px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{s.mentor?.name}</p>
                  <p className="truncate text-xs text-muted"><DateTime value={s.startsAt} format="short" /> <span suppressHydrationWarning>{t(s.startsAt)}</span>{s.topic ? ` · ${s.topic}` : ""}{s.location ? ` · ${s.location}` : ""}</p>
                </div>
                {teamId && (mine ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/mentor-slots/${s.id}/booking`, { method: "DELETE", success: "Booking cancelled" })}>Cancel</Button>
                ) : (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/api/mentor-slots/${s.id}/booking`, { body: { teamId }, success: "Booked. The mentor has been told." })}>Book</Button>
                ))}
              </li>
            );
          })}
        </ul>
      )}
      {!teamId && <p className="text-xs text-muted">Join or create a team to book a slot.</p>}
    </div>
  );
}

export function MentorRequestForm({ hackathonId, teamId, mentors }: { hackathonId: string; teamId: string; mentors: { id: string; name: string; expertise: string | null }[] }) {
  const { run, busy } = useAction();
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const ok = await run(`/api/hackathons/${hackathonId}/mentor-requests`, {
          body: { teamId, topic: f.get("topic"), details: f.get("details"), mentorId: f.get("mentorId") || null },
          success: "Request sent to mentors",
        });
        if (ok) form.reset();
      }}
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
        <Input name="topic" required minLength={3} maxLength={120} placeholder="Our model overfits on the sample data" aria-label="Topic" />
        <Select name="mentorId" defaultValue="" aria-label="Mentor">
          <option value="">Any mentor</option>
          {mentors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
      </div>
      <Textarea name="details" required minLength={10} maxLength={2000} rows={2} placeholder="What you tried and where you're stuck" aria-label="Details" />
      <div><Button type="submit" size="sm" variant="outline" loading={busy}>Ask a mentor</Button></div>
    </form>
  );
}

export function TeamRequestList({ requests }: { requests: { id: string; topic: string; status: string; response: string | null; mentor: { name: string } | null; session: { startsAt: string | Date } | null }[] }) {
  const { run, busy } = useAction();
  if (!requests.length) return null;
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {requests.map((r) => (
        <li key={r.id} className="px-3 py-2.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium">{r.topic}</p>
            <StatusBadge status={r.status} label={r.status === "ACCEPTED" ? "Mentor assigned" : undefined} />
          </div>
          <p className="text-xs text-muted">
            {r.mentor ? `${r.mentor.name}` : "Waiting for a mentor"}
            {r.session && <> · session <DateTime value={r.session.startsAt} /></>}
          </p>
          {r.response && <p className="mt-1 text-[13px] text-ink-2">{r.response}</p>}
          {(r.status === "OPEN" || r.status === "ACCEPTED") && (
            <div className="mt-1.5 flex gap-2">
              {r.status === "ACCEPTED" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/mentor-requests/${r.id}`, { method: "PATCH", body: { action: "resolve" }, success: "Glad it's sorted" })}>Resolved</Button>}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(`/api/mentor-requests/${r.id}`, { method: "PATCH", body: { action: "cancel" }, success: "Request withdrawn" })}>Withdraw</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
