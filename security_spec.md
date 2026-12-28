# Especificación de Seguridad Firestore (Phase 0 TDD)

## Invariantes de Datos
1. Un usuario solo puede crear o leer su propio perfil en `/users/{userId}` (`uid == request.auth.uid`), salvo el propietario administrador (`isAdmin()`).
2. Un usuario normal nunca puede auto-asignarse `role == 'admin'` ni cambiar libremente su `plan` a `'premium'` sin presentar un código VIP existente y activo en `/vipCodes/{codeId}` (`active == true`).
3. La colección `/vipCodes/{codeId}` solo puede ser listada, creada, modificada o eliminada por el propietario administrador (`isAdmin()`). Cualquier usuario puede consultar únicamente un código exacto mediante `get` si conoce su ID válido.
4. `uid` y `createdAt` son inmutables tras la creación, y `createdAt` / `updatedAt` deben coincidir estrictamente con `request.time`.
5. La colección `/channelOverrides/{channelId}` contiene configuración pública no-PII de canales (`channelId`, `paused`, `customUrl`, `playMode`, `updatedAt`) legible por el reproductor pero modificable o eliminable exclusivamente por `isAdmin()`.

## Dirty Dozen Payloads (Deben devolver PERMISSION_DENIED)
1. Usuario crea `/users/{uid}` con `plan: "premium"` sin autorización admin.
2. Usuario crea `/users/{uid}` con `role: "admin"`.
3. Usuario crea `/users/{otherUid}` suplantando el `uid` de otra cuenta.
4. Usuario actualiza `/users/{uid}` intentando añadir campo fantasma (`isVerified: true`).
5. Usuario actualiza `/users/{uid}` cambiando `plan` a `"premium"` con un `vipCodeUsed` inexistente o `active: false`.
6. Usuario actualiza `/users/{uid}` modificando `createdAt` o `uid`.
7. Usuario no administrador intenta listar `/users`.
8. Usuario no administrador intenta leer `/users/{otherUid}` (fuga de PII).
9. Usuario no administrador intenta listar `/vipCodes` para robar códigos VIP.
10. Usuario no administrador intenta crear, editar o borrar en `/vipCodes/{codeId}`.
11. Usuario intenta enviar `email_verified: false` con correo del admin para suplantar `isAdmin()`.
12. Usuario intenta inyectar un ID inválido o una cadena >128 bytes en `userId` o `codeId`.
13. Usuario no administrador intenta crear, actualizar o eliminar en `/channelOverrides/{channelId}`.
14. Administrador intenta guardar en `/channelOverrides/{channelId}` una URL con protocolo inválido (p. ej. `javascript:alert(1)`) o superior a 1024 caracteres.
15. Administrador intenta añadir un campo fantasma o `updatedAt` distinto de `request.time` en `/channelOverrides/{channelId}`.
