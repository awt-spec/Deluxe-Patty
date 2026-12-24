import type { ReactNode } from "react";
import { montoClaro } from "@/lib/crm/contable";
import type { Montos } from "@/lib/crm/dinero";
import { monedasCon } from "@/lib/panel/resultados-reglas";

// Lo que se repite en los bloques de Resultados.

/** Un renglón por moneda: dólares y colones nunca se suman ni comparten renglón. */
export function Dinero({ de, vacio = "—" }: { de: Montos; vacio?: string }) {
  const monedas = monedasCon(de);
  if (!monedas.length) return <span className="u-suave">{vacio}</span>;
  return (
    <span className="u-resultados-dinero">
      {monedas.map((k) => (
        <span key={k} className="u-num">
          {montoClaro(de[k], k)}
        </span>
      ))}
    </span>
  );
}

/** Lo que dicen los números del bloque, en una frase. Sin bastantes casos no hay frase y no sale nada. */
export function Conclusion({ children }: { children: ReactNode }) {
  return children ? <p className="u-resultados-conclusion">{children}</p> : null;
}
