import Link from 'next/link';
import type { ReactNode } from 'react';
import { InfoIcon } from '@/components/icons';
import { BottomNav, SideLink, SideMainLinks } from '@/components/nav';
import { Avatar, CauriMark } from '@/components/ui';
import { getMe, getMyTontines } from '@/lib/data';
import { tontineBadge, type Tone } from '@/lib/format';
import { avatarPath } from '@/lib/paths';

/** Text colour of a status under a tontine name in the sidebar. */
const STATUS_COLORS: Readonly<Record<Tone, string>> = {
  ok: 'text-ok',
  wait: 'text-wait',
  todo: 'text-muted',
  late: 'text-late',
  info: 'text-brand',
};

/** Signed-in shell: sidebar on large screens, top bar + bottom navigation on phones. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const [me, tontines] = await Promise.all([getMe(), getMyTontines()]);
  const myPhoto = avatarPath(me.id, me.avatarUpdatedAt);
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-[272px] shrink-0 flex-col gap-6 no-scrollbar overflow-y-auto border-r border-line bg-white px-4 py-6 lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2 text-ink! no-underline">
          <CauriMark />
          <span className="text-xl font-extrabold tracking-tight">Cauri</span>
        </Link>
        <nav aria-label="Navigation principale" className="flex flex-col gap-1">
          <SideMainLinks />
        </nav>
        <nav aria-label="Mes tontines" className="flex flex-col gap-1">
          <h2 className="label px-3 font-semibold tracking-wide uppercase">Mes tontines</h2>
          {tontines.length === 0 && <p className="label px-3">Aucune pour l’instant.</p>}
          {tontines.map((tontine) => {
            const badge = tontineBadge(tontine.status);
            return (
              <SideLink key={tontine.id} href={`/tontines/${tontine.id}`}>
                {/* The status goes under the name, which keeps the whole width. */}
                <span className="flex min-w-0 flex-col" title={tontine.name}>
                  <span className="truncate">{tontine.name}</span>
                  <span className={`text-xs font-medium ${STATUS_COLORS[badge.tone]}`}>
                    {badge.label}
                  </span>
                </span>
              </SideLink>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
          <SideLink href="/a-propos">
            <InfoIcon size={24} />À propos
          </SideLink>
          <SideLink href="/profil">
            <Avatar name={me.displayName} me size={32} src={myPhoto} />
            <span className="truncate">{me.displayName}</span>
          </SideLink>
        </div>
      </aside>

      <div className="min-w-0 flex-1 pb-24 lg:pb-12">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
          <Link href="/" className="flex min-h-11 items-center gap-2 text-ink! no-underline">
            <CauriMark size={28} />
            <span className="text-lg font-extrabold tracking-tight">Cauri</span>
          </Link>
          <Link
            href="/profil"
            aria-label="Mon profil"
            className="-mr-1.5 flex size-11 items-center justify-center no-underline"
          >
            <Avatar name={me.displayName} me size={34} src={myPhoto} />
          </Link>
        </header>
        <main
          id="contenu"
          className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-4 py-5 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
