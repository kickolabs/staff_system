"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { navForRole } from "@/lib/navigation";
import { cn } from "@/lib/utils";

type SidebarNavProps = {
  isSuperAdmin: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
  badges?: Record<string, number>;
};

/** Navigation list filtered by role. Hidden items are ALSO blocked server-side. */
export function SidebarNav({ isSuperAdmin, collapsed = false, onNavigate, badges = {} }: SidebarNavProps) {
  const pathname = usePathname();
  const items = navForRole(isSuperAdmin);

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const badge = badges[href] ?? 0;
        const link = (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
              collapsed && "justify-center px-0",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground hover:bg-muted hover:text-heading",
            )}
          >
            <Icon
              className={cn(
                "size-[18px] shrink-0",
                active ? "text-sidebar-accent-foreground" : "text-muted-foreground group-hover:text-heading",
              )}
            />
            {!collapsed && <span className="flex-1 truncate">{label}</span>}
            {badge > 0 && (
              <span
                aria-label={`${badge} unread`}
                className={cn(
                  "bg-brand-gradient flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white",
                  collapsed && "absolute top-1 right-1",
                )}
              >
                {badge > 99 ? "99+" : badge}
              </span>
            )}
          </Link>
        );

        if (!collapsed) return link;
        return (
          <Tooltip key={href}>
            <TooltipTrigger render={link} />
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
