import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { telefonoBonito } from "@/lib/crm/perfil";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { Aviso } from "../../aviso";
import { BotonEnviar } from "../../boton-enviar";
import { Volver } from "../../volver";
import "../agenda-movil.css";
import "./nueva.css";
import { agendarVisita } from "../acciones";

// Agendar una visita a mano: se llega tocando una hora libre del calendario (trae día y hora) o desde la
// ficha del cliente (trae el cliente).

export default async function NuevaVisita({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; hora?: string; cliente?: string; casa?: string; minutos?: string; avisar?: string; confirmar?: string; aviso?: string }>;
}) {
  const { fecha, hora, cliente, casa, minutos, avisar, confirmar, aviso } = await searchParams;
  // Fuera del horario o en un rato apartado, el servidor pregunta antes de agendar: la confirmación vale para ese día y hora.
  const porConfirmar = typeof confirmar === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(confirmar) ? confirmar : null;
  const { supabase, corredor } = await sesionConCorredor();
  const [{ data: clientes }, { data: casas }] = await Promise.all([
    supabase
      .from("contactos")
      .select("id, nombre, telefono")
      .eq("corredor_id", corredor.id)
      .eq("es_corredor", false)
      .not("etapa", "in", "(cerrado,perdido)")
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase.from("propiedades").select("id, titulo, zona").eq("corredor_id", corredor.id).eq("estado", "activa").order("titulo"),
  ]);
  // Duración: chips de 30/45/60/90 min con la de siempre ya marcada (si es otra, se suma a la lista).
  const duracion = Math.min(240, Math.max(15, Number(minutos) || Number(corredor.duracion_visita_min) || 60));
  const opciones = [...new Set([30, 45, 60, 90, duracion])].sort((a, b) => a - b);
  const hoy = fechaIso(fechaLocal(new Date(), corredor.zona_horaria));
  return (
    <>
      <Volver href={`/panel/agenda${fecha ? `?vista=dia&fecha=${fecha}` : ""}`} texto="Agenda" />
      <header className="encabezado">
        <h1>Agendar visita</h1>
      </header>
      <Aviso texto={aviso} />
      <form action={agendarVisita} className="tarjeta pila">
        <input type="hidden" name="envio" value={nuevoEnvio()} />
        <label htmlFor="cliente">Cliente</label>
        <select id="cliente" name="cliente" required defaultValue={cliente ?? ""}>
          <option value="" disabled>
            Elige el cliente
          </option>
          {(clientes ?? []).map((c) => (
            <option key={c.id as string} value={c.id as string}>
              {(c.nombre as string | null) ?? telefonoBonito(c.telefono as string)}
            </option>
          ))}
        </select>
        <label htmlFor="casa">Casa que va a ver</label>
        <select id="casa" name="casa" defaultValue={casa ?? ""}>
          <option value="">Todavía no sé</option>
          {(casas ?? []).map((p) => (
            <option key={p.id as string} value={p.id as string}>
              {p.titulo as string}
              {p.zona ? ` · ${p.zona as string}` : ""}
            </option>
          ))}
        </select>
        <div className="fila campos">
          <div className="pila" style={{ flex: 1 }}>
            <label htmlFor="fecha">Día</label>
            <input id="fecha" name="fecha" type="date" required min={hoy} defaultValue={fecha ?? hoy} />
          </div>
          <div className="pila" style={{ flex: 1 }}>
            <label htmlFor="hora">Hora</label>
            <input id="hora" name="hora" type="time" required step={900} defaultValue={hora ?? "09:00"} />
          </div>
        </div>
        <fieldset className="duracion" data-patty="agenda-duracion">
          <legend>Cuánto dura</legend>
          <div className="duracion-chips">
            {opciones.map((m) => (
              <label key={m} className="duracion-chip">
                <input type="radio" name="minutos" value={m} defaultChecked={m === duracion} required />
                <span>{m} min</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="casilla">
          <input type="checkbox" name="avisar" defaultChecked={avisar !== "0"} /> Avisarle al cliente por WhatsApp
        </label>
        {porConfirmar && <input type="hidden" name="confirmar" value={porConfirmar} />}
        <div className="agendar-barra">
          <BotonEnviar texto={porConfirmar ? "Sí, agendar igual" : "Agendar"} pendiente="Agendando…" className="primario" />
        </div>
      </form>
    </>
  );
}
