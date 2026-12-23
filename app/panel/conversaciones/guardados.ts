"use client";

import { listaDeCodigos, textosPorChat } from "@/lib/panel/revisar-reglas";
import { useGuardado } from "../revisar/guardado";

// Lo que quedó a medias, con las mismas claves que Revisar: lo que se empezó en una pantalla se sigue en la otra.

const NADA: Record<string, string> = {};
const NADIE: string[] = [];

/** Lo que ella lleva escrito: por chat o, si corrige la respuesta de la asistente, por esa respuesta. */
export const useEscritos = () => useGuardado("revisar-escritos", textosPorChat, NADA);

/** Los chats en que se abrió WhatsApp y falta saber si ya le contestó. */
export const useSalieron = () => useGuardado("revisar-salieron", listaDeCodigos, NADIE);
