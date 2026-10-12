import { useState, useRef, useEffect } from "react";
import { X, ChevronDown, Check, Stethoscope } from "lucide-react";
import { getCie10Catalog, searchCie10Catalog, type Cie10Record } from "@/lib/cie10";

interface Cie10ComboboxProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  context?: "pelvico" | "general" | "all";
}

export function Cie10Combobox({
  label,
  value,
  onChange,
  placeholder = "Buscar código CIE-10 o diagnóstico...",
  id,
  context = "all",
}: Cie10ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<Cie10Record[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Cargar catálogo de 12.634 diagnósticos en memoria
  useEffect(() => {
    getCie10Catalog().then((data) => {
      setCatalog(data);
    });
  }, []);

  // Sync internal search when value is set or cleared
  useEffect(() => {
    setSearch(value || "");
  }, [value]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const results = searchCie10Catalog(catalog, search, 25, context);

  const handleSelect = (item: Cie10Record) => {
    const formatted = `${item.codigo} - ${item.nombre}`;
    setSearch(formatted);
    onChange(formatted);
    setOpen(false);
  };

  const handleInputChange = (text: string) => {
    setSearch(text);
    onChange(text);
    if (!open) setOpen(true);
  };

  const handleClear = () => {
    setSearch("");
    onChange("");
    inputRef.current?.focus();
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      {label && <label htmlFor={id} className="label">{label}</label>}

      <div className="relative flex items-center">
        <input
          id={id}
          ref={inputRef}
          type="text"
          className="input pr-16 text-xs sm:text-sm font-medium"
          placeholder={placeholder}
          value={search}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => setOpen(true)}
          autoComplete="off"
        />

        <div className="absolute right-2 flex items-center gap-1 text-muted-foreground">
          {search && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 hover:text-foreground rounded-full hover:bg-muted/80 transition-colors cursor-pointer"
              title="Borrar"
            >
              <X className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen((prev) => !prev);
              if (!open) inputRef.current?.focus();
            }}
            className="p-1 hover:text-foreground rounded transition-colors cursor-pointer"
            title={open ? "Cerrar catálogo" : "Ver catálogo CIE-10 (12.634 diagnósticos)"}
          >
            <ChevronDown className={`size-4 transition-transform duration-200 ${open ? "rotate-180 text-primary" : ""}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg backdrop-blur-md">
          <div className="px-2.5 py-1.5 text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center justify-between border-b border-border/50 mb-1">
            <span className="flex items-center gap-1">
              <Stethoscope className="size-3 text-primary" />
              {search.trim()
                ? "Resultados del catálogo oficial"
                : context === "general"
                ? "Frecuentes en Fisioterapia General"
                : context === "pelvico"
                ? "Frecuentes en Piso Pélvico"
                : "Diagnósticos frecuentes (CIE-10)"}
            </span>
            <span className="text-[10px]">
              {catalog.length ? `${results.length} de ${catalog.length.toLocaleString()}` : "Cargando catálogo..."}
            </span>
          </div>

          {results.length > 0 ? (
            results.map((item) => {
              const formatted = `${item.codigo} - ${item.nombre}`;
              const isSelected =
                value === formatted ||
                value?.startsWith(item.codigo) ||
                (item.codigo.endsWith("X") && value?.startsWith(item.codigo.slice(0, -1)));
              return (
                <button
                  key={item.codigo}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start gap-2.5 hover:bg-primary/10 transition-colors cursor-pointer group ${
                    isSelected ? "bg-primary/15 font-semibold text-primary" : "text-foreground"
                  }`}
                >
                  <span className="shrink-0 font-mono font-bold text-[11px] bg-primary/10 text-primary px-1.5 py-0.5 rounded border border-primary/20 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                    {item.codigo}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-xs leading-snug">{item.nombre}</div>
                    <div className="flex items-center gap-2 mt-0.5 text-[10px] text-muted-foreground font-normal">
                      {item.capitulo && (
                        <span className="truncate max-w-[240px] sm:max-w-[340px]" title={item.capitulo}>
                          {item.capitulo}
                        </span>
                      )}
                      {item.sexo && item.sexo !== "A" && (
                        <span className="chip py-0 px-1 text-[9px] bg-accent/60 shrink-0">
                          {item.sexo === "F" ? "Femenino" : "Masculino"}
                        </span>
                      )}
                    </div>
                  </div>
                  {isSelected && <Check className="size-3.5 text-primary shrink-0 mt-0.5" />}
                </button>
              );
            })
          ) : (
            <div className="p-3 text-center text-xs text-muted-foreground">
              <span>No se encontraron coincidencias para &quot;{search}&quot;.</span>
              <p className="text-[11px] mt-1 text-primary">
                Puedes dejar el texto que escribiste como código personalizado.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
