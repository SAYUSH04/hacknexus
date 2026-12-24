import type { Metadata } from "next";
import { PlainPage } from "@/components/public/PlainPage";

export const metadata: Metadata = { title: "Code of conduct", description: "How we treat each other at HackNexus events." };

export default function ConductPage() {
  return (
    <PlainPage
      title="Code of conduct"
      file="be_kind.txt"
      updated="24 December 2026"
      intro="Hackathons are for everyone. This applies to participants, judges, mentors, volunteers, sponsors and organisers, at the venue and online."
      sections={[
        { title: "Do", body: [["Be kind, and help people who are new.", "Listen, share the work and give credit.", "Give feedback on the project, not the person.", "Look after the venue and other people's things."]] },
        { title: "Not allowed", body: [[
          "Harassment, threats, bullying or unwanted attention of any kind.",
          "Insults or jokes about someone's gender, identity, religion, caste, race, disability, looks, age or where they come from.",
          "Taking or sharing photos of someone who asked you not to.",
          "Touching or disturbing another team's devices, code or accounts.",
          "Cheating, or passing off someone else's work as yours.",
        ]] },
        { title: "If something happens", body: [
          "Tell any organiser or volunteer straight away. If you'd rather write, use the contact email on the event's page. Say what happened, where and who was involved. You don't need proof to ask for help.",
          "We share what you tell us only with the people who need to act on it. Nobody may punish you for reporting something in good faith.",
          "If someone is in danger, call the local emergency number first. In India that's 112.",
        ] },
        { title: "What organisers can do", body: ["They can give a warning, ask someone to leave, disqualify a team, or switch off an account."] },
      ]}
    />
  );
}
