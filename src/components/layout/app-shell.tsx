"use client";

import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { SidebarNav } from "./sidebar-nav";
import { Topbar } from "./topbar";
import { ActivityHeartbeat } from "./activity-heartbeat";
import { cn } from "@/lib/utils";

export type ShellUser = {
  id: string;
  fullName: string;
  email: string;
  designation: string | null;
  isSuperAdmin: boolean;
  avatarUrl?: string | null;
};

/** Unread counts shown next to sidebar items, keyed by href. */
export type NavBadges = Record<string, number>;

const COLLAPSE_KEY = "mgocc:sidebar-collapsed"; // UI preference only, not business data

export function AppShell({ user, badges = {}, children }: { user: ShellUser; badges?: NavBadges; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  function toggle() {
    setCollapsed((c) => {
      window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      return !c;
    });
  }

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "no-print sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 lg:flex",
          collapsed ? "w-[68px]" : "w-60",
        )}
      >
        <div className={cn("flex h-16 items-center border-b border-sidebar-border", collapsed ? "justify-center" : "px-4")}>
          <Logo collapsed={collapsed} />
        </div>
        <div className="flex-1 overflow-y-auto px-2.5 py-4">
          <SidebarNav isSuperAdmin={user.isSuperAdmin} collapsed={collapsed} badges={badges} />
        </div>
        <div className={cn("border-t border-sidebar-border p-2.5", collapsed && "flex justify-center")}>
          <Button
            variant="ghost"
            size={collapsed ? "icon" : "sm"}
            onClick={toggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="text-muted-foreground"
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && "Collapse"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar user={user} badges={badges} />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      <ActivityHeartbeat />
    </div>
  );
}
