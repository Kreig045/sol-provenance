# Arquitetura

A assinatura Ed25519 cobre o identificador do repositório, o ID e o SHA‑256 do objeto Git, a chave e a atribuição declarada. A mensagem combina `sol-provenance:commit:v1`, um byte zero e JSON compacto com chaves ordenadas. O registro permanece local em JSONL.

As folhas são ordenadas pelo ID completo do commit. O hash de uma folha começa pelo byte `00`. O hash de um nó começa pelo byte `01`, seguido dos dois hashes filhos. O último nó de um nível ímpar é duplicado. A proporção declarada de IA usa a soma das linhas adicionadas e é expressa em pontos-base.

A Solana grava a raiz, a contagem de commits, a proporção declarada, a chave do mantenedor, o hash opcional do artefato e o slot. Uma nova tentativa reutiliza o índice do lançamento.

<a name="upgrade-example"></a>

## Exemplo de atualização de um programa Anchor da v1 para a v2

O protótipo atual registra atestações assinadas de commits e verifica a ancoragem de uma versão. O exemplo mostra como o guardião planejado protegeria a atualização de um programa mantido por uma equipe que usa o Squads.

1. **Compilar a v2.** A equipe compila a partir de um commit fixo do Git e registra o SHA-256 do executável na versão. O registro também contém a raiz das atestações assinadas do Git. Reproduzir a compilação permite conferir separadamente se o executável corresponde ao código-fonte.
2. **Revisar e aprovar.** Quem propõe a atualização envia a v2 a um buffer da Solana, a conta temporária onde fica o novo executável. Os revisores conferem o hash do buffer e veem quais instruções ou contas do Anchor e quais dependências mudaram. A votação no Squads autoriza a versão para um programa específico e sua implantação atual.
3. **Instalar a v2.** A PDA do guardião detém a autoridade de atualização do programa. Na transação, o guardião calcula o hash dos bytes que o carregador da Solana instalará. Se houver correspondência, chama o carregador. Se a mesma aprovação for apresentada com outro binário, o guardião o rejeita e a v1 continua instalada.
4. **Conferir o resultado.** Um mantenedor ou auditor pode comparar os bytes instalados com o hash aprovado e verificar os relatórios assinados anexados à versão. A demonstração na Devnet testará primeiro o buffer incorreto e depois a v2 com a aprovação ainda não usada. A equipe publicará o Program ID, a aprovação, as assinaturas das duas transações e os comandos usados para repetir as verificações.

A [especificação do guardião](upgrade-guard.md) descreve as regras de autoridade e recuperação. Veja a [demonstração e os critérios de aceitação](roadmap.md) no roteiro.

[Início rápido](quickstart.md) · [Arquitetura](architecture.md) · [Referência da CLI](cli-reference.md) · [Modelo de segurança](security-model.md) · [Roteiro](roadmap.md) · [Especificação do guardião de atualizações](upgrade-guard.md)
