import { fechaIso, fechaLocal, sumarDias } from "@/lib/agenda/tiempo";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { leerMiDia } from "@/lib/panel/agenda-datos";
import { enlaceAgenda, tiraDeDias, tituloDeDia } from "@/lib/panel/agenda-vista";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Columna, Rejilla } from "../../ui/piezas";
import { PreguntaBloqueo } from "../pregunta-bloqueo";
import { Elegida } from "./elegida";
import { PorAnotar, RatosLibres, TiempoApartado } from "./lados";
import { asistenteDe, SinHorario, type PropsVista } from "./piezas";
import { enOrden, Ruta } from "./ruta";

const DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** El día: la ruta a la izquierda y, a la derecha, la visita elegida para prepararla o lo que falta por hacer. */
export async function VistaMiDia(props: PropsVista) {
  const { supabase, corredor, pedido, ahora, hoy } = props;
  const zona = corredor.zona_horaria;
  const [dia, google] = await Promise.all([
    leerMiDia(supabase, corredor, pedido.fecha, ahora),
    supabase.from("google_conexiones").select("corredor_id").eq("corredor_id", corredor.id).maybeSingle(),
  ]);
  if (google.error) throw new ErrorDatos("agenda (Google)", google.error.code, "");
  const visitas = enOrden(dia.ruta);
  const elegida = visitas.find((d) => d.visita.id === pedido.visita)?.visita;
  const manana = sumarDias(fechaLocal(ahora, zona), 1);
  const desde = pedido.fecha < hoy ? hoy : pedido.fecha;
  // Es sobre mañana: viendo otra semana solo estorba.
  const preguntar = pedido.fecha === hoy || pedido.fecha === fechaIso(manana);
  // Un día sin visitas es para llenarlo: sus ratos libres van en el lugar de la ruta. Sin horario no hay ratos que decir: basta el aviso de arriba.
  const libres = pedido.fecha >= hoy && dia.horarios.length > 0 && <RatosLibres corredor={corredor} ruta={dia.ruta} horarios={dia.horarios} hoy={hoy} conGoogle={!!google.data} />;
  return (
    <>
      <nav className="u-agenda-tira" aria-label="Días de esta semana">
        {tiraDeDias(dia.semana, hoy).map((d) => (
          <EnlaceRapido
            key={d.fecha}
            href={enlaceAgenda({ vista: "dia", fecha: d.fecha })}
            scroll={false}
            className="u-agenda-tira-dia"
            data-hoy={d.esHoy ? "si" : undefined}
            data-paso={d.fecha < hoy ? "si" : undefined}
            aria-current={d.fecha === pedido.fecha ? "date" : undefined}
          >
            <span className="u-oculto">
              {tituloDeDia(d.fecha, hoy, zona)}: {d.visitas === 0 ? "sin visitas" : d.visitas === 1 ? "1 visita" : `${d.visitas} visitas`}
            </span>
            <span className="u-agenda-tira-corto" aria-hidden>
              {d.corto}
            </span>
            <span className="u-agenda-tira-numero" aria-hidden>
              {d.numero}
            </span>
            <span className="u-agenda-tira-cuantas" data-cero={d.visitas ? undefined : "si"} aria-hidden>
              {d.visitas || "–"}
              {d.visitas > 0 && <span className="u-solo-pc">{d.visitas === 1 ? " visita" : " visitas"}</span>}
            </span>
          </EnlaceRapido>
        ))}
      </nav>
      {!dia.horarios.length && <SinHorario asistente={asistenteDe(corredor)} />}
      <Rejilla columnas="ancha" className="u-agenda-dia">
        <Columna>
          <Ruta {...props} dia={dia} />
          {!visitas.length && libres}
        </Columna>
        <Columna className="u-agenda-lado">
          {elegida && (
            <div className="u-agenda-pegada u-solo-pc">
              <Elegida supabase={supabase} corredor={corredor} v={elegida} fecha={pedido.fecha} ahora={ahora} />
            </div>
          )}
          <div className={elegida ? "u-agenda-lados u-solo-tel" : "u-agenda-lados"}>
            {/* Las del día que se ve ya traen su botón en la ruta. */}
            <PorAnotar visitas={dia.porAnotar.filter((v) => !visitas.some((d) => d.visita.id === v.id))} zona={zona} />
            {visitas.length > 0 && libres}
            <TiempoApartado apartado={dia.apartado} zona={zona} fecha={desde} />
            {preguntar && (
              <div className="u-tarjeta u-agenda-pregunta">
                <PreguntaBloqueo nombre={asistenteDe(corredor)} fecha={fechaIso(manana)} dia={`mañana ${DIA[manana.diaSemana]} ${manana.dia}`} hoy={hoy} />
              </div>
            )}
          </div>
        </Columna>
      </Rejilla>
    </>
  );
}
