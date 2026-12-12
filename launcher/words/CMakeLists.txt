# Builds thornswood-words.dll, the launcher's way into whisper.cpp (#7844),
# and check-words.exe, which proves the build turns speech into words.
# .github/workflows/words.yml runs it with WHISPER_SOURCE set to whisper.cpp
# at the commit upstream.json names; README.md says why each switch is set.
cmake_minimum_required(VERSION 3.21)
project(thornswood-words C CXX)

if(NOT WHISPER_SOURCE)
  message(FATAL_ERROR "Set WHISPER_SOURCE to whisper.cpp at the commit upstream.json names.")
endif()

# whisper.cpp and ggml as DLLs, with a CPU part for each instruction set that
# ggml loads at run time for the PC it is on, so one build runs on every x64
# processor rather than only on ones like the runner's.
set(BUILD_SHARED_LIBS ON CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_BACKEND_DL ON CACHE BOOL "" FORCE)
set(GGML_CPU_ALL_VARIANTS ON CACHE BOOL "" FORCE)
# No OpenMP: its runtime (vcomp140.dll) is one more file a PC may not have.
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_SERVER OFF CACHE BOOL "" FORCE)
add_subdirectory(${WHISPER_SOURCE} whisper)

add_library(thornswood-words SHARED thornswood-words.c)
target_link_libraries(thornswood-words PRIVATE whisper ggml)

add_executable(check-words check-words.c)
target_link_libraries(check-words PRIVATE thornswood-words)

# Everything in one folder, as the launcher lays it out.
foreach(t thornswood-words check-words)
  set_target_properties(${t} PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_BINARY_DIR}/bin
    RUNTIME_OUTPUT_DIRECTORY_RELEASE ${CMAKE_BINARY_DIR}/bin)
endforeach()
