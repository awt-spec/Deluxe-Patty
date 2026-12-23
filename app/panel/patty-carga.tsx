"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { accionAsistente } from "@/lib/panel/barra";
import { avisar } from "./ui/aviso-flotante";

type Props = { nombre: string; corredor: string };

/**
 * Carga el chat con la asistente (pesado) la primera vez que se pide: con el evento "abrir-patty" o "guiar-patty". Ese primer
 * evento se guarda y se repite en cuanto el chat está montado (con sus oyentes puestos); después se queda montado.
 */
export function PattyCarga(props: Props) {
  const [Chat, setChat] = useState<ComponentType<Props> | null>(null);
  const cola = useRef<CustomEvent[]>([]);
  const pidiendo = useRef(false);
  const montado = useRef(false);

  useEffect(() => {
    const cargar = () => {
      if (pidiendo.current) return;
      pidiendo.current = true;
      import("./patty").then(
        (m) => setChat(() => m.Patty),
        () => {
          // Sin conexión, o hay una versión nueva del panel: se dice, y se puede pedir otra vez.
          pidiendo.current = false;
          cola.current = [];
          avisar({ texto: `No pude abrir el chat con ${props.nombre}. Revisa la conexión y toca otra vez.`, tono: "mal" });
        },
      );
    };
    const guardar = (e: Event) => {
      if (montado.current) return; // ya escucha el chat
      const { detail } = e as CustomEvent;
      // En su pantalla contesta ella misma, y «suelta el cursor» no hace falta si no hay guía.
      if (e.type === "abrir-patty" ? accionAsistente(window.location.pathname) === "aqui" : detail === null) return;
      cola.current.push(new CustomEvent(e.type, { detail }));
      cargar();
    };
    window.addEventListener("abrir-patty", guardar);
    window.addEventListener("guiar-patty", guardar);
    return () => {
      window.removeEventListener("abrir-patty", guardar);
      window.removeEventListener("guiar-patty", guardar);
    };
  }, [props.nombre]);

  // Al quedar montado el chat (sus efectos corren antes que este) se repiten los pedidos que llegaron mientras cargaba.
  useEffect(() => {
    if (!Chat) return;
    montado.current = true;
    const pendientes = cola.current;
    cola.current = [];
    for (const e of pendientes) window.dispatchEvent(e);
  }, [Chat]);

  return Chat ? <Chat {...props} /> : null;
}
