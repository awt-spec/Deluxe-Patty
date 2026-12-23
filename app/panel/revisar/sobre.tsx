import { etiquetaHorario } from "@/lib/agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { montoExacto } from "@/lib/crm/dinero";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { resumenBusca, telefonoBonito } from "@/lib/crm/perfil";
import { precio } from "@/lib/formato";
import { haceDias, haceRato } from "@/lib/panel/atencion-reglas";
import { aQuien, enUnaLinea } from "@/lib/panel/chat-reglas";
import { ETIQUETA_ESTADO } from "@/lib/panel/formularios";
import type { Tarjeta as Espera } from "@/lib/panel/pendientes";
import { resumenSobre } from "@/lib/panel/revisar-reglas";
import { IconoCasa } from "../iconos";
import { Miniatura } from "../miniatura";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Chip, Dato, Datos, Enlace } from "../ui/piezas";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";

// Lo que conviene tener a mano para contestarle a un cliente sin abrir su ficha: qué ofreció, qué casa quiere, su visita, lo que se le
// quedó de hacer y lo último que pasó. Lo que no hay, no sale.

const HISTORIA_A_LA_VISTA = 3;

export function Sobre({ t, ahora, zona }: { t: Espera; ahora: Date; zona: string }) {
  const { cliente, casa, oferta, proximaVisita: visita, recordatorio } = t;
  const busca = resumenBusca(cliente.busca);
  const hoy = fechaIso(fechaLocal(ahora, zona));
  return (
    <TarjetaPlegable
      titulo={`Sobre ${aQuien(cliente)}`}
      resumen={resumenSobre(t)}
      className="u-revisar-sobre"
      accion={<Enlace href={`/panel/clientes/${cliente.id}`}>Ver su ficha</Enlace>}
    >
      <Datos columnas={1}>
        {oferta && (
          <Dato nombre="Ofreció">
            <span className="u-num">{montoExacto(oferta.monto, oferta.moneda)}</span>
          </Dato>
        )}
        {casa && (
          <Dato nombre={oferta ? "Por esta casa" : "Le interesa"}>
            <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-revisar-sobre-casa">
              <span className="u-revisar-sobre-foto">{casa.foto ? <Miniatura src={casa.foto} ancho={160} loading="lazy" /> : <IconoCasa tamano={20} />}</span>
              <span className="u-revisar-sobre-casa-texto">
                <span>{casa.titulo}</span>
                <span className="u-revisar-sobre-menor">
                  {[casa.precio ? precio(casa.precio, casa.moneda) + (casa.operacion === "alquiler" ? " al mes" : "") : null, casa.zona].filter(Boolean).join(" · ")}
                </span>
                {casa.estado !== "activa" && <Chip tono="ambar">{ETIQUETA_ESTADO[casa.estado as keyof typeof ETIQUETA_ESTADO] ?? casa.estado}</Chip>}
              </span>
            </EnlaceRapido>
          </Dato>
        )}
        {busca && <Dato nombre="Busca">{busca}</Dato>}
        {visita && (
          <Dato nombre={visita.confirmada ? "Próxima visita" : "Próxima visita, sin confirmar"}>
            <EnlaceRapido href={`/panel/agenda/visita/${visita.id}`} className="u-revisar-sobre-enlace">
              {sinPartirHora(etiquetaHorario(new Date(visita.inicio), zona))}
              {visita.casa && <span className="u-revisar-sobre-menor">{visita.casa}</span>}
            </EnlaceRapido>
          </Dato>
        )}
        {recordatorio && (
          <Dato nombre="Recordatorio">
            {haceDias(diasEntreFechas(recordatorio.fecha, hoy))}
            {recordatorio.nota && <span className="u-revisar-sobre-menor">{recordatorio.nota}</span>}
          </Dato>
        )}
        {cliente.notas?.trim() && (
          <Dato nombre="Tus notas">
            <span className="u-revisar-sobre-notas">{cliente.notas.trim()}</span>
          </Dato>
        )}
        {t.historia.length > 0 && (
          <Dato nombre="Lo último">
            <ul className="u-revisar-sobre-historia">
              {t.historia.slice(0, HISTORIA_A_LA_VISTA).map((h) => (
                <li key={h.id} className="u-revisar-sobre-paso">
                  <span className="u-revisar-sobre-dicho">{sinPartirHora(enUnaLinea(h.texto))}</span>
                  <span className="u-revisar-sobre-cuando">{haceRato(h.cuando, ahora, zona)}</span>
                </li>
              ))}
            </ul>
          </Dato>
        )}
        <Dato nombre="Teléfono">
          <span className="u-num">{telefonoBonito(cliente.telefono)}</span>
          {t.ventana.abierta && <span className="u-revisar-sobre-menor">{sinPartirHora(t.ventana.dice)}</span>}
        </Dato>
      </Datos>
    </TarjetaPlegable>
  );
}
