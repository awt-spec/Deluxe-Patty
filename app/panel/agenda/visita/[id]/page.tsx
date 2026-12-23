import Link from "next/link";
import { notFound } from "next/navigation";
import { activa as enPie, NOMBRE_ESTADO } from "@/lib/agenda/estado-visita";
import { etiquetaHorario } from "@/lib/agenda/formato";
import { fechaIso, fechaLocal, minutosLocales } from "@/lib/agenda/tiempo";
import { telefonoBonito } from "@/lib/crm/perfil";
import type { EstadoCita } from "@/lib/datos/tipos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { BotonEnviar } from "../../../boton-enviar";
import { PreguntarPatty } from "../../../preguntar-patty";
import { ComoLlegar } from "../../../como-llegar";
import { Formulario, type Confirmacion } from "../../../ui/formulario";
import { Volver } from "../../../volver";
import { cambiarLaVisita, deshacerVisita, moverLaVisita } from "../../acciones";
import { ErrorDeCampo } from "../../error-de-campo";

// Una visita: con quién, qué casa y dónde; confirmarla, moverla de hora, cancelarla o, después,
// anotar si se hizo o si el cliente no llegó. Al cambiarla se le puede avisar al cliente por WhatsApp.

export default async function Visita({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const { data: v } = await supabase
    .from("citas")
    .select("id, inicio, fin, estado, contacto_id, contactos(nombre, telefono), propiedades(id, titulo, zona, canton)")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (!v) notFound();
  const contacto = (Array.isArray(v.contactos) ? v.contactos[0] : v.contactos) as { nombre: string | null; telefono: string } | null;
  const casa = (Array.isArray(v.propiedades) ? v.propiedades[0] : v.propiedades) as { id: string; titulo: string; zona: string | null; canton: string | null } | null;
  const inicio = new Date(v.inicio as string);
  const estado = v.estado as EstadoCita;
  const activa = enPie(estado);
  const paso = inicio.getTime() < Date.now();
  const min = minutosLocales(inicio, zona);
  const hora = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const nombre = contacto?.nombre ?? (contacto ? telefonoBonito(contacto.telefono) : "Cliente");
  const dia = fechaIso(fechaLocal(inicio, zona));

  // Cada botón se apaga mientras trabaja (un doble toque no le escribe dos veces al cliente) y el servidor no confirma
  // ni avisa de nuevo una visita que ya está en ese estado (lib/panel/visitas.ts).
  const boton = (estado: EstadoCita, texto: string, clase = "", pendiente = "Un momento…", confirmar?: Confirmacion) => (
    <Formulario accion={cambiarLaVisita} alDeshacer={deshacerVisita} confirmar={confirmar}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="estado" value={estado} />
      {(estado === "confirmada" || estado === "cancelada") && <input type="hidden" name="avisar" value="1" />}
      <BotonEnviar texto={texto} pendiente={pendiente} className={clase} />
    </Formulario>
  );

  return (
    <>
      <Volver href={`/panel/agenda?vista=dia&fecha=${dia}`} texto="Agenda" />
      <header className="encabezado">
        <div>
          <h1>Visita con {nombre}</h1>
          <p className="suave">{etiquetaHorario(inicio, zona)}</p>
        </div>
        <span className={`insignia${estado === "confirmada" ? " dorada" : ""}`}>{NOMBRE_ESTADO[estado]}</span>
      </header>
      <div className="preguntas-patty">
        <PreguntarPatty nombre={corredor.nombre_asistente ?? "Patty"} pregunta="Prepárame para esta visita" />
      </div>

      <section className="tarjeta pila">
        {casa ? (
          <p>
            <strong>
              <Link href={`/panel/propiedades/${casa.id}`}>{casa.titulo}</Link>
            </strong>
            {casa.zona && <span className="suave"> · {casa.zona}</span>}
            {casa.canton && casa.canton !== casa.zona && <span className="suave"> · {casa.canton}</span>}
          </p>
        ) : (
          <p className="suave">Todavía no se sabe qué casa va a ver.</p>
        )}
        <div className="botones">
          <Link href={`/panel/clientes/${v.contacto_id as string}`} className="boton">
            Ver el cliente
          </Link>
        </div>
        {casa && (
          <>
            <p className="suave">Cómo llegar:</p>
            <ComoLlegar casa={casa} />
          </>
        )}
      </section>

      {activa && !paso && (
        <>
          <div className="botones visita-botones">
            {estado === "agendada" && boton("confirmada", "Confirmar y avisarle", "primario", "Confirmando…")}
            {/* Le escribe al cliente: se pregunta antes, con un segundo toque a propósito. */}
            {boton("cancelada", "Cancelar y avisarle", "peligro", "Cancelando…", {
              titulo: `¿Cancelar la visita con ${nombre}?`,
              texto: "Le aviso por WhatsApp que queda cancelada.",
              boton: "Sí, cancelar y avisarle",
              tono: "peligro",
            })}
          </div>
          <h2>Moverla a otra hora</h2>
          <Formulario accion={moverLaVisita} alDeshacer={deshacerVisita} className="tarjeta pila">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="envio" value={nuevoEnvio()} />
            <div className="fila campos">
              <div className="pila" style={{ flex: 1 }}>
                <label htmlFor="fecha">Día</label>
                <input id="fecha" name="fecha" type="date" required defaultValue={dia} />
              </div>
              <div className="pila" style={{ flex: 1 }}>
                <label htmlFor="hora">Hora</label>
                <input id="hora" name="hora" type="time" required step={900} defaultValue={hora} />
              </div>
            </div>
            <ErrorDeCampo de={["fecha", "hora"]} />
            <label className="casilla">
              <input type="checkbox" name="avisar" defaultChecked /> Avisarle al cliente por WhatsApp
            </label>
            <BotonEnviar texto="Mover la visita" pendiente="Moviendo…" className="primario" />
          </Formulario>
        </>
      )}
      {activa && paso && (
        <>
          <h2>¿Cómo salió?</h2>
          <div className="botones visita-botones">
            {boton("realizada", "Se hizo", "primario", "Guardando…")}
            {boton("no_asistio", "No llegó")}
          </div>
        </>
      )}
    </>
  );
}
