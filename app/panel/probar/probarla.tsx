"use client";

import { useEffect, useRef, useState } from "react";
import { conCodigo } from "@/lib/simulador/casa";
import { MAX_TEXTO_SIMULACION } from "@/lib/simulador/estado";
import type { LineaRespuesta } from "@/lib/simulador/guardado";
import { useBorradorTexto } from "../conservar-borrador";
import { IconoAgenda, IconoAgregar, IconoCasa, IconoDesplegar, IconoEnviar, IconoPersonas } from "../iconos";
import { Hoja } from "../ui/hoja";
import { CajaIcono, FotoRedonda, Tarjeta } from "../ui/piezas";
import { HojaNoMeGusto, ResumenDePrueba } from "./calificar-respuesta";
import { Globos } from "./globos";
import { Anteriores, EnQueSeBaso, PreguntasReales, QuienYCasa, nombreDe, type DatosProbarla } from "./lado";
import { usePrueba, type Prueba } from "./usar-prueba";

const PARA_EMPEZAR = [
  { Icono: IconoCasa, titulo: "Pregunta por una casa", texto: "Hola, ¿qué propiedades tienen disponibles?", debe: "Debe contestar con tus casas." },
  { Icono: IconoAgenda, titulo: "Pide una visita", texto: "Quisiera visitar una casa esta semana", debe: "Debe ofrecer horas libres de tu agenda." },
  { Icono: IconoPersonas, titulo: "Habla del precio", texto: "¿Me hacen un descuento si pago de contado?", debe: "Debe pasártelo a ti." },
];

function Comienzo({ p, asistente, sola }: { p: Prueba; asistente: string; sola: boolean }) {
  return (
    <div className="u-probar-comienzo">
      <div>
        <h2 className="u-probar-comienzo-titulo">Escríbele a {asistente} como si fueras un cliente</h2>
        <p className="u-suave">
          Nada sale por WhatsApp, ni queda en tu agenda, ni cuenta en tus mensajes del mes. Solo queda lo que le enseñes.
          {!sola && " Aquí contesta como si ya lo hiciera sola."}
        </p>
      </div>
      <ul className="u-probar-ideas">
        {PARA_EMPEZAR.map(({ Icono, titulo, texto, debe }) => (
          <li key={titulo}>
            <button type="button" className="u-probar-idea" disabled={p.ocupado} onClick={() => void p.mandar(conCodigo(texto, p.casa, []))}>
              <CajaIcono Icono={Icono} tono="verde" />
              <span className="u-probar-idea-titulo">{titulo}</span>
              <span>«{texto}»</span>
              <span className="u-suave">{debe}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Caja({ p, asistente }: { p: Prueba; asistente: string }) {
  const puede = p.texto.trim().length > 0 && !p.ocupado;
  const caja = useRef<HTMLTextAreaElement>(null);
  const vacia = p.prueba.lineas.length === 0;
  const antes = useRef<string | null>(null);
  // Una idea, una pregunta, un horario o «Empezar otra» se apagan o se van al tocarlos: en la computadora el cursor pasa a la caja. En
  // el teléfono no, que subiría el teclado.
  useEffect(() => {
    if (!p.cargada) return;
    const ahora = `${p.ocupado} ${vacia}`;
    const cambio = antes.current !== null && antes.current !== ahora;
    antes.current = ahora;
    const foco = document.activeElement;
    if (cambio && (!foco || foco === document.body || foco.matches(":disabled")) && window.matchMedia("(pointer: fine)").matches) caja.current?.focus({ preventScroll: true });
  }, [p.cargada, p.ocupado, vacia]);
  if (p.llena)
    return (
      <div className="u-probar-caja u-probar-llena">
        <p>Esta prueba ya es larga. Empieza otra: esta queda guardada.</p>
        <button type="button" className="u-boton" data-tipo="primario" onClick={() => p.empezarOtra()}>
          Empezar otra
        </button>
      </div>
    );
  return (
    <form
      className="u-probar-caja"
      onSubmit={(e) => {
        e.preventDefault();
        void p.mandar(p.texto, { escrito: true });
      }}
    >
      {p.error && (
        <p className="u-campo-error" role="alert">
          {p.error}
        </p>
      )}
      <textarea
        ref={caja}
        className="u-entrada u-probar-texto"
        rows={1}
        aria-label="Lo que escribe el cliente"
        placeholder={`Escríbele a ${asistente} como un cliente`}
        value={p.texto}
        maxLength={MAX_TEXTO_SIMULACION}
        data-patty="probar-mensaje"
        onChange={(e) => p.setTexto(e.target.value)}
        onKeyDown={(e) => {
          // En computadora, Enter envía y Mayús + Enter baja de renglón (como WhatsApp Web).
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {/* Al tocarlo no se va el foco de la caja: en el teléfono el teclado sigue abierto. */}
      <button type="submit" className="u-probar-mandar" aria-label="Enviar" aria-disabled={!puede} onPointerDown={(e) => e.preventDefault()}>
        <IconoEnviar tamano={20} />
      </button>
    </form>
  );
}

export function Probarla({ datos, asistente, corredorId, corredor, sola, zona }: { datos: DatosProbarla; asistente: string; corredorId: string; corredor: string; sola: boolean; zona: string }) {
  const p = usePrueba({ corredorId, asistente, casas: datos.casas });
  useBorradorTexto("probar", p.sinPerder, p.setTexto);
  const [hoja, setHoja] = useState<"lado" | "uso" | null>(null);
  const [ensenando, setEnsenando] = useState<LineaRespuesta | null>(null);
  /** Se deja de ver al llegar otra respuesta: manda la última. */
  const [elegida, setElegida] = useState<{ id: string; de: number } | null>(null);

  const respuestas = p.prueba.lineas.filter((l) => l.tipo === "asistente");
  const basada = (elegida?.de === respuestas.length && respuestas.find((l) => l.id === elegida.id)) || respuestas.at(-1) || null;
  const cliente = datos.clientes.find((c) => c.id === p.prueba.quien);
  const cerrar = () => setHoja(null);
  const lado = { p, datos, asistente, zona };

  const quien = (
    <>
      <FotoRedonda nombre={cliente ? cliente.nombre : "Cliente nuevo"} telefono={cliente?.telefono ?? ""} />
      <span className="u-fila-texto">
        <span className="u-fila-titulo">{cliente ? nombreDe(cliente) : "Un cliente nuevo"}</span>
        <span className="u-fila-detalle">{p.casa ? `Pregunta por ${p.casa.titulo}` : `Le escribe a ${asistente}`}</span>
      </span>
    </>
  );

  return (
    <div className="u-probar-cuerpo">
      <section className="u-tarjeta u-probar-chat" aria-label="La conversación de prueba">
        <div className="u-probar-barra">
          <div className="u-probar-quien u-solo-pc">{quien}</div>
          <button type="button" className="u-probar-quien u-solo-tel" aria-haspopup="dialog" data-patty="probar-quien" onClick={() => setHoja("lado")}>
            {quien}
            <IconoDesplegar tamano={16} />
            <span className="u-oculto">Cambiar quién escribe y por qué casa</span>
          </button>
          <button type="button" className="u-boton" data-tamano="chico" disabled={!p.prueba.lineas.length || p.ocupado} onClick={() => p.empezarOtra()}>
            <IconoAgregar tamano={16} />
            <span className="u-probar-otra">Empezar otra</span>
          </button>
        </div>
        <div className="u-probar-centro">
          {p.cargada &&
            (p.prueba.lineas.length ? (
              <Globos
                p={p}
                asistente={asistente}
                corredor={corredor}
                zona={zona}
                elegida={basada?.id ?? null}
                alVerUso={(l) => {
                  setElegida({ id: l.id, de: respuestas.length });
                  if (window.matchMedia("(max-width: 899px)").matches) setHoja("uso");
                }}
                alEnsenar={setEnsenando}
              />
            ) : (
              <Comienzo p={p} asistente={asistente} sola={sola} />
            ))}
        </div>
        {respuestas.length > 0 && <ResumenDePrueba calificaciones={p.prueba.calificaciones} nota={p.prueba.nota} alPonerNota={p.ponerNota} />}
        <Caja p={p} asistente={asistente} />
      </section>

      <aside className="u-probar-lado u-solo-pc" aria-label="Quién escribe, en qué se basó y otras pruebas">
        <Tarjeta titulo="La prueba">
          <QuienYCasa {...lado} />
        </Tarjeta>
        {basada?.uso && (
          <Tarjeta titulo="En qué se basó">
            <EnQueSeBaso linea={basada} asistente={asistente} casas={datos.casas} />
          </Tarjeta>
        )}
        <Tarjeta titulo="Preguntas reales" apoyo="De tus clientes. Tócala y se manda." sinRelleno>
          <PreguntasReales {...lado} />
        </Tarjeta>
        {p.anteriores.length > 0 && (
          <Tarjeta titulo="Pruebas anteriores" numero={p.anteriores.length} apoyo="Un mes, en este navegador" sinRelleno>
            <Anteriores {...lado} />
          </Tarjeta>
        )}
      </aside>

      {/* En el teléfono, lo mismo en hojas. */}
      <Hoja abierta={hoja === "lado"} alCerrar={cerrar} titulo="La prueba">
        <QuienYCasa {...lado} />
        <h3 className="u-probar-hoja-titulo">Preguntas reales de tus clientes</h3>
        <PreguntasReales {...lado} alUsar={cerrar} />
        {p.anteriores.length > 0 && (
          <>
            <h3 className="u-probar-hoja-titulo">Pruebas anteriores</h3>
            <Anteriores {...lado} alUsar={cerrar} />
          </>
        )}
      </Hoja>
      <Hoja abierta={hoja === "uso"} alCerrar={cerrar} titulo="En qué se basó">
        {basada && <EnQueSeBaso linea={basada} asistente={asistente} casas={datos.casas} />}
      </Hoja>
      <HojaNoMeGusto
        linea={ensenando}
        casa={p.casa}
        asistente={asistente}
        calificacion={ensenando ? p.prueba.calificaciones[ensenando.id] : undefined}
        alCerrar={() => setEnsenando(null)}
        alListo={(c) => ensenando && p.calificar(ensenando.id, c)}
      />
    </div>
  );
}
