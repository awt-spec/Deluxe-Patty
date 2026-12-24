"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { TEXTO_MAXIMO } from "@/lib/crm/actividades";
import { NIVEL_INTERES, porPartes, razonesEnFrase } from "@/lib/crm/lista-clientes";
import type { Etapa } from "@/lib/crm/perfil";
import type { TextoPaso } from "@/lib/panel/paso";
import { aFormulario, bien, type Resultado } from "@/lib/panel/resultado";
import { LIMITES } from "@/lib/panel/texto-libre";
import { primerNombre } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../../boton-enviar";
import { FormularioConBorrador } from "../../cerebro/formulario";
import { IconoChats, IconoCheck, IconoTelefono } from "../../iconos";
import { CampoArea, CampoFichas, CampoTexto } from "../../ui/campos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Formulario } from "../../ui/formulario";
import { Cabecera, ChipEtapa, Dato, Datos, FotoRedonda, Medidor, Tarjeta, Vacio } from "../../ui/piezas";
import { useAccion } from "../../ui/usar-accion";
import { anotarActividad, cumplirSeguimiento, deshacerCambio, guardarSeguimiento } from "../acciones";
import type { Dicho } from "./datos";
import { comoVa, fraseDeLaRonda, porDondeIba, quienSigue, type ComoFue, type Hechos } from "./reglas";

export interface Llamada {
  id: string;
  /** Su nombre o, si no tiene, el teléfono. */
  nombre: string;
  nombreReal: string | null;
  telefono: string;
  /** Con el + y sin espacios, para marcar. */
  marcar: string;
  etapa: Etapa;
  interes: { nivel: keyof typeof NIVEL_INTERES; razones: string[] } | null;
  porQue: TextoPaso[];
  busca: { que: string; cuanto: string | null } | null;
  casa: { id: string; titulo: string; aviso: string | null } | null;
  vale: { texto: string; alMes: boolean; ofrecio: boolean } | null;
  dichos: Dicho[];
  chat: string | null;
  /** Tiene un recordatorio de hoy o atrasado. */
  vencido: boolean;
}

const MIGAS = [{ texto: "Clientes", href: "/panel/clientes" }, { texto: "Llamar uno por uno" }];
const COMO_FUE: Record<ComoFue, string> = { contesto: "Contestó", no: "No contestó", otro: "Quedó para otro día", salto: "Lo saltaste" };

export function Ronda({ llamadas, hoy }: { llamadas: Llamada[]; /** AAAA-MM-DD */ hoy: string }) {
  // La ronda es la que había al empezar: al anotar a uno, el servidor ya no lo trae y aquí tiene que seguir en su lugar.
  const [cola] = useState(llamadas);
  const ids = cola.map((l) => l.id);
  const [hechos, setHechos] = useState<Hechos>({});
  const params = useSearchParams();
  const [actual, setActual] = useState(() => porDondeIba(ids, params.get("va")));
  const va = comoVa(ids, hechos);

  const ver = useCallback((id: string | null) => {
    setActual(id);
    // En la dirección, para que «Atrás» desde su ficha o su chat vuelva a esta misma persona.
    window.history.replaceState(null, "", id ? `?va=${id}` : window.location.pathname);
    window.scrollTo({ top: 0 });
  }, []);
  const paso = (id: string, como: ComoFue) => {
    const ahora = { ...hechos, [id]: como };
    setHechos(ahora);
    ver(quienSigue(ids, ahora, id));
  };
  const volverA = useCallback(
    (id: string) => {
      setHechos((h) => Object.fromEntries(Object.entries(h).filter(([k]) => k !== id)));
      ver(id);
    },
    [ver],
  );

  if (!cola.length) {
    return (
      <>
        <Cabecera titulo="Llamar uno por uno" migas={MIGAS} />
        <section className="u-tarjeta">
          <Vacio
            Icono={IconoTelefono}
            titulo="Hoy no hay a quién llamar"
            accion={
              <Link href="/panel/clientes" className="u-boton">
                Ver tus clientes
              </Link>
            }
          >
            Aquí salen los que tienen un recordatorio para hoy o atrasado, y los que se están enfriando.
          </Vacio>
        </section>
      </>
    );
  }

  const l = cola.find((x) => x.id === actual);
  return (
    <>
      <Cabecera titulo="Llamar uno por uno" apoyo={l ? `Vas por el ${ids.indexOf(l.id) + 1} de ${va.total}` : `Terminaste: eran ${va.total}`} migas={MIGAS}>
        <Medidor pct={(va.hechos / va.total) * 100} etiqueta="Los que ya llamaste" />
      </Cabecera>
      <div className="u-rejilla" data-columnas="lateral">
        {l ? (
          <Uno key={l.id} l={l} hoy={hoy} alPasar={(como) => paso(l.id, como)} alVolver={() => volverA(l.id)} ultimo={va.faltan <= 1} />
        ) : (
          <section className="u-tarjeta" aria-label="Terminaste">
            <Vacio
              Icono={IconoCheck}
              titulo="Terminaste la ronda"
              accion={
                <Link href="/panel/clientes" className="u-boton" data-tipo="primario">
                  Volver a Clientes
                </Link>
              }
            >
              {fraseDeLaRonda(va)}
            </Vacio>
          </section>
        )}
        <Tarjeta titulo="A quién llamas" numero={va.total} sinRelleno className="u-solo-pc">
          <ol className="u-clientes-cola">
            {cola.map((x) => (
              <li key={x.id}>
                <button type="button" className="u-clientes-cola-uno" aria-current={x.id === actual ? "step" : undefined} onClick={() => ver(x.id)}>
                  <span className="u-clientes-cola-estado" data-listo={hechos[x.id] && hechos[x.id] !== "salto" ? "si" : undefined} aria-hidden>
                    {hechos[x.id] && hechos[x.id] !== "salto" ? <IconoCheck tamano={14} /> : ids.indexOf(x.id) + 1}
                  </span>
                  <span className="u-clientes-cola-texto">
                    <span className="u-corto">{x.nombre}</span>
                    <small className="u-corto">{hechos[x.id] ? COMO_FUE[hechos[x.id]!] : x.porQue[0]?.texto}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Tarjeta>
      </div>
    </>
  );
}

function Uno({ l, hoy, alPasar, alVolver, ultimo }: { l: Llamada; hoy: string; alPasar: (como: ComoFue) => void; alVolver: () => void; ultimo: boolean }) {
  // El nombre completo ya está arriba: aquí basta el de pila, y así la pregunta cabe en un renglón del teléfono.
  const quien = primerNombre({ nombre: l.nombreReal, telefono: l.marcar }).replace(/^\+506 /, "");
  const [llamo, setLlamo] = useState(false);
  const [abierto, setAbierto] = useState<"contesto" | "otro" | null>(null);
  const { ocupado, hacer } = useAccion();
  /** Cuando se anota la llamada y además se quita el recordatorio, son dos cambios: se deshacen los dos. */
  const segundo = useRef<Record<string, string> | null>(null);
  // Al pasar al siguiente, el foco va a su nombre y el lector de pantalla lo lee.
  const primero = useRef(true);
  const enfocar = useCallback((h: HTMLHeadingElement | null) => {
    if (h && primero.current) h.focus({ preventScroll: true });
    primero.current = false;
  }, []);

  // Al abrir un formulario crece hacia abajo, donde no se ve: la página baja lo justo para que quede entero, con sus botones encima.
  const pie = useRef<HTMLDivElement>(null);
  const aLaVista = useCallback(() => pie.current?.scrollIntoView({ block: "nearest" }), []);
  useLayoutEffect(() => {
    if (abierto) aLaVista();
  }, [abierto, aLaVista]);

  const deshacer = async (f: FormData): Promise<Resultado> => {
    if (segundo.current) {
      const antes = await deshacerCambio(aFormulario(segundo.current));
      if (!antes.ok) return antes;
      segundo.current = null;
    }
    const r = await deshacerCambio(f);
    if (r.ok) alVolver();
    return r;
  };

  const contesto = async (f: FormData): Promise<Resultado> => {
    // Si no escribe qué sigue, no se repite lo de antes: ya hablaron.
    if (f.get("siguiente") && !String(f.get("siguiente_nota") ?? "").trim()) f.set("siguiente_nota", "Volver a llamar");
    const r = await anotarActividad(f);
    segundo.current = null;
    if (!r.ok || f.get("siguiente") || !l.vencido) return r;
    // Ya hablaron y no hace falta otro: el recordatorio que tenía queda hecho.
    const hecho = await cumplirSeguimiento(aFormulario({ cliente: l.id }));
    if (!hecho.ok) return bien("Anotado, pero su recordatorio sigue puesto: quítalo en su ficha.", { deshacer: r.deshacer });
    segundo.current = hecho.deshacer ?? null;
    return r;
  };

  return (
    <section className="u-tarjeta u-clientes-llamada" aria-labelledby={`llamar-${l.id}`}>
      <header className="u-clientes-llamada-quien">
        <FotoRedonda nombre={l.nombreReal} telefono={l.marcar} tamano="grande" />
        <div className="u-clientes-llamada-nombre">
          <h2 id={`llamar-${l.id}`} ref={enfocar} tabIndex={-1} className="u-clientes-llamada-titulo">
            <EnlaceRapido href={`/panel/clientes/${l.id}`} className="u-clientes-llamada-enlace">
              {l.nombre}
            </EnlaceRapido>
          </h2>
          <p className="u-clientes-llamada-estado">
            <ChipEtapa etapa={l.etapa} />
            {l.interes && (
              <span className="u-clientes-llamada-interes">
                <strong>{NIVEL_INTERES[l.interes.nivel]}</strong>
                {l.interes.razones.length > 0 && `: ${razonesEnFrase(l.interes)}`}
              </span>
            )}
          </p>
        </div>
      </header>

      <div className="u-clientes-llamada-cuerpo">
        <div className="u-clientes-llamada-parte">
          <h3 className="u-clientes-llamada-rotulo">Por qué llamar</h3>
          <ul className="u-clientes-llamada-motivos">
            {l.porQue.map((p) => (
              <li key={p.texto} data-tono={p.tono}>
                <span>{p.texto}</span>
                {p.detalle && <small>{p.detalle}</small>}
              </li>
            ))}
          </ul>
        </div>
        <Datos>
          <Dato nombre="Qué busca">
            {l.busca ? (
              <>
                {l.busca.que.charAt(0).toUpperCase() + l.busca.que.slice(1)}
                {l.busca.cuanto && <span className="u-clientes-llamada-mas">{porPartes(l.busca.cuanto)}</span>}
              </>
            ) : (
              <span className="u-suave">No lo ha dicho</span>
            )}
          </Dato>
          <Dato nombre="La casa que le interesa">
            {l.casa ? (
              <>
                <EnlaceRapido href={`/panel/propiedades/${l.casa.id}`} className="u-clientes-llamada-casa">
                  {l.casa.titulo}
                </EnlaceRapido>
                <span className="u-clientes-llamada-mas" data-ojo={l.casa.aviso ? "si" : undefined}>
                  {l.casa.aviso ?? (l.vale && `${l.vale.ofrecio ? "Ofreció " : ""}${l.vale.texto}${l.vale.alMes ? " al mes" : ""}`)}
                </span>
              </>
            ) : (
              <span className="u-suave">Todavía ninguna</span>
            )}
          </Dato>
        </Datos>
        {l.dichos.length > 0 && (
          <div className="u-clientes-llamada-parte">
            <h3 className="u-clientes-llamada-rotulo">Lo último que se dijeron</h3>
            <ul className="u-clientes-llamada-dichos">
              {l.dichos.map((d, i) => (
                <li key={i}>
                  <small>
                    {d.quien} {d.hace}
                  </small>
                  <span className="u-clientes-llamada-dicho">{d.texto}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div ref={pie} className="u-clientes-llamada-pie" data-fijo={abierto === null ? "si" : undefined}>
        <div className="u-clientes-llamada-llamar">
          <a href={`tel:${l.marcar}`} className="u-boton" data-tipo={llamo ? undefined : "primario"} onClick={() => setLlamo(true)}>
            <IconoTelefono tamano={18} />
            {llamo ? "Volver a llamar" : "Llamar"} <span className="u-num">{l.telefono.replace(/^\+506 /, "")}</span>
          </a>
          {l.chat && (
            <EnlaceRapido href={`/panel/conversaciones/${l.chat}`} className="u-boton">
              <IconoChats tamano={18} />
              <span className="u-solo-pc">Ver el chat</span>
              <span className="u-solo-tel">Chat</span>
            </EnlaceRapido>
          )}
        </div>
        <div className="u-clientes-llamada-fue" role="group" aria-label={`Cómo te fue con ${quien}`} data-llamo={llamo ? "si" : undefined}>
          <div className="u-clientes-llamada-renglon">
            <p className="u-clientes-llamada-pregunta">¿Contestó {quien}?</p>
            {abierto === null && !ultimo && (
              <button type="button" className="u-enlace" onClick={() => alPasar("salto")}>
                Saltar por ahora
              </button>
            )}
          </div>
          <div className="u-clientes-llamada-respuestas">
            <button type="button" className="u-boton" data-tipo={llamo && abierto === null ? "primario" : undefined} aria-expanded={abierto === "contesto"} disabled={ocupado} onClick={() => setAbierto((a) => (a === "contesto" ? null : "contesto"))}>
              Contestó
            </button>
            <button
              type="button"
              className="u-boton"
              disabled={ocupado}
              onClick={() => hacer(anotarActividad, { cliente: l.id, tipo: "llamada", texto: "No contestó", siguiente: "1" }, { alDeshacer: deshacer, alListo: () => alPasar("no") })}
            >
              No contestó
            </button>
            <button type="button" className="u-boton" aria-expanded={abierto === "otro"} disabled={ocupado} onClick={() => setAbierto((a) => (a === "otro" ? null : "otro"))}>
              Otro día
            </button>
          </div>
          {abierto === "contesto" && (
            <FormularioConBorrador nombre={`llamada-${l.id}`} accion={contesto} alDeshacer={deshacer} alListo={() => alPasar("contesto")} className="u-clientes-llamada-form" etiqueta={`Anotar la llamada con ${quien}`}>
              <input type="hidden" name="cliente" value={l.id} />
              <input type="hidden" name="tipo" value="llamada" />
              <CampoArea nombre="texto" etiqueta="¿Qué te dijo?" opcional maximo={TEXTO_MAXIMO} marcador="Le gustó, pero quiere verla con la esposa" />
              <CampoFichas nombre="siguiente" etiqueta="¿Cuándo le vuelves a hablar?" opciones={CUANDO} valor="7" />
              <CampoTexto nombre="siguiente_nota" etiqueta="¿Para qué?" opcional marcador="Volver a llamar" maximo={LIMITES.nota} />
              <BotonEnviar tipo="primario" texto={ultimo ? "Guardar y terminar" : "Guardar y pasar al siguiente"} pendiente="Guardando…" />
            </FormularioConBorrador>
          )}
          {abierto === "otro" && <OtroDia l={l} hoy={hoy} alCrecer={aLaVista} alDeshacer={deshacer} alListo={() => alPasar("otro")} />}
        </div>
      </div>
    </section>
  );
}

const CUANDO = [
  { valor: "1", nombre: "Mañana" },
  { valor: "3", nombre: "En 3 días" },
  { valor: "7", nombre: "En una semana" },
  { valor: "30", nombre: "En un mes" },
  { valor: "", nombre: "No hace falta" },
];
const DIAS = [...CUANDO.filter((c) => c.valor), { valor: "fecha", nombre: "Otra fecha" }];

function OtroDia({ l, hoy, alCrecer, alDeshacer, alListo }: { l: Llamada; hoy: string; /** Salió un campo más. */ alCrecer: () => void; alDeshacer: (f: FormData) => Promise<Resultado>; alListo: () => void }) {
  const [dias, setDias] = useState("3");
  useLayoutEffect(() => {
    if (dias === "fecha") alCrecer();
  }, [dias, alCrecer]);
  return (
    <Formulario accion={guardarSeguimiento} alDeshacer={alDeshacer} alListo={alListo} className="u-clientes-llamada-form" etiqueta="Dejarlo para otro día">
      <input type="hidden" name="cliente" value={l.id} />
      <CampoFichas nombre="dias" etiqueta="¿Cuándo te lo recuerdo?" opciones={DIAS} valor="3" alCambiar={setDias} />
      {dias === "fecha" && <CampoTexto nombre="fecha" etiqueta="Día" tipo="date" minimo={hoy} obligatorio />}
      <BotonEnviar tipo="primario" texto="Recordármelo" pendiente="Guardando…" />
    </Formulario>
  );
}
