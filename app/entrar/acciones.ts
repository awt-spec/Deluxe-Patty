"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { abrirSesionDemo } from "@/lib/panel/demo";
import { COOKIE_DEMO } from "@/lib/panel/entrada";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { COOKIE_CORREDOR } from "@/lib/panel/sesion";
import { esRutaInterna } from "@/lib/panel/sesion-vencida";
import { COOKIE_VOLVER, opcionesBorrarVolver, opcionesCookieVolver, valorCookieVolver } from "@/lib/panel/volver-enlace";
import { clienteConSesion } from "@/lib/supabase/servidor";

// Entrar al panel. Lo que no se puede se contesta sin salir de la pantalla, así no se pierde lo escrito, y nunca se dice si un
// correo tiene cuenta. En los registros, solo el tipo y el código del error.

function leerCorreo(f: FormData): string | null {
  const correo = String(f.get("correo") ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? correo : null;
}

/** Entra con correo y contraseña. Si la sesión se cerró en medio de algo, vuelve a esa pantalla (`volver`, solo /panel/...). */
export async function iniciarSesion(f: FormData): Promise<Resultado> {
  const correo = leerCorreo(f);
  if (!correo) return mal("Escribe tu correo completo, como nombre@correo.com.", "correo");
  const contrasena = String(f.get("contrasena") ?? "");
  if (!contrasena) return mal("Escribe tu contraseña.", "contrasena");
  const noSon = mal("El correo o la contraseña no son correctos. Revísalos o pide un enlace para entrar.", "contrasena");
  if (contrasena.length > 200) return noSon;
  const { error } = await (await clienteConSesion()).auth.signInWithPassword({ email: correo, password: contrasena });
  if (error?.status === 429) return mal("Van muchos intentos seguidos. Espera unos minutos y vuelve a probar.");
  if (error?.status && error.status < 500) return noSon;
  if (error) {
    console.error(JSON.stringify({ evento: "error_entrar", error: errorSeguro(error) }));
    return mal("No se pudo entrar en este momento. Vuelve a intentarlo.");
  }
  await olvidarCuentaAnterior();
  const volver = f.get("volver");
  redirect(esRutaInterna(volver) ? volver : "/panel");
}

/** Manda por correo un enlace para entrar sin contraseña. Contesta lo mismo exista o no la cuenta. */
export async function pedirEnlace(f: FormData): Promise<Resultado> {
  const correo = leerCorreo(f);
  if (!correo) return mal("Escribe tu correo completo y te mandamos el enlace.", "correo");
  // La pantalla a la que volver queda en una cookie para cuando se abra el enlace: no va en el enlace porque Supabase solo
  // acepta direcciones de vuelta de su lista de permitidas.
  const volver = valorCookieVolver(f.get("volver"));
  const almacen = await cookies();
  if (volver) almacen.set(COOKIE_VOLVER, volver, opcionesCookieVolver);
  else almacen.delete({ name: COOKIE_VOLVER, ...opcionesBorrarVolver });
  // La dirección del enlace sale de la configuración; el encabezado Origin queda solo para local.
  const origen = process.env.NEXT_PUBLIC_URL_APP || (await headers()).get("origin") || "";
  const supabase = await clienteConSesion();
  // shouldCreateUser: false — solo entran usuarios creados por soporte y enlazados a un corredor.
  const { error } = await supabase.auth.signInWithOtp({
    email: correo,
    options: { shouldCreateUser: false, emailRedirectTo: `${origen}/auth/confirmar` },
  });
  if (error) {
    console.error(JSON.stringify({ evento: "error_enlace", error: errorSeguro(error) }));
    if (error.status === 429) return mal("Ya se pidieron varios enlaces seguidos. Espera unos minutos y vuelve a pedirlo.");
    // Sin servidor falla para todos y se puede decir. Con un 500 el correo no salió, y eso solo pasa si la cuenta existe.
    if (!error.status || error.status > 500) return mal("No se pudo mandar el enlace en este momento. Vuelve a intentarlo.");
  }
  return bien();
}

/** "Ver la demo": entra sin correo a la cuenta de demo, con datos ficticios. */
export async function entrarDemo(): Promise<Resultado> {
  const listo = await abrirSesionDemo().catch((e: unknown) => {
    console.error(JSON.stringify({ evento: "error_demo", paso: "excepcion", tipo: e instanceof Error ? e.name : "desconocido" }));
    return false;
  });
  if (!listo) return mal("La demo no está disponible en este momento.");
  await olvidarCuentaAnterior();
  (await cookies()).set(COOKIE_DEMO, "si", { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 24 * 60 * 60 });
  redirect("/panel");
}

async function olvidarCuentaAnterior() {
  const almacen = await cookies();
  almacen.delete(COOKIE_CORREDOR);
  almacen.delete(COOKIE_DEMO);
}
