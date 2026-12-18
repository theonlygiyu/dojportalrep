import { Gavel, Shield, User as UserIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/types";

const STYLES: Record<Role, { label: string; cls: string; Icon: typeof Gavel }> = {
  judge: { label: "Judge", cls: "bg-[#78350F] text-[#FEF3C7] border-amber-500/40", Icon: Gavel },
  lscso: { label: "LSPD", cls: "bg-[#1E3A8A] text-[#DBEAFE] border-blue-400/40", Icon: Shield },
  civilian: { label: "Civilian", cls: "bg-[#334155] text-[#F1F5F9] border-slate-400/30", Icon: UserIcon },
};

export const ROLE_LABEL: Record<Role, string> = { judge: "Judge", lscso: "LSPD", civilian: "Civilian" };

export default function RoleBadge({ role, className, testId = "role-badge" }: { role: Role; className?: string; testId?: string }) {
  const s = STYLES[role];
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider",
        s.cls,
        className,
      )}
    >
      <s.Icon className="h-3 w-3" />
      {s.label}
    </span>
  );
}
