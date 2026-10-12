import { fDate, fDateTime } from "@/lib/format";
import type { Encounter, Evaluation, Patient } from "@/lib/types";

interface PrintableHistoryProps {
  patient: Patient;
  evals: Evaluation[];
  encs: Encounter[];
}

export function PrintableHistory({ patient, evals, encs }: PrintableHistoryProps) {
  // Combine and sort chronologically (oldest to newest for clinical history standards)
  const history = [
    ...evals.map(e => ({ ...e, _isEval: true, _date: e.date })),
    ...encs.map(e => ({ ...e, _isEval: false, _date: e.date }))
  ].sort((a, b) => a._date.localeCompare(b._date));

  // Helper to calculate age
  const getAge = (dob: string) => {
    if (!dob) return "N/A";
    const birth = new Date(dob);
    const ageDifMs = Date.now() - birth.getTime();
    return Math.abs(new Date(ageDifMs).getUTCFullYear() - 1970);
  };

  return (
    <div className="print-only bg-white text-black text-sm p-8 max-w-[210mm] mx-auto w-full font-sans">
      {/* HEADER */}
      <div className="flex justify-between items-end border-b-2 border-black pb-4 mb-4">
        <div>
          <h1 className="text-3xl font-black text-primary tracking-tight">FisioGestión</h1>
          <p className="text-xs text-muted-foreground font-semibold">Software de Gestión en Fisioterapia</p>
        </div>
        <div className="text-right">
          <h2 className="text-xl font-bold uppercase tracking-widest">Historia Clínica</h2>
          <p className="font-mono mt-1 text-base">No. {patient.document_number}</p>
        </div>
      </div>

      {/* PATIENT INFO */}
      <div className="grid grid-cols-2 gap-y-2 gap-x-8 text-[13px] mb-8">
        <div><span className="font-bold mr-2">Nombre:</span> {patient.first_name} {patient.last_name}</div>
        <div><span className="font-bold mr-2">Identificación:</span> {patient.document_type} {patient.document_number}</div>
        
        <div><span className="font-bold mr-2">Fecha de nacimiento:</span> {patient.dob ? fDate(patient.dob + "T12:00:00-05:00") : "N/A"}</div>
        <div><span className="font-bold mr-2">Género:</span> {patient.gender || "N/A"}</div>
        
        <div><span className="font-bold mr-2">Edad:</span> {getAge(patient.dob)} años</div>
        <div><span className="font-bold mr-2">Estado civil:</span> {patient.marital_status || "N/A"}</div>
        
        <div><span className="font-bold mr-2">Dirección:</span> {patient.address || "N/A"}</div>
        <div><span className="font-bold mr-2">Teléfono:</span> {patient.phone || "N/A"}</div>
        
        <div><span className="font-bold mr-2">Contacto emergencia:</span> {patient.emergency_contact || "N/A"}</div>
        <div><span className="font-bold mr-2">Tel. emergencia:</span> {patient.emergency_phone || "N/A"}</div>
        
        <div className="col-span-2 pt-2 mt-2 border-t border-gray-200">
          <span className="font-bold mr-2">Aseguradora:</span> {patient.insurance || "Particular"}
          <span className="font-bold ml-6 mr-2">Ocupación:</span> {patient.occupation || "N/A"}
        </div>
      </div>

      {/* HISTORY ITEMS */}
      <div className="space-y-8">
        {history.length === 0 && (
          <div className="text-center italic text-gray-500 py-10">
            No hay registros clínicos para este paciente.
          </div>
        )}

        {history.map((item) => {
          if (item._isEval) {
            const ev = item as Evaluation;
            const d = ev.clinical_data as Record<string, any>;
            const isPelvic = ev.type === "Piso_Pelvico";
            
            return (
              <div key={ev.id} className="border-t-2 border-gray-800 pt-4 break-inside-avoid">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-base font-bold uppercase">
                    Evaluación Inicial — {isPelvic ? "Piso Pélvico" : "Fisioterapia General"}
                  </h3>
                  <span className="font-bold">{fDate(ev.date)}</span>
                </div>
                
                <div className="grid grid-cols-2 gap-4 text-[12px] leading-relaxed">
                  {Object.entries(d).map(([k, v]) => {
                    if (!v || k === "downton") return null;
                    // Format key for readability
                    const label = k.replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
                    
                    if (typeof v === "string" && v.length > 100) {
                      return (
                        <div key={k} className="col-span-2">
                          <span className="font-bold">{label}:</span>
                          <p className="mt-1 text-justify whitespace-pre-wrap">{v}</p>
                        </div>
                      );
                    }
                    return (
                      <div key={k}>
                        <span className="font-bold">{label}:</span> <span className="whitespace-pre-wrap">{String(v)}</span>
                      </div>
                    );
                  })}
                </div>

                {ev.patient_signature && (
                  <div className="mt-6 pt-4">
                    <span className="font-bold text-xs block mb-1">Firma Digital del Paciente / Profesional:</span>
                    <img src={ev.patient_signature} alt="Firma" className="max-h-20 object-contain mix-blend-multiply" />
                  </div>
                )}
                
                <div className="mt-4 text-right text-[10px] text-gray-500 font-mono">
                  {ev.signed_at ? `Documento bloqueado y firmado electrónicamente el ${fDateTime(ev.signed_at)}` : "Documento en estado de borrador (No firmado)"}
                </div>
              </div>
            );
          } else {
            const enc = item as Encounter;
            return (
              <div key={enc.id} className="border-t-2 border-gray-300 pt-4 break-inside-avoid">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-base font-bold uppercase text-gray-700">
                    Evolución Clínica
                  </h3>
                  <span className="font-bold">{fDate(enc.date)}</span>
                </div>
                
                <div className="text-[12px] leading-relaxed space-y-2">
                  <div><span className="font-bold">Dolor (Escala EVA):</span> {enc.eva_pain_score} / 10</div>
                  {enc.quick_observations?.length > 0 && (
                    <div><span className="font-bold">Observaciones:</span> {enc.quick_observations.join(", ")}</div>
                  )}
                  <div>
                    <span className="font-bold block mb-1">Nota de evolución:</span>
                    <p className="text-justify whitespace-pre-wrap">{enc.free_note}</p>
                  </div>
                </div>

                {/* Encounters typically don't have signatures yet in this schema, but if they did we'd render them */}
                
                <div className="mt-4 text-right text-[10px] text-gray-500 font-mono">
                  {enc.signed_at ? `Documento firmado electrónicamente el ${fDateTime(enc.signed_at)}` : "Borrador (No firmado)"}
                </div>
              </div>
            );
          }
        })}
      </div>
      
      {/* FOOTER */}
      <div className="mt-12 pt-4 border-t border-gray-300 text-center text-[10px] text-gray-500 font-mono">
        FisioGestión - Documento generado el {fDateTime(new Date().toISOString())}
        <br />Este documento es copia fiel del expediente clínico electrónico.
      </div>
    </div>
  );
}
