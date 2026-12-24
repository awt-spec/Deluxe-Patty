"use client";

import { listaDeCodigos, textosPorChat } from "@/lib/panel/revisar-reglas";
import { useGuardado } from "../revisar/guardado";

// Lo que quedó a medias, con las mismas claves que Revisar: lo que se empezó en una pantalla se sigue en la otra.

const NADA: Record<string, string> = {};
const NADIE: string[] = [];

/** Lo que ella lleva escrito: por chat o, si corrige la respuesta de la asistente, por esa respuesta. */
export const useEscritos = () => useGuardado("revisar-escritos", textosPorChat, NADA);

/** En cada chat, la última respuesta de la asistente que ella corrigió: si al volver ya es otra, se queda lo suyo y se le ofrece la nueva. */
export const useCorregidas = () => useGuardado("revisar-corregidas", textosPorChat, NADA);

/** Los chats en que se abrió WhatsApp y falta saber si ya le contestó. */
export const useSalieron = () => useGuardado("revisar-salieron", listaDeCodigos, NADIE);
