import type { AdminMeDto } from '@vr/core';
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import bol from '../assets/bol.png';
import { errorText } from '../lib/api';
import { useSessionActions } from '../lib/session';
import { Button } from './ui';

const PAGES = [
  { to: '/', label: 'Tổng quan' },
  { to: '/accounts', label: 'Tài khoản' },
  { to: '/audit', label: 'Nhật ký' },
];

/** The sidebar with the logo, and the page beside it. Signed out, it has no `nav`, and only the page changes on signing in. */
export function Frame({ nav, children }: { nav?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_1fr]">
      {nav && (
        <a href="#main" className="fixed top-3 left-3 z-10 -translate-y-20 rounded-md bg-surface px-4 py-2 font-medium text-go focus:translate-y-0">
          Bỏ qua điều hướng
        </a>
      )}
      <div className="flex flex-col gap-6 border-hairline bg-surface px-4 py-5 max-md:border-b md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r">
        <div className="flex items-center gap-3">
          <img src={bol} alt="" className="size-10" />
          <div>
            <p className="font-semibold">Tra cứu Đường sắt</p>
            <p className="text-sm text-ink-2">Quản trị</p>
          </div>
        </div>
        {nav}
      </div>
      <main id="main" tabIndex={-1} className="min-w-0 px-4 py-6 outline-none md:px-10 md:py-8">
        <div className="max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

/** The pages are drawn as the stations of a line, and the current one is where the train stands. */
function Navigation() {
  return (
    <nav aria-label="Các trang">
      <ul>
        {PAGES.map(({ to, label }) => (
          <li key={to} className="group">
            <NavLink to={to} className="flex min-h-11 items-stretch gap-3 rounded-md pr-3 pl-2 text-lg text-ink-2 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink">
              {({ isActive }) => (
                <>
                  <span aria-hidden className="relative flex w-4 shrink-0 items-center justify-center">
                    <span className="absolute inset-y-0 w-0.5 bg-ink-3 group-first:top-1/2 group-last:bottom-1/2" />
                    <span className={`relative rounded-full border-2 ${isActive ? 'size-4 border-go bg-go' : 'size-3 border-ink-3 bg-surface'}`} />
                  </span>
                  <span className="self-center py-2">{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SignOutButton() {
  const { signOut } = useSessionActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function press() {
    setBusy(true);
    setError(null);
    try {
      await signOut();
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button busy={busy} onClick={() => void press()}>Đăng xuất</Button>
      {error !== null && <p role="alert" className="text-sm text-danger">{errorText(error)}</p>}
    </div>
  );
}

export function Shell({ me, children }: { me: AdminMeDto; children: ReactNode }) {
  return (
    <Frame
      nav={
        <>
          <Navigation />
          <div className="flex flex-col gap-3 border-t border-hairline pt-4 md:mt-auto">
            <div>
              <p className="font-medium wrap-anywhere">{me.name}</p>
              <p className="text-sm text-ink-2 wrap-anywhere">{me.email}</p>
            </div>
            <SignOutButton />
          </div>
        </>
      }
    >
      {children}
    </Frame>
  );
}
