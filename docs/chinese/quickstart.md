# 快速开始

安装 Node.js 22 或更高版本以及 Git。在项目根目录执行 `npm --prefix cli ci` 和 `npm --prefix cli run build`。将 `node /绝对路径/cli/dist/index.js` 作为 `pvs` 命令，在至少有一次提交的 Git 仓库中执行以下操作。

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[完整演示](../english/quickstart.md#run-the-full-prototype)签署五次提交，发布一个链上锚点，并检查最终交易、构建产物和日志篡改。

[架构](architecture.md) · [命令行参考](cli-reference.md) · [安全模型](security-model.md) · [路线图](roadmap.md) · [升级守卫规范](upgrade-guard.md)

<a name="windows-demo"></a>

## 在 Windows x64 上运行本地演示

解压 Windows x64 便携包后运行 `run-demo.cmd`。包内含工具和 SBF 文件，演示会启动本地验证节点。参阅[运行与打包说明](../english/quickstart.md#windows-demo)。

[在 Linux x86_64 上构建和运行本地演示](../english/quickstart.md#linux-demo)。

<a name="local-demo"></a>

## 本地演示

演示为五个提交签名，锚定一条发布记录，验证已最终确认的发布交易及构建产物，并检查记录或产物被修改时能否拒绝。请参阅[演示命令](../english/quickstart.md#run-the-full-prototype)（英文）。
