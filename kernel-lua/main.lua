local path, helper, launcher, option, connection = unpack(arg)
assert(require("ffi").abi("gc64"), "Snowmoon requires LuaJIT with GC64")
local interruptible = os.getenv("SNOWMOON_INTERRUPTIBLE") == "1"
if option == "--kernelspec" and not connection then
    local json = require("dkjson")
    io.write(json.encode({
        argv = { launcher, "-f", "{connection_file}" },
        display_name = interruptible and "Snowmoon LuaJIT (Interruptible)" or "Snowmoon LuaJIT",
        language = "lua",
        interrupt_mode = "message",
        env = interruptible and { SNOWMOON_INTERRUPTIBLE = "1" } or nil,
    }, { indent = true }), "\n")
    return
end
assert(option == "-f" and connection and #arg == 5, "usage: snowmoon-kernel -f <connection.json> or --kernelspec")
-- LuaJIT count hooks require interpreter execution in tight loops.
if interruptible then jit.off() end
package.path = path .. "/?.lua;" .. package.path

local transport = require("snowmoon_kernel.transport")
local wire = require("snowmoon_kernel.wire")
local session = require("snowmoon_kernel.session")
local preview = assert(loadfile(path .. "/tensor_preview.lua"))()
local plot = require("snowmoon_kernel.plot")(helper)

local key, endpoints = require("snowmoon_kernel.connection").read(connection)

local context = transport.context()
local ok, problem = xpcall(function()
    local shell = context.socket("router", endpoints.shell)
    local control = context.socket("router", endpoints.control)
    local iopub = context.socket("pub", endpoints.iopub)
    context.socket("router", endpoints.stdin)
    context.start_heartbeat(endpoints.hb, helper)

    local parent, session_id = nil, wire.id()
    local function send(socket, identities, kind, content, reply_to)
        local header = { msg_id = wire.id(), session = session_id, username = "snowmoon",
            date = os.date("!%Y-%m-%dT%H:%M:%SZ"), msg_type = kind, version = "5.3" }
        wire.send(socket, key, identities, header, reply_to or parent, content)
    end
    local function publish(kind, content)
        send(iopub, { "kernel." .. session_id .. "." .. kind }, kind, content)
    end
    local control_socket = { control }
    local function busy_control()
        if not transport.poll(control_socket, 0) then return false end
        local request = wire.receive(control, key)
        if not request then return false end
        local kind = request.header.msg_type
        if kind == "interrupt_request" then
            send(control, request.identities, "interrupt_reply", { status = "ok" }, request.header)
            local target = request.content.snowmoon_execute_id
            return target == nil or target == parent.msg_id
        end
        local name = kind:match("^([%w_]+)_request$")
        if name then
            send(control, request.identities, name .. "_reply", {
                status = "error", ename = "KernelBusy", evalue = "A cell is executing", traceback = {},
            }, request.header)
        end
        return false
    end
    local state = session(publish, preview, plot, interruptible and busy_control or nil)
    local running = true
    local handlers = {
        kernel_info = function()
            return { status = "ok", protocol_version = "5.3", implementation = "snowmoon-luajit",
                implementation_version = "0.1", banner = jit.version, debugger = false, help_links = {},
                snowmoon_interruptible = interruptible,
                language_info = { name = "lua", version = _VERSION, mimetype = "text/x-lua", file_extension = ".lua" } }
        end,
        execute = state.execute,
        is_complete = state.is_complete,
        complete = function(content)
            local cursor = tonumber(content.cursor_pos) or 0
            return { status = "ok", matches = {}, cursor_start = cursor, cursor_end = cursor,
                metadata = wire.object() }
        end,
        inspect = function()
            return { status = "ok", found = false, data = wire.object(), metadata = wire.object() }
        end,
        comm_info = state.comm_info,
        shutdown = function(content)
            running = false
            return { status = "ok", restart = content.restart == true }
        end,
        interrupt = function()
            if interruptible then return { status = "ok" } end
            return { status = "error", ename = "NotImplemented", evalue = "Interrupts require a kernel restart",
                traceback = {} }
        end,
    }
    local sockets = { control, shell }
    while running do
        local socket = transport.poll(sockets, -1)
        local request = wire.receive(socket, key)
        if request then
            local name = request.header.msg_type:match("^([%w_]+)_request$")
            local handler = handlers[name]
            local kind = request.header.msg_type
            if handler or kind == "comm_open" or kind == "comm_msg" or kind == "comm_close" then
                parent = request.header
                publish("status", { execution_state = "busy" })
                if handler then
                    send(socket, request.identities, name .. "_reply", handler(request.content))
                else
                    state.comm(kind, request.content)
                end
                publish("status", { execution_state = "idle" })
            end
        end
    end
end, debug.traceback)
context.close()
if not ok then error(problem, 0) end
