import type { Metadata } from "next";
import { PlainPage } from "@/components/public/PlainPage";

export const metadata: Metadata = { title: "Terms", description: "The rules for using HackNexus." };

export default function TermsPage() {
  return (
    <PlainPage
      title="Terms"
      file="terms.txt"
      updated="24 December 2026"
      intro="The rules for using HackNexus, in plain words. Each event can add its own rules on its page."
      sections={[
        { title: "Your account", body: [["Use your real name and an email you can open. Your name is printed on certificates.", "One account per person. Keep your password to yourself.", "Your check-in QR code is personal. Don't share it."]] },
        { title: "Your project", body: [[
          "Your project stays yours. Submitting it lets the organisers, judges and mentors look at it, and lets the event show its title, team name and links with the results.",
          "Submit only work your team is allowed to use, and credit code, designs and data that came from others.",
          "Your event's page says what may be built before the event starts.",
        ]] },
        { title: "Judging and results", body: ["Judges score projects against the criteria on the event page. The organisers publish the results, and their decision is final. They can correct a mistake after publishing."] },
        { title: "Don't", body: [["Try to get into accounts, data or parts of the site that aren't yours.", "Upload anything harmful, illegal or meant to break the site.", "Pretend to be someone else, or register people without asking them."]] },
        { title: "If rules are broken", body: ["Organisers can remove a registration, team or project, or switch off an account that breaks these terms or the code of conduct."] },
        { title: "The site itself", body: ["We work to keep HackNexus running, but can't promise it will never be down or lose something. Keep your own copy of your work. If the site is down near a deadline, follow the organisers' instructions."] },
      ]}
    />
  );
}
