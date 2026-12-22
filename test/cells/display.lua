-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

snowmoon.display("application/json", [[{"kind":"line","values":[3,2,1]}]])

local pixel =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAQottAAAAABJRU5ErkJggg=="
snowmoon.display("image/png", pixel)

snowmoon.plot({ 3, 2.5, 1 }, "Training loss")
snowmoon.plot({ 5, 5 })
snowmoon.plot({ -1.79e308, 0, 1.79e308 })
assert(not pcall(snowmoon.plot, { 1, "2" }))
assert(not pcall(snowmoon.plot, { 1, math.huge }))
assert(not pcall(snowmoon.plot, { [1] = 1, [3] = 3 }))
assert(not pcall(snowmoon.plot, { 1, 2, units = "loss" }))
assert(not pcall(snowmoon.plot, { 1 }))
snowmoon.display("text/plain", "plain output")
snowmoon.display("text/markdown", "**bold** output")
snowmoon.display("image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>')
snowmoon.display("text/html", '<table><tbody><tr><td>1</td></tr></tbody></table>')
snowmoon.table({ "name", "value" }, { { "loss", 0.25 }, { "accuracy", 0.97 } }, "Metrics")
assert(not pcall(snowmoon.display, "text/plain", 42))
assert(not pcall(snowmoon.table, { "a" }, { { "one" }, { "two", "three" } }))
