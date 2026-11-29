# Arquitectura

La firma Ed25519 cubre el identificador del repositorio, el identificador y el SHA‑256 del objeto Git, la clave y la atribución declarada. El mensaje combina el prefijo `sol-provenance:commit:v1`, un byte cero y JSON compacto con claves ordenadas. El registro se guarda localmente en JSONL.

Las hojas se ordenan por el identificador completo del commit. El hash de una hoja usa el prefijo `00`. El hash de un nodo usa `01` seguido de sus dos hijos. En un nivel impar se duplica el último nodo. La proporción declarada de IA utiliza la suma de las líneas añadidas y se expresa en puntos básicos.

Solana guarda la raíz, el número de commits, la proporción declarada, la clave del mantenedor, el hash opcional del artefacto y la ranura. Al reintentar, el cliente conserva el índice de la publicación pendiente.

<a name="upgrade-example"></a>

## Ejemplo de actualización de un programa Anchor de v1 a v2

El prototipo actual registra atestaciones firmadas de commits y verifica el anclaje de un lanzamiento. El ejemplo muestra cómo el guardián previsto protegería una actualización en un equipo que usa Squads.

1. **Compilar v2.** El equipo compila un commit fijo de Git y registra el SHA-256 del ejecutable con el lanzamiento. El registro también incluye la raíz de las atestaciones firmadas de Git. Reproducir la compilación permite comprobar por separado la correspondencia entre el ejecutable y el código fuente.
2. **Revisar y aprobar.** Quien propone la actualización sube v2 a un búfer de Solana, una cuenta temporal que contiene el nuevo ejecutable. Los revisores comprueban el hash del búfer y ven qué instrucciones o cuentas de Anchor y qué dependencias cambiaron. La votación en Squads autoriza este lanzamiento para un programa y su despliegue actual.
3. **Instalar v2.** El PDA del guardián tiene la autoridad de actualización del programa. En la transacción de actualización, el guardián calcula el hash de los bytes que instalará el cargador de Solana. Si coincide, llama al cargador. Si se presenta otro binario con la misma aprobación, el guardián lo rechaza y v1 sigue instalada.
4. **Comprobar el resultado.** Un mantenedor o auditor puede comparar los bytes instalados con el hash aprobado y verificar los informes firmados adjuntos al lanzamiento. La demostración en Devnet probará primero el búfer incorrecto y luego v2 con la aprobación aún sin usar. El equipo publicará el Program ID, la aprobación, las firmas de las dos transacciones y los comandos para repetir las comprobaciones.

Consulta la [especificación del guardián](upgrade-guard.md) para las reglas de autoridad y recuperación, y la [hoja de ruta](roadmap.md) para la demostración y los criterios de aceptación.

[Inicio rápido](quickstart.md) · [Arquitectura](architecture.md) · [Referencia de la CLI](cli-reference.md) · [Modelo de seguridad](security-model.md) · [Hoja de ruta](roadmap.md) · [Especificación del guardián de actualizaciones](upgrade-guard.md)
