# Довідка CLI

`init` створює локальне сховище. `keygen` створює ключ `human` або `agent`. `sign` підписує коміт та декларацію `human` або `ai`. `bundle` збирає докази Меркла. `anchor` публікує пакет у `localnet` або `devnet`. `verify` перевіряє підпис, коміт і доказ.

Для змішаного внеску задайте `--ai-lines` і `--human-lines` разом. Під час мережевої перевірки вкажіть `--network` і довірений ключ `--authority`. Devnet також потребує `--program-id`. Параметр `--artifact` прив’язує файл або перевіряє його хеш. Повний перелік параметрів виводить `pvs --help`.

`artifactHashMatches` показує, що хеш файлу збігся з хешем у квитанції. Для `artifactVerified` також потрібна перевірка фіналізованого релізу з `--network`.

[Швидкий старт](quickstart.md) · [Архітектура](architecture.md) · [Довідка CLI](cli-reference.md) · [Модель безпеки](security-model.md)
