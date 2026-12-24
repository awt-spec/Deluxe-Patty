"use client";

import { useEffect, useRef, useState } from "react";
import { almacenLocal } from "@/lib/panel/almacen";
import { mal } from "@/lib/panel/resultado";
import { conCasa, type CasaDePrueba } from "@/lib/simulador/casa";
import { MAX_MENSAJES_SIMULACION, MAX_TEXTO_SIMULACION } from "@/lib/simulador/estado";
import {
  PRUEBA_VACIA,
  alAbrir,
  cambiarPor,
  claveAnteriores,
  claveProbar,
  leerAnteriores,
  leerPrueba,
  lineasDeTurno,
  serializarAnteriores,
  serializarPrueba,
  sumarAnterior,
  ultimoIdRespuesta,
  type CalificacionEnPrueba,
  type PruebaAnterior,
  type PruebaGuardada,
} from "@/lib/simulador/guardado";
import { sinConexion } from "../conservar-borrador";
import { porQueFallo } from "../patty-falla";
import { avisar } from "../ui/aviso-flotante";
import { probarTurno } from "./acciones";

function recordar(clave: string, texto: string | null) {
  try {
    if (texto === null) almacenLocal()?.removeItem(clave);
    else almacenLocal()?.setItem(clave, texto);
  } catch {
    // Almacén lleno o bloqueado: la prueba sigue en pantalla, solo no se recuerda.
  }
}
const recordado = (clave: string) => {
  try {
    return almacenLocal()?.getItem(clave) ?? null;
  } catch {
    // Sin almacén (modo privado, sitio bloqueado): se empieza de cero.
    return null;
  }
};

/** La prueba en curso y las anteriores. Viven en este navegador: en la base solo queda lo que se le enseña al calificar. */
export function usePrueba({ corredorId, asistente, casas }: { corredorId: string; asistente: string; casas: CasaDePrueba[] }) {
  const [prueba, setPrueba] = useState<PruebaGuardada>(PRUEBA_VACIA);
  const [anteriores, setAnteriores] = useState<PruebaAnterior[]>([]);
  const [texto, setTexto] = useState("");
  /** Lo que mandó desde la caja y todavía no le contestan. */
  const [enCamino, setEnCamino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargada, setCargada] = useState(false);
  const clave = claveProbar(corredorId);
  const claveAntes = claveAnteriores(corredorId);

  // «Deshacer» y otra pestaña llegan un rato después: necesitan la prueba de ese momento.
  const vigente = useRef({ prueba, ocupado });
  useEffect(() => {
    vigente.current = { prueba, ocupado };
  });
  /** La que llegó de otra pestaña ya está guardada: volver a guardarla las pondría a contestarse sin fin. */
  const deOtraPestana = useRef<PruebaGuardada | null>(null);

  useEffect(() => {
    const hay = alAbrir(recordado(clave), recordado(claveAntes), Date.now());
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee ya montado para no desajustar la hidratación */
    setPrueba(hay.prueba);
    setAnteriores(hay.anteriores);
    setCargada(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    const otraPestana = (e: StorageEvent) => {
      if (e.key === claveAntes) setAnteriores(leerAnteriores(e.newValue, Date.now()));
      if (e.key !== clave || vigente.current.ocupado) return;
      deOtraPestana.current = leerPrueba(e.newValue, Date.now()) ?? { ...PRUEBA_VACIA };
      setPrueba(deOtraPestana.current);
    };
    window.addEventListener("storage", otraPestana);
    return () => window.removeEventListener("storage", otraPestana);
  }, [clave, claveAntes]);

  // A media respuesta no se guarda: al recargar quedaría una pregunta sin contestar.
  useEffect(() => {
    if (cargada && !ocupado && prueba !== deOtraPestana.current) recordar(clave, prueba.lineas.length ? serializarPrueba(prueba, Date.now()) : null);
  }, [cargada, ocupado, clave, prueba]);
  useEffect(() => {
    if (cargada) recordar(claveAntes, anteriores.length ? serializarAnteriores(anteriores) : null);
  }, [cargada, claveAntes, anteriores]);

  const casa = (id: string | null) => casas.find((c) => c.id === id) ?? null;

  /** Manda un mensaje como el cliente. `escrito`: salió de la caja, así que se vacía, y vuelve si no se pudo. */
  async function mandar(mensaje: string, { opcion, escrito = false }: { opcion?: string; escrito?: boolean } = {}) {
    const limpio = mensaje.trim();
    if (!limpio || ocupado) return;
    if (sinConexion()) return setError(`No hay conexión. ${escrito ? "Lo que escribiste sigue aquí: vuelve a intentarlo." : "Vuelve a intentarlo cuando regrese."}`);
    setError(null);
    setOcupado(true);
    if (escrito) {
      setTexto("");
      setEnCamino(limpio);
    }
    setPrueba((p) => ({ ...p, lineas: [...p.lineas, { tipo: "cliente", texto: limpio, en: Date.now() }] }));
    const noSePudo = (motivo: string) => {
      setError(motivo);
      setPrueba((p) => ({ ...p, lineas: p.lineas.slice(0, -1) }));
      if (escrito) setTexto((t) => (t.trim() ? `${limpio}\n${t}` : limpio).slice(0, MAX_TEXTO_SIMULACION));
    };
    try {
      const r = await probarTurno(prueba.estado, { texto: limpio, opcion, cliente: prueba.quien });
      if ("error" in r) noSePudo(r.error);
      else setPrueba((p) => ({ ...p, estado: r.estado, lineas: [...p.lineas, ...lineasDeTurno(r.turno, limpio, ultimoIdRespuesta(p.lineas), Date.now(), asistente)] }));
    } catch (e) {
      noSePudo(porQueFallo(e, "No se pudo conectar. Vuelve a intentarlo."));
    } finally {
      setOcupado(false);
      setEnCamino("");
    }
  }

  /** Abre una anterior; la que estaba pasa a las anteriores. */
  function abrir(cual: PruebaAnterior) {
    const estaba = vigente.current.prueba;
    const { en: _en, ...suya } = cual;
    setAnteriores((lista) => cambiarPor(lista, cual, estaba, Date.now()));
    setPrueba(suya);
    setError(null);
  }

  function empezarOtra(quien = prueba.quien) {
    if (prueba.lineas.length) {
      const guardada = { ...prueba, en: Date.now() };
      setAnteriores((lista) => sumarAnterior(lista, prueba, guardada.en));
      avisar({
        texto: "Guardada en «Pruebas anteriores»",
        deshacer: async () => (vigente.current.ocupado ? mal(`Espera a que ${asistente} conteste.`) : abrir(guardada)),
      });
    }
    setPrueba({ ...PRUEBA_VACIA, casa: prueba.casa, quien });
    setError(null);
  }

  return {
    prueba,
    anteriores,
    texto,
    setTexto,
    /** Lo de la caja que no se puede perder: si recarga antes de que le contesten, lo que mandó vuelve a la caja. */
    sinPerder: [enCamino, texto].filter(Boolean).join("\n"),
    ocupado,
    error,
    cargada,
    llena: prueba.estado.mensajes.length >= MAX_MENSAJES_SIMULACION,
    casa: casa(prueba.casa),
    mandar,
    abrir,
    empezarOtra,
    borrar(cual: PruebaAnterior) {
      setAnteriores((lista) => lista.filter((p) => p.en !== cual.en));
      avisar({ texto: "Prueba borrada", deshacer: async () => setAnteriores((lista) => [...lista, cual].sort((a, b) => b.en - a.en)) });
    },
    /** Hablar como otro es otra conversación: la que estaba se guarda. */
    elegirQuien: (quien: string | null) => (quien === prueba.quien ? undefined : empezarOtra(quien)),
    elegirCasa(id: string | null) {
      setTexto((t) => conCasa(t, casa(id), casa(prueba.casa)));
      setPrueba((p) => ({ ...p, casa: id }));
    },
    calificar: (id: string, c: CalificacionEnPrueba) => setPrueba((p) => ({ ...p, calificaciones: { ...p.calificaciones, [id]: c } })),
    ponerNota: (nota: number | null) => setPrueba((p) => ({ ...p, nota })),
    /** Después de pasarte el chat: que siga contestando. */
    devolver: () => setPrueba((p) => ({ ...p, estado: { ...p.estado, escalada: false }, lineas: [...p.lineas, { tipo: "nota", texto: `Le devolviste el chat a ${asistente}.` }] })),
  };
}

export type Prueba = ReturnType<typeof usePrueba>;
