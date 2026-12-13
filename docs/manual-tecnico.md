# Manual técnico — FisioGestión

**Actividad 6 — Proyectos de Software**  
**Base de revisión:** `origin/main`, commit `4b18c85`.

## 1. Propósito y alcance

FisioGestión es una aplicación web para un consultorio independiente de fisioterapia. Gestiona pacientes, agenda, evaluaciones iniciales, evoluciones clínicas, planes de tratamiento y pagos. Este manual describe la instalación, arquitectura, configuración, pruebas y mantenimiento de la implementación. No contiene credenciales ni información clínica real.

## 2. Arquitectura y tecnologías

La aplicación utiliza React 19, TypeScript 5, Vite 8, TanStack Start/Router, Tailwind CSS 4, Firebase Authentication, Cloud Firestore, Dexie/IndexedDB, Web Crypto API, Vitest y Nitro para el despliegue en Netlify. Las versiones exactas se consultan en `package.json` y el archivo de bloqueo.

| Capa | Responsabilidad |
|---|---|
| Presentación (`src/routes`, `src/components`) | Navegación, formularios, agenda, historias y pagos. |
| Dominio (`src/domain`) | Clases y reglas de negocio de pacientes, citas, registros clínicos, planes y pagos. |
| Servicios (`src/lib`) | Autenticación, cifrado, persistencia, sincronización, cálculo de saldos y utilidades. |
| Persistencia | Firestore y caché cifrada local mediante Dexie/IndexedDB. |
| Pruebas (`src/test`) | Validación de dominio, interfaz, criptografía, reglas e integración. |

El flujo general es interfaz → reglas de dominio y servicios → cifrado en navegador → persistencia local/remota. Los datos sensibles se cifran antes de enviarse a Firestore; algunos metadatos necesarios para consultas y reglas permanecen en claro según `CLEAR_FIELD_KEYS` de `src/lib/db.ts`.

## 3. Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `src/domain/` | `Patient.ts`, `Visit.ts`, `ClinicalRecord.ts`, `TreatmentPlan.ts`, `Payment.ts`. |
| `src/lib/` | `db.ts`, `firebase.ts`, `auth.ts`, `e2eeCrypto.ts`, `cryptoSession.ts`, `draftSecurity.ts`, `plans.ts`, `firestoreSync.ts`, entre otros. |
| `src/routes/` | Inicio, agenda, pacientes, historias, pagos, configuración y respaldo. |
| `src/components/` | Formularios y componentes clínicos y de interfaz. |
| `src/test/` | Pruebas automatizadas. |
| `scripts/` | Generación y despliegue de reglas Firestore. |
| `docs/` | Documentación académica y técnica. |
| `.env.example` | Plantilla de variables de entorno. |
| `firebase.json`, `firestore.rules.template` | Configuración del emulador y reglas de acceso. |
| `vite.config.ts`, `netlify.toml` | Configuración de desarrollo y despliegue. |

## 4. Instalación y ejecución local

Requisitos: Git, Node.js 22 (versión configurada en Netlify), npm, navegador moderno con Web Crypto e IndexedDB y acceso autorizado al repositorio privado. Para las pruebas con emulador se requiere Firebase CLI y Java compatible con el emulador.

```bash
git clone https://github.com/libardolopezdev/fisiogestion.git
cd fisiogestion
npm ci
```

Copiar `.env.example` a `.env.local` (en PowerShell: `Copy-Item .env.example .env.local`). Configurar valores del entorno autorizado, sin publicar el archivo. Para desarrollo usar `VITE_FIREBASE_TARGET=dev`. Los grupos `VITE_FIREBASE_DEV_*` y `VITE_FIREBASE_REAL_*` contienen API_KEY, AUTH_DOMAIN, PROJECT_ID, STORAGE_BUCKET, MESSAGING_SENDER_ID y APP_ID. El grupo estándar `VITE_FIREBASE_*` sirve como alternativa de configuración de desarrollo. Producción requiere el grupo REAL completo y no admite fallback a desarrollo.

```bash
npm run dev
```

Abrir `http://localhost:8080`. Mantener el puerto 8080 porque IndexedDB está aislado por origen. Para usar Firestore local, configurar `VITE_USE_FIREBASE_EMULATOR=true`, generar reglas de prueba y arrancar el emulador conforme a `firebase.json` (puerto 8088). No utilizar expedientes reales en desarrollo. El emulador configurado es de Firestore, no de Authentication.

## 5. Modelo orientado a objetos

Consultar el [diagrama de clases](diagrama-clases.md).

- `Patient`: identificación, contacto, nombre completo, edad y enlace de WhatsApp.
- `Visit`: clase abstracta para citas; `OfficeVisit`, `HomeVisit` y `VirtualVisit` especializan modalidad, tarifa, ubicación y tiempo bloqueado. `HomeVisit` suma desplazamiento de ida y vuelta.
- `ClinicalRecord`: clase abstracta que concentra firma, bloqueo y hash. `EvaluationRecord` valida datos de evaluación; `EncounterRecord` valida dolor entre 0 y 10 y contenido de la evolución.
- `TreatmentPlan`: sesiones, saldo, progreso y servicio pactado. Sus operaciones de registro controlan pagos y sesiones.
- `Payment`: valida paciente y monto positivo finito; identifica si el pago pertenece a un plan.

Las clases convierten datos mediante `fromRow` y `toRow`. El módulo `plans.ts` recalcula sesiones asistidas y abonos desde los registros persistidos; las citas sueltas generan deuda únicamente con estado `Asistió`. El saldo se limita a un mínimo de cero. El servicio pactado del plan tiene prioridad mediante `serviceIdFor`.

## 6. Persistencia y seguridad

Las colecciones de negocio son `patients`, `patient_plans`, `appointments`, `evaluations`, `encounters`, `encounter_corrections` y `payments`. Los metadatos criptográficos se gestionan en `user_crypto_keys`. La caché local se denomina `fisiogestion_encrypted_cache` e incluye `rescue_drafts` para borradores de rescate.

El acceso tiene dos etapas: autenticación Firebase (correo/contraseña o Google autorizado) y desbloqueo de la bóveda con contraseña maestra. La autenticación no reemplaza la autorización por UID en las reglas de Firestore ni el desbloqueo criptográfico. No existe registro público de cuentas.

El diseño utiliza AES-GCM de 256 bits para documentos, IV de 12 bytes y AAD con ruta colección/identificador. La DEK operativa no es exportable; la KEK se deriva mediante PBKDF2-SHA256 con 600.000 iteraciones. El código de recuperación permite recuperar el acceso a la clave envuelta. La contraseña maestra y el código de recuperación deben conservarse de forma privada y separada.

Las evaluaciones y evoluciones firmadas se bloquean y conservan un hash SHA-256. Las correcciones de evoluciones se registran aparte, sin sobrescribir el original. Las reglas aplican denegación por defecto, validación de campos y restricciones de modificación/borrado. No debe confundirse el hash de integridad con una certificación de firma digital externa.

La plantilla `firestore.rules.template` y los scripts generan las reglas. Antes de cualquier despliegue, verificar proyecto destino, UIDs autorizados y resultado de las pruebas. `scripts/deploy-rules.mjs` contiene un destino y lista de UIDs fijados en código; no ejecutarlo contra producción sin revisar y autorizar esos valores.

## 7. Pruebas y verificación

| Comando | Finalidad |
|---|---|
| `npm test` | Suite habitual sin las tres suites que requieren emulador. |
| `npm run test:rules` | Reglas de acceso de Firestore. |
| `npm run test:e2e` | Integración criptográfica y Firestore. |
| `npm run test:integrity` | Integridad de registros firmados. |
| `npm run test:all` | Suite completa con emulador. |
| `npx tsc --noEmit` | Verificación estática de tipos. |
| `npm run lint` | Análisis estático de estilo y código. |
| `npm run build` | Compilación de producción. |

Las pruebas de emulador generan reglas de prueba y ejecutan Firestore localmente. Usar únicamente datos sintéticos. Como comprobación funcional, verificar creación de pacientes, citas por modalidad, asistencia y recálculo de sesiones, pagos con y sin plan, firma de evaluaciones y correcciones de evoluciones. Los resultados deben registrarse con fecha, versión y evidencia; este manual no certifica una nueva ejecución de la suite.

## 8. Despliegue en Netlify

El sitio publicado es https://fisiogestion-camila.netlify.app/. Conectar el repositorio autorizado, configurar Node 22 y las variables de producción en Netlify (`VITE_FIREBASE_TARGET=real` y grupo REAL). El comando de compilación es `npm run build`; Vite activa Nitro con preset Netlify durante el build. El `netlify.toml` revisado declara `dist` como directorio de publicación, mientras que el README menciona `.output/public`: verificar la salida efectiva del build y la configuración del sitio antes de modificar o redeplegar. No cambiar la configuración de producción únicamente por esta discrepancia documental.

El archivo Netlify configura COOP compatible con el popup de Google, X-Frame-Options, X-Content-Type-Options y Referrer-Policy. Verificar dominio autorizado en Firebase Authentication, acceso por UID, desbloqueo y navegación tras el despliegue.

## 9. Mantenimiento y solución de problemas

| Situación | Acción |
|---|---|
| Error de permisos Firestore | Revisar autenticación, proyecto y UID autorizado; no relajar reglas. |
| Configuración real incompleta | Revisar variables REAL y destino; no sustituir por desarrollo. |
| Datos locales no visibles | Verificar origen y puerto, sesión y sincronización; no borrar caché sin respaldo. |
| Contraseña maestra olvidada | Utilizar el procedimiento de recuperación autorizado. |
| Registro firmado no editable | Crear una corrección cuando corresponda; conservar el original. |
| Saldo de cita pendiente no aparece | Confirmar si la cita está en estado Asistió. |

Realizar cambios en ramas independientes, ejecutar pruebas y abrir pull requests para revisión. No versionar `.env.local`, credenciales, claves de recuperación ni expedientes reales. Verificar los respaldos y su restauración en un entorno aislado antes de operaciones destructivas. Mantener documentación y diagrama sincronizados con cambios del dominio.

## 10. Referencias internas

- [README del proyecto](../README.md)
- [Diagrama de clases](diagrama-clases.md)
- [Actividad 2](actividad-2.pdf)
- [Actividad 4](actividad-4.pdf)
- [Código de dominio](../src/domain/)
