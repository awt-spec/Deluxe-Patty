"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { telefonoBonito } from "@/lib/crm/perfil";
import { MAX_FOTOS_PROPUESTA, mensajePropuesta } from "@/lib/crm/propuestas";
import { aQuien } from "@/lib/panel/chat-reglas";
import { LIMITES } from "@/lib/panel/texto-libre";
import { anclaDeCasa, conEscrito, listaDeCodigos, parDe, siguienteDe, textosPorChat, type CasaDeRevisar, type ClienteDeCasa, type Escritos } from "@/lib/panel/revisar-reglas";
import { BotonEnviar } from "../boton-enviar";
import { EnlaceWhatsApp } from "../conversaciones/enlace-whatsapp";
import { IconoAlerta, IconoCasa, IconoCheck, IconoDesplegar } from "../iconos";
import { Miniatura } from "../miniatura";
import { CampoArea } from "../ui/campos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Formulario } from "../ui/formulario";
import { BotonEnlace, ChipEtapa, FotoRedonda, Nota, Tarjeta, Vacio } from "../ui/piezas";
import { seguirEnLoNuevo } from "../ui/ver-mas";
import { useAncla } from "./ancla";
import { cerrarTeclado, useDudaLeida, useUnaVez, type Accion } from "./envio";
import { useGuardado } from "./guardado";

// Casas para tus clientes: cada casa nueva una vez, con todos a los que les sirve y por qué. El mensaje llega plegado y se abre uno a
// la vez. «Abrir WhatsApp» no da nada por mandado: al volver se pregunta.

export interface AccionesCasas {
  enviar: Accion;
  mandada: Accion;
  descartar: Accion;
  deshacer: Accion;
}

/** Con cinco clientes o menos no se esconde a nadie. */
const CLIENTES_A_LA_VISTA = 4;
const NADIE: string[] = [];
const NADA_ESCRITO: Escritos = {};

export function Casas({ casas, yo, acciones }: { casas: CasaDeRevisar[]; yo: string | null; acciones: AccionesCasas }) {
  const pares = casas.flatMap((c) => c.clientes.map((x) => parDe(x.id, c.casa.id)));
  const [abiertas, setAbiertas] = useGuardado("revisar-casas-abiertas", listaDeCodigos, NADIE);
  const recordar = (par: string, si: boolean) => setAbiertas((a) => (si ? [...a.filter((x) => x !== par), par].slice(-100) : a.includes(par) ? a.filter((x) => x !== par) : a));
  // Lo que ella cambió en cada mensaje se queda aunque lo cierre o el teléfono cierre la pestaña mientras está en WhatsApp.
  const [escritos, setEscritos] = useGuardado("revisar-casas-escritos", textosPorChat, NADA_ESCRITO);
  /** Cuál mensaje está abierto: uno a la vez. */
  const [escribiendo, setEscribiendo] = useState<string | null>(null);
  /** Lo que ella abrió o plegó en el teléfono, por casa. Vive aquí: si «Deshacer» trae de vuelta una casa entera, llega como estaba. */
  const [tocadas, setTocadas] = useState<Record<string, boolean>>({});
  const [salio, setSalio] = useState<{ par: string; antes: string[]; alto: number } | null>(null);
  const yaFue = useRef<typeof salio>(null);

  // Al salir una fila, el foco pasa a la que sigue sin mover la pantalla: si se pierde, el teclado vuelve al principio de la página.
  useEffect(() => {
    if (!salio || yaFue.current === salio || pares.includes(salio.par)) return;
    yaFue.current = salio;
    if (document.activeElement && document.activeElement !== document.body) return;
    const sigue = siguienteDe(salio.antes, pares, salio.par);
    const fila = sigue && document.getElementById(`revisar-${sigue}`);
    const casa = fila && fila.closest("[data-casa]")?.querySelector<HTMLElement>("[aria-expanded]");
    (fila && fila.offsetParent ? fila : casa || document.getElementById("revisar-casas"))?.focus({ preventScroll: true });
  });

  // Al salir la de más abajo la página se acorta y la pantalla sube. Si «Deshacer» la trae de vuelta, queda donde estaba.
  useLayoutEffect(() => {
    if (!salio || yaFue.current !== salio || !pares.includes(salio.par)) return;
    yaFue.current = null;
    window.scrollTo({ top: salio.alto, behavior: "instant" });
  });

  const resuelta = (par: string) => {
    recordar(par, false);
    setSalio({ par, antes: pares, alto: window.scrollY });
    setEscribiendo((e) => (e === par ? null : e));
  };

  if (casas.length === 0)
    return (
      <Tarjeta sinRelleno>
        <div id="revisar-casas" tabIndex={-1} className="u-revisar-nada">
          <Vacio Icono={IconoCasa} titulo="Ninguna casa por mandar" accion={<BotonEnlace href="/panel/propiedades/nueva">Agregar una casa</BotonEnlace>}>
            Cuando entre una casa que calce con lo que busca un cliente, sale aquí.
          </Vacio>
        </div>
      </Tarjeta>
    );

  return (
    <ul className="u-revisar-casas" id="revisar-casas" tabIndex={-1} aria-label="Casas nuevas y a quién le sirven">
      {casas.map((c) => (
        <Casa key={c.casa.id} c={c} sola={casas.length === 1} tocada={tocadas[c.casa.id]} alTocar={(si) => setTocadas((t) => ({ ...t, [c.casa.id]: si }))}>
          {(x) => {
            const par = parDe(x.id, c.casa.id);
            return (
              <Cliente
                key={par}
                par={par}
                c={x}
                casa={c.casa}
                yo={yo}
                acciones={acciones}
                escrito={escritos[par]}
                alEscribir={(texto) => setEscritos((e) => conEscrito(e, par, texto))}
                abierto={escribiendo === par}
                abrir={(si) => setEscribiendo(si ? par : null)}
                pregunta={abiertas.includes(par)}
                preguntar={(si) => recordar(par, si)}
                alResolver={() => resuelta(par)}
              />
            );
          }}
        </Casa>
      ))}
    </ul>
  );
}

function Casa({
  c,
  sola,
  tocada,
  alTocar,
  children,
}: {
  c: CasaDeRevisar;
  sola: boolean;
  tocada: boolean | undefined;
  alTocar: (abierta: boolean) => void;
  children: (x: ClienteDeCasa) => React.ReactNode;
}) {
  const { casa, clientes } = c;
  const pedida = useAncla() === `#${anclaDeCasa(casa.id)}`;
  // En el teléfono cada casa llega plegada, menos la que se pidió desde Inicio; en la computadora se ven todas abiertas.
  const abierta = tocada ?? (sola || pedida);
  const [todos, setTodos] = useState(false);
  const lista = useId();
  const visibles = todos || clientes.length <= CLIENTES_A_LA_VISTA + 1 ? clientes : clientes.slice(0, CLIENTES_A_LA_VISTA);
  const aCuantos = clientes.length === 1 ? `Le sirve a ${aQuien(clientes[0]!)}` : `Le sirve a ${clientes.length} clientes`;
  return (
    <li id={anclaDeCasa(casa.id)} className="u-tarjeta u-revisar-casa" data-casa={casa.id} data-abierta={abierta ? "si" : undefined}>
      <div className="u-revisar-casa-cabeza">
        <span className="u-revisar-casa-foto">{casa.foto ? <Miniatura src={casa.foto} ancho={320} loading="lazy" /> : <IconoCasa tamano={26} />}</span>
        <div className="u-revisar-casa-texto">
          <h2 className="u-revisar-casa-titulo">
            <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-revisar-casa-enlace u-solo-pc">
              {casa.titulo}
            </EnlaceRapido>
            <span className="u-solo-tel">{casa.titulo}</span>
          </h2>
          <span className="u-revisar-casa-datos">
            <strong className="u-num">{c.precio}</strong>
            {c.datos.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </span>
          <span className="u-revisar-casa-pie">
            <span className="u-revisar-casa-cuantos">{aCuantos}</span>
            <span className="u-suave">Entró {c.entro}</span>
          </span>
        </div>
        <button type="button" className="u-boton-icono u-revisar-casa-flecha u-solo-tel" aria-expanded={abierta} aria-controls={lista} aria-label={`${casa.titulo}. ${aCuantos}`} onClick={() => alTocar(!abierta)}>
          <IconoDesplegar tamano={18} />
        </button>
      </div>
      <div className="u-revisar-casa-gente" id={lista}>
        <ul className="u-revisar-clientes" aria-label={`A quién le sirve ${casa.titulo}`}>
          {visibles.map(children)}
        </ul>
        {visibles.length < clientes.length && (
          <div className="u-revisar-casa-mas">
            <button
              type="button"
              className="u-enlace"
              onClick={(e) => {
                seguirEnLoNuevo(e);
                setTodos(true);
              }}
            >
              Ver los otros {clientes.length - visibles.length}
            </button>
          </div>
        )}
        <div className="u-revisar-casa-mas u-solo-tel">
          <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-enlace">
            Ver la casa
          </EnlaceRapido>
        </div>
      </div>
    </li>
  );
}

function Cliente({
  par,
  c,
  casa,
  yo,
  acciones,
  escrito,
  alEscribir,
  abierto,
  abrir,
  pregunta,
  preguntar,
  alResolver,
}: {
  par: string;
  c: ClienteDeCasa;
  casa: CasaDeRevisar["casa"];
  yo: string | null;
  acciones: AccionesCasas;
  escrito: string | undefined;
  alEscribir: (texto: string) => void;
  abierto: boolean;
  abrir: (si: boolean) => void;
  /** Se le abrió WhatsApp y falta saber si se le mandó. */
  pregunta: boolean;
  preguntar: (si: boolean) => void;
  alResolver: () => void;
}) {
  const nombre = c.nombre ?? telefonoBonito(c.telefono);
  const corto = aQuien(c);
  const texto = escrito ?? mensajePropuesta(c, casa, { nombre_contacto: yo }, { yaHablan: !c.cerrada });
  const quien = (
    <>
      <input type="hidden" name="contacto" value={c.id} />
      <input type="hidden" name="casa" value={casa.id} />
    </>
  );
  const enWhatsApp = (clase: string) => (
    <EnlaceWhatsApp telefono={c.telefono} texto={texto} alAbrir={() => setTimeout(() => preguntar(true))} className={clase}>
      <span className="u-solo-pc">Abrir WhatsApp</span>
      <span className="u-solo-tel">WhatsApp</span>
      <span className="u-oculto"> con {nombre}</span>
    </EnlaceWhatsApp>
  );
  return (
    <li className="u-revisar-cliente" id={`revisar-${par}`} tabIndex={-1} data-abierto={abierto ? "si" : undefined}>
      <FotoRedonda nombre={c.nombre} telefono={c.telefono} />
      <div className="u-revisar-cliente-quien">
        <EnlaceRapido href={`/panel/clientes/${c.id}`} className="u-revisar-cliente-nombre">
          <span className="u-revisar-dos-renglones">{nombre}</span>
        </EnlaceRapido>
        <ChipEtapa etapa={c.etapa} />
      </div>
      {c.repetido && (
        <div className="u-revisar-cliente-telefono">
          {telefonoBonito(c.telefono)}
          <span className="u-revisar-cliente-repetido">Hay otro cliente con este nombre</span>
        </div>
      )}
      {c.porque.length > 0 && (
        <ul className="u-revisar-porque" aria-label={`Por qué le sirve a ${corto}`}>
          {c.porque.map((p) => (
            <li key={p.texto} className="u-revisar-porque-razon" data-ojo={p.ojo ? "si" : undefined}>
              {p.ojo ? <IconoAlerta tamano={15} /> : <IconoCheck tamano={15} />}
              <span>{p.texto}</span>
            </li>
          ))}
        </ul>
      )}
      {pregunta ? (
        <div className="u-revisar-pregunta" role="group" aria-label={`Sobre el mensaje a ${corto}`}>
          <strong>¿Se la mandaste a {corto}?</strong>
          <Formulario accion={acciones.mandada} alDeshacer={acciones.deshacer} alListo={alResolver}>
            {quien}
            <BotonEnviar tipo="suave" chico texto="Sí, ya se la mandé" pendiente="Anotando…" />
          </Formulario>
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => preguntar(false)}>
            Todavía no
          </button>
        </div>
      ) : abierto ? (
        <Mensaje
          corto={corto}
          texto={texto}
          cerrada={c.cerrada}
          conFotos={!!casa.foto}
          accion={acciones.enviar}
          alEscribir={alEscribir}
          alCerrar={() => {
            abrir(false);
            requestAnimationFrame(() => document.getElementById(`revisar-${par}`)?.querySelector<HTMLElement>("[data-abre]")?.focus({ preventScroll: true }));
          }}
          alResolver={alResolver}
          enWhatsApp={enWhatsApp}
        >
          {quien}
        </Mensaje>
      ) : (
        <div className="u-revisar-cliente-acciones">
          {c.cerrada && enWhatsApp("u-boton u-revisar-boton u-revisar-boton-suave")}
          <button type="button" className="u-boton u-revisar-boton" data-tipo={c.cerrada ? undefined : "suave"} data-abre onClick={() => abrir(true)}>
            {c.cerrada ? "Ver mensaje" : "Mandársela"}
            <span className="u-oculto"> a {nombre}</span>
          </button>
          {!c.cerrada && enWhatsApp("u-boton u-revisar-boton")}
          <Formulario accion={acciones.descartar} alDeshacer={acciones.deshacer} alListo={alResolver} className="u-revisar-no">
            {quien}
            <BotonEnviar tipo="liso" className="u-revisar-boton" texto={<>No le sirve<span className="u-oculto"> a {nombre}</span></>} pendiente="Un momento…" />
          </Formulario>
        </div>
      )}
    </li>
  );
}

/** El mensaje, para leerlo y cambiarlo antes de mandarlo. */
function Mensaje({
  corto,
  texto,
  cerrada,
  conFotos,
  accion,
  alEscribir,
  alCerrar,
  alResolver,
  enWhatsApp,
  children,
}: {
  corto: string;
  texto: string;
  cerrada: string | null;
  conFotos: boolean;
  accion: Accion;
  alEscribir: (t: string) => void;
  alCerrar: () => void;
  alResolver: () => void;
  enWhatsApp: (clase: string) => React.ReactNode;
  children: React.ReactNode;
}) {
  const mandar = useDudaLeida(useUnaVez(accion));
  const [inicial] = useState(texto);
  const caja = useRef<HTMLDivElement>(null);
  // Con el dedo no se entra a la caja: el teclado taparía el mensaje y «Mandar».
  useEffect(() => {
    const conDedo = window.matchMedia("(pointer: coarse)").matches;
    (conDedo ? caja.current : caja.current?.querySelector("textarea"))?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="u-revisar-mensaje" ref={caja} tabIndex={-1} onInput={(e) => e.target instanceof HTMLTextAreaElement && alEscribir(e.target.value)}>
      <Formulario
        accion={(f) => {
          cerrarTeclado();
          return mandar(f);
        }}
        alListo={alResolver}
        className="u-revisar-mensaje-caja"
        etiqueta={`Mensaje para ${corto}`}
      >
        {children}
        {cerrada && <Nota tono="ambar">{cerrada}</Nota>}
        <CampoArea
          nombre="texto"
          etiqueta={`Mensaje para ${corto}`}
          valor={inicial}
          renglones={Math.min(12, inicial.split("\n").length + 1)}
          maximo={LIMITES.mensajeCliente}
          ayuda={cerrada ? undefined : conFotos ? `Van también hasta ${MAX_FOTOS_PROPUESTA} fotos de la casa.` : "Esta casa no tiene fotos: va solo el texto."}
        />
        <div className="u-campos-pie">
          {!cerrada && <BotonEnviar tipo="primario" texto="Mandar" pendiente="Mandando…" ariaLabel={`Mandar a ${corto}`} />}
          {enWhatsApp(cerrada ? "u-boton u-revisar-boton-verde" : "u-boton")}
          <button type="button" className="u-boton" data-tipo="liso" onClick={alCerrar}>
            Cerrar
          </button>
        </div>
      </Formulario>
    </div>
  );
}
