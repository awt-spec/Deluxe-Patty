import { Volver } from "../../volver";
import { rangoBloqueo } from "@/lib/agenda/formato";
import {
  DIAS_SEMANA,
  TURNOS,
  esHorarioSencillo,
  turnosDelDia,
} from "@/lib/panel/formularios";
import { ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import "../agenda-movil.css";
import { BotonEnviar } from "../../boton-enviar";
import { CampoLista, CampoTexto } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import {
  bloquearDesdeAgenda,
  quitarBloqueoAgenda,
  restaurarBloqueo,
} from "../acciones";
import { ErrorDeCampo } from "../error-de-campo";
import {
  agregarFranja,
  guardarReglasVisitas,
  guardarTurnos,
  quitarFranja,
  restaurarHorario,
} from "./acciones";

type Franja = {
  id: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
};
type Bloqueo = {
  id: string;
  inicio: string;
  fin: string;
  motivo: string | null;
};

const rango = (b: Bloqueo, zona: string) => rangoBloqueo(b, zona);

// Lunes primero, como se lee una semana de trabajo.
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

export default async function Horario() {
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const [{ data: franjas }, { data: bloqueos }] = await Promise.all([
    supabase
      .from("horarios_visitas")
      .select("id, dia_semana, hora_inicio, hora_fin")
      .eq("corredor_id", corredor.id)
      .order("hora_inicio"),
    supabase
      .from("bloqueos_agenda")
      .select("id, inicio, fin, motivo")
      .eq("corredor_id", corredor.id)
      .gt("fin", new Date().toISOString())
      .order("inicio"),
  ]);
  const lista = (franjas ?? []) as Franja[];
  const porDia = (d: number) => lista.filter((f) => f.dia_semana === d);
  const sencillo = esHorarioSencillo(lista);

  return (
    <>
      <Volver href="/panel/agenda" texto="Agenda" />
      <header className="encabezado">
        <h1>Mi horario</h1>
      </header>

      <Formulario accion={guardarTurnos} alDeshacer={restaurarHorario} className="pila tarjeta">
        <h2 style={{ marginTop: 0 }}>¿Qué días enseñas casas?</h2>
        <p className="suave">
          Toca para marcar. La asistente solo ofrece visitas en lo marcado.
        </p>
        {!sencillo && (
          <p className="aviso">
            Tienes horas especiales (abajo, en “Horas exactas”). Si guardas
            aquí, se cambian por mañana y tarde.
          </p>
        )}
        {ORDEN.map((d) => {
          const t = turnosDelDia(lista, d);
          return (
            <div key={d} className="dia-turnos">
              <strong>{DIAS_SEMANA[d]}</strong>
              <label className="chip">
                <input
                  key={String(t.manana)}
                  type="checkbox"
                  name={`m${d}`}
                  defaultChecked={t.manana}
                />
                {TURNOS.manana.nombre}
                <small className="turno-horas solo-telefono"> 8–12</small>
              </label>
              <label className="chip">
                <input
                  key={String(t.tarde)}
                  type="checkbox"
                  name={`t${d}`}
                  defaultChecked={t.tarde}
                />
                {TURNOS.tarde.nombre}
                <small className="turno-horas solo-telefono"> 1–5</small>
              </label>
            </div>
          );
        })}
        <p className="suave">Mañana es de 8 a 12 y tarde de 1 a 5.</p>
        <BotonEnviar texto="Guardar mi horario" pendiente="Guardando…" className="primario grande" />
      </Formulario>

      <Formulario accion={bloquearDesdeAgenda} alDeshacer={quitarBloqueoAgenda} limpiar className="pila tarjeta">
        <h2 style={{ marginTop: 0 }}>¿Un día no puedes?</h2>
        <label htmlFor="dia_libre">Ese día no se agendan visitas</label>
        <input id="dia_libre" name="fecha" type="date" required />
        <ErrorDeCampo de={["fecha"]} />
        <input type="hidden" name="rato" value="todo" />
        <input type="hidden" name="motivo" value="No disponible" />
        <BotonEnviar texto="No puedo ese día" pendiente="Un momento…" className="grande" />
      </Formulario>
      {((bloqueos ?? []) as Bloqueo[]).length > 0 && (
        <h3>Días que no puedes</h3>
      )}
      {((bloqueos ?? []) as Bloqueo[]).map((b) => (
        <Formulario key={b.id} accion={quitarBloqueoAgenda} alDeshacer={restaurarBloqueo} className="tarjeta fila">
          <div>
            <strong>{rango(b, zona)}</strong>
            {b.motivo && b.motivo !== "No disponible" && (
              <p className="suave">{b.motivo}</p>
            )}
          </div>
          <input type="hidden" name="id" value={b.id} />
          <BotonEnviar texto="Sí puedo" pendiente="Un momento…" className="chico" />
        </Formulario>
      ))}

      <details style={{ marginTop: 20 }}>
        <summary>Horas exactas</summary>
        <section className="tarjeta">
          {ORDEN.map((d) => (
            <div key={d} className="franja">
              <strong style={{ width: 92 }}>{DIAS_SEMANA[d]}</strong>
              <div className="pila" style={{ flex: 1, gap: 4 }}>
                {porDia(d).length === 0 && (
                  <span className="suave">Sin visitas</span>
                )}
                {porDia(d).map((f) => (
                  <Formulario key={f.id} accion={quitarFranja} alDeshacer={agregarFranja} className="fila">
                    <span>
                      {f.hora_inicio.slice(0, 5)} a {f.hora_fin.slice(0, 5)}
                    </span>
                    <input type="hidden" name="id" value={f.id} />
                    <BotonEnviar
                      texto="Quitar"
                      pendiente="Un momento…"
                      className="chico peligro"
                      ariaLabel={`Quitar ${DIAS_SEMANA[d]} ${f.hora_inicio.slice(0, 5)}`}
                    />
                  </Formulario>
                ))}
              </div>
            </div>
          ))}
        </section>

        <Formulario accion={agregarFranja} alDeshacer={quitarFranja} className="pila tarjeta">
          <h2 style={{ marginTop: 0 }}>Agregar franja</h2>
          <CampoLista
            nombre="dia"
            etiqueta="Día"
            valor="1"
            opciones={ORDEN.map((d) => ({ valor: String(d), nombre: DIAS_SEMANA[d] }))}
          />
          <div className="u-campos" data-columnas="2">
            <CampoTexto nombre="desde" etiqueta="Desde" tipo="time" valor="09:00" obligatorio />
            <CampoTexto nombre="hasta" etiqueta="Hasta" tipo="time" valor="12:00" obligatorio />
          </div>
          <BotonEnviar texto="Agregar" pendiente="Guardando…" className="primario" />
        </Formulario>
      </details>

      <details>
        <summary>Apartar varios días o unas horas</summary>
        <Formulario accion={bloquearDesdeAgenda} alDeshacer={quitarBloqueoAgenda} limpiar className="pila tarjeta">
          <h3>Apartar fechas</h3>
          <div className="u-campos" data-columnas="2">
            <CampoTexto nombre="fecha" etiqueta="Desde el" tipo="date" />
            <CampoTexto nombre="fecha_hasta" etiqueta="Hasta el" tipo="date" opcional />
            <CampoLista
              nombre="rato"
              etiqueta="¿Qué parte del día?"
              vacia="Elige"
              opciones={[
                { valor: "todo", nombre: "Todo el día" },
                { valor: "horas", nombre: "Solo unas horas" },
              ]}
            />
          </div>
          <details>
            <summary>Solo unas horas</summary>
            <div className="u-campos" data-columnas="2">
              <CampoTexto nombre="hora_desde" etiqueta="Desde las" tipo="time" />
              <CampoTexto nombre="hora_hasta" etiqueta="Hasta las" tipo="time" />
            </div>
          </details>
          <CampoTexto nombre="motivo" etiqueta="Motivo (solo lo ves tú)" marcador="Vacaciones" maximo={120} opcional />
          <BotonEnviar texto="Apartar" pendiente="Un momento…" className="primario" />
        </Formulario>
      </details>

      <details>
        <summary>Visitas y traslados</summary>
        <Formulario accion={guardarReglasVisitas} alDeshacer={guardarReglasVisitas} className="pila tarjeta">
          <CampoTexto
            nombre="zona_base"
            etiqueta="¿De dónde sales cada día?"
            valor={corredor.zona_base ?? ""}
            marcador="Lindora"
            opciones={ZONAS_CONOCIDAS}
            ayuda="Con esto la asistente calcula cuánto tardas en llegar a cada casa y junta las visitas de una misma zona el mismo día."
          />
          <div className="u-campos" data-columnas="2">
            <CampoTexto nombre="duracion" etiqueta="Duración de la visita" valor={String(corredor.duracion_visita_min)} modo="numeric" despues="min" />
            <CampoTexto nombre="margen" etiqueta="Tiempo entre visitas" valor={String(corredor.margen_visitas_min)} modo="numeric" despues="min" />
            <CampoTexto nombre="anticipacion" etiqueta="Aviso mínimo" valor={String(corredor.anticipacion_min_horas)} modo="numeric" despues="horas" />
            <CampoTexto nombre="horizonte" etiqueta="Ofrecer hasta" valor={String(corredor.horizonte_agenda_dias)} modo="numeric" despues="días" />
          </div>
          <BotonEnviar texto="Guardar" pendiente="Guardando…" />
        </Formulario>
      </details>
    </>
  );
}
