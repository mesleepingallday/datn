import { useId, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button, PageHeader, TextField } from '../components/ui';
import { errorText } from '../lib/api';
import { useSessionActions } from '../lib/session';

/** `expired`: the session ended while a page was open. */
export function SignIn({ expired }: { expired: boolean }) {
  const { signIn } = useSessionActions();
  const why = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<{ email?: string | undefined; password?: string | undefined }>({});
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = email.trim();
    const form = e.currentTarget;
    // Drawn before the focus moves, so that the error is read out with its field.
    flushSync(() => {
      setError(null);
      setMissing({ email: address ? undefined : 'Hãy nhập email.', password: password ? undefined : 'Hãy nhập mật khẩu.' });
    });
    if (!address || !password) {
      form.querySelector<HTMLInputElement>(address ? '[name=password]' : '[name=email]')?.focus();
      return;
    }
    setBusy(true);
    try {
      await signIn(address, password); // then this form gives way to the page
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Đăng nhập" descriptionId={why} description={expired ? 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để về đúng trang đang mở.' : 'Dành cho người vận hành dịch vụ.'} />
      <form noValidate onSubmit={(e) => void submit(e)} className="flex max-w-90 flex-col gap-5">
        <TextField label="Email" name="email" type="email" autoComplete="username" autoFocus aria-describedby={expired ? why : undefined} value={email} error={missing.email} onChange={(e) => setEmail(e.target.value)} />
        <TextField label="Mật khẩu" name="password" type="password" autoComplete="current-password" value={password} error={missing.password} onChange={(e) => setPassword(e.target.value)} />
        {error !== null && <p role="alert" className="text-danger">{errorText(error)}</p>}
        <Button type="submit" variant="primary" busy={busy}>Đăng nhập</Button>
        <p className="text-sm text-ink-2">
          Tài khoản chỉ đăng nhập bằng Google thì chưa có mật khẩu. Hãy đặt mật khẩu bằng mục “Quên mật khẩu” trong ứng dụng hành khách trước.
        </p>
      </form>
    </>
  );
}
