import { useQuery } from "@tanstack/react-query";

import { api, Cabinet, Intervention } from "@/src/api";

export function useCabinets(params: { type?: string; q?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.type) qs.set("type", params.type);
  if (params.q) qs.set("q", params.q);
  const s = qs.toString();
  return useQuery({ queryKey: ["cabinets", params], queryFn: () => api<Cabinet[]>(`/cabinets${s ? `?${s}` : ""}`) });
}

export function useCabinet(id?: string) {
  return useQuery({ queryKey: ["cabinet", id], queryFn: () => api<Cabinet>(`/cabinets/${id}`), enabled: !!id });
}

export function useInterventions(params: { cabinet_id?: string; mine?: boolean } = {}) {
  const qs = new URLSearchParams();
  if (params.cabinet_id) qs.set("cabinet_id", params.cabinet_id);
  if (params.mine) qs.set("mine", "true");
  const s = qs.toString();
  return useQuery({ queryKey: ["interventions", params], queryFn: () => api<Intervention[]>(`/interventions${s ? `?${s}` : ""}`) });
}
