import type { Role } from "@prisma/client";

export type NavItem = { href: string; label: string; icon: string; match?: string };
export type NavGroup = { label?: string; items: NavItem[] };

/** Sidebar navigation per role. Icons are lucide names resolved in the client sidebar. */
export function navFor(role: Role): NavGroup[] {
  const common: NavGroup = {
    label: "Account",
    items: [
      { href: "/notifications", label: "Notifications", icon: "bell" },
      { href: "/profile", label: "Profile & security", icon: "user" },
    ],
  };
  switch (role) {
    case "ADMIN":
      return [
        {
          items: [
            { href: "/dashboard", label: "Overview", icon: "layout" },
            { href: "/admin/hackathons", label: "Hackathons", icon: "trophy", match: "/admin/hackathons" },
            { href: "/admin/users", label: "Users & roles", icon: "users" },
            { href: "/admin/staff", label: "Judges & volunteers", icon: "badge", match: "/admin/staff" },
            { href: "/admin/score-sheets", label: "Score sheet assistant", icon: "printer" },
            { href: "/admin/sponsors", label: "Sponsors", icon: "building" },
            { href: "/admin/announcements", label: "Announcements", icon: "megaphone" },
            { href: "/admin/backups", label: "Backups", icon: "drive" },
            { href: "/admin/audit", label: "Audit log", icon: "scroll" },
          ],
        },
        { label: "Event operations", items: [
          { href: "/judge", label: "Judging", icon: "gavel" },
          { href: "/volunteer", label: "Volunteer desk", icon: "scan" },
          { href: "/mentor", label: "Mentoring", icon: "graduation", match: "/mentor" },
        ] },
        { label: "Explore", items: [{ href: "/hackathons", label: "Public event pages", icon: "compass" }] },
        common,
      ];
    case "JUDGE":
      return [
        {
          items: [
            { href: "/dashboard", label: "Overview", icon: "layout" },
            { href: "/judge", label: "Judging", icon: "gavel", match: "/judge" },
            { href: "/hackathons", label: "Explore hackathons", icon: "compass" },
          ],
        },
        common,
      ];
    case "MENTOR":
      return [
        {
          items: [
            { href: "/mentor", label: "Mentoring", icon: "graduation", match: "/mentor" },
            { href: "/hackathons", label: "Explore hackathons", icon: "compass" },
          ],
        },
        common,
      ];
    case "SPONSOR":
      return [
        {
          items: [
            { href: "/sponsor", label: "Sponsor portal", icon: "building", match: "/sponsor" },
            { href: "/hackathons", label: "Explore hackathons", icon: "compass" },
          ],
        },
        common,
      ];
    case "VOLUNTEER":
      return [
        {
          items: [
            { href: "/dashboard", label: "Overview", icon: "layout" },
            { href: "/volunteer", label: "Volunteer desk", icon: "scan", match: "/volunteer" },
            { href: "/hackathons", label: "Explore hackathons", icon: "compass" },
          ],
        },
        common,
      ];
    default:
      return [
        {
          items: [
            { href: "/dashboard", label: "Overview", icon: "layout" },
            { href: "/hackathons", label: "Explore hackathons", icon: "compass" },
            { href: "/my/events", label: "My events", icon: "ticket", match: "/my/events" },
            { href: "/teams", label: "Teams", icon: "users", match: "/teams" },
            { href: "/my/certificates", label: "Certificates", icon: "award" },
          ],
        },
        common,
      ];
  }
}
