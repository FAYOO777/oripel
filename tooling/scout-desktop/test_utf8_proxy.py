import asyncio
import json
import unittest
from unittest.mock import patch

import utf8_proxy as m


class FakeField:
    reference = (":fake", "/field")

    def __init__(self, text="abc", caret=3, selections=(), support=True, accepted=True):
        self.value = m.Snapshot(text, caret, selections)
        self.support = support
        self.accepted = accepted
        self.writes = 0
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
        self.assertNotIn("私密测试", json.dumps(r, ensure_ascii=False))
        self.assertNotIn("structuredContent", r)

    async def test_size_nul_multiselection_and_terminal_rejected(self):
        for value in ("中\0文", "中" * 44000):
            e = self.make(FakeField())
            self.assertFalse(m.unpack(await e.run({"text": value}))["ok"])
            self.assertEqual(self.calls, [])
        e = self.make(FakeField(selections=((0, 1), (2, 3))))
        self.assertFalse(m.unpack(await e.run({"text": "中"}))["ok"])
        e = self.make(FakeField()); self.window["terminal"] = {"tty": "/dev/pts/0"}
        self.assertFalse(m.unpack(await e.run({"text": "中"}))["ok"])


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
