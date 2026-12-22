-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

package.path = "kernel-lua/?.lua;" .. package.path
local transport = require("snowmoon_kernel.transport")
local connection = require("snowmoon_kernel.connection")
local json = require("dkjson")

local mode, ipc_path = unpack(arg)
assert(mode == "ipc" or mode == "tcp", "expected ipc or tcp")
local config = { transport = mode, ip = mode == "tcp" and "127.0.0.1" or ipc_path,
    key = "local-test-key", signature_scheme = "hmac-sha256" }
local context = transport.context()
for index, channel in ipairs(connection.channels) do
    local port = index
    if mode == "tcp" then
        local socket = context.socket("router", "tcp://127.0.0.1:*")
        port = assert(tonumber(transport.endpoint(socket):match(":(%d+)$")))
    end
    config[channel .. "_port"] = port
end
context.close()
io.write(json.encode(config))
