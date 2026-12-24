/** On a backup site, says so on every page, so nobody mistakes it for the main one. Set by BACKUP_SITE in render.yaml. */
export function BackupSiteBadge() {
  const kind = process.env.BACKUP_SITE;
  if (kind !== "shared" && kind !== "separate") return null;
  return (
    <p className="pointer-events-none fixed bottom-2 left-1/2 z-50 w-max max-w-[92vw] -translate-x-1/2 rounded-full border-[1.5px] border-frame bg-butter px-3 py-1 text-center text-xs font-semibold text-ink shadow-[2px_2px_0_var(--color-shade)] print:hidden">
      {kind === "shared" ? "Backup site. Same data as the main site." : "Spare site with its own copy of the data. Use it only if the organisers tell you to."}
    </p>
  );
}
