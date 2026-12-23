"use client";

import { Suspense, useEffect, useState, type ComponentType } from "react";
import { useContadores } from "./ui/contadores";

type Props = { nombre: string; teNecesitan: number; zona: string };

/** Espera los números del menú: su aviso ("2 clientes te esperan") es el mismo de Chats. */
function ConNumero({ Mascota, ...resto }: { Mascota: ComponentType<Props> } & Omit<Props, "teNecesitan">) {
  return <Mascota {...resto} teNecesitan={useContadores()?.chats?.n ?? 0} />;
}

/** Carga a Patty flotante solo en computadora (≥ 900 px): en el teléfono ni siquiera se descarga. */
export function PattyMascotaCarga(props: Omit<Props, "teNecesitan">) {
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
  return Mascota ? (
    <Suspense fallback={null}>
      <ConNumero Mascota={Mascota} {...props} />
    </Suspense>
  ) : null;
}
