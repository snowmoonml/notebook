-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local ffi = require("ffi")
local transport = {}

ffi.cdef[[
typedef union { unsigned char bytes[64]; void *align; } snowmoon_zmq_msg;
typedef struct { void *socket; int fd; short events, revents; } snowmoon_zmq_pollitem;
void *zmq_ctx_new(void);
int zmq_ctx_shutdown(void *);
int zmq_ctx_term(void *);
void *zmq_socket(void *, int);
int zmq_close(void *);
int zmq_bind(void *, const char *);
int zmq_connect(void *, const char *);
int zmq_setsockopt(void *, int, const void *, size_t);
int zmq_getsockopt(void *, int, void *, size_t *);
int zmq_send(void *, const void *, size_t, int);
int zmq_msg_init(snowmoon_zmq_msg *);
int zmq_msg_recv(snowmoon_zmq_msg *, void *, int);
int zmq_msg_more(const snowmoon_zmq_msg *);
void *zmq_msg_data(snowmoon_zmq_msg *);
int zmq_msg_close(snowmoon_zmq_msg *);
int zmq_poll(snowmoon_zmq_pollitem *, int, long);
int zmq_errno(void);
const char *zmq_strerror(int);
void *snowmoon_heartbeat_start(void *, const char *);
void snowmoon_heartbeat_join(void *);
]]

local zmq = ffi.load(os.getenv("SNOWMOON_ZMQ_LIB") or "zmq")
local types = { pub = 1, req = 3, dealer = 5, router = 6, sub = 2 }
local max_frame = ffi.new("int64_t[1]", 8 * 1024 * 1024)
local linger, subscribe, max_message_size, last_endpoint = 17, 6, 22, 32

local function check(ok, operation, errno)
    if not ok then
        error(operation .. ": " .. ffi.string(zmq.zmq_strerror(errno or zmq.zmq_errno())), 2)
    end
end

function transport.context()
    local pointer = zmq.zmq_ctx_new()
    check(pointer ~= nil, "ZeroMQ context")
    local context, sockets, heartbeat = {}, {}, nil
    function context.socket(kind, endpoint, connect)
        local socket = zmq.zmq_socket(pointer, assert(types[kind]))
        check(socket ~= nil, "ZeroMQ socket")
        sockets[#sockets + 1] = socket
        local zero = ffi.new("int[1]")
        check(zmq.zmq_setsockopt(socket, linger, zero, ffi.sizeof(zero)) == 0, "ZeroMQ linger")
        check(zmq.zmq_setsockopt(socket, max_message_size, max_frame, ffi.sizeof(max_frame)) == 0,
            "ZeroMQ maximum message size")
        if kind == "sub" then
            check(zmq.zmq_setsockopt(socket, subscribe, "", 0) == 0, "ZeroMQ subscribe")
        end
        local action = connect and zmq.zmq_connect or zmq.zmq_bind
        check(action(socket, endpoint) == 0, "ZeroMQ endpoint")
        return socket
    end
    function context.start_heartbeat(endpoint, library)
        local helper = ffi.load(library)
        local worker = helper.snowmoon_heartbeat_start(pointer, endpoint)
        assert(worker ~= nil, "could not start Jupyter heartbeat")
        heartbeat = function() helper.snowmoon_heartbeat_join(worker) end
    end
    function context.close()
        zmq.zmq_ctx_shutdown(pointer)
        if heartbeat then heartbeat() end
        for _, socket in ipairs(sockets) do zmq.zmq_close(socket) end
        zmq.zmq_ctx_term(pointer)
    end
    return context
end

function transport.send(socket, frames)
    for index, frame in ipairs(frames) do
        check(zmq.zmq_send(socket, frame, #frame, index < #frames and 2 or 0) >= 0, "ZeroMQ send")
    end
end

function transport.endpoint(socket)
    local endpoint = ffi.new("char[256]")
    local size = ffi.new("size_t[1]", ffi.sizeof(endpoint))
    check(zmq.zmq_getsockopt(socket, last_endpoint, endpoint, size) == 0, "ZeroMQ last endpoint")
    return ffi.string(endpoint)
end

function transport.receive(socket)
    local frames, message = {}, ffi.new("snowmoon_zmq_msg[1]")
    check(zmq.zmq_msg_init(message) == 0, "ZeroMQ message")
    local more, overflow
    repeat
        local length = zmq.zmq_msg_recv(message, socket, 0)
        if length < 0 then
            local errno = zmq.zmq_errno()
            zmq.zmq_msg_close(message)
            check(false, "ZeroMQ receive", errno)
        end
        if #frames < 16 then
            frames[#frames + 1] = ffi.string(zmq.zmq_msg_data(message), length)
        else
            overflow = true
        end
        more = zmq.zmq_msg_more(message) ~= 0
    until not more
    zmq.zmq_msg_close(message)
    return not overflow and frames or {}
end

function transport.poll(sockets, timeout)
    local items = ffi.new("snowmoon_zmq_pollitem[?]", #sockets)
    for i, socket in ipairs(sockets) do
        items[i - 1].socket, items[i - 1].events = socket, 1
    end
    check(zmq.zmq_poll(items, #sockets, timeout) >= 0, "ZeroMQ poll")
    for i, socket in ipairs(sockets) do
        if items[i - 1].revents ~= 0 then return socket end
    end
end

return transport
