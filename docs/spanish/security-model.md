# Modelo de seguridad

## Modelo de amenazas y supuestos de confianza

- **Clave y declaración.** Una firma Ed25519 identifica la clave que firmó el manifiesto y permite detectar cambios en los bytes firmados. La relación entre la clave y una persona o un agente requiere evidencia independiente. Quien controle la clave puede firmar datos de atribución o revisión incorrectos.
- **Anclaje y tiempo.** Un registro finalizado en Solana recoge la declaración del mantenedor y la ranura de ejecución. Una firma válida y una prueba de Merkle acreditan que el registro firmado correspondiente existía a más tardar en esa ranura. La hora de la red es aproximada. La hora local de la firma la declara el firmante.
- **Alcance.** El contrato guarda la raíz y las métricas declaradas. Para comprobar la inclusión se necesitan los registros y sus pruebas. Para cotejar el hash de un artefacto se necesita el binario. Verificar de forma independiente la proporción atribuida a la IA requiere evidencia del proceso de desarrollo.
- **Autoridad y revocación.** La verificación depende de la red, el ID del programa, su política de actualización, la autoridad del repositorio y las claves de los mantenedores. En la versión 0.1 basta un mantenedor autorizado y no revocado. La revocación impide que la clave publique nuevos anclajes en el repositorio. Un registro anclado por primera vez en la ranura de revocación o después exige evidencia independiente de que se incluyó antes de la revocación.
- **Publicación con Git.** El hook local comprueba los nombres de los archivos en todo el historial que se envía, incluidos los archivos borrados posteriormente. Debe estar instalado y ejecutarse. Un secreto con un nombre inesperado puede eludir la comprobación.

La [especificación del guardián de actualizaciones](upgrade-guard.md) describe los supuestos de confianza y el procedimiento de recuperación al transferir la autoridad al guardián propuesto.
