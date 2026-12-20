#!/usr/bin/env bash
# Prüft vor jedem Build, dass der Branch nur die asncy-Commits auf dem gepinnten Upstream-Tag trägt.
#   --require-branch  Branch muss asncy/<VERSION> heißen (Build-Workflow)
#   --offline         Upstream-Tag nicht per Netz gegenprüfen
#   --no-gitleaks     Secret-Scan auslassen (nur lokal, wenn kein Docker verfügbar ist)
set -euo pipefail

ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
UPSTREAM_REPO="https://github.com/zitadel/zitadel"
GITLEAKS_IMAGE="zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f"
# Jede neue Abhängigkeit ändert eine dieser Dateien; der Fork soll keine einzige hinzufügen.
FORBIDDEN_REGEX='(^|/)(package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|go\.mod|go\.sum)$'

require_branch=0 offline=0 gitleaks=1
for arg in "$@"; do
  case "$arg" in
    --require-branch) require_branch=1 ;;
    --offline) offline=1 ;;
    --no-gitleaks) gitleaks=0 ;;
    *) echo "guard: unbekannte Option $arg" >&2; exit 2 ;;
  esac
done

fail() { echo "guard: ✖ $*" >&2; exit 1; }

VERSION="$(sed -n 's/^VERSION=//p' "$ROOT/asncy/UPSTREAM")"
COMMIT="$(sed -n 's/^COMMIT=//p' "$ROOT/asncy/UPSTREAM")"
[[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "VERSION in asncy/UPSTREAM ungültig: '$VERSION'"
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || fail "COMMIT in asncy/UPSTREAM ist keine volle Commit-ID: '$COMMIT'"

if [ "$require_branch" = 1 ]; then
  branch="${GITHUB_REF_NAME:-$(git -C "$ROOT" symbolic-ref --short -q HEAD || true)}"
  [ "$branch" = "asncy/$VERSION" ] || fail "Build nur vom Branch asncy/$VERSION, nicht von '$branch'."
fi

if [ "$offline" = 0 ]; then
  tagged="$(git ls-remote "$UPSTREAM_REPO" "refs/tags/$VERSION^{}" "refs/tags/$VERSION" | awk 'NR==1 || /\^\{\}$/ {c=$1} END {print c}')"
  [ "$tagged" = "$COMMIT" ] || fail "Upstream-Tag $VERSION zeigt auf '${tagged:-nichts}', nicht auf den gepinnten Commit $COMMIT."
fi

git -C "$ROOT" cat-file -e "$COMMIT^{commit}" 2>/dev/null || fail "Commit $COMMIT fehlt im Clone (zu flach geklont?)."
git -C "$ROOT" merge-base --is-ancestor "$COMMIT" HEAD || fail "Branch basiert nicht auf $VERSION ($COMMIT)."

forbidden="$(git -C "$ROOT" diff --name-only "$COMMIT" HEAD | grep -E "$FORBIDDEN_REGEX" || true)"
[ -z "$forbidden" ] || fail "Abhängigkeitsdateien geändert (nicht erlaubt): $(echo "$forbidden" | tr '\n' ' ')"

if [ "$gitleaks" = 1 ]; then
  # Gleiche Pfade im Container, damit auch ein git worktree (.git-Datei mit absolutem Pfad) lesbar ist.
  common="$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)"
  # Mit Pfadangabe zählt rev-list nur Commits mit Änderungen; leere Commits prüft gitleaks nicht.
  expected="$(git -C "$ROOT" rev-list --count "$COMMIT..HEAD" -- .)"
  # Nur die Fork-Commits: Upstream-Testschlüssel sind nicht Gegenstand dieser Prüfung.
  # Eigener Exit-Code für Funde, damit ein Fehlschlag von Docker/gitleaks nicht als Fund gemeldet wird.
  status=0
  out="$(docker run --rm --init --network none -v "$ROOT:$ROOT:ro" -v "$common:$common:ro" "$GITLEAKS_IMAGE" \
    git "$ROOT" --log-opts="$COMMIT..HEAD" --redact --no-banner --no-color --exit-code 7 2>&1)" || status=$?
  case "$status" in
    0) ;;
    7) echo "$out" >&2; fail "gitleaks meldet einen Fund in den Fork-Commits." ;;
    *) echo "$out" >&2; fail "Secret-Scan nicht ausführbar (Exit $status): Docker/Image prüfen, oder --no-gitleaks setzen." ;;
  esac
  # gitleaks endet auch dann mit 0, wenn es das Repo nicht lesen konnte.
  scanned="$(echo "$out" | sed -n 's/.* \([0-9][0-9]*\) commits scanned.*/\1/p' | tail -1)"
  [ "$scanned" = "$expected" ] || { echo "$out" >&2; fail "gitleaks hat ${scanned:-0} statt $expected Fork-Commits geprüft."; }
fi

echo "guard: ✔ $(git -C "$ROOT" rev-list --count "$COMMIT..HEAD") Fork-Commit(s) auf $VERSION, keine geänderten Abhängigkeiten."
