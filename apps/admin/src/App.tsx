import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Frame, Shell, SignOutButton } from './components/Shell';
import { ErrorState, Loading, PageHeader } from './components/ui';
import { createQueryClient, useSession } from './lib/session';
import { Accounts } from './pages/Accounts';
import { AuditLog } from './pages/AuditLog';
import { Overview } from './pages/Overview';
import { SignIn } from './pages/SignIn';

function Screen() {
  const session = useSession();
  const shown = useRef(session.kind);
  useEffect(() => {
    const before = shown.current;
    shown.current = session.kind;
    if (before === 'loading' || before === session.kind) return;
    // What had the focus went away with the last screen.
    if (document.activeElement === document.body) document.getElementById('main')?.focus();
  }, [session.kind]);

  switch (session.kind) {
    case 'loading':
      return <Frame><Loading /></Frame>;
    case 'unavailable':
      return (
        <Frame>
          <PageHeader title="Chưa mở được trang quản trị" />
          <ErrorState error={session.error} onRetry={session.retry} />
        </Frame>
      );
    case 'signedOut':
      return <Frame><SignIn expired={session.expired} /></Frame>;
    case 'notAdmin':
      return (
        <Frame>
          <PageHeader
            title="Tài khoản này không có quyền quản trị"
            description="Đăng xuất rồi đăng nhập bằng email có trong ADMIN_EMAILS của máy chủ. Email đó phải được xác minh."
          />
          <SignOutButton />
        </Frame>
      );
    case 'signedIn':
      return (
        <Shell me={session.me}>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/accounts" element={<Accounts />} />
            <Route path="/audit" element={<AuditLog />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      );
  }
}

export function App() {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter basename="/admin">
        <Screen />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
