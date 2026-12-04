'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Megaphone,
  Users,
  Folder,
  CalendarCheck,
  CreditCard,
  GraduationCap,
  BookOpen,
  BarChart3,
  Bell,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Zap,
  ShieldCheck,
  Award,
  Building2,
  Layers,
  ShoppingBag,
  Calendar,
  Crown,
  ClipboardList,
  Package,
  Wallet,
  FileBarChart,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const MARKETING_SUB_ITEMS = [
  { name: '📊 Voronka & Natijalar', href: '/marketing' },
  { name: '🎯 Leadlar & Arizalar', href: '/marketing/lead-manbalari' },
  { name: '📝 Formalar & Havolalar', href: '/marketing/formalar' },
];

const NAV_ITEMS = [
  { name: 'Bosh sahifa', href: '/dashboard', icon: LayoutDashboard, key: 'dashboard' },
  { name: 'Filiallar', href: '/branches', icon: Building2, key: 'branches' },
  { name: 'Talabalar', href: '/students', icon: Users, key: 'students' },
  { name: 'Bitiruvchilar', href: '/graduates', icon: Award, key: 'graduates' },
  { name: 'Guruhlar', href: '/groups', icon: Folder, key: 'groups' },
  { name: 'Davomat', href: '/attendance', icon: CalendarCheck, key: 'attendance' },
  { name: "To'lovlar", href: '/payments', icon: CreditCard, key: 'payments' },
  { name: 'Imtihonlar', href: '/exams', icon: GraduationCap, key: 'exams' },
  { name: 'Kurslar', href: '/courses', icon: BookOpen, key: 'courses' },
  { name: 'LMS Tizimi', href: '/lms', icon: Layers, key: 'lms' },
  { name: "Do'kon & Sovg'alar", href: '/shop', icon: ShoppingBag, key: 'shop' },
  { name: 'Tadbirlar', href: '/events', icon: Calendar, key: 'events' },
  { name: 'Hisobotlar', href: '/reports', icon: BarChart3, key: 'reports' },
  { name: 'Xabarnomalar', href: '/notifications', icon: Bell, key: 'notifications' },
  { name: 'Sozlamalar', href: '/settings', icon: Settings, key: 'settings' },
  { name: 'Xodimlar', href: '/employees', icon: ShieldCheck, key: 'employees' },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userSession, setUserSession] = useState<{ name?: string; role?: string; permissions?: string[] } | null>(null);
  const [marketingOpen, setMarketingOpen] = useState(
    pathname.startsWith('/marketing')
  );
  const [ceoOpen, setCeoOpen] = useState(pathname.startsWith('/ceo'));

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated) {
          setUserSession(data.user);
        }
      })
      .catch((err) => console.error(err));
  }, []);

  const hasPermission = (key: string) => {
    if (!userSession) return true;
    if (key === 'employees') {
      return userSession.role === 'ADMIN';
    }
    if (userSession.role === 'ADMIN' || userSession.permissions?.includes('*')) return true;
    if (userSession.role === 'MANAGER' && (!userSession.permissions || userSession.permissions.length === 0)) {
      return key !== 'employees';
    }
    return userSession.permissions?.includes(key);
  };

  const isMarketingActive = pathname.startsWith('/marketing');

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/login');
      router.refresh();
    } catch (e) {
      console.error(e);
    }
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white/95 dark:bg-[#0E0E12]/95 backdrop-blur-2xl border-r border-black/[0.06] dark:border-white/[0.08] transition-colors duration-200">
      {/* Brand Header */}
      <div className="flex items-center justify-between p-4 border-b border-black/[0.06] dark:border-white/[0.08] h-16">
        <div className="flex items-center space-x-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <img
              src="/logo-icon.png"
              alt="InFast Logo"
              className="w-9 h-9 object-contain drop-shadow-[0_0_8px_rgba(255,42,133,0.3)]"
            />
          </div>
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-bold text-base text-slate-900 dark:text-white tracking-tight leading-none">
                INFAST
              </span>
              <span className="text-[9.5px] font-semibold text-infast-600 dark:text-infast-400 tracking-widest uppercase mt-0.5">
                IT-ACADEMY
              </span>
            </div>
          )}
        </div>

        {/* Desktop Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        {/* Mobile close button */}
        <button
          onClick={() => setMobileOpen(false)}
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {/* Main Dashboard Link */}
        {hasPermission('dashboard') && (
          <Link
            href="/dashboard"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center px-3.5 py-2.5 rounded-xl text-xs transition-all duration-150 group relative",
              pathname === '/dashboard'
                ? "bg-infast-500 text-white font-semibold shadow-sm"
                : "text-slate-600 dark:text-slate-300 font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
            )}
          >
            <LayoutDashboard
              className={cn(
                "w-4 h-4 shrink-0 transition-colors",
                pathname === '/dashboard' ? "text-white" : "text-slate-400 dark:text-slate-500 group-hover:text-infast-500"
              )}
            />
            {!collapsed && <span className="ml-3 truncate tracking-tight">Bosh sahifa</span>}
          </Link>
        )}

        {/* Marketing Menu Accordion */}
        {hasPermission('marketing') && (
          <div className="space-y-1 pt-1">
            <button
              onClick={() => {
                if (collapsed) setCollapsed(false);
                setMarketingOpen(!marketingOpen);
              }}
              className={cn(
                "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs transition-all duration-150 group relative",
                isMarketingActive
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold"
                  : "text-slate-600 dark:text-slate-300 font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
              )}
            >
              <div className="flex items-center">
                <Megaphone
                  className={cn(
                    "w-4 h-4 shrink-0 transition-colors",
                    isMarketingActive ? "text-amber-500" : "text-slate-400 dark:text-slate-500 group-hover:text-amber-500"
                  )}
                />
                {!collapsed && <span className="ml-3 truncate tracking-tight font-semibold">📣 Marketing</span>}
              </div>
              {!collapsed && (
                <ChevronDown
                  className={cn(
                    "w-3.5 h-3.5 text-slate-400 transition-transform duration-200",
                    marketingOpen && "transform rotate-180"
                  )}
                />
              )}
            </button>

            {/* Marketing Sub-items */}
            {(!collapsed && marketingOpen) && (
              <div className="ml-3 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-1 pt-1">
                {MARKETING_SUB_ITEMS.map((subItem) => {
                  const isSubActive = pathname === subItem.href;
                  return (
                    <Link
                      key={subItem.href}
                      href={subItem.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center px-3 py-1.5 rounded-lg text-xs font-medium transition-colors truncate",
                        isSubActive
                          ? "bg-amber-500 text-white font-bold shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <span className="truncate">{subItem.name}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Other Core Nav Items */}
        {NAV_ITEMS.filter((item) => item.href !== '/dashboard' && hasPermission(item.key)).map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center px-3.5 py-2.5 rounded-xl text-xs transition-all duration-150 group relative",
                isActive
                  ? "bg-infast-500 text-white font-semibold shadow-sm"
                  : "text-slate-600 dark:text-slate-300 font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
              )}
            >
              <Icon
                className={cn(
                  "w-4 h-4 shrink-0 transition-colors",
                  isActive ? "text-white" : "text-slate-400 dark:text-slate-500 group-hover:text-infast-500"
                )}
              />
              {!collapsed && <span className="ml-3 truncate tracking-tight">{item.name}</span>}
            </Link>
          );
        })}

        {userSession?.role === 'ADMIN' && (
          <div className="space-y-1 pt-1">
            <div className={cn("flex items-center rounded-xl text-xs transition-all duration-150 group", pathname.startsWith('/ceo') ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold" : "text-slate-600 dark:text-slate-300 font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06]")}>
              <Link href="/ceo" onClick={() => setMobileOpen(false)} className="flex flex-1 items-center px-3.5 py-2.5 min-w-0">
                <Crown className="w-4 h-4 shrink-0 text-amber-500" />
                {!collapsed && <span className="ml-3 truncate tracking-tight">CEO Panel 👑</span>}
              </Link>
              {!collapsed && <button aria-label="CEO Panel menyusini ochish" onClick={() => setCeoOpen(!ceoOpen)} className="px-3 py-2.5"><ChevronDown className={cn("w-3.5 h-3.5 text-slate-400 transition-transform", ceoOpen && "rotate-180")} /></button>}
            </div>
            {!collapsed && ceoOpen && <div className="ml-3 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-1 pt-1">
              {[
                { name: 'CEO To-Do', href: '/ceo/todo', icon: ClipboardList },
                { name: 'Inventar', href: '/ceo/inventory', icon: Package },
                { name: 'Byudjet', href: '/ceo/budget', icon: Wallet },
                { name: 'Hisobot', href: '/ceo/report', icon: FileBarChart },
              ].map((item) => { const Icon = item.icon; const active = pathname === item.href; return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={cn("flex items-center px-3 py-2 rounded-lg text-xs font-medium transition-colors", active ? "bg-amber-500 text-white font-bold shadow-sm" : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800")}><Icon className="w-3.5 h-3.5 mr-2" />{item.name}</Link>; })}
            </div>}
          </div>
        )}
      </div>

      {/* Admin Profile Footer */}
      <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.08]">
        <div className={cn("flex items-center p-2 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.06]", collapsed ? "justify-center" : "justify-between")}>
          <div className="flex items-center space-x-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-infast-600 to-infast-500 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
              {(userSession?.name || 'M')[0].toUpperCase()}
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate tracking-tight">
                  {userSession?.name || 'Muhammadaziz Yakubov'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate tracking-tight">
                  {userSession?.role === 'MANAGER' ? 'Manager' : 'Bosh Administrator'}
                </p>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              onClick={handleLogout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
              title="Tizimdan chiqish"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Menu Button Header */}
      <div className="md:hidden fixed top-0 left-0 right-0 h-16 bg-white/80 dark:bg-[#0E0E12]/80 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] z-40 px-4 flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-infast-600 to-infast-500 text-white flex items-center justify-center shadow-sm">
            <Zap className="w-4 h-4 fill-white" />
          </div>
          <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-white">INFAST CRM</span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-xl border border-black/[0.06] dark:border-white/[0.08] text-slate-700 dark:text-slate-200"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Desktop Persistent Sidebar */}
      <aside
        className={cn(
          "hidden md:block transition-all duration-300 ease-in-out shrink-0 z-30",
          collapsed ? "w-20" : "w-64"
        )}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Slide-Over */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative flex-1 w-full max-w-xs h-full shadow-2xl">
            {SidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
