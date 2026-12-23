import { esCuentaDemo } from "@/lib/panel/ajustes-cuenta";
import { cuandoDicho } from "@/lib/panel/ajustes-estado";
import { elegirCorredor, salir } from "../acciones";
import { BotonEnviar } from "../boton-enviar";
import { CampoLista } from "../ui/campos";
import { Columna, Dato, Datos, Enlace, Tarjeta } from "../ui/piezas";
import type { PropsSeccion } from "./datos";
import { FormularioContrasena, PattyFlotando, SalirDeTodos } from "./formularios";

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function SeccionCuenta({ sesion: { corredor, corredores, usuario }, ahora }: PropsSeccion) {
  const correo = usuario.email ?? "";
  const demo = esCuentaDemo(correo);
  const asistente = corredor.nombre_asistente ?? "Patty";
  return (
    <div className="u-ajustes-columnas">
      <Columna>
        <Tarjeta titulo="Tu acceso">
          <Datos columnas={1}>
            <Dato nombre="Correo con el que entras">{correo}</Dato>
            <Dato nombre="Cuenta de">{corredor.nombre}</Dato>
            {usuario.last_sign_in_at && <Dato nombre="Última vez que entraste">{mayuscula(cuandoDicho(usuario.last_sign_in_at, ahora, corredor.zona_horaria))}</Dato>}
          </Datos>
        </Tarjeta>
        {!demo && (
          <Tarjeta titulo="Cambiar la contraseña" pie="Al cambiarla, tus otros aparatos quedan afuera hasta que vuelvas a entrar en ellos.">
            <FormularioContrasena correo={correo} />
          </Tarjeta>
        )}
      </Columna>
      <Columna>
        <Tarjeta titulo="Salir">
          <p>{demo ? "Sales de la demostración en este aparato." : "Cierra tu sesión en este aparato. En los demás sigue abierta."}</p>
          <div className="u-ajustes-guardar">
            <form action={salir}>
              <BotonEnviar tipo="normal" texto="Salir" pendiente="Saliendo…" />
            </form>
            {!demo && <SalirDeTodos />}
          </div>
        </Tarjeta>
        {corredores.length > 1 && (
          <Tarjeta titulo="Ver la cuenta de otro corredor" apoyo="Solo soporte.">
            <form action={elegirCorredor} className="u-ajustes-agregar">
              <CampoLista nombre="corredor" etiqueta="Corredor" valor={corredor.id} opciones={corredores.map((c) => ({ valor: c.id, nombre: c.nombre }))} />
              <BotonEnviar tipo="normal" texto="Ver" pendiente="Abriendo…" />
            </form>
          </Tarjeta>
        )}
        <Tarjeta titulo="La pantalla" className="u-solo-pc">
          <PattyFlotando asistente={asistente} />
        </Tarjeta>
        <Tarjeta titulo="Privacidad">
          <p>Cómo se cuidan los datos de tus clientes y de los dueños, según la Ley 8968.</p>
          <div>
            <Enlace href="/privacidad" fuera>
              Leer el aviso de privacidad
            </Enlace>
          </div>
        </Tarjeta>
      </Columna>
    </div>
  );
}
