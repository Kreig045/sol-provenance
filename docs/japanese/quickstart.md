# クイックスタート

Node.js 22 以降と Git を用意します。プロジェクトのルートで `npm --prefix cli ci` と `npm --prefix cli run build` を実行します。`node /絶対パス/cli/dist/index.js` を `pvs` として、コミットがある Git 作業ツリーで次を実行します。

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[一連のデモ](../english/quickstart.md#run-the-full-prototype)では、5 個のコミットを署名して 1 件のアンカーを記録し、確定したトランザクション、成果物、台帳の改変検出を確認します。

[アーキテクチャ](architecture.md) · [CLI リファレンス](cli-reference.md) · [セキュリティモデル](security-model.md) · [ロードマップ](roadmap.md) · [アップグレードガード仕様](upgrade-guard.md)

<a name="windows-demo"></a>

## Windows x64 でローカルデモを実行

Windows x64 ポータブルパッケージを展開し、`run-demo.cmd` を実行します。ツールと SBF ファイルが同梱され、ローカルバリデーターが起動します。[実行とパッケージ作成の手順](../english/quickstart.md#windows-demo)を参照してください。

[Linux x86_64 でローカルデモをビルドして実行する](../english/quickstart.md#linux-demo)。

<a name="local-demo"></a>

## ローカルデモ

デモでは 5 つのコミットに署名し、リリースを一度アンカーして、確定したトランザクションとビルド成果物を検証します。署名済み記録や成果物を改変した場合は検証が失敗することも確認します。[デモの実行コマンド](../english/quickstart.md#run-the-full-prototype)は英語版にあります。
