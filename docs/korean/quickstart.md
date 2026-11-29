# 빠른 시작

Node.js 22 이상과 Git을 설치합니다. 프로젝트 루트에서 `npm --prefix cli ci`와 `npm --prefix cli run build`를 실행합니다. `node /절대/경로/cli/dist/index.js`를 `pvs` 대신 사용하고, 커밋이 있는 Git 작업 트리에서 아래 단계를 실행합니다.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[전체 데모](../english/quickstart.md#run-the-full-prototype)는 커밋 다섯 개에 서명해 앵커 하나를 게시하고, 확정된 트랜잭션과 아티팩트 및 원장 변조 탐지를 검증합니다.

[아키텍처](architecture.md) · [CLI 참조](cli-reference.md) · [보안 모델](security-model.md) · [로드맵](roadmap.md) · [업그레이드 가드 명세](upgrade-guard.md)

<a name="windows-demo"></a>

## Windows x64에서 로컬 데모 실행

Windows x64 포터블 패키지를 풀고 `run-demo.cmd`를 실행합니다. 패키지에 도구와 SBF 파일이 포함되어 있으며 로컬 검증자를 실행합니다. [실행 및 패키징 방법](../english/quickstart.md#windows-demo)을 참고하세요.

[Linux x86_64에서 로컬 데모 빌드 및 실행](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## 로컬 데모

데모에서는 커밋 5개에 서명하고 릴리스 기록 하나를 앵커링한 뒤, 최종 확정된 트랜잭션과 빌드 산출물을 검증합니다. 서명된 기록이나 산출물이 바뀌면 검증이 실패하는 것도 확인합니다. [데모 실행 명령](../english/quickstart.md#run-the-full-prototype)은 영어 문서에 있습니다.
