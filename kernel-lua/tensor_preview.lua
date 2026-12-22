-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local concat, format = table.concat, string.format
local min, ceil = math.min, math.ceil

local max_rows, max_columns = 6, 8
local bulk_read_limit = 4096

local function format_value(dtype_name, value)
    if dtype_name == "bool" then
        return (value == true or value == 1) and "true" or "false"
    end
    if dtype_name == "int64" then
        if type(value) == "number" then return format("%.0f", value) end
        return (tostring(value):gsub("LL$", ""))
    end
    if dtype_name == "int32" then
        if type(value) == "number" then return format("%d", value) end
        return tostring(value)
    end
    if type(value) == "number" then
        return format(dtype_name == "float64" and "%.9g" or "%.6g", value)
    end
    return tostring(value)
end

local function coordinates(flat_index, shape)
    local coords, flat = {}, flat_index - 1
    for axis = #shape, 1, -1 do
        local extent = shape[axis]
        local position = flat % extent
        coords[axis] = position + 1
        flat = (flat - position) / extent
    end
    return coords
end

local function shape_text(shape)
    if #shape == 0 then return "scalar" end
    local extents = {}
    for axis = 1, min(#shape, 8) do
        extents[axis] = format("%.0f", shape[axis])
    end
    if #shape > 8 then extents[#extents + 1] = "…" end
    return "[" .. concat(extents, " × ") .. "]"
end

return function(value)
    local tensor = package.loaded["snowmoon.core.tensor"]
    if not tensor then return nil end
    local state = tensor.state(value)
    if not state then return nil end

    local rank, buffer = #state.shape, state.buffer
    local requires_grad = false
    local ok, enabled = pcall(function() return value:requires_grad() end)
    if ok then requires_grad = enabled == true end
    local label = "Tensor " .. shape_text(state.shape) .. " · " .. buffer.dtype .. " · " .. buffer.device
    if requires_grad then label = label .. " · requires_grad" end

    local preview = {
        label = label,
        shape = {},
        dtype = buffer.dtype,
        device = buffer.device,
        requires_grad = requires_grad,
        rows = {},
        omitted = 0,
    }
    for axis = 1, rank do preview.shape[axis] = state.shape[axis] end

    if buffer.symbolic then
        preview.symbolic = true
        return preview
    end
    if state.count == 0 then
        return preview
    end

    local shape = state.shape
    local samples = {}
    if rank == 0 then
        samples[1] = { row = 1, column = 1, flat = 1, coords = {} }
    elseif rank == 1 then
        local columns = min(shape[1], max_columns)
        for column = 1, columns do
            samples[#samples + 1] = { row = 1, column = column, flat = column, coords = { column } }
        end
    elseif rank == 2 then
        local rows, columns = min(shape[1], max_rows), min(shape[2], max_columns)
        for row = 1, rows do
            for column = 1, columns do
                local flat = (row - 1) * shape[2] + column
                samples[#samples + 1] = { row = row, column = column, flat = flat, coords = { row, column } }
            end
        end
    else
        local columns = min(state.count, max_columns)
        local rows = min(ceil(state.count / columns), 3)
        for row = 1, rows do
            for column = 1, min(columns, state.count - (row - 1) * columns) do
                local flat = (row - 1) * columns + column
                samples[#samples + 1] = { row = row, column = column, flat = flat,
                    coords = coordinates(flat, shape) }
            end
        end
    end

    local flat_values
    if state.count <= bulk_read_limit and type(value.to_table) == "function" then
        local read, values = pcall(value.to_table, value, { flat = true })
        if read then flat_values = values end
    end

    local function read(sample)
        if flat_values then return flat_values[sample.flat] end
        if rank == 0 then return value:get() end
        return value:get(unpack(sample.coords))
    end

    local rows = {}
    for _, sample in ipairs(samples) do
        rows[sample.row] = rows[sample.row] or {}
        rows[sample.row][sample.column] = format_value(buffer.dtype, read(sample))
    end
    preview.rows, preview.omitted = rows, state.count - #samples
    return preview
end
