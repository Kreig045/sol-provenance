# Швидкий старт

Потрібні Node.js 22 або новіший і Git. Зберіть CLI з кореня проєкту командами `npm --prefix cli ci` та `npm --prefix cli run build`. Запускайте `node /абсолютний/шлях/до/cli/dist/index.js` як `pvs`. Виконайте команди в робочому дереві Git, де вже є коміт.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[Повна демонстрація](../english/quickstart.md#run-the-full-prototype) підписує п’ять комітів, створює один якір і перевіряє транзакцію, артефакт та змінений журнал.

[Архітектура](architecture.md) · [Довідка CLI](cli-reference.md) · [Модель безпеки](security-model.md)
