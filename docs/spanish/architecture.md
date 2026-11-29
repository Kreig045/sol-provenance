# Arquitectura

La firma Ed25519 cubre el identificador del repositorio, el identificador y el SHA‑256 del objeto Git, la clave y la atribución declarada. El mensaje combina el prefijo `sol-provenance:commit:v1`, un byte cero y JSON compacto con claves ordenadas. El registro se guarda localmente en JSONL.

Las hojas se ordenan por el identificador completo del commit. El hash de una hoja usa el prefijo `00`. El hash de un nodo usa `01` seguido de sus dos hijos. En un nivel impar se duplica el último nodo. La proporción declarada de IA utiliza la suma de las líneas añadidas y se expresa en puntos básicos.

Solana guarda la raíz, el número de commits, la proporción declarada, la clave del mantenedor, el hash opcional del artefacto y la ranura. Al reintentar, el cliente conserva el índice de la publicación pendiente.

[Inicio rápido](quickstart.md) · [Arquitectura](architecture.md) · [Referencia de la CLI](cli-reference.md) · [Modelo de seguridad](security-model.md) · [Hoja de ruta](roadmap.md) · [Especificación del guardián de actualizaciones](upgrade-guard.md)
