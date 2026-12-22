-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local wire = require("snowmoon_kernel.wire")

local function finite(value)
    return type(value) == "number" and value == value and math.abs(value) < math.huge
end

local function valid_label(label)
    return type(label) == "string" and #label > 0 and #label <= 120
end

local targets = {
    slider = "snowmoon.slider",
    toggle = "snowmoon.toggle",
    select = "snowmoon.select",
    number = "snowmoon.number",
    text = "snowmoon.text",
}

return function(emit)
    local by_label, by_id, count = {}, {}, 0

    local function send(widget)
        emit("comm_msg", { comm_id = widget.id, data = { value = widget.value } })
    end

    local function set_number(widget, value)
        assert(finite(value), widget.kind .. " value must be finite")
        local bounded = math.max(widget.min, math.min(widget.max, value))
        local steps = (widget.max - widget.min) / widget.step
        local index = math.min(math.floor(steps + 1e-10), math.floor((bounded - widget.min) / widget.step + 0.5))
        widget.value = math.min(widget.max, widget.min + index * widget.step)
    end

    local function set_select(widget, value)
        if type(value) == "number" and value >= 1 and value <= #widget.options and value % 1 == 0 then
            widget.value = widget.options[value]
            return
        end
        assert(type(value) == "string", "select value must be an option or index")
        for _, option in ipairs(widget.options) do
            if option == value then
                widget.value = value
                return
            end
        end
        error("select value is not an option: " .. value, 2)
    end

    local function set_value(widget, value)
        if widget.kind == "slider" or widget.kind == "number" then
            set_number(widget, value)
        elseif widget.kind == "toggle" then
            assert(type(value) == "boolean", "toggle value must be a boolean")
            widget.value = value
        elseif widget.kind == "select" then
            set_select(widget, value)
        elseif widget.kind == "text" then
            assert(type(value) == "string" and #value <= 500, "text value must be a string up to 500 characters")
            widget.value = value
        end
    end

    local function lookup(kind, label)
        assert(valid_label(label), "invalid " .. kind .. " label")
        local key = kind .. "\0" .. label
        local widget = by_label[key]
        if widget then return widget end
        assert(count < 64, "widget limit reached")
        widget = { id = wire.id(), kind = kind, target = targets[kind], label = label }
        by_label[key], by_id[widget.id], count = widget, widget, count + 1
        return widget
    end

    local function open(widget, data)
        data.label, data.value = widget.label, widget.value
        emit("comm_open", { comm_id = widget.id, target_name = widget.target, data = data })
    end

    local function handle_for(widget)
        local handle = {}
        function handle:get() return widget.value end
        function handle:set(value)
            set_value(widget, value)
            send(widget)
            return self
        end
        if widget.kind == "select" then
            function handle:index()
                for index, option in ipairs(widget.options) do
                    if option == widget.value then return index end
                end
            end
        end
        return handle
    end

    local function numeric(kind, label, low, high, step, initial)
        assert(valid_label(label) and finite(low) and finite(high) and finite(step) and finite(initial)
            and step > 0 and high > low and step <= high - low and (high - low) / step <= 1e7,
            "invalid " .. kind .. " label, range, step, or value")
        local widget = lookup(kind, label)
        widget.min, widget.max, widget.step = low, high, step
        if widget.kind ~= kind or widget.value == nil then widget.value = initial end
        set_number(widget, widget.value)
        open(widget, { min = low, max = high, step = step })
        return handle_for(widget)
    end

    local function slider(label, low, high, step, initial)
        return numeric("slider", label, low, high, step, initial)
    end

    local function number(label, low, high, step, initial)
        return numeric("number", label, low, high, step, initial)
    end

    local function toggle(label, initial)
        assert(valid_label(label) and (initial == nil or type(initial) == "boolean"),
            "invalid toggle label or value")
        local widget = lookup("toggle", label)
        if widget.value == nil then widget.value = initial == true end
        open(widget, {})
        return handle_for(widget)
    end

    local function select(label, options, initial)
        assert(valid_label(label) and type(options) == "table" and #options >= 1 and #options <= 64,
            "invalid select label or options")
        local copied, seen = {}, {}
        for index = 1, #options do
            local option = options[index]
            assert(type(option) == "string" and #option > 0 and #option <= 120 and not seen[option],
                "select options must be unique nonempty strings")
            copied[index], seen[option] = option, true
        end
        for key in pairs(options) do
            assert(type(key) == "number" and key >= 1 and key <= #options and key % 1 == 0,
                "select options must be an array")
        end
        local preferred = initial
        if preferred == nil then preferred = copied[1] end
        if type(preferred) == "number" then
            assert(preferred >= 1 and preferred <= #copied and preferred % 1 == 0,
                "select initial index is out of range")
            preferred = copied[preferred]
        end
        assert(type(preferred) == "string" and seen[preferred], "select initial value is not an option")
        local widget = lookup("select", label)
        widget.options = copied
        if widget.value == nil or not seen[widget.value] then widget.value = preferred end
        open(widget, { options = copied })
        return handle_for(widget)
    end

    local function text(label, initial)
        assert(valid_label(label) and (initial == nil or (type(initial) == "string" and #initial <= 500)),
            "invalid text label or value")
        local widget = lookup("text", label)
        if widget.value == nil then widget.value = initial or "" end
        open(widget, {})
        return handle_for(widget)
    end

    local function handle(kind, content)
        local widget = by_id[content.comm_id]
        if kind == "comm_msg" and widget then
            if type(content.data) == "table" and content.data.value ~= nil then
                pcall(set_value, widget, content.data.value)
            end
            send(widget)
        elseif kind == "comm_close" and widget then
            for key, candidate in pairs(by_label) do
                if candidate == widget then
                    by_label[key] = nil
                    break
                end
            end
            by_id[widget.id], count = nil, count - 1
        elseif kind == "comm_open" and type(content.comm_id) == "string" then
            emit("comm_close", { comm_id = content.comm_id, data = wire.object() })
        end
    end

    local function info(request)
        local comms = wire.object()
        for id, widget in pairs(by_id) do
            if request.target_name == nil or request.target_name == widget.target then
                comms[id] = { target_name = widget.target }
            end
        end
        return { status = "ok", comms = comms }
    end

    return { slider = slider, toggle = toggle, select = select, number = number, text = text,
        handle = handle, info = info }
end
