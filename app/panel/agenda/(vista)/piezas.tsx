import type { SupabaseClient } from "@supabase/supabase-js";
import { activa, faltaConfirmar } from "@/lib/agenda/estado-visita";
import { zonaDeCasa } from "@/lib/agenda/ruta";
import type { Corredor } from "@/lib/datos/tipos";
import type { VisitaAgenda } from "@/lib/panel/agenda-datos";
import { comoMoverse, enlaceMover, estadoDeVisita, nombreDe, type Pedido } from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { hora } from "@/lib/panel/formato-panel";
import { avisarleDe } from "@/lib/panel/visita-reglas";
import { IconoAlerta, IconoAtras, IconoFlecha } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, Chip } from "../../ui/piezas";
import type { OpcionesDeVisita } from "./acciones-visita";

// Lo que comparten las cuatro vistas de la agenda.

export interface PropsVista {
  supabase: SupabaseClient;
  corredor: Corredor;
  pedido: Pedido;
  ahora: Date;
  /** AAAA-MM-DD en la zona del corredor. */
  hoy: string;
}

export const asistenteDe = (corredor: Corredor) => corredor.nombre_asistente ?? "Patty";

/** Hoy y las flechas de antes y después, siempre en el mismo lugar. En el teléfono dice además qué se está viendo. */
export function Moverse({ titulo, antes, despues, hoy }: ReturnType<typeof comoMoverse>) {
  if (!antes || !despues) return null;
  return (
    <div className="u-agenda-moverse">
      <h2 className="u-agenda-cual u-solo-tel">{titulo}</h2>
      {hoy && (
        <EnlaceRapido href={hoy} className="u-boton" data-tamano="chico" scroll={false}>
          Hoy
        </EnlaceRapido>
      )}
      <EnlaceRapido href={antes.href} className="u-boton-icono" aria-label={antes.nombre} scroll={false}>
        <IconoAtras tamano={18} />
      </EnlaceRapido>
      <EnlaceRapido href={despues.href} className="u-boton-icono" aria-label={despues.nombre} scroll={false}>
        <IconoFlecha tamano={20} />
      </EnlaceRapido>
    </div>
  );
}

export function ChipVisita({ v, ahora }: { v: VisitaAgenda; ahora: Date }) {
  const { tono, texto } = estadoDeVisita(v, ahora);
  return (
    <Chip tono={tono} punto>
      {texto}
    </Chip>
  );
}

/** "Curridabat · Casa moderna cerca de Plaza del Sol" */
export const dondeEs = (v: VisitaAgenda) => (v.casa ? [zonaDeCasa(v.casa), v.casa.titulo].filter(Boolean).join(" · ") : "Sin casa anotada");

/** Una visita en un renglón, para la lista de un día (Semana en el teléfono y Mes). Toda la fila la abre; el título de la casa no cabe: va la zona. */
export function RenglonVisita({ v, ahora, zona }: { v: VisitaAgenda; ahora: Date; zona: string }) {
  const { tono, texto } = estadoDeVisita(v, ahora);
  return (
    <li className="u-lista-item">
      <EnlaceRapido href={`/panel/agenda/visita/${v.id}`} className="u-fila u-agenda-renglon" data-tono={tono}>
        <span className="u-fila-hora">{hora(v.inicio, zona)}</span>
        <span className="u-fila-texto">
          <span className="u-fila-titulo">{nombreDe(v.cliente)}</span>
          <span className="u-fila-detalle">
            <span className="u-agenda-estado">{texto}</span> · {(v.casa && zonaDeCasa(v.casa)) ?? dondeEs(v)}
          </span>
        </span>
        <IconoFlecha tamano={16} />
      </EnlaceRapido>
    </li>
  );
}

/** Sin ningún día marcado la asistente no ofrece visitas, y nada lo diría. */
export function SinHorario({ asistente }: { asistente: string }) {
  return (
    <div className="u-nota u-agenda-aviso" data-tono="ambar">
      <IconoAlerta tamano={18} />
      <span className="u-nota-texto">No tienes días marcados: {asistente} no ofrece visitas.</span>
      <BotonEnlace href="/panel/agenda/horario" chico>
        Marcar mis horas
      </BotonEnlace>
    </div>
  );
}

/** Lo que admite una visita a esta hora, para su menú. */
export function opcionesDe(v: VisitaAgenda, corredor: Corredor, ahora: Date): OpcionesDeVisita {
  const porVenir = activa(v.estado) && Date.parse(v.inicio) > ahora.getTime();
  return {
    id: v.id,
    nombre: nombreDe(v.cliente),
    confirmar: faltaConfirmar(v, ahora) ? avisarleDe("confirmar", v, corredor, ahora) : null,
    cancelar: porVenir ? avisarleDe("cancelar", v, corredor, ahora) : null,
    anotar: porVenir ? null : porAnotar({ ...v, cliente: { id: v.cliente.id, nombre: nombreDe(v.cliente) } }, corredor.zona_horaria),
    yaTiene: !activa(v.estado),
    cliente: v.cliente.id,
    casa: v.casa?.id ?? null,
    chat: v.chat,
    mover: enlaceMover(v.id),
  };
}

const COLORES = [
  { tono: "verde", nombre: "Confirmada" },
  { tono: "ambar", nombre: "Por confirmar" },
  { tono: "morado", nombre: "Falta anotar" },
  { tono: "rojo", nombre: "No llegó" },
  { tono: "gris", nombre: "Se hizo o se canceló" },
];

/** Donde no cabe escribir el estado de cada visita (un bloque corto, un punto del mes) queda solo su color. */
export function Leyenda() {
  return (
    <ul className="u-agenda-leyenda" aria-label="Qué dice cada color">
      {COLORES.map((c) => (
        <li key={c.tono} data-tono={c.tono}>
          {c.nombre}
        </li>
      ))}
    </ul>
  );
}
