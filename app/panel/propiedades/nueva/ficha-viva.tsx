"use client";

import { useRef, useState } from "react";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { altaVacia, corregir, hayAlgo, type Alta } from "@/lib/propiedades/contar-casa";
import {
  bloqueDe,
  datosDeLaCasa,
  enPalabras,
  esBloque,
  escritoDeLaFicha,
  escritoEnFormulario,
  esencialesQueFaltan,
  estadosPara,
  leerBloque,
  precioPorMetro,
  progresoDe,
  tituloSolo,
  type Bloque,
  type CampoCasa,
  type CasaEditable,
  type DatoCasa,
} from "@/lib/propiedades/datos-casa";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAlerta, IconoFlecha, IconoLapiz } from "../../iconos";
import { Formulario } from "../../ui/formulario";
import { Medidor, Nota } from "../../ui/piezas";
import { EditarBloque } from "../formulario-bloques";
import { completarCasa, crearCasa } from "./acciones";
import type { CambiarAlta } from "./en-curso";

// «Así va la ficha»: qué tiene, qué falta y cada dato para corregirlo tocándolo. En la conversación se cambia aquí mismo; en la ficha
// completa, lleva a su campo.

/** El dato que se está cambiando aquí mismo y, si vino de un intento de guardar, por qué no se pudo. */
interface Tocado {
  campo: CampoCasa;
  motivo?: string;
}

const SOLO: Partial<Record<CampoCasa, "zona" | "precio">> = { zona: "zona", precio: "precio" };

export function FichaViva({ alta, codigo, alTocar, tocado = null, editor }: { alta: Alta; codigo: string; alTocar: (campo: CampoCasa) => void; tocado?: CampoCasa | null; /** Los campos del dato tocado, en su lugar. */ editor?: React.ReactNode }) {
  const { casa, sueltos } = alta;
  const abierto = tocado && bloqueDe(tocado);
  // Antes de empezar nada «falta»: lo importante se marca cuando ya hay algo.
  const empezada = hayAlgo(alta);
  const datos = new Map(datosDeLaCasa(casa).map((d) => [d.clave, d]));
  const medidas = (["habitaciones", "banos", "m2_construccion", "m2_terreno"] as const).filter((m) => datos.has(m));
  const pieza = (clave: DatoCasa["clave"], extra: { detalle?: string | null; ancho?: boolean } = {}) => {
    const d = datos.get(clave);
    if (!d) return null;
    // Lo que quedó a medio escribir se ve tal como está, para terminarlo.
    const aMedias = d.texto === null ? sueltos[clave] : undefined;
    const detalle = aMedias ? "Así no se puede guardar" : d.texto !== null && extra.detalle;
    return (
      <button key={clave} type="button" className="u-casanueva-pieza" data-campo={clave} data-ancho={extra.ancho ? "todo" : undefined} data-falta={d.texto !== null ? undefined : (d.esencial && empezada) || aMedias ? "importa" : "conviene"} onClick={() => alTocar(clave)}>
        <span className="u-casanueva-pieza-nombre">
          {d.nombre}
          {d.texto !== null && <IconoLapiz tamano={13} />}
        </span>
        <span className="u-casanueva-pieza-valor">{d.texto ?? (aMedias ? `«${aMedias}»` : d.esencial && empezada ? "Falta" : "Agregar")}</span>
        {detalle && <span className="u-casanueva-pieza-detalle">{detalle}</span>}
      </button>
    );
  };
  // «Disponible» es lo de siempre: solo se dice si eligió otro.
  const estado = casa.estado && casa.estado !== "activa" ? estadosPara(casa.operacion, casa.estado).find((e) => e.valor === casa.estado)?.nombre : null;
  const renglones: { nombre: string; campo: CampoCasa; valor: string | null | undefined }[] = [
    { nombre: "Comodidades", campo: "amenidades", valor: casa.amenidades?.join(", ") },
    { nombre: "Título", campo: "titulo", valor: casa.titulo || (casa.tipo ? tituloSolo(casa) : null) },
    { nombre: "Código", campo: "codigo", valor: [casa.codigo || codigo, estado].filter(Boolean).join(" · ") },
    { nombre: "Enlace", campo: "url_e24", valor: casa.url_e24?.replace(/^https:\/\/(?:www\.)?/, "") },
  ];
  const { van, total } = progresoDe(casa);
  return (
    <div className="u-casanueva-ficha">
      <div className="u-casanueva-avance">
        <span className="u-casanueva-van">
          {van} de {total} datos
        </span>
        <Medidor pct={(van / total) * 100} etiqueta={`${van} de ${total} datos`} />
      </div>
      <div className="u-casanueva-piezas">
        {abierto === "tipo" ? editor : [pieza("operacion"), pieza("tipo")]}
        {tocado === "zona" ? editor : pieza("zona", { ancho: tocado === "precio" })}
        {tocado === "precio" ? editor : pieza("precio", { detalle: precioPorMetro(casa), ancho: tocado === "zona" })}
        {abierto === "medidas" ? editor : medidas.map((m, i) => pieza(m, { ancho: medidas.length % 2 === 1 && i === medidas.length - 1 }))}
        {abierto === "descripcion" ? editor : pieza("descripcion", { ancho: true })}
      </div>
      {abierto === "otros" && editor}
      <ul className="u-casanueva-renglones">
        {renglones
          .filter((r) => bloqueDe(r.campo) !== abierto)
          .map((r) => (
            <li key={r.campo}>
              <button type="button" className="u-casanueva-renglon" data-campo={r.campo} onClick={() => alTocar(r.campo)}>
                <span className="u-casanueva-renglon-nombre">{r.nombre}</span>
                <span className="u-casanueva-renglon-valor" data-vacio={r.valor ? undefined : "si"}>
                  {r.valor || "Agregar"}
                </span>
                <IconoFlecha tamano={14} />
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

/** Lo que dice el botón de guardar y cómo va a quedar. `puede`: sin venta o alquiler, o sin decir qué es, todavía no se guarda. */
export function comoQueda({ casa }: Alta, asistente: string): { boton: string; nota: string; puede: boolean } {
  const faltan = esencialesQueFaltan(casa);
  const primero = faltan.filter((f) => f === "operacion" || f === "tipo");
  if (primero.length) return { boton: "Guardar la casa", nota: `Para guardarla falta decir ${enPalabras(primero)}.`, puede: false };
  const estado = casa.estado ?? "activa";
  if (estado === "activa" && faltan.length) return { boton: "Guardarla pausada", nota: `Le falta ${enPalabras(faltan)}: sin eso ${asistente} no la ofrece.`, puede: true };
  if (estado === "activa") return { boton: "Guardar la casa", nota: `Queda en oferta: ${asistente} ya se la puede ofrecer a tus clientes.`, puede: true };
  if (estado === "inactiva") return { boton: "Guardarla pausada", nota: `${asistente} no la ofrece mientras esté pausada.`, puede: true };
  return { boton: "Guardar la casa", nota: `Queda como ${estado}.`, puede: true };
}

/** Guarda lo que se contó. `alFallar`: hay un dato que así no se puede guardar. */
function GuardarAlta({ alta, envio, asistente, alGuardar, alFallar }: { alta: Alta; envio: string; asistente: string; alGuardar: () => void; alFallar: (campo: CampoCasa, motivo: string) => void }) {
  if (!hayAlgo(alta)) return null;
  const { boton, nota, puede } = comoQueda(alta, asistente);
  if (!puede) return <p className="u-suave u-chico">{nota}</p>;
  return (
    <Formulario
      className="u-casanueva-guardar"
      etiqueta="Guardar la casa"
      alListo={alGuardar}
      accion={async (f) => {
        const r = await crearCasa(f);
        if (r.ok || !r.campo || r.seguir) return r;
        // Aquí los datos van ocultos: se abre el que hay que corregir, con el motivo.
        alFallar(r.campo as CampoCasa, r.error);
        return mal(r.error);
      }}
    >
      {Object.entries({ ...escritoDeLaFicha(alta.casa), ...alta.sueltos }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      {alta.precioSeguro !== null && <input type="hidden" name="precio_seguro" value={alta.precioSeguro} />}
      <input type="hidden" name="envio" value={envio} />
      <BotonEnviar tipo="primario" ancho="todo" texto={boton} pendiente="Guardando…" dataPatty="casa-nueva-guardar" />
      <p className="u-suave u-chico">{nota}</p>
    </Formulario>
  );
}

/** El dato que se está cambiando en su sitio. Al terminar, el foco vuelve a él sin mover la pantalla. */
function useEnSuSitio() {
  const caja = useRef<HTMLDivElement>(null);
  const [tocado, setTocado] = useState<Tocado | null>(null);
  const cerrar = () => {
    const campo = tocado?.campo;
    setTocado(null);
    requestAnimationFrame(() => caja.current?.querySelector<HTMLElement>(`[data-campo="${campo}"]`)?.focus({ preventScroll: true }));
  };
  return { caja, tocado, setTocado, cerrar };
}

/** La ficha de lo que se va contando, con su botón de guardar: a la derecha en la computadora y en una hoja en el teléfono. */
export function LaFicha({ alta, codigo, envio, asistente, cambiar, alGuardar }: { alta: Alta; codigo: string; envio: string; asistente: string; cambiar: CambiarAlta; alGuardar: () => void }) {
  const { caja, tocado, setTocado, cerrar } = useEnSuSitio();
  const bloque = tocado && bloqueDe(tocado.campo);
  const guardar = async (f: FormData): Promise<Resultado> => {
    const cual = f.get("bloque");
    if (!esBloque(cual)) return bien();
    const escrito = escritoEnFormulario(f);
    // «Disponible» es como queda siempre: si no se eligió otro, no cuenta como dato.
    if (!alta.casa.estado && escrito.estado === "activa") delete escrito.estado;
    const leido = leerBloque(cual, escrito, alta.casa, esSeguro(f));
    if (!leido.ok) return mal(leido.motivo, leido.campo, leido.seguir ? { seguir: leido.seguir } : {});
    if (Object.keys(leido.cambios).length) cambiar((a) => corregir(a, leido.cambios, esSeguro(f)));
    return bien();
  };
  const editor = (cual: Bloque, { campo, motivo }: Tocado) => (
    <div className="u-casanueva-aqui">
      {motivo && (
        <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
          {motivo}
        </Nota>
      )}
      <EditarBloque key={campo} casa={alta.casa} escrito={alta.sueltos} bloque={cual} solo={SOLO[campo]} enfocar={campo} codigoLibre={codigo} accion={guardar} alListo={cerrar} alCancelar={cerrar} boton="Listo" />
    </div>
  );
  return (
    <div ref={caja} className="u-casanueva-laficha">
      <FichaViva alta={alta} codigo={codigo} alTocar={(campo) => setTocado({ campo })} tocado={tocado?.campo} editor={tocado && bloque && editor(bloque, tocado)} />
      {!tocado && <GuardarAlta alta={alta} envio={envio} asistente={asistente} alGuardar={alGuardar} alFallar={(campo, motivo) => setTocado({ campo, motivo })} />}
    </div>
  );
}

/** Una casa ya guardada: qué tiene y qué le falta, para completarla aquí mismo. Si con eso ya se puede ofrecer y estaba pausada, pasa a estar en oferta. */
export function FichaGuardada({ casa }: { casa: CasaEditable & { codigo: string } }) {
  const { caja, tocado, setTocado, cerrar } = useEnSuSitio();
  const campo = tocado?.campo;
  const bloque = campo && bloqueDe(campo);
  return (
    <div ref={caja}>
      <FichaViva
        alta={{ ...altaVacia(), casa }}
        codigo={casa.codigo}
        alTocar={(c) => setTocado({ campo: c })}
        tocado={campo}
        editor={
          bloque && (
            <div className="u-casanueva-aqui">
              <EditarBloque key={campo} casa={casa} bloque={bloque} solo={SOLO[campo]} enfocar={campo} accion={completarCasa} alListo={cerrar} alCancelar={cerrar} />
            </div>
          )
        }
      />
    </div>
  );
}
