-- Only adds types and columns. Existing teams, volunteers and help requests behave as before.
CREATE TYPE "VolunteerDuty" AS ENUM ('REGISTRATION', 'TECHNICAL', 'SUPPORT');
CREATE TYPE "HelpKind" AS ENUM ('TECHNICAL', 'GENERAL');

ALTER TABLE "EventStaff" ADD COLUMN     "duty" "VolunteerDuty";
ALTER TABLE "Team" ADD COLUMN     "oneLogin" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HelpRequest" ADD COLUMN     "kind" "HelpKind" NOT NULL DEFAULT 'GENERAL';
