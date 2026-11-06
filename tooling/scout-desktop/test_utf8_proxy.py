import asyncio
import json
import unittest
from unittest.mock import patch

import dbus

import utf8_proxy as m


class FakeField:
    def __init__(self, text="abc", caret=3, selections=(), support=True, accepted=True,
                 name=":fake", path="/field"):
        self.reference = (name, path)
        self.value = m.Snapshot(text, caret, selections)
        self.support = support
        self.accepted = accepted
        self.writes = 0
        self.caret_sets = 0
        self.has_focus = True

    def snapshot(self):
        return self.value

    def focused(self):
        return self.has_focus

    def supports_set_value(self):
        return self.support

    def set_value(self, value):
        self.writes += 1
        if self.accepted:
            self.value = m.Snapshot(value, len(value), ())
        return self.accepted

    def set_caret(self, offset):
        self.caret_sets += 1
        self.value = m.Snapshot(self.value.text, offset, ())
        return True


class FakeAccess:
    def __init__(self, field):
        self.field = field

    def find(self, pid):
        return self.field


class InputTests(unittest.IsolatedAsyncioTestCase):
    def make(self, field, changed_after_copy=False, failed_paste=False, alter_on_reject=False):
        self.calls = []
        self.copied = None
        self.window = {"window_id": 42, "pid": 123, "focused": True}

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            elif name == "press_key":
                if not failed_paste:
                    value, caret = m.insertion(field.value, self.copied)
                    field.value = m.Snapshot(value, caret, ())
                data = {"ok": not failed_paste}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            self.copied = text
            if changed_after_copy:
                self.window = {"window_id": 99, "pid": 999, "focused": True}

        return m.UnicodeInput(call, FakeAccess(field), copy)

    async def test_set_value_first_and_exact(self):
        f = FakeField(); engine = self.make(f)
        d = m.unpack(await engine.run({"window_id": 42, "text": "中A"}))
        self.assertTrue(d["verified"])
        self.assertEqual(d["method"], "set_value")
        self.assertEqual(f.value.text, "abc中A")
        self.assertIsNone(self.copied)
        self.assertEqual(f.writes, 1)
        self.assertFalse(any(c["name"] in ("get_app_state", "screenshot") for c in self.calls))

    async def test_replaces_selection_preserves_surrounding_text_and_caret(self):
        f = FakeField("aXXb", 3, ((1, 3),)); e = self.make(f)
        self.assertTrue(m.unpack(await e.run({"text": "中"}))["ok"])
        self.assertEqual(f.value, m.Snapshot("a中b", 2, ()))

    async def test_unsupported_uses_one_paste_no_tree_or_screenshot(self):
        f = FakeField(support=False); e = self.make(f)
        d = m.unpack(await e.run({"text": "中文 OpenAI 2026"}))
        self.assertEqual(d["method"], "clipboard")
        self.assertTrue(d["verified"])
        self.assertEqual(f.writes, 0)
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)
        self.assertFalse(any(c["name"] in ("get_app_state", "screenshot") for c in self.calls))

    async def test_clean_rejection_falls_back(self):
        f = FakeField(accepted=False); e = self.make(f)
        d = m.unpack(await e.run({"text": "中文"}))
        self.assertTrue(d["ok"])
        self.assertEqual(f.writes, 1)
        self.assertEqual(d["method"], "clipboard")

    async def test_partial_rejection_does_not_paste(self):
        f = FakeField()
        def partial(value):
            f.value = m.Snapshot("partial", 7, ())
            return False
        f.set_value = partial
        e = self.make(f)
        self.assertFalse(m.unpack(await e.run({"text": "中文"}))["ok"])
        self.assertIsNone(self.copied)

    async def test_user_takeover_stops_before_paste(self):
        f = FakeField(support=False); e = self.make(f, changed_after_copy=True)
        self.assertFalse(m.unpack(await e.run({"text": "中文"}))["ok"])
        self.assertEqual(f.value.text, "abc")
        self.assertFalse(any(c["name"] == "press_key" for c in self.calls))

    async def test_failed_paste_no_retry(self):
        e = self.make(FakeField(support=False), failed_paste=True)
        self.assertFalse(m.unpack(await e.run({"text": "中文"}))["ok"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)

    async def test_no_text_echo_in_compact_result(self):
        e = self.make(FakeField())
        r = await e.run({"text": "私密测试 OpenAI"})
        # structuredContent mirrors the upstream ActionOutput contract
        # (ok/implemented/action/message required); neither the text nor the
        # structured result may echo the private payload.
        self.assertNotIn("私密测试", json.dumps(r, ensure_ascii=False))
        self.assertIs(r["structuredContent"]["ok"], True)
        self.assertIs(r["structuredContent"]["implemented"], True)
        self.assertEqual(r["structuredContent"]["action"], "type_text")
        self.assertNotIn("私密测试", r["structuredContent"]["message"])

    async def test_size_nul_multiselection_and_terminal_rejected(self):
        for value in ("中\0文", "中" * 44000):
            e = self.make(FakeField())
            self.assertFalse(m.unpack(await e.run({"text": value}))["ok"])
            self.assertEqual(self.calls, [])
        e = self.make(FakeField(selections=((0, 1), (2, 3))))
        self.assertFalse(m.unpack(await e.run({"text": "中"}))["ok"])
        e = self.make(FakeField()); self.window["terminal"] = {"tty": "/dev/pts/0"}
        self.assertFalse(m.unpack(await e.run({"text": "中"}))["ok"])


class PasteField:
    """Fake field with a fixed snapshot/focus contract for readback tests."""

    def __init__(self, text="abc", caret=0, focused=True, snap_error=None,
                 fail_after_reads=None, name=":fake", path="/field"):
        self.reference = (name, path)
        self.value = m.Snapshot(text, caret, ())
        self.has_focus = focused
        self.snap_error = snap_error
        self.fail_after_reads = fail_after_reads
        self.snap_reads = 0
        self.caret_sets = 0

    def snapshot(self):
        self.snap_reads += 1
        if self.snap_error is not None and (
                self.fail_after_reads is None
                or self.snap_reads > self.fail_after_reads):
            raise self.snap_error
        return self.value

    def focused(self):
        return self.has_focus

    def supports_set_value(self):
        return False

    def set_value(self, value):
        raise AssertionError("clipboard path must not call set_value")

    def set_caret(self, offset):
        self.caret_sets += 1
        self.value = m.Snapshot(self.value.text, offset, ())
        return True


class DynAccess:
    """Access stub with switchable find behavior/fields for readback tests."""

    def __init__(self, field=None, raise_on_find=None, find_successes=None, sequence=None):
        self.field = field
        self.raise_on_find = raise_on_find
        self.find_successes = find_successes
        self.sequence = sequence
        self.find_calls = 0

    def find(self, pid):
        self.find_calls += 1
        if self.sequence is not None:
            item = self.sequence[min(self.find_calls - 1, len(self.sequence) - 1)]
            if isinstance(item, Exception):
                raise item
            return item
        if self.raise_on_find is not None and (
                self.find_successes is None
                or self.find_calls > self.find_successes):
            raise self.raise_on_find
        return self.field


class ReadbackTests(unittest.IsolatedAsyncioTestCase):
    def make(self, field_obj, access=None):
        self.calls = []
        self.window = {"window_id": 42, "pid": 123, "focused": True}

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            elif name == "press_key":
                data = {"ok": True}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            assert text

        return m.UnicodeInput(call, access or DynAccess(field_obj), copy)

    async def clipboard_run(self, engine, text="中文 OpenAI 2026"):
        return m.unpack(await engine.run({"window_id": 42, "text": text}))

    async def test_paste_readback_mismatch_reports_mismatch(self):
        e = self.make(PasteField(text="still mismatch"))
        d = await self.clipboard_run(e)
        self.assertFalse(d["ok"])
        self.assertEqual(d["last_error"]["stage"], "readback")
        self.assertIn("Text readback mismatch", d["message"])
        self.assertIn("do not retry automatically", d["message"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)

    async def test_paste_readback_dbus_error_reports_unavailable(self):
        class Err(dbus.DBusException):
            def get_dbus_name(self):
                return "org.freedesktop.DBus.Error.Timeout"

        e = self.make(PasteField(snap_error=Err(), fail_after_reads=3))
        d = await self.clipboard_run(e)
        self.assertFalse(d["ok"])
        # The adapter normalizes the underlying D-Bus failure into one
        # uncertain-outcome InputError; no internals leak to the caller.
        self.assertEqual(d["last_error"]["stage"], "readback")
        self.assertNotIn("error_class", d["last_error"])
        self.assertNotIn("dbus_name", d["last_error"])
        self.assertIn("Text readback unavailable", d["message"])

    async def test_focus_takeover_same_text_fails_and_pastes_once(self):
        # Codex P1 repro: paste lands on field A; focus then moves to field B
        # (a different AT-SPI reference) whose text equals the expectation.
        # Reading B back and comparing text alone must NOT report success.
        a = PasteField(text="abc", caret=3, name=":fake", path="/a1")
        b = PasteField(text="abc中", caret=4, name=":fake", path="/b2")
        self.calls = []
        self.window = {"window_id": 42, "pid": 123, "focused": True}
        self.copied = None

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            elif name == "press_key":
                value, caret = m.insertion(a.value, self.copied)
                a.value = m.Snapshot(value, caret, ())
                data = {"ok": True}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            self.copied = text

        e = m.UnicodeInput(call, DynAccess(sequence=[a, a, a, b]), copy)
        d = m.unpack(await e.run({"window_id": 42, "text": "中"}))
        self.assertFalse(d["ok"])
        self.assertIn("Focus changed during input", d["message"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)
        self.assertEqual(b.caret_sets, 0)

    async def test_focus_left_then_returned_fails(self):
        # Observing an unresolvable focus once already means the outcome is
        # uncertain; focus coming back to the original field afterwards must
        # not turn the result into a verified success.
        a = PasteField(text="abc", caret=3, name=":fake", path="/a1")
        self.calls = []
        self.window = {"window_id": 42, "pid": 123, "focused": True}
        self.copied = None

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            elif name == "press_key":
                value, caret = m.insertion(a.value, self.copied)
                a.value = m.Snapshot(value, caret, ())
                data = {"ok": True}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            self.copied = text

        access = DynAccess(sequence=[a, a, a,
                                     m.InputError("Expected one focused editable field; no input sent."),
                                     a])
        e = m.UnicodeInput(call, access, copy)
        d = m.unpack(await e.run({"window_id": 42, "text": "中"}))
        self.assertFalse(d["ok"])
        # Fail closed: an unconfirmable focus is an uncertain outcome, not a
        # recoverable readback, and no focus-return republishes success.
        self.assertIn("Text readback unavailable", d["message"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)
        self.assertEqual(access.find_calls, 4)

    async def test_unresolvable_focus_after_paste_reports_unavailable(self):
        base = PasteField(text="abc")
        e = self.make(base, access=DynAccess(sequence=[base, base, base,
                                                       m.InputError("Expected one focused editable field; no input sent.")]))
        d = await self.clipboard_run(e)
        self.assertFalse(d["ok"])
        self.assertIn("Text readback unavailable", d["message"])
        self.assertNotIn("no input sent", d["message"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 1)

    async def test_paste_readback_success_identity_preserved(self):
        a = PasteField(text="abc", caret=3, name=":fake", path="/a1")
        self.calls = []
        self.window = {"window_id": 42, "pid": 123, "focused": True}
        self.copied = None

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            elif name == "press_key":
                value, caret = m.insertion(a.value, self.copied)
                a.value = m.Snapshot(value, caret, ())
                data = {"ok": True}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            self.copied = text

        e = m.UnicodeInput(call, DynAccess(sequence=[a, a, a, a]), copy)
        d = m.unpack(await e.run({"window_id": 42, "text": "中"}))
        self.assertTrue(d["ok"])
        self.assertTrue(d["verified"])
        self.assertEqual(a.reference, (":fake", "/a1"))
        self.assertEqual(a.value.text, "abc中")

    async def test_set_value_takeover_skips_caret(self):
        # The caret restore in the direct-write path must not run after a
        # focus takeover was observed; it belongs to the original field only.
        a = FakeField(text="abc", support=True, accepted=True, name=":fake", path="/a1")
        b = FakeField(text="abc中", support=False, accepted=False, name=":fake", path="/b2")
        self.calls = []
        self.window = {"window_id": 42, "pid": 123, "focused": True}

        async def call(method, params):
            self.calls.append(params)
            name = params["name"]
            if name == "list_windows":
                data = {"windows": [self.window]}
            elif name == "focused_window":
                data = {"focused_window": self.window}
            else:
                raise AssertionError(name)
            return {"structuredContent": data}

        async def copy(text):
            raise AssertionError("direct-write path must not use the clipboard")

        e = m.UnicodeInput(call, DynAccess(sequence=[a, a, b]), copy)
        d = m.unpack(await e.run({"window_id": 42, "text": "中"}))
        self.assertFalse(d["ok"])
        self.assertIn("Focus changed during input", d["message"])
        self.assertEqual(sum(c["name"] == "press_key" for c in self.calls), 0)
        self.assertEqual(a.caret_sets, 0)
        self.assertEqual(b.caret_sets, 0)

    async def test_focus_change_during_readback_rejects_success_and_caret_restore(self):
        for takeover in ("window", "field"):
            with self.subTest(takeover=takeover):
                field = FakeField(text="abc", name=":fake", path="/original")
                other = FakeField(text="abc中", name=":fake", path="/other")
                access = FakeAccess(field)
                window = {"window_id": 42, "pid": 123, "focused": True}
                snapshot = field.snapshot

                def readback():
                    value = snapshot()
                    if field.writes:
                        field.has_focus = False
                        if takeover == "window":
                            window["window_id"] = 99
                        else:
                            access.field = other
                    return value

                field.snapshot = readback

                async def call(method, params):
                    if params["name"] == "list_windows":
                        data = {"windows": [dict(window)]}
                    elif params["name"] == "focused_window":
                        data = {"focused_window": dict(window)}
                    else:
                        raise AssertionError(params["name"])
                    return {"structuredContent": data}

                async def copy(text):
                    raise AssertionError("direct write must not paste")

                result = m.unpack(await m.UnicodeInput(call, access, copy).run({
                    "window_id": 42, "text": "中"}))
                self.assertFalse(result["ok"])
                self.assertNotIn("verified", result)
                self.assertEqual(field.writes, 1)
                self.assertEqual(field.caret_sets, 0)

    async def test_deadline_only_in_readback_path(self):
        e = self.make(PasteField(text="still mismatch"))
        d = await self.clipboard_run(e)
        self.assertLess(d["last_error"]["elapsed_ms"], 5000)

    async def test_last_error_payload_is_sanitized(self):
        class Err(dbus.DBusException):
            def get_dbus_name(self):
                return "org.freedesktop.DBus.Error.Timeout"

        e = self.make(PasteField(snap_error=Err(), fail_after_reads=3))
        d = await self.clipboard_run(e, text="中文私料 OpenAI")
        self.assertLessEqual(set(d["last_error"].keys()),
                             {"stage", "elapsed_ms", "error_class", "dbus_name"})
        self.assertNotIn("中文私料", json.dumps(d, ensure_ascii=False))
        self.assertNotIn("structuredContent", json.dumps(d, ensure_ascii=False))

    async def test_resolution_failure_reports_unavailable(self):
        base = PasteField(text="abc")
        e = self.make(base, access=DynAccess(
            field=base,
            raise_on_find=m.InputError("Expected one focused editable field; no input sent."),
            find_successes=3))
        d = await self.clipboard_run(e)
        self.assertFalse(d["ok"])
        # Unresolvable focus never reaches a readback loop; the result must
        # report readback unavailability, never the find-time wording.
        self.assertIn("Text readback unavailable", d["message"])
        self.assertNotIn("no input sent", d["message"])


class ProxyContractTests(unittest.IsolatedAsyncioTestCase):
    async def test_upstream_wait_ceiling_covers_portal_authorization(self):
        # The upstream RemoteDesktop Start waits up to ~120s for the user to
        # confirm the portal dialog. The proxy call ceiling must exceed that,
        # otherwise the adapter cancels a request whose paste still lands.
        self.assertGreaterEqual(m.UPSTREAM_CALL_TIMEOUT_SEC, 150)

    async def test_call_timeout_honors_constant_and_cancel_hygiene(self):
        original = m.UPSTREAM_CALL_TIMEOUT_SEC
        m.UPSTREAM_CALL_TIMEOUT_SEC = 0.05
        try:
            p = m.Proxy(None)
            sent = []

            async def send(message):
                sent.append(message)

            p.send = send
            with self.assertRaises(asyncio.TimeoutError):
                await p.call("tools/call", {"name": "x"})
            actions = [x.get("method") for x in sent]
            self.assertIn("notifications/cancelled", actions)
        finally:
            m.UPSTREAM_CALL_TIMEOUT_SEC = original

    async def test_call_waits_within_ceiling(self):
        original = m.UPSTREAM_CALL_TIMEOUT_SEC
        m.UPSTREAM_CALL_TIMEOUT_SEC = 150
        try:
            p = m.Proxy(None)

            async def send(message):
                await asyncio.sleep(0.02)
                future = p.pending.get(message.get("id"))
                if future is not None and not future.done():
                    future.set_result({"result": {"ok": True}})

            p.send = send
            data = await p.call("tools/call", {"name": "x"})
            self.assertEqual(data.get("ok"), True)
        finally:
            m.UPSTREAM_CALL_TIMEOUT_SEC = original


class RoutingTests(unittest.IsolatedAsyncioTestCase):
    async def test_initialize_instructions_persist_without_losing_upstream_metadata(self):
        p = m.Proxy(None); results = []
        upstream = {"protocolVersion": "2024-11-05", "serverInfo": {"name": "upstream"},
                    "capabilities": {"tools": {}}, "instructions": "Upstream instructions"}
        async def call(method, params): return dict(upstream)
        async def emit(message): results.append(message)
        p.call, p.emit = call, emit
        await p.dispatch({"id": 1, "method": "initialize", "params": {}})
        result = results[0]["result"]
        self.assertTrue(result["instructions"].startswith(m.INSTRUCTIONS))
        self.assertTrue(result["instructions"].endswith(upstream["instructions"]))
        self.assertLessEqual(len(m.INSTRUCTIONS), 512)
        for key in ("protocolVersion", "serverInfo", "capabilities"):
            self.assertEqual(result[key], upstream[key])

    async def test_ascii_and_other_tools_forward_unmodified(self):
        p = m.Proxy(None); sent = []
        async def send(message): sent.append(message)
        p.send = send
        messages = [
            {"id": 1, "method": "tools/call", "params": {"name": "type_text", "arguments": {
                "text": "https://openai.com", "window_id": 42}}},
            {"id": 2, "method": "tools/call", "params": {"name": "activate_window", "arguments": {"window_id": 42}}},
            {"id": 3, "method": "tools/call", "params": {"name": "press_key", "arguments": {"key": "ctrl+l"}}},
            {"method": "notifications/initialized"},
        ]
        for x in messages: await p.dispatch(x)
        self.assertEqual(sent, messages)

    async def test_tools_schema_and_other_descriptions_preserved(self):
        p = m.Proxy(None); results = []
        schema = {"type": "object", "properties": {"text": {"type": "string"}}}
        async def call(method, params):
            return {"tools": [{"name": "type_text", "inputSchema": schema, "description": "old"},
                              {"name": "click", "description": "unchanged"}]}
        async def emit(message): results.append(message)
        p.call, p.emit = call, emit
        await p.dispatch({"id": 1, "method": "tools/list"})
        tools = results[0]["result"]["tools"]
        self.assertEqual(tools[0]["inputSchema"], schema)
        self.assertEqual(tools[0]["description"], m.DESCRIPTION)
        self.assertEqual(tools[1]["description"], "unchanged")

    async def test_cancel_queued_unicode_before_mutation(self):
        p = m.Proxy(None); results = []
        async def emit(message): results.append(message)
        p.emit = emit
        await p.input.lock.acquire()
        task = asyncio.create_task(p.handle({"id": 1, "method": "tools/call", "params": {
            "name": "type_text", "arguments": {"text": "中文"}}}))
        await asyncio.sleep(0)
        await p.dispatch({"method": "notifications/cancelled", "params": {"requestId": 1}})
        await task
        p.input.lock.release()
        self.assertEqual(results[0]["error"]["code"], -32800)
        self.assertEqual(p.requests, {})


if __name__ == "__main__":
    unittest.main()
