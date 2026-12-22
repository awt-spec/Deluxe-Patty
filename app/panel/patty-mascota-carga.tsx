"use client";

import { useEffect, useState, type ComponentType } from "react";

type Props = { nombre: string; teNecesitan: number; zona: string };

/** Carga a Patty flotante solo en computadora (≥ 900 px): en el teléfono ni siquiera se descarga. */
export function PattyMascotaCarga(props: Props) {
  const [Mascota, setMascota] = useState<ComponentType<Props> | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    let cancelado = false;
    const cargar = () => {
      if (!mq.matches) return;
      import("./patty-mascota").then(
        (m) => !cancelado && setMascota(() => m.default),
        () => {
          // Sin red o fragmento viejo: Patty flotante es un extra, el panel sigue igual.
        },
      );
    };
    cargar();
    mq.addEventListener("change", cargar);
    return () => {
      cancelado = true;
      mq.removeEventListener("change", cargar);
    };
  }, []);
  return Mascota ? <Mascota {...props} /> : null;
}
