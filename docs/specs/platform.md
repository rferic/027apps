# Spec viva — Plataforma (API, errores, dinero, seguridad)

**Estado:** vigente
**Última revisión:** 2026-12-28
**Fuentes:** `docs/superpowers/specs/2026-10-24-027apps-design.md` y `2026-10-26-seguridad.md` (archivo
histórico, requisitos vigentes), ADRs 0002/0004/0007/0008/0009, `docs/conventions/security-checklist.md`.

## Requisitos

### REQ-platform-001 — Errores con envelope estable y sin fuga de internos

**Estado:** vigente

- **Given** un error de dominio o de puerta en `/api/v1`,
- **When** se devuelve al cliente,
- **Then** el cuerpo es el envelope de ADR 0007 (`error.code`, `error.message`, `error.request_id` y
  `details` opcional) sin SQL, stack traces, rutas internas ni secretos; cada código de dominio
  tiene su mensaje por defecto y su estado HTTP.

### REQ-platform-002 — Dinero en unidades menores y fechas/moneda deterministas

**Estado:** vigente

- **Given** un importe o un reparto entre miembros,
- **When** se valida y calcula,
- **Then** `amount_minor` es un entero en unidades menores, `currency` es ISO 4217, las fechas son
  ISO 8601, el redondeo es determinista y la suma de las partes de un reparto es exactamente el
  total (ADR 0008).

### REQ-platform-003 — Secretos cifrados, write-only y con nonce por cifrado

**Estado:** vigente

- **Given** un secreto guardado en ajustes (token, clave de proveedor, etc.),
- **When** se cifra y se lee por API,
- **Then** se cifra con AES-256-GCM y AAD por clave, cada cifrado usa un nonce nuevo y la API nunca
  devuelve el valor (solo `configured: true` o máscara); un texto cifrado manipulado descifra a
  `null` sin lanzar ni filtrar detalles.

### REQ-platform-004 — Escrituras idempotentes

**Estado:** vigente

- **Given** una escritura con `Idempotency-Key` o id de cliente,
- **When** se repite la misma petición con el mismo payload,
- **Then** se devuelve el resultado original sin duplicar el efecto; si el payload cambia con la
  misma clave, se responde `conflict`.

### REQ-platform-005 — Rate limiting en superficies públicas y presupuestos de escritura

**Estado:** vigente

- **Given** una superficie pública o una ruta autenticada,
- **When** se supera el límite por identidad/IP o el presupuesto de escritura,
- **Then** la puerta responde 429 con el envelope de error y el límite se aplica con un almacén
  compartido, sin filtrar si el recurso existe.

### REQ-platform-006 — Realtime autorizado por suscripción

**Estado:** vigente

- **Given** un canal realtime de grupo o módulo,
- **When** un no-miembro intenta suscribirse o leer,
- **Then** `core_can_subscribe` lo deniega, las suscripciones se limitan por identidad/sesión y el
  evento se publica solo tras el commit con la representación compartida (ADR 0006/0009).

### REQ-platform-007 — Matriz de autorización y auditoría de administración

**Estado:** vigente

- **Given** los roles `user`, `admin` y `super_admin` y las acciones de administración,
- **When** se ejecuta la matriz de permisos,
- **Then** el contrato de guard coincide con la matriz de roles, `user` recibe 403 en toda operación
  de administración y las acciones de administración quedan registradas en `admin_actions` sin
  secretos.
