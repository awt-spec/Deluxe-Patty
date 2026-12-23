"use client";

import { Formulario } from "../ui/formulario";

// El `Formulario` del kit para las pantallas de clientes que todavía usan <input> sueltos: no son los campos del kit y no muestran
// el motivo a su lado, así que sale siempre al pie. Con los campos del kit ya no hace falta.
export function FormularioAlPie({ accion, ...resto }: React.ComponentProps<typeof Formulario>) {
  return (
    <Formulario
      {...resto}
      accion={async (f) => {
        const r = await accion(f);
        return r && !r.ok ? { ...r, campo: undefined } : r;
      }}
    />
  );
}
