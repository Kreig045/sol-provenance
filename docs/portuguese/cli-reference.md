# Referência da CLI

`init` cria o armazenamento local. `keygen` gera uma chave `human` ou `agent`. `sign` assina o commit e a atribuição. `bundle` cria as provas de Merkle. `anchor` publica em `localnet` ou `devnet`. `verify` verifica o commit, a assinatura e a prova.

Para contribuições mistas, passe `--ai-lines` e `--human-lines` juntos. A verificação de rede exige `--network` e a chave confiável `--authority`. Em Devnet, exige também `--program-id`. Use `--artifact` para gravar ou comparar o hash do arquivo. Veja todas as opções com `pvs --help`.

`artifactHashMatches` indica que o hash do arquivo coincide com o do recibo. `artifactVerified` também exige a verificação do lançamento finalizado com `--network`.

[Início rápido](quickstart.md) · [Arquitetura](architecture.md) · [Referência da CLI](cli-reference.md) · [Modelo de segurança](security-model.md)
