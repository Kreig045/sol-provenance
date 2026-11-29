# Arquitetura

A assinatura Ed25519 cobre o identificador do repositório, o ID e o SHA‑256 do objeto Git, a chave e a atribuição declarada. A mensagem combina `sol-provenance:commit:v1`, um byte zero e JSON compacto com chaves ordenadas. O registro permanece local em JSONL.

As folhas são ordenadas pelo ID completo do commit. O hash de uma folha começa pelo byte `00`. O hash de um nó começa pelo byte `01`, seguido dos dois hashes filhos. O último nó de um nível ímpar é duplicado. A proporção declarada de IA usa a soma das linhas adicionadas e é expressa em pontos-base.

A Solana grava a raiz, a contagem de commits, a proporção declarada, a chave do mantenedor, o hash opcional do artefato e o slot. Uma nova tentativa reutiliza o índice do lançamento.

[Início rápido](quickstart.md) · [Arquitetura](architecture.md) · [Referência da CLI](cli-reference.md) · [Modelo de segurança](security-model.md) · [Roteiro](roadmap.md) · [Especificação do guardião de atualizações](upgrade-guard.md)
