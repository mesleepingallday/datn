import type { LocalDate, Station } from '@vr/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { createApi, type Api } from '../lib/api';
import { useSettings } from './settings';

export function useApi(): Api {
  const { apiUrl } = useSettings();
  return useMemo(() => createApi(apiUrl), [apiUrl]);
}

export function useStations(q: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'stations', q], queryFn: () => api.stations(q), retry: 1 });
}

export function useStation(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'station', code], queryFn: () => api.station(code), retry: 1 });
}

export function useStationTrains(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'stationTrains', code], queryFn: () => api.stationTrains(code), retry: 1 });
}

export function useTrain(code: string) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'train', code], queryFn: () => api.train(code), retry: 1 });
}

export function useSearch(params: { from: string; to: string; date?: LocalDate }) {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({
    queryKey: [apiUrl, 'search', params.from, params.to, params.date ?? null],
    queryFn: () => api.search(params),
    retry: 1,
  });
}

export function useNetwork() {
  const { apiUrl } = useSettings();
  const api = useApi();
  return useQuery({ queryKey: [apiUrl, 'network'], queryFn: () => api.network(), retry: 1 });
}

const EMPTY = new Map<string, Station>();

/** All stations by code, for resolving names. Empty until loaded. */
export function useStationIndex(): Map<string, Station> {
  const { apiUrl } = useSettings();
  const api = useApi();
  const { data } = useQuery({
    queryKey: [apiUrl, 'stations', ''],
    queryFn: () => api.stations(''),
    staleTime: Infinity,
    retry: 1,
  });
  return useMemo(() => (data ? new Map(data.map((s) => [s.code, s])) : EMPTY), [data]);
}
