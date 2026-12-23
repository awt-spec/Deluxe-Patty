import { comoCifra } from "@/lib/crm/casas-ventanas";
import { monedaDe, type Moneda } from "@/lib/crm/dinero";
import type { Resultado } from "@/lib/panel/resultado";
import { montoEscrito } from "@/lib/propiedades/datos-casa";

// «372 mil» y «₡95 millones» se entienden como en las ventanas de las casas: viajan con la cifra completa y con la moneda que se
// escribió. Lo que tiene dos lecturas («1.250 millones») va tal cual y lo explica el servidor.

type Accion = (f: FormData) => Promise<Resultado>;

/** El monto y su moneda, como los va a leer el servidor: para la cuenta que se ve mientras se escribe. */
export function montoLeido(escrito: string, moneda: Moneda): { monto: string; moneda: Moneda } {
  const { precio: monto, moneda: cual } = comoCifra({ precio: escrito, moneda });
  return { monto, moneda: cual };
}

/** «15 mil» de comisión es un monto. «5», «5 %» y «$50» se quedan como están: ahí el símbolo dice qué son. */
export const comisionLeida = (escrita: string): string => (/\d ?(?:mil|k|mm|mill[oó]n(?:es)?)(?![a-z])/i.test(escrita) ? montoEscrito(escrita).cifra : escrita);

/** `monto` y `moneda`: los nombres de esos campos. Manda una copia: el formulario compara lo que mandó con lo que sigue escrito. */
export const conCifra =
  (accion: Accion, monto: string, moneda: string): Accion =>
  (f) => {
    const copia = new FormData();
    for (const [k, v] of f) copia.append(k, v);
    if (f.has(monto)) {
      const leido = montoLeido(String(f.get(monto)), monedaDe(f.get(moneda)));
      copia.set(monto, leido.monto);
      copia.set(moneda, leido.moneda);
    }
    if (f.has("comision")) copia.set("comision", comisionLeida(String(f.get("comision"))));
    return accion(copia);
  };
