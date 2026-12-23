"use client";

import { useEffect, useRef, useState } from "react";
import {
  anterior,
  dondeInstalar,
  instalada,
  pasoInicial,
  pasoVisible,
  PASOS,
  pideActualizar,
  siguiente,
  type DelServidor,
  type Entorno,
  type Paso,
  type PasoActualizar,
} from "@/lib/panel/extension-instalar";
import { avisar } from "../../ui/aviso-flotante";
import { ConectarExtension } from "../conectar-extension";
import { useEntorno, useExtension } from "./usar-extension";
import { Actualizar, Asistente, Novedades, PantallaOtroAparato, TarjetaEstado } from "./vista";

// Pantalla de instalación: decide qué mostrar (teléfono, otro navegador, actualizar o el paso a paso), recuerda
// el paso en este navegador y avanza solo cuando ve la extensión.

const CLAVE_PASO = "extension:paso";

function leerPaso(): string | null {
  try {
    return window.localStorage.getItem(CLAVE_PASO);
  } catch {
    return null;
  }
}
function guardarPaso(p: Paso) {
  try {
    window.localStorage.setItem(CLAVE_PASO, p);
  } catch {
    // sin almacenamiento: solo no se recuerda
  }
}

async function compartir(enlace: string) {
  try {
    await navigator.share({ title: "Instalar la extensión", text: "Abre este enlace en Chrome de tu computadora", url: enlace });
  } catch (e) {
    // Cerrar la ventana de compartir también llega aquí: no es una falla.
    if (!(e instanceof DOMException && e.name === "AbortError")) avisar({ texto: "No se pudo compartir. Copia el enlace y mándatelo.", tono: "mal" });
  }
}

interface Props {
  servidor: DelServidor;
  version: string;
  demo: boolean;
  corredor: string;
  /** Nombre de la asistente. */
  asistente: string;
}

const VolverARevisar = () => (
  <button type="button" className="u-boton" onClick={() => window.location.reload()}>
    Volver a revisar
  </button>
);

export function InstalarExtension(p: Props) {
  const entorno = useEntorno();
  // En el servidor (y en el primer dibujo) no se sabe el aparato: un marco quieto del mismo alto.
  if (!entorno) {
    return (
      <div className="u-columna" aria-busy="true">
        <span className="u-hueso u-duenos-ext-hueso" />
        <span className="u-hueso u-duenos-ext-hueso" data-alto="guia" />
      </div>
    );
  }
  return <Pantalla {...p} entorno={entorno} />;
}

function Pantalla({ servidor, version, demo, corredor, asistente, entorno }: Props & { entorno: Entorno }) {
  const lugar = dondeInstalar(entorno);
  const aqui = lugar === "aqui";
  const {
    estado,
    conexion,
    conectar,
    instalada: versionInstalada,
    vista,
    semanal,
  } = useExtension({ servidor, version, demo, corredor, autoconectar: aqui, recargarSiNoSeVe: aqui });
  const [elegido, setElegido] = useState<Paso | null>(() => PASOS.find((q) => q === leerPaso()) ?? null);
  const [volvioAtras, setVolvioAtras] = useState(false);
  const [sistema, setSistema] = useState<"windows" | "mac">(entorno.sistema === "mac" ? "mac" : "windows");
  const [pasoAct, setPasoAct] = useState<PasoActualizar>("descargar");
  // null: lo decide lo que se ve de la extensión; "instalar" o "actualizar": lo eligió la persona.
  const [modo, setModo] = useState<"instalar" | "actualizar" | null>(null);
  const raiz = useRef<HTMLDivElement>(null);

  // Si la persona volvió atrás o empezó de nuevo, se respeta su paso; si no, el que corresponde a lo que se ve.
  const paso: Paso = volvioAtras && elegido ? elegido : pasoVisible(pasoInicial(elegido, estado), estado, false);
  const aMano = modo === "actualizar" && !instalada(estado) && estado.tipo !== "buscando";
  const actualizar = !demo && modo !== "instalar" && (pideActualizar(estado) || aMano);
  const abierto = actualizar ? `actualizar-${pasoAct}` : paso;

  // El paso visible queda guardado para volver ahí si cierra la pestaña.
  useEffect(() => {
    if (aqui && estado.tipo !== "buscando") guardarPaso(paso);
  }, [aqui, paso, estado.tipo]);

  // Al cambiar de paso, el foco va al título (lector de pantalla y teclado) y el paso queda a la vista. Al llegar, no.
  const mostrado = useRef<string | null>(null);
  useEffect(() => {
    // Mientras busca la extensión el paso todavía puede cambiar solo: no se le quita el foco a nadie.
    if (estado.tipo === "buscando") return;
    const antes = mostrado.current;
    mostrado.current = abierto;
    if (antes === null || antes === abierto) return;
    const titulo = raiz.current?.querySelector<HTMLElement>("#ext-paso-titulo");
    titulo?.focus({ preventScroll: true });
    if (titulo && titulo.getBoundingClientRect().top < 0) titulo.closest(".u-pasos")?.scrollIntoView({ block: "start" });
  }, [abierto, estado.tipo]);

  const ir = (q: Paso) => {
    setElegido(q);
    guardarPaso(q);
  };
  const volverA = (q: Paso) => {
    setVolvioAtras(true);
    ir(q);
  };

  if (lugar !== "aqui") {
    const enlace = `${window.location.origin}/panel/duenos/extension`;
    const conectada = !demo && servidor.conectada === true;
    return (
      <div className="u-columna">
        {(conectada || estado.tipo === "sin_leer") && (
          <TarjetaEstado
            estado={conectada ? { tipo: "conectada", corredor: "", ultimaBusquedaDias: servidor.ultimaBusquedaDias } : estado}
            conexion={conexion}
            demo={false}
            enOtro
            version={version}
            accion={conectada ? undefined : <VolverARevisar />}
          />
        )}
        <PantallaOtroAparato
          tipo={lugar}
          navegador={entorno.navegador}
          enlace={enlace}
          conectada={conectada}
          alCompartir={typeof navigator.share === "function" ? () => void compartir(enlace) : undefined}
        />
      </div>
    );
  }

  const aActualizar = () => {
    setModo("actualizar");
    setPasoAct("descargar");
  };
  let accion: React.ReactNode;
  if (estado.tipo === "sin_leer" && !aMano) {
    accion = <VolverARevisar />;
  } else if (estado.tipo === "sin_conectar" && conexion.fase !== "conectando" && !demo) {
    accion = (
      <button type="button" className="u-boton" data-tipo="primario" onClick={() => void conectar()} data-patty="extension-conectar-estado">
        Conectar
      </button>
    );
  } else if (!actualizar && !demo && paso === "descargar" && !instalada(estado) && estado.tipo !== "buscando") {
    accion = (
      <button type="button" className="u-boton" onClick={aActualizar} data-patty="extension-actualizar">
        Ya la tenía: actualizarla
      </button>
    );
  }

  return (
    <div className="u-columna" ref={raiz}>
      <TarjetaEstado estado={estado} conexion={conexion} demo={demo} aMano={actualizar && aMano} version={version} semanal={semanal} vista={vista} accion={accion}>
        {actualizar && (
          <Novedades
            instalada={versionInstalada}
            version={version}
            asistente={asistente}
            alInstalar={
              estado.tipo === "nueva_version"
                ? undefined
                : () => {
                    setModo("instalar");
                    volverA("descargar");
                  }
            }
          />
        )}
      </TarjetaEstado>
      {actualizar ? (
        <Actualizar
          paso={pasoAct}
          navegador={entorno.navegador}
          sistema={sistema}
          version={version}
          acciones={{ elegir: setPasoAct, recargar: () => window.location.reload() }}
        />
      ) : (
        <Asistente
          paso={paso}
          estado={estado}
          conexion={conexion}
          navegador={entorno.navegador}
          sistema={sistema}
          demo={demo}
          version={version}
          asistente={asistente}
          manual={demo ? <p className="u-suave">En la demo no se pide código.</p> : <ConectarExtension />}
          acciones={{
            elegir: volverA,
            siguiente: () => ir(siguiente(paso)),
            atras: () => volverA(anterior(paso)),
            // Se deja empezar la descarga antes de cambiar de paso.
            descargar: () => void setTimeout(() => ir("descomprimir"), 700),
            elegirSistema: setSistema,
            conectar: () => void conectar(),
            recargar: () => window.location.reload(),
            empezarDeNuevo: () => volverA("descargar"),
            actualizar: aActualizar,
          }}
        />
      )}
    </div>
  );
}
