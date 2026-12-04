#!/usr/bin/env python3
"""
OpoKanbanTools native messaging host: opens a KanbanFlow task in Herdr.

Chrome starts this script when the extension calls
`chrome.runtime.sendNativeMessage('com.opokanbantools.herdr', message)`.
Only the extension listed in the host manifest (`allowed_origins`) can reach
it. One JSON message in, one JSON reply out (Chrome's length-prefixed stdio).

Actions:
  {"action": "ping"}
      -> {"ok": true, "data": {"version": 1, "herdr": "/path/to/herdr" | null}}
  {"action": "herdr-task", "taskId": "<KanbanFlow id>", "repoPath": "~/Workspace/react-web-app"}
      Opens a new tab in the Herdr workspace of `repoPath` (main checkout; a
      new workspace if there is none), starts Claude in it and submits
      `/herdr-task https://kanbanflow.com/t/<id>`. Claude runs interactively,
      so every question / permission of the skill is answered by the user.
"""

import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time

VERSION = 1
# Replaced by install.sh with absolute paths (Chrome starts hosts with a
# minimal PATH).
HERDR_PATH = "__HERDR_PATH__"
EXTRA_PATH = ["~/.local/bin", "/opt/homebrew/bin", "/usr/local/bin"]

TASK_ID = re.compile(r"^[A-Za-z0-9]{4,64}$")


class HostError(Exception):
    pass


def read_message():
    header = sys.stdin.buffer.read(4)
    if len(header) < 4:
        return None
    (length,) = struct.unpack("<I", header)
    return json.loads(sys.stdin.buffer.read(length).decode("utf-8"))


def send_message(obj):
    data = json.dumps(obj).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(data)))
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


def herdr_bin():
    if HERDR_PATH and not HERDR_PATH.startswith("__") and os.path.exists(HERDR_PATH):
        return HERDR_PATH
    path = os.pathsep.join([os.path.expanduser(p) for p in EXTRA_PATH] + [os.environ.get("PATH", "")])
    return shutil.which("herdr", path=path)


def herdr(*args, timeout=60):
    binary = herdr_bin()
    if not binary:
        raise HostError("No se encuentra el comando herdr en este equipo.")
    try:
        proc = subprocess.run(
            [binary, *args], capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        raise HostError(f"herdr {args[0]} {args[1] if len(args) > 1 else ''} no respondió a tiempo.")
    out = proc.stdout.strip()
    try:
        data = json.loads(out) if out else {}
    except json.JSONDecodeError:
        data = {}
    if proc.returncode != 0 or "error" in data:
        detail = data.get("error") or proc.stderr.strip() or out or f"código {proc.returncode}"
        if isinstance(detail, dict):
            detail = detail.get("message") or json.dumps(detail)
        raise HostError(f"herdr {' '.join(args[:2])}: {detail}")
    return data.get("result", data)


def find_workspace(repo):
    try:
        result = herdr("workspace", "list", timeout=15)
    except HostError as err:
        raise HostError(f"Herdr no está abierto o no responde ({err}).")
    for ws in result.get("workspaces", []):
        wt = ws.get("worktree") or {}
        path = wt.get("checkout_path")
        if path and os.path.realpath(path) == repo and not wt.get("is_linked_worktree"):
            return ws.get("workspace_id")
    return None


def unique_agent_name(base):
    try:
        agents = herdr("agent", "list", timeout=15).get("agents", [])
    except HostError:
        agents = []
    taken = {a.get("name") for a in agents if a.get("name")}
    name, n = base, 2
    while name in taken:
        suffix = f"-{n}"
        name = base[: 32 - len(suffix)] + suffix
        n += 1
    return name


def start_agent(name, pane):
    # A freshly created pane may still be starting its shell: retry briefly.
    last = None
    for _ in range(6):
        try:
            return herdr(
                "agent", "start", name, "--kind", "claude", "--pane", pane,
                "--timeout", "60000", timeout=90,
            )
        except HostError as err:
            last = err
            if "agent_not_ready" in str(err):
                return None  # started but showing a startup prompt
            time.sleep(1)
    raise last


def herdr_task(msg):
    task_id = str(msg.get("taskId") or "")
    if not TASK_ID.match(task_id):
        raise HostError("ID de tarea no válido.")
    repo = os.path.realpath(os.path.expanduser(str(msg.get("repoPath") or "~/Workspace/react-web-app")))
    if not os.path.isdir(os.path.join(repo, ".git")):
        raise HostError(f"{repo} no es el checkout principal de un repositorio git.")

    url = f"https://kanbanflow.com/t/{task_id}"
    label = f"KF {task_id[:8]}"
    workspace = find_workspace(repo)
    if workspace:
        created = herdr("tab", "create", "--workspace", workspace, "--cwd", repo, "--label", label, "--focus")
    else:
        created = herdr("workspace", "create", "--cwd", repo, "--label", os.path.basename(repo), "--focus")
        workspace = (created.get("workspace") or {}).get("workspace_id")
    pane = (created.get("root_pane") or {}).get("pane_id")
    tab = (created.get("tab") or {}).get("tab_id")
    if not pane:
        raise HostError("Herdr no devolvió el panel creado.")

    name = unique_agent_name(f"kf-{task_id.lower()}"[:32])
    start_agent(name, pane)
    # Give Claude a moment to settle before typing the prompt.
    time.sleep(1.5)
    herdr("agent", "prompt", pane, f"/herdr-task {url}", timeout=30)
    return {"workspace": workspace, "tab": tab, "pane": pane, "agent": name, "url": url}


def main():
    try:
        msg = read_message()
        if msg is None:
            return
        action = msg.get("action")
        if action == "ping":
            send_message({"ok": True, "data": {"version": VERSION, "herdr": herdr_bin()}})
        elif action == "herdr-task":
            send_message({"ok": True, "data": herdr_task(msg)})
        else:
            send_message({"ok": False, "error": f"Acción desconocida: {action}"})
    except HostError as err:
        send_message({"ok": False, "error": str(err)})
    except Exception as err:  # noqa: BLE001 — always answer the extension
        send_message({"ok": False, "error": f"Error inesperado: {err}"})


if __name__ == "__main__":
    main()
