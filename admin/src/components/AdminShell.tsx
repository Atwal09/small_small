'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bell,
  Compass,
  EyeOff,
  FileText,
  Flag,
  Heart,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { io } from 'socket.io-client';
import {
  adminFetch,
  AdminRole,
  AdminUserSession,
  API_BASE,
  clearAdminTokens,
  getAccessToken,
  getRefreshToken,
  getStoredAdmin,
} from '@/lib/adminApi';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: AdminRole[];
  badgeKey?: 'pendingVerifications' | 'openReports' | 'flaggedItems';
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'OVERVIEW',
    items: [{ label: 'Dashboard', href: '/', icon: LayoutDashboard }],
  },
  {
    title: 'USER MANAGEMENT',
    items: [
      {
        label: 'Users',
        href: '/users',
        icon: Users,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
      },
      {
        label: 'Face Verification & PAD',
        href: '/verifications',
        icon: ShieldCheck,
        roles: ['super_admin', 'verification_reviewer', 'moderator', 'analyst'],
        badgeKey: 'pendingVerifications',
      },
    ],
  },
  {
    title: 'TRUST & SAFETY',
    items: [
      {
        label: 'Reports & Moderation',
        href: '/reports',
        icon: Flag,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
        badgeKey: 'openReports',
      },
      {
        label: 'Stories',
        href: '/stories',
        icon: ImageIcon,
        roles: ['super_admin', 'moderator', 'analyst'],
      },
      {
        label: 'Hangouts',
        href: '/hangouts',
        icon: Compass,
        roles: ['super_admin', 'moderator', 'analyst'],
      },
      {
        label: 'Blind Date Monitoring',
        href: '/blind-dates',
        icon: EyeOff,
        roles: ['super_admin', 'moderator', 'analyst'],
      },
    ],
  },
  {
    title: 'ENGAGEMENT',
    items: [
      {
        label: 'Matches & Connections',
        href: '/matches',
        icon: Heart,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
      },
      {
        label: 'Messages',
        href: '/messages',
        icon: MessageSquare,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
      },
      {
        label: 'Notifications & Campaigns',
        href: '/notifications',
        icon: Megaphone,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
      },
    ],
  },
  {
    title: 'PLATFORM',
    items: [
      {
        label: 'Analytics',
        href: '/analytics',
        icon: BarChart3,
        roles: ['super_admin', 'moderator', 'support_admin', 'analyst'],
      },
      { label: 'System Health', href: '/health', icon: Activity },
      {
        label: 'App Configuration',
        href: '/config',
        icon: Settings,
        roles: ['super_admin', 'analyst'],
      },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [
      {
        label: 'Admin Users & Roles',
        href: '/roles',
        icon: ShieldAlert,
        roles: ['super_admin'],
      },
      {
        label: 'Audit Logs',
        href: '/audit-logs',
        icon: FileText,
        roles: ['super_admin', 'moderator', 'analyst'],
      },
    ],
  },
];

interface SearchResults {
  users: { id: string; firstName: string; email: string }[];
  verifications: { id: string; userId: string; status: string }[];
  reports: { id: string; reason: string; targetUserId: string }[];
  hangouts: { id: string; title: string; location: string }[];
}

interface AdminBadges {
  pendingVerifications: number;
  openReports: number;
  flaggedItems: number;
  totalPending: number;
}

export function AdminShell({
  breadcrumb,
  children,
}: {
  breadcrumb: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [admin, setAdmin] = useState<AdminUserSession | null>(null);
  const [ready, setReady] = useState(false);
  // Open by default when opening panel for the first time; toggleable via 3-line Menu button
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [inactivitySec, setInactivitySec] = useState(600);
  const lastActivityRef = React.useRef<number>(Date.now());
  const loggingOutRef = React.useRef<boolean>(false);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    let cancelled = false;
    setAdmin(getStoredAdmin());
    adminFetch<{ admin: AdminUserSession }>('/api/admin/auth/me')
      .then((res) => {
        if (cancelled) return;
        setAdmin(res.admin);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        clearAdminTokens();
        router.replace('/login');
      });

    const socket = io(API_BASE, {
      auth: { token, actorType: 'admin' },
      transports: ['websocket', 'polling'],
    });

    const invalidateAll = () => {
      void qc.invalidateQueries({ queryKey: ['admin-badges'] });
      void qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      void qc.invalidateQueries({ queryKey: ['admin-analytics'] });
    };

    socket.on('admin:verifications:updated', () => {
      invalidateAll();
      void qc.invalidateQueries({ queryKey: ['admin-verifications'] });
      void qc.invalidateQueries({ queryKey: ['admin-verification'] });
      void qc.invalidateQueries({ queryKey: ['admin-audit-logs'] });
    });
    socket.on('admin:users:updated', () => {
      invalidateAll();
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
      void qc.invalidateQueries({ queryKey: ['admin-user'] });
    });
    socket.on('admin:reports:updated', () => {
      invalidateAll();
      void qc.invalidateQueries({ queryKey: ['admin-reports'] });
      void qc.invalidateQueries({ queryKey: ['admin-report'] });
    });
    socket.on('admin:content:updated', () => {
      invalidateAll();
      void qc.invalidateQueries({ queryKey: ['admin-stories'] });
      void qc.invalidateQueries({ queryKey: ['admin-hangouts'] });
    });
    socket.on('admin:badges:updated', () => {
      void qc.invalidateQueries({ queryKey: ['admin-badges'] });
    });

    return () => {
      cancelled = true;
      socket.disconnect();
    };
  }, [router, qc]);

  const { data: badges } = useQuery({
    queryKey: ['admin-badges'],
    queryFn: () => adminFetch<AdminBadges>('/api/admin/badges'),
    enabled: ready,
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return;
    }
    const timer = setTimeout(() => {
      adminFetch<SearchResults>(`/api/admin/search?q=${encodeURIComponent(q)}`)
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const visibleGroups = useMemo(() => {
    const role = admin?.role || 'analyst';
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || item.roles.includes(role)),
    })).filter((g) => g.items.length > 0);
  }, [admin?.role]);

  const handleLogout = React.useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    const refreshToken = getRefreshToken();
    await adminFetch('/api/admin/auth/logout', {
      method: 'POST',
      body: refreshToken ? { refreshToken } : {},
    }).catch(() => {});
    clearAdminTokens();
    router.replace('/login');
  }, [router]);

  // 10-minute (600s) inactivity auto-logout with live visible countdown timer
  useEffect(() => {
    if (!ready) return;
    const INACTIVITY_LIMIT_SEC = 600;
    const resetTimer = () => {
      lastActivityRef.current = Date.now();
    };
    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    const interval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const remaining = Math.max(0, INACTIVITY_LIMIT_SEC - elapsedSec);
      setInactivitySec(remaining);
      if (remaining === 0) {
        void handleLogout();
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      clearInterval(interval);
    };
  }, [ready, handleLogout]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdf9f8] text-sm text-[#6e6262]">
        Loading AfforDating Admin Console...
      </div>
    );
  }

  const totalPending = badges?.totalPending || 0;

  return (
    <div className="flex min-h-screen bg-[#fdf9f8]">
      {/* Left Sidebar (open by default on load, collapsible with 3-line Menu toggle) */}
      {sidebarOpen && (
        <aside className="flex w-64 shrink-0 flex-col border-r border-[#f2e8e8] bg-white transition-all">
          <div className="flex items-center justify-between border-b border-[#f2e8e8] px-4 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#a91d2e] text-white font-bold">
                <Heart className="h-5 w-5 fill-white" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#1c1515]">AfforDating</div>
                <div className="text-[11px] text-[#6e6262]">Admin Console</div>
              </div>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              title="Close navigation menu"
              className="rounded-lg p-1.5 text-[#6e6262] hover:bg-[#fdeceb] hover:text-[#a91d2e] lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
            {visibleGroups.map((group) => (
              <div key={group.title}>
                <div className="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-[#9a8e8e]">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active =
                      item.href === '/'
                        ? pathname === '/'
                        : pathname.startsWith(item.href);
                    const Icon = item.icon;
                    const count = item.badgeKey && badges ? badges[item.badgeKey] : 0;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? 'bg-[#a91d2e] text-white shadow-sm'
                            : 'text-[#6e6262] hover:bg-[#fdeceb] hover:text-[#a91d2e]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </div>
                        {count > 0 && (
                          <span
                            className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                              active
                                ? 'bg-white text-[#a91d2e]'
                                : 'bg-[#ff5459] text-white'
                            }`}
                          >
                            {count > 99 ? '99+' : count}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="border-t border-[#f2e8e8] p-3">
            <div className="flex items-center justify-between rounded-xl bg-[#fdf9f8] px-3 py-2">
              <Link href="/profile" className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-[#1c1515]">
                  {admin?.name || 'Administrator'}
                </div>
                <div className="truncate text-[11px] capitalize text-[#6e6262]">
                  {(admin?.role || 'admin').replace('_', ' ')}
                </div>
              </Link>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="rounded-lg p-1.5 text-[#6e6262] hover:bg-[#fdeceb] hover:text-[#a91d2e]"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-[#f2e8e8] bg-white px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              title={sidebarOpen ? 'Hide sidebar menu' : 'Open sidebar menu'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#eadddd] bg-[#fdf9f8] text-[#1c1515] hover:border-[#a91d2e] hover:text-[#a91d2e]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-xs font-semibold text-[#6e6262]">{breadcrumb}</div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9a8e8e]" />
              <input
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (val.trim().length < 2) setSearchResults(null);
                }}
                placeholder="Global search (User ID, Report, Hangout)..."
                className="w-64 md:w-72 rounded-full border border-[#eadddd] bg-[#fdf9f8] py-1.5 pl-8 pr-4 text-xs focus:border-[#a91d2e] focus:outline-none"
              />
              {searchResults && (
                <div className="absolute right-0 top-10 z-50 w-80 rounded-2xl border border-[#f2e8e8] bg-white p-3 shadow-lg text-xs">
                  <div className="mb-1.5 font-bold text-[#6e6262]">Quick Results</div>
                  {searchResults.users.map((u) => (
                    <Link
                      key={u.id}
                      href={`/users/${u.id}`}
                      onClick={() => setSearchResults(null)}
                      className="block rounded-lg px-2 py-1.5 hover:bg-[#fdeceb]"
                    >
                      User: <b>{u.firstName}</b> ({u.id})
                    </Link>
                  ))}
                  {searchResults.verifications.map((v) => (
                    <Link
                      key={v.id}
                      href={`/verifications/${v.id}`}
                      onClick={() => setSearchResults(null)}
                      className="block rounded-lg px-2 py-1.5 hover:bg-[#fdeceb]"
                    >
                      Verification: <b>{v.id}</b> · {v.status}
                    </Link>
                  ))}
                  {searchResults.reports.map((r) => (
                    <Link
                      key={r.id}
                      href={`/reports/${r.id}`}
                      onClick={() => setSearchResults(null)}
                      className="block rounded-lg px-2 py-1.5 hover:bg-[#fdeceb]"
                    >
                      Report: <b>{r.id}</b> · {r.reason}
                    </Link>
                  ))}
                  {searchResults.users.length === 0 &&
                    searchResults.verifications.length === 0 &&
                    searchResults.reports.length === 0 && (
                      <div className="py-2 text-[#9a8e8e]">No matches found.</div>
                    )}
                </div>
              )}
            </div>

            <div className="hidden sm:block rounded-full bg-[#fdeceb] px-3 py-1 text-[11px] font-bold text-[#a91d2e]">
              {new Date().toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </div>

            <div
              title="Auto-logout countdown after 10 minutes of inactivity"
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                inactivitySec <= 60
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-[#eadddd] bg-[#fdf9f8] text-[#6e6262]'
              }`}
            >
              Session {String(Math.floor(inactivitySec / 60)).padStart(2, '0')}:
              {String(inactivitySec % 60).padStart(2, '0')}
            </div>

            <Link
              href="/verifications?status=MANUAL_REVIEW"
              title="Pending admin work items"
              className="relative rounded-full border border-[#eadddd] p-2 text-[#6e6262] hover:text-[#a91d2e]"
            >
              <Bell className="h-4 w-4" />
              {totalPending > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ff5459] px-1 text-[9px] font-bold text-white">
                  {totalPending > 99 ? '99+' : totalPending}
                </span>
              )}
            </Link>
            <Link
              href="/profile"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#a91d2e] text-xs font-bold text-white"
            >
              {(admin?.name || 'A')[0]}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
