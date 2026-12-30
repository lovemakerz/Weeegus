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
 * Depuis V0.5.33, sur Wayland (KDE/KWin), le rythme est en outre asservi aux
 * frames réelles du compositeur : une minuscule sous-surface témoin 1x1
 * transparente (sans entrée ni région opaque) reçoit les callbacks wl_surface.frame
 * du compositeur à la fréquence physique de l'écran. Le vblank émulé de WebKit et
 * l'horloge de frames GTK sont pilotés par ces frames, ce qui supprime la dérive de
 * phase des minuteurs logiciels au-delà de 120 Hz (144/165/240 Hz). La sous-surface
 * est mise en pause quand aucune animation n'est active. Hors Wayland ou si le
 * compositeur ne fournit pas de callbacks, l'ancien cadencement par minuteur reste
 * utilisé.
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
#include <sys/mman.h>
#include <sys/syscall.h>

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
static long long refresh_interval_us = 0;
static long long next_deadline_ns = 0;
static long long last_refresh_file_check_ns = 0;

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

/* Fréquence écrite par le processus principal (milli-Hz entiers, sans dépendance à la
 * locale) : le processus WebKit hérite du chemin et actualise son propre vblank quand on
 * déplace la fenêtre d'un écran à l'autre (ex. 144 Hz ↔ 240 Hz). */
static int read_refresh_mhz(void)
{
    const char *path = getenv("WEEGUS_VBLANK_REFRESH_FILE");
    if (!path || !*path)
        return 0;
    FILE *f = fopen(path, "rb");
    if (!f)
        return 0;
    char buf[64];
    size_t n = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    buf[n] = '\0';
    char *end = NULL;
    long mhz = strtol(buf, &end, 10);
    if (end == buf || mhz < 10000 || mhz > 1000000)
        return 0;
    return (int)mhz;
}

static long long period_from_mhz(int mhz)
{
    if (mhz < 10000 || mhz > 1000000)
        return 0;
    return (long long)(1000000000000.0 / (double)mhz + 0.5);
}

/* Relit le fichier partagé au plus toutes les 250 ms et met à jour période + horloge GTK.
 * Appelé avec state_lock verrouillé. */
static void maybe_refresh_from_file_locked(long long now)
{
    if (last_refresh_file_check_ns != 0 && now - last_refresh_file_check_ns < 250000000LL)
        return;
    last_refresh_file_check_ns = now;
    const char *override = getenv("WEEGUS_VBLANK_HZ");
    if (override && *override)
        return;
    int mhz = read_refresh_mhz();
    long long new_period = period_from_mhz(mhz);
    if (new_period > 0 && new_period != period_ns) {
        period_ns = new_period;
        refresh_interval_us = new_period / 1000;
        next_deadline_ns = 0;
        dprintf(2, "[weeegus-vblank] fréquence du moniteur : %.2f Hz (%d mHz)\n",
                (double)mhz / 1000.0, mhz);
    }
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
    long long file_period = period_from_mhz(read_refresh_mhz());
    if (file_period > 0)
        return file_period;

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
            void *monitors[2] = { NULL, NULL };
            if (display_get_primary_monitor)
                monitors[0] = display_get_primary_monitor(display);
            if (display_get_monitor)
                monitors[1] = display_get_monitor(display, 0);
            for (int i = 0; i < 2; i++) {
                if (!monitors[i] || monitors[i] == monitors[0] && i == 1)
                    continue;
                int mhz = monitor_get_refresh_rate(monitors[i]); /* milli-Hz, ex. 119989 */
                if (mhz > 0)
                    return (long long)(1.0e12 / (double)mhz + 0.5);
            }
        }
    }
    return 8333333LL; /* repli : 120 Hz */
}

/* Appelé par le processus principal dès que le moniteur de la fenêtre change. */
__attribute__((visibility("default")))
void weeegus_vblank_set_refresh(double hz)
{
    if (!(hz >= 10.0 && hz <= 1000.0))
        return;
    const char *override = getenv("WEEGUS_VBLANK_HZ");
    if (override && *override)
        return;
    long long period = (long long)(1000000000.0 / hz + 0.5);
    if (period <= 0)
        return;
    pthread_mutex_lock(&state_lock);
    if (period != period_ns) {
        period_ns = period;
        refresh_interval_us = period / 1000;
        next_deadline_ns = 0;
        dprintf(2, "[weeegus-vblank] fréquence du moniteur : %.2f Hz\n", hz);
    }
    pthread_mutex_unlock(&state_lock);
}

/* ---- 1bis) Horloge vsync Wayland (sous-surface témoin 1x1 transparente) ---- */
typedef void (*wl_callback_done_fn)(void *data, void *callback, unsigned int time_ms);
typedef struct { wl_callback_done_fn done; } wl_callback_listener;
typedef void (*wl_registry_global_fn)(void *data, void *registry, unsigned int name, const char *interface, unsigned int version);
typedef struct { wl_registry_global_fn global; void (*global_remove)(void *data, void *registry, unsigned int name); } wl_registry_listener;
typedef void (*wl_buffer_release_fn)(void *data, void *buffer);
typedef struct { wl_buffer_release_fn release; } wl_buffer_listener;

#define DUMMY_BUFFER_COUNT 8

static pthread_mutex_t wl_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t wl_cond = PTHREAD_COND_INITIALIZER;
static unsigned long wl_seq = 0;
static unsigned long dl_seq = 0;
static long long wl_last_cb_ns = 0;
static int wl_cb_seen = 0;
static long long dl_last_call_ns = 0;
static int wayland_state = 0; /* 0 init, 2 initialisation en cours, 1 actif, -1 indisponible */
static void *sync_clock = NULL;
static int sync_enabled = 0;
static int clock_frozen_by_us = 0;
static void (*sync_freeze)(void *) = NULL;
static void (*sync_thaw)(void *) = NULL;

static void *(*p_wl_marshal_flags)(void *, unsigned int, const void *, unsigned int, unsigned int, ...) = NULL;
static unsigned int (*p_wl_proxy_get_version)(void *) = NULL;
static int (*p_wl_proxy_add_listener)(void *, void (**)(void), void *) = NULL;
static void (*p_wl_proxy_destroy)(void *) = NULL;
static int (*p_wl_display_flush)(void *) = NULL;
static int (*p_wl_display_roundtrip)(void *) = NULL;
static const void *p_wl_callback_interface = NULL;
static const void *p_wl_registry_interface = NULL;
static const void *p_wl_compositor_interface = NULL;
static const void *p_wl_subcompositor_interface = NULL;
static const void *p_wl_shm_interface = NULL;
static const void *p_wl_surface_interface = NULL;
static const void *p_wl_subsurface_interface = NULL;
static const void *p_wl_shm_pool_interface = NULL;
static const void *p_wl_buffer_interface = NULL;

static void *(*p_gtk_widget_get_window)(void *) = NULL;
static void *(*p_gtk_widget_get_toplevel)(void *) = NULL;
static void *(*p_gdk_wayland_window_get_wl_surface)(void *) = NULL;
static void *(*p_gdk_wayland_display_get_wl_display)(void *) = NULL;
static void *(*p_gdk_window_get_display)(void *) = NULL;
static const char *(*p_g_type_name)(unsigned long) = NULL;
static void *(*p_gdk_window_get_frame_clock)(void *) = NULL;
static void *(*p_gdk_frame_clock_get_type)(void) = NULL;
static unsigned long (*p_g_signal_connect_data)(void *, const char *, void *, void *, void *, int) = NULL;
static unsigned int (*p_g_timeout_add)(unsigned int, int (*)(void *), void *) = NULL;
static unsigned int (*p_g_idle_add)(int (*)(void *), void *) = NULL;

static void *wl_display_ptr = NULL;
static void *dummy_parent_surface = NULL;
static void *wl_registry_ptr = NULL;
static void *wl_compositor_ptr = NULL;
static void *wl_subcompositor_ptr = NULL;
static void *wl_shm_ptr = NULL;
static void *dummy_surface = NULL;
static void *dummy_subsurface = NULL;
static void *dummy_pool = NULL;
static void *dummy_cb = NULL;
static void *dummy_buffers[DUMMY_BUFFER_COUNT];
static int dummy_busy[DUMMY_BUFFER_COUNT];
static int dummy_next_buffer = 0;
static void *dummy_mapping = NULL;
static int dummy_memfd = -1;
static wl_callback_listener wl_cb_listener = { NULL };
static wl_registry_listener registry_listener = { NULL, NULL };
static wl_buffer_listener buffer_listener = { NULL };

static int dummy_paused = 0;
static long long dummy_resume_ns = 0;

static int symbol_in_same_object(void *a, void *b)
{
    Dl_info info_a, info_b;
    if (!a || !b || !dladdr(a, &info_a) || !dladdr(b, &info_b))
        return 0;
    return info_a.dli_fbase && info_a.dli_fbase == info_b.dli_fbase;
}

static void dummy_arm_and_commit(void)
{
    if (!dummy_surface || !p_wl_marshal_flags || !p_wl_callback_interface || dummy_paused || wayland_state != 1)
        return;
    if (!dummy_cb) {
        void *cb = p_wl_marshal_flags(dummy_surface, 3, p_wl_callback_interface, 1, 0, NULL);
        if (cb && p_wl_proxy_add_listener(cb, (void (**)(void))&wl_cb_listener, NULL) == 0)
            dummy_cb = cb;
        else if (cb && p_wl_proxy_destroy)
            p_wl_proxy_destroy(cb);
    }
    int chosen = -1;
    for (int i = 0; i < DUMMY_BUFFER_COUNT; i++) {
        int idx = (dummy_next_buffer + i) % DUMMY_BUFFER_COUNT;
        if (!dummy_busy[idx]) { chosen = idx; break; }
    }
    if (chosen >= 0) {
        dummy_busy[chosen] = 1;
        dummy_next_buffer = (chosen + 1) % DUMMY_BUFFER_COUNT;
        p_wl_marshal_flags(dummy_surface, 1, NULL, 1, 0, dummy_buffers[chosen], (int)0, (int)0);
        p_wl_marshal_flags(dummy_surface, 2, NULL, 1, 0, (int)0, (int)0, (int)1, (int)1);
    }
    p_wl_marshal_flags(dummy_surface, 6, NULL, 1, 0);
    if (wl_display_ptr && p_wl_display_flush)
        p_wl_display_flush(wl_display_ptr);
}

static void dummy_frame_done(void *data, void *callback, unsigned int time_ms)
{
    (void)data; (void)time_ms;
    long long now = monotonic_ns();
    if (wayland_state != 1 || dummy_paused) {
        if (dummy_cb == callback) {
            if (p_wl_proxy_destroy) p_wl_proxy_destroy(callback);
            dummy_cb = NULL;
        }
        return;
    }
    pthread_mutex_lock(&wl_lock);
    wl_seq++;
    wl_last_cb_ns = now;
    wl_cb_seen = 1;
    pthread_cond_broadcast(&wl_cond);
    pthread_mutex_unlock(&wl_lock);
    sync_enabled = 1;
    if (clock_frozen_by_us && sync_clock && sync_thaw) {
        sync_thaw(sync_clock);
        clock_frozen_by_us = 0;
    }
    if (dummy_cb == callback) {
        if (p_wl_proxy_destroy) p_wl_proxy_destroy(callback);
        dummy_cb = NULL;
    }
    dummy_arm_and_commit();
}

static void dummy_buffer_release(void *data, void *buffer)
{
    (void)buffer;
    int idx = (int)(long)data;
    if (idx >= 0 && idx < DUMMY_BUFFER_COUNT)
        dummy_busy[idx] = 0;
}

static void registry_global(void *data, void *registry, unsigned int name, const char *interface, unsigned int version)
{
    (void)data; (void)version;
    if (!interface || !registry)
        return;
    if (!wl_compositor_ptr && strcmp(interface, "wl_compositor") == 0) {
        wl_compositor_ptr = p_wl_marshal_flags(registry, 0, p_wl_compositor_interface, 1, 0, name, "wl_compositor", 1u, NULL);
    } else if (!wl_subcompositor_ptr && strcmp(interface, "wl_subcompositor") == 0) {
        wl_subcompositor_ptr = p_wl_marshal_flags(registry, 0, p_wl_subcompositor_interface, 1, 0, name, "wl_subcompositor", 1u, NULL);
    } else if (!wl_shm_ptr && strcmp(interface, "wl_shm") == 0) {
        wl_shm_ptr = p_wl_marshal_flags(registry, 0, p_wl_shm_interface, 1, 0, name, "wl_shm", 1u, NULL);
    }
}

static void wayland_after_paint(void *clock, void *data)
{
    (void)data;
    if (!clock || sync_clock != clock || clock_frozen_by_us || !sync_freeze)
        return;
    long long now = monotonic_ns();
    long long last_call = __atomic_load_n(&dl_last_call_ns, __ATOMIC_RELAXED);
    if (sync_enabled && now - last_call < 50000000LL) {
        sync_freeze(sync_clock);
        clock_frozen_by_us = 1;
    }
}

static int wayland_watchdog_cb(void *unused)
{
    (void)unused;
    long long now = monotonic_ns();
    if (clock_frozen_by_us && sync_clock && sync_thaw) {
        long long last_cb;
        pthread_mutex_lock(&wl_lock);
        last_cb = wl_last_cb_ns;
        pthread_mutex_unlock(&wl_lock);
        long long last_call = __atomic_load_n(&dl_last_call_ns, __ATOMIC_RELAXED);
        /* Sécurité : si les frames ou l'animation s'arrêtent, on rend la main à
           l'horloge GTK libre pour ne jamais figer l'interface. */
        if (!last_cb || now - last_cb > 50000000LL || now - last_call > 50000000LL) {
            sync_thaw(sync_clock);
            clock_frozen_by_us = 0;
            sync_enabled = 0;
        }
    }
    if (wayland_state == 1) {
        long long last_call = __atomic_load_n(&dl_last_call_ns, __ATOMIC_RELAXED);
        if (!dummy_paused) {
            long long base = dummy_resume_ns;
            if (last_call > base) base = last_call;
            if (base && now - base > 250000000LL)
                dummy_paused = 1; /* plus d'animation : on arrête les commits témoins */
        } else if (last_call && now - last_call < 50000000LL) {
            dummy_paused = 0;
            dummy_resume_ns = now;
            dummy_arm_and_commit();
        }
    }
    return 1;
}

static int wayland_setup_idle(void *unused)
{
    (void)unused;
    if (wayland_state != 2 || !wl_display_ptr || !dummy_parent_surface)
        return 0;
    if (!p_wl_display_roundtrip || !p_wl_registry_interface || !p_wl_proxy_get_version) {
        dprintf(2, "[weeegus-vblank] symboles Wayland incomplets : synchronisation désactivée\n");
        wayland_state = -1;
        return 0;
    }
    registry_listener.global = registry_global;
    wl_cb_listener.done = dummy_frame_done;
    buffer_listener.release = dummy_buffer_release;
    wl_registry_ptr = p_wl_marshal_flags(wl_display_ptr, 1, p_wl_registry_interface, p_wl_proxy_get_version(wl_display_ptr), 0, NULL);
    if (!wl_registry_ptr || p_wl_proxy_add_listener(wl_registry_ptr, (void (**)(void))&registry_listener, NULL) != 0) {
        wayland_state = -1;
        return 0;
    }
    p_wl_display_roundtrip(wl_display_ptr);
    if (!wl_compositor_ptr || !wl_subcompositor_ptr || !wl_shm_ptr) {
        dprintf(2, "[weeegus-vblank] globals Wayland manquants : synchronisation désactivée\n");
        wayland_state = -1;
        return 0;
    }
    dummy_surface = p_wl_marshal_flags(wl_compositor_ptr, 0, p_wl_surface_interface, 1, 0, NULL);
    if (!dummy_surface) { wayland_state = -1; return 0; }
    /* région d'entrée vide + pas de région opaque */
    p_wl_marshal_flags(dummy_surface, 5, NULL, 1, 0, NULL);
    p_wl_marshal_flags(dummy_surface, 4, NULL, 1, 0, NULL);
    dummy_subsurface = p_wl_marshal_flags(wl_subcompositor_ptr, 1, p_wl_subsurface_interface, 1, 0, NULL, dummy_surface, dummy_parent_surface);
    if (!dummy_subsurface) { wayland_state = -1; return 0; }
    p_wl_marshal_flags(dummy_subsurface, 5, NULL, 1, 0); /* desync */
    p_wl_marshal_flags(dummy_subsurface, 1, NULL, 1, 0, (int)0, (int)0); /* position */
    dummy_memfd = (int)syscall(SYS_memfd_create, "weeegus-vblank", 1u);
    if (dummy_memfd < 0) { wayland_state = -1; return 0; }
    size_t pool_size = (size_t)DUMMY_BUFFER_COUNT * 4;
    if (ftruncate(dummy_memfd, (off_t)pool_size) != 0) { wayland_state = -1; return 0; }
    dummy_mapping = mmap(NULL, pool_size, PROT_READ | PROT_WRITE, MAP_SHARED, dummy_memfd, 0);
    if (dummy_mapping == MAP_FAILED) { dummy_mapping = NULL; wayland_state = -1; return 0; }
    memset(dummy_mapping, 0, pool_size);
    dummy_pool = p_wl_marshal_flags(wl_shm_ptr, 0, p_wl_shm_pool_interface, 1, 0, NULL, (int)dummy_memfd, (int)pool_size);
    if (!dummy_pool) { wayland_state = -1; return 0; }
    for (int i = 0; i < DUMMY_BUFFER_COUNT; i++) {
        dummy_buffers[i] = p_wl_marshal_flags(dummy_pool, 0, p_wl_buffer_interface, 1, 0, NULL, (int)(i * 4), (int)1, (int)1, (int)4, (unsigned int)0);
        dummy_busy[i] = 0;
        if (!dummy_buffers[i]) { wayland_state = -1; return 0; }
        p_wl_proxy_add_listener(dummy_buffers[i], (void (**)(void))&buffer_listener, (void *)(long)i);
    }
    wayland_state = 1;
    dummy_paused = 0;
    dummy_resume_ns = monotonic_ns();
    dummy_arm_and_commit();
    dprintf(2, "[weeegus-vblank] horloge vsync Wayland active (sous-surface témoin)\n");
    return 0;
}

static void wayland_sync_init(void *widget, void *clock_from_tick)
{
    if (wayland_state != 0)
        return;
    if (!p_gtk_widget_get_window || !p_gtk_widget_get_toplevel || !p_gdk_wayland_window_get_wl_surface || !p_gdk_window_get_display || !p_g_type_name || !p_gdk_window_get_frame_clock || !p_g_signal_connect_data || !p_g_timeout_add || !p_g_idle_add || !p_gdk_wayland_display_get_wl_display) {
        wayland_state = -1; return;
    }
    void *gdk_window = p_gtk_widget_get_window(widget);
    if (!gdk_window) return;
    void *display = p_gdk_window_get_display(gdk_window);
    if (!display) return;
    void *klass_disp = *(void **)display;
    if (!klass_disp) return;
    unsigned long gtype = *(unsigned long *)klass_disp;
    const char *type_name = p_g_type_name(gtype);
    if (!type_name || strstr(type_name, "Wayland") == NULL) { wayland_state = -1; return; }
    void *top = p_gtk_widget_get_toplevel(widget);
    void *top_gdkwin = top ? p_gtk_widget_get_window(top) : NULL;
    if (!top_gdkwin) top_gdkwin = gdk_window;
    void *parent_surface = p_gdk_wayland_window_get_wl_surface(top_gdkwin);
    void *wl_display = p_gdk_wayland_display_get_wl_display(display);
    void *clock = clock_from_tick ? clock_from_tick : p_gdk_window_get_frame_clock(gdk_window);
    if (!parent_surface || !wl_display || !clock) { wayland_state = -1; return; }
    void *klass = *(void **)clock;
    if (!klass) { wayland_state = -1; return; }
    void *freeze = *(void **)((char *)klass + 168);
    void *thaw = *(void **)((char *)klass + 176);
    if (!freeze || !thaw || freeze == thaw || !p_gdk_frame_clock_get_type
        || !symbol_in_same_object(freeze, (void *)p_gdk_frame_clock_get_type)
        || !symbol_in_same_object(thaw, (void *)p_gdk_frame_clock_get_type)) {
        dprintf(2, "[weeegus-vblank] horloge GTK incompatible : synchronisation Wayland désactivée\n");
        wayland_state = -1; return;
    }
    sync_clock = clock;
    sync_freeze = (void (*)(void *))freeze;
    sync_thaw = (void (*)(void *))thaw;
    wl_display_ptr = wl_display;
    dummy_parent_surface = parent_surface;
    registry_listener.global = registry_global;
    wl_cb_listener.done = dummy_frame_done;
    buffer_listener.release = dummy_buffer_release;
    if (!p_g_signal_connect_data(clock, "after-paint", (void *)wayland_after_paint, NULL, NULL, 0)) {
        wayland_state = -1; return;
    }
    p_g_timeout_add(15, wayland_watchdog_cb, NULL);
    wayland_state = 2;
    p_g_idle_add(wayland_setup_idle, NULL);
}

static int wayland_wait_next_frame(long long timeout_ns)
{
    int got = 0;
    if (wayland_state != 1) return 0;
    long long now = monotonic_ns();
    pthread_mutex_lock(&wl_lock);
    int recent = wl_cb_seen && (now - wl_last_cb_ns) < 250000000LL;
    if (recent) {
        if (wl_seq == dl_seq) {
            struct timespec until;
            clock_gettime(CLOCK_REALTIME, &until);
            long long add = timeout_ns > 0 ? timeout_ns : 12500000LL;
            until.tv_sec += (time_t)(add / 1000000000LL);
            until.tv_nsec += (long)(add % 1000000000LL);
            if (until.tv_nsec >= 1000000000L) { until.tv_sec += 1; until.tv_nsec -= 1000000000L; }
            while (wl_seq == dl_seq && wl_cb_seen) {
                int rc = pthread_cond_timedwait(&wl_cond, &wl_lock, &until);
                if (rc == ETIMEDOUT) break;
            }
        }
        if (wl_seq != dl_seq) { dl_seq = wl_seq; got = 1; }
        else { wl_cb_seen = 0; }
    }
    pthread_mutex_unlock(&wl_lock);
    return got;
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
            if (period_ns <= 0)
                period_ns = detect_period_ns();
            if (period_ns <= 0)
                period_ns = 8333333LL;
            refresh_interval_us = period_ns / 1000;
            next_deadline_ns = 0;
            last_refresh_file_check_ns = monotonic_ns();
            dprintf(2, "[weeegus-vblank] drmWaitVBlank indisponible : vblank logiciel à %.2f Hz\n",
                    1000000000.0 / (double)period_ns);
        }
    }
    if (probed) {
        maybe_refresh_from_file_locked(monotonic_ns());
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

    /* Wayland : suit les frames réelles du compositeur (pas de dérive de phase
       entre le minuteur logiciel et l'affichage 144/240 Hz). Si aucun callback
       n'arrive (X11, fenêtre masquée, compositeur silencieux), retombe sur le
       minuteur à la fréquence du moniteur. */
    if (!is_probe) {
        __atomic_store_n(&dl_last_call_ns, monotonic_ns(), __ATOMIC_RELAXED);
        if (wayland_state == 1) {
            long long timeout = period * 2;
            if (timeout < 12500000LL) timeout = 12500000LL;
            if (timeout > 33000000LL) timeout = 33000000LL;
            if (wayland_wait_next_frame(timeout)) {
                if (vbl) vbl->reply.sequence = 1;
                return 0;
            }
            /* Le timeout du callback a pu dépasser la deadline du minuteur :
               recale une échéance future pour éviter une rafale de rattrapage. */
            long long now_after = monotonic_ns();
            if (target < now_after + period / 2)
                target = now_after + period;
        }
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
    if (wayland_state == 0) {
        static int symbols_resolved = 0;
        if (!symbols_resolved) {
            symbols_resolved = 1;
            p_gtk_widget_get_window = detect_gdk_symbol("gtk_widget_get_window");
            p_gtk_widget_get_toplevel = detect_gdk_symbol("gtk_widget_get_toplevel");
            p_gdk_wayland_window_get_wl_surface = detect_gdk_symbol("gdk_wayland_window_get_wl_surface");
            p_gdk_wayland_display_get_wl_display = detect_gdk_symbol("gdk_wayland_display_get_wl_display");
            p_gdk_window_get_display = detect_gdk_symbol("gdk_window_get_display");
            *(void **)(&p_g_type_name) = dlsym(RTLD_DEFAULT, "g_type_name");
            p_gdk_window_get_frame_clock = detect_gdk_symbol("gdk_window_get_frame_clock");
            p_gdk_frame_clock_get_type = detect_gdk_symbol("gdk_frame_clock_get_type");
            *(void **)(&p_g_signal_connect_data) = dlsym(RTLD_DEFAULT, "g_signal_connect_data");
            *(void **)(&p_g_timeout_add) = dlsym(RTLD_DEFAULT, "g_timeout_add");
            *(void **)(&p_g_idle_add) = dlsym(RTLD_DEFAULT, "g_idle_add");
            void *wl_lib = dlopen("libwayland-client.so.0", RTLD_LAZY | RTLD_NOLOAD);
            if (!wl_lib) wl_lib = dlopen("libwayland-client.so.0", RTLD_LAZY);
            if (wl_lib) {
                *(void **)(&p_wl_marshal_flags) = dlsym(wl_lib, "wl_proxy_marshal_flags");
                *(void **)(&p_wl_proxy_get_version) = dlsym(wl_lib, "wl_proxy_get_version");
                *(void **)(&p_wl_proxy_add_listener) = dlsym(wl_lib, "wl_proxy_add_listener");
                *(void **)(&p_wl_proxy_destroy) = dlsym(wl_lib, "wl_proxy_destroy");
                *(void **)(&p_wl_display_flush) = dlsym(wl_lib, "wl_display_flush");
                *(void **)(&p_wl_display_roundtrip) = dlsym(wl_lib, "wl_display_roundtrip");
                p_wl_callback_interface = dlsym(wl_lib, "wl_callback_interface");
                p_wl_registry_interface = dlsym(wl_lib, "wl_registry_interface");
                p_wl_compositor_interface = dlsym(wl_lib, "wl_compositor_interface");
                p_wl_subcompositor_interface = dlsym(wl_lib, "wl_subcompositor_interface");
                p_wl_shm_interface = dlsym(wl_lib, "wl_shm_interface");
                p_wl_surface_interface = dlsym(wl_lib, "wl_surface_interface");
                p_wl_subsurface_interface = dlsym(wl_lib, "wl_subsurface_interface");
                p_wl_shm_pool_interface = dlsym(wl_lib, "wl_shm_pool_interface");
                p_wl_buffer_interface = dlsym(wl_lib, "wl_buffer_interface");
            }
        }
        wayland_sync_init(widget, clock);
    }
    void *timings = get_timings(clock);
    if (!timings)
        return 1;
    if (timings_offset == -1)
        timings_offset = find_timings_offset(timings, get_refresh);
    if (timings_offset < 0)
        return 1;
    long long interval_us;
    pthread_mutex_lock(&state_lock);
    maybe_refresh_from_file_locked(monotonic_ns());
    if (refresh_interval_us <= 0) {
        if (period_ns <= 0)
            period_ns = detect_period_ns();
        if (period_ns <= 0)
            period_ns = 8333333LL;
        refresh_interval_us = period_ns / 1000;
        dprintf(2, "[weeegus-vblank] horloge de frames GTK réglée à %.2f Hz\n",
                1000000.0 / (double)refresh_interval_us);
    }
    interval_us = refresh_interval_us;
    pthread_mutex_unlock(&state_lock);
    if (interval_us <= 0)
        return 1;
    int64_t *field = (int64_t *)((char *)timings + timings_offset);
    /* Toujours refléter la fréquence du moniteur courant (déplacement 144 ↔ 240 Hz). */
    *field = interval_us;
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
