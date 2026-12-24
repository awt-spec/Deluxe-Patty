import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { ComoAvisar } from "@/lib/panel/visita-reglas";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoChats } from "../../iconos";
import "./mensaje.css";

// Lo que se le va a decir al cliente sobre su visita, antes de mandarlo: el mismo texto que sale (lib/agenda/mensaje-visita.ts).

/** El mensaje como se va a ver en su WhatsApp. */
export function MensajeAlCliente({ texto, titulo }: { texto: string; titulo: string }) {
  return (
    <figure className="u-visita-mensaje">
      <figcaption className="u-visita-mensaje-titulo">{titulo}</figcaption>
      <blockquote className="u-visita-mensaje-texto">{sinPartirHora(texto)}</blockquote>
    </figure>
  );
}

/** Cuando desde aquí no se le puede escribir: por qué, y el mismo texto listo para mandarlo desde el WhatsApp de quien vende. */
export function MandarloPorFuera({ como, telefono, texto }: { como: ComoAvisar; telefono: string | null; texto: string }) {
  if (como.puede) return null;
  return (
    <div className="u-visita-fuera">
      <p className="u-suave">
        {como.porque} {telefono ? "Mándaselo tú, ya va escrito:" : "Escribe su teléfono y te lo dejo escrito para que se lo mandes tú."}
      </p>
      {telefono && (
        <EnlaceWhatsApp telefono={telefono} texto={texto} className="u-boton">
          <IconoChats tamano={18} />
          Abrir WhatsApp con el mensaje
        </EnlaceWhatsApp>
      )}
    </div>
  );
}
