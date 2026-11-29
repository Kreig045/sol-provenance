# CLI リファレンス

`init` はローカル保存場所を作成し、`keygen` は `human` または `agent` の鍵を作ります。`sign` はコミットと申告に署名し、`bundle` はマークル証明を作ります。`anchor` は `localnet` または `devnet` に公開し、`verify` はコミット、署名、証明を検証します。

混在する寄与には `--ai-lines` と `--human-lines` を指定します。ネットワーク検証には `--network` と信頼する `--authority` が必要です。Devnet では `--program-id` も指定します。`--artifact` で成果物ハッシュを記録または照合します。詳細は `pvs --help` を参照してください。

`artifactHashMatches` は、ファイルのハッシュがレシートと一致したことを示します。`artifactVerified` には、`--network` による確定済みリリースの検証も必要です。

[クイックスタート](quickstart.md) · [アーキテクチャ](architecture.md) · [CLI リファレンス](cli-reference.md) · [セキュリティモデル](security-model.md)
