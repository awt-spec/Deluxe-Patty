import Link from "next/link";
import { precio } from "@/lib/formato";
import { telefonoBonito } from "@/lib/crm/perfil";
import { MAX_FOTOS_PROPUESTA, mensajePropuesta, type Propuesta } from "@/lib/crm/propuestas";
import type { Corredor } from "@/lib/datos/tipos";
import { nuevoEnvio, CAMPO_ENVIO } from "@/lib/panel/una-vez";
import { abrirWhatsAppPropuesta, descartarPropuesta, enviarPropuesta } from "./propuestas-acciones";
import { BotonEnviar } from "./boton-enviar";
import { IconoCasa } from "./iconos";
import "./propuestas.css";

// "Casas para tus clientes": una casa nueva que le encaja a un cliente, con el mensaje ya escrito (se puede cambiar).
// Enviar solo aparece con la ventana de 24 horas abierta; si no, se abre el WhatsApp de la corredora con el texto puesto.

export function CasasParaClientes({
  propuestas,
  corredor,
  volver,
  maximo,
  total,
}: {
  propuestas: Propuesta[];
  corredor: Pick<Corredor, "nombre_contacto">;
  volver: "/panel" | "/panel/revisar";
  /** Cuántas se dibujan (en Inicio, pocas; en Revisar, todas). */
  maximo?: number;
  /** Cuántas hay en total, para el enlace "Ver todas". */
  total?: number;
}) {
  if (propuestas.length === 0) return null;
  const vistas = propuestas.slice(0, maximo ?? propuestas.length);
  const hay = total ?? propuestas.length;
  return (
    <section className="propuestas" id="casas-para-clientes" aria-label="Casas para tus clientes" data-patty="casas-para-clientes">
      <h2>
        <IconoCasa tamano={20} /> Casas para tus clientes
      </h2>
      <p className="suave">Entraron casas nuevas que le sirven a clientes tuyos. Revisa el mensaje y mándaselo: no sale nada solo.</p>
      <ul className="propuestas-lista">
        {vistas.map((p) => {
          const nombre = p.cliente.nombre ?? telefonoBonito(p.cliente.telefono);
          const texto = mensajePropuesta(p.cliente, p.casa, corredor);
          const id = `${p.cliente.id}-${p.casa.id}`;
          return (
            <li key={id} className="propuesta">
              <form className="pila">
                <input type="hidden" name="contacto" value={p.cliente.id} />
                <input type="hidden" name="casa" value={p.casa.id} />
                <input type="hidden" name="volver" value={volver} />
                <input type="hidden" name={CAMPO_ENVIO} value={nuevoEnvio()} />
                <div className="propuesta-cabeza">
                  <span className="propuesta-foto">
                    {p.casa.foto ? (
                      // eslint-disable-next-line @next/next/no-img-element -- foto de la casa desde el Storage propio (tamaño fijo, sin optimizar)
                      <img src={p.casa.foto} alt="" loading="lazy" />
                    ) : (
                      <IconoCasa tamano={32} />
                    )}
                  </span>
                  <span className="propuesta-quien">
                    <span className="suave">Para</span>
                    <Link href={`/panel/clientes/${p.cliente.id}`}>
                      <strong>{nombre}</strong>
                    </Link>
                    <span className="propuesta-casa">{p.casa.titulo}</span>
                    {p.casa.precio !== null && <span className="suave">{precio(p.casa.precio, p.casa.moneda)}</span>}
                  </span>
                </div>
                <label htmlFor={`propuesta-${id}`} className="revisar-etiqueta">
                  {p.cliente.nombre?.trim() ? `Mensaje para ${p.cliente.nombre.trim().split(/\s+/)[0]}` : "Mensaje para este cliente"}
                </label>
                <textarea id={`propuesta-${id}`} name="texto" defaultValue={texto} rows={Math.min(10, Math.max(5, Math.ceil(texto.length / 38)))} />
                {p.ventana.abierta && p.casa.foto && <p className="suave">Va con hasta {MAX_FOTOS_PROPUESTA} fotos de la casa.</p>}
                {!p.ventana.abierta && <p className="aviso">{p.ventana.razon}</p>}
                <div className="propuesta-botones">
                  {p.ventana.abierta ? (
                    <>
                      <BotonEnviar texto="Enviar" pendiente="Enviando…" formAction={enviarPropuesta} className="verde grande" />
                      <BotonEnviar texto="Abrir WhatsApp" pendiente="Abriendo…" formAction={abrirWhatsAppPropuesta} className="enlace" />
                    </>
                  ) : (
                    <BotonEnviar texto="Abrir WhatsApp" pendiente="Abriendo…" formAction={abrirWhatsAppPropuesta} className="verde grande" />
                  )}
                </div>
                <BotonEnviar texto="No es para este cliente" pendiente="Un momento…" formAction={descartarPropuesta} className="enlace propuesta-no" />
              </form>
            </li>
          );
        })}
      </ul>
      {hay > vistas.length && (
        <Link href="/panel/revisar#casas-para-clientes" className="boton">
          Ver las {hay} propuestas
        </Link>
      )}
    </section>
  );
}
