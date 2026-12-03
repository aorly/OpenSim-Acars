// Read-only telemetry: never registers L-Vars, executes calculator code or controls aircraft.
#include <MSFS/MSFS.h>
#include <MSFS/MSFS_WindowsTypes.h>
#include <MSFS/Legacy/gauges.h>
#include <SimConnect.h>
#include <math.h>
#include "variables.h"

static HANDLE connection = 0;
static float elapsed = 0;
static unsigned sequence = 0;
static constexpr unsigned kCount = sizeof(names) / sizeof(names[0]);
struct Packet { unsigned version, count, sequence, hash; double values[kCount]; };
static_assert(sizeof(Packet) == 16 + 8 * kCount, "Wire layout must match Rust");

static void publish() {
    Packet packet;
    packet.version = 1; packet.count = kCount; packet.sequence = ++sequence; packet.hash = schema_hash;
    for (unsigned i = 0; i < kCount; ++i) {
        // Existence checks do not create missing variables (unlike L: calculator reads).
        const ID id = check_named_variable(names[i]);
        packet.values[i] = id < 0 ? NAN : get_named_variable_value(id);
    }
    SimConnect_SetClientData(connection, 1, 1, SIMCONNECT_CLIENT_DATA_SET_FLAG_DEFAULT, 0, sizeof(packet), &packet);
}

static void CALLBACK dispatch(SIMCONNECT_RECV* data, DWORD size, void*) {
    if (data->dwID != SIMCONNECT_RECV_ID_EVENT_FRAME || size < sizeof(SIMCONNECT_RECV_EVENT_FRAME)) return;
    const auto* frame = static_cast<SIMCONNECT_RECV_EVENT_FRAME*>(data);
    if (frame->fFrameRate > 0) elapsed += 1.0f / frame->fFrameRate;
    if (elapsed >= 0.25f) { elapsed = 0; publish(); }
}

extern "C" MSFS_CALLBACK void module_init() {
    if (SimConnect_Open(&connection, "OpenSim ACARS read-only telemetry", nullptr, 0, 0, 0) != S_OK) return;
    if (SimConnect_MapClientDataNameToID(connection, "OpenSimACARS.ReadOnly.LVars.V1", 1) != S_OK ||
        SimConnect_CreateClientData(connection, 1, sizeof(Packet), SIMCONNECT_CREATE_CLIENT_DATA_FLAG_DEFAULT) != S_OK ||
        SimConnect_AddToClientDataDefinition(connection, 1, 0, sizeof(Packet), 0) != S_OK ||
        SimConnect_SubscribeToSystemEvent(connection, 1, "Frame") != S_OK ||
        SimConnect_CallDispatch(connection, dispatch, nullptr) != S_OK) {
        SimConnect_Close(connection); connection = 0;
    }
}
extern "C" MSFS_CALLBACK void module_deinit() {
    if (connection) { SimConnect_Close(connection); connection = 0; }
}
