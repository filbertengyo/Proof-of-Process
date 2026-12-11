#!/bin/sh
# Writes the whole environment to env.json, which the app fetches at startup.
#
#   generate-env-json.sh [OUTPUT]
#
# OUTPUT defaults to $ENV_JSON, then to nginx's web root.
set -eu

out="${1:-${ENV_JSON:-/usr/share/nginx/html/env.json}}"
mkdir -p "$(dirname "$out")"

awk '
function rep(s, from, to,    out, i) {
	out = ""
	while ((i = index(s, from)) > 0) {
		out = out substr(s, 1, i - 1) to
		s = substr(s, i + length(from))
	}
	return out s
}
function esc(s) {
	s = rep(s, "\\", "\\\\")
	s = rep(s, "\"", "\\\"")
	s = rep(s, "\t", "\\t")
	s = rep(s, "\n", "\\n")
	return rep(s, "\r", "\\r")
}
BEGIN {
	n = 0
	for (k in ENVIRON) keys[++n] = k
	for (i = 2; i <= n; i++) {
		k = keys[i]
		for (j = i - 1; j > 0 && keys[j] > k; j--) keys[j + 1] = keys[j]
		keys[j + 1] = k
	}
	printf "{"
	for (i = 1; i <= n; i++) {
		printf "%s\n  \"%s\": \"%s\"", (i > 1 ? "," : ""), keys[i], esc(ENVIRON[keys[i]])
	}
	printf "%s}\n", (n > 0 ? "\n" : "")
}' >"$out.tmp"
mv "$out.tmp" "$out"

echo "$0: wrote $(grep -c '": ' "$out" || true) variable(s) to $out" >&2
