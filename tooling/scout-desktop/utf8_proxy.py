#!/usr/bin/python3
"""Local MCP adapter; never modifies or monkey-patches computer-use-linux."""
import asyncio
import collections
import json
import os
import signal
import sys
import time
import uuid
from dataclasses import dataclass

import dbus

ACCESSIBLE = "org.a11y.atspi.Accessible"
TEXT = "org.a11y.atspi.Text"
EDITABLE = "org.a11y.atspi.EditableText"
COLLECTION = "org.a11y.atspi.Collection"
PROPERTIES = "org.freedesktop.DBus.Properties"
ROOT = "/org/a11y/atspi/accessible/root"
# Upstream MCP calls can legitimately block on the RemoteDesktop portal
# authorization dialog (REQUEST_TIMEOUT is 120s there). The proxy must wait
# beyond that, or the adapter would cancel the request and still let the
# upstream paste run later, reporting an uncertain write. Align with the
# upstream contract plus margin instead of a fixed 40s.
UPSTREAM_CALL_TIMEOUT_SEC = 150
SELECTORS = ("window_id", "pid", "app_id", "wm_class", "title",
             "tty", "terminal_pid", "terminal_command", "terminal_cwd")
DESCRIPTION = (
    "Type text into a focused field. ASCII uses the unchanged upstream keyboard path. "
    "Non-ASCII automatically tries AT-SPI set_value, then wl-copy + Ctrl+V; "
    "preserves selection/caret insertion semantics and verifies exact field text. "
    "Default response is compact; no screenshot or full accessibility tree. "
    "Specify a window target when possible. Refuses ambiguous, password, unreadable, "
    "or changed targets; no automatic retry after an uncertain write. Clipboard fallback "
    "replaces the clipboard. Does not submit, change input methods, or use browser scratch pages."
)
INSTRUCTIONS = (
    "scout-desktop runs on ForgeStation's scout GNOME Wayland session; MintStation is the SSH client. "
    "Begin desktop turns with scoped get_app_state(include_screenshot=false). "
    "Send UTF-8 directly to type_text: automatic set_value, then wl-copy + Ctrl+V. "
    "Never encode text through browser scratch pages. Default to no screenshots/full trees; "
    "verified=true needs no duplicate readback. Stop on manual takeover or uncertain input. "
    "Rules: /root/fff-start/docs/SCOUT_DESKTOP.md."
)


class InputError(Exception):
    pass


def unpack(result):
    if isinstance(result.get("structuredContent"), dict):
        return result["structuredContent"]
    for block in result.get("content", []):
        if block.get("type") == "text":
            try:
                return json.loads(block["text"])
            except (ValueError, KeyError):
                pass
    raise InputError("Upstream returned no structured result.")


def content(data):
    # OpenCode's MCP client validates structuredContent against the upstream
    # type_text output schema (ActionOutput: ok/implemented/action/message are
    # required; observation fields stay optional). The summary stays constant
    # and carries no payload/正文.
    data.setdefault("message",
                    "Typed the UTF-8 payload into the focused field with exact readback verification.")
    data.setdefault("implemented", True)
    return {"content": [{"type": "text", "text": json.dumps(
        data, ensure_ascii=False, separators=(",", ":"))}],
        "structuredContent": data,
        "isError": not data.get("ok", False)}


@dataclass(frozen=True)
class Snapshot:
    text: str
    caret: int
    selections: tuple


def insertion(snapshot, text):
    if len(snapshot.selections) > 1:
        raise InputError("Multiple selections are unsupported; no input sent.")
    start, end = snapshot.selections[0] if snapshot.selections else (
        snapshot.caret, snapshot.caret)
    if not 0 <= start <= end <= len(snapshot.text):
        raise InputError("Invalid caret/selection; no input sent.")
    return snapshot.text[:start] + text + snapshot.text[end:], start + len(text)


class Field:
    def __init__(self, bus, reference):
        self.reference = tuple(map(str, reference))
        self.obj = bus.get_object(*self.reference, introspect=False)

    def call(self, interface, method, *args):
        return getattr(dbus.Interface(self.obj, interface), method)(*args, timeout=1)

    def focused(self):
        states = list(map(int, self.call(ACCESSIBLE, "GetState")))
        return all(states[bit // 32] & (1 << (bit % 32)) for bit in (7, 8, 12, 24, 25))

    def snapshot(self):
        props = self.call(PROPERTIES, "GetAll", TEXT)
        count = int(props["CharacterCount"])
        if count > 131071:
            raise InputError("Field is too large for bounded verification.")
        selections = int(self.call(TEXT, "GetNSelections"))
        if selections > 1:
            raise InputError("Multiple selections are unsupported.")
        return Snapshot(str(self.call(TEXT, "GetText", 0, count)),
                        int(props["CaretOffset"]), tuple(
                            tuple(map(int, self.call(TEXT, "GetSelection", i)))
                            for i in range(selections)))

    def supports_set_value(self):
        return EDITABLE in self.call(ACCESSIBLE, "GetInterfaces")

    def set_value(self, value):
        return bool(self.call(EDITABLE, "SetTextContents", value))

    def set_caret(self, offset):
        return bool(self.call(TEXT, "SetCaretOffset", offset))


class FocusAccess:
    """Server-side focus query: never fetches a desktop/page accessibility tree."""
    def __init__(self):
        self.bus = None
        self.roots = {}

    def connect(self):
        if self.bus is None:
            session = dbus.SessionBus()
            address = session.get_object("org.a11y.Bus", "/org/a11y/bus").GetAddress(
                dbus_interface="org.a11y.Bus", timeout=1)
            self.bus = dbus.bus.BusConnection(str(address))

    def find(self, pid):
        self.connect()
        if pid not in self.roots:
            registry = self.bus.get_object("org.a11y.atspi.Registry", ROOT, introspect=False)
            refs = registry.GetChildren(dbus_interface=ACCESSIBLE, timeout=1)
            daemon = dbus.Interface(self.bus.get_object("org.freedesktop.DBus",
                "/org/freedesktop/DBus", introspect=False), "org.freedesktop.DBus")
            for name, path in refs:
                try:
                    if int(daemon.GetConnectionUnixProcessID(str(name), timeout=1)) == pid:
                        self.roots[pid] = (str(name), str(path))
                        break
                except dbus.DBusException:
                    continue
        if pid not in self.roots:
            raise InputError("Target app has no accessible root; enable its accessibility first.")
        root = self.bus.get_object(*self.roots[pid], introspect=False)
        # AT-SPI Collection MatchRule: focused + editable + enabled + sensitive + showing.
        mask = sum(1 << bit for bit in (7, 8, 12, 24, 25))
        rule = (dbus.Array([mask, 0], signature="i"), 1,
                dbus.Dictionary({}, signature="ss"), 1,
                dbus.Array([0, 0, 0, 0], signature="i"), 1,
                dbus.Array([], signature="s"), 1, False)
        try:
            refs = root.GetMatches(rule, dbus.UInt32(1), dbus.Int32(2), True,
                                   dbus_interface=COLLECTION, timeout=2)
        except dbus.DBusException:
            self.roots.pop(pid, None)
            raise InputError("Focused-field query unavailable; no input sent.") from None
        if len(refs) != 1:
            raise InputError("Expected one focused editable field; no input sent.")
        field = Field(self.bus, refs[0])
        role = str(field.call(ACCESSIBLE, "GetRoleName")).lower()
        attrs = dict(field.call(ACCESSIBLE, "GetAttributes"))
        if "password" in role or str(attrs.get("text-input-type", "")).lower() == "password":
            raise InputError("Password fields are not supported by this adapter.")
        # Value/readback must exist; terminals and opaque widgets fail closed.
        if TEXT not in field.call(ACCESSIBLE, "GetInterfaces"):
            raise InputError("Focused field has no readable text interface.")
        return field


class UnicodeInput:
    def __init__(self, call, access=None, clipboard=None):
        self.call = call
        self.access = access or FocusAccess()
        self.clipboard = clipboard or self.copy
        self.lock = asyncio.Lock()
        self.metrics = {}

    async def copy(self, text):
        # stdin, never argv or logs. wl-copy's parent returns after selection is ready;
        # the one-paste owner exits after serving the paste or losing ownership.
        process = await asyncio.create_subprocess_exec(
            "/usr/bin/wl-copy", "--paste-once", "--type", "text/plain;charset=utf-8",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL)
        try:
            await asyncio.wait_for(process.communicate(text.encode("utf-8")), 3)
        except BaseException:
            if process.returncode is None:
                process.kill()
            await process.wait()
            raise
        if process.returncode:
            raise InputError("wl-copy failed; no paste sent.")

    async def tool(self, name, args):
        self.metrics[name] = self.metrics.get(name, 0) + 1
        return unpack(await self.call("tools/call", {"name": name, "arguments": args}))

    async def target(self, args):
        selectors = {k: args[k] for k in SELECTORS if args.get(k) is not None}
        if not selectors:
            window = (await self.tool("focused_window", {})).get("focused_window")
        elif set(selectors) & {"tty", "terminal_pid", "terminal_command", "terminal_cwd"}:
            raise InputError("Unicode terminal selectors are unsupported; ASCII is unchanged.")
        else:
            windows = (await self.tool("list_windows", {})).get("windows", [])
            matches = [w for w in windows if all(
                (str(v).casefold() in str(w.get(k, "")).casefold()) if k == "title"
                else w.get(k) == v for k, v in selectors.items())]
            if len(matches) != 1:
                raise InputError("Window target is missing or ambiguous.")
            window = matches[0]
        if not window or not window.get("pid") or window.get("terminal"):
            raise InputError("A non-terminal window with known PID is required.")
        if not window.get("focused"):
            # User explicitly targeted a window: same focus behavior as upstream.
            result = await self.tool("activate_window", {"window_id": window["window_id"]})
            if not result.get("ok") or not result.get("focus", {}).get("exact_window_focused"):
                raise InputError("Could not verify target window focus.")
        return window

    async def unchanged(self, window, field, before):
        current = (await self.tool("focused_window", {})).get("focused_window")
        if not current or current["window_id"] != window["window_id"]:
            raise InputError("Window focus changed; stopped for manual takeover.")
        # Resolve again so a second focused widget or stale object cannot pass.
        focused = self.access.find(window["pid"])
        if focused.reference != field.reference or not field.focused():
            raise InputError("Field focus changed; stopped for manual takeover.")
        if field.snapshot() != before:
            raise InputError("Field changed; no fallback or automatic retry.")

    async def verify(self, window, target, expected):
        # Readback is bound to the exact field identity confirmed before the
        # write (its AT-SPI object reference) and to the target window. Text
        # equality alone never proves the write reached that field: find()
        # resolves the focused editable, so a different reference, a window
        # focus change, or an unresolvable focus fails closed immediately.
        deadline = time.monotonic() + 1.5
        while True:
            current = (await self.tool("focused_window", {})).get("focused_window")
            if not current or current["window_id"] != window["window_id"]:
                raise InputError("Window focus changed; stopped for manual takeover.")
            try:
                field = self.access.find(window["pid"])
            except (InputError, dbus.DBusException, OSError, asyncio.TimeoutError) as error:
                raise InputError(
                    "Text readback unavailable; outcome uncertain; do not retry automatically.") from error
            if field.reference != target.reference:
                raise InputError("Focus changed during input; inspect result before further input.")
            try:
                actual = field.snapshot()
            except (InputError, dbus.DBusException, OSError, asyncio.TimeoutError) as error:
                raise InputError(
                    "Text readback unavailable; outcome uncertain; do not retry automatically.") from error
            self.metrics["verification_reads"] = self.metrics.get("verification_reads", 0) + 1
            if actual.text == expected:
                break
            if time.monotonic() >= deadline:
                raise InputError("Text readback mismatch; input outcome uncertain; do not retry automatically.")
            await asyncio.sleep(0.05)
        # Desktop focus can change during the D-Bus text read. Recheck before
        # reporting success or restoring the original field's caret.
        current = (await self.tool("focused_window", {})).get("focused_window")
        if not current or current["window_id"] != window["window_id"]:
            raise InputError("Window focus changed; stopped for manual takeover.")
        focused = self.access.find(window["pid"])
        if focused.reference != target.reference or not target.focused():
            raise InputError("Focus changed during input; inspect result before further input.")
        return actual

    async def run(self, args):
        async with self.lock:
            started = time.monotonic()
            self.metrics = {}
            self.stage = "start"
            try:
                text = args["text"]
                if not isinstance(text, str) or "\0" in text or len(text.encode("utf-8")) > 131071:
                    raise InputError("Invalid text or UTF-8 payload exceeds 131071 bytes.")
                self.stage = "window-target"
                window = await self.target(args)
                self.stage = "focus-read"
                field = self.access.find(window["pid"])
                before = field.snapshot()
                expected, caret = insertion(before, text)
                if len(expected) > 131071:
                    raise InputError("Resulting field is too large for bounded verification.")
                method = "set_value"
                set_supported = field.supports_set_value()
                if set_supported:
                    self.stage = "focus-check"
                    await self.unchanged(window, field, before)
                    try:
                        self.metrics["set_value"] = 1
                        accepted = field.set_value(expected)
                    except dbus.DBusException as error:
                        if error.get_dbus_name() not in (
                            "org.freedesktop.DBus.Error.UnknownMethod",
                            "org.freedesktop.DBus.Error.UnknownInterface",
                            "org.a11y.atspi.Error.NotImplemented"):
                            raise InputError("set_value failed; outcome uncertain; no fallback.") from None
                        accepted = False
                    if accepted:
                        self.stage = "readback"
                        await self.verify(window, field, expected)
                        if not field.set_caret(caret):
                            raise InputError("Text was written but caret restoration failed; do not retry.")
                    else:
                        # Rejection is safe for fallback ONLY if nothing changed.
                        self.stage = "focus-check"
                        await self.unchanged(window, field, before)
                        set_supported = False
                if not set_supported:
                    method = "clipboard"
                    self.stage = "focus-check"
                    await self.unchanged(window, field, before)
                    self.stage = "clipboard"
                    await self.clipboard(text)
                    self.metrics["wl-copy"] = 1
                    self.stage = "focus-check"
                    await self.unchanged(window, field, before)
                    self.stage = "paste"
                    # No target here: do not refocus over a user who took control.
                    result = await self.tool("press_key", {"key": "ctrl+v"})
                    if not result.get("ok"):
                        raise InputError("Paste dispatch failed; do not retry automatically.")
                    self.stage = "readback"
                    await self.verify(window, field, expected)
                data = {"ok": True, "action": "type_text", "method": method,
                        "verified": True, "window_id": window["window_id"],
                        "inserted_characters": len(text), "utf8_bytes": len(text.encode("utf-8")),
                        "elapsed_ms": round((time.monotonic() - started) * 1000)}
                result = content(data)
                if args.get("screenshot_after"):
                    shot_args = {k: args[k] for k in ("format", "quality", "scale", "max_width",
                        "max_height", "max_bytes") if args.get(k) is not None}
                    shot_args["raise_window"] = False
                    if args["screenshot_after"] == "window":
                        shot_args["window_id"] = window["window_id"]
                    shot = await self.call("tools/call", {"name": "screenshot", "arguments": shot_args})
                    result["content"].extend(shot.get("content", []))
                if args.get("include_tree"):
                    tree = await self.call("tools/call", {"name": "get_app_state", "arguments": {
                        "window_id": window["window_id"], "include_screenshot": False}})
                    result["content"].extend(tree.get("content", []))
                return result
            except (InputError, dbus.DBusException, OSError, asyncio.TimeoutError) as error:
                message = str(error) if isinstance(error, InputError) else (
                    "Input backend unavailable or timed out; inspect field before retrying.")
                info = {"stage": self.stage,
                        "elapsed_ms": round((time.monotonic() - started) * 1000)}
                if not isinstance(error, InputError):
                    info["error_class"] = type(error).__name__
                    try:
                        info["dbus_name"] = error.get_dbus_name()
                    except Exception:
                        info["dbus_name"] = None
                return content({"ok": False, "action": "type_text", "message": message,
                                "automatic_retry": False, "last_error": info})


class Proxy:
    def __init__(self, upstream):
        self.upstream = upstream
        self.pending = {}
        self.retired = collections.deque(maxlen=256)
        self.output_lock = asyncio.Lock()
        self.upstream_lock = asyncio.Lock()
        self.input = UnicodeInput(self.call)
        self.requests = {}

    async def emit(self, message):
        async with self.output_lock:
            sys.stdout.write(json.dumps(message, ensure_ascii=False, separators=(",", ":")) + "\n")
            sys.stdout.flush()

    async def send(self, message):
        async with self.upstream_lock:
            self.upstream.stdin.write((json.dumps(message, ensure_ascii=False) + "\n").encode())
            await self.upstream.stdin.drain()

    async def call(self, method, params):
        identifier = "utf8-proxy-" + uuid.uuid4().hex
        future = asyncio.get_running_loop().create_future()
        self.pending[identifier] = future
        try:
            await self.send({"jsonrpc": "2.0", "id": identifier, "method": method, "params": params})
            response = await asyncio.wait_for(future, UPSTREAM_CALL_TIMEOUT_SEC)
            if "error" in response:
                raise InputError("Upstream MCP request failed.")
            return response.get("result", {})
        except (asyncio.TimeoutError, asyncio.CancelledError):
            await self.send({"jsonrpc": "2.0", "method": "notifications/cancelled",
                             "params": {"requestId": identifier}})
            raise
        finally:
            self.pending.pop(identifier, None)
            self.retired.append(identifier)

    async def read_upstream(self):
        while line := await self.upstream.stdout.readline():
            message = json.loads(line)
            future = self.pending.get(message.get("id"))
            if future is not None:
                if not future.done():
                    future.set_result(message)
            elif message.get("id") not in self.retired:
                await self.emit(message)
        for future in self.pending.values():
            if not future.done():
                future.set_exception(InputError("Upstream MCP disconnected."))

    async def handle(self, message):
        try:
            await self.dispatch(message)
        except asyncio.CancelledError:
            if "id" in message:
                await self.emit({"jsonrpc": "2.0", "id": message["id"], "error": {
                    "code": -32800, "message": "Request cancelled; inspect field before retrying."}})
        except Exception:
            if "id" in message:
                await self.emit({"jsonrpc": "2.0", "id": message["id"], "error": {
                    "code": -32603, "message": "MCP adapter error; inspect field before retrying."}})

    async def dispatch(self, message):
        method, params = message.get("method"), message.get("params", {})
        if method == "initialize":
            result = await self.call(method, params)
            existing = result.get("instructions", "")
            # Local rules first; retain all upstream initialization metadata.
            result["instructions"] = INSTRUCTIONS + ("\n\n" + existing if existing else "")
            await self.emit({"jsonrpc": "2.0", "id": message["id"], "result": result})
        elif method == "tools/list":
            result = await self.call(method, params)
            for tool in result.get("tools", []):
                if tool.get("name") == "type_text":
                    tool["description"] = DESCRIPTION
            await self.emit({"jsonrpc": "2.0", "id": message["id"], "result": result})
        elif method == "notifications/cancelled" and params.get("requestId") in self.requests:
            self.requests[params["requestId"]].cancel()
        elif (method == "tools/call" and params.get("name") == "type_text"
              and isinstance(params.get("arguments", {}).get("text"), str)
              and not params["arguments"]["text"].isascii()):
            self.requests[message["id"]] = asyncio.current_task()
            try:
                result = await self.input.run(params["arguments"])
                await self.emit({"jsonrpc": "2.0", "id": message["id"], "result": result})
            finally:
                self.requests.pop(message["id"], None)
        else:
            await self.send(message)


async def main():
    process = await asyncio.create_subprocess_exec(
        "/home/scout/.local/bin/computer-use-linux", "mcp",
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        limit=16 * 1024 * 1024, start_new_session=True)
    proxy = Proxy(process)
    reader = asyncio.create_task(proxy.read_upstream())
    jobs = set()
    try:
        while line := await asyncio.to_thread(sys.stdin.buffer.readline):
            message = json.loads(line)
            # Concurrent dispatch retains notifications/manual desktop tools while
            # one Unicode operation waits. Serialize Unicode writes only.
            task = asyncio.create_task(proxy.handle(message))
            jobs.add(task)
            task.add_done_callback(jobs.discard)
        if jobs:
            await asyncio.gather(*jobs)
    finally:
        if process.returncode is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                await asyncio.wait_for(process.wait(), 3)
            except asyncio.TimeoutError:
                os.killpg(process.pid, signal.SIGKILL)
                await process.wait()
        reader.cancel()


if __name__ == "__main__":
    asyncio.run(main())
