/**
 * Catálogo Oficial CIE-10 (Ministerio de Salud / TablaReferencia_CIE10__1.xlsx).
 * Contiene los 12.634 diagnósticos oficiales completos.
 */

export interface Cie10Record {
  codigo: string;
  nombre: string;
  descripcion: string;
  habilitado: string;
  sexo: "A" | "F" | "M" | string;
  edadMin: number | string;
  edadMax: number | string;
  capitulo: string;
  categoria: string;
  fechaActualizacion: string;
}

let _catalog: Cie10Record[] = [];
let _loadingPromise: Promise<Cie10Record[]> | null = null;

/**
 * Carga el catálogo completo de 12.634 diagnósticos desde /cie10_catalogo.json de forma asíncrona.
 */
export async function getCie10Catalog(): Promise<Cie10Record[]> {
  if (_catalog.length > 0) return _catalog;
  if (!_loadingPromise) {
    _loadingPromise = fetch("/cie10_catalogo.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} al cargar catálogo CIE-10`);
        return res.json();
      })
      .then((data: Cie10Record[]) => {
        _catalog = data;
        return _catalog;
      })
      .catch((err) => {
        console.error("Error al cargar cie10_catalogo.json:", err);
        return [];
      });
  }
  return _loadingPromise;
}

// Iniciar precarga en cliente
if (typeof window !== "undefined") {
  getCie10Catalog();
}

/**
 * Busca diagnósticos en el catálogo oficial de 12.634 filas:
 * - Búsqueda por código exacto (ej. R32X o M545)
 * - Búsqueda por código sin la 'X' final (ej. "R32" encuentra "R32X", "R15" encuentra "R15X")
 * - Búsqueda por código con punto opcional (ej. "M54.5" encuentra "M545")
 * - Búsqueda por palabras en el Nombre o Descripción
 * - Filtra o prioriza por contexto clínico cuando no hay búsqueda
 */
export function searchCie10Catalog(
  catalog: Cie10Record[],
  query: string,
  limit = 25,
  context: "pelvico" | "general" | "all" = "all"
): Cie10Record[] {
  if (!catalog || catalog.length === 0) return [];

  const q = (query || "").trim().toUpperCase();

  if (!q) {
    // Si no ha escrito nada, mostrar diagnósticos frecuentes según la especialidad
    const defaultCodes =
      context === "pelvico"
        ? [
            "N393", "R32X", "N811", "N816", "N810", "N812", "N813", "N993",
            "N941", "N942", "R15X", "K590", "R102", "M620", "O701", "O702",
            "N301", "M533", "M461", "N40X"
          ]
        : context === "general"
        ? [
            "M545", "M544", "M542", "M512", "M751", "M750", "M179", "M169",
            "M222", "S934", "M722", "M771", "M770", "G560", "M654", "M797",
            "M624", "M791", "G510", "Z501"
          ]
        : [
            "M545", "N393", "N941", "R32X", "R15X", "Z501", "M544", "M542",
            "M751", "M179", "M169", "M722", "G560"
          ];

    const codeMap = new Map(catalog.map((item) => [item.codigo, item]));
    const defaults: Cie10Record[] = [];
    for (const code of defaultCodes) {
      const match = codeMap.get(code);
      if (match) defaults.push(match);
    }
    return defaults.slice(0, limit);
  }

  // Normalizar query sin puntos, guiones ni espacios
  const cleanQ = q.replace(/[^A-Z0-9]/g, "");

  // Palabras para búsqueda por texto
  const words = q.split(/\s+/).filter(Boolean);

  const matches = catalog.filter((item) => {
    const itemCodeClean = item.codigo.replace(/[^A-Z0-9]/g, "");
    const itemCodeNoX = item.codigo.endsWith("X") ? item.codigo.slice(0, -1) : item.codigo;

    // Coincidencia de código (exacto, prefijo o sin 'X' final)
    const codeMatch =
      itemCodeClean === cleanQ ||
      itemCodeNoX === cleanQ ||
      itemCodeClean.startsWith(cleanQ) ||
      itemCodeNoX.startsWith(cleanQ);

    if (codeMatch) return true;

    // Coincidencia de todas las palabras en nombre o descripción
    const fullName = `${item.nombre} ${item.descripcion}`.toUpperCase();
    return words.every((w) => fullName.includes(w));
  });

  // Ordenar priorizando coincidencias exactas de código arriba
  matches.sort((a, b) => {
    const aClean = a.codigo.replace(/[^A-Z0-9]/g, "");
    const bClean = b.codigo.replace(/[^A-Z0-9]/g, "");
    const aNoX = a.codigo.endsWith("X") ? a.codigo.slice(0, -1) : a.codigo;
    const bNoX = b.codigo.endsWith("X") ? b.codigo.slice(0, -1) : b.codigo;

    const aExact = aClean === cleanQ || aNoX === cleanQ;
    const bExact = bClean === cleanQ || bNoX === cleanQ;
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;

    const aStarts = aClean.startsWith(cleanQ) || aNoX.startsWith(cleanQ);
    const bStarts = bClean.startsWith(cleanQ) || bNoX.startsWith(cleanQ);
    if (aStarts && !bStarts) return -1;
    if (!aStarts && bStarts) return 1;

    return 0;
  });

  return matches.slice(0, limit);
}
