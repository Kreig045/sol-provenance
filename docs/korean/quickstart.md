# 빠른 시작

Node.js 22 이상과 Git을 설치합니다. 프로젝트 루트에서 `npm --prefix cli ci`와 `npm --prefix cli run build`를 실행합니다. `node /절대/경로/cli/dist/index.js`를 `pvs` 대신 사용하고, 커밋이 있는 Git 작업 트리에서 아래 단계를 실행합니다.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[전체 데모](../english/quickstart.md#run-the-full-prototype)는 커밋 다섯 개에 서명해 앵커 하나를 게시하고, 확정된 트랜잭션과 아티팩트 및 원장 변조 탐지를 검증합니다.

[아키텍처](architecture.md) · [CLI 참조](cli-reference.md) · [보안 모델](security-model.md)
