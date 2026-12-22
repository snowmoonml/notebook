-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

sm = require("snowmoon")
assert(sm.tensor and sm.nn.Linear and snowmoon.plot and snowmoon.slider)
assert(require("ffi").abi("gc64"))
matrix = sm.tensor({ 1, 2, 3, 4, 5, 6 }, { 2, 3 }):requires_grad_()
local loss = (matrix * matrix):sum()
loss:backward()
assert(matrix.grad:get(2, 3) == 12)
local compiled = sm.jit(function(input)
    return (input * input):sum()
end)
assert(compiled(matrix):get() == loss:get())
assert(sm.grad(compiled)(matrix):get(2, 3) == 12)
flag = sm.tensor({ true, false, true }, { 3 }, { dtype = "bool" })
labels = sm.indices({ 2, 1, 3 }, { 3 }, { dtype = "int32" })
large = sm.tensor({ 9223372036854775807LL, -9223372036854775807LL - 1LL }, { 2 }, { dtype = "int64" })
double_value = sm.tensor({ 1.25, -2.5 }, { 2 }, { dtype = "float64" })
half_value = sm.tensor({ 1.5, -0.5 }, { 2 }, { dtype = "float16" })
local batched = sm.vmap(function(x) return x * x end)(sm.tensor({ 1, 2, 3 }, { 3 }))
assert(batched:get(3) == 9)
assert(sm.testing.gradcheck(function(x) return (x * x):sum() end, { sm.tensor({ 1, 2 }) }))
value = 2 + 3
