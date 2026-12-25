cmake_minimum_required(VERSION 3.16)

project(FinalAProducerConsumer LANGUAGES CXX)

add_executable(producer_consumer
    src/main.cpp
)

target_compile_features(producer_consumer PRIVATE cxx_std_17)

if(WIN32)
    find_path(PDCURSES_INCLUDE_DIR NAMES curses.h)
    find_library(PDCURSES_LIBRARY NAMES pdcurses pdcursesw)

    if(NOT PDCURSES_INCLUDE_DIR OR NOT PDCURSES_LIBRARY)
        message(FATAL_ERROR
            "PDCurses was not found. Install PDCurses and configure with "
            "-DPDCURSES_INCLUDE_DIR=<directory containing curses.h> and "
            "-DPDCURSES_LIBRARY=<PDCurses library file>.")
    endif()

    target_include_directories(producer_consumer PRIVATE ${PDCURSES_INCLUDE_DIR})
    target_link_libraries(producer_consumer PRIVATE ${PDCURSES_LIBRARY})
else()
    find_package(Curses REQUIRED)
    target_include_directories(producer_consumer PRIVATE ${CURSES_INCLUDE_DIRS})
    target_link_libraries(producer_consumer PRIVATE ${CURSES_LIBRARIES})
endif()

if(MSVC)
    target_compile_options(producer_consumer PRIVATE /W4 /permissive-)
else()
    target_compile_options(producer_consumer PRIVATE -Wall -Wextra -Wpedantic)
endif()
