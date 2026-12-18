"use client";

import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/misc";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/client";
import { humanize } from "@/lib/utils";

type Match = {
  id: string; name: string; organization?: string | null; bio?: string | null; skills: string[]; interests: string[];
  experienceLevel: string | null; preferredRole: string | null; score: number; reasons: string[];
  members?: number; maxMembers?: number; trackName?: string | null; description?: string | null;
};

function useMatches(url: string) {
  const [state, setState] = useState<{ matches: Match[]; ai: boolean; openSlots?: number } | null>(null);
  const [loading, setLoading] = useState<false | "basic" | "ai">(false);
  async function load(ai: boolean) {
    setLoading(ai ? "ai" : "basic");
    try {
      setState(await api(url, { body: { ai } }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return { state, loading, load };
}

function Controls({ loaded, loading, load, aiEnabled, label }: { loaded: boolean; loading: false | "basic" | "ai"; load: (ai: boolean) => void; aiEnabled: boolean; label: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" loading={loading === "basic"} disabled={!!loading} onClick={() => load(false)}>{loaded ? "Refresh" : label}</Button>
      {aiEnabled && <Button size="sm" variant="brand" loading={loading === "ai"} disabled={!!loading} onClick={() => load(true)}>Rank with AI</Button>}
    </div>
  );
}

function Fit({ score }: { score: number }) {
  const label = score >= 60 ? "Strong fit" : score >= 30 ? "Good fit" : "Possible fit";
  return <span className="text-[11px] font-medium text-muted tabular">{label}</span>;
}

/** For a team: people worth inviting. */
export function TeammateSuggestions({ teamId, isLeader, aiEnabled }: { teamId: string; isLeader: boolean; aiEnabled: boolean }) {
  const { state, loading, load } = useMatches(`/api/teams/${teamId}/matches`);
  const { run, busy } = useAction();
  const [invited, setInvited] = useState<Set<string>>(new Set());
  return (
    <div className="space-y-4">
      <Controls loaded={!!state} loading={loading} load={load} aiEnabled={aiEnabled} label="Find teammates" />
      {state && state.openSlots === 0 && <p className="text-sm text-muted">Your team is full, including pending invites.</p>}
      {state && state.openSlots !== 0 && state.matches.length === 0 && (
        <p className="text-sm text-muted">Nobody is looking for a team right now. Turn on &quot;Looking for members&quot; so solo participants can find you.</p>
      )}
      {state && state.matches.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {state.matches.map((m) => (
            <li key={m.id} className="flex items-start gap-3 px-3 py-3">
              <Avatar name={m.name} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <p className="text-sm font-medium">{m.name}</p>
                  <span className="text-xs text-muted">{[m.organization, m.preferredRole, m.experienceLevel && humanize(m.experienceLevel)].filter(Boolean).join(" · ")}</span>
                  {!state.ai && <Fit score={m.score} />}
                </div>
                <p className="mt-0.5 text-[13px] text-ink-2">{m.reasons.join(". ")}</p>
                <div className="mt-1.5 flex flex-wrap gap-1">{m.skills.slice(0, 6).map((s) => <Badge key={s}>{s}</Badge>)}</div>
              </div>
              {isLeader && (
                <Button size="sm" variant="outline" disabled={busy || invited.has(m.id)}
                  onClick={async () => {
                    const ok = await run(`/api/teams/${teamId}/invites`, { body: { userId: m.id }, success: `Invite sent to ${m.name}` });
                    if (ok) setInvited((s) => new Set(s).add(m.id));
                  }}>
                  <UserPlus /> {invited.has(m.id) ? "Invited" : "Invite"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {state?.ai && <p className="text-[11px] text-faint">Ranked by Claude from skills, interests and roles. Only people who opted in are shown.</p>}
    </div>
  );
}

/** For a solo participant: teams with open spots. */
export function TeamSuggestions({ hackathonId, aiEnabled }: { hackathonId: string; aiEnabled: boolean }) {
  const { state, loading, load } = useMatches(`/api/hackathons/${hackathonId}/matches`);
  const { run, busy } = useAction();
  const [asked, setAsked] = useState<Set<string>>(new Set());
  return (
    <div className="space-y-4">
      <Controls loaded={!!state} loading={loading} load={load} aiEnabled={aiEnabled} label="Suggest teams for me" />
      {state && state.matches.length === 0 && <p className="text-sm text-muted">No teams are advertising open spots yet. Create your own and invite people.</p>}
      {state && state.matches.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {state.matches.map((t) => (
            <li key={t.id} className="flex flex-col rounded-lg border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 font-medium"><Users className="size-3.5 text-muted" />{t.name}</p>
                  <p className="text-xs text-muted">{t.members}/{t.maxMembers} members{t.trackName ? ` · ${t.trackName}` : ""}</p>
                </div>
                {!state.ai && <Fit score={t.score} />}
              </div>
              {t.reasons.length > 0 && <p className="mt-2 text-[13px] text-ink-2">{t.reasons.join(". ")}</p>}
              <div className="mt-2 flex flex-wrap gap-1">{t.skills.slice(0, 5).map((s) => <Badge key={s}>{s}</Badge>)}</div>
              <div className="mt-auto pt-3">
                <Button size="sm" variant="outline" disabled={busy || asked.has(t.id)}
                  onClick={async () => {
                    const ok = await run(`/api/teams/${t.id}/request`, { body: {}, success: "Request sent to the team lead" });
                    if (ok) setAsked((s) => new Set(s).add(t.id));
                  }}>
                  {asked.has(t.id) ? "Request sent" : "Ask to join"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {state?.ai && <p className="text-[11px] text-faint">Ranked by Claude from your profile and each team&apos;s skills.</p>}
    </div>
  );
}
