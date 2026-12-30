import {
  LifeBuoy,
  BellRing,
  Building,
  Building2,
  CalendarCheck2,
  CalendarDays,
  ChartLine,
  ClipboardList,
  Clock3,
  Coffee,
  Radar,
  FileBarChart2,
  FilePenLine,
  Fingerprint,
  History,
  Images,
  KeyRound,
  Layers,
  LayoutDashboard,
  MapPin,
  Plane,
  Route,
  ScanFace,
  Settings,
  ShieldAlert,
  Smartphone,
  Timer,
  Users,
  UsersRound,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
  /** Only for the owner's organization, which manages the others. */
  ownerOnly?: boolean;
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Monitor",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/attendance", label: "Attendance", icon: ClipboardList },
      { href: "/breaks", label: "Breaks", icon: Coffee },
      { href: "/punches", label: "Punches", icon: Fingerprint },
      { href: "/daily-photos", label: "Daily Photos", icon: Images },
      { href: "/location-history", label: "Location History", icon: Route },
      { href: "/blocked-attempts", label: "Blocked Attempts", icon: ShieldAlert },
    ],
  },
  {
    section: "Manage",
    items: [
      { href: "/users", label: "Users", icon: Users, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/groups", label: "Groups", icon: UsersRound, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/devices", label: "Devices", icon: Smartphone, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/sites", label: "Sites", icon: MapPin, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/departments", label: "Departments", icon: Building, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/shifts", label: "Shifts", icon: Clock3, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/holidays", label: "Holidays", icon: CalendarDays, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
    ],
  },
  {
    section: "Workflows",
    items: [
      { href: "/live-map", label: "Live map", icon: Radar },
      { href: "/travel-requests", label: "Travel Requests", icon: Plane, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/face-approvals", label: "Face Approvals", icon: ScanFace, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/issues", label: "Issue Tickets", icon: LifeBuoy, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/alerts", label: "Alerts", icon: BellRing },
      { href: "/overtime", label: "Overtime", icon: Timer },
    ],
  },
  {
    section: "Leave",
    items: [
      { href: "/leave-requests", label: "Leave Requests", icon: CalendarCheck2, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/leave-balances", label: "Leave Balances", icon: WalletCards, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/leave-types", label: "Leave Types", icon: Layers, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/regularizations", label: "Regularizations", icon: FilePenLine, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
    ],
  },
  {
    section: "Insights",
    items: [
      { href: "/analytics", label: "Analytics", icon: ChartLine, roles: ["SUPER_ADMIN", "HR", "ADMIN"] },
      { href: "/reports", label: "Reports", icon: FileBarChart2 },
      { href: "/settings", label: "Settings", icon: Settings, roles: ["SUPER_ADMIN"] },
      { href: "/dev-otps", label: "Login OTPs", icon: KeyRound, roles: ["SUPER_ADMIN"] },
      { href: "/companies", label: "Organizations", icon: Building2, roles: ["SUPER_ADMIN"], ownerOnly: true },
      { href: "/audit-log", label: "Audit Log", icon: History, roles: ["SUPER_ADMIN"] },
    ],
  },
];
