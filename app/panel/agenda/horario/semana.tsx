"use client";

import { Fragment, use, useEffect, useRef, useState } from "react";
import { DIAS_SEMANA, type Franja } from "@/lib/panel/formularios";
import { DE_SIEMPRE, horasUsuales, MAX_RATOS, ratoBreve, ratosDelDia, SEMANA, type Rato } from "@/lib/panel/horario-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAgregar, IconoCerrar } from "../../iconos";
import { CampoFichas, CampoTexto } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { ContextoFormulario } from "../../ui/formulario-contexto";
import { guardarDias, restaurarDias } from "./dias";

// Qué días enseña casas: una línea por día. La llave lo prende con las horas de los demás o lo apaga, y «Cambiar» abre sus horas ahí
// mismo, con la opción de poner las mismas en otros días.

export function Semana({ franjas }: { franjas: Franja[] }) {
  const [abierto, setAbierto] = useState<number | null>(null);
  const usuales = horasUsuales(franjas);
  return (
    <>
      {!franjas.length && (
        <Formulario accion={guardarDias} alDeshacer={restaurarDias} className="u-horario-vacio" etiqueta="Empezar con las horas de siempre">
          <p>Sin ningún día no se le ofrece una visita a nadie. Prende los tuyos o empieza con los de siempre y cambia lo que haga falta.</p>
          <input type="hidden" name="dias" value="1,2,3,4,5" />
          <HorasPuestas ratos={DE_SIEMPRE} />
          <BotonEnviar texto="De lunes a viernes, de 8 a 5" pendiente="Guardando…" tipo="primario" />
        </Formulario>
      )}
      <ul className="u-horario-semana">
        {SEMANA.map((dia) => {
          const ratos = ratosDelDia(franjas, dia);
          const [nombre, abre] = [DIAS_SEMANA[dia]!, ratos.length > 0];
          return (
            <li key={dia} className="u-horario-dia" data-abre={abre ? "si" : undefined}>
              <Formulario accion={guardarDias} alDeshacer={restaurarDias} className="u-horario-dia-fila" etiqueta={nombre} alListo={() => setAbierto(null)}>
                <input type="hidden" name="dias" value={dia} />
                {abre ? <input type="hidden" name="cerrar" value="si" /> : <HorasPuestas ratos={usuales} />}
                <Llave prendida={abre} etiqueta={`Enseñar casas el ${nombre.toLowerCase()}`} />
                <p className="u-horario-dia-texto">
                  <strong>{nombre}</strong>
                  <span className="u-suave">
                    {abre
                      ? ratos.map((r, i) => (
                          <Fragment key={r.desde}>
                            {i > 0 && (i < ratos.length - 1 ? ", " : " y ")}
                            <span className="u-num">{ratoBreve(r)}</span>
                          </Fragment>
                        ))
                      : "Sin visitas"}
                  </span>
                </p>
                <Barra ratos={ratos} />
                {abre && (
                  <button
                    type="button"
                    className="u-boton"
                    data-tipo="liso"
                    data-tamano="chico"
                    aria-expanded={abierto === dia}
                    aria-label={`Cambiar las horas del ${nombre.toLowerCase()}`}
                    onClick={() => setAbierto(abierto === dia ? null : dia)}
                    data-patty={`horario-cambiar-${dia}`}
                  >
                    Cambiar
                  </button>
                )}
              </Formulario>
              {abierto === dia && <Horas key={dia} dia={dia} ratos={ratos} alCerrar={() => setAbierto(null)} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const HorasPuestas = ({ ratos }: { ratos: Rato[] }) =>
  ratos.map((r, i) => (
    <Fragment key={r.desde}>
      <input type="hidden" name={`desde${i}`} value={r.desde} />
      <input type="hidden" name={`hasta${i}`} value={r.hasta} />
    </Fragment>
  ));

/** La llave guarda al tocarla: por eso es el botón que manda su formulario. */
function Llave({ prendida, etiqueta }: { prendida: boolean; etiqueta: string }) {
  const { pendiente } = use(ContextoFormulario);
  return <button type="submit" role="switch" aria-checked={prendida} aria-label={etiqueta} aria-disabled={pendiente} className="u-horario-llave" data-va={pendiente ? "si" : undefined} />;
}

const [DESDE_LAS, HASTA_LAS] = [6, 21];
const lugar = (hora: string) => {
  const [h = 0, m = 0] = hora.split(":").map(Number);
  return Math.min(100, Math.max(0, ((h + m / 60 - DESDE_LAS) / (HASTA_LAS - DESDE_LAS)) * 100));
};

/** El día de 6 a. m. a 9 p. m., para ver la semana de un vistazo. Lo mismo ya está en palabras. */
function Barra({ ratos }: { ratos: Rato[] }) {
  return (
    <span className="u-horario-barra u-solo-pc" aria-hidden>
      {ratos.map((r) => (
        <span key={r.desde} className="u-horario-barra-rato" style={{ left: `${lugar(r.desde)}%`, width: `${lugar(r.hasta) - lugar(r.desde)}%` }} />
      ))}
    </span>
  );
}

const CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const ATAJOS = [
  { nombre: "Mañana y tarde", ratos: DE_SIEMPRE },
  { nombre: "Solo la mañana", ratos: DE_SIEMPRE.slice(0, 1) },
  { nombre: "Solo la tarde", ratos: DE_SIEMPRE.slice(1) },
];

function Horas({ dia, ratos, alCerrar }: { dia: number; ratos: Rato[]; alCerrar: () => void }) {
  // Cada renglón lleva su número para que al quitar uno los demás no pierdan lo escrito.
  const [renglones, setRenglones] = useState(() => ratos.map((r, n) => ({ ...r, n })));
  const [siguiente, setSiguiente] = useState(ratos.length);
  const caja = useRef<HTMLDivElement>(null);
  const nombre = DIAS_SEMANA[dia]!.toLowerCase();
  useEffect(() => {
    caja.current?.querySelector<HTMLInputElement>("input[type=time]")?.focus({ preventScroll: true });
  }, []);
  const poner = (nuevos: Rato[]) => {
    setRenglones(nuevos.map((r, i) => ({ ...r, n: siguiente + i })));
    setSiguiente(siguiente + nuevos.length);
  };
  return (
    <div ref={caja}>
      <Formulario accion={guardarDias} alDeshacer={restaurarDias} alListo={alCerrar} className="u-horario-horas" etiqueta={`Horas del ${nombre}`}>
        <input type="hidden" name="dias" value={dia} />
        <div className="u-horario-atajos" role="group" aria-label="Horas de siempre">
          {ATAJOS.map((a) => (
            <button key={a.nombre} type="button" className="u-boton" data-tamano="chico" onClick={() => poner(a.ratos)}>
              {a.nombre}
            </button>
          ))}
        </div>
        {renglones.map((r, i) => (
          <div key={r.n} className="u-horario-rato">
            <CampoTexto nombre={`desde${i}`} etiqueta="Desde" tipo="time" valor={r.desde} />
            <CampoTexto nombre={`hasta${i}`} etiqueta="Hasta" tipo="time" valor={r.hasta} />
            {renglones.length > 1 && (
              <button type="button" className="u-boton-icono" aria-label={`Quitar el rato ${i + 1}`} onClick={() => setRenglones(renglones.filter((x) => x.n !== r.n))}>
                <IconoCerrar tamano={17} />
              </button>
            )}
          </div>
        ))}
        {renglones.length < MAX_RATOS && (
          <button
            type="button"
            className="u-boton u-horario-otro"
            data-tipo="liso"
            data-tamano="chico"
            onClick={() => {
              setRenglones([...renglones, { desde: "", hasta: "", n: siguiente }]);
              setSiguiente(siguiente + 1);
            }}
          >
            <IconoAgregar tamano={16} />
            Otro rato ese día
          </button>
        )}
        <CampoFichas nombre="dias" etiqueta="Poner lo mismo en" varias opciones={SEMANA.filter((d) => d !== dia).map((d) => ({ valor: String(d), nombre: CORTO[d]! }))} />
        <div className="u-campos-pie">
          <BotonEnviar texto="Guardar" pendiente="Guardando…" tipo="primario" />
          <button type="button" className="u-boton" data-tipo="liso" onClick={alCerrar}>
            Mejor no
          </button>
        </div>
      </Formulario>
    </div>
  );
}
