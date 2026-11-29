# 架构

Ed25519 签名覆盖仓库标识、Git 提交对象标识及其 SHA‑256、签名密钥和贡献声明。消息由 `sol-provenance:commit:v1`、零字节及键名排序后的紧凑 JSON 组成。签名记录以 JSONL 格式保存在本地。

叶节点按完整提交标识排序。叶节点使用前缀字节 `00`，父节点使用 `01` 后接左右子节点散列。奇数节点的层复制最后一个节点。AI 占比由声明的新增行数总和计算，以基点表示。

Solana 记录默克尔根、提交数、声明的 AI 占比、维护者密钥、可选产物散列及执行槽位。重试使用原发布索引。

[快速开始](quickstart.md) · [架构](architecture.md) · [命令行参考](cli-reference.md) · [安全模型](security-model.md) · [路线图](roadmap.md) · [升级守卫规范](upgrade-guard.md)
