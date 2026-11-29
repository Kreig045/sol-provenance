# クイックスタート

Node.js 22 以降と Git を用意します。プロジェクトのルートで `npm --prefix cli ci` と `npm --prefix cli run build` を実行します。`node /絶対パス/cli/dist/index.js` を `pvs` として、コミットがある Git 作業ツリーで次を実行します。

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[一連のデモ](../english/quickstart.md#run-the-full-prototype)では、5 個のコミットを署名して 1 件のアンカーを記録し、確定したトランザクション、成果物、台帳の改変検出を確認します。

[アーキテクチャ](architecture.md) · [CLI リファレンス](cli-reference.md) · [セキュリティモデル](security-model.md)
