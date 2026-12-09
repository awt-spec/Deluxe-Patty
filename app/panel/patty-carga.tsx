"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

type Props = { nombre: string; corredor: string };

/**
 * Carga el chat flotante de Patty (pesado) la primera vez que se pide: con el evento "abrir-patty" o "guiar-patty".
 * Ese primer evento se guarda y se repite en cuanto el chat está montado (con sus oyentes puestos); después se
 * queda montado.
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
          // Sin red o chunk viejo: se deja pedir otra vez.
          pidiendo.current = false;
          cola.current = [];
        },
      );
    };
    const guardar = (e: Event) => {
      if (montado.current) return; // ya escucha el chat
      cola.current.push(new CustomEvent(e.type, { detail: (e as CustomEvent).detail }));
      cargar();
    };
    window.addEventListener("abrir-patty", guardar);
    window.addEventListener("guiar-patty", guardar);
    return () => {
      window.removeEventListener("abrir-patty", guardar);
      window.removeEventListener("guiar-patty", guardar);
    };
  }, []);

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
