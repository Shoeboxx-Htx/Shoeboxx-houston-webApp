import {
  BarChart3,
  CalendarClock,
  ClipboardList,
  Contact,
  Home,
  Inbox,
  Layers,
  LayoutGrid,
  Mail,
  PanelsTopLeft,
  Megaphone,
  Plus,
  QrCode,
  RadioTower,
  Receipt,
  Repeat,
  ScanLine,
  Settings,
  Tag,
  Upload,
  UserSearch,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { AppRole, StaffPermission } from "@/lib/constants";

/**
 * The admin menu in one place: the sidebar, the phone tab bar, the Home
 * shortcuts and the Team page's "what they'll see" preview all read this, so a
 * page's gate is written once. Page guards (requirePermission) and RLS remain
 * the real security; this only decides what shows.
 */
/** "See products" is implied by selling or editing them. */
const INVENTORY_VIEW: StaffPermission[] = ["view_inventory", "manage_inventory", "mark_sold"];

export interface AdminPage {
  /** Stable id (also what the owner hides in "Menu pages"). */
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** One line for Home and the Team preview. */
  hint: string;
  exact?: boolean;
  /** Needs this permission (owner has all). */
  perm?: StaffPermission;
  /** Needs any of these. */
  anyPerm?: StaffPermission[];
  ownerOnly?: boolean;
  /** Always in the menu (can't be hidden by the owner). */
  core?: boolean;
}

export interface AdminSection {
  title: string | null;
  pages: AdminPage[];
}

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    title: null,
    pages: [{ id: "home", label: "Home", href: "/admin", icon: Home, exact: true, hint: "What needs you today.", core: true }],
  },
  {
    title: "Sell",
    pages: [
      { id: "scan", label: "Scan", href: "/admin/scan", icon: ScanLine, anyPerm: INVENTORY_VIEW, hint: "Scan a label, tag or box to find and sell a pair.", core: true },
      { id: "orders", label: "Orders", href: "/admin/orders", icon: Receipt, perm: "manage_orders", hint: "Pack, ship and hand over pickups." },
      { id: "register", label: "Customer lookup", href: "/admin/register", icon: UserSearch, anyPerm: ["mark_sold", "manage_customers"], hint: "Find a shopper at the counter." },
      { id: "daily-check", label: "Daily cash-up", href: "/admin/daily-check", icon: Wallet, perm: "mark_sold", hint: "Today's in-store sales and the drawer." },
    ],
  },
  {
    title: "Stock",
    pages: [
      { id: "products", label: "Products", href: "/admin/products", icon: LayoutGrid, anyPerm: INVENTORY_VIEW, hint: "Everything in the catalog.", core: true },
      { id: "add", label: "Add product", href: "/admin/products/new", icon: Plus, perm: "manage_inventory", hint: "Photos first, then size and price.", exact: true },
      { id: "labels", label: "Labels", href: "/admin/labels", icon: QrCode, perm: "manage_inventory", hint: "Print QR labels for pairs." },
      { id: "rfid", label: "RFID", href: "/admin/rfid", icon: RadioTower, anyPerm: INVENTORY_VIEW, hint: "Tag pairs and count the store." },
      { id: "import", label: "Import", href: "/admin/import", icon: Upload, perm: "manage_inventory", hint: "Bring in a spreadsheet of pairs." },
    ],
  },
  {
    title: "Customers",
    pages: [
      { id: "inbox", label: "Inbox", href: "/admin/inquiries", icon: Inbox, perm: "manage_inquiries", hint: "Sell/trade offers and messages." },
      { id: "customers", label: "Customers", href: "/admin/customers", icon: Contact, perm: "manage_customers", hint: "Profiles, sizes and history." },
      { id: "hunt", label: "Hunt List", href: "/admin/waitlist", icon: ClipboardList, perm: "manage_orders", hint: "Who's waiting for what." },
      { id: "trade-ins", label: "Trade-ins", href: "/admin/trade-ins", icon: Repeat, perm: "manage_credit", hint: "Offers for pairs people bring in." },
      { id: "credit", label: "Store credit", href: "/admin/credit", icon: Wallet, perm: "manage_credit", hint: "Balances (credit never expires)." },
      { id: "swipes", label: "Swipes", href: "/admin/swipes", icon: Layers, perm: "manage_customers", hint: "What shoppers liked in the swipe deck." },
    ],
  },
  {
    title: "Marketing",
    pages: [
      { id: "home-page", label: "Home page", href: "/admin/home-page", icon: PanelsTopLeft, perm: "manage_marketing", hint: "What shoppers see first: photo, rows, staff picks." },
      { id: "social", label: "Social posts", href: "/admin/stories", icon: Megaphone, perm: "manage_marketing", hint: "Get a link or a ready post for Instagram and TikTok." },
      { id: "email", label: "Email", href: "/admin/email", icon: Mail, perm: "manage_email", hint: "Emails and lists." },
      { id: "drops", label: "Drops", href: "/admin/drops", icon: CalendarClock, perm: "manage_preorders", hint: "Upcoming drops and pre-orders." },
      { id: "deals", label: "Deals", href: "/admin/deals", icon: Tag, perm: "manage_deals", hint: "The deals page." },
    ],
  },
  {
    title: "Insights",
    pages: [{ id: "analytics", label: "Analytics", href: "/admin/analytics", icon: BarChart3, perm: "view_financials", hint: "Sales, margin and what's moving." }],
  },
  {
    title: "Owner",
    pages: [
      { id: "team", label: "Team", href: "/admin/team", icon: Users, ownerOnly: true, hint: "Staff accounts and what each person can use.", core: true },
      { id: "settings", label: "Settings", href: "/admin/settings", icon: Settings, ownerOnly: true, hint: "Shop name, hours, address, tax.", core: true },
    ],
  },
];

export const ALL_ADMIN_PAGES: AdminPage[] = ADMIN_SECTIONS.flatMap((s) => s.pages);

/** Pages the owner may switch off for the whole shop. */
export const HIDEABLE_PAGES: AdminPage[] = ALL_ADMIN_PAGES.filter((p) => !p.core);

export function canOpenPage(page: AdminPage, role: AppRole, permissions: Record<string, boolean>): boolean {
  if (role === "owner") return true;
  if (role !== "staff") return false;
  if (page.ownerOnly) return false;
  if (page.anyPerm) return page.anyPerm.some((p) => permissions[p] === true);
  if (page.perm) return permissions[page.perm] === true;
  return true;
}

/** The menu one person sees: their permissions, minus pages hidden shop-wide. */
export function visibleSections(
  role: AppRole,
  permissions: Record<string, boolean>,
  hidden: readonly string[] = [],
): AdminSection[] {
  const off = new Set(hidden);
  return ADMIN_SECTIONS.map((s) => ({
    title: s.title,
    pages: s.pages.filter((p) => (p.core || !off.has(p.id)) && canOpenPage(p, role, permissions)),
  })).filter((s) => s.pages.length > 0);
}

export function isActivePath(pathname: string, page: Pick<AdminPage, "href" | "exact">): boolean {
  return page.exact ? pathname === page.href : pathname === page.href || pathname.startsWith(`${page.href}/`);
}
