export const BUSINESS_PHONE = "3023219066";

export type TplKey = "bienvenida" | "recordatorio" | "recibo" | "resumen" | "alta";

const firma = `\n\nFt. Camila Suárez – Fisioterapeuta\nWhatsApp: ${BUSINESS_PHONE}`;

export const DEFAULT_TEMPLATES: Record<TplKey, { name: string; body: string }> = {
  bienvenida: {
    name: "Bienvenida y confirmación de cita",
    body: `¡Hola {nombre}! Bienvenido(a). Tu cita de fisioterapia ({modalidad}) quedó agendada para el {fecha} a las {hora}. Por favor confírmame tu asistencia respondiendo este mensaje.${firma}`,
  },
  recordatorio: {
    name: "Recordatorio de cita",
    body: `¡Hola {nombre}! Te recuerdo tu cita de fisioterapia el {fecha} a las {hora} ({modalidad}). Si necesitas reprogramar, avísame con anticipación.${firma}`,
  },
  recibo: {
    name: "Recibo de pago",
    body: `¡Hola {nombre}! Confirmo que recibí tu pago por {valor} ({metodo}) el {fecha}. Saldo pendiente del plan: {saldo}. ¡Gracias!${firma}`,
  },
  resumen: {
    name: "Resumen de sesión / Avance del plan",
    body: `¡Hola {nombre}! Hoy realizaste la sesión {sesion_actual} de {total_sesiones} de tu plan. Te quedan {sesiones_faltantes} sesiones pendientes. Próxima cita: {fecha_proxima_cita} a las {hora}. Balance del plan: {estado_pago}. Dudas a mi WhatsApp: ${BUSINESS_PHONE}.`,
  },
  alta: {
    name: "Alta / Plan completado",
    body: `¡Hola {nombre}! ¡Felicitaciones! Completaste las {total_sesiones} sesiones de tu plan. Fue un gusto acompañarte en tu recuperación. Balance del plan: {estado_pago}. Recuerda continuar con tus ejercicios en casa.${firma}`,
  },
};

export function render(body: string, vars: Record<string, string | number>) {
  return body.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

export function waLink(phone: string, text: string) {
  let d = phone.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("57")) d = d.slice(2);
  return `https://wa.me/57${d}?text=${encodeURIComponent(text)}`;
}

/** Discharge template fires automatically when the current session is the last one. */
export function postSessionTemplate(current: number, total: number): TplKey {
  return total > 0 && current >= total ? "alta" : "resumen";
}

const STORE = "fg_plantillas";
export function getTemplates(): Record<TplKey, { name: string; body: string }> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "{}");
    return { ...DEFAULT_TEMPLATES, ...saved };
  } catch {
    return DEFAULT_TEMPLATES;
  }
}
export function saveTemplates(t: Record<TplKey, { name: string; body: string }>) {
  localStorage.setItem(STORE, JSON.stringify(t));
}
