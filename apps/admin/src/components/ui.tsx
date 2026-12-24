import { LoaderCircle } from 'lucide-react';
import { Dialog as Radix } from 'radix-ui';
import { useEffect, useId, useRef, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { errorText } from '../lib/api';
import { ago, dateTime } from '../lib/format';

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ');

const BUTTONS = {
  primary: 'border-transparent bg-go text-on-go hover:bg-go/90',
  plain: 'border-ink-3 bg-surface text-ink hover:bg-surface-2',
  danger: 'border-transparent bg-danger text-surface hover:bg-danger/90',
};

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof BUTTONS;
  /** Its request is running: it shows a spinner, keeps the focus and cannot be pressed. */
  busy?: boolean;
  /** It cannot be pressed now, but keeps the focus, which `disabled` would lose. */
  inactive?: boolean;
};

export function Button({ variant = 'plain', busy = false, inactive = false, type = 'button', className, onClick, children, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-disabled={busy || inactive || undefined}
      // Also stops a submit by Enter, which presses the submit button.
      onClick={busy || inactive ? (e) => e.preventDefault() : onClick}
      className={cx(
        'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border px-4 py-1.5 text-base font-medium',
        'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-surface-2 disabled:text-ink-2',
        busy && 'cursor-progress',
        inactive ? 'cursor-not-allowed border-transparent bg-surface-2 text-ink-2' : BUTTONS[variant],
        className,
      )}
    >
      {busy && <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  );
}

type FieldProps = {
  label: string;
  hint?: ReactNode;
  /** Takes the place of the hint. */
  error?: string | undefined;
  /** For the whole field; the other props go to the control. */
  className?: string | undefined;
  /** The id of more text to read out with the field. */
  'aria-describedby'?: string | undefined;
};

function useField({ label, hint, error, className, 'aria-describedby': more }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return {
    control: {
      id,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': [more, note && `${id}-note`].filter(Boolean).join(' ') || undefined,
      className: cx('min-h-10 w-full rounded-md border bg-surface px-3 py-1.5 text-lg placeholder:text-ink-3', error ? 'border-danger' : 'border-ink-3'),
    },
    around: (control: ReactNode) => (
      <div className={cx('flex flex-col gap-1.5', className)}>
        <label htmlFor={id} className="font-medium">{label}</label>
        {control}
        {note && <div id={`${id}-note`} role={error ? 'alert' : undefined} className={cx('text-sm', error ? 'text-danger' : 'text-ink-2')}>{note}</div>}
      </div>
    ),
  };
}

export function TextField({ label, hint, error, className, 'aria-describedby': more, ...input }: Omit<ComponentProps<'input'>, 'id'> & FieldProps) {
  const { control, around } = useField({ label, hint, error, className, 'aria-describedby': more });
  return around(<input {...input} {...control} />);
}

export function TextArea({ label, hint, error, className, 'aria-describedby': more, ...textarea }: Omit<ComponentProps<'textarea'>, 'id'> & FieldProps) {
  const { control, around } = useField({ label, hint, error, className, 'aria-describedby': more });
  return around(<textarea {...textarea} {...control} />);
}

const TONES = {
  neutral: 'bg-surface-2 text-ink-2',
  go: 'bg-go-soft text-go',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
};

export function Tag({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={cx('inline-block rounded-sm px-1.5 py-0.5 text-sm font-medium whitespace-nowrap', TONES[tone])}>{children}</span>;
}

type DialogProps = {
  open: boolean;
  /** Called with false on Escape and on a press outside. */
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  /** The buttons, the one that closes it included. */
  footer: ReactNode;
  /** What gets the focus when it closes; by default what had it before. Needed when a menu item opened it: that is gone. */
  returnFocusTo?: RefObject<HTMLElement | null>;
};

export function Dialog({ open, onOpenChange, title, description, children, footer, returnFocusTo }: DialogProps) {
  const opener = useRef<Element | null>(null);
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 bg-[rgb(0_0_0/0.5)]" />
        <Radix.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(e) => {
            // Radix would focus its own trigger, and there is none.
            e.preventDefault();
            const target = returnFocusTo?.current ?? opener.current;
            if (target instanceof HTMLElement) target.focus();
          }}
          className="fixed top-1/2 left-1/2 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-120 -translate-1/2 flex-col gap-4 overflow-y-auto rounded-lg border border-hairline bg-surface p-6 shadow-dialog"
        >
          <div className="flex flex-col gap-1.5">
            <Radix.Title className="text-xl font-semibold">{title}</Radix.Title>
            {description && <Radix.Description className="text-ink-2">{description}</Radix.Description>}
          </div>
          {children}
          <div className="flex flex-wrap justify-end gap-2">{footer}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

/** The page's `<h1>`, and the title of the browser tab. */
export function PageHeader({ title, description, descriptionId, actions }: { title: string; description?: ReactNode; descriptionId?: string; actions?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} - Quản trị`;
  }, [title]);
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description && <p id={descriptionId} className="mt-1 max-w-[70ch] text-ink-2">{description}</p>}
      </div>
      {actions}
    </header>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-8">
      <p className="text-lg font-medium">{title}</p>
      {children && <div className="mt-1 max-w-[70ch] text-ink-2">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4 py-4">
      <p role="alert" className="max-w-[70ch] text-danger">{errorText(error)}</p>
      <Button onClick={onRetry}>Thử lại</Button>
    </div>
  );
}

/** Above what an earlier request brought, when a newer one failed. `at`: when that earlier one was, in ms. */
export function RefreshFailed({ error, at, onRetry }: { error: unknown; at: number; onRetry: () => void }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md bg-warn-soft px-4 py-3">
      <p role="alert" className="max-w-[70ch] text-warn">
        Không làm mới được, đang hiện dữ liệu lúc {dateTime(new Date(at).toISOString())}. {errorText(error)}
      </p>
      <Button onClick={onRetry}>Thử lại</Button>
    </div>
  );
}

/** How long ago; the exact time shows on hover. */
export function Ago({ at }: { at: string }) {
  return <time dateTime={at} title={dateTime(at)}>{ago(at)}</time>;
}

export function Loading({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 py-4 text-ink-2">
      <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      {label}
    </p>
  );
}
