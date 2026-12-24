"use client";

import { hayMonto } from "@/lib/crm/dinero";
import type { CifrasDuenos } from "@/lib/panel/duenos";
import { miles } from "@/lib/panel/formato-panel";
import { partesDinero } from "@/lib/panel/inicio-reglas";
import { Cifra } from "../ui/piezas";

/** Cada cifra abre justo los dueños que cuenta (`enLaLista` usa las mismas reglas). */
export function CifrasDeDuenos({ c, mes }: { c: CifrasDuenos; /** "diciembre". */ mes: string }) {
  const valor = partesDinero(c.valor);
  const sinPrecio = c.sinPrecio === 0 ? "" : c.sinPrecio === 1 ? "1 no dice precio" : `${c.sinPrecio} no dicen precio`;
  const lista = (etapa: string) => `/panel/duenos?etapa=${etapa}`;
  return (
    <div className="u-duenos-cifras-caja">
      <div className="u-duenos-cifras" role="group" aria-label="Cómo van tus dueños">
        <Cifra etiqueta="Encontrados" href={lista("mes")} valor={miles(c.encontradosMes)} nota={`En ${mes} · ${miles(c.total)} en total`} />
        <Cifra etiqueta="Por escribirles" href={lista("nuevo")} valor={miles(c.porEscribir)} nota="Ahora" />
        <Cifra etiqueta="Conversando" href={lista("conversando")} valor={miles(c.conversando)} nota="Les escribiste y no han firmado" />
        <Cifra
          etiqueta="Valor en conversación"
          href={lista("conversando")}
          valor={hayMonto(c.valor) ? valor.principal : "—"}
          nota={[valor.ademas && `y ${valor.ademas}`, sinPrecio].filter(Boolean).join(" · ") || (hayMonto(c.valor) ? "Lo que piden entre todos" : "Todavía no conversas con ninguno")}
        />
        <Cifra
          etiqueta="Firmadas y publicadas"
          href={lista("firmadas")}
          valor={miles(c.firmadas)}
          nota={c.firmadasMes ? `${c.firmadasMes} se ${c.firmadasMes === 1 ? "movió" : "movieron"} en ${mes}` : `Ninguna en ${mes}`}
        />
        <Cifra etiqueta="Se cayeron" href={lista("cayeron")} valor={miles(c.cayeron)} nota="En total" />
      </div>
    </div>
  );
}
