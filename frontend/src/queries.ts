import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { api, Cabinet, CabinetType, Intervention } from "@/src/api";
import { MapBounds } from "@/src/components/map-html";

const PAGE = 50;

function qs(params: Record<string, string | number | boolean | undefined>) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "" && v !== false) q.set(k, String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function useCabinets(params: { type?: string; q?: string; ring?: string; region?: string; limit?: number } = {}) {
  return useQuery({
    queryKey: ["cabinets", params],
    queryFn: () => api<Cabinet[]>(`/cabinets${qs({ ...params, limit: params.limit ?? PAGE })}`),
  });
}

export function useCabinetPages(params: { type?: string; q?: string; operator?: string }) {
  return useInfiniteQuery({
    queryKey: ["cabinets", "pages", params],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Cabinet[]>(`/cabinets${qs({ ...params, limit: PAGE, skip: pageParam })}`),
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
}

export type MapData = {
  total: number;
  points: { id: string; lat: number; lng: number; type: CabinetType; code: string }[];
  clusters: { lat: number; lng: number; count: number }[];
};

export function useMapData(bounds: MapBounds | null, type?: string, operator?: string) {
  const b = bounds
    ? {
        min_lat: bounds.min_lat.toFixed(4),
        max_lat: bounds.max_lat.toFixed(4),
        min_lng: bounds.min_lng.toFixed(4),
        max_lng: bounds.max_lng.toFixed(4),
      }
    : null;
  return useQuery({
    queryKey: ["cabinets", "map", b, type, operator],
    queryFn: () => api<MapData>(`/cabinets/map${qs({ ...b!, type, operator })}`),
    enabled: !!b,
    placeholderData: keepPreviousData,
  });
}

export function useCabinet(id?: string | null) {
  return useQuery({ queryKey: ["cabinet", id], queryFn: () => api<Cabinet>(`/cabinets/${id}`), enabled: !!id });
}

export function useInterventions(params: { cabinet_id?: string; mine?: boolean } = {}) {
  return useQuery({ queryKey: ["interventions", params], queryFn: () => api<Intervention[]>(`/interventions${qs(params)}`) });
}

export type RibFolder = { id: string; pfs_code: string; splitter: string; ottici: { n: number; permuta: string; note: string }[]; notes: string; created_by: string; updated_by_name: string; updated_at: string };

export function useRibattiture(pfsCode?: string) {
  return useQuery({
    queryKey: ["ribattiture", "pfs", pfsCode],
    queryFn: async () => (await api<RibFolder[]>(`/ribattiture?q=${encodeURIComponent(pfsCode!)}`)).filter((r) => r.pfs_code === pfsCode),
    enabled: !!pfsCode,
  });
}
