import { requireRole } from "@/lib/auth/session";
import { aiEnabled } from "@/lib/ai";
import { extras } from "@/lib/features";
import { findConflicts, listFaq, listSchedule } from "@/services/schedule";
import { recentQuestions } from "@/services/assistant";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RelativeTime } from "@/components/common/date-time";
import { FaqEditor, ScheduleEditor } from "@/components/schedule/ScheduleEditor";

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  // Checked here too: a layout alone can be skipped by a crafted client-navigation request.
  await requireRole("ADMIN");
  const { id } = await params;
  const [items, faqs, questions] = await Promise.all([listSchedule(id), listFaq(id), extras.assistant ? recentQuestions(id, 25) : []]);
  const conflicts = findConflicts(items);
  const unanswered = questions.filter((q) => !q.answered);

  return (
    <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[1fr_420px]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Schedule</CardTitle>
            <CardDescription>Shown on the public event page and in every participant&apos;s event space, in their own time zone.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {conflicts.length > 0 && (
            <ul className="mb-4 space-y-1 rounded-md bg-warning-soft p-3 text-[13px] text-warning">
              {conflicts.map((c, i) => <li key={i}>“{c.a}” and “{c.b}” overlap in {c.location}.</li>)}
            </ul>
          )}
          <ScheduleEditor hackathonId={id} items={items} aiEnabled={aiEnabled()} />
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader><div><CardTitle>Official FAQ</CardTitle><CardDescription>{extras.assistant ? "The event assistant answers from these first, along with your rules and schedule." : "Shown on the public event page."}</CardDescription></div></CardHeader>
          <CardContent><FaqEditor hackathonId={id} faqs={faqs} /></CardContent>
        </Card>
        {extras.assistant && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>What people are asking</CardTitle>
                <CardDescription>
                  {unanswered.length ? `${unanswered.length} recent question${unanswered.length === 1 ? "" : "s"} the assistant couldn't answer. Add them to the FAQ.` : "Questions asked to the event assistant."}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {questions.length === 0 ? (
                <p className="text-sm text-muted">No questions yet.</p>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {questions.map((q) => (
                    <li key={q.id} className="py-2">
                      <p className={q.answered ? "" : "font-medium text-warning"}>{q.question}</p>
                      <p className="text-xs text-muted">{q.user?.name ?? "Someone"} · <RelativeTime value={q.createdAt} />{q.answered ? "" : " · not answered"}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
