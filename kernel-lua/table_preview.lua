-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local json = require("dkjson")

local max_depth, max_entries, max_string = 4, 80, 200

local function shorten(text)
    return #text > max_string and (text:sub(1, max_string) .. "…") or text
end

local function primitive(value)
    local kind = type(value)
    if kind == "string" then return shorten(value) end
    if kind == "number" then
        if value ~= value then return "nan" end
        if value == math.huge then return "inf" end
        if value == -math.huge then return "-inf" end
        return value
    end
    if kind == "boolean" then return value end
    if kind == "nil" then return nil end
    if kind == "cdata" then return (tostring(value):gsub("LL$", "")) end
    return "<" .. kind .. ">"
end

local function dense_array(value)
    local count, maximum = 0, 0
    for key in pairs(value) do
        if type(key) ~= "number" or key < 1 or key % 1 ~= 0 then return nil end
        count, maximum = count + 1, math.max(maximum, key)
    end
    return count == maximum and maximum or nil
end

return function(value)
    if type(value) ~= "table" or getmetatable(value) ~= nil then return nil end
    if next(value) == nil then return nil end

    local seen, budget = {}, max_entries
    local function convert(current, depth)
        if type(current) ~= "table" then return primitive(current) end
        if getmetatable(current) ~= nil then return "<" .. tostring(getmetatable(current)) .. ">" end
        if seen[current] then return "<cycle>" end
        if depth > max_depth then return "…" end
        seen[current] = true

        local array_size = dense_array(current)
        local result = {}
        if array_size then
            local limit = math.min(array_size, budget)
            for index = 1, limit do
                result[index] = convert(current[index], depth + 1)
            end
            budget = budget - limit
            if limit < array_size then result[#result + 1] = "…" end
        else
            local keys = {}
            for key in pairs(current) do keys[#keys + 1] = key end
            table.sort(keys, function(left, right)
                local left_type, right_type = type(left), type(right)
                if left_type ~= right_type then return left_type < right_type end
                if left_type == "number" or left_type == "string" then return left < right end
                return tostring(left) < tostring(right)
            end)
            for _, key in ipairs(keys) do
                if budget <= 0 then
                    result["…"] = "truncated"
                    break
                end
                budget = budget - 1
                result[tostring(key)] = convert(current[key], depth + 1)
            end
        end
        seen[current] = nil
        return result
    end

    local data = convert(value, 0)
    return {
        ["application/json"] = data,
        ["text/plain"] = json.encode(data, { indent = true }),
    }
end
