#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname -- "$0")/.." && pwd -P)
temp_parent=$(cd "${TMPDIR:-/tmp}" && pwd -P)
scratch=$(mktemp -d "$temp_parent/sol-provenance-hook.XXXXXXXX")
if [[ $(dirname -- "$scratch") != "$temp_parent" || $(basename -- "$scratch") != sol-provenance-hook.???????? ]]; then
    exit 1
fi
trap 'rm -rf -- "$scratch"' EXIT

git init -q --bare --initial-branch=main "$scratch/remote.git"
git init -q --initial-branch=main "$scratch/source"
cd "$scratch/source"
git config --local user.name 'Publication Hook Test'
git config --local user.email 'hook-test@example.invalid'
git config --local core.hooksPath .git/hooks
git config --local core.autocrlf false
install -m 755 "$project_root/hooks/git-pre-push" .git/hooks/pre-push

cp "$project_root/.gitignore" .gitignore
git add -- .gitignore
git commit -qm 'Create clean initial history'
remote="$scratch/remote.git"
git push -q "$remote" HEAD:refs/heads/main
initial_commit=$(git rev-parse HEAD)

assert_blocked() {
    local expected_message=$1
    shift
    if git push -q "$remote" "$@" > "$scratch/push.log" 2>&1; then
        printf 'Expected push to be blocked for %s\n' "$expected_message" >&2
        exit 1
    fi
    if ! grep -F -- "$expected_message" "$scratch/push.log" > /dev/null; then
        cat "$scratch/push.log" >&2
        exit 1
    fi
}

mkdir -p nested/.agent-docs
printf 'fixture\n' > nested/.agent-docs/spec.txt
git add -f -- nested/.agent-docs/spec.txt
git commit -qm 'Add restricted file'
git rm -q -- nested/.agent-docs/spec.txt
git commit -qm 'Remove restricted file from the latest tree'
assert_blocked .agent-docs HEAD:refs/heads/main
[[ $(git --git-dir="$remote" rev-parse refs/heads/main) == "$initial_commit" ]]

git switch -q -c key-fixture "$initial_commit"
printf 'fixture\n' > 'release signing-KEYPAIR.JSON'
git add -f -- 'release signing-KEYPAIR.JSON'
git commit -qm 'Add private key fixture'
git tag -a -m 'Tag for fixture commit' unsafe-tag
assert_blocked 'KEYPAIR.JSON' refs/tags/unsafe-tag

git switch -q main
git switch -q -c clean-fixture "$initial_commit"
printf 'fixture\n' > public.txt
git add -- public.txt
git commit -qm 'Add public file'
git push -q "$remote" HEAD:refs/heads/clean
git push -q "$remote" :refs/heads/clean

blob_id=$(git rev-parse HEAD:public.txt)
git tag blob-tag "$blob_id"
assert_blocked 'must point to a commit' refs/tags/blob-tag

git clone -q --depth=1 --no-local "$remote" "$scratch/shallow"
cd "$scratch/shallow"
git config --local core.hooksPath .git/hooks
install -m 755 "$project_root/hooks/git-pre-push" .git/hooks/pre-push
assert_blocked 'fetch the full history' HEAD:refs/heads/from-shallow

printf 'Publication guard tests passed.\n'
