# Especificación del guardián de actualizaciones

Estado: propuesta. El [formato de lanzamiento actual](architecture.md) permite anclar el hash de un artefacto. El anclaje por sí solo no concede autoridad para actualizar el programa.

## Aprobación del lanzamiento

La aprobación vincula los IDs del repositorio y el lanzamiento con el Program ID de destino, el slot del despliegue actual, el SHA-256 del ejecutable propuesto y su longitud en bytes. Comprueba que la dirección ProgramData corresponda al programa de destino. La aprobación se emite en el clúster de destino y es válida para una sola actualización exitosa. Un cambio en el despliegue actual invalida las aprobaciones pendientes para ese despliegue.

El guardián acepta aprobaciones del quórum de mantenedores configurado o de una bóveda de Squads configurada. En el flujo de Squads, la propuesta llama al guardián con los datos exactos de la aprobación y Squads exige el quórum de sus miembros. El PDA del guardián posee la autoridad de actualización y firma la llamada al cargador. Un cambio en la política de aprobación invalida las aprobaciones sin usar de la política anterior.

## Ejecución

Comprueba la aprobación, el programa de destino, que el cargador sea el propietario de las cuentas, ProgramData y la autoridad del búfer. Calcula el hash de los bytes de código del búfer sin la cabecera de la cuenta. Compara el hash y la longitud con los datos aprobados. Empieza con un búfer cuya región de código tenga exactamente la longitud aprobada. Comprueba y llama al cargador con el mismo búfer dentro de una sola transacción. Consume la aprobación solo si la actualización tiene éxito.

Tras la actualización, usa la longitud aprobada para calcular el hash del ejecutable en ProgramData. Los bytes posteriores deben ser relleno de ceros. Distingue el hash de los bytes exactos del que devuelve `solana-verify`. Documenta las reglas de conversión o comparación con casos de prueba que tengan ceros al final.

Empieza con loader-v3 en Devnet. Registra el consumo de cómputo y el mayor tamaño probado de principio a fin con el guardián y el cargador. Rechaza los búferes fuera del intervalo admitido antes de llamar al cargador. Los límites de producción dependen de estas mediciones.

## Revisión del lanzamiento

Antes de votar, la CLI muestra el programa y el clúster de destino, el lanzamiento o commit actual y el propuesto, el estado de aprobación, el hash esperado de la compilación, el hash real del búfer y el resultado de la comparación. Una discrepancia es un error. Los datos que falten se indican como no disponibles.

Cuando ambos lanzamientos proporcionen IDL de Anchor, compara nombres de instrucciones, tipos y orden de argumentos, y listas de cuentas obligatorias. Señala las instrucciones eliminadas y los cambios en las cuentas obligatorias, los atributos de firma o escritura y los argumentos. Si están disponibles las dos revisiones del código fuente, indica si cambió `Cargo.lock`. Esta información sirve de apoyo a la revisión. Las diferencias describen el IDL y el archivo de bloqueo. Los mantenedores siguen revisando el comportamiento del programa y los cambios en las dependencias. Si el lanzamiento incluye hashes de esos archivos, compáralos antes de presentar los archivos como verificados.

## Evidencias y divulgación

Una atestación externa identifica el lanzamiento, el programa de destino, el hash del ejecutable, el hash del informe y al firmante. El verificador la contrasta con el firmante esperado o con la política configurada. La firma identifica quién atestiguó esos bytes. La confianza en la calidad y las conclusiones de una auditoría depende de ese firmante.

Usa un formato de prueba versionado para las hojas con sal. Genera una sal aleatoria distinta para cada hoja y guárdala con los datos privados de la prueba hasta su divulgación. El registro revelado y su prueba acreditan su inclusión en el árbol anclado. Los demás registros siguen siendo privados. La prueba se refiere solo a la hoja revelada y no acredita que el lanzamiento completo cumpla una política. Conserva la verificación del formato de árbol actual.

## Confianza y recuperación

El guardián puede exigir la coincidencia del hash mientras su PDA tenga la autoridad de actualización del programa de destino y la gobernanza prevista controle su código y su configuración. La aprobación demuestra que la autoridad configurada aprobó el hash. Una compilación reproducible o una atestación de compilación independiente aporta evidencia adicional que vincula el hash con el código fuente.

Documenta cómo cancelar una aprobación sin usar, cambiar los aprobadores y recuperar el control de un programa de prueba. Demuestra la recuperación con la misma gobernanza que se usa para las actualizaciones. Si una transferencia retira la autoridad al PDA del guardián, este deja de aplicar la comprobación obligatoria. El verificador debe mostrar la autoridad actual por separado del historial de aprobaciones.

Consulta [el despliegue de programas de Solana](https://solana.com/developers/docs/core/programs/program-deployment), [la gestión de programas en Squads](https://docs.squads.so/main/navigating-your-squad/developers-assets/programs) y [Solana Verified Builds](https://solana.com/developers/docs/programs/verified-builds).
