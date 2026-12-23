"use client";

import { unstable_rethrow, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { aQuien } from "@/lib/panel/chat-reglas";
import type { Contacto, Tarjeta as Espera } from "@/lib/panel/pendientes";
import { abrirEnFila, conEscrito, cuantoBaja, listaDeCodigos, textosPorChat, type Escritos } from "@/lib/panel/revisar-reglas";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { sinEscritos } from "../conversaciones/caja-reglas";
import { IconoDesplegar, IconoFlecha } from "../iconos";
import { avisar, avisarFalla } from "../ui/aviso-flotante";
import { Hoja } from "../ui/hoja";
import { Enlace, Nota } from "../ui/piezas";
import { Atender, type AccionesChat } from "./atender";
import { Cola } from "./cola";
import { cerrarTeclado, conLaBarraPuesta, type Accion } from "./envio";
import { useGuardado } from "./guardado";
import { Sobre } from "./sobre";

// Por revisar: quiénes esperan y, de uno en uno, lo que hay que contestarles. Al resolver a una persona se abre la que sigue sin recargar;
// lo que se deja a medio escribir se queda, aunque se pase a otra o se cierre la pestaña.

const NADA_ESCRITO: Escritos = {};
const NADIE: string[] = [];

const tramo = (e: Element) => {
  const { top, bottom } = e.getBoundingClientRect();
  return { arriba: top, abajo: bottom };
};

/** Al abrir a alguien se ve lo último que dijo y los botones, aunque la ventana sea chica. */
function acomodar(aqui: HTMLElement) {
  const estilo = getComputedStyle(aqui);
  const { arriba } = tramo(aqui);
  const tope = arriba - parseFloat(estilo.scrollMarginTop);
  const dicho = aqui.querySelector(".u-revisar-dicho");
  const pie = aqui.querySelector(".u-revisar-pie");
  let baja = 0;
  // Su principio quedó más arriba de lo que se ve: se vuelve ahí.
  if (arriba < 0) baja = tope;
  else if (dicho && pie)
    baja = cuantoBaja({
      // La caja monta 1 px sobre lo de arriba: el borde es uno solo.
      dicho: tramo(dicho).abajo - 1,
      pie: tramo(pie),
      libre: window.innerHeight - parseFloat(getComputedStyle(pie).bottom),
      tope,
      barra: parseFloat(estilo.getPropertyValue("--u-barra-alto")),
      cabecera: [...document.querySelectorAll(".u-revisar .u-cabecera a, .u-revisar-pestanas, .u-revisar-paso button")].map(tramo),
    });
  if (baja) window.scrollBy({ top: baja, behavior: "instant" });
}

export function PorRevisar({
  tarjetas,
  total,
  elegida: primera,
  yaNoEspera,
  repetidos,
  nada,
  ahora: iso,
  zona,
  asistente,
  acciones,
}: {
  tarjetas: Espera[];
  total: number;
  elegida: string | null;
  yaNoEspera: Contacto | null;
  /** De los que esperan, quienes se llaman igual que otro de sus clientes. */
  repetidos: string[];
  /** Lo que se ve cuando nadie espera. */
  nada: React.ReactNode;
  ahora: string;
  zona: string;
  asistente: string;
  acciones: AccionesChat;
}) {
  const ahora = new Date(iso);
  const pedida = useSearchParams().get("chat");
  const [fila, setFila] = useState<{ tarjetas: Espera[]; pedida: string | null; elegida: string | null; seFue: Contacto | null }>({ tarjetas, pedida, elegida: primera, seFue: yaNoEspera });
  const [tocada, setTocada] = useState<string | null>(null);
  /** A quién se vuelve al deshacer: se abre cuando ya está otra vez en la fila. */
  const [volver, setVolver] = useState<string | null>(null);
  const [viendoFila, setViendoFila] = useState(false);
  const [escritos, setEscritos] = useGuardado("revisar-escritos", textosPorChat, NADA_ESCRITO);
  /** En cada chat, la última respuesta que corrigió: si al volver ya es otra, se queda lo suyo y se le ofrece la nueva. */
  const [corregidas, setCorregidas] = useGuardado("revisar-corregidas", textosPorChat, NADA_ESCRITO);
  const corregir = (id: string, clave: string) => setCorregidas((c) => (c[id] === clave ? c : conEscrito(c, id, clave)));
  const [salieron, setSalieron] = useGuardado("revisar-salieron", listaDeCodigos, NADIE);
  const caja = useRef<HTMLDivElement>(null);

  if (fila.tarjetas !== tarjetas || fila.pedida !== pedida) {
    const cambio = abrirEnFila({ ids: fila.tarjetas.map((t) => t.id), pedida: fila.pedida, elegida: fila.elegida }, { ids: tarjetas.map((t) => t.id), pedida }, tocada);
    const quien = cambio?.seFue ?? null;
    const suya = fila.tarjetas.find((t) => t.id === quien);
    setFila({
      tarjetas,
      pedida,
      elegida: cambio ? cambio.elegida : fila.elegida,
      seFue: !cambio ? fila.seFue : suya ? { ...suya.cliente, id: suya.id } : yaNoEspera?.id === quien ? yaNoEspera : null,
    });
  }

  if (volver && tarjetas.some((t) => t.id === volver)) {
    setVolver(null);
    setFila((f) => ({ ...f, elegida: volver, seFue: null }));
  }

  const i = tarjetas.findIndex((t) => t.id === fila.elegida);
  const t = tarjetas[i] ?? null;
  const abierta = t?.id ?? null;
  const elegir = (id: string) => {
    setVolver(null);
    setFila((f) => ({ ...f, elegida: id, seFue: null }));
  };

  // Al cambiar de persona: la dirección queda al día (volver o recargar abre a la misma), el foco no se pierde y la pantalla se acomoda.
  // Al llegar solo se acomoda si venía a contestarle a ella, y si no volvió con «atrás» a donde estaba.
  const anterior = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (anterior.current === abierta) return;
    const llega = anterior.current === undefined;
    anterior.current = abierta;
    const aqui = caja.current;
    // Está viendo las casas: que alguien deje de esperar no la trae para acá.
    if (!aqui?.offsetParent) return;
    if (llega) {
      if (abierta && abierta === pedida)
        requestAnimationFrame(() => {
          if (!window.scrollY) acomodar(aqui);
        });
      return;
    }
    window.history.replaceState(null, "", `/panel/revisar?ver=respuestas${abierta ? `&chat=${abierta}` : ""}`);
    if (!document.activeElement || document.activeElement === document.body) aqui.querySelector<HTMLElement>("[data-titulo]")?.focus({ preventScroll: true });
    // Un momento después: primero la pantalla se queda donde estaba (ui/sin-saltar.tsx).
    requestAnimationFrame(() => conLaBarraPuesta(() => acomodar(aqui)));
  }, [abierta, pedida]);

  // A quien ya no espera se le contestó por otro lado: si vuelve a escribir, lo que ella llevaba a medias era para otra cosa.
  useEffect(() => {
    if (tarjetas.length === total) setCorregidas((c) => sinEscritos(c, Object.keys(c).filter((id) => !tarjetas.some((t) => t.id === id))));
  }, [tarjetas, total, setCorregidas]);

  const accionesDe = ({ id, tipo, cliente, propuesta }: Espera): AccionesChat => {
    const cajas = [id, propuesta?.mensaje ?? null, corregidas[id] ?? null];
    /** Si ya pasó a otra persona, el motivo no tiene dónde salir: va en el aviso de abajo, con su nombre. */
    const yaPaso = () => !document.getElementById(`atender-${id}`);
    const conNombre = (motivo: string) => `${mayuscula(aQuien(cliente))}: ${motivo}`;
    const suya =
      (accion: Accion, olvida = true): Accion =>
      async (f) => {
        setTocada(id);
        cerrarTeclado();
        try {
          const r = await accion(f);
          if (!r.ok) {
            if (yaPaso()) avisar({ texto: conNombre(r.error), tono: "mal" });
            return r;
          }
          // La respuesta que venga después ya será para otra cosa.
          setCorregidas((c) => sinEscritos(c, [id]));
          if (olvida) {
            // Resuelta: lo escrito y la pregunta de «¿ya le contestaste?» sobran.
            setEscritos((e) => sinEscritos(e, cajas));
            setSalieron((s) => (s.includes(id) ? s.filter((x) => x !== id) : s));
          }
          return r;
        } catch (e) {
          // Una redirección o la sesión vencida siguen su camino.
          unstable_rethrow(e);
          if (yaPaso()) avisarFalla(e, conNombre("no se pudo guardar. Vuelve a intentarlo."));
          throw e;
        }
      };
    return {
      // A quien quiere hablar, mandarle la que sugirió la asistente no lo resuelve: lo que ella llevaba escrito se queda.
      aprobar: suya(acciones.aprobar, tipo === "respuesta"),
      // Deshacer la trae de vuelta con lo que ella le había cambiado.
      descartar: suya(acciones.descartar, false),
      escribir: suya(acciones.escribir),
      atendido: suya(acciones.atendido),
      yoLeEscribo: suya(acciones.yoLeEscribo),
      deshacer: async (f) => {
        const r = await acciones.deshacer(f);
        if (r.ok) setVolver(id);
        return r;
      },
    };
  };

  const cola = (alElegir: (id: string) => void) => <Cola tarjetas={tarjetas} elegida={abierta} repetidos={repetidos} total={total} ahora={ahora} zona={zona} alElegir={alElegir} />;

  return (
    <div className="u-revisar-respuestas" data-sola={tarjetas.length < 2 ? "si" : undefined}>
      <p className="u-oculto" role="status">
        {tarjetas.length === 0 ? "Nadie por revisar" : tarjetas.length === 1 ? "Queda 1 por revisar" : `Quedan ${tarjetas.length} por revisar`}
      </p>
      {tarjetas.length > 1 && <div className="u-tarjeta u-revisar-cola u-solo-pc">{cola(elegir)}</div>}
      {t && tarjetas.length > 1 && (
        <nav className="u-revisar-paso u-solo-tel" aria-label="Quiénes esperan">
          <button type="button" className="u-boton-icono u-revisar-paso-atras" disabled={i === 0} aria-label="La persona de antes" onClick={() => elegir(tarjetas[i - 1]!.id)}>
            <IconoFlecha tamano={20} />
          </button>
          <button type="button" className="u-boton u-revisar-paso-cual" data-tipo="liso" onClick={() => setViendoFila(true)}>
            {i + 1} de {tarjetas.length}
            <span className="u-oculto">. Ver a todos los que esperan</span>
            <IconoDesplegar tamano={16} />
          </button>
          <button type="button" className="u-boton-icono" disabled={i === tarjetas.length - 1} aria-label="La persona que sigue" onClick={() => elegir(tarjetas[i + 1]!.id)}>
            <IconoFlecha tamano={20} />
          </button>
        </nav>
      )}
      <div className="u-revisar-detalle" ref={caja}>
        {fila.seFue && (
          <Nota>
            {mayuscula(aQuien(fila.seFue))} ya no espera nada. <Enlace href={`/panel/conversaciones/${fila.seFue.id}`}>Ver su chat</Enlace>
          </Nota>
        )}
        {t ? (
          <div className="u-revisar-dos">
            <Atender
              key={t.id}
              t={t}
              ahora={ahora}
              zona={zona}
              asistente={asistente}
              repetido={repetidos.includes(t.cliente.id)}
              escritos={escritos}
              alEscribir={(clave, texto) => {
                setEscritos((e) => conEscrito(e, clave, texto));
                corregir(t.id, clave);
              }}
              corregia={corregidas[t.id]}
              alCorregir={(clave) => corregir(t.id, clave)}
              salio={salieron.includes(t.id)}
              alSalir={(si) => setSalieron((s) => [...s.filter((x) => x !== t.id), ...(si ? [t.id] : [])].slice(-50))}
              acciones={accionesDe(t)}
            />
            <Sobre key={`sobre-${t.id}`} t={t} ahora={ahora} zona={zona} />
          </div>
        ) : (
          nada
        )}
      </div>
      <Hoja abierta={viendoFila} alCerrar={() => setViendoFila(false)} titulo="Por revisar">
        {cola((id) => {
          setViendoFila(false);
          elegir(id);
        })}
      </Hoja>
    </div>
  );
}
