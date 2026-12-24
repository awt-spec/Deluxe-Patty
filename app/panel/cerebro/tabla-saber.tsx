"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { IconoLapiz } from "../iconos";
import { CampoArea, CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { Hoja } from "../ui/hoja";
import { Enlace } from "../ui/piezas";
import { Tabla } from "../ui/tabla";
import { seguirEnLoNuevo } from "../ui/ver-mas";
import { deshacerCambio, volverAUsarlo } from "./acciones";
import { BotonQuitar, FormularioDeSaber } from "./formulario";

// Lo que sabe, en una tabla que se busca y se filtra. Tocar un tema lo abre al lado para cambiarlo u olvidarlo.

export interface CosaVista {
  id: string;
  tema: string;
  respuesta: string;
  grupo: string;
  origen: "tu" | "cliente" | "casa";
  cambiado: string;
  /** "12 dic", en la zona del corredor. */
  dia: string;
  /** Va entre las que tiene a mano al contestar. */
  enUso: boolean;
  casaId: string | null;
}

const ORIGEN: Record<CosaVista["origen"], string> = { tu: "Se lo enseñaste", cliente: "Lo preguntó un cliente", casa: "Zona de una casa" };

/** El renglón de al lado del que se toca: si ese se quita de la lista, el foco pasa ahí sin mover la pantalla. */
function useVecino(ids: string[], quieto: boolean) {
  const tocado = useRef<{ id: string; vecino: HTMLElement | null } | null>(null);
  useEffect(() => {
    const t = tocado.current;
    if (!t || !quieto || ids.includes(t.id)) return;
    tocado.current = null;
    if (document.activeElement === document.body && t.vecino?.isConnected) t.vecino.focus({ preventScroll: true });
  }, [ids, quieto]);
  return (id: string, desde: Element | null) => {
    const renglon = desde?.closest("tr, li");
    tocado.current = { id, vecino: (renglon?.nextElementSibling ?? renglon?.previousElementSibling)?.querySelector<HTMLElement>("button, a") ?? null };
  };
}

export function TablaSaber({ cosas }: { cosas: CosaVista[] }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const cerrar = useCallback(() => setAbierta(null), []);
  const cosa = cosas.find((c) => c.id === abierta) ?? null;
  const ids = useMemo(() => cosas.map((c) => c.id), [cosas]);
  const tocar = useVecino(ids, abierta === null);
  const abrir = (id: string) => (e: React.MouseEvent<HTMLElement>) => {
    tocar(id, e.currentTarget);
    setAbierta(id);
  };
  // Cambiar algo no lo sube a la primera fila mientras se está en la pantalla: se queda donde se tocó.
  const [alAbrir] = useState(() => new Map(cosas.map((c) => [c.id, c.cambiado])));
  const grupos = [...new Set(cosas.map((c) => c.grupo))].sort();
  const origenes = (Object.keys(ORIGEN) as CosaVista["origen"][]).filter((o) => cosas.some((c) => c.origen === o));
  const sobran = cosas.some((c) => !c.enUso);
  return (
    <div className="u-cerebro-saber-tabla">
      <Tabla
        etiqueta="Lo que sabe"
        unidad={["cosa", "cosas"]}
        buscar="Buscar en lo que sabe"
        buscarPatty="cerebro-buscar"
        porPagina={25}
        filtros={[
          { clave: "grupo", todos: "Por grupo", opciones: grupos.map((g) => ({ valor: g, nombre: g })) },
          { clave: "origen", todos: "De donde sea", opciones: origenes.map((o) => ({ valor: o, nombre: ORIGEN[o] })) },
          ...(sobran ? [{ clave: "uso", todos: "En uso o no", opciones: [{ valor: "si", nombre: "Las que usa" }, { valor: "no", nombre: "Las que no alcanzan" }] }] : []),
        ]}
        ordenInicial={{ clave: "cambiado", direccion: "desc" }}
        columnas={[
          { clave: "tema", titulo: "Qué le preguntan y qué contesta", orden: "asc" },
          { clave: "grupo", titulo: "Grupo", orden: "asc", ancho: "92px", tel: "no" },
          { clave: "origen", titulo: "De dónde salió", ancho: "132px", tel: "no" },
          { clave: "cambiado", titulo: "Cambiado", lado: "derecha", orden: "desc", ancho: "104px", tel: "no" },
          { clave: "abrir", titulo: "Cambiar", lado: "derecha", ancho: "84px", tel: "no" },
        ]}
        filas={cosas.map((c) => ({
          id: c.id,
          celdas: {
            tema: (
              <span className="u-cerebro-cosa">
                {c.casaId ? (
                  <Enlace href={`/panel/propiedades/${c.casaId}`}>
                    <span className="u-cerebro-tres">{c.tema}</span>
                  </Enlace>
                ) : c.origen === "casa" ? (
                  <strong className="u-cerebro-tres">{c.tema}</strong>
                ) : (
                  <button type="button" className="u-cerebro-cosa-tema" onClick={abrir(c.id)}>
                    <span className="u-cerebro-tres">{c.tema}</span>
                  </button>
                )}
                <span className="u-cerebro-dos">{c.respuesta}</span>
                <span className="u-cerebro-cosa-pie">
                  {c.grupo} · {ORIGEN[c.origen]}
                  <span className="u-cerebro-cosa-dia"> · {c.dia}</span>
                </span>
              </span>
            ),
            grupo: c.grupo,
            origen: ORIGEN[c.origen],
            cambiado: c.dia,
            abrir:
              c.origen === "casa" ? null : (
                <button type="button" className="u-boton-icono" aria-label={`Cambiar «${c.tema}»`} title="Cambiar u olvidar" onClick={abrir(c.id)}>
                  <IconoLapiz tamano={17} />
                </button>
              ),
          },
          orden: { tema: c.tema, grupo: c.grupo, cambiado: alAbrir.get(c.id) ?? c.cambiado },
          texto: paraBuscar(`${c.tema} ${c.respuesta}`),
          filtros: { grupo: c.grupo, origen: c.origen, uso: c.enUso ? "si" : "no" },
        }))}
      />
      <Hoja abierta={cosa !== null} alCerrar={cerrar} titulo="Lo que sabe">
        {cosa && (
          <FormularioDeSaber id={cosa.id} nombre={`saber-${cosa.id}`} className="u-cerebro-editar" alListo={cerrar}>
            <CampoTexto nombre="tema" etiqueta="Qué le preguntan" valor={cosa.tema} maximo={LIMITES.tema} obligatorio />
            <CampoArea nombre="respuesta" etiqueta="Qué contesta" valor={cosa.respuesta} maximo={LIMITES.respuesta} renglones={7} obligatorio />
            <p className="u-suave u-chico">
              {cosa.grupo} · {ORIGEN[cosa.origen]} · Cambiado: {cosa.dia}
            </p>
            <div className="u-cerebro-botones">
              <BotonEnviar texto="Guardar" pendiente="Guardando…" tipo="primario" name="que" value="guardar" />
              <BotonQuitar texto="Olvidarlo" tipo="peligro" ariaLabel={`Olvidarlo: ${cosa.tema}`} />
            </div>
          </FormularioDeSaber>
        )}
      </Hoja>
    </div>
  );
}

const DE_ENTRADA = 10;

/** Lo que se le pidió olvidar, por si hay que volver a usarlo. */
export function Olvidadas({ cosas }: { cosas: { id: string; tema: string; respuesta: string; dia: string }[] }) {
  const [todas, setTodas] = useState(false);
  const ids = useMemo(() => cosas.map((c) => c.id), [cosas]);
  const tocar = useVecino(ids, true);
  const visibles = todas ? cosas : cosas.slice(0, DE_ENTRADA);
  return (
    <>
      <ul className="u-cerebro-olvidadas">
        {visibles.map((c) => (
          <li key={c.id} onSubmitCapture={(e) => tocar(c.id, e.currentTarget)}>
            <span className="u-cerebro-cosa">
              <strong className="u-cerebro-tres">{c.tema}</strong>
              <span className="u-cerebro-dos">{c.respuesta || "Una pregunta que quitaste sin contestar"}</span>
              <span className="u-suave u-chico">Desde: {c.dia}</span>
            </span>
            <Formulario accion={volverAUsarlo} alDeshacer={deshacerCambio}>
              <input type="hidden" name="id" value={c.id} />
              <BotonEnviar texto={c.respuesta ? "Volver a usarla" : "Volver a verla"} pendiente="Un momento…" tipo="normal" chico ariaLabel={`${c.respuesta ? "Volver a usarla" : "Volver a verla"}: ${c.tema}`} />
            </Formulario>
          </li>
        ))}
      </ul>
      {cosas.length > visibles.length && (
        <div className="u-cerebro-mas">
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            onClick={(e) => {
              seguirEnLoNuevo(e);
              setTodas(true);
            }}
          >
            Ver las {cosas.length}
          </button>
        </div>
      )}
    </>
  );
}
