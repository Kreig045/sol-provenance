# 命令行参考

`init` 初始化本地仓库数据。`keygen` 创建 `human` 或 `agent` 密钥。`sign` 签署提交及 `human` 或 `ai` 声明。`bundle` 生成默克尔证明。`anchor` 发布到 `localnet` 或 `devnet`。`verify` 检查提交、签名及证明。

混合贡献须同时提供 `--ai-lines` 和 `--human-lines`。联网验证需要 `--network` 及可信的 `--authority`，Devnet 还需 `--program-id`。使用 `--artifact` 记录或核对产物散列。运行 `pvs --help` 查看全部选项。

`artifactHashMatches` 表示文件的散列与回执一致。`artifactVerified` 还要求使用 `--network` 验证已最终确认的发布记录。

[快速开始](quickstart.md) · [架构](architecture.md) · [命令行参考](cli-reference.md) · [安全模型](security-model.md)
