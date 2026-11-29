/**
 * Alta y baja de profesionales.
 *
 * La tabla existía desde el principio y se podía listar, pero **no había forma de crear uno**: el
 * único camino era escribir SQL. Un centro nuevo no podía dar un solo turno.
 *
 * Dar de baja **no borra**: el profesional deja de ofrecerse para agendar y conserva sus turnos y
 * comisiones históricas.
 */
import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import type { SchedulingContext } from "./appointment.ts";

export interface ProfessionalCreado {
  professionalId: string;
  fullName: string;
  branchId: string;
  active: boolean;
}

export async function createProfessional(
  context: SchedulingContext,
  input: { fullName: string; branchId: string; specialty?: string },
): Promise<ProfessionalCreado> {
  const nombre = input.fullName?.trim() ?? "";
  if (nombre.length < 5 || !nombre.includes(" ")) {
    throw new DomainError("VALIDATION_FAILED", "indicá nombre y apellido del profesional", {
      fullName: input.fullName,
    });
  }
  if (!input.branchId) {
    throw new DomainError("VALIDATION_FAILED", "el profesional necesita una sucursal");
  }

  return withTenantTx(context, async (tx) => {
    const rama = await tx.query("SELECT 1 FROM app.branch WHERE id = $1 AND active", [
      input.branchId,
    ]);
    if (rama.rowCount === 0) {
      throw new DomainError("VALIDATION_FAILED", "la sucursal no existe o está inactiva", {
        branchId: input.branchId,
      });
    }

    // se avisa del homónimo pero no se bloquea: dos personas pueden llamarse igual
    const parecidos = await tx.query(
      `SELECT id, full_name FROM scheduling.professional
        WHERE branch_id = $1 AND active AND lower(full_name) = lower($2)`,
      [input.branchId, nombre],
    );

    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.professional
         (tenant_id, id, branch_id, full_name, specialty, active, created_by)
       VALUES ($1,$2,$3,$4,$5,true,$6)`,
      [
        context.tenantId,
        id,
        input.branchId,
        nombre,
        input.specialty?.trim() || null,
        (context.userId ?? null) as UserId | null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "scheduling.professional.created",
        tenantId: context.tenantId as TenantId,
        payload: { professionalId: id, branchId: input.branchId },
      }),
    );

    return {
      professionalId: id,
      fullName: nombre,
      branchId: input.branchId,
      active: true,
      ...(parecidos.rowCount && parecidos.rowCount > 0
        ? { posiblesDuplicados: parecidos.rows.map((fila) => fila.full_name) }
        : {}),
    } as ProfessionalCreado;
  });
}

export async function changeProfessionalStatus(
  context: SchedulingContext,
  professionalId: string,
  active: boolean,
): Promise<{ professionalId: string; active: boolean; turnosFuturos: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "UPDATE scheduling.professional SET active = $2, updated_at = now() WHERE id = $1 RETURNING id",
      [professionalId, active],
    );
    if (!rows[0]) {
      throw new DomainError("NOT_FOUND", "el profesional no existe", { professionalId });
    }

    const futuros = await tx.query(
      `SELECT count(*)::int AS n FROM scheduling.appointment
        WHERE professional_id = $1 AND starts_at > now()
          AND status NOT IN ('cancelled', 'no_show')`,
      [professionalId],
    );

    return {
      professionalId,
      active,
      turnosFuturos: Number(futuros.rows[0]?.n ?? 0),
    };
  });
}
