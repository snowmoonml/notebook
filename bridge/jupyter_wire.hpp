// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#pragma once

#include <memory>
#include <optional>
#include <string>

#include <nlohmann/json.hpp>

namespace snowmoon
{
    struct jupyter_connection
    {
        std::string address;
        std::string key;
    };

    struct jupyter_event
    {
        bool published;
        nlohmann::json header;
        nlohmann::json parent;
        nlohmann::json content;
    };

    class jupyter_wire
    {
    public:
        explicit jupyter_wire(const jupyter_connection& config);
        ~jupyter_wire();
        void send(const nlohmann::json& header, const nlohmann::json& content, bool control = false);
        std::optional<jupyter_event> receive();

    private:
        struct sockets;
        std::unique_ptr<sockets> state;
    };
}
