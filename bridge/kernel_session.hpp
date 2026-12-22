// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#pragma once

#include <filesystem>
#include <functional>
#include <memory>
#include <string>

#include <nlohmann/json.hpp>

namespace snowmoon
{
    class kernel_session
    {
    public:
        using output_sink = std::function<void(nlohmann::json)>;

        explicit kernel_session(const std::filesystem::path& launcher,
                                std::function<bool()> stopping);
        ~kernel_session();

        nlohmann::json execute(const std::string& code, const output_sink& output,
                               const std::function<bool()>& stop_requested);
        nlohmann::json complete(const std::string& code, int cursor,
                                const std::function<bool()>& stop_requested);
        bool update_widget(const std::string& comm_id, const nlohmann::json& value, const output_sink& output);

    private:
        struct connection;
        std::unique_ptr<connection> kernel;
    };
}
