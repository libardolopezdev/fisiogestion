/**
 * Service Catalogue
 * --------------------------------------------------
 * Persisted in localStorage under the key "fg_services_v1".
 * No backend – $0 cost, fully local.
 *
 * Rates are in COP (Colombian Pesos).
 */
import type { ServiceItem, ServiceRates } from "./types";

const STORAGE_KEY = "fg_services_v1";

/** Default catalogue shipped with the app */
const DEFAULT_CATALOGUE: ServiceItem[] = [
  {
    id: "valoracion",
    name: "Valoración fisioterapéutica",
    duration_min: 60,
    rates: { consultorio: 80000, domicilio_medellin: 100000, domicilio_otros: 130000, virtual: 70000 },
  },
  {
    id: "sesion_general",
    name: "Sesión de fisioterapia general",
    duration_min: 60,
    rates: { consultorio: 70000, domicilio_medellin: 90000, domicilio_otros: 120000, virtual: 60000 },
  },
  {
    id: "piso_pelvico",
    name: "Fisioterapia de piso pélvico",
    duration_min: 60,
    rates: { consultorio: 90000, domicilio_medellin: 110000, domicilio_otros: 140000, virtual: 75000 },
  },
  {
    id: "rehabilitacion_funcional",
    name: "Rehabilitación funcional",
    duration_min: 45,
    rates: { consultorio: 70000, domicilio_medellin: 90000, domicilio_otros: 120000, virtual: 60000 },
  },
  {
    id: "drenaje_linfatico",
    name: "Drenaje linfático manual",
    duration_min: 60,
    rates: { consultorio: 80000, domicilio_medellin: 100000, domicilio_otros: 130000, virtual: 0 },
  },
  {
    id: "masoterapia",
    name: "Masoterapia / Masaje terapéutico",
    duration_min: 45,
    rates: { consultorio: 65000, domicilio_medellin: 85000, domicilio_otros: 110000, virtual: 0 },
  },
  {
    id: "electroterapia",
    name: "Electroterapia (TENS / Ultrasonido)",
    duration_min: 30,
    rates: { consultorio: 50000, domicilio_medellin: 70000, domicilio_otros: 90000, virtual: 0 },
  },
];

export function getServices(): ServiceItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as ServiceItem[];
  } catch {
    // ignore parse error
  }
  return DEFAULT_CATALOGUE;
}

export function saveServices(catalogue: ServiceItem[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(catalogue));
}

export function resetServices(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function getServiceById(id: string): ServiceItem | undefined {
  return getServices().find((s) => s.id === id);
}

/**
 * Returns the rate for a given service, modality and optional sub-location.
 * sub_location: "medellin" | "otros"  (only relevant for domicilio)
 */
export function getRateKey(
  modality: "consultorio" | "domicilio" | "virtual",
  sub_location?: string
): keyof ServiceRates {
  if (modality === "consultorio") return "consultorio";
  if (modality === "virtual") return "virtual";
  return sub_location === "otros" ? "domicilio_otros" : "domicilio_medellin";
}

export function getServiceRate(
  serviceId: string,
  modality: "consultorio" | "domicilio" | "virtual",
  sub_location?: string
): number {
  const svc = getServiceById(serviceId);
  if (!svc) return 0;
  const key = getRateKey(modality, sub_location);
  return svc.rates[key] ?? 0;
}
