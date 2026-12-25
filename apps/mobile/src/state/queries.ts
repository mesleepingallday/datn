import type { LocalDate, Station } from '@vr/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { createApi, type Api } from '../lib/api';
import { liveAtKey } from '../lib/live-keys';
import { useSettings } from './settings';

export function useApi(): Api {
  const { apiUrl } = useSettings();
  return useMemo(() => createApi(apiUrl), [apiUrl]);
}

export function useStations(q: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'stations', q], queryFn: () => api.stations(q), retry: false, placeholderData: keepPreviousData });
}

export function useStation(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'station', code], queryFn: () => api.station(code), retry: false });
}

export function useStationTrains(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'stationTrains', code], queryFn: () => api.stationTrains(code), retry: false });
}

export function useTrain(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'train', code], queryFn: () => api.train(code), retry: false });
}

export function useSearch(params: { from: string; to: string; date?: LocalDate; enabled?: boolean }) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'search', params.from, params.to, params.date ?? null],
    queryFn: () => api.search(params),
    retry: false,
    enabled: params.enabled ?? true,
    placeholderData: keepPreviousData,
  });
}

/** Every line with its stations and track; they rarely change, so they are kept for the session. */
export function useNetwork() {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'network'], queryFn: () => api.network(), retry: false, staleTime: Infinity });
}

type LiveOpts = { refetchInterval?: number | false };

export function useClock() {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'clock'], queryFn: () => api.clock(), retry: false });
}

export function useLive(opts?: LiveOpts) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'live'],
    queryFn: () => api.live(),
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: opts?.refetchInterval ?? false,
  });
}

/** The trains at the moment `at`, asked once, and again when something is announced; null asks nothing. */
export function useLiveAt(at: Date | null, epoch: string | null) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: liveAtKey(apiUrl, epoch, at),
    queryFn: () => api.live(at ?? undefined),
    enabled: at !== null,
    retry: false,
    // Not saved for offline use, and every stop of the slider is one more: not kept for days like the others.
    gcTime: 5 * 60_000,
    // By itself it could ask when the clock has long gone on, out of the server's range.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useTrainRuns(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'train-runs', code], queryFn: () => api.trainRuns(code), retry: false });
}

export function useTrainLive(code: string, date?: string, opts?: LiveOpts) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'train-live', code, date ?? null],
    queryFn: () => api.trainLive(code, date),
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: opts?.refetchInterval ?? false,
  });
}

export function useIncidents(active: boolean, opts?: LiveOpts) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'incidents', active],
    queryFn: () => api.incidents(active),
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: opts?.refetchInterval ?? false,
  });
}

export function useIncident(id: string, opts?: LiveOpts) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'incident', id],
    queryFn: () => api.incident(id),
    retry: false,
    placeholderData: keepPreviousData,
    refetchInterval: opts?.refetchInterval ?? false,
  });
}

export function useDataStatus() {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'data-status'], queryFn: () => api.dataStatus(), retry: false });
}

const EMPTY = new Map<string, Station>();

/** All stations by code, for resolving names. Empty until loaded. */
export function useStationIndex(): Map<string, Station> {
  const { apiUrl } = useSettings();
  const api = useApi();
  const { data } = useQuery({
    queryKey: [apiUrl, 'stations', ''],
    queryFn: () => api.stations(''),
    staleTime: 60 * 60_000, // it is saved: without a limit new stations would stay unknown for days
  });
  return useMemo(() => (data ? new Map(data.map((s) => [s.code, s])) : EMPTY), [data]);
}

const NO_CODES = new Set<string>();

/** Codes of all trains, for linking train mentions. Empty until loaded. */
export function useTrainCodes(): Set<string> {
  const { apiUrl } = useSettings();
  const api = useApi();
  const { data } = useQuery({
    queryKey: [apiUrl, 'trains'],
    queryFn: () => api.trains(),
    staleTime: Infinity,
  });
  return useMemo(() => (data ? new Set(data.map((t) => t.code)) : NO_CODES), [data]);
}
