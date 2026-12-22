-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local wire = require("snowmoon_kernel.wire")

local keywords = {
    "and", "break", "do", "else", "elseif", "end", "false", "for", "function", "goto", "if", "in",
    "local", "nil", "not", "or", "repeat", "return", "then", "true", "until", "while",
}

local function bounded_cursor(code, cursor)
    if type(cursor) ~= "number" then return #code end
    return math.max(0, math.min(#code, math.floor(cursor)))
end

local function identifier_character(char)
    return char ~= "" and char:match("[%w_%.:]") ~= nil
end

local function token_at(code, cursor)
    local start = cursor
    while start > 0 and identifier_character(code:sub(start, start)) do start = start - 1 end
    return start + 1, code:sub(start + 1, cursor)
end

local function resolve(path)
    local current
    for segment in path:gmatch("[^%.:]+") do
        if current == nil then
            current = rawget(_G, segment)
            if current == nil then current = package.loaded[segment] end
        elseif type(current) == "table" then
            local ok, value = pcall(function() return current[segment] end)
            if not ok then return nil end
            current = value
        else
            return nil
        end
    end
    return current
end

return function()
    local completion = {}

    function completion.complete(content)
        local code = type(content.code) == "string" and content.code or ""
        local cursor = bounded_cursor(code, content.cursor_pos)
        local token_start, token = token_at(code, cursor)
        local last_dot = token:match("^.*()%.") or 0
        local last_colon = token:match("^.*():") or 0
        local split = math.max(last_dot, last_colon)
        local path = split > 0 and token:sub(1, split - 1) or nil
        local prefix = split > 0 and token:sub(split + 1) or token
        local start = cursor - #prefix
        local matches, seen = {}, {}

        local function add(name)
            if type(name) == "string" and name ~= "" and not seen[name]
                and name:sub(1, #prefix) == prefix then
                seen[name] = true
                matches[#matches + 1] = name
            end
        end

        if path then
            local source = resolve(path)
            if type(source) == "table" then
                for key in pairs(source) do add(key) end
            end
        else
            for _, keyword in ipairs(keywords) do add(keyword) end
            for key in pairs(_G) do add(key) end
            for name in pairs(package.loaded) do
                if type(name) == "string" and not name:find("%.") then add(name) end
            end
        end
        table.sort(matches)
        return { status = "ok", matches = matches, cursor_start = start, cursor_end = cursor,
            metadata = wire.object() }
    end

    function completion.inspect(content)
        local code = type(content.code) == "string" and content.code or ""
        local cursor = bounded_cursor(code, content.cursor_pos)
        local _, token = token_at(code, cursor)
        token = token:gsub("[%.:]+$", "")
        if token == "" then
            return { status = "ok", found = false, data = wire.object(), metadata = wire.object() }
        end
        local value = resolve(token)
        if value == nil then
            return { status = "ok", found = false, data = wire.object(), metadata = wire.object() }
        end
        local text
        local kind = type(value)
        if kind == "function" then
            local info = debug.getinfo(value, "S")
            text = ("function defined in %s:%s"):format(info and info.short_src or "?", info and info.linedefined or 0)
        elseif kind == "table" then
            local count = 0
            for _ in pairs(value) do count = count + 1 end
            text = ("table with %d fields"):format(count)
        else
            text = kind .. ": " .. tostring(value)
        end
        return { status = "ok", found = true, data = { ["text/plain"] = text }, metadata = wire.object() }
    end

    return completion
end
