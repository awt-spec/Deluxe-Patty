"use client";

import { useRef, useState } from "react";
import type { ideasConEstado } from "@/lib/panel/cerebro-saber";
import { LIMITES } from "@/lib/panel/texto-libre";
import { escribirEnCampo } from "../ajustes/guardar";
import { BotonEnviar } from "../boton-enviar";
import { avisar } from "../ui/aviso-flotante";
import { CampoArea, CampoTexto } from "../ui/campos";
import { Enlace, Nota } from "../ui/piezas";
import { deshacerCambio, ensenar } from "./acciones";
import { FormularioConBorrador } from "./formulario";

// «Enséñale algo»: la pregunta, lo que debe contestar y las ideas de lo que casi siempre preguntan.

type Idea = ReturnType<typeof ideasConEstado>[number];

export function EnsenarleAlgo({ ideas, asistente, lugar }: { ideas: Idea[]; asistente: string; /** En la computadora va al lado y en el teléfono, arriba: cada uno recuerda lo suyo. */ lugar: "pc" | "tel" }) {
  const caja = useRef<HTMLDivElement>(null);
  const [elegida, setElegida] = useState<Idea | null>(null);
  const nuevas = ideas.filter((i) => !i.yaSabe);
  const sabidas = ideas.filter((i) => i.yaSabe).map((i) => i.nombre.toLowerCase());

  const elegir = (idea: Idea) => {
    setElegida(idea);
    const tema = caja.current?.querySelector<HTMLInputElement>('[name="tema"]');
    if (idea.teToca || !tema) return;
    const antes = tema.value;
    escribirEnCampo(tema, idea.tema);
    caja.current?.querySelector<HTMLTextAreaElement>('[name="respuesta"]')?.focus();
    // Lo que escribió la persona no se pierde por tocar una idea.
    if (antes.trim() && !ideas.some((i) => i.tema === antes))
      avisar({
        texto: "Cambié la pregunta por la idea",
        deshacer: async () => {
          escribirEnCampo(tema, antes);
          setElegida(null);
        },
      });
  };

  return (
    <div className="u-cerebro-ensenar" ref={caja}>
      {nuevas.length > 0 && (
        <div className="u-cerebro-ideas" role="group" aria-label="Ideas: lo que casi siempre preguntan" data-patty="cerebro-ejemplos">
          {nuevas.map((i) => (
            <button key={i.clave} type="button" className="u-cerebro-idea" aria-pressed={elegida?.clave === i.clave} onClick={() => elegir(i)}>
              {i.nombre}
            </button>
          ))}
        </div>
      )}
      {elegida?.teToca && (
        <Nota tono="azul" rol="status">
          De comisiones no les contesta a tus clientes: {asistente} te avisa para que lo hables tú. Está en{" "}
          <Enlace href="/panel/cerebro?ver=contesta">los temas que te pasa</Enlace>.
        </Nota>
      )}
      <FormularioConBorrador nombre={`ensenar-${lugar}`} accion={ensenar} alDeshacer={deshacerCambio} alListo={() => setElegida(null)} limpiar className="u-cerebro-ensenar-campos" etiqueta="Enseñarle algo">
        <CampoTexto nombre="tema" etiqueta="¿Qué te preguntan?" marcador="¿Aceptan mascotas en los alquileres?" maximo={LIMITES.tema} obligatorio dataPatty="cerebro-ensenar" />
        <CampoArea
          nombre="respuesta"
          etiqueta="¿Qué quieres que conteste?"
          marcador={elegida?.ejemplo || "Sí, perros pequeños, con un depósito extra de un mes."}
          maximo={LIMITES.respuesta}
          renglones={4}
          obligatorio
          dataPatty="cerebro-ensenar-respuesta"
        />
        <BotonEnviar texto="Enseñárselo" pendiente="Guardando…" tipo="primario" ancho="todo" />
      </FormularioConBorrador>
      {sabidas.length > 0 && <p className="u-suave u-chico">Ya sabe de {sabidas.length > 1 ? `${sabidas.slice(0, -1).join(", ")} y ${sabidas.at(-1)}` : sabidas[0]}.</p>}
    </div>
  );
}
