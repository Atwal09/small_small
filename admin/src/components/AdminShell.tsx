'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { io } from 'socket.io-client';
import {
  adminFetch,
  AdminUserSession,
  API_BASE,
  clearAdminTokens,
  getAccessToken,
  getStoredAdmin,
} from '@/lib/adminApi';

const NAV_GROUPS = [
  {
    title: 'OVERVIEW',
    items: [{ label: 'Dashboard', href: '/', icon: LayoutDashboard }],
  },
  {
    title: 'USER MANAGEMENT',
    items: [
      { label: 'Users', href: '/users', icon: Users },
      { label: 'Face Verification & PAD', href: '/verifications', icon: ShieldCheck },
    ],
  },
  {
    title: 'TRUST & SAFETY',
    items: [
      { label: 'Reports & Moderation', href: '/reports', icon: Flag },
      { label: 'Stories', href: '/stories', icon: ImageIcon },
      { label: 'Hangouts', href: '/hangouts', icon: Compass },
      { label: 'Blind Date Monitoring', href: '/blind-dates', icon: EyeOff },
    ],
  },
  {
    title: 'ENGAGEMENT',
    items: [
      { label: 'Matches & Connections', href: '/matches', icon: Heart },
      { label: 'Messages', href: '/messages', icon: MessageSquare },
      { label: 'Notifications & Campaigns', href: '/notifications', icon: Megaphone },
    ],
  },
  {
    title: 'PLATFORM',
    items: [
      { label: 'Analytics', href: '/analytics', icon: BarChart3 },
      { label: 'System Health', href: '/health', icon: Activity },
      { label: 'App Configuration', href: '/config', icon: Settings },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [
      { label: 'Admin Users & Roles', href: '/roles', icon: ShieldAlert },
      { label: 'Audit Logs', href: '/audit-logs', icon: FileText },
    ],
  },
];

interface SearchResults {
  users: { id: string; firstName: string; email: string }[];
  verifications: { id: string; userId: string; status: string }[];
  reports: { id: string; reason: string; targetUserId: string }[];
  hangouts: { id: string; title: string; location: string }[];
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
  const [admin, setAdmin] = useState<AdminUserSession | null>(null);
  const [ready, setReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    queueMicrotask(() => {
      setAdmin(getStoredAdmin());
      setReady(true);
    });

    const socket = io(API_BASE, { transports: ['websocket', 'polling'] });
    return () => {
      socket.disconnect();
    };
  }, [router]);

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

  const handleLogout = async () => {
    await adminFetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    clearAdminTokens();
    router.replace('/login');
  };

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fdf9f8] text-sm text-[#6e6262]">
        Loading AfforDating Admin Console...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#fdf9f8]">
      {/* Left Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-[#f2e8e8] bg-white">
        <div className="flex items-center gap-2.5 border-b border-[#f2e8e8] px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#a91d2e] text-white font-bold">
            <Heart className="h-5 w-5 fill-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#1c1515]">AfforDating</div>
            <div className="text-[11px] text-[#6e6262]">Admin Console</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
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
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#a91d2e] text-white shadow-sm'
                          : 'text-[#6e6262] hover:bg-[#fdeceb] hover:text-[#a91d2e]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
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

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-[#f2e8e8] bg-white px-6 py-3">
          <div className="text-xs font-semibold text-[#6e6262]">{breadcrumb}</div>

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
                className="w-72 rounded-full border border-[#eadddd] bg-[#fdf9f8] py-1.5 pl-8 pr-4 text-xs focus:border-[#a91d2e] focus:outline-none"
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

            <div className="rounded-full bg-[#fdeceb] px-3 py-1 text-[11px] font-bold text-[#a91d2e]">
              {new Date().toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </div>

            <Link
              href="/notifications"
              className="rounded-full border border-[#eadddd] p-2 text-[#6e6262] hover:text-[#a91d2e]"
            >
              <Bell className="h-4 w-4" />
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
