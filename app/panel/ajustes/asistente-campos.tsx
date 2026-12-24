"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { enLista } from "@/lib/formato";
import { EJEMPLOS_TONO, mismoTema, nombreDeTema, opcionesDeTemas, TONO_DE_SIEMPRE, TONO_VEREDICTO } from "@/lib/panel/ajustes-reglas";
import type { Veredicto } from "@/lib/panel/puesta";
import { LIMITES } from "@/lib/panel/texto-libre";
import { CampoArea, CampoTexto, Casilla } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { ContextoFormulario } from "../ui/formulario-contexto";
import { cambiarSola, guardarTemas, guardarTono } from "./acciones";
import { escribirEnCampo, PieGuardar } from "./guardar";
import "./ajustes.css";

// Cómo escribe la asistente, qué le pasa al corredor y si contesta sola. Son las mismas piezas en Ajustes, en la puesta en
// marcha y en el Cerebro: van dentro de una <Tarjeta>, no traen título y cada una guarda lo suyo.

interface Comun {
  /** Cómo se llama la asistente. */
  asistente: string;
  /** El comienzo de sus data-patty: "ajustes" da ajustes-tono, ajustes-temas… */
  lugar?: "ajustes" | "empezar" | "sola" | "cerebro";
}

const enMinuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Cómo escribe: cuatro ejemplos para empezar o con las palabras del corredor. */
export function FormularioTono({ tono, asistente, lugar = "ajustes" }: Comun & { tono: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escrito, setEscrito] = useState(tono);
  const [guardado, setGuardado] = useState(tono);
  const ejemplo = EJEMPLOS_TONO.find((e) => e.texto === escrito.trim());
  /** Lo último escrito a mano, para volver a ello después de mirar un ejemplo. */
  const [propio, setPropio] = useState(ejemplo ? "" : tono);
  if (tono !== guardado) {
    setGuardado(tono);
    setEscrito(tono);
  }
  const cambia = (valor: string) => {
    setEscrito(valor);
    if (!EJEMPLOS_TONO.some((e) => e.texto === valor.trim())) setPropio(valor);
  };
  const elegir = (texto: string | null) => {
    const area = caja.current?.querySelector("textarea");
    if (!area) return;
    escribirEnCampo(area, texto ?? propio);
    if (texto === null) area.focus();
  };
  return (
    <Formulario accion={guardarTono} alDeshacer={guardarTono} className="u-ajustes-forma" etiqueta={`Cómo escribe ${asistente}`} dataPatty={`${lugar}-tono-form`}>
      <div className="u-fichas-todas" role="group" aria-label="Ejemplos para empezar" data-patty={`${lugar}-tono-ejemplo`}>
        {EJEMPLOS_TONO.map((e) => (
          <button key={e.nombre} type="button" className="u-ajustes-ejemplo" aria-pressed={ejemplo === e} onClick={() => elegir(e.texto)}>
            {e.nombre}
          </button>
        ))}
        <button type="button" className="u-ajustes-ejemplo" aria-pressed={!ejemplo && !!escrito.trim()} onClick={() => elegir(null)}>
          Con mis palabras
        </button>
      </div>
      {ejemplo && (
        <figure className="u-ajustes-muestra">
          <figcaption className="u-suave u-chico">Un ejemplo de cómo suena</figcaption>
          <blockquote className="u-ajustes-burbuja">{ejemplo.muestra}</blockquote>
        </figure>
      )}
      <div ref={caja} onInput={(e) => e.target instanceof HTMLTextAreaElement && cambia(e.target.value)}>
        <CampoArea
          nombre="tono"
          etiqueta={`Lo que le pides a ${asistente}`}
          valor={tono}
          renglones={3}
          marcador="Por ejemplo: de usted, mensajes cortos, sin emojis y siempre con el precio en dólares."
          ayuda={escrito.trim() ? undefined : `Sin indicaciones escribe a su manera: ${enMinuscula(TONO_DE_SIEMPRE)}`}
          dataPatty={`${lugar}-tono`}
        />
      </div>
      <PieGuardar nombre="tono" de={tono} />
    </Formulario>
  );
}

/** Lo que no contesta y le pasa al corredor: los cuatro temas de siempre y los que él agregue. */
export function FormularioTemas({ temas, asistente, lugar = "ajustes" }: Comun & { temas: string[] }) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const de = temas.join("\n");
  const [guardado, setGuardado] = useState(de);
  const [agregados, setAgregados] = useState<string[]>([]);
  const [aviso, setAviso] = useState("");
  // Se guardó o se deshizo: lo agregado ya está entre los guardados, o ya no está.
  if (de !== guardado) {
    setGuardado(de);
    setAgregados([]);
  }
  const opciones = opcionesDeTemas(temas);
  const sonNuevos = (lista: string[]) => lista.filter((t) => t && !opciones.some((o) => mismoTema(o.valor, t)));
  const caja = () => cuerpo.current?.querySelector<HTMLInputElement>('input[name="otro"]') ?? null;

  const agregar = () => {
    const campo = caja();
    const tema = campo?.value.replace(/\s+/g, " ").trim() ?? "";
    if (!campo || !tema) return campo?.focus();
    const ya = [...(cuerpo.current?.querySelectorAll<HTMLInputElement>('input[name="tema"]') ?? [])].find((c) => mismoTema(c.value, tema));
    if (ya) ya.checked = true;
    else setAgregados((a) => [...a, tema]);
    setAviso(ya ? `${nombreDeTema(ya.value)} ya estaba en la lista: quedó marcado.` : `${nombreDeTema(tema)}: agregado a la lista.`);
    escribirEnCampo(campo, "");
    campo.focus();
  };
  // El renglón nuevo ya salió, marcado: el pie se entera de que hay algo por guardar.
  useEffect(() => {
    if (agregados.length) cuerpo.current?.closest("form")?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [agregados.length]);

  return (
    <Formulario
      accion={guardarTemas}
      alDeshacer={guardarTemas}
      alListo={() => {
        const campo = caja();
        if (campo) campo.value = "";
      }}
      className="u-ajustes-forma"
      etiqueta={`Temas que te pasa ${asistente}`}
      dataPatty={`${lugar}-temas-form`}
    >
      <div ref={cuerpo} className="u-ajustes-forma">
        <fieldset className="u-ajustes-temas" data-patty={lugar === "empezar" ? "empezar-tema" : `${lugar}-temas`}>
          <legend className="u-oculto">Temas que {asistente} no contesta y te pasa</legend>
          {opciones.map((o) => (
            <Casilla key={o.nombre} nombre="tema" valor={o.valor} etiqueta={o.nombre} detalle={o.ejemplo} marcada={o.marcado} />
          ))}
          {agregados.map((t) => (
            <Casilla key={t} nombre="tema" valor={t} etiqueta={nombreDeTema(t)} marcada />
          ))}
        </fieldset>
        <div
          className="u-ajustes-agregar"
          onKeyDown={(e) => {
            // Enter en la caja agrega el tema; no guarda todo.
            if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement) || !e.target.value.trim()) return;
            e.preventDefault();
            agregar();
          }}
        >
          <CampoTexto nombre="otro" etiqueta="Otro tema" marcador="Uso de suelo" maximo={LIMITES.regla} />
          <button type="button" className="u-boton" onClick={agregar}>
            Agregar
          </button>
        </div>
        <span className="u-oculto" role="status">
          {aviso}
        </span>
      </div>
      <PieGuardar nombre="temas" de={de} alPoner={(v) => setAgregados(sonNuevos(v.tema ?? []))} />
    </Formulario>
  );
}

/** «Contesta sola» o «Espera tu visto bueno». Encenderla pregunta antes, con lo que se vio en 30 días; apagarla, no. */
export function InterruptorSola({
  activa,
  asistente,
  temas,
  veredicto,
  pendientes = 0,
  lugar = "ajustes",
}: Comun & {
  /** `corredor.respuesta_automatica` */
  activa: boolean;
  /** Los temas que le pasa al corredor (`corredor.reglas_escalamiento`). */
  temas: string[];
  /** De `veredictoSola()` (lib/panel/puesta.ts); null si no se pudo leer. */
  veredicto: Veredicto | null;
  /** Respuestas que esperan en Revisar. */
  pendientes?: number;
}) {
  const nombres = temas.map((t) => enMinuscula(nombreDeTema(t)));
  return (
    <Formulario
      accion={cambiarSola}
      alDeshacer={cambiarSola}
      className="u-ajustes-forma"
      etiqueta={`Si ${asistente} contesta sola`}
      confirmar={(f) => {
        if (f.get("sola") !== "si" || activa) return null;
        // La ventana ya dice qué pasa sin temas: no se pregunta dos veces.
        if (!temas.length) f.set("seguro", "si");
        return {
          titulo: `¿Que ${asistente} conteste sola?`,
          boton: "Que conteste sola",
          tono: temas.length ? undefined : "peligro",
          texto: (
            <>
              <p className="u-ajustes-parrafo">Sus respuestas les llegan a tus clientes sin que las veas antes.</p>
              {veredicto && (
                <p className="u-ajustes-parrafo">
                  <strong>{veredicto.titulo}.</strong> {veredicto.detalle}
                </p>
              )}
              <p className="u-ajustes-parrafo">
                {nombres.length ? `Te sigue pasando a ti: ${enLista(nombres)}.` : "No tienes temas para ti: contestaría hasta las ofertas y las quejas."}
              </p>
              {pendientes > 0 && (
                <p className="u-ajustes-parrafo">
                  {pendientes === 1 ? "La respuesta que espera en Revisar sigue" : `Las ${pendientes} respuestas que esperan en Revisar siguen`} ahí hasta que decidas.
                </p>
              )}
            </>
          ),
        };
      }}
    >
      <div className="u-ajustes-modos" role="group" aria-label={`Cómo contesta ${asistente}`} data-patty={lugar === "sola" ? undefined : `${lugar}-respuesta-automatica`}>
        <Modo
          valor="no"
          actual={!activa}
          titulo="Espera tu visto bueno"
          texto="Te deja cada respuesta en Revisar y sale cuando la apruebas."
          dataPatty={lugar === "sola" ? "sola-apagar" : undefined}
        />
        <Modo
          valor="si"
          actual={activa}
          titulo="Contesta sola"
          texto="Responde al momento. Tus temas y lo que no sabe te los pasa."
          dataPatty={lugar === "sola" ? "sola-encender" : undefined}
        />
      </div>
      {/* En «¿Lista para contestar sola?» ya se lee al lado, con sus cifras. */}
      {!activa && veredicto && lugar !== "sola" && (
        <div className="u-nota" data-tono={TONO_VEREDICTO[veredicto.tono]}>
          <p className="u-ajustes-parrafo">
            <strong>{veredicto.titulo}.</strong> {veredicto.detalle}
          </p>
        </div>
      )}
      {!activa && !veredicto && lugar !== "sola" && <p className="u-suave u-chico">No se pudo leer cómo le ha ido en estos 30 días. Vuelve a abrir la pantalla en un momento.</p>}
      {activa && !temas.length && (
        <div className="u-nota" data-tono="ambar">
          <p className="u-ajustes-parrafo">
            No tienes temas para ti: contesta hasta las ofertas y las quejas.{" "}
            <Link href="/panel/ajustes?ver=asistente#reglas" className="u-enlace">
              Elegir mis temas
            </Link>
          </p>
        </div>
      )}
    </Formulario>
  );
}

function Modo({ valor, actual, titulo, texto, dataPatty }: { valor: "si" | "no"; actual: boolean; titulo: string; texto: string; dataPatty?: string }) {
  const { pendiente, datos } = use(ContextoFormulario);
  const cambiando = pendiente && datos?.get("sola") === valor;
  return (
    <button
      type={actual ? "button" : "submit"}
      name="sola"
      value={valor}
      className="u-ajustes-modo"
      aria-pressed={actual}
      aria-busy={cambiando}
      onClick={(e) => pendiente && e.preventDefault()}
      data-patty={dataPatty}
    >
      <span className="u-ajustes-modo-titulo">
        {titulo}
        {(actual || cambiando) && <span className="u-ajustes-modo-actual">{cambiando ? "Cambiando…" : "Así está ahora"}</span>}
      </span>
      <span className="u-suave u-chico">{texto}</span>
    </button>
  );
}
