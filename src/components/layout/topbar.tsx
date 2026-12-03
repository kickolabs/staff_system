"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Logo } from "@/components/brand/logo";
import { RoleBadge } from "@/components/shared/role-badge";
import { titleForPath } from "@/lib/navigation";
import { SidebarNav } from "./sidebar-nav";
import { NotificationBell } from "./notification-bell";
import { UserMenu } from "./user-menu";
import type { NavBadges, ShellUser } from "./app-shell";

export function Topbar({ user, badges }: { user: ShellUser; badges: NavBadges }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-card/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      {/* Mobile / tablet navigation */}
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={() => setMobileOpen(true)}
      >
        <Menu />
      </Button>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetHeader className="border-b">
            <SheetTitle render={<div />}>
              <Logo />
            </SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto px-3 pb-6">
            <SidebarNav isSuperAdmin={user.isSuperAdmin} badges={badges} onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <h1 className="truncate text-base font-semibold sm:text-lg">{titleForPath(pathname)}</h1>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <div className="hidden text-right md:block">
          <p className="text-sm leading-tight font-medium text-heading">{user.fullName}</p>
          <RoleBadge isSuperAdmin={user.isSuperAdmin} className="mt-0.5" />
        </div>
        <NotificationBell userId={user.id} />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
