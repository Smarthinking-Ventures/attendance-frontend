import { Building2 } from "lucide-react";

/** The signed-in person's organization, at the top of the sidebar. Nothing until it is known. */
export function OrganizationName({ name }: { name?: string }) {
  if (!name) return null;
  return (
    <div className="mx-3 mb-3 flex items-center gap-2.5 rounded-[var(--radius-control)] border border-line bg-porcelain px-3 py-2">
      <Building2 size={17} className="shrink-0 text-primary" />
      <span className="min-w-0 leading-tight">
        <span className="block text-[11px] text-muted">Organization</span>
        <span className="line-clamp-2 text-[13.5px] font-semibold leading-[18px] text-ink" title={name}>
          {name}
        </span>
      </span>
    </div>
  );
}
