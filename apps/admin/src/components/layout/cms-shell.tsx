"use client";

import { type Permission, PRODUCT, ROLE_LABELS } from "@pulse/shared";
import {
  BadgePercent,
  Building2,
  CalendarDays,
  Eye,
  Coins,
  Images,
  ListVideo,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  MonitorPlay,
  Moon,
  ScrollText,
  Smartphone,
  Tv,
  Settings,
  Sun,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/session-context";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
}

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view" },
  { href: "/events", label: "Events", icon: CalendarDays, permission: "content:read" },
  { href: "/promotions", label: "Promotions", icon: BadgePercent, permission: "content:read" },
  { href: "/forex", label: "Forex", icon: Coins, permission: "content:read" },
  { href: "/media", label: "Media", icon: Images, permission: "media:read" },
  { href: "/playlists", label: "Playlists", icon: ListVideo, permission: "content:read" },
  { href: "/screens", label: "Screens", icon: Tv, permission: "screen:read" },
  { href: "/preview", label: "Live preview", icon: Eye, permission: "preview:view" },
  { href: "/devices/download", label: "Player app", icon: Smartphone, permission: "release:read" },
  { href: "/users", label: "Users", icon: Users, permission: "user:read" },
  { href: "/audit", label: "Audit log", icon: ScrollText, permission: "audit:read" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "zone:manage" },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { can } = useSession();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV.filter((n) => !n.permission || can(n.permission)).map((n) => {
        const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground",
              active && "bg-sidebar-accent text-sidebar-foreground",
            )}
          >
            <n.icon className="h-4 w-4" aria-hidden />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

function PropertySwitcher() {
  const { properties, property, setProperty } = useSession();
  if (!properties.length)
    return <span className="text-sm text-muted-foreground">No property assigned</span>;
  if (properties.length === 1) {
    return (
      <span className="flex items-center gap-2 truncate text-sm font-medium">
        <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate">{property?.name}</span>
      </span>
    );
  }
  return (
    <Select value={property?.id} onValueChange={setProperty}>
      <SelectTrigger className="h-9 w-full max-w-72" aria-label="Property">
        <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {properties.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // false during SSR, true after hydration — avoids a theme-icon mismatch.
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const dark = mounted && resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle dark mode"
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function UserMenu() {
  const { user } = useSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account menu">
          <UserCircle className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
          <div className="mt-1 text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account">
            <UserCircle className="mr-2 h-4 w-4" /> Account &amp; security
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void signOut({ redirectTo: "/login" })}>
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CmsShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const Brand = (
    <Link
      href="/"
      className="flex items-center gap-2 px-3 text-base font-semibold text-sidebar-foreground"
    >
      <MonitorPlay className="h-5 w-5 text-primary" aria-hidden /> {PRODUCT.shortName}
    </Link>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="hidden w-60 shrink-0 flex-col gap-6 bg-sidebar p-3 py-5 md:flex">
        {Brand}
        <NavLinks />
        <div className="mt-auto flex items-center gap-2 px-3 text-xs text-sidebar-muted">
          <Monitor className="h-3.5 w-3.5" aria-hidden />
          <Link href="/privacy" className="hover:underline">
            Privacy notice
          </Link>
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col gap-6 bg-sidebar p-3 py-5">
            <div className="flex items-center justify-between">
              {Brand}
              <Button
                variant="ghost"
                size="icon"
                className="text-sidebar-foreground"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <NavLinks onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur md:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <PropertySwitcher />
          </div>
          <ThemeToggle />
          <UserMenu />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
