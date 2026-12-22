// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#pragma once

#include <string>
#include <string_view>

struct mg_connection;

namespace snowmoon
{
    class workspace
    {
    public:
        explicit workspace(std::string name, std::string location);
        ~workspace();
        workspace(const workspace&) = delete;
        workspace& operator=(const workspace&) = delete;

        int handle(mg_connection* connection, std::string_view origin) const;

    private:
        int root;
        std::string name;
        std::string location;
    };
}
