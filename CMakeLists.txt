# SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
# SPDX-License-Identifier: Apache-2.0

cmake_minimum_required(VERSION 3.24)
project(snowmoon-notebook LANGUAGES C)

include(GNUInstallDirs)
set(luajit_pin "${CMAKE_CURRENT_SOURCE_DIR}/third-party/luajit.commit")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${luajit_pin}")
file(STRINGS "${luajit_pin}" luajit_revision LIMIT_COUNT 1)
set(luajit "${CMAKE_CURRENT_SOURCE_DIR}/build/luajit/${luajit_revision}/install/bin/luajit")
if(NOT EXISTS "${luajit}")
    message(FATAL_ERROR "Run make luajit from the repository root before building the kernel.")
endif()

find_package(PkgConfig REQUIRED)
pkg_check_modules(ZMQ REQUIRED IMPORTED_TARGET libzmq)
pkg_check_modules(GD REQUIRED IMPORTED_TARGET gdlib)
find_package(OpenSSL REQUIRED COMPONENTS Crypto)
find_package(Threads REQUIRED)
find_library(SNOWMOON_ZMQ_PATH NAMES zmq HINTS ${ZMQ_LIBRARY_DIRS} REQUIRED)
set(SNOWMOON_CRYPTO_PATH "${OPENSSL_CRYPTO_LIBRARY}")

add_library(snowmoon-kernel-native SHARED kernel-lua/heartbeat.c kernel-lua/line_plot.c)
target_compile_features(snowmoon-kernel-native PRIVATE c_std_99)
target_link_libraries(snowmoon-kernel-native PRIVATE PkgConfig::ZMQ PkgConfig::GD Threads::Threads m)
set(SNOWMOON_HELPER_PATH "$<TARGET_FILE:snowmoon-kernel-native>")
configure_file(kernel-lua/launcher.in kernel-launcher.in @ONLY)
file(GENERATE OUTPUT "${CMAKE_CURRENT_BINARY_DIR}/snowmoon-kernel"
    INPUT "${CMAKE_CURRENT_BINARY_DIR}/kernel-launcher.in"
    FILE_PERMISSIONS OWNER_READ OWNER_WRITE OWNER_EXECUTE GROUP_READ GROUP_EXECUTE WORLD_READ WORLD_EXECUTE)

set(kernel_install_dir "${CMAKE_INSTALL_LIBEXECDIR}/snowmoon-notebook")
set(notebook_install_component SnowmoonRuntime)
file(RELATIVE_PATH SNOWMOON_INSTALL_KERNEL_PATH
    "${CMAKE_INSTALL_FULL_BINDIR}" "${CMAKE_INSTALL_FULL_LIBEXECDIR}/snowmoon-notebook")
set(SNOWMOON_INSTALLED_HELPER "${CMAKE_SHARED_LIBRARY_PREFIX}snowmoon-kernel-native${CMAKE_SHARED_LIBRARY_SUFFIX}")
set_target_properties(snowmoon-kernel-native PROPERTIES INSTALL_RPATH_USE_LINK_PATH TRUE)
configure_file(kernel-lua/install-launcher.in installed/snowmoon-kernel @ONLY)
file(REAL_PATH "${luajit}" pinned_luajit)
install(PROGRAMS "${CMAKE_CURRENT_BINARY_DIR}/installed/snowmoon-kernel"
    DESTINATION "${CMAKE_INSTALL_BINDIR}" COMPONENT "${notebook_install_component}")
install(PROGRAMS "${pinned_luajit}" DESTINATION "${kernel_install_dir}" RENAME luajit COMPONENT "${notebook_install_component}")
install(TARGETS snowmoon-kernel-native LIBRARY DESTINATION "${kernel_install_dir}" COMPONENT "${notebook_install_component}")
install(FILES kernel-lua/main.lua kernel-lua/tensor_preview.lua kernel-lua/table_preview.lua
    DESTINATION "${kernel_install_dir}" COMPONENT "${notebook_install_component}")
install(DIRECTORY kernel-lua/snowmoon_kernel DESTINATION "${kernel_install_dir}"
    COMPONENT "${notebook_install_component}" FILES_MATCHING PATTERN "*.lua")
set(SNOWMOON_DKJSON_FILE "" CACHE FILEPATH "Optional dkjson.lua to bundle with the installed kernel")
if(SNOWMOON_DKJSON_FILE)
    if(NOT EXISTS "${SNOWMOON_DKJSON_FILE}" OR IS_DIRECTORY "${SNOWMOON_DKJSON_FILE}")
        message(FATAL_ERROR "SNOWMOON_DKJSON_FILE must point to dkjson.lua")
    endif()
    install(FILES "${SNOWMOON_DKJSON_FILE}" DESTINATION "${kernel_install_dir}"
        RENAME dkjson.lua COMPONENT "${notebook_install_component}")
endif()
install(FILES LICENSE LICENSE-BSD-3-Clause
    DESTINATION "${CMAKE_INSTALL_DATADIR}/licenses/snowmoon-notebook" COMPONENT "${notebook_install_component}")
install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/build/luajit/${luajit_revision}/source/COPYRIGHT"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/licenses/snowmoon-notebook"
    RENAME LuaJIT-COPYRIGHT COMPONENT "${notebook_install_component}")

option(SNOWMOON_BUILD_BRIDGE "Build the local browser bridge" OFF)
if(SNOWMOON_BUILD_BRIDGE)
    enable_language(CXX)
    add_subdirectory(bridge)
endif()

option(SNOWMOON_PORTABLE "Bundle native libraries for a release archive" OFF)
if(SNOWMOON_PORTABLE)
    if(NOT SNOWMOON_BUILD_BRIDGE OR NOT SNOWMOON_DKJSON_FILE)
        message(FATAL_ERROR "Portable builds need the bridge and SNOWMOON_DKJSON_FILE")
    endif()
    configure_file(cmake/bundle-runtime.cmake.in bundle-runtime.cmake @ONLY)
    install(SCRIPT "${CMAKE_CURRENT_BINARY_DIR}/bundle-runtime.cmake" COMPONENT "${notebook_install_component}")
endif()

include(CTest)
if(BUILD_TESTING)
    add_test(NAME notebook-wire COMMAND sh test/test_luajit_kernel.sh
        "${luajit}" "${CMAKE_CURRENT_BINARY_DIR}/snowmoon-kernel")
    set_tests_properties(notebook-wire PROPERTIES WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
        ENVIRONMENT "SNOWMOON_ZMQ_LIB=${SNOWMOON_ZMQ_PATH};SNOWMOON_CRYPTO_LIB=${SNOWMOON_CRYPTO_PATH}")
    add_test(NAME notebook-tcp COMMAND sh test/test_luajit_kernel.sh
        "${luajit}" "${CMAKE_CURRENT_BINARY_DIR}/snowmoon-kernel" tcp)
    set_tests_properties(notebook-tcp PROPERTIES WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
        ENVIRONMENT "SNOWMOON_ZMQ_LIB=${SNOWMOON_ZMQ_PATH};SNOWMOON_CRYPTO_LIB=${SNOWMOON_CRYPTO_PATH}")
    add_test(NAME notebook-interrupt COMMAND sh test/test_luajit_kernel.sh
        "${luajit}" "${CMAKE_CURRENT_BINARY_DIR}/snowmoon-kernel" tcp)
    set_tests_properties(notebook-interrupt PROPERTIES WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
        ENVIRONMENT "SNOWMOON_ZMQ_LIB=${SNOWMOON_ZMQ_PATH};SNOWMOON_CRYPTO_LIB=${SNOWMOON_CRYPTO_PATH};SNOWMOON_INTERRUPTIBLE=1")
    if(NOT IS_ABSOLUTE "${CMAKE_INSTALL_BINDIR}" AND NOT IS_ABSOLUTE "${CMAKE_INSTALL_LIBEXECDIR}"
        AND NOT IS_ABSOLUTE "${CMAKE_INSTALL_DATADIR}")
        add_test(NAME notebook-installed COMMAND sh test/test_installed_kernel.sh
            "${CMAKE_COMMAND}" "${CMAKE_CURRENT_BINARY_DIR}" "${luajit}" "${CMAKE_INSTALL_BINDIR}"
            "${SNOWMOON_BUILD_BRIDGE}" "${SNOWMOON_DKJSON_FILE}")
        set_tests_properties(notebook-installed PROPERTIES WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
            ENVIRONMENT "SNOWMOON_ZMQ_LIB=${SNOWMOON_ZMQ_PATH};SNOWMOON_CRYPTO_LIB=${SNOWMOON_CRYPTO_PATH}")
    endif()
    set(SNOWMOON_ML_DIR "" CACHE PATH "Optional Snowmoon ML checkout for tensor integration tests")
    if(SNOWMOON_ML_DIR)
        if(NOT EXISTS "${SNOWMOON_ML_DIR}/snowmoon.lua")
            message(FATAL_ERROR "SNOWMOON_ML_DIR must point to a Snowmoon ML checkout")
        endif()
        add_test(NAME notebook-tensor COMMAND ${CMAKE_COMMAND} -E env
            "SNOWMOON_TEST_ML=${SNOWMOON_ML_DIR}" "SNOWMOON_ZMQ_LIB=${SNOWMOON_ZMQ_PATH}"
            "SNOWMOON_CRYPTO_LIB=${SNOWMOON_CRYPTO_PATH}" sh test/test_luajit_kernel.sh
            "${luajit}" "${CMAKE_CURRENT_BINARY_DIR}/snowmoon-kernel")
        set_tests_properties(notebook-tensor PROPERTIES WORKING_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}")
    endif()
endif()
