# FisioGestión

Sistema web clínico para la gestión integral de agenda, historias clínicas, planes de tratamiento y pagos de un consultorio de fisioterapia independiente (Ft. Camila Suárez, Medellín).

Diseñado con un modelo de **Cero Conocimiento (Zero-Knowledge)** y costo operativo $0, donde toda la información clínica sensible del paciente se cifra en el navegador del profesional antes de ser enviada a la base de datos documental en la nube (Google Cloud Firestore).

---

## Aplicación web

FisioGestión se encuentra desplegada en Netlify y puede utilizarse directamente desde el navegador.

- **Aplicación:** [Acceder a FisioGestión](https://fisiogestion-camila.netlify.app/)
- **Repositorio:** [GitHub - FisioGestión](https://github.com/libardolopezdev/fisiogestion)

### Tecnologías utilizadas

- React
- TypeScript
- Vite
- Firebase Authentication
- Cloud Firestore
- IndexedDB (Dexie)
- Web Crypto API
- Vitest
- Netlify

### Acceso de demostración

El sistema dispone de una cuenta de demostración para la evaluación académica y la realización de pruebas funcionales.

El acceso consta de dos pasos independientes. Primero se inicia sesión con correo y contraseña, o bien con una cuenta de Google autorizada. Después se ingresa la contraseña maestra, que es la que descifra la información clínica dentro del navegador. El primer paso identifica a la persona; el segundo abre la bóveda cifrada. Ninguno sustituye al otro.

Las credenciales se proporcionan de forma privada a los evaluadores autorizados.

## Documentación del proyecto

| Documento | Descripción | Enlace |
|---|---|---|
| Actividad 2 | Formulación, planificación y alcance del proyecto. | [Consultar PDF](docs/actividad-2.pdf) |
| Actividad 4 | Diseño, construcción y evaluación del prototipo funcional. | [Consultar PDF](docs/actividad-4.pdf) |
| Actividad 6 | Implementación del software mediante programación orientada a objetos. | En desarrollo |
| Manual técnico | Instalación, configuración, arquitectura y pruebas del sistema. | En desarrollo |
| Diagrama de clases | Representación de las clases y sus relaciones. | En desarrollo |

---

## Arquitectura del Sistema

### 1. Autenticación (Firebase Auth)
- **Proveedores habilitados**: Correo y contraseña (`signInWithEmailAndPassword`) e inicio de sesión federado con Google (`signInWithPopup`). La aplicación **no expone registro de cuentas**: estas se crean únicamente desde la consola de Firebase.
- **Autorización efectiva**: Autenticarse no concede acceso a los datos. La autorización la otorga la lista blanca de UID declarada en las reglas de seguridad de Firestore. Una cuenta autenticada que no figure en esa lista no puede leer ni escribir ningún documento.
- **Mensajes de error**: Los códigos de Firebase se traducen a lenguaje natural en español. Las condiciones «correo no registrado» y «contraseña incorrecta» devuelven el mismo mensaje, de modo que no se revela qué correos están dados de alta. Existen pruebas automatizadas que verifican ambas conductas.
- **Encabezados COOP**: Configuración explícita de `Cross-Origin-Opener-Policy: same-origin-allow-popups` (tanto en el servidor de desarrollo de Vite como en `netlify.toml`) para permitir la comunicación bidireccional segura del popup de Google sin bloqueos de navegador.
- **Entornos Aislados (`dev` vs `real`)**:
  - `VITE_FIREBASE_TARGET=dev`: Utiliza las credenciales de desarrollo o emulador local.
  - `VITE_FIREBASE_TARGET=real`: Exige la presencia obligatoria de las credenciales de producción (`VITE_FIREBASE_REAL_*`). Si están vacías o ausentes, la aplicación detiene el arranque, muestra un error explícito y **prohíbe estrictamente hacer fallback a desarrollo**.

### 2. Cifrado E2EE (Zero-Knowledge en el Cliente)
Toda la criptografía se ejecuta de forma nativa en el navegador mediante la **Web Crypto API** (sin librerías de terceros):
- **DEK Operativa (Data Encryption Key)**: Clave simétrica AES-GCM de 256 bits generada localmente. Vive exclusivamente en la memoria volátil del navegador marcada con `{ extractable: false }`, lo que impide extraer sus bytes o exportarla a almacenamiento persistente.
- **KEK (Key Encryption Key) y PBKDF2**:
  - Clave de contraseña derivada mediante PBKDF2-SHA256 con **600.000 iteraciones** y sal criptográfica de 32 bytes.
  - Normalización Unicode **NFKC** para asegurar consistencia entre diferentes teclados y plataformas.
- **Código de Recuperación de Emergencia**:
  - 160 bits de entropía (20 bytes aleatorios) codificados en Base32 Crockford (32 caracteres legibles agrupados en 8 bloques de 4: `XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`).
  - Permite derivar una KEK independiente para re-envolver la DEK y recuperar el acceso en caso de olvido de la contraseña maestra.
- **Cifrado de Documentos**:
  - Algoritmo AES-GCM (256 bits) con vector de inicialización (IV) único de 12 bytes por operación.
  - **AAD (Additional Authenticated Data)** obligatorio en formato `${collection}/${id}`, previniendo ataques de sustitución o trasplante de registros entre colecciones.
- **Inmutabilidad y Firma Clínica**:
  - Las evoluciones y evaluaciones bloqueadas/firmadas calculan un hash canónico SHA-256 de 64 caracteres hexadecimales. Una vez marcadas con `is_locked: true`, no pueden ser modificadas ni eliminadas.

### 3. Reglas de Seguridad en Firestore (`firestore.rules`)
- **Generación Dinámica desde Plantilla**:
  - `firestore.rules.template` contiene la lógica declarativa y el marcador de autorización `__OWNER_UIDS__`.
  - `scripts/generate-rules.mjs`: Genera `firestore.test.rules` (con UID de pruebas para el emulador local) o `firestore.rules` (con los UIDs autorizados de producción para despliegue en la nube).
- **Control de Acceso Estricto**:
  - Función `isOwner()` que verifica que `request.auth.uid` pertenezca exclusivamente a la lista de UIDs autorizados.
  - Política de **denegación por defecto (`default deny`)** para cualquier ruta o colección no declarada.
  - Validación de esquemas cerrados con `keys().hasOnly([...])`, tipos de datos primitivos estrictos, inmutabilidad de `id` y `created_at`, y asignación obligatoria de `updated_at` mediante `request.time` (server timestamp).
  - Prohibición absoluta de borrado físico (`allow delete: if false`) en pacientes y metadatos criptográficos (`user_crypto_keys`).

### 4. Suite y Estrategia de Pruebas
La estabilidad y seguridad del sistema se validan mediante cuatro capas automatizadas:
1. **Pruebas Unitarias de Lógica y Criptografía (`npm test`)**:
   - Valida derivación PBKDF2, envoltura AES-KW, cifrado AES-GCM con AAD, validación de esquemas en claro, exportabilidad restringida de DEK y formateo clínico.
2. **Pruebas de Reglas de Seguridad en Emulador (`npm run test:rules`)**:
   - Ejecuta `@firebase/rules-unit-testing` contra el emulador oficial de Firestore para verificar rechazos y autorizaciones en cada una de las 8 colecciones.
3. **Pruebas de Integración E2E Criptográfica + Firestore (`npm run test:e2e`)**:
   - Simula el ciclo completo: creación de usuario, derivación de claves, guardado de metadatos en Firestore, cifrado de expedientes sintéticos, lectura, descifrado y recuperación con código de emergencia.
4. **Verificación Estática de Tipos (`npx tsc --noEmit`)**:
   - Garantiza que TypeScript compile sin advertencias ni errores de tipos.

---

## Comandos del Proyecto

```sh
# Instalación de dependencias
npm install

# Servidor de desarrollo local (puerto 8080 obligatorio por aislamiento de IndexedDB)
npm run dev

# Compilación de producción (Nitro preset Netlify)
npm run build

# Verificación estática de tipos
npx tsc --noEmit

# Pruebas unitarias de lógica y criptografía
npm test

# Pruebas de reglas de Firestore en emulador local
npm run test:rules

# Pruebas E2E de integración cliente + Firestore
npm run test:e2e
```

---

## Despliegue en Netlify

El proyecto compila utilizando **Nitro** con el preset para **Netlify**:
1. El archivo `netlify.toml` define el comando de compilación (`npm run build`), el directorio de publicación (`.output/public`) y los encabezados de seguridad (`Cross-Origin-Opener-Policy: same-origin-allow-popups`).
2. En el panel de Netlify (Site Settings > Environment Variables), deben configurarse las variables de entorno especificadas en `.env.example` con `VITE_FIREBASE_TARGET=real`.
