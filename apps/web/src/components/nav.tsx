'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { HomeIcon, PlusCircleIcon, UserIcon } from './icons';

const MAIN_LINKS = [
  { href: '/', label: 'Accueil', icon: <HomeIcon size={24} /> },
  { href: '/tontines/nouvelle', label: 'Créer', icon: <PlusCircleIcon size={24} /> },
  { href: '/profil', label: 'Profil', icon: <UserIcon size={24} /> },
] as const;

function isActive(pathname: string, href: string, exact: boolean): boolean {
  return exact || href === '/' ? pathname === href : pathname.startsWith(href);
}

/** Mobile bottom navigation (hidden on large screens, where the sidebar takes over). */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {MAIN_LINKS.map((link) => {
        const active = isActive(pathname, link.href, false);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold no-underline ${
              active ? 'text-brand!' : 'text-muted!'
            }`}
          >
            {link.icon}
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** A sidebar entry: main links and the user's tontines. */
export function SideLink({
  href,
  children,
  exact = false,
}: {
  href: string;
  children: ReactNode;
  exact?: boolean;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, href, exact);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-[10px] px-3 py-2 text-[15px] no-underline ${
        active ? 'bg-brand-soft font-semibold text-brand!' : 'text-ink! hover:bg-canvas'
      }`}
    >
      {children}
    </Link>
  );
}

export function SideMainLinks() {
  return (
    <>
      {MAIN_LINKS.map((link) => (
        <SideLink key={link.href} href={link.href}>
          {link.icon}
          {link.label}
        </SideLink>
      ))}
    </>
  );
}

/** Tabs of a tontine: horizontally scrollable on small screens. */
export function TontineTabs({
  tabs,
}: {
  tabs: readonly { href: string; label: string; badge?: number }[];
}) {
  const pathname = usePathname();
  const base = tabs[0]?.href ?? '';
  const navRef = useRef<HTMLElement>(null);
  // Which sides hide tabs: a fade there shows the strip scrolls.
  const [hidden, setHidden] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const left = nav.scrollLeft > 4;
    const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4;
    setHidden((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);

  // On phones the strip scrolls: keep the current tab in view.
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
    measure();
  }, [pathname, measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const fade = 'pointer-events-none absolute inset-y-0 z-10 w-10 from-canvas to-transparent';
  return (
    <div className="relative -mx-4 lg:mx-0">
      {hidden.left && <span aria-hidden="true" className={`${fade} left-0 bg-linear-to-r`} />}
      {hidden.right && <span aria-hidden="true" className={`${fade} right-0 bg-linear-to-l`} />}
      <nav
        ref={navRef}
        aria-label="Sections de la tontine"
        onScroll={measure}
        className="no-scrollbar overflow-x-auto scroll-smooth px-4 lg:px-0"
      >
        <ul className="m-0 flex min-w-max list-none gap-1 border-b border-line p-0">
          {tabs.map((tab) => {
            const active = tab.href === base ? pathname === base : pathname.startsWith(tab.href);
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`-mb-px flex min-h-11 items-center gap-2 border-b-[3px] px-3 text-[15px] no-underline ${
                    active
                      ? 'border-brand font-semibold text-brand!'
                      : 'border-transparent text-muted! hover:text-ink!'
                  }`}
                >
                  {tab.label}
                  {tab.badge ? (
                    <span className="rounded-full bg-wait-bright px-2 text-xs font-bold text-wait-deep">
                      {tab.badge}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
