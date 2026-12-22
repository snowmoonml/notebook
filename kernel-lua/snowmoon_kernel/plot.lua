-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

local ffi = require("ffi")
local wire = require("snowmoon_kernel.wire")

ffi.cdef[[
unsigned char *snowmoon_line_plot(const double *, size_t, int *);
void snowmoon_free_plot(unsigned char *);
]]

return function(helper)
    local native = ffi.load(helper)
    return function(values, title)
        assert(type(values) == "table" and #values >= 2 and #values <= 10000, "expected 2 to 10000 plot values")
        assert(title == nil or (type(title) == "string" and #title <= 200), "invalid plot title")
        local count = #values
        local data = ffi.new("double[?]", count)
        local size = ffi.new("int[1]")
        for index in pairs(values) do
            assert(type(index) == "number" and index >= 1 and index <= count and index % 1 == 0,
                "expected a dense array of plot values")
        end
        for index = 1, count do
            local value = values[index]
            assert(type(value) == "number" and value == value and math.abs(value) < math.huge,
                "expected finite plot values")
            data[index - 1] = value
        end
        local png = native.snowmoon_line_plot(data, count, size)
        assert(png ~= nil, "could not render plot")
        ffi.gc(png, native.snowmoon_free_plot)
        assert(size[0] > 0, "could not render plot")
        local encoded = wire.base64(png, size[0])
        native.snowmoon_free_plot(ffi.gc(png, nil))
        local label = (title and title ~= "") and title or "Line plot"
        return { ["image/png"] = encoded,
            ["application/vnd.snowmoon.lineplot+json"] = { title = label, values = values },
            ["text/plain"] = ("%s (%d points)"):format(label, count) }
    end
end
