/** What the pages read and do. Every request goes through TanStack Query, so that a 401 brings the sign-in form back. */
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminAccountDto, AdminAccountPageDto, AdminOverviewDto, AuditPageDto } from '@vr/core';
import { useRef } from 'react';
import { api } from './api';

const OVERVIEW = ['overview'];
const ACCOUNTS = ['accounts'];
const AUDIT = ['audit'];

const REFRESH_MS = 30_000;

export const useOverview = () =>
  useQuery({ queryKey: OVERVIEW, queryFn: () => api<AdminOverviewDto>('/overview'), refetchInterval: REFRESH_MS });

/** While another search or page loads, `data` is still the last one (`isPlaceholderData`). */
export const useAccounts = (q: string, page: number) =>
  useQuery({
    queryKey: [...ACCOUNTS, q, page],
    queryFn: () => api<AdminAccountPageDto>(`/accounts?${new URLSearchParams({ ...(q && { q }), page: String(page) })}`),
    placeholderData: keepPreviousData,
  });

export const useAudit = () =>
  useInfiniteQuery({
    queryKey: AUDIT,
    queryFn: ({ pageParam }) => api<AuditPageDto>(pageParam === null ? '/audit' : `/audit?before=${pageParam}`),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextBefore,
  });

/** Something done to an account. Afterwards all that may show it is read again, also after a refusal: the page was out of date. */
function useAccountAction<Input extends { id: string }, Answer>(action: string) {
  const client = useQueryClient();
  const running = useRef(false);
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ id, ...body }: Input) => api<Answer>(`/accounts/${encodeURIComponent(id)}/${action}`, { method: 'POST', body }),
    onSettled: () => {
      running.current = false;
      for (const queryKey of [ACCOUNTS, OVERVIEW, AUDIT]) void client.invalidateQueries({ queryKey });
    },
  });
  return {
    busy: isPending,
    error,
    run(input: Input, on: { onSuccess: (answer: Answer) => void; onError?: (error: Error) => void }) {
      // The second click of a double click comes before the button is drawn busy.
      if (running.current) return;
      running.current = true;
      mutate(input, on);
    },
  };
}

export const useRevokeSessions = () => useAccountAction<{ id: string }, { sessions: number }>('revoke-sessions');
export const useBan = () => useAccountAction<{ id: string; reason: string }, AdminAccountDto>('ban');
export const useUnban = () => useAccountAction<{ id: string }, AdminAccountDto>('unban');
export const useDelete = () => useAccountAction<{ id: string; confirm: string }, { ok: true }>('delete');
