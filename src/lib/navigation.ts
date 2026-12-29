import {
  LayoutDashboard,
  ListChecks,
  Clock,
  Wallet,
  CalendarDays,
  Handshake,
  FileBarChart,
  Users,
  Megaphone,
  Settings,
  Activity,
  Banknote,
  PartyPopper,
  CalendarRange,
  BellRing,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** When true, only Management (Super Admin) sees and can open this item. */
  superAdminOnly?: boolean;
};

/** Sidebar order follows plan §5, plus the Employee Activity Monitor (§15A). */
export const NAV_ITEMS: NavItem[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/attendance", label: "Attendance", icon: Clock },
  { href: "/finance", label: "Financial Records", icon: Wallet },
  { href: "/calendar", label: "Calendar", icon: CalendarRange },
  { href: "/meetings", label: "Meetings", icon: CalendarDays },
  { href: "/events", label: "Events", icon: PartyPopper },
  { href: "/reminders", label: "Reminders", icon: BellRing },
  { href: "/b2b", label: "B2B Partners", icon: Handshake },
  { href: "/reports", label: "Reports", icon: FileBarChart },
  { href: "/activity", label: "Activity Monitor", icon: Activity, superAdminOnly: true },
  { href: "/staff", label: "Staff Management", icon: Users, superAdminOnly: true },
  { href: "/salary", label: "Salary Management", icon: Banknote, superAdminOnly: true },
  { href: "/news", label: "Staff News", icon: Megaphone },
  { href: "/settings", label: "Settings", icon: Settings, superAdminOnly: true },
];

export function navForRole(isSuperAdmin: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.superAdminOnly || isSuperAdmin);
}

export function titleForPath(pathname: string): string {
  const match = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  if (match) return match.label;
  if (pathname.startsWith("/notifications")) return "Notifications";
  if (pathname.startsWith("/profile")) return "My Profile";
  return "MG-OCC";
}
