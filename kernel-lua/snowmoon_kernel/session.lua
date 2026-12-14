local wire = require("snowmoon_kernel.wire")
local widgets = require("snowmoon_kernel.widgets")
local traceback, sethook, gethook = debug.traceback, debug.sethook, debug.gethook

local function tensor_bundle(tensor)
    local entities = { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;" }
    local function escape(text) return (text:gsub("[&<>]", entities)) end
    local plain = { tensor.label }
    local html = { "<table><caption>", escape(tensor.label), "</caption><tbody>" }
    for _, row in ipairs(tensor.rows) do
        plain[#plain + 1] = table.concat(row, "\t")
        html[#html + 1] = "<tr>"
        for _, value in ipairs(row) do html[#html + 1] = "<td>" .. escape(value) .. "</td>" end
        html[#html + 1] = "</tr>"
    end
    html[#html + 1] = "</tbody></table>"
    local notice
    if tensor.omitted > 0 then notice = ("%.0f values omitted"):format(tensor.omitted)
    elseif #tensor.rows == 0 then notice = "Empty tensor" end
    if notice then
        plain[#plain + 1], html[#html + 1] = notice, "<p>" .. notice .. "</p>"
    end
    return { ["text/plain"] = table.concat(plain, "\n"), ["text/html"] = table.concat(html),
        ["application/vnd.snowmoon.tensor+json"] = tensor }
end

local function compile(code, name)
    local expression, expression_error = loadstring("return " .. code, name)
    if expression then return expression end
    local chunk, problem = loadstring(code, name)
    return chunk, problem, expression_error
end

local function pack(...)
    return { n = select("#", ...), ... }
end

local function failure(name, message, stack)
    local text = tostring(message)
    local lines = { text }
    if stack then
        for line in stack:gmatch("[^\n]+") do lines[#lines + 1] = line end
    end
    return { status = "error", ename = name, evalue = text, traceback = lines }
end

return function(publish, preview, plot, poll_interrupt)
    local count, silent = 0, false
    local session = {}
    local function emit(kind, data)
        if not silent then publish(kind, data) end
    end

    _G.print = function(...)
        local parts = {}
        for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
        emit("stream", { name = "stdout", text = table.concat(parts, "\t") .. "\n" })
    end
    local function stream(name)
        local output = {}
        function output:write(...)
            local parts = {}
            for i = 1, select("#", ...) do
                local value = select(i, ...)
                assert(type(value) == "number" or type(value) == "string", "stream write expects strings or numbers")
                parts[i] = tostring(value)
            end
            emit("stream", { name = name, text = table.concat(parts) })
            return self
        end
        function output:flush() return true end
        return output
    end
    local write, flush, output = io.write, io.flush, io.output
    local default_output = output()
    local stdout, stderr = stream("stdout"), stream("stderr")
    io.stdout, io.stderr = stdout, stderr
    io.write = function(...)
        if output() == default_output then return stdout:write(...) end
        return write(...)
    end
    io.flush = function()
        if output() == default_output then return stdout:flush() end
        return flush()
    end
    io.read = function() error("interactive stdin is unavailable", 2) end
    local slider
    slider, session.comm, session.comm_info = widgets(emit)
    _G.snowmoon = { display = function(mime, value)
        assert(mime == "application/json" or mime == "image/png" or mime == "image/jpeg",
            "unsupported display MIME type")
        assert(type(value) == "string", "display payload must be a string")
        local data = mime == "application/json" and wire.decode(value) or value
        emit("display_data", { data = { [mime] = data }, metadata = wire.object() })
    end }
    _G.snowmoon.slider = slider
    _G.snowmoon.plot = function(values, title)
        emit("display_data", { data = plot(values, title), metadata = wire.object() })
    end
    _G.snowmoon.audio = function(path, title)
        assert(type(path) == "string" and (title == nil or (type(title) == "string" and #title <= 200)),
            "expected a WAV path and an optional title")
        local file = assert(io.open(path, "rb"))
        local bytes = file:read(1024 * 1024 + 1)
        file:close()
        assert(bytes and #bytes <= 1024 * 1024, "audio output requires a nonempty WAV of at most 1 MiB")
        assert(bytes:sub(1, 4) == "RIFF" and bytes:sub(9, 12) == "WAVE", "expected a RIFF/WAVE file")
        emit("display_data", { data = { ["audio/wav"] = wire.base64(bytes), ["text/plain"] = title or "WAV audio" },
            metadata = wire.object() })
    end

    function session.execute(request)
        if type(request.code) ~= "string" then return failure("InvalidRequest", "expected Lua code") end
        silent = request.silent == true
        if not silent and request.store_history ~= false then count = count + 1 end
        if not silent then publish("execute_input", { code = request.code, execution_count = count }) end
        local chunk, problem = compile(request.code, "=cell " .. count)
        local result
        if not chunk then
            result = failure("SyntaxError", problem)
        else
            local interrupted = false
            local hook, mask, interval, stack
            if poll_interrupt then hook, mask, interval = gethook() end
            local ok, message = xpcall(function()
                if poll_interrupt then
                    sethook(function()
                        interrupted = interrupted or poll_interrupt()
                        if interrupted then error("Cell interrupted", 0) end
                    end, "", 4096)
                end
                local values = pack(chunk())
                if poll_interrupt then sethook() end
                if interrupted or silent then return end
                for index = 1, values.n do
                    local value = values[index]
                    local kind = type(value)
                    local data
                    if kind == "string" or kind == "number" or kind == "boolean" then
                        data = { ["text/plain"] = tostring(value) }
                    elseif kind == "table" then
                        local tensor = preview(value)
                        if tensor then data = tensor_bundle(tensor) end
                    end
                    if data then
                        publish("execute_result", { data = data, metadata = wire.object(), execution_count = count })
                    end
                end
            end, function(err)
                if poll_interrupt then sethook() end
                stack = traceback("", 2)
                return tostring(err)
            end)
            if poll_interrupt then sethook(hook, mask, interval) end
            if interrupted then
                result = failure("KeyboardInterrupt", "Cell interrupted")
            else
                result = ok and { status = "ok", payload = {}, user_expressions = wire.object() }
                    or failure("LuaError", message, stack)
            end
        end
        result.execution_count = count
        if result.status == "error" then emit("error", result) end
        silent = false
        return result
    end

    function session.is_complete(request)
        if type(request.code) ~= "string" then return { status = "invalid" } end
        local chunk, problem, expression_error = compile(request.code, "=cell")
        if chunk then return { status = "complete" } end
        if problem:find("<eof>", 1, true) or expression_error:find("<eof>", 1, true) then
            return { status = "incomplete", indent = "" }
        end
        return { status = "invalid" }
    end

    return session
end
