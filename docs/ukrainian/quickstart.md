# Швидкий старт

Потрібні Node.js 22 або новіший і Git. Зберіть CLI з кореня проєкту командами `npm --prefix cli ci` та `npm --prefix cli run build`. Запускайте `node /абсолютний/шлях/до/cli/dist/index.js` як `pvs`. Виконайте команди в робочому дереві Git, де вже є коміт.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[Повна демонстрація](../english/quickstart.md#run-the-full-prototype) підписує п’ять комітів, створює один якір і перевіряє транзакцію, артефакт та змінений журнал.

[Архітектура](architecture.md) · [Довідка CLI](cli-reference.md) · [Модель безпеки](security-model.md) · [Дорожня карта](roadmap.md) · [Специфікація шлюзу оновлень](upgrade-guard.md)

<a name="windows-demo"></a>

## Запуск локального демо у Windows x64

Розпакуйте переносний пакет для Windows x64 і запустіть `run-demo.cmd`. Пакет містить інструменти та файли SBF і запускає локальний валідатор. Див. [інструкцію із запуску та підготовки пакета](../english/quickstart.md#windows-demo).

[Збірка й запуск локального демо в Linux x86_64](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## Локальне демо

Демо підписує п’ять комітів, закріплює один запис релізу й перевіряє фіналізовану транзакцію та артефакт збірки. Воно також показує, що змінений підписаний журнал або артефакт не проходить перевірку. [Команди запуску демо](../english/quickstart.md#run-the-full-prototype) доступні англійською.
