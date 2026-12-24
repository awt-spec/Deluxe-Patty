import { lineaCerebro, type CuentasCerebro, type PestanaCerebro } from "@/lib/panel/cerebro-vistas";
import { Cabecera, Pestanas } from "../ui/piezas";
import { NOMBRE_CEREBRO } from "./nombre";

/** Título, lo que sabe en una línea y las cuatro pestañas. Probarla tiene su propia ruta y se ve igual. */
export function CabeceraCerebro({ pestana, asistente, sola, cuentas }: { pestana: PestanaCerebro; asistente: string; sola: boolean; cuentas: CuentasCerebro }) {
  return (
    <Cabecera titulo={NOMBRE_CEREBRO} apoyo={lineaCerebro(asistente, cuentas, sola)}>
      <Pestanas
        etiqueta={`Partes de ${NOMBRE_CEREBRO}`}
        actual={pestana}
        items={[
          { id: "resumen", nombre: "Resumen", href: "/panel/cerebro", numero: cuentas.preguntas || null, tonoNumero: "ambar", dataPatty: "cerebro-seccion-necesita" },
          { id: "ensenarle", nombre: "Enseñarle", href: "/panel/cerebro?ver=sabe", dataPatty: "cerebro-seccion-sabe" },
          { id: "contesta", nombre: "Cómo contesta", href: "/panel/cerebro?ver=contesta", dataPatty: "cerebro-seccion-contesta" },
          { id: "probarla", nombre: "Probarla", href: "/panel/probar", dataPatty: "cerebro-probar" },
        ]}
      />
    </Cabecera>
  );
}
