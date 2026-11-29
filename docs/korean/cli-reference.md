# CLI 참조

`init`은 로컬 저장소를 준비합니다. `keygen`은 `human` 또는 `agent` 키를 생성합니다. `sign`은 커밋과 기여도 선언에 서명하고 `bundle`은 머클 증명을 만듭니다. `anchor`는 `localnet` 또는 `devnet`에 게시합니다. `verify`는 커밋, 서명, 증명을 확인합니다.

혼합 기여에는 `--ai-lines`와 `--human-lines`를 함께 지정합니다. 네트워크 검증에는 `--network`와 신뢰할 수 있는 `--authority`가 필요하며 Devnet에서는 `--program-id`도 지정합니다. `--artifact`로 파일 해시를 기록하거나 대조합니다. 전체 옵션은 `pvs --help`에서 확인합니다.

`artifactHashMatches`는 파일 해시가 영수증과 일치함을 나타냅니다. `artifactVerified`에는 `--network`를 통한 최종 확정 릴리스 검증도 필요합니다.

[빠른 시작](quickstart.md) · [아키텍처](architecture.md) · [CLI 참조](cli-reference.md) · [보안 모델](security-model.md)
