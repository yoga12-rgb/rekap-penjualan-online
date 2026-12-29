import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  embedded = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  embedded?: boolean;
}) {
  return (
    <div
      className={
        embedded
          ? "rounded-xl bg-slate-50/90 p-8 text-center flex flex-col items-center gap-2 dark:bg-slate-800/45"
          : "card p-8 text-center flex flex-col items-center gap-2"
      }
      style={{ color: "var(--muted)" }}
    >
      <Icon size={32} className="opacity-60" aria-hidden />
      <div className="text-base font-semibold" style={{ color: "var(--fg)" }}>
        {title}
      </div>
      {description && <p className="text-sm max-w-md">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}