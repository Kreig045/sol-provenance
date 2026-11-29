# Referencia de la CLI

`init` prepara el almacenamiento local. `keygen` crea una clave `human` o `agent`. `sign` firma el commit y la declaración `human` o `ai`. `bundle` prepara pruebas de Merkle. `anchor` publica en `localnet` o `devnet`. `verify` comprueba el commit, la firma y la prueba.

Para contribuciones mixtas, indica juntos `--ai-lines` y `--human-lines`. La verificación en red requiere `--network` y la clave de confianza `--authority`. Devnet requiere además `--program-id`. Usa `--artifact` para grabar o comparar un hash de archivo. Consulta `pvs --help` para ver las opciones.

`artifactHashMatches` indica que el hash del archivo coincide con el del recibo. `artifactVerified` también requiere verificar la publicación finalizada con `--network`.

[Inicio rápido](quickstart.md) · [Arquitectura](architecture.md) · [Referencia de la CLI](cli-reference.md) · [Modelo de seguridad](security-model.md)
