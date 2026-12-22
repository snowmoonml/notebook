-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local ffi = require("ffi")
local json = require("dkjson")
local transport = require("snowmoon_kernel.transport")
local wire = {}

ffi.cdef[[
const void *EVP_sha256(void);
unsigned char *HMAC(const void *, const void *, int, const unsigned char *,
    size_t, unsigned char *, unsigned int *);
int CRYPTO_memcmp(const void *, const void *, size_t);
int RAND_bytes(unsigned char *, int);
int EVP_EncodeBlock(unsigned char *, const unsigned char *, int);
]]

local crypto = ffi.load(os.getenv("SNOWMOON_CRYPTO_LIB") or "crypto")
local delimiter = "<IDS|MSG>"
local object_type = { __jsontype = "object" }

function wire.base64(bytes, size)
    size = size or #bytes
    local encoded = ffi.new("unsigned char[?]", 4 * math.ceil(size / 3) + 1)
    local length = crypto.EVP_EncodeBlock(encoded, bytes, size)
    assert(length > 0, "could not encode base64")
    return ffi.string(encoded, length)
end

local function continuation(byte)
    return byte and byte >= 128 and byte <= 191
end

local function utf8_length(text, index)
    local first, second, third, fourth = text:byte(index, index + 3)
    if first < 194 or first > 244 or not continuation(second) then return 0 end
    if first < 224 then return 2 end
    if not continuation(third) or (first == 224 and second < 160) or (first == 237 and second > 159) then
        return 0
    end
    if first < 240 then return 3 end
    if not continuation(fourth) or (first == 240 and second < 144) or (first == 244 and second > 143) then
        return 0
    end
    return 4
end

local function encode(value)
    local text = json.encode(value)
    -- Lua strings can contain arbitrary bytes. JSON messages must be UTF-8.
    local parts, start, index = nil, 1, text:find("[\128-\255]")
    while index do
        local length = utf8_length(text, index)
        if length == 0 then
            parts = parts or {}
            parts[#parts + 1] = text:sub(start, index - 1)
            parts[#parts + 1] = "\239\191\189"
            start, length = index + 1, 1
        end
        index = text:find("[\128-\255]", index + length)
    end
    if not parts then return text end
    parts[#parts + 1] = text:sub(start)
    return table.concat(parts)
end

local function hex(bytes)
    return (bytes:gsub(".", function(byte) return ("%02x"):format(byte:byte()) end))
end

function wire.id()
    local bytes = ffi.new("unsigned char[16]")
    assert(crypto.RAND_bytes(bytes, 16) == 1, "could not generate a Jupyter message ID")
    return hex(ffi.string(bytes, 16))
end

function wire.object(value)
    return setmetatable(value or {}, object_type)
end

function wire.decode(bytes)
    local value, position, problem = json.decode(bytes, 1, json.null)
    assert(not problem and not bytes:find("%S", position), problem or "trailing JSON content")
    return value
end

local function signature(key, frames, first)
    if key == "" then return "" end
    local bytes = table.concat(frames, "", first, first + 3)
    local digest = ffi.new("unsigned char[32]")
    assert(crypto.HMAC(crypto.EVP_sha256(), key, #key, bytes, #bytes, digest, nil) ~= nil,
        "could not sign Jupyter message")
    return hex(ffi.string(digest, 32))
end

function wire.send(socket, key, identities, header, parent, content)
    local frames = {}
    for i, identity in ipairs(identities) do frames[i] = identity end
    local first = #frames + 3
    frames[first - 2] = delimiter
    frames[first], frames[first + 1] = encode(header), encode(parent)
    frames[first + 2], frames[first + 3] = "{}", encode(content)
    frames[first - 1] = signature(key, frames, first)
    transport.send(socket, frames)
end

function wire.receive(socket, key)
    local frames = transport.receive(socket)
    local identities, marker = {}, 1
    while frames[marker] and frames[marker] ~= delimiter do
        identities[marker] = frames[marker]
        marker = marker + 1
    end
    if #frames < marker + 5 then return nil end
    local actual = frames[marker + 1]
    local expected = signature(key, frames, marker + 2)
    if #expected ~= #actual or crypto.CRYPTO_memcmp(actual, expected, #actual) ~= 0 then return nil end
    local ok, header, parent, content = pcall(function()
        return wire.decode(frames[marker + 2]), wire.decode(frames[marker + 3]), wire.decode(frames[marker + 5])
    end)
    if not ok or type(header) ~= "table" or type(parent) ~= "table" or type(content) ~= "table"
        or type(header.msg_type) ~= "string" or type(header.msg_id) ~= "string" then
        return nil
    end
    return { identities = identities, header = header, parent = parent, content = content }
end

return wire
