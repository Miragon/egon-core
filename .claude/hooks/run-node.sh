#!/bin/sh
# Hook commands run in a non-interactive shell that inherits Claude Code's
# environment. When Claude Code is started from a desktop launcher, a Node
# installed through nvm is not on that PATH, and a hook that cannot start is
# reported as an error after every edit. This wrapper finds Node, and when it
# cannot it lets the session continue: a missing tool must not trap the
# session, and CI still runs every check the hooks run (ADR ENG-6).

hooks_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd) || exit 0
hook_name=$1
hook_script="$hooks_dir/$hook_name"
shift

if command -v node >/dev/null 2>&1; then
    exec node "$hook_script" "$@"
fi

# The glob is sorted as text, which puts v24.9.0 after v24.21.0, so the
# newest installed release of the pinned major is picked by comparing numbers.
node_major=$(sed -n '1s/^v\{0,1\}\([0-9][0-9]*\).*$/\1/p' "$hooks_dir/../../.nvmrc" 2>/dev/null)
newest_node=""
newest_minor=-1
newest_patch=-1
if [ -n "$node_major" ]; then
    for candidate in "${NVM_DIR:-$HOME/.nvm}/versions/node/v$node_major".*/bin/node; do
        [ -x "$candidate" ] || continue
        version=${candidate%/bin/node}
        version=${version##*/v}
        minor_and_patch=${version#*.}
        minor=${minor_and_patch%%.*}
        patch=${minor_and_patch#*.}
        case "$minor$patch" in
            '' | *[!0-9]*) continue ;;
        esac
        if [ "$minor" -gt "$newest_minor" ] ||
            { [ "$minor" -eq "$newest_minor" ] && [ "$patch" -gt "$newest_patch" ]; }; then
            newest_node=$candidate
            newest_minor=$minor
            newest_patch=$patch
        fi
    done
fi

if [ -n "$newest_node" ]; then
    exec "$newest_node" "$hook_script" "$@"
fi

echo "egon-core hooks: node was not found on PATH or under nvm, so $hook_name did not run." >&2
exit 0
