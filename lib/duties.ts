/** Volunteer duties, in the order they are shown. */
export const DUTIES = ["REGISTRATION", "TECHNICAL", "SUPPORT"] as const;
export type Duty = (typeof DUTIES)[number];

export const DUTY_LABEL: Record<Duty, string> = {
  REGISTRATION: "Registration",
  TECHNICAL: "Technical help",
  SUPPORT: "All-round support",
};

export const DUTY_HINT: Record<Duty, string> = {
  REGISTRATION: "Check-in, walk-ins, meals and swag come first on their desk.",
  TECHNICAL: "Alerted when a team asks for technical help.",
  SUPPORT: "Alerted for every help request, with all desk tools open.",
};

/** Which duties a help request alerts. Volunteers without a duty are always alerted. */
export const HELP_GOES_TO: Record<"TECHNICAL" | "GENERAL", Duty[]> = {
  TECHNICAL: ["TECHNICAL", "SUPPORT"],
  GENERAL: ["SUPPORT"],
};
