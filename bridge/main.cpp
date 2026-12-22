// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#include "assets.hpp"
#include "kernel_session.hpp"
#include "workspace.hpp"

#include <algorithm>
#include <atomic>
#include <charconv>
#include <cstdlib>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <csignal>
#include <iostream>
#include <iterator>
#include <memory>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <string_view>
#include <thread>

#include <civetweb.h>
#include <openssl/rand.h>

namespace
{
    using nlohmann::json;
    using namespace std::chrono_literals;
    std::atomic<bool> stopping{false};
    static_assert(decltype(stopping)::is_always_lock_free);

    void stop(int) { stopping.store(true, std::memory_order_relaxed); }

    struct options
    {
        std::filesystem::path launcher;
        std::string host;
        std::string origin;
        std::unique_ptr<snowmoon::workspace> project;
    };

    std::string_view header(const mg_connection* connection, const char* key)
    {
        const char* value = mg_get_header(connection, key);
        return value ? std::string_view(value) : std::string_view{};
    }

    int workspace_request(mg_connection* connection, void* data)
    {
        const auto& config = *static_cast<const options*>(data);
        if (header(connection, "Host") != config.host)
        {
            mg_send_http_error(connection, 403, "%s", "Use the loopback address shown at startup.");
            return 403;
        }
        if (config.project) return config.project->handle(connection, config.origin);
        const auto& request = *mg_get_request_info(connection);
        if (std::string_view(request.local_uri) == "/workspace" &&
            std::string_view(request.request_method) == "GET")
        {
            mg_response_header_start(connection, 204);
            mg_response_header_add(connection, "Cache-Control", "no-store", -1);
            mg_response_header_send(connection);
            return 204;
        }
        mg_send_http_error(connection, 404, "%s", "No workspace was selected at startup.");
        return 404;
    }

    int asset(mg_connection* connection, void* data)
    {
        const auto& config = *static_cast<const options*>(data);
        const auto& request = *mg_get_request_info(connection);
        if (header(connection, "Host") != config.host)
        {
            mg_send_http_error(connection, 403, "%s", "Use the loopback address shown at startup.");
            return 403;
        }
        if (std::string_view(request.request_method) != "GET")
        {
            mg_send_http_error(connection, 405, "%s", "Only GET is supported.");
            return 405;
        }
        const std::string_view uri(request.local_uri);
        const auto& files = snowmoon::assets::files;
        const auto file = std::find_if(std::begin(files), std::end(files),
                                      [uri](const auto& entry) { return entry.path == uri; });
        if (file == std::end(files))
        {
            mg_send_http_error(connection, 404, "%s", "Not found");
            return 404;
        }
        auto content = file->content;
        std::string page;
        std::string style_nonce;
        if (uri == "/")
        {
            unsigned char bytes[16];
            if (RAND_bytes(bytes, sizeof(bytes)) != 1)
            {
                mg_send_http_error(connection, 500, "%s", "Unable to prepare notebook page.");
                return 500;
            }
            constexpr char hex[] = "0123456789abcdef";
            std::string nonce;
            for (unsigned char byte : bytes)
            {
                nonce += hex[byte >> 4];
                nonce += hex[byte & 15];
            }
            constexpr std::string_view placeholder = "SNOWMOON_STYLE_NONCE";
            const auto position = content.find(placeholder);
            if (position == std::string_view::npos)
            {
                mg_send_http_error(connection, 500, "%s", "Notebook page is missing its editor style marker.");
                return 500;
            }
            page = content;
            page.replace(position, placeholder.size(), nonce);
            content = page;
            style_nonce = " 'nonce-" + nonce + "'";
        }
        mg_printf(connection,
                  "HTTP/1.1 200 OK\r\nContent-Type: %s\r\nContent-Length: %zu\r\n"
                  "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n"
                  "Content-Security-Policy: default-src 'self'; script-src 'self'; "
                  "style-src 'self'%s; img-src 'self' data:; media-src data:; connect-src 'self' ws://%s; "
                  "frame-ancestors 'none'; base-uri 'none'\r\n\r\n",
                  file->type.data(), content.size(), style_nonce.c_str(), config.host.c_str());
        mg_write(connection, content.data(), content.size());
        return 200;
    }

    int connect(const mg_connection* connection, void* data)
    {
        const auto& config = *static_cast<const options*>(data);
        const auto& request = *mg_get_request_info(connection);
        return std::string_view(request.local_uri) == "/session" &&
               header(connection, "Host") == config.host &&
               header(connection, "Origin") == config.origin ? 0 : 1;
    }

    bool send(mg_connection* connection, const json& message)
    {
        const auto payload = message.dump(-1, ' ', false, json::error_handler_t::replace);
        return mg_websocket_write(connection, MG_WEBSOCKET_OPCODE_TEXT,
                                  payload.data(), payload.size()) > 0;
    }

    class browser_session
    {
    public:
        browser_session(mg_connection* connection, const options& config)
            : connection(connection), launcher(config.launcher), worker([this] { run(); })
        {
        }

        ~browser_session()
        {
            {
                std::lock_guard<std::mutex> lock(mutex);
                closed = true;
                cancelled.store(true);
            }
            ready.notify_one();
            worker.join();
        }

        void enqueue(json request)
        {
            std::lock_guard<std::mutex> lock(mutex);
            if (request["type"] == "stop")
            {
                if (busy) cancelled.store(true);
                return;
            }
            if (busy) return;
            pending = std::move(request);
            busy = true;
            ready.notify_one();
        }

    private:
        void run()
        {
            // All access to the kernel and its ZeroMQ sockets stays on this thread.
            std::unique_ptr<snowmoon::kernel_session> kernel;
            for (;;)
            {
                json request;
                {
                    std::unique_lock<std::mutex> lock(mutex);
                    ready.wait(lock, [&] { return closed || pending.has_value(); });
                    if (closed) return;
                    request = std::move(*pending);
                    pending.reset();
                }

                json response;
                try
                {
                    if (!cancelled.load()) response = handle(request, kernel);
                }
                catch (const std::exception& error)
                {
                    kernel.reset();
                    response = {{"type", "bridge_error"}, {"message", error.what()}};
                }

                std::lock_guard<std::mutex> lock(mutex);
                if (closed || stopping.load(std::memory_order_relaxed)) return;
                const bool requested_stop = cancelled.exchange(false);
                if (requested_stop && (!response.is_object() || response.value("type", "") == "bridge_error"))
                {
                    kernel.reset();
                    response = {{"type", "stopped"}, {"reset", true}};
                }
                busy = false;
                if (!send(connection, response)) return;
            }
        }

        json handle(const json& request, std::unique_ptr<snowmoon::kernel_session>& kernel)
        {
            if (request["type"] == "reset")
            {
                kernel.reset();
                return {{"type", "reset"}};
            }

            const auto output = [this](json event)
            {
                if (closed.load()) throw std::runtime_error("Browser disconnected");
                if (event.at("type") == "error" &&
                    event.at("content").value("ename", "") == "KeyboardInterrupt") return;
                if (!send(connection, event)) throw std::runtime_error("Browser disconnected");
            };
            const bool slider_request = request["type"] == "slider";
            if (slider_request || request["type"] == "widget")
            {
                const auto id = request.find("id");
                const auto value = request.find("value");
                if (!kernel || id == request.end() || !id->is_string() || value == request.end())
                    return {{"type", "bridge_error"}, {"message", "Invalid widget update"}};
                const auto& comm = id->get_ref<const std::string&>();
                if (comm.size() != 32 || comm.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos)
                    return {{"type", "bridge_error"}, {"message", "Invalid widget update"}};
                const bool valid = value->is_boolean() || (value->is_string() && value->get_ref<const std::string&>().size() <= 500) ||
                    (value->is_number() && std::isfinite(value->get<double>()));
                if (!valid || (slider_request && !value->is_number()))
                    return {{"type", "bridge_error"}, {"message", "Invalid widget update"}};
                const bool acknowledged = kernel->update_widget(comm, *value, output);
                return {{"type", "widget_done"}, {"status", acknowledged ? "ok" : "error"}};
            }
            if (request["type"] == "complete")
            {
                if (!request.contains("code") || !request["code"].is_string() ||
                    !request.contains("cursor") || !request["cursor"].is_number_integer())
                    return {{"type", "bridge_error"}, {"message", "Invalid completion request"}};
                const auto& code = request["code"].get_ref<const std::string&>();
                if (code.size() > 128 * 1024)
                    return {{"type", "bridge_error"}, {"message", "Completion request is too large"}};
                int cursor = request["cursor"].get<int>();
                cursor = std::max(0, std::min(cursor, static_cast<int>(code.size())));
                if (!kernel)
                    kernel = std::make_unique<snowmoon::kernel_session>(launcher, [this]
                    {
                        return closed.load() || stopping.load(std::memory_order_relaxed);
                    });
                const auto reply = kernel->complete(code, cursor, [this] { return cancelled.load(); });
                return {{"type", "complete_done"}, {"status", reply.value("status", "ok")},
                        {"matches", reply.value("matches", json::array())},
                        {"cursor_start", reply.value("cursor_start", cursor)},
                        {"cursor_end", reply.value("cursor_end", cursor)}};
            }
            if (request["type"] != "execute" || !request.contains("code") || !request["code"].is_string())
                return {{"type", "bridge_error"}, {"message", "Expected Lua cell code"}};

            if (!kernel)
                kernel = std::make_unique<snowmoon::kernel_session>(launcher, [this]
                {
                    return closed.load() || stopping.load(std::memory_order_relaxed);
                });
            const auto started = std::chrono::steady_clock::now();
            const auto result = kernel->execute(request["code"].get_ref<const std::string&>(), output,
                                                [this] { return cancelled.load(); });
            if (result.value("ename", "") == "KeyboardInterrupt")
                return {{"type", "stopped"}, {"reset", false}};
            const auto elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - started);
            return {{"type", "done"}, {"status", result.value("status", "error")},
                    {"execution_count", result.value("execution_count", json(nullptr))}, {"elapsed_ms", elapsed.count()}};
        }

        mg_connection* connection;
        std::filesystem::path launcher;
        std::mutex mutex;
        std::condition_variable ready;
        std::optional<json> pending;
        std::atomic<bool> cancelled{false};
        bool busy = false;
        std::atomic<bool> closed{false};
        std::thread worker;
    };

    int receive(mg_connection* connection, int bits, char* buffer, size_t size, void* data)
    {
        constexpr int final_text = 0x80 | MG_WEBSOCKET_OPCODE_TEXT;
        if (bits != final_text || size > 128 * 1024) return 0;

        try
        {
            auto request = json::parse(buffer, buffer + size, nullptr, false);
            if (!request.is_object() || !request.contains("type") || !request["type"].is_string())
                return 0;
            auto* session = static_cast<browser_session*>(mg_get_user_connection_data(connection));
            if (!session)
            {
                session = new browser_session(connection, *static_cast<const options*>(data));
                mg_set_user_connection_data(connection, session);
            }
            session->enqueue(std::move(request));
            return 1;
        }
        catch (const std::exception&)
        {
            return 0;
        }
    }

    void close(const mg_connection* connection, void*)
    {
        auto* session = static_cast<browser_session*>(mg_get_user_connection_data(connection));
        mg_set_user_connection_data(connection, nullptr);
        delete session;
    }
}

int main(int argc, char** argv)
{
    try
    {
        int port = 8765;
        bool port_selected = false;
        std::filesystem::path folder;
        for (int index = 1; index < argc; ++index)
        {
            std::string_view arg(argv[index]);
            if (arg == "-h" || arg == "--help")
            {
                std::cout << "Usage: snowmoon notebook [--port PORT] [--workspace DIRECTORY]\n"
                             "Starts the local LuaJIT notebook. The default port is 8765.\n";
                return 0;
            }
            const auto option = arg.substr(0, arg.find('='));
            if (option == "--workspace" || option == "--port")
            {
                if (option.size() < arg.size()) arg.remove_prefix(option.size() + 1);
                else if (++index < argc && std::string_view(argv[index]).substr(0, 2) != "--") arg = argv[index];
                else throw std::runtime_error(std::string(option) + " needs a value");
            }
            else if (!arg.empty() && arg.front() == '-')
                throw std::runtime_error("Unknown option " + std::string(arg) + ". Use --help.");
            if (option == "--workspace")
            {
                if (arg.empty() || !folder.empty())
                    throw std::runtime_error("--workspace requires one existing directory");
                folder = arg;
                continue;
            }
            if (port_selected)
                throw std::runtime_error("Multiple port arguments. Use --help.");
            const auto result = std::from_chars(arg.begin(), arg.end(), port);
            if (result.ec != std::errc{} || result.ptr != arg.end() || port < 1 || port > 65535)
                throw std::runtime_error("Port must be an integer from 1 to 65535");
            port_selected = true;
        }

        options config;
        config.launcher = std::filesystem::canonical(argv[0]).parent_path() / "snowmoon-kernel";
        if (const char* launcher = std::getenv("SNOWMOON_KERNEL_LAUNCHER"); launcher && *launcher)
            config.launcher = std::filesystem::canonical(launcher);
        if (!folder.empty())
        {
            folder = std::filesystem::canonical(folder);
            std::filesystem::current_path(folder);
            const auto name = folder.filename();
            config.project = std::make_unique<snowmoon::workspace>(
                (name.empty() ? folder : name).string(), folder.string());
        }
        const auto listen = "127.0.0.1:" + std::to_string(port);
        config.host = port == 80 ? "127.0.0.1" : listen;
        config.origin = "http://" + config.host;
        const char* settings[]{"listening_ports", listen.c_str(), "num_threads", "8",
                               "request_timeout_ms", "5000", "enable_websocket_ping_pong", "yes", nullptr};
        std::signal(SIGINT, stop);
        std::signal(SIGTERM, stop);
        std::unique_ptr<mg_context, decltype(&mg_stop)> server(mg_start(nullptr, nullptr, settings), mg_stop);
        if (!server) throw std::runtime_error("Could not start server at " + config.origin);
        mg_set_request_handler(server.get(), "/", asset, &config);
        mg_set_request_handler(server.get(), "/workspace", workspace_request, &config);
        mg_set_request_handler(server.get(), "/workspace/file", workspace_request, &config);
        mg_set_request_handler(server.get(), "/workspace/directory", workspace_request, &config);
        mg_set_websocket_handler(server.get(), "/session", connect, nullptr, receive, close, &config);
        std::cout << "Snowmoon Notebook: " << config.origin << std::endl;
        if (config.project) std::cout << "Workspace: " << folder << std::endl;
        while (!stopping.load(std::memory_order_relaxed)) std::this_thread::sleep_for(100ms);
    }
    catch (const std::exception& error)
    {
        std::cerr << "snowmoon-bridge: " << error.what() << '\n';
        return 1;
    }
}
