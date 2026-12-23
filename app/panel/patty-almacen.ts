"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { almacenLocal, almacenSesion } from "@/lib/panel/almacen";
import { mensajeDeFalla } from "@/lib/panel/fallas";
import { crearCharla, type CharlaPatty, type EstadoPatty, type PuertasPatty } from "@/lib/panel/patty-charla";
import { almacenDeRepuesto } from "@/lib/panel/patty-conversaciones";
import { aFormulario } from "@/lib/panel/resultado";
import { quitarBloqueoAgenda } from "./agenda/acciones";
import { avisar } from "./ui/aviso-flotante";
import { anotarFotos, fotosAnotadas, sacarFotos, subirFotosAnotadas } from "./patty-casa";
import { armarCasaDesdeTexto, publicarCasaEnSitio } from "./patty-casa-sitio-acciones";
import { conversarCasa, guardarCasaConversada } from "./propiedades/acciones";

// La conversación con la asistente (lib/panel/patty-charla.ts) conectada con el navegador y el servidor. Hay una por corredor
// mientras la página esté abierta: el panel de la derecha y /panel/patty muestran la misma, y cerrar uno o cambiar de pantalla
// no corta la respuesta que viene en camino ni borra lo escrito.

const charlas = new Map<string, CharlaPatty>();
/** Volver a leer la pantalla. La pone el chat al dibujarse (`useRouter` solo existe en un componente). */
let refrescar: () => void = () => {};

/** Lleva a la persona por el panel. La guía corre en el marco (app/panel/patty.tsx), que sigue ahí al cambiar de pantalla. */
const guiar: PuertasPatty["guiar"] = (p) => window.dispatchEvent(new CustomEvent("guiar-patty", { detail: p }));

const preguntar: PuertasPatty["preguntar"] = async (pedido, corte) => {
  const r = await fetch("/panel/patty/preguntar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(pedido),
    // Con la sesión vencida contesta mandando a /entrar: no se sigue, se dice.
    redirect: "manual",
    signal: corte,
  });
  if (r.type === "opaqueredirect" || r.status === 401) return { ok: false, motivo: mensajeDeFalla("sesion"), sesion: true };
  if (r.status === 413) return { ok: false, motivo: mensajeDeFalla("grande") };
  if (!r.ok) return { ok: false, motivo: mensajeDeFalla("generica") };
  return (await r.json()) as Awaited<ReturnType<PuertasPatty["preguntar"]>>;
};

const quitarApartado: PuertasPatty["quitarApartado"] = async (ids) => {
  const r = await quitarBloqueoAgenda(aFormulario({ ids: ids.join(",") }));
  return r.ok ? { ok: true, texto: r.aviso ?? "Listo: esas horas vuelven a estar libres." } : { ok: false, texto: r.error };
};

function crear(corredor: string): CharlaPatty {
  // Las fotos de la casa que se carga: los archivos, solo en memoria.
  const clave = `chat-patty:${corredor}`;
  return crearCharla(corredor, {
    almacen: almacenLocal() ?? almacenDeRepuesto(),
    sesion: almacenSesion() ?? almacenDeRepuesto(),
    preguntar,
    quitarApartado,
    conversarCasa,
    armarCasa: armarCasaDesdeTexto,
    guardarCasa: guardarCasaConversada,
    publicarCasa: publicarCasaEnSitio,
    fotos: {
      anotar: (archivos) => anotarFotos(clave, archivos),
      cuantas: () => fotosAnotadas(clave),
      sacar: () => sacarFotos(clave),
      subir: (casaId) => subirFotosAnotadas(clave, casaId),
    },
    enLinea: () => navigator.onLine !== false,
    avisar: (texto, deshacer) => avisar({ texto, ...(deshacer ? { deshacer: async () => deshacer() } : {}) }),
    guiar,
    refrescar: () => refrescar(),
    ruta: () => `${window.location.pathname}${window.location.search}`,
  });
}

function charlaDe(corredor: string): CharlaPatty {
  // En el servidor no se guarda entre pedidos: ahí solo se dibuja el estado vacío.
  if (typeof window === "undefined") return crear(corredor);
  const hecha = charlas.get(corredor);
  if (hecha) return hecha;
  const charla = crear(corredor);
  charlas.set(corredor, charla);
  // Otra pestaña guardó algo. Y la mascota muestra cuándo está pensando.
  window.addEventListener("storage", (e) => charla.desdeOtraPestana(e.key));
  let pensando = false;
  charla.suscribir(() => {
    const ahora = charla.estado().ocupada !== null;
    if (ahora === pensando) return;
    pensando = ahora;
    window.dispatchEvent(new CustomEvent("patty-pensando", { detail: ahora }));
  });
  return charla;
}

/** Lo que se dibuja en el servidor y al hidratar, antes de leer lo guardado en el navegador. */
const SIN_LEER: EstadoPatty = {
  listo: false,
  lista: [],
  actual: null,
  turnos: [],
  vivas: [],
  casa: null,
  fotosPerdidas: 0,
  ocupada: null,
  falla: null,
  texto: "",
  archivos: [],
};

/** La conversación de este corredor, para mandarle cosas sin volver a dibujarse con cada letra que se escribe. */
export function useCharla(corredor: string): CharlaPatty {
  const router = useRouter();
  const charla = charlaDe(corredor);
  useEffect(() => {
    refrescar = () => router.refresh();
    charla.iniciar();
  }, [charla, router]);
  return charla;
}

/** Lo que `leer` saca de cómo va: solo se vuelve a dibujar si eso cambia. */
export function useDeCharla<T>(charla: CharlaPatty, leer: (e: EstadoPatty) => T): T {
  return useSyncExternalStore(
    charla.suscribir,
    () => leer(charla.estado()),
    () => leer(SIN_LEER),
  );
}
