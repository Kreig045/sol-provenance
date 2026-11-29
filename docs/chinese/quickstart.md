# 快速开始

安装 Node.js 22 或更高版本以及 Git。在项目根目录执行 `npm --prefix cli ci` 和 `npm --prefix cli run build`。将 `node /绝对路径/cli/dist/index.js` 作为 `pvs` 命令，在至少有一次提交的 Git 仓库中执行以下操作。

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[完整演示](../english/quickstart.md#run-the-full-prototype)签署五次提交，发布一个链上锚点，并检查最终交易、构建产物和日志篡改。

[架构](architecture.md) · [命令行参考](cli-reference.md) · [安全模型](security-model.md)
