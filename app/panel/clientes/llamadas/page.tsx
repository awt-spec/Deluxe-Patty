import type { Metadata } from "next";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { armarLista, paraLlamar, porQueLlamar } from "@/lib/crm/lista-clientes";
import type { Etapa } from "@/lib/crm/perfil";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Pagina } from "../../ui/piezas";
import { datosDeLaLista } from "../(lista)/datos";
import { loUltimoQueSeDijo } from "./datos";
import { Ronda, type Llamada } from "./ronda";
import "./ronda.css";

// Llamar uno por uno a los que tocan hoy, los atrasados y los que se enfrían: por qué, qué busca y lo último que se dijeron. Al colgar
// se anota cómo fue, queda el próximo recordatorio y sale el que sigue.

export const metadata: Metadata = { title: "Llamar uno por uno" };

export default async function RondaDeLlamadas() {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const cola = paraLlamar(armarLista(await datosDeLaLista(supabase, corredor, ahora)));
  const dichos = await loUltimoQueSeDijo(
    supabase,
    corredor,
    cola.map((f) => f.c.id),
    ahora,
  );
  const llamadas = cola.map(
    (f): Llamada => ({
      id: f.c.id,
      nombre: f.nombre,
      nombreReal: f.c.nombre,
      telefono: f.telefono,
      marcar: f.c.telefono,
      etapa: f.c.etapa as Etapa,
      interes: f.c.interes && { nivel: f.c.interes.nivel, razones: f.c.interes.razones },
      porQue: porQueLlamar(f.c, ahora, corredor.zona_horaria),
      busca: f.pide,
      casa: f.casa && { id: f.casa.id, titulo: f.casa.titulo, aviso: f.casa.aviso },
      vale: f.valor && f.valor.de !== "presupuesto" ? { texto: f.valor.texto, alMes: f.valor.alMes, ofrecio: f.valor.de === "oferta" } : null,
      dichos: dichos.get(f.c.id) ?? [],
      chat: f.c.chat,
      vencido: f.c.recordatorio !== null && f.c.recordatorio.cuando !== "futuro",
    }),
  );
  return (
    <Pagina className="u-clientes-ronda">
      <Ronda llamadas={llamadas} hoy={fechaIso(fechaLocal(ahora, corredor.zona_horaria))} />
    </Pagina>
  );
}
