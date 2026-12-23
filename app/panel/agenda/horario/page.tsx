import type { Metadata } from "next";
import { Suspense } from "react";
import { conPunto } from "@/lib/agenda/formato";
import type { Corredor } from "@/lib/datos/tipos";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { horasBuenas } from "@/lib/panel/horas-buenas";
import { leerMiHorario, zonasDeSusCasas } from "@/lib/panel/horario-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { Columna, Nota, Pagina, Rejilla, Tarjeta } from "../../ui/piezas";
import { CabeceraHorario } from "./cabecera";
import { Reglas } from "./reglas";
import { Semana } from "./semana";

// Mi horario, primera parte: qué días y a qué horas enseña casas, y con qué reglas se agendan. Con esto ofrecen visitas la asistente y su
// sitio web, así que al lado sale lo próximo que pueden ofrecer.

export const metadata: Metadata = { title: "Mi horario" };

export default async function Horario() {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const [horario, zonas] = await Promise.all([leerMiHorario(supabase, corredor, ahora), zonasDeSusCasas(supabase, corredor)]);
  const asistente = corredor.nombre_asistente ?? "Patty";
  return (
    <Pagina className="u-horario">
      <CabeceraHorario parte="dias" horario={horario} corredor={corredor} />
      <Rejilla columnas="ancha" className="u-horario-dos">
        <Columna>
          <Tarjeta titulo="Qué días enseñas casas" apoyo={`${asistente} solo ofrece visitas en estas horas.`} className="u-horario-1" sinRelleno={!!horario.franjas}>
            {horario.franjas ? <Semana franjas={horario.franjas} /> : <Nota tono="ambar">No pude leer tu horario. Vuelve a abrir esta pantalla en un momento.</Nota>}
          </Tarjeta>
          <Suspense fallback={<span className="u-hueso u-horario-3" style={{ height: 150 }} />}>
            <LoProximo corredor={corredor} asistente={asistente} ahora={ahora} />
          </Suspense>
        </Columna>
        <Columna>
          <Tarjeta titulo={`Cómo agenda ${asistente}`} apoyo="Vale para las visitas nuevas: las que ya tienes no cambian." className="u-horario-2">
            <Reglas corredor={corredor} zonas={zonas} ahora={ahora.toISOString()} />
          </Tarjeta>
        </Columna>
      </Rejilla>
    </Pagina>
  );
}

/** La prueba de que todo lo de arriba quedó bien puesto: los próximos días con horas libres. */
async function LoProximo({ corredor, asistente, ahora }: { corredor: Corredor; asistente: string; ahora: Date }) {
  const dias = await horasBuenas(corredor, { casa: null, dias: 3, ahora }).catch((e: unknown) => {
    reportarFalla("error_horario_proximo", { corredorId: corredor.id, error: errorSeguro(e) });
    return null;
  });
  return (
    <Tarjeta titulo={`Lo próximo que puede ofrecer ${asistente}`} className="u-horario-3">
      {!dias ? (
        <p className="u-suave">No pude calcularlo ahora. Vuelve a abrir esta pantalla en un momento.</p>
      ) : dias.length ? (
        <>
          <dl className="u-horario-proximo">
            {dias.map((d) => (
              <div key={d.fecha} className="u-horario-proximo-dia">
                <dt>{mayuscula(d.dia)}</dt>
                <dd>
                  {d.horas.map((h) => (
                    <span key={h.hora} className="u-num">
                      {h.texto}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <p className="u-suave">Ya descuenta tus visitas y lo que tienes apartado. Para cada casa cambia según el camino.</p>
        </>
      ) : (
        <p>{conPunto(`Con este horario no queda ninguna hora libre en los próximos ${corredor.horizonte_agenda_dias} días`)}</p>
      )}
    </Tarjeta>
  );
}
