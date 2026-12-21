import { NoEncontrado, estado } from "../entorno";

// lib/admin/superadmin: quien no es superadmin recibe 404, como en producción.
export async function sesionSuperadmin() {
  if (!estado.superadmin) throw new NoEncontrado();
  return { usuario: { id: "su", email: estado.superadmin }, correo: estado.superadmin };
}
export async function esSuperadmin(usuario: { email?: string | null } | null | undefined) {
  return !!usuario?.email && usuario.email === estado.superadmin;
}
