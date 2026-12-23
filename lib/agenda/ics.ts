import type { CitaCalendario, EstadoCita } from "../datos/tipos";

// Calendario iCalendar (RFC 5545) de solo lectura con las citas del corredor, para suscribirse
// desde el calendario del teléfono (iPhone, Google Calendar, Outlook).

function escapar(texto: string): string {
  return texto
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

function fechaUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Líneas de máximo 75 octetos; las continuaciones empiezan con un espacio.
function plegar(linea: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(linea).length <= 75) return linea;
  const partes: string[] = [];
  let actual = "";
  for (const ch of linea) {
    const limite = partes.length === 0 ? 75 : 74;
    if (bytes.encode(actual + ch).length > limite) {
      partes.push(actual);
      actual = ch;
    } else {
      actual += ch;
    }
  }
  partes.push(actual);
  return partes.join("\r\n ");
}

/** Cómo sale cada visita. Unos calendarios esconden las canceladas y otros las dejan con el mismo título: por eso el título lo dice. */
const COMO_SALE: Record<EstadoCita, { status: string; titulo: string }> = {
  agendada: { status: "TENTATIVE", titulo: "Visita" },
  confirmada: { status: "CONFIRMED", titulo: "Visita" },
  realizada: { status: "CONFIRMED", titulo: "Visita" },
  no_asistio: { status: "CANCELLED", titulo: "No llegó" },
  cancelada: { status: "CANCELLED", titulo: "Visita cancelada" },
};

export function calendarioIcs(nombre: string, citas: CitaCalendario[], ahora = new Date()): string {
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Asistente corredores//Agenda//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapar(`Visitas · ${nombre}`)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
  ];
  for (const c of citas) {
    const cliente = c.cliente_nombre ?? c.cliente_telefono;
    const { status, titulo } = COMO_SALE[c.estado];
    const resumen = `${titulo}: ${cliente}${c.propiedad_titulo ? ` · ${c.propiedad_titulo}` : ""}`;
    const descripcion = [
      `Cliente: ${cliente}`,
      `Teléfono: ${c.cliente_telefono}`,
      c.propiedad_titulo ? `Propiedad: ${c.propiedad_titulo}${c.propiedad_codigo ? ` (${c.propiedad_codigo})` : ""}` : null,
      c.notas ? `Notas: ${c.notas}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    lineas.push(
      "BEGIN:VEVENT",
      `UID:${c.id}@asistente`,
      `DTSTAMP:${fechaUtc(ahora)}`,
      `LAST-MODIFIED:${fechaUtc(c.updated_at)}`,
      `DTSTART:${fechaUtc(c.inicio)}`,
      `DTEND:${fechaUtc(c.fin)}`,
      `SUMMARY:${escapar(resumen)}`,
      `DESCRIPTION:${escapar(descripcion)}`,
      `STATUS:${status}`,
      "END:VEVENT",
    );
  }
  lineas.push("END:VCALENDAR");
  return lineas.map(plegar).join("\r\n") + "\r\n";
}
