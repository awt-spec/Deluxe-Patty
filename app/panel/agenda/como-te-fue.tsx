"use client";

import { useState } from "react";
import { sigueValiendo } from "@/lib/agenda/estado-visita";
import { CUENTA_MAX, cuentaAlElegir, esResultado, fraseComoFue, leerComoFue, notaDespues, OPINIONES, RESULTADOS, type Opinion, type Resultado, type VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { BotonEnviar } from "../boton-enviar";
import { useBorradorTexto } from "../conservar-borrador";
import { IconoAlerta, IconoCheck, IconoCerrar } from "../iconos";
import { CampoFichas } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { Hoja } from "../ui/hoja";
import { CampoDictado } from "./dictado";
import { anotarComoFue, deshacerComoFue } from "./visita/acciones";
import "./como-te-fue.css";

// «¿Cómo te fue?»: después de una visita, en qué quedó, qué le pareció y cuándo volver a hablarle, en una hoja que se abre desde
// cualquier pantalla. Lo que se escribe queda en la Historia del cliente. Al cliente no se le manda nada.

const ICONO = { realizada: IconoCheck, no_asistio: IconoAlerta, cancelada: IconoCerrar } as const;
const DIAS = [
  { valor: "1", nombre: "Mañana" },
  { valor: "3", nombre: "En 3 días" },
  { valor: "7", nombre: "En una semana" },
];

/** El botón que la abre. Sirve igual para un botón (`className="u-boton"`, con `tipo`) o para una fila entera (`className="u-fila"`). */
export function ComoTeFue({
  visita,
  children,
  className = "u-boton",
  tipo,
  chico = false,
  etiqueta,
  dataPatty,
  alInicio = false,
}: {
  visita: VisitaPorAnotar;
  /** Sin nada, "¿Cómo te fue?" o, si ya tiene resultado, "Cambiar el resultado". */
  children?: React.ReactNode;
  className?: string;
  tipo?: "primario" | "suave" | "liso";
  chico?: boolean;
  /** Para el lector de pantalla. Sin ella, dice de quién es la visita. */
  etiqueta?: string;
  dataPatty?: string;
  /** Sale abierta al llegar a la pantalla. */
  alInicio?: boolean;
}) {
  const [abierta, setAbierta] = useState(alInicio);
  const pregunta = esResultado(visita.estado) ? "Cambiar el resultado" : "¿Cómo te fue?";
  return (
    <>
      <button
        type="button"
        className={className}
        data-tipo={tipo}
        data-tamano={chico ? "chico" : undefined}
        data-patty={dataPatty}
        aria-haspopup="dialog"
        aria-label={etiqueta ?? (children ? undefined : `${pregunta} ${visita.cliente.nombre ?? ""}`.trim())}
        onClick={() => setAbierta(true)}
      >
        {children ?? pregunta}
      </button>
      <HojaComoTeFue visita={visita} abierta={abierta} alCerrar={() => setAbierta(false)} />
    </>
  );
}

/** La hoja sola, para quien ya tiene de dónde abrirla (una opción de menú, por ejemplo). */
export function HojaComoTeFue({ visita, abierta, alCerrar }: { visita: VisitaPorAnotar; abierta: boolean; alCerrar: () => void }) {
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo={esResultado(visita.estado) ? "Cambiar el resultado" : "¿Cómo te fue?"}>
      <Preguntas visita={visita} alListo={alCerrar} />
    </Hoja>
  );
}

function Preguntas({ visita, alListo }: { visita: VisitaPorAnotar; alListo: () => void }) {
  const corrige = esResultado(visita.estado);
  const [antes] = useState(() => leerComoFue(visita.comoFue));
  const [resultado, setResultado] = useState<Resultado | null>(corrige ? (visita.estado as Resultado) : null);
  const [opinion, setOpinion] = useState<Opinion | null>(antes.opinion);
  // La que sale marcada cuando aparecen las fichas: si pasa por «No llegó» y vuelve a «Se hizo», sigue la que había elegido.
  const [marcada, setMarcada] = useState(antes.opinion);
  const [cuenta, setCuenta] = useState(antes.cuenta);
  // Lo contado y sin guardar (entró una llamada, se cerró sin querer) sigue ahí al volver a abrirla.
  const olvidar = useBorradorTexto(`como-te-fue-${visita.id}`, cuenta === antes.cuenta ? "" : cuenta, setCuenta);
  const [dictando, setDictando] = useState(false);
  const [dias, setDias] = useState(false);
  const elegir = (r: Resultado) => {
    setMarcada(opinion);
    setCuenta(cuentaAlElegir(cuenta, { estado: visita.estado, cuenta: antes.cuenta }, r));
    setResultado(r);
  };
  const quien = visita.cliente.nombre ?? "tu cliente";
  const nota = resultado && notaDespues(resultado, opinion, visita.casa);
  return (
    <Formulario
      accion={anotarComoFue}
      alDeshacer={deshacerComoFue}
      alListo={() => {
        olvidar();
        alListo();
      }}
      className="u-visita-como"
      etiqueta={`¿Cómo te fue con ${quien}?`}
    >
      <input type="hidden" name="id" value={visita.id} />
      <input type="hidden" name="cliente" value={visita.cliente.id} />
      {corrige && <input type="hidden" name="corregir" value="si" />}
      <input type="hidden" name="ya" value={(resultado && sigueValiendo(visita.estado === "realizada", resultado) && fraseComoFue(antes.opinion, antes.cuenta)) || ""} />
      <input type="hidden" name="nota" value={nota ?? ""} />

      <p className="u-visita-como-quien">
        <strong>{quien}</strong>
        <span className="u-suave">{[visita.casa, visita.cuando].filter(Boolean).join(" · ")}</span>
      </p>

      <fieldset className="u-visita-como-opciones">
        <legend className="u-oculto">¿Qué pasó con la visita?</legend>
        {RESULTADOS.map((r) => {
          const Icono = ICONO[r.valor];
          return (
            <label key={r.valor} className="u-visita-como-opcion" data-patty={`como-te-fue-${r.valor}`}>
              <input type="radio" name="estado" value={r.valor} defaultChecked={r.valor === resultado} onChange={() => elegir(r.valor)} />
              <span>
                <Icono tamano={22} />
                {r.nombre}
              </span>
            </label>
          );
        })}
      </fieldset>

      {resultado && (
        <>
          {resultado === "realizada" && <CampoFichas nombre="opinion" etiqueta="¿Qué le pareció?" opciones={OPINIONES} valor={marcada ?? undefined} alCambiar={(v) => setOpinion(v as Opinion)} />}
          <CampoDictado
            nombre="como_fue"
            etiqueta={resultado === "realizada" ? "Cuéntalo en una frase" : "¿Qué pasó?"}
            opcional
            texto={cuenta}
            alEscribir={setCuenta}
            alDictar={setDictando}
            marcador={resultado === "realizada" ? "Le encantó la cocina, pero el patio le pareció chico" : "Se le enfermó el hijo"}
            maximo={CUENTA_MAX}
            ayuda="Queda en su Historia. Al cliente no le llega nada."
          />
          <CampoFichas
            nombre="dias"
            etiqueta="¿Y ahora qué? Te lo recuerdo"
            opciones={DIAS}
            alCambiar={() => setDias(true)}
            ayuda={dias ? `El recordatorio dirá: «${nota}».` : resultado === "realizada" && !corrige ? "Si no eliges, te lo recuerdo mañana; si ya tenía un recordatorio, queda ese." : "Si no eliges, no pongo recordatorio."}
          />
          {dictando ? (
            // Lo que está diciendo todavía no está escrito: guardar ahora lo perdería.
            <button type="button" className="u-boton" data-tipo="primario" data-ancho="todo" disabled>
              Guardar
            </button>
          ) : (
            <BotonEnviar texto="Guardar" pendiente="Guardando…" tipo="primario" ancho="todo" />
          )}
        </>
      )}
    </Formulario>
  );
}
