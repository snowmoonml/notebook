// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#include "kernel_session.hpp"
#include "jupyter_wire.hpp"

#include <chrono>
#include <cerrno>
#include <csignal>
#include <cstdlib>
#include <ctime>
#include <fstream>
#include <optional>
#include <openssl/rand.h>
#include <stdexcept>
#include <system_error>
#include <utility>

#include <spawn.h>
#include <sys/wait.h>
#include <unistd.h>

extern char** environ;

namespace
{
    using nlohmann::json;
    using namespace std::chrono_literals;
    using clock_type = std::chrono::steady_clock;

    std::string random_hex()
    {
        unsigned char random[32];
        if (RAND_bytes(random, sizeof(random)) != 1)
            throw std::runtime_error("Could not generate Jupyter credentials");
        constexpr char hex[] = "0123456789abcdef";
        std::string result;
        result.reserve(2 * sizeof(random));
        for (const auto byte : random)
        {
            result += hex[byte >> 4];
            result += hex[byte & 15];
        }
        return result;
    }

    json make_header(const char* type, const std::string& session)
    {
        const auto now = std::time(nullptr);
        std::tm utc{};
        char date[32];
        if (!gmtime_r(&now, &utc) || !std::strftime(date, sizeof(date), "%Y-%m-%dT%H:%M:%SZ", &utc))
            throw std::runtime_error("Could not create Jupyter timestamp");
        return {{"msg_id", random_hex()}, {"session", session}, {"username", "snowmoon"},
                {"date", date}, {"msg_type", type}, {"version", "5.3"}};
    }

    class kernel_process
    {
    public:
        kernel_process()
        {
            char name[] = "/tmp/sm.XXXXXX";
            const char* directory = mkdtemp(name);
            if (!directory) throw std::system_error(errno, std::generic_category(), "mkdtemp");
            path = directory;
        }

        ~kernel_process()
        {
            if (pid > 0)
            {
                // Reap the child, including a session stuck in native code.
                kill(pid, SIGKILL);
                while (waitpid(pid, nullptr, 0) < 0 && errno == EINTR) {}
            }
            std::error_code error;
            std::filesystem::remove_all(path, error);
        }

        kernel_process(const kernel_process&) = delete;
        kernel_process& operator=(const kernel_process&) = delete;

        snowmoon::jupyter_connection start(const std::filesystem::path& launcher)
        {
            snowmoon::jupyter_connection config{(path / "k").string(), random_hex()};

            auto file = (path / "connection.json").string();
            {
                std::ofstream out(file);
                out.exceptions(std::ios::badbit | std::ios::failbit);
                out << json{
                    {"transport", "ipc"}, {"ip", config.address}, {"key", config.key},
                    {"signature_scheme", "hmac-sha256"},
                    {"shell_port", 1}, {"iopub_port", 2}, {"stdin_port", 3},
                    {"control_port", 4}, {"hb_port", 5},
                };
                out.close();
            }
            auto executable = launcher.string();
            char option[] = "-f";
            char* args[]{executable.data(), option, file.data(), nullptr};
            pid_t child = -1;
            const int error = posix_spawn(&child, executable.c_str(), nullptr, nullptr, args, environ);
            if (error) throw std::system_error(error, std::generic_category(), "starting kernel");
            pid = child;
            return config;
        }

        bool exited()
        {
            const auto result = waitpid(pid, nullptr, WNOHANG);
            if (result == pid || (result < 0 && errno == ECHILD))
            {
                pid = -1;
                return true;
            }
            return false;
        }

    private:
        std::filesystem::path path;
        pid_t pid = -1;
    };

}

namespace snowmoon
{
    struct kernel_session::connection
    {
        connection(const std::filesystem::path& launcher, std::function<bool()> cancelled)
            : stopping(std::move(cancelled)),
              wire(process.start(launcher)),
              session_id(random_hex())
        {
        }

        std::string send(const char* type, json content, bool control = false)
        {
            auto header = make_header(type, session_id);
            const auto id = header.at("msg_id").get<std::string>();
            wire.send(header, content, control);
            return id;
        }

        json wait(const std::string& id, std::optional<clock_type::time_point> deadline, const output_sink& output,
                  const std::string& widget = {}, const std::function<bool()>& stop_requested = {})
        {
            bool idle = false;
            std::string interrupt_id;
            json reply = widget.empty() ? json(nullptr) : json::object();
            while (!deadline || clock_type::now() < *deadline)
            {
                if (stopping()) throw std::runtime_error("Bridge stopping");
                if (stop_requested && stop_requested() && interrupt_id.empty())
                {
                    if (!interruptible) throw std::runtime_error("Kernel restart requested");
                    interrupt_id = send("interrupt_request", {{"snowmoon_execute_id", id}}, true);
                    deadline = clock_type::now() + 1s;
                }
                if (process.exited()) throw std::runtime_error("LuaJIT kernel exited");
                auto event = wire.receive();
                if (!event || !event->header.is_object() || !event->content.is_object()) continue;
                const auto type = event->header.value("msg_type", "");
                const auto parent_id = event->parent.is_object() ? event->parent.value("msg_id", "") : "";
                if (!interrupt_id.empty() && parent_id == interrupt_id && type == "interrupt_reply")
                {
                    if (event->content.value("status", "") != "ok")
                        throw std::runtime_error("Kernel rejected the interrupt");
                    continue;
                }
                const bool same_request = parent_id == id;
                const bool widget_reply = !widget.empty() && event->published && type == "comm_msg" &&
                                          event->content.value("comm_id", "") == widget;
                if (!same_request && !widget_reply) continue;
                if (!event->published) reply = std::move(event->content);
                else if (type == "status" && event->content.value("execution_state", "") == "idle") idle = true;
                else if (type == "stream" || type == "error" || type == "display_data" || type == "execute_result" ||
                         type == "comm_open" || type == "comm_msg")
                    output({{"type", type}, {"content", std::move(event->content)}});
                if (idle && !reply.is_null()) return reply;
            }
            return nullptr;
        }

        void await_ready()
        {
            // An IOPub idle event proves the subscription is active before the first cell.
            const auto deadline = clock_type::now() + 5s;
            while (clock_type::now() < deadline)
            {
                const auto id = send("kernel_info_request", json::object());
                const auto reply = wait(id, clock_type::now() + 300ms, [](json) {});
                if (!reply.is_null())
                {
                    interruptible = reply.value("snowmoon_interruptible", false);
                    return;
                }
            }
            throw std::runtime_error("LuaJIT kernel did not start");
        }

        std::function<bool()> stopping;
        kernel_process process;
        jupyter_wire wire;
        std::string session_id;
        bool interruptible = false;
    };

    kernel_session::kernel_session(const std::filesystem::path& launcher,
                                   std::function<bool()> stopping)
        : kernel(std::make_unique<connection>(launcher, std::move(stopping)))
    {
        kernel->await_ready();
    }

    kernel_session::~kernel_session() = default;

    json kernel_session::execute(const std::string& code, const output_sink& output,
                                 const std::function<bool()>& stop_requested)
    {
        const auto id = kernel->send("execute_request", {
            {"code", code}, {"silent", false}, {"store_history", true},
            {"allow_stdin", false}, {"stop_on_error", true}, {"user_expressions", json::object()},
        });
        const auto reply = kernel->wait(id, std::nullopt, output, {}, stop_requested);
        if (reply.is_null()) throw std::runtime_error("Kernel interrupt timed out");
        return reply;
    }

    json kernel_session::complete(const std::string& code, int cursor,
                                  const std::function<bool()>& stop_requested)
    {
        const auto id = kernel->send("complete_request", {{"code", code}, {"cursor_pos", cursor}});
        const auto reply = kernel->wait(id, std::nullopt, [](json) {}, {}, stop_requested);
        if (reply.is_null()) throw std::runtime_error("Kernel completion timed out");
        return reply;
    }

    bool kernel_session::update_widget(const std::string& comm_id, const json& value, const output_sink& output)
    {
        const auto id = kernel->send("comm_msg", {{"comm_id", comm_id}, {"data", {{"value", value}}}});
        bool acknowledged = false;
        const auto result = kernel->wait(id, clock_type::now() + 5s, [&](json event)
        {
            if (event.at("type") == "comm_msg") acknowledged = true;
            output(std::move(event));
        }, comm_id);
        if (result.is_null()) throw std::runtime_error("Widget update timed out");
        return acknowledged;
    }
}
