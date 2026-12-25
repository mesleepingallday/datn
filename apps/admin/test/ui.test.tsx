import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Button, Dialog } from '../src/components/ui';

it('a busy button keeps its focus and name, and cannot be pressed', async () => {
  const onClick = vi.fn();
  const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <input aria-label="Lý do" />
      <Button type="submit" busy onClick={onClick}>Khóa</Button>
    </form>,
  );
  const user = userEvent.setup();
  const button = screen.getByRole('button', { name: 'Khóa' });
  await user.click(button);
  expect(document.activeElement).toBe(button);
  await user.type(screen.getByLabelText('Lý do'), 'x{Enter}');
  expect(onClick).not.toHaveBeenCalled();
  expect(onSubmit).not.toHaveBeenCalled();
});

it('a dialog has its title and description, closes on Escape and gives the focus back', async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Mở</Button>
        <Dialog open={open} onOpenChange={setOpen} title="Xóa tài khoản" description="Không thể hoàn tác." footer={<Button>Xóa</Button>} />
      </>
    );
  }
  render(<Page />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Mở' }));
  const dialog = screen.getByRole('dialog', { name: 'Xóa tài khoản' });
  expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe('Không thể hoàn tác.');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mở' })));
});
