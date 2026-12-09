# ADR-015 · TOTP obligatorio para roles administrativos, con período de gracia (IAM-03)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`IAM-03` dice "TOTP obligatorio para perfiles administrativos". La implementación real
(`HU-080`) solo exige el código a quien **ya confirmó** un factor (`if (mfa?.confirmed)`) — nadie
es forzado a inscribirse por tener un rol administrativo, y no hay ninguna pantalla que lo
empuje. Faltaba decidir cuándo forzar la inscripción: ¿de inmediato en el próximo login, con un
margen de días, o seguir sin forzarlo?

## Decisión

**Forzar la inscripción en el próximo login, con un período de gracia.**

- Un usuario con un rol administrativo que todavía no confirmó TOTP puede seguir usando el
  sistema con normalidad durante el período de gracia, pero ve un aviso persistente.
- Vencido el período de gracia, el login lo lleva directo al flujo de inscripción
  (`enrollTotp`/`confirmTotp`, ya construidos por `HU-080`) antes de dejarlo entrar a cualquier
  otra cosa.
- El período de gracia por defecto es de **7 días** desde que el rol administrativo le fue
  asignado (no desde que se agregue este mecanismo — alguien que ya es admin desde hace meses no
  debería quedar bloqueado el primer día que se despliega esto; la historia que lo implemente
  define la migración para los administradores ya existentes, dándoles el mismo margen desde el
  día del despliegue).
- "Rol administrativo" se define igual que ya lo hace el resto del sistema donde esa distinción
  existe (a confirmar contra el catálogo de roles de `iam` al implementar — no se inventa una
  lista nueva en este ADR).

## Cuándo revisar esto

Si el margen de 7 días resulta mucho o poco en la práctica (quejas de usuarios bloqueados, o al
revés, períodos de gracia usados como forma de nunca inscribirse), se ajusta el número — no hace
falta un ADR nuevo para cambiar un parámetro, solo para cambiar el mecanismo.

## Consecuencias

**Se gana**: `IAM-03` deja de ser un requisito solo documentado — los roles más sensibles del
sistema terminan con doble factor de verdad, no solo quien elige activarlo.

**Se pierde / queda pendiente**: todavía no hay ninguna pantalla de TOTP en `apps/web` (otra
brecha ya señalada en `pendientes.md`) — forzar la inscripción sin esa pantalla significa, como
mínimo, construirla como parte de esta misma historia.
