import { confirmsAccount, formatVnPhone, type AdminAccountDto } from '@vr/core';
import { Ellipsis, LoaderCircle } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Button, Dialog, TextArea, TextField } from '../components/ui';
import { errorText } from '../lib/api';
import { oneLine } from '../lib/format';
import { nameOf } from '../lib/labels';
import { useBan, useDelete } from '../lib/queries';

const REASON_MAX = 200;

export type AccountAction = 'revoke' | 'ban' | 'unban' | 'delete';

function Item({ onSelect, disabled, danger, children }: { onSelect: () => void; disabled: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      disabled={disabled}
      className={`flex min-h-10 cursor-pointer items-center rounded-sm px-3 outline-none data-disabled:cursor-default data-disabled:text-ink-3 data-highlighted:bg-surface-2 ${danger ? 'text-danger' : ''}`}
    >
      {children}
    </DropdownMenu.Item>
  );
}

type MenuProps = {
  account: AdminAccountDto;
  /** An action of this account's menu is running. */
  busy: boolean;
  /** An action of any menu is running: no other can start. */
  disabled: boolean;
  /** `button` opens the menu, and gets the focus back after a dialog. */
  onAction: (action: AccountAction, button: HTMLButtonElement | null) => void;
};

/** Of an operator's account only a ban can be lifted: show this for one that is banned, and for no other. */
export function AccountMenu({ account, busy, disabled, onAction }: MenuProps) {
  const button = useRef<HTMLButtonElement>(null);
  const item = (action: AccountAction) => ({ onSelect: () => onAction(action, button.current), disabled });
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        ref={button}
        aria-label={`Thao tác với ${nameOf(account)}`}
        aria-busy={busy || undefined}
        className="inline-flex size-10 items-center justify-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:-outline-offset-2 data-[state=open]:bg-surface-2 data-[state=open]:text-ink"
      >
        {busy ? <LoaderCircle aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : <Ellipsis aria-hidden className="size-5" />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8} className="min-w-56 rounded-md border border-hairline bg-surface p-1 shadow-dialog">
          {!account.isAdmin && <Item {...item('revoke')}>Đăng xuất khỏi mọi thiết bị</Item>}
          {account.ban ? <Item {...item('unban')}>Mở khóa</Item> : <Item {...item('ban')}>Khóa…</Item>}
          {!account.isAdmin && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-hairline" />
              <Item {...item('delete')} danger>Xóa…</Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

type ConfirmProps = {
  title: string;
  description: ReactNode;
  /** The field. */
  children: ReactNode;
  confirm: string;
  /** What is typed does not allow it yet. */
  disabled?: boolean;
  busy: boolean;
  error: unknown;
  onSubmit: () => void;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
};

/** A dialog around a form. While its request runs it stays open, and an error stays in it. */
function ConfirmDialog({ title, description, children, confirm, disabled, busy, error, onSubmit, onClose, returnFocusTo }: ConfirmProps) {
  const form = useId();
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!disabled) onSubmit(); // Enter submits, whatever the button is
  }
  return (
    <Dialog
      open
      onOpenChange={() => !busy && onClose()}
      returnFocusTo={returnFocusTo}
      title={title}
      description={description}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="submit" form={form} variant="danger" busy={busy} disabled={disabled}>{confirm}</Button>
        </>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="flex flex-col gap-3">
        {children}
        {error != null && <p role="alert" className="text-danger">{errorText(error)}</p>}
      </form>
    </Dialog>
  );
}

type DialogProps = Pick<ConfirmProps, 'onClose' | 'returnFocusTo'> & { account: AdminAccountDto; onDone: () => void };

export function BanDialog({ account, onDone, ...dialog }: DialogProps) {
  const ban = useBan();
  const field = useRef<HTMLTextAreaElement>(null);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);

  function submit() {
    const text = oneLine(reason);
    if (text) return ban.run({ id: account.id, reason: text }, { onSuccess: onDone });
    flushSync(() => setMissing(true)); // so that the error is read out with the field
    field.current?.focus();
  }

  return (
    <ConfirmDialog
      {...dialog}
      title={`Khóa ${nameOf(account)}?`}
      description="Tài khoản bị đăng xuất khỏi mọi thiết bị và không đăng nhập lại được cho đến khi bạn mở khóa."
      confirm="Khóa tài khoản"
      busy={ban.busy}
      error={ban.error}
      onSubmit={submit}
    >
      <TextArea
        ref={field}
        label="Lý do"
        rows={3}
        maxLength={REASON_MAX}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setMissing(false);
        }}
        error={missing ? 'Hãy nhập lý do.' : undefined}
        hint={
          <span className="flex justify-between gap-4">
            <span>Người dùng không thấy lý do này.</span>
            <span>{reason.length}/{REASON_MAX}</span>
          </span>
        }
      />
    </ConfirmDialog>
  );
}

export function DeleteDialog({ account, onDone, ...dialog }: DialogProps) {
  const remove = useDelete();
  const [typed, setTyped] = useState('');
  const confirm = typed.trim();
  const { email, phone, ban } = account;
  return (
    <ConfirmDialog
      {...dialog}
      title={`Xóa ${nameOf(account)}?`}
      description={
        <>
          Tài khoản và mọi phiên đăng nhập bị xóa hẳn, không thể hoàn tác.
          {ban && ` Xóa cũng gỡ luôn lệnh khóa: người này có thể đăng ký lại bằng ${email !== null ? 'email' : 'số điện thoại'} này.`}
        </>
      }
      confirm="Xóa tài khoản"
      disabled={!confirmsAccount(confirm, account)}
      busy={remove.busy}
      error={remove.error}
      onSubmit={() => remove.run({ id: account.id, confirm }, { onSuccess: onDone })}
    >
      <TextField
        label={email !== null ? 'Để xác nhận, nhập email của tài khoản' : 'Để xác nhận, nhập số điện thoại của tài khoản'}
        hint={<span className="text-base wrap-anywhere">{email ?? (phone && formatVnPhone(phone))}</span>}
        autoComplete="off"
        spellCheck={false}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
    </ConfirmDialog>
  );
}
