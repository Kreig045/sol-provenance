# Hoja de ruta

El prototipo actual firma atestaciones de commits de Git, las ancla en Solana en un lote y verifica el lanzamiento finalizado y, si se incluye, el hash de la compilación. La [demostración local](quickstart.md#local-demo) recorre ese proceso. Los hitos siguientes describen el trabajo previsto.

## Comprobaciones locales antes de Devnet

Compila desde un clon limpio. Ejecuta la CLI y la demostración local de actualización con el [paquete portátil para Windows x64](quickstart.md#windows-demo). Registra la revisión exacta, las versiones de las herramientas y los hashes de los archivos SBF. Comprueba que un búfer distinto deja instalada la v1 y que la misma aprobación permite instalar la v2. La ejecución en Devnet será la última comprobación antes de presentar la solicitud.

## Demostración en Devnet

Usa un programa de prueba sencillo de Anchor con dos versiones que se puedan distinguir. Compila ambas desde un clon limpio y aprueba el hash de una de ellas. Ejecuta la actualización a través de un PDA del guardián que tenga la autoridad de actualización sobre el programa de prueba.

Publica el Program ID, los comandos, el registro de lanzamiento firmado y las firmas de las transacciones. El binario aprobado debe instalarse. Si se presenta otro binario con la misma aprobación, el guardián debe rechazarlo antes de llamar al cargador. Comprueba la versión instalada y los bytes del ejecutable después de cada intento. Registra el tamaño del binario y las unidades de cómputo consumidas por la transacción exitosa.

La demostración cubre un solo proceso de aprobación. Los hitos financiados abarcan la gobernanza del equipo, los controles de producción y la adopción por otros equipos.

## Hito 1 — Aprobación de lanzamientos y pruebas privadas

Añade un umbral de aprobación con claves distintas de mantenedores autorizados. Vincula cada aprobación al programa de destino, a su despliegue y al hash del ejecutable. Conserva la lectura de los registros de lanzamiento existentes. Añade pruebas de Merkle con sal para verificar una atestación seleccionada sin recibir el resto del registro.

**Criterios de aceptación.** Las pruebas cubren un quórum de dos de tres, claves duplicadas o revocadas y la reutilización de una aprobación en otro programa o despliegue. El destinatario verifica una hoja revelada usando solo su registro, su sal, la prueba y la raíz anclada. Un cambio en el registro o en la sal invalida la prueba.

**Entregables.** Publica los formatos versionados de aprobación y prueba, ejemplos a nivel de bytes y una prueba de compatibilidad con los registros de lanzamiento existentes.

## Hito 2 — Guardián de actualizaciones y revisión con Squads

Ejecuta la actualización protegida a través de Squads v4. Añade a la CLI una revisión que compare el lanzamiento actual con el propuesto, muestre el hash aprobado y el hash real del búfer e indique los cambios en el IDL de Anchor y las dependencias antes de votar. Documenta la transferencia y la recuperación de la autoridad. Mide el coste del guardián con compilaciones reales y revisa las reglas de autoridad y de protección contra la reutilización de aprobaciones.

**Criterios de aceptación.** Una propuesta aprobada en Squads instala el búfer aprobado en Devnet. Una propuesta que supera la votación con otros bytes se rechaza. Las pruebas cubren las aprobaciones caducadas por un nuevo despliegue, la llamada directa al cargador sin la firma del guardián y el proceso de recuperación documentado. Publica el intervalo de tamaños comprobado, las mediciones de cómputo y un ejemplo de revisión que señale un cambio de IDL.

**Entregables.** Publica un ejemplo de propuesta en Squads, la salida de la CLI antes de votar y la guía de recuperación. Registra tamaños de ejecutables, consumo de cómputo y versiones del validador probadas. Incluye los hallazgos de seguridad y cómo se abordaron.

## Hito 3 — Compilaciones verificadas y atestaciones externas

Publica una integración de CI que genere una compilación verificada y un registro de lanzamiento a partir de una revisión fija del código fuente. Permite que un auditor o analizador adjunte al lanzamiento el hash firmado de su informe. Muestra al verificador el origen del informe y la clave de firma.

**Criterios de aceptación.** Una copia limpia reproduce la compilación del ejemplo público. El verificador vincula la compilación al lanzamiento, acepta un informe válido de un firmante configurado y rechaza un informe firmado para otro binario. El ejemplo funciona sin un analizador alojado.

**Entregables.** Fija las versiones de las herramientas y publica el manifiesto de compilación, un informe firmado de ejemplo y los comandos de verificación. Registra el rechazo esperado de un informe vinculado al hash de otro ejecutable.

## Hito 4 — Verificador público y piloto

Añade un verificador de registros de lanzamiento y pruebas reveladas que funcione en el navegador. Publica una guía de despliegue del programa de prueba y úsala en Devnet con un mantenedor de Solana independiente. Registra los problemas de integración y documenta las herramientas compatibles y los límites de despliegue.

**Criterios de aceptación.** El verificador muestra los hashes aprobado e instalado y las atestaciones que puede validar. Otro equipo puede seguir la guía desde un clon limpio y reproducir la actualización aceptada y la rechazada. Publica la guía, los resultados y las limitaciones pendientes.

**Entregables.** Publica el verificador estático, la guía para un clon limpio y el informe del piloto. Registra dónde se bloqueó el equipo, cómo se resolvieron los bloqueos y qué limitaciones quedan.

## Trabajo posterior

Las integraciones con MCP y editores podrán reutilizar las interfaces de revisión y firma cuando sean estables. El despliegue en Mainnet depende de la revisión de seguridad, la prueba de recuperación y los resultados del piloto.
