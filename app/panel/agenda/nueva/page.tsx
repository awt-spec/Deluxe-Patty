import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { telefonoBonito } from "@/lib/crm/perfil";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { BotonEnviar } from "../../boton-enviar";
import { Formulario } from "../../ui/formulario";
import { Volver } from "../../volver";
import "../agenda-movil.css";
import "./nueva.css";
import { agendarVisita, deshacerVisita } from "../acciones";
import { ErrorDeCampo } from "../error-de-campo";

// Agendar una visita a mano: se llega tocando una hora libre del calendario (trae día y hora) o desde la
// ficha del cliente (trae el cliente).

export default async function NuevaVisita({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; hora?: string; cliente?: string; casa?: string; minutos?: string }>;
}) {
  const { fecha, hora, cliente, casa, minutos } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const deLaLista = () => supabase.from("contactos").select("id, nombre, telefono").eq("corredor_id", corredor.id).eq("es_corredor", false);
  const [{ data: recientes }, { data: pedido }, { data: casas }] = await Promise.all([
    deLaLista().order("updated_at", { ascending: false }).limit(300),
    cliente && /^[0-9a-f-]{36}$/.test(cliente) ? deLaLista().eq("id", cliente).maybeSingle() : { data: null },
    supabase.from("propiedades").select("id, titulo, zona").eq("corredor_id", corredor.id).eq("estado", "activa").order("titulo"),
  ]);
  // El que trae el enlace sale siempre, sea de la etapa que sea: si faltaba en la lista, quedaba elegido otro cliente.
  const clientes = pedido ? [pedido, ...(recientes ?? []).filter((c) => c.id !== pedido.id)] : (recientes ?? []);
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
      <Formulario accion={agendarVisita} alDeshacer={deshacerVisita} className="tarjeta pila">
        <input type="hidden" name="envio" value={nuevoEnvio()} />
        <label htmlFor="cliente">Cliente</label>
        <select id="cliente" name="contacto" required defaultValue={(pedido?.id as string | undefined) ?? ""}>
          <option value="" disabled>
            Elige el cliente
          </option>
          {clientes.map((c) => (
            <option key={c.id as string} value={c.id as string}>
              {(c.nombre as string | null) ?? telefonoBonito(c.telefono as string)}
            </option>
          ))}
        </select>
        <ErrorDeCampo de={["contacto"]} />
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
        <ErrorDeCampo de={["casa"]} />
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
        <ErrorDeCampo de={["fecha", "hora"]} />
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
        <ErrorDeCampo de={["minutos"]} />
        <label className="casilla">
          <input type="checkbox" name="avisar" defaultChecked /> Avisarle al cliente por WhatsApp
        </label>
        <div className="agendar-barra">
          <BotonEnviar texto="Agendar" pendiente="Agendando…" className="primario" />
        </div>
      </Formulario>
    </>
  );
}
