"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import type { Question } from "@/lib/registration-questions";

const newId = () => Math.random().toString(36).slice(2, 12).padEnd(10, "0");

/** Adds and edits an event's own sign-up questions. Saved together with the rest of the event form. */
export function QuestionEditor({ questions, onChange, error }: { questions: Question[]; onChange: (q: Question[]) => void; error?: string }) {
  const update = (i: number, patch: Partial<Question>) => onChange(questions.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  return (
    <div className="grid gap-3">
      {questions.map((q, i) => (
        <div key={q.id} className="grid gap-3 rounded-md border border-line bg-sunken/40 p-3.5">
          <div className="grid gap-3 md:grid-cols-[1fr_180px]">
            <Field label={`Question ${i + 1}`} htmlFor={`ql-${q.id}`}>
              <Input id={`ql-${q.id}`} value={q.label} maxLength={200} placeholder="T-shirt size?" onChange={(e) => update(i, { label: e.target.value })} />
            </Field>
            <Field label="Answer type" htmlFor={`qt-${q.id}`}>
              <Select id={`qt-${q.id}`} value={q.type} onChange={(e) => update(i, { type: e.target.value as Question["type"] })}>
                <option value="text">Short text</option>
                <option value="choice">Pick one</option>
                <option value="yesno">Yes or no</option>
              </Select>
            </Field>
          </div>
          {q.type === "choice" && (
            <Field label="Choices" htmlFor={`qo-${q.id}`} hint="Separate them with commas.">
              <Input id={`qo-${q.id}`} defaultValue={q.options.join(", ")} placeholder="S, M, L, XL" onChange={(e) => update(i, { options: [...new Set(e.target.value.split(",").map((o) => o.trim()).filter(Boolean))] })} />
            </Field>
          )}
          <div className="flex items-center justify-between">
            <Checkbox checked={q.required} onChange={(e) => update(i, { required: e.target.checked })} label="Must be answered" />
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(questions.filter((_, n) => n !== i))}><Trash2 /> Remove</Button>
          </div>
        </div>
      ))}
      {error && <p className="text-xs text-danger">{error}</p>}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={questions.length >= 15} onClick={() => onChange([...questions, { id: newId(), label: "", type: "text", options: [], required: false }])}>
          <Plus /> Add a question
        </Button>
      </div>
    </div>
  );
}
