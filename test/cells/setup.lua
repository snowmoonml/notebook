-- SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
-- SPDX-License-Identifier: Apache-2.0

assert(jit and jit.version:match("^LuaJIT"))
local ffi = require("ffi")
assert(ffi.abi("gc64"))
assert(ffi.sizeof("double") == 8)
value = 42
