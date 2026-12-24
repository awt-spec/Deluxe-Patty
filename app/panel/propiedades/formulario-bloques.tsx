"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ZONAS_CONOCIDAS, normalizarZona, zonaPorNombre } from "@/lib/agenda/zonas";
import { monedaDe } from "@/lib/crm/dinero";
import { almacenSesion } from "@/lib/panel/almacen";
import { claveBorrador } from "@/lib/panel/borrador";
import { ETIQUETA_TIPO, LIMITES, TIPOS } from "@/lib/panel/formularios";
import type { Resultado } from "@/lib/panel/resultado";
import {
  NOMBRE_BLOQUE,
  NOMBRE_MEDIDA,
  comodidadesDe,
  enLaLista,
  estadosPara,
  lugarEnTexto,
  medidasALaVista,
  montoEscrito,
  precioEnTexto,
  precioEscrito,
  precioPorMetro,
  repartirComodidades,
  textoDelCampo,
  tituloSolo,
  zonasQueQuizas,
  type Bloque,
  type CampoCasa,
  type CasaEditable,
  type Escrito,
} from "@/lib/propiedades/datos-casa";
import { lugarDeZona, type Lugar } from "@/lib/sitio/ubicacion";
import { BotonEnviar } from "../boton-enviar";
import { ConservarBorrador } from "../conservar-borrador";
import { CampoArea, CampoDinero, CampoFichas, CampoLista, CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { guardarBloqueCasa } from "./nueva/acciones";
import "./nueva/nueva.css";

// Los datos de una casa en cinco bloques. Cada uno recibe la casa (una fila de `propiedades` o una a medio llenar), pone sus campos y
// sirve suelto dentro de un <Formulario>: los usan Agregar casa y la ficha de la casa, para cambiar un dato en su sitio (EditarBloque).
// Qué significa lo escrito y qué no se puede guardar lo dice lib/propiedades/datos-casa.ts, igual aquí que en el servidor.

/** Lo que se repone sin teclear (un borrador, «Descartar», deshacer) no avisa a React: se vuelve a leer lo que quedó en la caja. */
function useAlReponer(caja: React.RefObject<HTMLElement | null>, leer: () => void, guardado: string) {
  const actual = useRef(leer);
  useEffect(() => {
    actual.current = leer;
  });
  useEffect(() => {
    let reloj = setTimeout(() => actual.current(), 0);
    const otraVez = () => {
      clearTimeout(reloj);
      reloj = setTimeout(() => actual.current(), 0);
    };
    const form = caja.current?.closest("form");
    form?.addEventListener("reset", otraVez);
    return () => {
      clearTimeout(reloj);
      form?.removeEventListener("reset", otraVez);
    };
  }, [caja, guardado]);
}

/** Escribe en un campo como si se hubiera tecleado (con el valor del navegador, para que React se entere). */
const escribirEn = (campo: HTMLInputElement | HTMLTextAreaElement, valor: string) => {
  const clase = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(clase.prototype, "value")?.set?.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
};

/**
 * Mientras se teclea no se corrige: lo que se quiso escribir y las dudas salen al hacer una pausa. Nunca con un botón apretado: el
 * renglón nuevo lo correría de lugar y el toque en «Guardar» se perdería.
 */
function useQuieto() {
  const [quieto, setQuieto] = useState(true);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(reloj.current), []);
  const alTeclear = () => {
    setQuieto(false);
    const mostrar = () => {
      if (document.querySelector("button:active")) reloj.current = setTimeout(mostrar, 200);
      else setQuieto(true);
    };
    clearTimeout(reloj.current);
    reloj.current = setTimeout(mostrar, 700);
  };
  return { quieto, alTeclear };
}

/** «¿Quisiste decir…?», con lo que quizá se quiso escribir para tocarlo. */
function QuizasQuiso({ pregunta = "¿Quisiste decir…?", opciones, alElegir }: { pregunta?: string; opciones: { valor: string; nombre: string }[]; alElegir: (valor: string) => void }) {
  return (
    <>
      <p className="u-casanueva-dice">{pregunta}</p>
      <span className="u-casanueva-sugeridas">
        {opciones.map((o) => (
          <button key={o.valor} type="button" className="u-boton" data-tamano="chico" onClick={() => alElegir(o.valor)}>
            {o.nombre}
          </button>
        ))}
      </span>
    </>
  );
}

/** Vuelve a poner en sus campos lo que se había escrito y todavía no se podía guardar (un precio a medias). */
export function reponerEscrito(form: HTMLFormElement | null | undefined, escrito: Escrito) {
  for (const [nombre, valor] of Object.entries(escrito)) {
    const campo = form?.elements.namedItem(nombre);
    if ((campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement) && campo.value !== valor) escribirEn(campo, valor);
  }
}

/** El precio con su moneda y, debajo, cómo va a quedar: «Así quedará: $450.000». Campos `precio` y `moneda`. */
export function CampoPrecio({ casa, operacion = casa.operacion }: { casa: CasaEditable; operacion?: string | null }) {
  const caja = useRef<HTMLDivElement>(null);
  const guardado = textoDelCampo("precio", casa);
  const monedaGuardada = monedaDe(casa.moneda);
  const [escrito, setEscrito] = useState({ precio: guardado, moneda: monedaGuardada as string });
  const { quieto, alTeclear } = useQuieto();

  const campos = () => ({
    precio: caja.current?.querySelector<HTMLInputElement>('input[name="precio"]'),
    moneda: caja.current?.querySelector<HTMLSelectElement>('select[name="moneda"]'),
  });
  const leer = () => {
    const { precio, moneda } = campos();
    if (precio && moneda) setEscrito({ precio: precio.value, moneda: moneda.value });
  };
  useAlReponer(caja, leer, `${guardado} ${monedaGuardada}`);

  const alEscribir = (e: React.FormEvent) => {
    const { precio, moneda } = campos();
    if (!precio || !moneda) return;
    // "₡95 millones" cambia la moneda elegida; y elegir otra moneda quita el símbolo que decía lo contrario.
    const dicha = montoEscrito(precio.value).moneda;
    if (dicha && dicha !== moneda.value) {
      if (e.target === moneda) precio.value = precio.value.replace(/us\$|[$₡¢]|\b(?:de )?(?:d[oó]lar(?:es)?|col[oó]n(?:es)?)\b/gi, "").trim();
      else moneda.value = dicha;
    }
    leer();
    alTeclear();
  };

  const p = precioEscrito(escrito.precio, escrito.moneda, operacion, casa.id ? { precio: casa.precio ?? null, moneda: casa.moneda ?? null } : null);
  const cambio = escrito.precio !== guardado || escrito.moneda !== monedaGuardada;
  const porMetro = p.tipo === "bien" ? precioPorMetro({ ...casa, operacion, precio: p.valor, moneda: p.moneda }) : null;
  return (
    <div ref={caja} className="u-casanueva-precio" onInput={alEscribir}>
      <CampoDinero
        nombre="precio"
        nombreMoneda="moneda"
        etiqueta={operacion === "alquiler" ? "Renta por mes" : "Precio"}
        valor={guardado}
        moneda={monedaGuardada}
        marcador={operacion === "alquiler" ? "2.800" : "450.000 o 450 mil"}
      />
      <div className="u-casanueva-asi" aria-live="polite" data-tono={p.tipo === "duda" && quieto ? "duda" : undefined}>
        {p.tipo === "bien" && (cambio || porMetro) && (
          <p className="u-casanueva-dice">
            {cambio && (
              <>
                Así quedará: <strong className="u-num">{p.texto}</strong>
              </>
            )}
            {cambio && porMetro && " · "}
            {porMetro}
          </p>
        )}
        {p.tipo === "duda" && quieto && <p className="u-casanueva-dice">{p.motivo}</p>}
        {p.tipo === "mal" && quieto && p.sugerencias.length > 0 && (
          <QuizasQuiso
            opciones={p.sugerencias.map((v) => ({ valor: textoDelCampo("precio", { precio: v }), nombre: precioEnTexto(v, p.moneda, operacion) }))}
            alElegir={(valor) => {
              const { precio } = campos();
              if (!precio) return;
              escribirEn(precio, valor);
              precio.focus();
            }}
          />
        )}
      </div>
    </div>
  );
}

const SIN_LUGAR: Lugar = { provincia: null, canton: null, distrito: null };

/** La zona, de la lista o escrita, con el cantón y la provincia que le tocan. Campos `zona`, `canton`, `distrito` y `provincia`. */
export function CampoZona({ casa, delSitio = false, alCambiar }: { casa: CasaEditable; delSitio?: boolean; alCambiar?: (zona: string) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const guardada = casa.zona ?? "";
  const delaCasa: Lugar = { provincia: casa.provincia ?? null, canton: casa.canton ?? null, distrito: casa.distrito ?? null };
  const [zona, setZona] = useState(guardada);
  const [lugar, setLugar] = useState({ valores: delaCasa, vez: 0 });
  const anterior = useRef(zonaPorNombre(guardada)?.nombre ?? null);
  const { quieto, alTeclear } = useQuieto();
  useAlReponer(caja, () => setZona(caja.current?.querySelector<HTMLInputElement>('input[name="zona"]')?.value ?? ""), `${guardada} ${lugarEnTexto(delaCasa)}`);

  const conocida = zonaPorNombre(zona);
  const desconocida = zona.trim().length > 2 && !enLaLista(zona);
  const quizas = desconocida && quieto ? zonasQueQuizas(zona) : [];
  const alEscribir = (v: string) => {
    setZona(v);
    alTeclear();
    alCambiar?.(v);
    const nombre = zonaPorNombre(v)?.nombre ?? null;
    if (nombre === anterior.current) return;
    anterior.current = nombre;
    // Otra zona, otro lugar: el cantón de antes ya no es. Si vuelve a la que tenía, vuelve su distrito.
    const esLaMisma = normalizarZona(v) === normalizarZona(guardada);
    setLugar((l) => ({ valores: esLaMisma ? delaCasa : nombre ? lugarDeZona(nombre, SIN_LUGAR) : SIN_LUGAR, vez: l.vez + 1 }));
  };
  const donde = conocida ? lugarEnTexto(lugar.valores) : null;
  return (
    <div ref={caja} className="u-casanueva-zona">
      <CampoTexto
        nombre="zona"
        etiqueta="Zona"
        valor={guardada}
        opciones={ZONAS_CONOCIDAS}
        marcador="Escazú, Lindora, Santa Ana…"
        maximo={80}
        alCambiar={alEscribir}
        ayuda={desconocida && quieto && !quizas.length ? "No está en la lista: no se podrá calcular cuánto se tarda en llegar." : undefined}
      />
      <div className="u-casanueva-asi" aria-live="polite">
        {quizas.length > 0 && (
          <QuizasQuiso
            pregunta={quizas.length > 1 ? "Hay más de una con ese nombre. ¿Cuál es?" : undefined}
            opciones={quizas.map((z) => ({ valor: z, nombre: z }))}
            alElegir={(z) => {
              const campo = caja.current?.querySelector<HTMLInputElement>('input[name="zona"]');
              if (!campo) return;
              escribirEn(campo, z);
              campo.focus();
            }}
          />
        )}
      </div>
      {!delSitio && (
        <details className="u-casanueva-lugar" open={(desconocida && quieto && !quizas.length) || undefined}>
          <summary className="u-casanueva-lugar-titulo">{donde ?? "Cantón, distrito y provincia"}</summary>
          <div key={lugar.vez} className="u-campos" data-columnas="3">
            <CampoTexto nombre="canton" etiqueta="Cantón" valor={lugar.valores.canton ?? ""} maximo={80} />
            <CampoTexto nombre="distrito" etiqueta="Distrito" valor={lugar.valores.distrito ?? ""} maximo={80} />
            <CampoTexto nombre="provincia" etiqueta="Provincia" valor={lugar.valores.provincia ?? ""} maximo={80} />
          </div>
        </details>
      )}
    </div>
  );
}

const OPERACIONES = [
  { valor: "venta", nombre: "En venta" },
  { valor: "alquiler", nombre: "En alquiler" },
];
const TIPOS_A_ELEGIR = TIPOS.map((t) => ({ valor: t, nombre: t === "otro" ? "Otra cosa" : ETIQUETA_TIPO[t] }));

/** Venta o alquiler y qué es. `alCambiar`: para que los otros bloques se ajusten (un lote no pide cuartos). */
export function BloqueTipo({ casa, alCambiar }: { casa: CasaEditable; alCambiar?: (c: { operacion?: string; tipo?: string }) => void }) {
  return (
    <div className="u-casanueva-campos">
      <CampoFichas nombre="operacion" etiqueta="¿Se vende o se alquila?" opciones={OPERACIONES} valor={casa.operacion ?? undefined} alCambiar={(operacion) => alCambiar?.({ operacion })} />
      <CampoFichas nombre="tipo" etiqueta="¿Qué es?" opciones={TIPOS_A_ELEGIR} valor={casa.tipo ?? undefined} alCambiar={(tipo) => alCambiar?.({ tipo })} />
    </div>
  );
}

/** Zona y precio. `delSitio`: solo la zona. */
export function BloquePrecio({ casa, operacion = casa.operacion, delSitio = false }: { casa: CasaEditable; operacion?: string | null; delSitio?: boolean }) {
  return (
    <div className="u-casanueva-campos">
      <CampoZona casa={casa} delSitio={delSitio} />
      {!delSitio && <CampoPrecio casa={casa} operacion={operacion} />}
    </div>
  );
}

const MARCADOR_MEDIDA = { habitaciones: "3", banos: "2½", m2_construccion: "220", m2_terreno: "400" } as const;

/** Cuartos, baños y metros: solo los que ese tipo lleva (y los que ya tengan algo guardado). */
export function BloqueMedidas({ casa, tipo = casa.tipo }: { casa: CasaEditable; tipo?: string | null }) {
  return (
    <div className="u-casanueva-dos">
      {medidasALaVista(tipo, casa).map((m) => {
        const enMetros = m === "m2_construccion" || m === "m2_terreno";
        return (
          <CampoTexto
            key={m}
            nombre={m}
            etiqueta={NOMBRE_MEDIDA[m]}
            valor={textoDelCampo(m, casa)}
            marcador={MARCADOR_MEDIDA[m]}
            // El teclado de números no deja escribir "1,5 hectáreas" ni "2 y medio": solo se pide donde no hace falta más.
            modo={m === "habitaciones" ? "numeric" : enMetros ? undefined : "decimal"}
            despues={enMetros ? "m²" : undefined}
            maximo={30}
          />
        );
      })}
    </div>
  );
}

/** Título, descripción y comodidades. `titulo`: el que se pone solo si lo deja vacío (por defecto, el de la casa). */
export function BloqueDescripcion({ casa, tipo = casa.tipo, titulo }: { casa: CasaEditable; tipo?: string | null; titulo?: string }) {
  const { tocadas, otras } = repartirComodidades(tipo, casa.amenidades);
  return (
    <div className="u-casanueva-campos">
      <CampoTexto nombre="titulo" etiqueta="Título" opcional valor={casa.titulo ?? ""} marcador={titulo ?? tituloSolo({ ...casa, tipo, titulo: null })} maximo={LIMITES.titulo} />
      <CampoArea
        nombre="descripcion"
        etiqueta="Descripción"
        valor={casa.descripcion ?? ""}
        renglones={5}
        maximo={LIMITES.descripcion}
        ayuda="Lo que no esté aquí se confirma contigo: la cuota, si aceptan mascotas, el año…"
      />
      <CampoFichas nombre="comodidad" etiqueta="Comodidades" varias opciones={comodidadesDe(tipo).map((c) => ({ valor: c, nombre: c.charAt(0).toUpperCase() + c.slice(1) }))} valor={tocadas} />
      <CampoArea nombre="amenidades" etiqueta="Otras comodidades" valor={otras.join("\n")} renglones={2} marcador="2 parqueos techados, rancho con parrilla…" ayuda="Separadas con comas o una por renglón." />
    </div>
  );
}

/** Código, estado y enlace. `codigoLibre`: el que se pone solo si lo deja vacío. `delSitio`: solo el estado. */
export function BloqueOtros({ casa, operacion = casa.operacion, codigoLibre, delSitio = false }: { casa: CasaEditable; operacion?: string | null; codigoLibre?: string; delSitio?: boolean }) {
  const estado = <CampoLista nombre="estado" etiqueta="Estado" opciones={estadosPara(operacion, casa.estado)} valor={casa.estado ?? "activa"} />;
  if (delSitio) return estado;
  return (
    <div className="u-casanueva-campos">
      <div className="u-campos" data-columnas="2">
        <CampoTexto nombre="codigo" etiqueta="Código" opcional={!!codigoLibre} valor={casa.codigo ?? ""} marcador={codigoLibre ?? "P-014"} maximo={40} />
        {estado}
      </div>
      <CampoTexto nombre="url_e24" etiqueta="Enlace en Encuentra24" opcional valor={casa.url_e24 ?? ""} marcador="www.encuentra24.com/…" modo="url" maximo={500} />
    </div>
  );
}

/** ¿Ese bloque se puede cambiar aquí? De una casa que viene del sitio, solo la zona y el estado. */
export const seCambiaAqui = (bloque: Bloque, delSitio: boolean): boolean => !delSitio || bloque === "precio" || bloque === "otros";

/**
 * Un bloque para cambiarlo en su sitio: los campos con «Guardar» y «Cancelar» (también con Escape). Al guardar sale el aviso con «Deshacer»
 * y `alListo`. `solo`: del bloque de zona y precio, uno de los dos. `enfocar`: el campo donde se empieza. `escrito`: lo que ya se había
 * escrito y no se pudo guardar. `accion`: por defecto guarda la casa (guardarBloqueCasa).
 */
export function EditarBloque({
  casa,
  bloque,
  solo,
  enfocar,
  escrito,
  codigoLibre,
  delSitio = false,
  accion = guardarBloqueCasa,
  alListo,
  alCancelar,
  boton = "Guardar",
}: {
  casa: CasaEditable;
  bloque: Bloque;
  solo?: "zona" | "precio";
  /** En qué campo se empieza (el dato que se tocó). Por defecto, el primero. */
  enfocar?: CampoCasa;
  escrito?: Escrito;
  /** De una casa que todavía no existe: el código que se le pone si lo deja vacío. */
  codigoLibre?: string;
  delSitio?: boolean;
  accion?: (f: FormData) => Promise<Resultado>;
  alListo?: () => void;
  alCancelar?: () => void;
  boton?: string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const nombre = `casa-${casa.id ?? "nueva"}-${solo ?? bloque}`;
  const clave = claveBorrador(usePathname(), nombre);
  const olvidar = () => {
    try {
      almacenSesion()?.removeItem(clave);
    } catch {
      // Sin almacén no hay borrador que olvidar.
    }
  };
  const cancelar = () => {
    olvidar();
    alCancelar?.();
  };
  const alEmpezar = useRef({ enfocar: enfocar === "amenidades" ? "comodidad" : enfocar, escrito });
  useEffect(() => {
    if (alEmpezar.current.escrito) reponerEscrito(caja.current?.querySelector("form"), alEmpezar.current.escrito);
    const campos = [...(caja.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input:not([type='hidden']), select, textarea") ?? [])];
    const elegible = (c: Element) => !(c instanceof HTMLInputElement) || c.type !== "radio" || c.checked;
    // En «Zona y precio» el precio va con su moneda delante: se empieza en la cifra, no en el selector.
    const primero = campos.find((c) => c.name === alEmpezar.current.enfocar && elegible(c)) ?? campos.find((c) => c instanceof HTMLInputElement && elegible(c)) ?? campos[0];
    primero?.focus();
  }, []);
  const campos = {
    tipo: () => <BloqueTipo casa={casa} />,
    precio: () => (solo === "zona" ? <CampoZona casa={casa} delSitio={delSitio} /> : solo === "precio" ? <CampoPrecio casa={casa} /> : <BloquePrecio casa={casa} delSitio={delSitio} />),
    medidas: () => <BloqueMedidas casa={casa} />,
    descripcion: () => <BloqueDescripcion casa={casa} />,
    otros: () => <BloqueOtros casa={casa} codigoLibre={codigoLibre} delSitio={delSitio} />,
  }[bloque];
  return (
    <div
      ref={caja}
      className="u-casanueva-editar"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !alCancelar) return;
        // Solo se cierra esto, no la hoja donde esté.
        e.preventDefault();
        e.stopPropagation();
        cancelar();
      }}
    >
      <Formulario
        accion={accion}
        alDeshacer={accion}
        alListo={() => {
          olvidar();
          alListo?.();
        }}
        className="u-casanueva-campos"
        etiqueta={`Cambiar ${NOMBRE_BLOQUE[bloque].toLowerCase()}`}
      >
        {casa.id && <input type="hidden" name="id" value={casa.id} />}
        <input type="hidden" name="bloque" value={bloque} />
        <ConservarBorrador nombre={nombre} />
        {campos()}
        <div className="u-campos-pie">
          <BotonEnviar tipo="primario" texto={boton} pendiente="Guardando…" />
          {alCancelar && (
            <button type="button" className="u-boton" onClick={cancelar}>
              Cancelar
            </button>
          )}
        </div>
      </Formulario>
    </div>
  );
}
