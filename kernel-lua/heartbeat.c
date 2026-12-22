// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

#include <pthread.h>
#include <stdlib.h>
#include <zmq.h>

struct heartbeat {
    pthread_t thread;
    void *socket;
};

static void *echo(void *socket)
{
    zmq_msg_t message;
    zmq_msg_init(&message);
    while (zmq_msg_recv(&message, socket, 0) >= 0) {
        int more = zmq_msg_more(&message);
        if (zmq_msg_send(&message, socket, more ? ZMQ_SNDMORE : 0) < 0) break;
    }
    zmq_msg_close(&message);
    zmq_close(socket);
    return NULL;
}

void *snowmoon_heartbeat_start(void *context, const char *endpoint)
{
    struct heartbeat *worker = malloc(sizeof(*worker));
    if (!worker) return NULL;
    worker->socket = zmq_socket(context, ZMQ_REP);
    if (!worker->socket) { free(worker); return NULL; }
    const int linger = 0;
    if (zmq_setsockopt(worker->socket, ZMQ_LINGER, &linger, sizeof(linger)) != 0 ||
        zmq_bind(worker->socket, endpoint) != 0 ||
        pthread_create(&worker->thread, NULL, echo, worker->socket) != 0) {
        zmq_close(worker->socket);
        free(worker);
        return NULL;
    }
    return worker;
}

/* The owner shuts down the context first to wake the blocking receive. */
void snowmoon_heartbeat_join(void *worker_ptr)
{
    struct heartbeat *worker = worker_ptr;
    pthread_join(worker->thread, NULL);
    free(worker);
}
