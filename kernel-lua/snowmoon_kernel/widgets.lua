local wire = require("snowmoon_kernel.wire")

local function finite(value)
    return type(value) == "number" and value == value and math.abs(value) < math.huge
end

return function(emit)
    local by_label, by_id, count = {}, {}, 0
    local function set(widget, value)
        assert(finite(value), "slider value must be finite")
        local bounded = math.max(widget.min, math.min(widget.max, value))
        local steps = (widget.max - widget.min) / widget.step
        local index = math.min(math.floor(steps + 1e-10), math.floor((bounded - widget.min) / widget.step + 0.5))
        widget.value = math.min(widget.max, widget.min + index * widget.step)
    end
    local function send(widget)
        emit("comm_msg", { comm_id = widget.id, data = { value = widget.value } })
    end
    local function slider(label, low, high, step, initial)
        assert(type(label) == "string" and #label > 0 and #label <= 120 and finite(low) and finite(high)
            and finite(step) and finite(initial) and step > 0 and high > low and step <= high - low
            and (high - low) / step <= 1e7, "invalid slider label, range, step, or value")
        local widget = by_label[label]
        if not widget then
            assert(count < 64, "slider limit reached")
            widget = { id = wire.id(), value = initial }
            by_label[label], by_id[widget.id], count = widget, widget, count + 1
        end
        widget.min, widget.max, widget.step = low, high, step
        set(widget, widget.value)
        emit("comm_open", { comm_id = widget.id, target_name = "snowmoon.slider",
            data = { label = label, min = low, max = high, step = step, value = widget.value } })
        return {
            get = function() return widget.value end,
            set = function(_, value)
                set(widget, value)
                send(widget)
            end,
        }
    end
    local function handle(kind, content)
        local widget = by_id[content.comm_id]
        if kind == "comm_msg" and widget then
            if type(content.data) == "table" and finite(content.data.value) then set(widget, content.data.value) end
            send(widget)
        elseif kind == "comm_close" and widget then
            for label, candidate in pairs(by_label) do
                if candidate == widget then
                    by_label[label] = nil
                    break
                end
            end
            by_id[widget.id], count = nil, count - 1
        elseif kind == "comm_open" and type(content.comm_id) == "string" then
            emit("comm_close", { comm_id = content.comm_id, data = wire.object() })
        end
    end
    local function info(request)
        local target = "snowmoon.slider"
        local comms = wire.object()
        if request.target_name == nil or request.target_name == target then
            for id in pairs(by_id) do comms[id] = { target_name = target } end
        end
        return { status = "ok", comms = comms }
    end
    return slider, handle, info
end
