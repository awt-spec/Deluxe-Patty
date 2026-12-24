"use client";

import { useState } from "react";
import { direccionDe } from "@/lib/anuncios/pantalla";
import { dondeSeArregla } from "@/lib/crm/casa-ficha";
import { BLOQUES, datosDeLaCasa, NOMBRE_BLOQUE, type Bloque, type CampoCasa } from "@/lib/propiedades/datos-casa";
import { EXPLICACION_DEL_SITIO } from "@/lib/sitio/casa-del-sitio";
import { BotonEnviar } from "../../boton-enviar";
import { IconoLapiz } from "../../iconos";
import { CampoTexto } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { BotonEnlace, Chip, Dato, Datos, Enlace, Nota, Tarjeta } from "../../ui/piezas";
import { EditarBloque, seCambiaAqui } from "../formulario-bloques";
import { guardarBloqueCasa } from "../nueva/acciones";
import { useFicha } from "./contexto";

// Los datos de la casa por bloques, para leerlos de un vistazo y cambiar cada uno ahí mismo. Lo que falta sale arriba, con su botón.

/** Qué se está cambiando y en qué campo se empieza. */
type Abiertos = Partial<Record<Bloque, CampoCasa | null>>;

const IZQUIERDA: Bloque[] = ["tipo", "precio", "medidas"];
/** Con «Cambiar» al lado, en un teléfono el nombre completo no cabe. */
const NOMBRE_CORTO: Partial<Record<Bloque, string>> = { descripcion: "Descripción", otros: "Código y enlace" };

export function DatosDeCasa() {
  const [abiertos, setAbiertos] = useState<Abiertos>({});
  const cambiar = (bloque: Bloque, campo: CampoCasa | null = null) => setAbiertos((a) => ({ ...a, [bloque]: campo }));
  const cerrar = (bloque: Bloque) => {
    setAbiertos((a) => Object.fromEntries(Object.entries(a).filter(([b]) => b !== bloque)));
    // El lápiz vuelve con la lectura: el foco regresa a donde estaba.
    requestAnimationFrame(() => document.getElementById(`cambiar-${bloque}`)?.focus({ preventScroll: true }));
  };
  const bloque = (b: Bloque) => <UnBloque key={b} bloque={b} abierto={b in abiertos} campo={abiertos[b] ?? null} alCambiar={(campo) => cambiar(b, campo)} alCerrar={() => cerrar(b)} />;
  return (
    <>
      <DelSitio />
      <LeFalta alCambiar={cambiar} />
      <div className="u-casa-datos">
        <div className="u-casa-columna">{IZQUIERDA.map(bloque)}</div>
        <div className="u-casa-columna">
          {BLOQUES.filter((b) => !IZQUIERDA.includes(b)).map(bloque)}
          <ComoLlegar />
        </div>
      </div>
    </>
  );
}

/** Una casa del sitio: qué se cambia allá y qué aquí. */
function DelSitio() {
  const { f, sitio, mandaElSitio } = useFicha();
  if (!f.casa.delSitio) return null;
  return (
    <Nota tono="azul">
      {mandaElSitio ? (
        <>
          <b>{EXPLICACION_DEL_SITIO.titulo}</b>
          <p className="u-casa-texto">{EXPLICACION_DEL_SITIO.seCambiaAlla}</p>
          <p className="u-casa-texto">{EXPLICACION_DEL_SITIO.seCambiaAqui}</p>
        </>
      ) : (
        <p className="u-casa-texto">Esta casa {sitio?.enElSitio === "no_esta" ? "ya no está en" : "vino de"} tu sitio web: sus datos se cambian aquí.</p>
      )}
      {sitio?.nota && <p className="u-casa-texto">{sitio.nota}</p>}
    </Nota>
  );
}

const COMO_SE_ARREGLA: Record<Bloque, string> = { tipo: "Elegirlo", precio: "Anotarlo", medidas: "Anotarlos", descripcion: "Escribirla", otros: "Anotarlo" };

function LeFalta({ alCambiar }: { alCambiar: (bloque: Bloque, campo: CampoCasa | null) => void }) {
  const { f, irA, mandaElSitio } = useFicha();
  const { falta, sugerencias } = f.casa;
  if (f.cerrada || falta.length + sugerencias.length === 0) return null;
  const renglon = (texto: string, urge: boolean) => {
    const donde = dondeSeArregla(texto);
    const sePuede = donde && (donde === "fotos" || !mandaElSitio || (seCambiaAqui(donde, true) && /zona/i.test(texto)));
    return (
      <li key={texto} className="u-casa-falta">
        <span className="u-casa-falta-que">
          <Chip tono={urge ? "ambar" : "gris"}>{urge ? "Le falta" : "Mejoraría"}</Chip>
          {texto}
        </span>
        {sePuede && (
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            onClick={() => {
              if (donde === "fotos") return irA("fotos");
              alCambiar(donde, /zona/i.test(texto) ? "zona" : donde === "precio" ? "precio" : null);
              irA(`datos-${donde}`);
            }}
          >
            {donde === "fotos" ? (f.fotos.length ? "Ver las fotos" : "Subirle fotos") : COMO_SE_ARREGLA[donde]}
          </button>
        )}
      </li>
    );
  };
  return (
    <Tarjeta titulo="Para ofrecerla mejor" numero={falta.length || undefined} tonoNumero="ambar" sinRelleno>
      <ul className="u-casa-faltas">
        {falta.map((t) => renglon(t, true))}
        {sugerencias.map((t) => renglon(t, false))}
      </ul>
    </Tarjeta>
  );
}

function UnBloque({ bloque, abierto, campo, alCambiar, alCerrar }: { bloque: Bloque; abierto: boolean; campo: CampoCasa | null; alCambiar: (campo: CampoCasa | null) => void; alCerrar: () => void }) {
  const { f, mandaElSitio } = useFicha();
  const seCambia = seCambiaAqui(bloque, mandaElSitio) && !(bloque === "otros" && mandaElSitio);
  // Si no se anotó aquí, el de su anuncio, que lo trae la extensión al leerlo.
  const enlaceE24 = f.ficha.url_e24 ?? direccionDe(f.casa.anuncio);
  const datos = datosDeLaCasa(f.ficha).filter((d) => d.bloque === bloque && d.clave !== "descripcion");
  return (
    <Tarjeta
      id={`datos-${bloque}`}
      titulo={NOMBRE_CORTO[bloque] ?? NOMBRE_BLOQUE[bloque]}
      accion={
        seCambia &&
        !abierto && (
          <button type="button" id={`cambiar-${bloque}`} className="u-boton" data-tipo="liso" data-tamano="chico" aria-label={`Cambiar ${NOMBRE_BLOQUE[bloque].toLowerCase()}`} onClick={() => alCambiar(null)}>
            <IconoLapiz tamano={16} />
            Cambiar
          </button>
        )
      }
    >
      {abierto ? (
        bloque === "otros" ? (
          <CodigoYEnlace alCerrar={alCerrar} />
        ) : (
          <EditarBloque casa={f.ficha} bloque={bloque} enfocar={campo ?? undefined} delSitio={mandaElSitio} alListo={alCerrar} alCancelar={alCerrar} />
        )
      ) : bloque === "descripcion" ? (
        <Descripcion />
      ) : bloque === "otros" ? (
        <Datos columnas={2}>
          <Dato nombre="Código">{f.ficha.codigo}</Dato>
          <Dato nombre="En Encuentra24">
            {enlaceE24 ? (
              <Enlace href={enlaceE24} fuera>
                Ver el anuncio
              </Enlace>
            ) : (
              "Sin enlace anotado"
            )}
          </Dato>
        </Datos>
      ) : datos.length === 0 ? (
        <p className="u-suave">No lleva medidas.</p>
      ) : (
        <Datos columnas={2}>
          {datos.map((d) => (
            <Dato key={d.clave} nombre={d.nombre}>
              {d.texto ??
                (seCambia ? (
                  <button type="button" className="u-enlace" aria-label={`Anotar: ${d.nombre}`} onClick={() => alCambiar(d.clave)}>
                    Falta anotarlo
                  </button>
                ) : (
                  "Sin anotar"
                ))}
              {d.clave === "zona" && f.porUbicar && (
                <>
                  {" "}
                  <Chip tono="ambar">Por confirmar</Chip>
                </>
              )}
            </Dato>
          ))}
        </Datos>
      )}
    </Tarjeta>
  );
}

function Descripcion() {
  const { ficha } = useFicha().f;
  const texto = ficha.descripcion?.trim();
  return (
    <div className="u-casa-dueno">
      <p className="u-casa-persona-nombre">{ficha.titulo}</p>
      <p className={texto ? "u-casa-descripcion" : "u-suave"}>{texto || "Todavía no tiene descripción."}</p>
      {ficha.amenidades.length > 0 && (
        <ul className="u-casa-porque" aria-label="Comodidades">
          {ficha.amenidades.map((a) => (
            <li key={a} className="u-casa-comodidad">
              <Chip>{a}</Chip>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Aparte del estado, que se cambia arriba: ahí se pregunta a quién y en cuánto. */
function CodigoYEnlace({ alCerrar }: { alCerrar: () => void }) {
  const { ficha } = useFicha().f;
  return (
    <div
      className="u-casa-dueno"
      onKeyDown={(e) => {
        if (e.key === "Escape") alCerrar();
      }}
    >
      <Formulario accion={guardarBloqueCasa} alDeshacer={guardarBloqueCasa} alListo={alCerrar} className="u-casa-mandar" etiqueta="Cambiar código y enlace">
        <input type="hidden" name="id" value={ficha.id} />
        <input type="hidden" name="bloque" value="otros" />
        <CampoTexto nombre="codigo" etiqueta="Código" valor={ficha.codigo} maximo={40} />
        <CampoTexto nombre="url_e24" etiqueta="Enlace en Encuentra24" opcional valor={ficha.url_e24 ?? ""} marcador="www.encuentra24.com/…" modo="url" maximo={500} />
        <div className="u-campos-pie">
          <BotonEnviar tipo="primario" texto="Guardar" pendiente="Guardando…" />
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
        </div>
      </Formulario>
    </div>
  );
}

function ComoLlegar() {
  const { llegar } = useFicha().f;
  if (!llegar) return null;
  return (
    <Tarjeta titulo="Cómo llegar">
      <div className="u-casa-dueno">
        <p className="u-suave">Llevan al centro de {llegar.lugar.split(",")[0]}, no a la puerta: aquí no se guarda la dirección exacta.</p>
        <div className="u-casa-botones">
          <BotonEnlace href={llegar.waze} fuera chico>
            Waze
          </BotonEnlace>
          <BotonEnlace href={llegar.maps} fuera chico>
            Google Maps
          </BotonEnlace>
        </div>
      </div>
    </Tarjeta>
  );
}
