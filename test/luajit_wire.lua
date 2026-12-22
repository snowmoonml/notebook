-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

package.path = "kernel-lua/?.lua;" .. package.path
local transport = require("snowmoon_kernel.transport")
local wire = require("snowmoon_kernel.wire")

local key, endpoints = require("snowmoon_kernel.connection").read(arg[1])
local context = transport.context()
local function fixture(name)
    local file = assert(io.open("test/cells/" .. name .. ".lua", "rb"))
    local code = assert(file:read("*a"))
    file:close()
    return code
end

local function test()
    local file = assert(io.open(arg[2], "rb"))
    local spec = wire.decode(assert(file:read("*a")))
    file:close()
    assert(spec.language == "lua" and spec.argv[1] == arg[3]
        and spec.argv[2] == "-f" and spec.argv[3] == "{connection_file}")
    local interruptible = os.getenv("SNOWMOON_INTERRUPTIBLE") == "1"
    assert((spec.env and spec.env.SNOWMOON_INTERRUPTIBLE == "1" or false) == interruptible)
    local shell = context.socket("dealer", endpoints.shell, true)
    local control = context.socket("dealer", endpoints.control, true)
    local heartbeat = context.socket("req", endpoints.hb, true)
    local function message(socket, kind, content)
        local header = { msg_id = wire.id(), msg_type = kind, session = "test", version = "5.3" }
        wire.send(socket, key, {}, header, {}, wire.object(content))
        return header.msg_id
    end
    local function send(socket, name, content) return message(socket, name .. "_request", content) end
    local function receive(socket)
        assert(transport.poll({ socket }, 2000), "timed out waiting for Jupyter reply")
        return assert(wire.receive(socket, key), "invalid signed reply")
    end
    local function reply(socket, id, name)
        local message = receive(socket)
        assert(message.parent.msg_id == id and message.header.msg_type == name .. "_reply", "wrong reply")
        return message.content
    end

    transport.send(heartbeat, { "ready" })
    assert(transport.poll({ heartbeat }, 2000) and transport.receive(heartbeat)[1] == "ready")
    local id = send(shell, "kernel_info", {})
    local info = reply(shell, id, "kernel_info")
    assert(info.implementation == "snowmoon-luajit" and info.snowmoon_interruptible == interruptible)

    -- Connect after the first shell reply to exercise a late IOPub subscription.
    local pub = context.socket("sub", endpoints.iopub, true)
    local output = { pub }
    local function await_iopub()
        for _ = 1, 8 do
            local probe = send(shell, "kernel_info", {})
            reply(shell, probe, "kernel_info")
            for _ = 1, 4 do
                if not transport.poll(output, 150) then break end
                local message = assert(wire.receive(pub, key), "invalid signed IOPub event")
                if message.parent.msg_id == probe and message.header.msg_type == "status"
                    and message.content.execution_state == "idle" then return end
            end
        end
        error("timed out waiting for IOPub readiness")
    end
    await_iopub()

    local function event(id, kind)
        for _ = 1, 64 do
            local message = receive(pub)
            if message.parent.msg_id == id and message.header.msg_type == kind then return message.content end
        end
        error("missing event " .. kind)
    end

    id = send(shell, "execute", { code = "x = 5; print('ready')" })
    assert(reply(shell, id, "execute").execution_count == 1)
    assert(event(id, "stream").text == "ready\n")
    id = send(shell, "execute", { code = "x * 10" })
    assert(reply(shell, id, "execute").execution_count == 2)
    assert(event(id, "execute_result").data["text/plain"] == "50")
    id = send(shell, "execute", { code = "return (jit.status())" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "execute_result").data["text/plain"] == tostring(not interruptible))
    id = send(shell, "execute", { code = table.concat({
        [[local function inner() error("fixture error\nextra detail") end]],
        "local function outer() inner() end", "outer()",
    }, "\n") })
    local failure = reply(shell, id, "execute")
    local diagnostic = event(id, "error")
    assert(failure.ename == "LuaError" and failure.evalue == "cell 4:1: fixture error\nextra detail")
    assert(diagnostic.evalue == failure.evalue and diagnostic.traceback[1] == failure.evalue
        and diagnostic.traceback[2] == "stack traceback:")
    local stack = table.concat(diagnostic.traceback, "\n", 2)
    assert(stack:find("in function 'inner'", 1, true) and stack:find("in function 'outer'", 1, true))
    for code, status in pairs({ ["function f()"] = "incomplete", ["x *"] = "incomplete",
        ["x * 10"] = "complete", ["local ="] = "invalid" }) do
        id = send(shell, "is_complete", { code = code })
        assert(reply(shell, id, "is_complete").status == status, code)
    end
    local function contains(list, expected)
        for _, value in ipairs(list) do if value == expected then return true end end
        return false
    end
    id = send(shell, "complete", { code = "x", cursor_pos = 1 })
    local completion = reply(shell, id, "complete")
    assert(completion.status == "ok" and completion.cursor_start == 0 and completion.cursor_end == 1
        and contains(completion.matches, "x"))
    id = send(shell, "complete", { code = "ret", cursor_pos = 3 })
    assert(contains(reply(shell, id, "complete").matches, "return"))
    id = send(shell, "complete", { code = "snowmoon.sl", cursor_pos = 11 })
    local widget_completion = reply(shell, id, "complete")
    assert(widget_completion.cursor_start == 9 and widget_completion.cursor_end == 11
        and contains(widget_completion.matches, "slider"))
    id = send(shell, "inspect", { code = "x", cursor_pos = 1 })
    local inspection = reply(shell, id, "inspect")
    assert(inspection.status == "ok" and inspection.found == true
        and inspection.data["text/plain"] == "number: 5")
    id = send(shell, "inspect", { code = "missing_identifier", cursor_pos = 5 })
    local missing_inspection = reply(shell, id, "inspect")
    assert(missing_inspection.status == "ok" and missing_inspection.found == false
        and next(missing_inspection.data) == nil)
    id = send(shell, "execute", { code = "return 'first', nil, {}, false, 50" })
    assert(reply(shell, id, "execute").status == "ok")
    for _, expected in ipairs({ "first", "false", "50" }) do
        assert(event(id, "execute_result").data["text/plain"] == expected)
    end
    id = send(shell, "execute", { code = [[print("café"); return "🐸" .. string.char(255)]] })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "stream").text == "café\n")
    assert(event(id, "execute_result").data["text/plain"] == "🐸�")

    id = send(shell, "execute", { code = "io.write('out'); io.stderr:write('err')" })
    assert(reply(shell, id, "execute").status == "ok")
    local out, err = event(id, "stream"), event(id, "stream")
    assert(out.name == "stdout" and out.text == "out" and err.name == "stderr" and err.text == "err")
    id = send(shell, "execute", { code = fixture("setup") })
    assert(reply(shell, id, "execute").status == "ok")
    id = send(shell, "execute", { code = fixture("streams") })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "stream").text == "value\t42\n")
    assert(event(id, "stream").text == "written\n")
    assert(event(id, "stream").text == "diagnostic\n")
    id = send(shell, "execute", { code = "local =" })
    local syntax = reply(shell, id, "execute")
    local syntax_diagnostic = event(id, "error")
    assert(syntax.ename == "SyntaxError" and syntax.evalue == syntax_diagnostic.evalue
        and #syntax_diagnostic.traceback == 1 and syntax_diagnostic.traceback[1] == syntax.evalue)

    id = send(shell, "execute", { code = fixture("display") })
    local plotted = reply(shell, id, "execute")
    assert(plotted.status == "ok", plotted.evalue)
    assert(event(id, "display_data").data["application/json"].values[1] == 3)
    assert(event(id, "display_data").data["image/png"]:sub(1, 7) == "iVBORw0")
    for i = 1, 3 do
        local plot = event(id, "display_data").data
        assert(plot["image/png"]:sub(1, 7) == "iVBORw0")
        if i == 1 then
            local line = plot["application/vnd.snowmoon.lineplot+json"]
            assert(line.title == "Training loss" and #line.values == 3 and line.values[2] == 2.5)
            assert(plot["text/plain"] == "Training loss (3 points)")
        end
    end
    assert(event(id, "display_data").data["text/plain"] == "plain output")
    assert(event(id, "display_data").data["text/markdown"] == "**bold** output")
    local svg = event(id, "display_data").data
    assert(svg["image/svg+xml"]:find("<svg", 1, true))
    assert(event(id, "display_data").data["text/html"]:find("<table>", 1, true))
    local table_output = event(id, "display_data").data
    local table_json = table_output["application/vnd.snowmoon.table+json"]
    assert(table_json.columns[1] == "name" and table_json.rows[2][1] == "accuracy"
        and table_json.rows[2][2] == 0.97 and table_output["text/plain"] == "Metrics")
    id = send(shell, "execute", { code = [[
        local path = 'wire-test.wav'
        local file = assert(io.open(path, 'wb'))
        assert(file:write('RIFF\40\0\0\0WAVEfmt \16\0\0\0\1\0\1\0\128\62\0\0\0\125\0\0\2\0\16\0data\4\0\0\0\0\0\0\0'))
        assert(file:close())
        snowmoon.audio(path, 'Test WAV')
        assert(os.remove(path))
    ]] })
    assert(reply(shell, id, "execute").status == "ok")
    local audio = event(id, "display_data").data
    assert(audio["audio/wav"] == "UklGRigAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQQAAAAAAAAA"
        and audio["text/plain"] == "Test WAV")
    for _, code in ipairs({ [[snowmoon.display('application/json', '{')]],
        [[snowmoon.display('application/x-unsupported', 'payload')]], [[snowmoon.display('image/png', 42)]] }) do
        id = send(shell, "execute", { code = code })
        assert(reply(shell, id, "execute").ename == "LuaError")
    end
    id = send(shell, "execute", { code = fixture("display"), silent = true })
    assert(reply(shell, id, "execute").status == "ok")
    while true do
        local event_message = receive(pub)
        if event_message.parent.msg_id == id then
            assert(event_message.header.msg_type == "status", "silent cell emitted output")
            if event_message.content.execution_state == "idle" then break end
        end
    end
    id = send(shell, "execute", { code = "gain = snowmoon.slider('Gain', 0, 10, 1, 3); assert(gain:get() == 3)" })
    assert(reply(shell, id, "execute").status == "ok")
    local slider = event(id, "comm_open")
    assert(slider.target_name == "snowmoon.slider" and slider.data.value == 3)
    id = send(shell, "comm_info", { target_name = "snowmoon.slider" })
    assert(reply(shell, id, "comm_info").comms[slider.comm_id].target_name == "snowmoon.slider")
    id = send(shell, "comm_info", { target_name = "other" })
    assert(next(reply(shell, id, "comm_info").comms) == nil)
    id = message(shell, "comm_msg", { comm_id = slider.comm_id, data = { value = 7 } })
    assert(event(id, "comm_msg").data.value == 7)
    id = send(shell, "execute", { code = "assert(gain:get() == 7); gain:set(12)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_msg").data.value == 10)
    id = send(shell, "execute", { code = "assert(snowmoon.slider('Gain', 0, 10, 1, 3):get() == 10)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_open").comm_id == slider.comm_id)
    id = send(shell, "execute", { code = "snowmoon.slider('Bad', 10, 0, 1, 3)" })
    assert(reply(shell, id, "execute").ename == "LuaError")

    id = send(shell, "execute", { code = "autocast = snowmoon.toggle('Autocast', true); assert(autocast:get() == true)" })
    assert(reply(shell, id, "execute").status == "ok")
    local toggle = event(id, "comm_open")
    assert(toggle.target_name == "snowmoon.toggle" and toggle.data.value == true)
    id = send(shell, "comm_info", { target_name = "snowmoon.toggle" })
    assert(reply(shell, id, "comm_info").comms[toggle.comm_id].target_name == "snowmoon.toggle")
    id = message(shell, "comm_msg", { comm_id = toggle.comm_id, data = { value = false } })
    assert(event(id, "comm_msg").data.value == false)
    id = send(shell, "execute", { code = "assert(autocast:get() == false); autocast:set(true)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_msg").data.value == true)
    id = send(shell, "execute", { code = "assert(snowmoon.toggle('Autocast', false):get() == true)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_open").comm_id == toggle.comm_id)
    id = send(shell, "execute", { code = "snowmoon.toggle('Bad', 1)" })
    assert(reply(shell, id, "execute").ename == "LuaError")

    id = send(shell, "execute", { code = [[
        choice = snowmoon.select('Optimizer', { 'SGD', 'AdamW' }, 'AdamW')
        assert(choice:get() == 'AdamW' and choice:index() == 2)
    ]] })
    assert(reply(shell, id, "execute").status == "ok")
    local select = event(id, "comm_open")
    assert(select.target_name == "snowmoon.select" and select.data.options[2] == "AdamW"
        and select.data.value == "AdamW")
    id = send(shell, "comm_info", { target_name = "snowmoon.select" })
    assert(reply(shell, id, "comm_info").comms[select.comm_id].target_name == "snowmoon.select")
    id = message(shell, "comm_msg", { comm_id = select.comm_id, data = { value = "SGD" } })
    assert(event(id, "comm_msg").data.value == "SGD")
    id = send(shell, "execute", { code = "assert(choice:get() == 'SGD'); choice:set(2)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_msg").data.value == "AdamW")
    id = send(shell, "execute", { code = "snowmoon.select('Bad', { 'A', 'A' })" })
    assert(reply(shell, id, "execute").ename == "LuaError")

    id = send(shell, "execute", { code = "epochs = snowmoon.number('Epochs', 1, 100, 1, 10); assert(epochs:get() == 10)" })
    assert(reply(shell, id, "execute").status == "ok")
    local number = event(id, "comm_open")
    assert(number.target_name == "snowmoon.number" and number.data.min == 1 and number.data.max == 100
        and number.data.step == 1 and number.data.value == 10)
    id = send(shell, "comm_info", { target_name = "snowmoon.number" })
    assert(reply(shell, id, "comm_info").comms[number.comm_id].target_name == "snowmoon.number")
    id = message(shell, "comm_msg", { comm_id = number.comm_id, data = { value = 12.4 } })
    assert(event(id, "comm_msg").data.value == 12)
    id = send(shell, "execute", { code = "assert(epochs:get() == 12); epochs:set(250)" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_msg").data.value == 100)
    id = send(shell, "execute", { code = "snowmoon.number('Bad', 0, 1, 0, 0)" })
    assert(reply(shell, id, "execute").ename == "LuaError")

    id = send(shell, "execute", { code = "note = snowmoon.text('Note', 'hello'); assert(note:get() == 'hello')" })
    assert(reply(shell, id, "execute").status == "ok")
    local text_widget = event(id, "comm_open")
    assert(text_widget.target_name == "snowmoon.text" and text_widget.data.value == "hello")
    id = send(shell, "comm_info", { target_name = "snowmoon.text" })
    assert(reply(shell, id, "comm_info").comms[text_widget.comm_id].target_name == "snowmoon.text")
    id = message(shell, "comm_msg", { comm_id = text_widget.comm_id, data = { value = "world" } })
    assert(event(id, "comm_msg").data.value == "world")
    id = send(shell, "execute", { code = "assert(note:get() == 'world'); note:set('done')" })
    assert(reply(shell, id, "execute").status == "ok")
    assert(event(id, "comm_msg").data.value == "done")
    id = send(shell, "execute", { code = "snowmoon.text('Bad Text', 42)" })
    assert(reply(shell, id, "execute").ename == "LuaError")

    if os.getenv("SNOWMOON_TEST_ML") then
        id = send(shell, "execute", { code = fixture("tensor") })
        local setup = reply(shell, id, "execute")
        assert(setup.status == "ok", setup.evalue)
        id = send(shell, "execute", { code = "matrix:cast('bfloat16'):transpose(1, 2)" })
        assert(reply(shell, id, "execute").status == "ok")
        local data = event(id, "execute_result").data
        local preview = data["application/vnd.snowmoon.tensor+json"]
        assert(preview.label:find("bfloat16", 1, true) and preview.rows[3][2] == "6")
        assert(data["text/plain"]:find("3\t6", 1, true) and data["text/html"]:find("<td>6</td>", 1, true))
        assert(preview.dtype == "bfloat16" and preview.device == "cpu" and preview.shape[1] == 3 and preview.shape[2] == 2)
        id = send(shell, "execute", { code = "flag, labels, large, double_value, half_value" })
        assert(reply(shell, id, "execute").status == "ok")
        local bool_data = event(id, "execute_result").data
        local bool_preview = bool_data["application/vnd.snowmoon.tensor+json"]
        assert(bool_preview.dtype == "bool" and bool_preview.rows[1][1] == "true"
            and bool_preview.rows[1][2] == "false" and bool_data["text/plain"]:find("true\tfalse", 1, true))
        local label_preview = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(label_preview.dtype == "int32" and label_preview.rows[1][1] == "2" and label_preview.rows[1][3] == "3")
        local large_preview = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(large_preview.dtype == "int64" and large_preview.rows[1][1] == "9223372036854775807"
            and large_preview.rows[1][2] == "-9223372036854775808")
        local double_preview = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(double_preview.dtype == "float64" and double_preview.rows[1][1] == "1.25"
            and double_preview.rows[1][2] == "-2.5")
        local half_preview = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(half_preview.dtype == "float16" and half_preview.rows[1][1] == "1.5"
            and half_preview.rows[1][2] == "-0.5")
        id = send(shell, "execute", { code = "sm.tensor({1, 2, 3, 4, 5, 6}, {2, 3}):transpose(1, 2)" })
        assert(reply(shell, id, "execute").status == "ok")
        local strided = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(strided.rows[1][1] == "1" and strided.rows[1][2] == "4" and strided.rows[3][2] == "6")
        id = send(shell, "execute", { code = "sm.arange(1, 5001):reshape({100, 50})" })
        assert(reply(shell, id, "execute").status == "ok")
        local wide = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(wide.omitted == 4952 and wide.rows[1][1] == "1" and wide.rows[6][8] == "258")
        id = send(shell, "complete", { code = "sm.nn.Li", cursor_pos = 8 })
        local module_completion = reply(shell, id, "complete")
        assert(module_completion.cursor_start == 6 and module_completion.cursor_end == 8
            and contains(module_completion.matches, "Linear"))
        id = send(shell, "execute", { code = "sm.tensor({1, 2}):requires_grad_()" })
        assert(reply(shell, id, "execute").status == "ok")
        local grad_preview = event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"]
        assert(grad_preview.requires_grad == true and grad_preview.label:find("requires_grad", 1, true))
        id = send(shell, "execute", { code = "print(sm.tensor({1, 2}, nil, {dtype = 'int64'}))" })
        assert(reply(shell, id, "execute").status == "ok")
        local printed = event(id, "stream").text
        assert(printed:find("Tensor [2] · int64 · cpu", 1, true) and printed:find("\n1\t2\n", 1, true))
        id = send(shell, "execute", { code = "return { answer = 42, values = { 1, 2, 3 } }" })
        assert(reply(shell, id, "execute").status == "ok")
        local table_preview = event(id, "execute_result").data
        assert(table_preview["application/json"].answer == 42 and table_preview["application/json"].values[3] == 3
            and table_preview["text/plain"]:find("\"answer\"", 1, true))
        id = send(shell, "execute", { code = "sm.tensor({3}, {}):expand({10, 10}), sm.tensor({}, {0, 3})" })
        assert(reply(shell, id, "execute").status == "ok")
        assert(event(id, "execute_result").data["application/vnd.snowmoon.tensor+json"].omitted == 52)
        assert(event(id, "execute_result").data["text/plain"]:find("Empty tensor", 1, true))
        id = send(shell, "execute", { code = [[
            weight = sm.tensor({ 0 }):requires_grad_()
            optimizer = sm.optim.SGD({ weight }, { lr = 0.25 })
            losses = {}
        ]] })
        assert(reply(shell, id, "execute").status == "ok")
        id = send(shell, "execute", { code = [[
            for _ = 1, 4 do
                optimizer:zero_grad()
                local delta = weight - 3
                local loss = (delta * delta):sum()
                losses[#losses + 1] = loss:get()
                loss:backward()
                optimizer:step()
            end
            snowmoon.plot(losses, "Training loss")
            return weight:get(1)
        ]] })
        local trained = reply(shell, id, "execute")
        assert(trained.status == "ok", trained.evalue)
        local loss = event(id, "display_data").data["application/vnd.snowmoon.lineplot+json"].values
        assert(#loss == 4 and loss[1] == 9 and loss[4] == 0.140625)
        assert(event(id, "execute_result").data["text/plain"] == "2.8125")
    end

    id = send(shell, "execute", { code = "local start = os.clock(); while os.clock() - start < 0.75 do end" })
    event(id, "execute_input")
    transport.send(heartbeat, { "busy" })
    assert(transport.poll({ heartbeat }, 500) and transport.receive(heartbeat)[1] == "busy")
    assert(reply(shell, id, "execute").status == "ok")

    if interruptible then
        local previous = id
        id = send(shell, "execute", { code = "x = 42; assert(not jit.status()); while true do end" })
        event(id, "execute_input")
        local stale_id = send(control, "interrupt", { snowmoon_execute_id = previous })
        assert(reply(control, stale_id, "interrupt").status == "ok")
        assert(not transport.poll({ shell }, 50), "late interrupt stopped a different cell")
        local interrupt_id = send(control, "interrupt", {})
        assert(reply(control, interrupt_id, "interrupt").status == "ok")
        assert(reply(shell, id, "execute").ename == "KeyboardInterrupt")
        assert(event(id, "error").ename == "KeyboardInterrupt")
        assert(event(id, "status").execution_state == "idle")
        id = send(shell, "execute", { code = "x" })
        assert(reply(shell, id, "execute").status == "ok")
        assert(event(id, "execute_result").data["text/plain"] == "42")
    end

    id = send(control, "shutdown", { restart = false })
    assert(reply(control, id, "shutdown").status == "ok")
end

local ok, problem = xpcall(test, debug.traceback)
context.close()
assert(ok, problem)
print("PASS LuaJIT Jupyter wire, persistent execution, streams, errors, display, widgets, tensors, busy heartbeat, and shutdown")
