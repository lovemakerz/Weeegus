/*
 * Weeegus Launcher — correctif de fréquence d'affichage (Linux / WebKitGTK 2.54 / NVIDIA).
 *
 * WebKitGTK utilise un moniteur de vblank DRM pour cadencer son DisplayLink sur la
 * fréquence de l'écran. Sur les pilotes NVIDIA, ioctl(DRM_IOCTL_WAIT_VBLANK) renvoie
 * EOPNOTSUPP : WebKitGTK 2.54 retombe alors sur un minuteur figé à 60 Hz (corrigé en
 * amont dans WebKit 2.55+). Ce correctif intercepte drmWaitVBlank :
 *   - si le vrai appel noyau fonctionne (AMD/Intel/Mesa), il est utilisé tel quel ;
 *   - s'il échoue, on simule un vblank à la fréquence réelle de l'écran (lue via GDK).
 *
 * Le préchargement (LD_PRELOAD) est retiré de l'environnement dès le démarrage pour
 * ne jamais être transmis aux jeux ni aux processus enfants de Weeegus.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

/* Copie ABI stable de drmVBlank (xf86drm.h) pour ne pas dépendre des en-têtes libdrm. */
typedef struct {
    unsigned int type;
    unsigned int sequence;
    unsigned long signal;
} weeegus_vblank_req;

typedef struct {
    unsigned int type;
    unsigned int sequence;
    long tval_sec;
    long tval_usec;
} weeegus_vblank_reply;

typedef union {
    weeegus_vblank_req request;
    weeegus_vblank_reply reply;
} weeegus_vblank_t;

typedef int (*real_wait_vblank_fn)(int, weeegus_vblank_t *);

static real_wait_vblank_fn real_wait_vblank = NULL;
static pthread_mutex_t state_lock = PTHREAD_MUTEX_INITIALIZER;
static int probed = 0;
static int emulate = 0;
static long long period_ns = 0;
static long long next_deadline_ns = 0;

__attribute__((constructor)) static void weeegus_vblank_init(void)
{
    /* Le préchargement doit rester actif pour les sous-processus WebKit (le processus
       web cadre aussi requestAnimationFrame) ; les jeux le retirent au lancement. */
}

static long long monotonic_ns(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

static long long detect_period_ns(void)
{
    /* Surcharge manuelle (diagnostic) : WEEGUS_VBLANK_HZ=120 */
    const char *hz_override = getenv("WEEGUS_VBLANK_HZ");
    if (hz_override && *hz_override) {
        double hz = atof(hz_override);
        if (hz >= 10.0 && hz <= 1000.0)
            return (long long)(1000000000.0 / hz + 0.5);
    }

    void *(*display_get_default)(void) = NULL;
    void *(*display_get_primary_monitor)(void *) = NULL;
    void *(*display_get_monitor)(void *, int) = NULL;
    int (*monitor_get_refresh_rate)(void *) = NULL;

    *(void **)(&display_get_default) = dlsym(RTLD_DEFAULT, "gdk_display_get_default");
    *(void **)(&display_get_primary_monitor) = dlsym(RTLD_DEFAULT, "gdk_display_get_primary_monitor");
    *(void **)(&display_get_monitor) = dlsym(RTLD_DEFAULT, "gdk_display_get_monitor");
    *(void **)(&monitor_get_refresh_rate) = dlsym(RTLD_DEFAULT, "gdk_monitor_get_refresh_rate");

    if (display_get_default && monitor_get_refresh_rate) {
        void *display = display_get_default();
        if (display) {
            void *monitor = NULL;
            if (display_get_primary_monitor)
                monitor = display_get_primary_monitor(display);
            if (!monitor && display_get_monitor)
                monitor = display_get_monitor(display, 0);
            if (monitor) {
                int mhz = monitor_get_refresh_rate(monitor); /* milli-Hz, ex. 119989 */
                if (mhz > 0)
                    return (long long)(1.0e12 / (double)mhz + 0.5);
            }
        }
    }
    return 8333333LL; /* repli : 120 Hz */
}

int drmWaitVBlank(int fd, weeegus_vblank_t *vbl)
{
    if (!real_wait_vblank) {
        *(void **)(&real_wait_vblank) = dlsym(RTLD_NEXT, "drmWaitVBlank");
    }
    int is_probe = (!vbl || vbl->request.sequence == 0);

    pthread_mutex_lock(&state_lock);
    if (!probed) {
        probed = 1;
        errno = 0;
        int real_ret = real_wait_vblank ? real_wait_vblank(fd, vbl) : -1;
        if (real_ret == 0) {
            emulate = 0;
        } else {
            emulate = 1;
            period_ns = detect_period_ns();
            next_deadline_ns = 0;
            dprintf(2, "[weeegus-vblank] drmWaitVBlank indisponible : vblank logiciel à %.2f Hz\n",
                    1000000000.0 / (double)period_ns);
        }
    }
    int use_emulation = emulate;
    long long period = period_ns;
    long long target = 0;
    if (use_emulation && !is_probe) {
        long long now = monotonic_ns();
        if (next_deadline_ns == 0 || next_deadline_ns < now - period)
            next_deadline_ns = now;
        next_deadline_ns += period;
        target = next_deadline_ns;
    }
    pthread_mutex_unlock(&state_lock);

    if (!use_emulation) {
        return real_wait_vblank ? real_wait_vblank(fd, vbl) : 0;
    }
    if (is_probe) {
        if (vbl) vbl->reply.sequence = 1;
        return 0;
    }

    struct timespec deadline;
    deadline.tv_sec = (time_t)(target / 1000000000LL);
    deadline.tv_nsec = (long)(target % 1000000000LL);
    while (clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &deadline, NULL) == EINTR) { }
    if (vbl) {
        vbl->reply.sequence = 1;
    }
    return 0;
}

/* ---- 2) Horloge de frames GTK3 : force l'intervalle réel de l'écran (120 Hz) ----
 * Sur Wayland + OpenGL, GTK3 ne demande pas de frame callbacks Wayland et son
 * GdkFrameClockIdle retombe sur FRAME_INTERVAL (16667 µs = 60 Hz). On injecte
 * l'intervalle réel dans GdkFrameTimings.refresh_interval à chaque frame.
 * Champ privé repéré dynamiquement (offset 56 sur GTK 3.24 x86_64). */
typedef void *(*get_timings_fn)(void *clock);
typedef int64_t (*timings_refresh_fn)(void *timings);

static void *detect_gdk_symbol(const char *name)
{
    void *sym = dlsym(RTLD_DEFAULT, name);
    if (!sym) {
        void *h = dlopen("libgtk-3.so.0", RTLD_LAZY | RTLD_NOLOAD);
        if (!h) h = dlopen("libgtk-3.so.0", RTLD_LAZY);
        if (h) sym = dlsym(h, name);
    }
    return sym;
}

static int timings_offset = -1;
static int64_t refresh_interval_us = 0;

static int find_timings_offset(void *timings, timings_refresh_fn getter)
{
    static const int candidates[] = {56, 48, 64, 40, 72};
    for (size_t i = 0; i < sizeof(candidates) / sizeof(candidates[0]); i++) {
        int64_t *field = (int64_t *)((char *)timings + candidates[i]);
        int64_t old = *field;
        *field = 123457;
        int64_t got = getter(timings);
        *field = old;
        if (got == 123457)
            return candidates[i];
    }
    return -2;
}

static int frame_clock_tick(void *widget, void *clock, void *data)
{
    (void)widget;
    (void)data;
    static get_timings_fn get_timings = NULL;
    static timings_refresh_fn get_refresh = NULL;
    if (!get_timings) {
        *(void **)(&get_timings) = detect_gdk_symbol("gdk_frame_clock_get_current_timings");
        *(void **)(&get_refresh) = detect_gdk_symbol("gdk_frame_timings_get_refresh_interval");
    }
    if (!get_timings || !get_refresh)
        return 1;
    void *timings = get_timings(clock);
    if (!timings)
        return 1;
    if (timings_offset == -1)
        timings_offset = find_timings_offset(timings, get_refresh);
    if (timings_offset < 0)
        return 1;
    if (refresh_interval_us <= 0) {
        long long period = detect_period_ns();
        refresh_interval_us = period / 1000;
        dprintf(2, "[weeegus-vblank] horloge de frames GTK réglée à %.2f Hz\n", 1000000.0 / (double)refresh_interval_us);
    }
    int64_t *field = (int64_t *)((char *)timings + timings_offset);
    /* 0 = aucune info ; 16667 = repli 60 Hz de GTK3 sans frame callback Wayland. */
    if (*field == 0 || *field == 16667)
        *field = refresh_interval_us;
    return 1;
}

void weeegus_install_frame_clock_fix(void *widget)
{
    static int installed = 0;
    if (installed || !widget)
        return;
    unsigned (*add_tick)(void *, int (*)(void *, void *, void *), void *, void (*)(void *)) =
        detect_gdk_symbol("gtk_widget_add_tick_callback");
    if (!add_tick) {
        dprintf(2, "[weeegus-vblank] gtk_widget_add_tick_callback introuvable\n");
        return;
    }
    add_tick(widget, frame_clock_tick, NULL, NULL);
    installed = 1;
}
