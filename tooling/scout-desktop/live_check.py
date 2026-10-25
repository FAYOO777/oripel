"""Run only with the FFF Start AI draft focused; restores draft and selection."""
import asyncio
import json
import os
import signal

import utf8_proxy as m


async def main():
    process = await asyncio.create_subprocess_exec(
        "/home/scout/.local/bin/computer-use-linux", "mcp",
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        limit=16 * 1024 * 1024, start_new_session=True)
    proxy = m.Proxy(process)
    reader = asyncio.create_task(proxy.read_upstream())
    emitted = []
    async def emit(message):
        emitted.append(message)
    proxy.emit = emit
    async def receive(identifier):
        deadline = asyncio.get_running_loop().time() + 40
        while asyncio.get_running_loop().time() < deadline:
            for index, message in enumerate(emitted):
                if message.get("id") == identifier:
                    return emitted.pop(index)
            await asyncio.sleep(0.01)
        raise TimeoutError("MCP test client response deadline")
    report = {}
    original = None
    touched = False
    try:
        await proxy.call("initialize", {"protocolVersion": "2024-11-05", "capabilities": {},
            "clientInfo": {"name": "scout-utf8-live-check", "version": "1"}})
        await proxy.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        raw_tools = await proxy.call("tools/list", {})
        await proxy.handle({"jsonrpc": "2.0", "id": "tools", "method": "tools/list", "params": {}})
        adapted_tools = (await receive("tools"))["result"]
        original_description = next(t["description"] for t in raw_tools["tools"] if t["name"] == "type_text")
        adapted_description = next(t["description"] for t in adapted_tools["tools"] if t["name"] == "type_text")
        report["tool_description_utf8_bytes"] = {
            "upstream": len(original_description.encode()), "adapter": len(adapted_description.encode())}
        report["tool_schemas_unchanged"] = all(
            a["inputSchema"] == b["inputSchema"] for a, b in zip(raw_tools["tools"], adapted_tools["tools"]))
        window = m.unpack(await proxy.call("tools/call", {"name": "focused_window", "arguments": {}}))["focused_window"]
        if window["app_id"] != "google-chrome.desktop":
            raise RuntimeError("Expected Chrome in foreground")
        field = proxy.input.access.find(window["pid"])
        name = str(field.call(m.PROPERTIES, "Get", m.ACCESSIBLE, "Name"))
        if name != "管理请求":
            raise RuntimeError("Expected focused AI draft")
        original = field.snapshot()
        report["set_value_supported"] = field.supports_set_value()
        await proxy.input.unchanged(window, field, original)
        selected = m.unpack(await proxy.call("tools/call", {"name": "press_key", "arguments": {"key": "ctrl+a"}}))
        if not selected.get("ok"):
            raise RuntimeError("Select all failed")
        touched = True
        text = "中文输入测试 OpenAI 2026：创建网站，不执行。"
        await proxy.handle({"jsonrpc": "2.0", "id": "mixed", "method": "tools/call", "params": {
            "name": "type_text", "arguments": {"window_id": window["window_id"], "text": text}}})
        response = await receive("mixed")
        result = response["result"]
        summary = m.unpack(result)
        if not summary.get("ok") or field.snapshot().text != text:
            raise RuntimeError("Mixed input/readback failed: " + json.dumps(summary))
        report["mixed_input"] = summary
        report["mixed_response_result_utf8_bytes"] = len(json.dumps(
            result, ensure_ascii=False, separators=(",", ":")).encode())
        report["mixed_response_text_utf8_bytes"] = len(result["content"][0]["text"].encode())
        report["mixed_internal_counts"] = dict(proxy.input.metrics)
        report["mixed_response_images"] = sum(c["type"] == "image" for c in result["content"])
        report["mixed_full_tree_reads"] = proxy.input.metrics.get("get_app_state", 0)
        # Real ASCII regression through the proxy: unchanged upstream response shape.
        ascii_text = " ASCII-ok"
        await proxy.handle({"jsonrpc": "2.0", "id": "ascii", "method": "tools/call", "params": {
            "name": "type_text", "arguments": {"window_id": window["window_id"], "text": ascii_text}}})
        ascii_result = (await receive("ascii"))["result"]
        if not m.unpack(ascii_result).get("ok") or field.snapshot().text != text + ascii_text:
            raise RuntimeError("ASCII passthrough failed")
        report["ascii_passthrough_verified"] = True
        report["ascii_response_result_utf8_bytes"] = len(json.dumps(
            ascii_result, ensure_ascii=False, separators=(",", ":")).encode())
        # Existing window control stays upstream and focuses the same window.
        focus = m.unpack(await proxy.call("tools/call", {"name": "activate_window", "arguments": {
            "window_id": window["window_id"]}}))
        report["window_focus_verified"] = bool(focus.get("ok") and focus.get("focus", {}).get("exact_window_focused"))
    finally:
        if touched and original is not None:
            # Never restore over a manual takeover or unexpected external edit.
            current = m.unpack(await proxy.call("tools/call", {"name": "focused_window", "arguments": {}})).get("focused_window")
            actual = field.snapshot()
            if current and current["window_id"] == window["window_id"] and field.focused() and actual.text in (
                text, text + " ASCII-ok"):
                await proxy.call("tools/call", {"name": "press_key", "arguments": {"key": "ctrl+a"}})
                if original.text:
                    restored = m.unpack(await proxy.input.run({"window_id": window["window_id"], "text": original.text}))
                else:
                    restored = m.unpack(await proxy.call("tools/call", {"name": "press_key", "arguments": {"key": "backspace"}}))
                if restored.get("ok"):
                    field.set_caret(original.caret)
                    for index, (start, end) in enumerate(original.selections):
                        field.call(m.TEXT, "AddSelection", start, end)
                report["draft_restored"] = field.snapshot() == original
            else:
                report["draft_restored"] = False
                report["restore_reason"] = "Focus or content changed; did not overwrite manual input"
        print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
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
