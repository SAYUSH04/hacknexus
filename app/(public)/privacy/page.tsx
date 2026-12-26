import type { Metadata } from "next";
import { PlainPage } from "@/components/public/PlainPage";

export const metadata: Metadata = { title: "Privacy", description: "What HackNexus stores about you, who can see it and how to have it removed." };

export default function PrivacyPage() {
  return (
    <PlainPage
      title="Privacy"
      file="privacy.txt"
      updated="24 December 2026"
      intro="What HackNexus stores about you, who can see it, and how to have it removed."
      sections={[
        { title: "What we store", body: [[
          "Your account: name, email and a scrambled (hashed) password. Nobody can read your password, including the organisers.",
          "Your profile, if you fill it in: college or company, bio, skills, interests, experience and links.",
          "Your registrations: what you wrote on the sign-up form, your phone number if you gave one, and your answers to the event's questions.",
          "What you do at an event: your team, project, uploaded files, check-ins, meals or items collected, help requests, scores and certificates.",
        ]] },
        { title: "Who can see it", body: [[
          "Organisers can see everything listed above except your password. Your phone number and sign-up answers are shown to organisers only.",
          "Your teammates see your name, email, skills and GitHub link.",
          "Judges see your project once it's submitted, and your name, college or company, skills, experience and links.",
          "Volunteers can look up your name, email, college or company and team to check you in, and see help requests you send.",
          "Mentors see your team's requests for help and bookings.",
          "Everyone can see published results (project, team name and project links) and, for anyone who has your certificate ID, the name on that certificate.",
        ], "We don't sell your details or show you adverts."] },
        { title: "Services that help run the site", body: [
          "The site and its database are run by hosting companies, and an email company (such as Google) delivers our messages when email is switched on. If you turn on phone alerts, they travel through your browser maker's notification service.",
          "When you choose a password, we check whether it has appeared in a known data leak. Only the first 5 characters of a scrambled version are sent for this, never the password itself.",
        ] },
        { title: "Cookies", body: ["We use cookies only to keep you signed in and protect the sign-in form. Your browser also remembers choices like dark mode. There are no advertising or tracking cookies."] },
        { title: "Changing or removing your details", body: ["You can edit your profile at any time under Profile. To get a copy of your details, or have your account and details removed, ask the organisers using the contact email on your event's page. They may keep records they need, such as results and issued certificates."] },
        { title: "If you're under 18", body: ["Please ask a parent or guardian before you create an account or register for an event."] },
      ]}
    />
  );
}
