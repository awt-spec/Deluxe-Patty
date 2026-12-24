import "server-only";
import { cache } from "react";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { bandejaDe } from "@/lib/panel/bandeja";
import { carteraDe } from "@/lib/panel/cartera";
import { chatDe, huellasDe } from "@/lib/panel/chat";
import { casasParaMandar } from "@/lib/panel/propuestas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

// Lo que leen las pantallas de Chats. Con `cache` de React: la lista la piden el marco y la pantalla sin chat elegido, y el chat, su
// página y el nombre de la pestaña; se lee una vez.

/** Cuántos chats trae la lista. Los de más atrás salen al buscarlos. */
export const TOPE_LISTA = 200;

/** Todos, también los archivados (salen solo en su filtro). null si no se pudieron leer: nunca una lista vacía que no es. */
export const leerLista = cache(async () => {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return await bandejaDe(supabase, corredor.id, { limite: TOPE_LISTA, cerrados: true, conLosQueEsperan: true });
  } catch (error) {
    reportarFalla("error_lista_chats", { corredorId: corredor.id, error: errorSeguro(error) });
    return null;
  }
});

/** Con qué se compara para saber si la lista cambió. "" si no se pudo: a la siguiente pregunta se vuelve a leer todo. */
export const leerHuella = cache(async (): Promise<string> => {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return (await huellasDe(supabase, corredor.id, null)).lista;
  } catch (error) {
    reportarFalla("error_huella_de_chats", { corredorId: corredor.id, error: errorSeguro(error) });
    return "";
  }
});

export const leerChat = cache(async (id: string) => {
  const { supabase, corredor } = await sesionConCorredor();
  return chatDe(supabase, corredor, id);
});

/** Todos los clientes con su próximo paso y su dinero: las mismas cuentas de Inicio y Clientes. null si no se pudo: el chat sigue sin ellas. */
export const leerCartera = cache(async () => {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return await carteraDe(supabase, corredor);
  } catch (error) {
    reportarFalla("error_resumen_del_chat", { corredorId: corredor.id, error: errorSeguro(error) });
    return null;
  }
});

/** Las casas para mandarle, primero las que le sirven. null si no se pudieron leer: el chat sigue sin ellas. */
export const leerCasas = cache(async (contactoId: string) => {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    return await casasParaMandar(supabase, createAdminClient(), corredor, contactoId);
  } catch (error) {
    reportarFalla("error_casas_del_chat", { corredorId: corredor.id, error: errorSeguro(error) });
    return null;
  }
});
