"use client";

import { Fragment, use, useState } from "react";
import { duracionTexto } from "@/lib/agenda/formato";
import { reglasComoCampos } from "@/lib/agenda/leer-horario";
import { ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { Corredor } from "@/lib/datos/tipos";
import { ejemploDeAnticipacion, ejemploDeCamino, ejemploDeDuracion, ejemploDeHorizonte, ejemploDeMargen } from "@/lib/panel/horario-reglas";
import { CampoLista } from "../../ui/campos";
import { CampoElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { ContextoFormulario } from "../../ui/formulario-contexto";
import { guardarReglasVisitas } from "./acciones";

// Cómo agenda la asistente: cinco datos, cada uno con un ejemplo que cambia al elegir otro valor. Así se entiende qué hace antes de guardar.

const enHoras = (h: number) => (h === 0 ? "No hace falta" : h % 24 === 0 ? `${h / 24} ${h === 24 ? "día" : "días"} antes` : `${h} ${h === 1 ? "hora" : "horas"} antes`);
const enDias = (d: number) => (d % 7 === 0 && d < 29 ? `${d / 7} ${d === 7 ? "semana" : "semanas"} adelante` : `${d} días adelante`);
/** Las opciones de siempre más la que ya tenga, en orden. */
const opciones = (valores: number[], ahora: string, nombre: (n: number) => string) => [...new Set([...valores, Number(ahora)])].sort((a, b) => a - b).map((n) => ({ valor: String(n), nombre: nombre(n) }));

export function Reglas({ corredor, zonas, ahora }: { corredor: Pick<Corredor, "zona_base" | "duracion_visita_min" | "margen_visitas_min" | "anticipacion_min_horas" | "horizonte_agenda_dias" | "zona_horaria">; /** Las de sus casas. */ zonas: string[]; /** ISO: el mismo instante en el servidor y en el navegador. */ ahora: string }) {
  const guardado = reglasComoCampos(corredor);
  const [{ visto, puesto, vez }, setEstado] = useState({ visto: guardado, puesto: guardado, vez: 0 });
  // Se guardó o se deshizo: los ejemplos vuelven a hablar de lo guardado. Lo que se tocó mientras tanto se queda.
  const nuevos = Object.entries(guardado).filter(([k, v]) => visto[k] !== v);
  if (nuevos.length) setEstado({ visto: guardado, puesto: { ...puesto, ...Object.fromEntries(nuevos) }, vez });
  const poner = (campo: string) => (valor: string) => setEstado((e) => ({ ...e, puesto: { ...e.puesto, [campo]: valor } }));
  // Si se deshace antes de que la página alcance a traer lo guardado, para ella nada cambió: los campos se ponen de nuevo.
  const deshacer = async (f: FormData) => {
    const r = await guardarReglasVisitas(f);
    if (r.ok) setEstado((e) => ({ visto: e.visto, puesto: e.visto, vez: e.vez + 1 }));
    return r;
  };
  const cambio = Object.keys(guardado).some((k) => puesto[k] !== guardado[k]);
  const [cuando, zona] = [new Date(ahora), corredor.zona_horaria];
  const n = (campo: string) => Number(puesto[campo]);
  const camino = ejemploDeCamino(puesto.zona_base ?? "", zonas);

  return (
    <Formulario accion={guardarReglasVisitas} alDeshacer={deshacer} className="u-horario-reglas" etiqueta="Cómo se agendan tus visitas">
      <Fragment key={vez}>
        <CampoElegir
          nombre="zona_base"
          etiqueta="De dónde sales"
          opciones={ZONAS_CONOCIDAS.map((z) => ({ valor: z, nombre: z }))}
          valor={guardado.zona_base}
          marcador="Escribe tu zona: Lindora, Escazú…"
          sinResultados="No conozco esa zona. Prueba con el cantón."
          alCambiar={poner("zona_base")}
          ayuda={puesto.zona_base ? (camino ?? "Con esto se calcula a qué hora salir a cada visita.") : "Sin esto no se puede decir a qué hora salir a cada visita."}
          dataPatty="horario-zona"
        />
        <CampoLista nombre="duracion" etiqueta="Cuánto dura una visita" valor={guardado.duracion} opciones={opciones([30, 45, 60, 90, 120], guardado.duracion!, duracionTexto)} alCambiar={poner("duracion")} ayuda={ejemploDeDuracion(n("duracion"))} dataPatty="horario-duracion" />
        <CampoLista
          nombre="margen"
          etiqueta="Entre una visita y la siguiente"
          valor={guardado.margen}
          opciones={opciones([0, 15, 30, 45, 60], guardado.margen!, (m) => (m ? duracionTexto(m) : "Nada, una tras otra"))}
          alCambiar={poner("margen")}
          ayuda={ejemploDeMargen(n("margen"))}
          dataPatty="horario-margen"
        />
        <CampoLista
          nombre="anticipacion"
          etiqueta="Con cuánta anticipación"
          valor={guardado.anticipacion}
          opciones={opciones([0, 2, 4, 12, 24, 48], guardado.anticipacion!, enHoras)}
          alCambiar={poner("anticipacion")}
          ayuda={sinPartirHora(ejemploDeAnticipacion(n("anticipacion"), cuando, zona))}
          dataPatty="horario-anticipacion"
        />
        <CampoLista nombre="horizonte" etiqueta="Hasta cuándo ofrece" valor={guardado.horizonte} opciones={opciones([7, 14, 21, 30, 60], guardado.horizonte!, enDias)} alCambiar={poner("horizonte")} ayuda={ejemploDeHorizonte(n("horizonte"), cuando, zona)} dataPatty="horario-hasta" />
      </Fragment>
      <Guardar cambio={cambio} />
    </Formulario>
  );
}

/** Se enciende cuando hay algo que guardar. */
function Guardar({ cambio }: { cambio: boolean }) {
  const { pendiente } = use(ContextoFormulario);
  const apagado = !cambio || pendiente;
  return (
    <div className="u-campos-pie">
      <button type="submit" className="u-boton" data-tipo={cambio ? "primario" : undefined} aria-disabled={apagado} aria-busy={pendiente} onClick={(e) => apagado && e.preventDefault()}>
        {pendiente ? "Guardando…" : "Guardar"}
      </button>
      {cambio && !pendiente && (
        <span className="u-suave" role="status">
          Sin guardar
        </span>
      )}
    </div>
  );
}
