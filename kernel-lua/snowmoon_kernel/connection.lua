-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local wire = require("snowmoon_kernel.wire")

local connection = {}
connection.channels = { "shell", "iopub", "stdin", "control", "hb" }

function connection.read(path)
    local file = assert(io.open(path, "rb"))
    local bytes = file:read("*a")
    file:close()
    local config = wire.decode(assert(bytes, "could not read connection file"))
    assert(type(config) == "table" and config.signature_scheme == "hmac-sha256", "expected hmac-sha256")
    assert(type(config.key) == "string" and #config.key <= 4096, "invalid signing key")
    assert(config.transport == "ipc" or config.transport == "tcp", "invalid transport")
    assert(type(config.ip) == "string" and config.ip ~= "", "invalid connection address")
    local separator = config.transport == "ipc" and "-" or ":"
    local endpoints = {}
    for _, channel in ipairs(connection.channels) do
        local port = tonumber(config[channel .. "_port"])
        assert(port and port >= 1 and port <= 65535 and port % 1 == 0, "invalid " .. channel .. " port")
        endpoints[channel] = ("%s://%s%s%d"):format(config.transport, config.ip, separator, port)
    end
    return config.key, endpoints
end

return connection
