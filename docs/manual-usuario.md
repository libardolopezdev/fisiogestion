# Manual de usuario — FisioGestión

Guía paso a paso para usar el sistema. Está escrita para la profesional que atiende los
pacientes, no para quien programa. Cada paso lleva la imagen de la pantalla
correspondiente.

**Aplicación:** https://fisiogestion-camila.netlify.app/

---

## Índice

1. [Entrar a la aplicación](#1-entrar-a-la-aplicación)
2. [Abrir la bóveda con la contraseña maestra](#2-abrir-la-bóveda-con-la-contraseña-maestra)
3. [La pantalla de inicio](#3-la-pantalla-de-inicio)
4. [Registrar un paciente](#4-registrar-un-paciente)
5. [Consultar la ficha de un paciente](#5-consultar-la-ficha-de-un-paciente)
6. [Agendar una cita](#6-agendar-una-cita)
7. [Citas incluidas en un plan](#7-citas-incluidas-en-un-plan)
8. [Cuando dos citas se cruzan](#8-cuando-dos-citas-se-cruzan)
9. [La historia clínica](#9-la-historia-clínica)
10. [Firmar un registro](#10-firmar-un-registro)
11. [Corregir un registro ya firmado](#11-corregir-un-registro-ya-firmado)
12. [Registrar pagos](#12-registrar-pagos)
13. [Guardar una copia de seguridad](#13-guardar-una-copia-de-seguridad)
14. [La agenda](#14-la-agenda)
15. [Cerrar sesión y bloqueo automático](#15-cerrar-sesión-y-bloqueo-automático)

---

## 1. Entrar a la aplicación

Abre la dirección de la aplicación en el navegador. Verás la pantalla de ingreso.

![Pantalla de ingreso](img/01-ingreso.png)

Escribe el correo autorizado y la contraseña de la cuenta, y presiona **Ingresar**.
También puedes entrar con una cuenta de Google autorizada, usando el botón de arriba.

La aplicación no crea cuentas nuevas. El acceso lo habilita la profesional responsable.
Si el correo o la contraseña están mal, el sistema avisa sin decir cuál de los dos
falló, para no revelar qué correos están registrados.

---

## 2. Abrir la bóveda con la contraseña maestra

Entrar con el correo identifica quién eres. Falta un segundo paso: abrir la bóveda donde
están cifradas las historias clínicas.

![Contraseña maestra](img/02-boveda.png)

Escribe la contraseña maestra y presiona **Desbloquear**.

Esta contraseña es distinta de la del correo y es la única que puede descifrar la
información clínica. No se guarda en ningún servidor: si se pierde, la única forma de
recuperar los datos es con el código de recuperación que entregó el sistema la primera
vez que se configuró la bóveda.

---

## 3. La pantalla de inicio

Es la pantalla de **Hoy**. Muestra las citas del día, cuántos pacientes asistieron y el
ingreso esperado de la jornada.

![Pantalla de inicio](img/03-inicio.png)

Con las flechas de arriba puedes moverte al día anterior o al siguiente. El botón
**+ Nueva Cita** abre el formulario de agendamiento.

Abajo están las cuatro secciones principales: Hoy, Pacientes, Pagos y Más.

---

## 4. Registrar un paciente

Entra a **Pacientes** y presiona el botón para crear uno nuevo.

![Listado de pacientes](img/04-pacientes.png)

Llena los datos. El nombre, el documento y el teléfono son los que más se usan después:
el documento sirve para que no se repitan pacientes y el teléfono para enviar
recordatorios por WhatsApp.

![Formulario de paciente nuevo](img/05-nuevo-paciente.png)

Si escribes un número de documento que ya existe, el sistema avisa de inmediato, antes de
guardar.

---

## 5. Consultar la ficha de un paciente

Al hacer clic sobre un paciente del listado se abre su ficha.

![Ficha del paciente](img/06-ficha-paciente.png)

Ahí están sus datos, su plan de tratamiento si tiene uno, cuántas sesiones lleva, cuánto
ha pagado y cuánto queda pendiente. También el acceso a su historia clínica.

---

## 6. Agendar una cita

Desde **+ Nueva Cita**, o desde la ficha del paciente.

![Formulario de cita nueva](img/07-nueva-cita.png)

Elige el paciente, el servicio y la modalidad. Según la modalidad cambia lo que pide el
formulario y cuánto cuesta la cita:

- **Consultorio:** solo la hora.
- **Domicilio:** pide la dirección y el tiempo de desplazamiento, y bloquea ese tiempo
  antes y después de la cita para que no se agende nada encima. La tarifa es distinta
  dentro y fuera de Medellín.
- **Virtual:** pide el enlace de la reunión.

La duración y el precio se llenan solos a partir del servicio y la modalidad. Puedes
cambiarlos si ese caso lo amerita.

---

## 7. Citas incluidas en un plan

Si el paciente tiene un plan de tratamiento activo, el sistema lo selecciona solo.

![Cita incluida en un plan](img/08-cita-plan.png)

Cuando la cita va dentro de un plan, el precio queda en cero porque ya está pagado dentro
del plan, y el servicio queda fijado al que el plan tiene pactado. Si intentas cambiar el
servicio, vuelve al del plan.

---

## 8. Cuando dos citas se cruzan

Si la hora que elegiste se cruza con otra cita del mismo paciente, aparece un aviso.

![Aviso de cruce de horario](img/09-aviso-cruce.png)

El aviso no impide guardar. Es a propósito: a veces hace falta registrar una cita que se
traslapa, y la decisión es de quien atiende, no del programa.

---

## 9. La historia clínica

Desde la ficha del paciente se entra a su historia.

![Historia clínica](img/10-historia.png)

La historia tiene dos tipos de registro:

- **Evaluación inicial:** el primer examen del paciente, con sus antecedentes y el
  diagnóstico.
- **Evolución:** lo que pasó en cada sesión, con la escala de dolor y la nota del día.

Los registros se escriben, se revisan y después se firman.

---

## 10. Firmar un registro

Al firmar, el registro queda cerrado.

![Firma de un registro](img/11-firma.png)

Un registro firmado **no se puede modificar ni borrar**. El sistema le calcula una huella
digital y la guarda; si alguien alterara el contenido por fuera de la aplicación, la
huella dejaría de coincidir y el sistema lo detectaría.

Esto no es un capricho del programa: una historia clínica es un documento con valor
legal, y una que se puede editar después de firmada no sirve como prueba.

---

## 11. Corregir un registro ya firmado

Si después de firmar hay que corregir algo, no se borra ni se reescribe: se agrega una
corrección.

![Corrección sobre un registro firmado](img/12-correccion.png)

La corrección queda al lado del registro original, con su fecha. Así se ve qué se dijo
primero, qué se corrigió y cuándo, que es como funcionan las historias clínicas en papel.

---

## 12. Registrar pagos

En la sección **Pagos** quedan los abonos a planes y los pagos de citas sueltas.

![Pantalla de pagos](img/13-pagos.png)

Un abono a un plan baja el saldo pendiente de ese plan. Un pago suelto corresponde a una
cita que no está dentro de ningún plan. El sistema no deja registrar un pago mayor al
saldo que queda, ni montos en cero o negativos.

---

## 13. Guardar una copia de seguridad

Toda la información se guarda cifrada en la nube y también en el navegador. Aun así,
conviene bajar una copia propia de vez en cuando.

![Pantalla de copia de seguridad](img/14-respaldo.png)

Presiona **Guardar copia de seguridad**. Se descarga un archivo a tu computador, cifrado
con la contraseña maestra. Nadie puede abrirlo sin esa contraseña, ni siquiera quien tenga
el archivo.

Desde esta misma pantalla se restaura una copia.

Si han pasado más de 24 horas desde la última, la pantalla de inicio te lo recuerda.

---

## 14. La agenda

En **Más → Agenda** está la vista completa de las citas.

![Agenda](img/15-agenda.png)

Desde ahí puedes cambiar el estado de cada cita: Pendiente, Asistió, No asistió o
Canceló. También enviar el recordatorio por WhatsApp.

---

## 15. Cerrar sesión y bloqueo automático

El candado de la barra superior bloquea la bóveda de inmediato. La sesión del correo sigue
abierta, pero la información clínica queda cifrada hasta que vuelvas a escribir la
contraseña maestra.

Si dejas el computador solo, la bóveda **se bloquea sola a los 20 minutos** sin actividad.

Para salir del todo, usa el botón de cerrar sesión, al lado del candado.

---

## Preguntas frecuentes

**Olvidé la contraseña maestra.**
Usa el enlace "¿Olvidaste tu contraseña? Usa tu código" en la pantalla de la bóveda, y
escribe el código de recuperación que te dio el sistema la primera vez. Sin ese código no
hay forma de recuperar la información: así está diseñado, para que nadie más pueda
entrar.

**¿Puedo usarla en el celular?**
Sí. La aplicación se adapta a la pantalla del teléfono.

**¿Funciona sin internet?**
Hoy no. Es un requerimiento pendiente, levantado para las visitas a domicilio en zonas
sin señal.

**¿Quién puede ver las historias clínicas?**
Solo quien tenga la contraseña maestra. La información viaja y se guarda cifrada, y ni el
servidor ni quien lo administra pueden leerla.
