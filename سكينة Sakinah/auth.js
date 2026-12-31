/* ==========================================
   SAKINAH | AUTHENTICATION & CLOUD SYNC
   Offline-first | Automatic background sync
========================================== */

(() => {
    "use strict";

    /* ==========================================
       CONFIGURATION
    ========================================== */

    const STORAGE_KEY = "sakinah_data_v1";
    const GUEST_KEY = "sakinah_guest_data_v1";
    const OWNER_KEY = "sakinah_storage_owner_v1";

    const EVENTS_TABLE = "user_events";
    const DATA_TABLE = "user_data";

    const PAGE_SIZE = 500;
    const SYNC_DELAY = 1800;

    const client =
        typeof supabaseClient !== "undefined"
            ? supabaseClient
            : null;

    let currentUser = null;
    let syncTimer = null;
    let isSyncing = false;
    let syncPending = false;
    let isApplyingCloudData = false;
    let authMode = "login";
    let lastLoadedUserId = null;

    /* ==========================================
       STORAGE HELPERS
    ========================================== */

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function readJSON(key) {
        try {
            const value = localStorage.getItem(key);
            return value ? JSON.parse(value) : null;
        } catch (error) {
            console.error("Storage read error:", error);
            return null;
        }
    }

    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            console.error("Storage write error:", error);
            return false;
        }
    }

    function emptyData() {
        return {
            favorites: [],
            progress: {},
            total: 0,
            lastDate: "",
            tasbeeh: {
                selectedDhikr: "subhanallah",
                target: 33,
                counts: {}
            },
            pendingEvents: []
        };
    }

    function readLocalData() {
        return readJSON(STORAGE_KEY) || emptyData();
    }

    function writeLocalData(data) {
        try {
            isApplyingCloudData = true;

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(data)
            );

            return true;
        } catch (error) {
            console.error("Local save error:", error);
            return false;
        } finally {
            isApplyingCloudData = false;
        }
    }

    function accountStorageKey(userId) {
        return `sakinah_user_${userId}_data_v1`;
    }

    function saveCurrentStorage() {
        const data = readLocalData();

        if (currentUser) {
            return writeJSON(
                accountStorageKey(currentUser.id),
                data
            );
        }

        return writeJSON(GUEST_KEY, data);
    }

    function switchStorage(nextUser) {
        const previousUser = currentUser;
        const currentData = readLocalData();

        if (previousUser) {
            writeJSON(
                accountStorageKey(previousUser.id),
                currentData
            );
        } else {
            writeJSON(GUEST_KEY, currentData);
        }

        let nextData = null;

        if (nextUser) {
            const key = accountStorageKey(nextUser.id);

            nextData = readJSON(key);

            if (!nextData) {
                const owner = localStorage.getItem(OWNER_KEY);

                if (!owner) {
                    nextData = currentData;

                    if (writeJSON(key, nextData)) {
                        localStorage.setItem(
                            OWNER_KEY,
                            nextUser.id
                        );
                    }
                }
            }

            if (!nextData) {
                nextData = emptyData();
            }
        } else {
            nextData =
                readJSON(GUEST_KEY) || emptyData();
        }

        writeLocalData(nextData);
    }

    function loadInitialGuestData() {
        const guestData = readJSON(GUEST_KEY);

        if (guestData) {
            writeLocalData(guestData);
            return;
        }

        const owner = localStorage.getItem(OWNER_KEY);

        if (!owner) {
            const legacyData = readLocalData();

            writeJSON(GUEST_KEY, legacyData);
            writeLocalData(legacyData);
        } else {
            writeLocalData(emptyData());
        }
    }

    /* ==========================================
       DATA NORMALIZATION
    ========================================== */

    function normalizeData(data) {
        const result =
            data && typeof data === "object"
                ? clone(data)
                : emptyData();

        result.favorites =
            Array.isArray(result.favorites)
                ? result.favorites
                : [];

        result.progress =
            result.progress &&
            typeof result.progress === "object"
                ? result.progress
                : {};

        result.total = Math.max(
            0,
            Number(result.total) || 0
        );

        result.lastDate =
            typeof result.lastDate === "string"
                ? result.lastDate
                : "";

        result.tasbeeh =
            result.tasbeeh &&
            typeof result.tasbeeh === "object"
                ? result.tasbeeh
                : {};

        result.tasbeeh.counts =
            result.tasbeeh.counts &&
            typeof result.tasbeeh.counts === "object"
                ? result.tasbeeh.counts
                : {};

        result.tasbeeh.selectedDhikr =
            result.tasbeeh.selectedDhikr ||
            "subhanallah";

        result.tasbeeh.target = Math.max(
            1,
            Number(result.tasbeeh.target) || 33
        );

        result.pendingEvents =
            Array.isArray(result.pendingEvents)
                ? result.pendingEvents
                : [];

        return result;
    }

    function normalizeRecord(record) {
        if (typeof record === "number") {
            return {
                count: Math.max(0, record),
                target: 33,
                notified: false
            };
        }

        record = record || {};

        return {
            ...record,
            count: Math.max(
                0,
                Number(record.count) || 0
            ),
            target: Math.max(
                1,
                Number(record.target) || 33
            ),
            notified: Boolean(record.notified)
        };
    }

    /* ==========================================
       LEGACY BASELINE
    ========================================== */

    function subtractPendingEvents(data) {
        const result = normalizeData(data);

        const events = result.pendingEvents;

        events.forEach(event => {
            if (!event || !event.event_date) return;

            const date = event.event_date;
            const itemId = String(event.item_id || "");

            if (itemId.startsWith("reset:")) {
                return;
            }

            if (
                event.event_type !== "azkar" &&
                event.event_type !== "tasbeeh"
            ) {
                return;
            }

            if (result.progress[date]) {
                const key =
                    event.event_type === "tasbeeh"
                        ? `tasbeeh_${itemId}`
                        : itemId;

                const current =
                    Number(result.progress[date][key]) || 0;

                result.progress[date][key] =
                    Math.max(0, current - 1);
            }

            result.total = Math.max(
                0,
                result.total - 1
            );
        });

        const tasbeehIds = new Set(
            events
                .filter(event =>
                    event.event_type === "tasbeeh"
                )
                .map(event => eventDhikrId(event))
        );

        tasbeehIds.forEach(id => {
            const related = uniqueEvents(
                events.filter(event =>
                    event.event_type === "tasbeeh" &&
                    eventDhikrId(event) === id
                )
            );

            const lastReset = related.reduce(
                (last, event, index) =>
                    eventIsReset(event) ? index : last,
                -1
            );

            const record = normalizeRecord(
                result.tasbeeh.counts[id]
            );

            if (lastReset >= 0) {
                record.count = 0;
            } else {
                const increments = related.filter(
                    event => !eventIsReset(event)
                ).length;

                record.count = Math.max(
                    0,
                    record.count - increments
                );
            }

            result.tasbeeh.counts[id] = record;
        });

        return result;
    }

    function mergeLegacyData(local, cloud) {
        local = normalizeData(local);
        cloud = normalizeData(cloud);

        local = subtractPendingEvents(local);

        const baseline = {
            favorites: [
                ...new Set([
                    ...cloud.favorites,
                    ...local.favorites
                ])
            ],

            progress: {},

            total: Math.max(
                cloud.total,
                local.total
            ),

            lastDate:
                local.lastDate ||
                cloud.lastDate ||
                "",

            tasbeeh: {
                selectedDhikr:
                    local.tasbeeh.selectedDhikr ||
                    cloud.tasbeeh.selectedDhikr,

                target:
                    local.tasbeeh.target ||
                    cloud.tasbeeh.target,

                counts: {}
            }
        };

        const dates = new Set([
            ...Object.keys(local.progress),
            ...Object.keys(cloud.progress)
        ]);

        dates.forEach(date => {
            const localDay = local.progress[date] || {};
            const cloudDay = cloud.progress[date] || {};

            const day = {};

            const ids = new Set([
                ...Object.keys(localDay),
                ...Object.keys(cloudDay)
            ]);

            ids.forEach(id => {
                day[id] = Math.max(
                    0,
                    Number(localDay[id]) || 0,
                    Number(cloudDay[id]) || 0
                );
            });

            baseline.progress[date] = day;
        });

        const counterIds = new Set([
            ...Object.keys(local.tasbeeh.counts),
            ...Object.keys(cloud.tasbeeh.counts)
        ]);

        counterIds.forEach(id => {
            const a = normalizeRecord(
                local.tasbeeh.counts[id]
            );

            const b = normalizeRecord(
                cloud.tasbeeh.counts[id]
            );

            baseline.tasbeeh.counts[id] = {
                count: Math.max(a.count, b.count),
                target: a.target || b.target || 33,
                notified: a.notified || b.notified
            };
        });

        return baseline;
    }

    /* ==========================================
       EVENT HELPERS
    ========================================== */

    function eventIsReset(event) {
        return String(event.item_id || "")
            .startsWith("reset:");
    }

    function eventDhikrId(event) {
        return String(event.item_id || "")
            .replace(/^reset:/, "");
    }

    function uniqueEvents(events) {
        const map = new Map();

        events.forEach(event => {
            if (!event || !event.event_id) return;

            map.set(event.event_id, event);
        });

        return [...map.values()].sort((a, b) => {
            const timeA = new Date(
                a.created_at || 0
            ).getTime();

            const timeB = new Date(
                b.created_at || 0
            ).getTime();

            if (timeA !== timeB) {
                return timeA - timeB;
            }

            return String(a.event_id).localeCompare(
                String(b.event_id)
            );
        });
    }

    /* ==========================================
       APPLY EVENTS TO BASELINE
    ========================================== */

    function deriveData(
        baseline,
        events,
        pendingEvents = []
    ) {
        const result = normalizeData(baseline);

        result.syncBaseline = clone(baseline);

        result.progress = clone(
            baseline.progress || {}
        );

        result.tasbeeh = {
            ...baseline.tasbeeh,
            counts: {}
        };

        Object.entries(
            baseline.tasbeeh?.counts || {}
        ).forEach(([id, record]) => {
            result.tasbeeh.counts[id] =
                normalizeRecord(record);
        });

        const allEvents = uniqueEvents(events);

        let eventTotal = 0;

        allEvents.forEach(event => {
            if (
                event.event_type !== "azkar" &&
                event.event_type !== "tasbeeh"
            ) {
                return;
            }

            const id = eventDhikrId(event);

            if (!id || !event.event_date) return;

            const date = event.event_date;

            if (!result.progress[date]) {
                result.progress[date] = {};
            }

            if (eventIsReset(event)) {
                const record = normalizeRecord(
                    result.tasbeeh.counts[id]
                );

                record.count = 0;
                record.notified = false;

                result.tasbeeh.counts[id] = record;

                return;
            }

            const progressKey =
                event.event_type === "tasbeeh"
                    ? `tasbeeh_${id}`
                    : id;

            result.progress[date][progressKey] =
                (
                    Number(
                        result.progress[date][progressKey]
                    ) || 0
                ) + 1;

            eventTotal++;

            if (event.event_type === "tasbeeh") {
                const record = normalizeRecord(
                    result.tasbeeh.counts[id]
                );

                record.count++;

                result.tasbeeh.counts[id] = record;
            }
        });

        result.total =
            Math.max(
                0,
                Number(baseline.total) || 0
            ) + eventTotal;

        result.pendingEvents = pendingEvents;

        return result;
    }

    /* ==========================================
       CLOUD EVENT READING
    ========================================== */

    async function fetchAllEvents() {
        const events = [];
        let start = 0;

        while (true) {
            const { data, error } = await client
                .from(EVENTS_TABLE)
                .select(
                    "event_id,user_id,event_date,event_type,item_id,created_at"
                )
                .eq("user_id", currentUser.id)
                .order("created_at", {
                    ascending: true
                })
                .range(
                    start,
                    start + PAGE_SIZE - 1
                );

            if (error) throw error;

            if (data && data.length) {
                events.push(...data);
            }

            if (!data || data.length < PAGE_SIZE) {
                break;
            }

            start += PAGE_SIZE;
        }

        return events;
    }

    /* ==========================================
       UPLOAD PENDING EVENTS
    ========================================== */

    async function uploadPendingEvents(pendingEvents) {
        if (!pendingEvents.length) {
            return [];
        }

        const rows = pendingEvents.map(event => ({
            event_id: event.event_id,
            user_id: currentUser.id,
            event_date: event.event_date,
            event_type: event.event_type,
            item_id: event.item_id,
            created_at: event.created_at
        }));

        const { error } = await client
            .from(EVENTS_TABLE)
            .upsert(rows, {
                onConflict: "event_id",
                ignoreDuplicates: true
            });

        if (error) throw error;

        return pendingEvents.map(
            event => event.event_id
        );
    }

    /* ==========================================
       CLOUD BASELINE
    ========================================== */

    async function getCloudRecord() {
        const { data, error } = await client
            .from(DATA_TABLE)
            .select("data")
            .eq("user_id", currentUser.id)
            .maybeSingle();

        if (error) throw error;

        return data?.data || {};
    }

    async function saveCloudRecord(data) {
        const { error } = await client
            .from(DATA_TABLE)
            .upsert(
                {
                    user_id: currentUser.id,
                    data,
                    updated_at: new Date().toISOString()
                },
                {
                    onConflict: "user_id"
                }
            );

        if (error) throw error;
    }

    async function getOrCreateBaseline(
        localData,
        cloudData
    ) {
        if (
            cloudData.syncBaseline &&
            typeof cloudData.syncBaseline === "object"
        ) {
            return cloudData.syncBaseline;
        }

        const baseline = mergeLegacyData(
            localData,
            cloudData
        );

        await saveCloudRecord({
            ...cloudData,
            syncBaseline: baseline
        });

        return baseline;
    }

    /* ==========================================
       MAIN CLOUD SYNC
       Background only - no user-facing status
    ========================================== */

    async function syncWithCloud() {
        if (!currentUser || !client) return;

        if (!navigator.onLine) {
            return;
        }

        if (isSyncing) {
            syncPending = true;
            return;
        }

        isSyncing = true;

        const syncingUserId = currentUser.id;

        try {
            const localData = normalizeData(
                readLocalData()
            );

            const pending = [
                ...localData.pendingEvents
            ];

            const cloudData = await getCloudRecord();

            if (
                !currentUser ||
                currentUser.id !== syncingUserId
            ) {
                return;
            }

            const baseline = await getOrCreateBaseline(
                localData,
                cloudData
            );

            const uploadedIds =
                await uploadPendingEvents(pending);

            const uploadedSet = new Set(uploadedIds);

            const remainingPending = pending.filter(
                event => !uploadedSet.has(event.event_id)
            );

            const remoteEvents = await fetchAllEvents();

            const allEvents = uniqueEvents(remoteEvents);

            const mergedBaseline = {
                ...baseline,

                favorites: [
                    ...new Set([
                        ...(baseline.favorites || []),
                        ...(localData.favorites || [])
                    ])
                ],

                lastDate:
                    localData.lastDate ||
                    baseline.lastDate ||
                    "",

                tasbeeh: {
                    ...baseline.tasbeeh,
                    ...localData.tasbeeh,

                    counts: {
                        ...(baseline.tasbeeh?.counts || {})
                    }
                }
            };

            const finalData = deriveData(
                mergedBaseline,
                allEvents,
                remainingPending
            );

            if (
                !currentUser ||
                currentUser.id !== syncingUserId
            ) {
                return;
            }

            await saveCloudRecord({
                ...cloudData,

                favorites: mergedBaseline.favorites,

                lastDate: mergedBaseline.lastDate,

                tasbeeh: {
                    selectedDhikr:
                        mergedBaseline.tasbeeh.selectedDhikr,

                    target:
                        mergedBaseline.tasbeeh.target
                },

                syncBaseline: mergedBaseline
            });

            if (
                !currentUser ||
                currentUser.id !== syncingUserId
            ) {
                return;
            }

            writeLocalData(finalData);

            saveCurrentStorage();

            refreshApplication();

        } catch (error) {
            console.error("Background sync error:", error);

        } finally {
            isSyncing = false;

            if (syncPending) {
                syncPending = false;

                if (currentUser) {
                    scheduleSync();
                }
            }
        }
    }

    /* ==========================================
       CLOUD LOAD
    ========================================== */

    async function loadCloudData() {
        if (!currentUser) return;

        const loadingUserId = currentUser.id;

        try {
            const localData = normalizeData(
                readLocalData()
            );

            const cloudData = await getCloudRecord();

            if (
                !currentUser ||
                currentUser.id !== loadingUserId
            ) {
                return;
            }

            await getOrCreateBaseline(
                localData,
                cloudData
            );

            await syncWithCloud();

            if (
                currentUser &&
                currentUser.id === loadingUserId
            ) {
                refreshApplication();
            }

        } catch (error) {
            console.error(
                "Cloud loading error:",
                error
            );
        }
    }

    /* ==========================================
       AUTOMATIC SYNC
    ========================================== */

    function scheduleSync() {
        if (
            !currentUser ||
            isApplyingCloudData
        ) {
            return;
        }

        clearTimeout(syncTimer);

        syncTimer = setTimeout(() => {
            syncWithCloud();
        }, SYNC_DELAY);
    }

    window.addEventListener(
        "sakinah:data-changed",
        () => {
            if (currentUser) {
                scheduleSync();
            }
        }
    );

    /* ==========================================
       ONLINE / OFFLINE
    ========================================== */

    window.addEventListener("online", () => {
        if (currentUser) {
            syncWithCloud();
        }
    });

    window.addEventListener("offline", () => {
        // Local data remains available offline.
    });

    /* ==========================================
       AUTH STYLES
    ========================================== */

    function addAuthStyles() {
        if (
            document.getElementById("sakinahAuthStyles")
        ) {
            return;
        }

        const style = document.createElement("style");

        style.id = "sakinahAuthStyles";

        style.textContent = `
            .sakinah-auth-overlay {
                position: fixed;
                inset: 0;
                z-index: 9999;
                background: rgba(35,47,38,.35);
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 18px;
            }

            .sakinah-auth-modal {
                width: 100%;
                max-width: 390px;
                max-height: 90vh;
                overflow-y: auto;
                background: #f8f7f1;
                border-radius: 23px;
                padding: 25px 21px;
                box-shadow: 0 15px 50px rgba(0,0,0,.12);
                position: relative;
            }

            .sakinah-auth-close {
                position: absolute;
                top: 14px;
                left: 15px;
                width: 32px;
                height: 32px;
                border: none;
                border-radius: 50%;
                background: #e9eee8;
                color: #435c4b;
                font-size: 19px;
                cursor: pointer;
            }

            .sakinah-auth-heading {
                text-align: center;
                margin: 12px 0 23px;
            }

            .sakinah-auth-heading h2 {
                color: #354b3b;
                font-size: 23px;
                margin-bottom: 8px;
            }

            .sakinah-auth-heading p {
                color: #7c877d;
                font-size: 13px;
                line-height: 1.8;
            }

            .sakinah-auth-form label {
                display: block;
                color: #435c4b;
                font-size: 13px;
                margin-bottom: 8px;
            }

            .sakinah-auth-input {
                width: 100%;
                box-sizing: border-box;
                padding: 13px 14px;
                margin-bottom: 15px;
                border: 1px solid #e2e5dc;
                border-radius: 12px;
                background: white;
                color: #354b3b;
                font-family: inherit;
                font-size: 14px;
                outline: none;
            }

            .sakinah-auth-input:focus {
                border-color: #78917d;
            }

            .sakinah-auth-primary {
                width: 100%;
                padding: 14px;
                border: none;
                border-radius: 13px;
                background: #435c4b;
                color: white;
                font-family: inherit;
                font-size: 14px;
                cursor: pointer;
                margin-top: 5px;
            }

            .sakinah-auth-primary:disabled {
                opacity: .6;
                cursor: wait;
            }

            .sakinah-auth-secondary {
                width: 100%;
                border: none;
                background: transparent;
                color: #617a67;
                font-family: inherit;
                font-size: 13px;
                padding: 13px 5px 0;
                cursor: pointer;
            }

            .sakinah-auth-message {
                margin-top: 14px;
                padding: 11px;
                border-radius: 11px;
                background: #e9eee8;
                color: #435c4b;
                font-size: 12px;
                line-height: 1.8;
                text-align: center;
                display: none;
            }

            .sakinah-auth-message.error {
                background: #f8e9e6;
                color: #9b5147;
            }

            .sakinah-account-info {
                text-align: center;
                padding: 10px 0;
            }

            .sakinah-account-email {
                direction: ltr;
                display: block;
                color: #7c877d;
                font-size: 13px;
                margin: 12px 0 20px;
                overflow-wrap: anywhere;
            }

            .sakinah-auth-danger {
                background: #f3e8e5;
                color: #9b5147;
                margin-top: 10px;
            }

            .sakinah-account-name {
                color: #435c4b;
                font-size: 18px;
                display: block;
                margin: 12px 0 5px;
            }

            .sakinah-greeting {
                color: #435c4b;
                font-size: 14px;
                font-weight: 600;
                text-align: center;
                direction: rtl;
                padding: 8px 12px;
                white-space: nowrap;
            }
        `;

        document.head.appendChild(style);
    }

    /* ==========================================
       MODAL
    ========================================== */

    function createModal() {
        if (
            document.getElementById("sakinahAuthOverlay")
        ) {
            return;
        }

        const overlay = document.createElement("div");

        overlay.id = "sakinahAuthOverlay";
        overlay.className = "sakinah-auth-overlay";
        overlay.hidden = true;

        overlay.innerHTML = `
            <div
                class="sakinah-auth-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="sakinahAuthTitle"
            >
                <button
                    type="button"
                    class="sakinah-auth-close"
                    id="sakinahAuthClose"
                    aria-label="إغلاق"
                >×</button>

                <div id="sakinahAuthContent"></div>
            </div>
        `;

        document.body.appendChild(overlay);

        overlay.addEventListener("click", event => {
            if (event.target === overlay) {
                closeModal();
            }
        });

        document.getElementById("sakinahAuthClose")
            .addEventListener("click", closeModal);
    }

    function openModal() {
        createModal();

        const overlay = document.getElementById(
            "sakinahAuthOverlay"
        );

        if (!overlay) return;

        overlay.hidden = false;

        authMode = currentUser
            ? "account"
            : "login";

        renderAuthScreen();
    }

    function closeModal() {
        const overlay = document.getElementById(
            "sakinahAuthOverlay"
        );

        if (overlay) {
            overlay.hidden = true;
        }
    }

    /* ==========================================
       AUTH MESSAGES
    ========================================== */

    function setAuthMessage(
        message,
        isError = false
    ) {
        const element = document.getElementById(
            "sakinahAuthMessage"
        );

        if (!element) return;

        element.textContent = message;
        element.style.display = "block";

        element.classList.toggle(
            "error",
            isError
        );
    }

    /* ==========================================
       USER NAME
    ========================================== */

    function getUserName(user) {
        const metadata = user?.user_metadata || {};

        return (
            metadata.full_name ||
            metadata.display_name ||
            user?.email?.split("@")[0] ||
            "صديق سَكينة"
        );
    }

    /* ==========================================
       GREETING
    ========================================== */

    function renderGreeting() {
        let greeting = document.getElementById(
            "sakinahGreeting"
        );

        const profileButton = document.getElementById(
            "profileButton"
        );

        if (!currentUser) {
            greeting?.remove();
            return;
        }

        if (
            !greeting &&
            profileButton?.parentElement
        ) {
            greeting = document.createElement("div");

            greeting.id = "sakinahGreeting";
            greeting.className = "sakinah-greeting";

            profileButton.parentElement.insertBefore(
                greeting,
                profileButton
            );
        }

        if (greeting) {
            greeting.textContent =
                `مرحبًا، ${getUserName(currentUser)}`;
        }
    }

    /* ==========================================
       AUTH SCREEN
    ========================================== */

    function renderAuthScreen() {
        const content = document.getElementById(
            "sakinahAuthContent"
        );

        if (!content) return;

        /* ======================================
           EXISTING ACCOUNT
        ====================================== */

        if (currentUser) {
            const name = getUserName(currentUser);

            content.innerHTML = `
                <div class="sakinah-auth-heading">
                    <h2 id="sakinahAuthTitle">حسابك في سَكينة</h2>
                    <p>أهلًا بك في مساحتك للذكر والطمأنينة.</p>
                </div>

                <div class="sakinah-account-info">
                    <strong class="sakinah-account-name">
                        مرحبًا، ${escapeHTML(name)}
                    </strong>

                    <span>البريد الإلكتروني</span>

                    <strong class="sakinah-account-email">
                        ${escapeHTML(currentUser.email || "")}
                    </strong>

                    <form
                        id="sakinahProfileForm"
                        class="sakinah-auth-form"
                    >
                        <label for="sakinahEditName">
                            تعديل الاسم
                        </label>

                        <input
                            class="sakinah-auth-input"
                            id="sakinahEditName"
                            type="text"
                            value="${escapeHTML(name)}"
                            placeholder="اكتب اسمك"
                            maxlength="60"
                            autocomplete="name"
                            required
                        >

                        <button
                            type="submit"
                            class="sakinah-auth-primary"
                            id="sakinahSaveName"
                        >حفظ الاسم</button>
                    </form>

                    <div
                        class="sakinah-auth-message"
                        id="sakinahAuthMessage"
                        role="status"
                    ></div>

                    <button
                        type="button"
                        class="sakinah-auth-primary sakinah-auth-danger"
                        id="sakinahLogout"
                    >تسجيل الخروج</button>
                </div>
            `;

            document.getElementById("sakinahProfileForm")
                .addEventListener(
                    "submit",
                    saveProfileName
                );

            document.getElementById("sakinahLogout")
                .addEventListener("click", logout);

            return;
        }

        /* ======================================
           LOGIN / SIGNUP
        ====================================== */

        content.innerHTML = `
            <div class="sakinah-auth-heading">
                <h2 id="sakinahAuthTitle">أهلًا بك في سَكينة</h2>

                <p>
                    ${
                        authMode === "signup"
                            ? "أنشئ حسابًا لحفظ إنجازاتك ومتابعة رحلتك."
                            : "سجّل الدخول لمتابعة رحلتك في الذكر."
                    }
                </p>
            </div>

            <form
                class="sakinah-auth-form"
                id="sakinahAuthForm"
            >
                ${
                    authMode === "signup"
                        ? `
                            <label for="sakinahName">الاسم</label>

                            <input
                                class="sakinah-auth-input"
                                id="sakinahName"
                                type="text"
                                placeholder="اكتب اسمك"
                                autocomplete="name"
                                maxlength="60"
                                required
                            >
                        `
                        : ""
                }

                <label for="sakinahEmail">
                    البريد الإلكتروني
                </label>

                <input
                    class="sakinah-auth-input"
                    id="sakinahEmail"
                    type="email"
                    placeholder="example@email.com"
                    autocomplete="email"
                    required
                >

                <label for="sakinahPassword">
                    كلمة المرور
                </label>

                <input
                    class="sakinah-auth-input"
                    id="sakinahPassword"
                    type="password"
                    placeholder="كلمة المرور"
                    autocomplete="${
                        authMode === "signup"
                            ? "new-password"
                            : "current-password"
                    }"
                    minlength="6"
                    required
                >

                <button
                    class="sakinah-auth-primary"
                    id="sakinahSubmitButton"
                    type="submit"
                >
                    ${
                        authMode === "signup"
                            ? "إنشاء الحساب"
                            : "تسجيل الدخول"
                    }
                </button>

                <button
                    class="sakinah-auth-secondary"
                    type="button"
                    id="sakinahModeButton"
                >
                    ${
                        authMode === "signup"
                            ? "لديك حساب بالفعل؟ تسجيل الدخول"
                            : "إنشاء حساب جديد"
                    }
                </button>

                ${
                    authMode === "login"
                        ? `
                            <button
                                class="sakinah-auth-secondary"
                                type="button"
                                id="sakinahResetButton"
                            >نسيت كلمة المرور؟</button>
                        `
                        : ""
                }

                <div
                    class="sakinah-auth-message"
                    id="sakinahAuthMessage"
                    role="status"
                ></div>
            </form>
        `;

        document.getElementById("sakinahAuthForm")
            .addEventListener(
                "submit",
                submitAuthForm
            );

        document.getElementById("sakinahModeButton")
            .addEventListener("click", () => {
                authMode =
                    authMode === "login"
                        ? "signup"
                        : "login";

                renderAuthScreen();
            });

        const resetButton = document.getElementById(
            "sakinahResetButton"
        );

        if (resetButton) {
            resetButton.addEventListener(
                "click",
                resetPassword
            );
        }
    }

    /* ==========================================
       SAVE PROFILE NAME
    ========================================== */

    async function saveProfileName(event) {
        event.preventDefault();

        if (!currentUser || !client) return;

        const input = document.getElementById(
            "sakinahEditName"
        );

        const button = document.getElementById(
            "sakinahSaveName"
        );

        if (!input || !button) return;

        const name = input.value.trim();

        if (!name) {
            setAuthMessage(
                "اكتبي الاسم أولًا.",
                true
            );
            return;
        }

        if (name.length > 60) {
            setAuthMessage(
                "الاسم يجب ألا يزيد عن 60 حرفًا.",
                true
            );
            return;
        }

        const previousUser = currentUser;

        button.disabled = true;

        try {
            const { data, error } =
                await client.auth.updateUser({
                    data: {
                        full_name: name,
                        display_name: name
                    }
                });

            if (error) throw error;

            if (!data.user) {
                throw new Error(
                    "لم يتم استلام بيانات الحساب بعد التحديث."
                );
            }

            currentUser = data.user;

            renderGreeting();

            renderAuthScreen();

            setAuthMessage(
                "تم حفظ اسمك بنجاح."
            );

        } catch (error) {
            console.error(
                "Profile update error:",
                error
            );

            currentUser = previousUser;

            setAuthMessage(
                "لم نتمكن من حفظ الاسم. حاولي مرة أخرى.",
                true
            );

            button.disabled = false;
        }
    }

    /* ==========================================
       HTML SAFETY
    ========================================== */

    function escapeHTML(value) {
        return String(value).replace(
            /[&<>"']/g,
            character => {
                const replacements = {
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#039;"
                };

                return replacements[character];
            }
        );
    }

    /* ==========================================
       AUTH FORM
    ========================================== */

    async function submitAuthForm(event) {
        event.preventDefault();

        if (!client) {
            setAuthMessage(
                "خدمة الحسابات غير متاحة حاليًا.",
                true
            );
            return;
        }

        const email = document.getElementById(
            "sakinahEmail"
        ).value.trim();

        const password = document.getElementById(
            "sakinahPassword"
        ).value;

        const button = document.getElementById(
            "sakinahSubmitButton"
        );

        button.disabled = true;

        try {
            if (authMode === "signup") {
                await signup(email, password);
            } else {
                await login(email, password);
            }
        } catch (error) {
            setAuthMessage(
                translateAuthError(error),
                true
            );
        } finally {
            if (button.isConnected) {
                button.disabled = false;
            }
        }
    }

    /* ==========================================
       LOGIN
    ========================================== */

    async function login(email, password) {
        const { data, error } =
            await client.auth.signInWithPassword({
                email,
                password
            });

        if (error) throw error;

        if (data.user) {
            await activateUser(data.user);
        }

        renderAuthScreen();

        showAppMessage("تم تسجيل الدخول بنجاح");
    }

    /* ==========================================
       SIGNUP
    ========================================== */

    async function signup(email, password) {
        const name = document.getElementById(
            "sakinahName"
        )?.value.trim();

        if (!name) {
            setAuthMessage(
                "اكتب الاسم أولًا.",
                true
            );
            return;
        }

        if (!email || !password) {
            setAuthMessage(
                "اكتب البريد الإلكتروني وكلمة المرور.",
                true
            );
            return;
        }

        if (password.length < 6) {
            setAuthMessage(
                "كلمة المرور يجب ألا تقل عن 6 أحرف.",
                true
            );
            return;
        }

        const { data, error } =
            await client.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: name,
                        display_name: name
                    }
                }
            });

        if (error) throw error;

        if (data.session && data.user) {
            await activateUser(data.user);

            renderAuthScreen();

            showAppMessage("تم إنشاء حسابك بنجاح");
        } else {
            setAuthMessage(
                "تم إرسال رسالة تأكيد إلى بريدك الإلكتروني. أكّد الحساب ثم سجّل الدخول."
            );
        }
    }

    /* ==========================================
       ACTIVATE USER
    ========================================== */

    async function activateUser(user) {
        if (!user) return;

        if (
            currentUser?.id === user.id &&
            lastLoadedUserId === user.id
        ) {
            currentUser = user;
            renderGreeting();
            return;
        }

        switchStorage(user);

        currentUser = user;
        lastLoadedUserId = user.id;

        clearTimeout(syncTimer);

        syncPending = false;

        renderGreeting();

        await loadCloudData();
    }

    /* ==========================================
       PASSWORD RESET
    ========================================== */

    async function resetPassword() {
        const email = document.getElementById(
            "sakinahEmail"
        )?.value.trim();

        if (!email) {
            setAuthMessage(
                "اكتب بريدك الإلكتروني أولًا.",
                true
            );
            return;
        }

        try {
            const { error } =
                await client.auth.resetPasswordForEmail(
                    email,
                    {
                        redirectTo: window.location.origin
                    }
                );

            if (error) throw error;

            setAuthMessage(
                "إذا كان البريد مسجلًا، ستصلك رسالة لإعادة تعيين كلمة المرور."
            );

        } catch (error) {
            setAuthMessage(
                translateAuthError(error),
                true
            );
        }
    }

    /* ==========================================
       RETURN TO GUEST
    ========================================== */

    function activateGuest() {
        if (!currentUser) {
            loadInitialGuestData();
            renderGreeting();
            return;
        }

        switchStorage(null);

        currentUser = null;
        lastLoadedUserId = null;

        clearTimeout(syncTimer);

        syncPending = false;

        renderGreeting();

        refreshApplication();
    }

    /* ==========================================
       LOGOUT
    ========================================== */

    async function logout() {
        const confirmed = confirm(
            "هل تريد تسجيل الخروج من حساب سَكينة؟\n\n" +
            "ستظل بيانات الحساب محفوظة على هذا الجهاز."
        );

        if (!confirmed) return;

        try {
            saveCurrentStorage();

            const { error } =
                await client.auth.signOut();

            if (error) throw error;

            activateGuest();

            closeModal();

            showAppMessage("تم تسجيل الخروج");

        } catch (error) {
            showAppMessage(
                translateAuthError(error)
            );
        }
    }

    /* ==========================================
       APPLICATION REFRESH
    ========================================== */

    function refreshApplication() {
        if (typeof appData !== "undefined") {
            const freshData = readLocalData();

            Object.keys(appData).forEach(key => {
                delete appData[key];
            });

            Object.assign(appData, freshData);
        }

        if (typeof updateStats === "function") {
            updateStats();
        }

        if (typeof renderTasbeeh === "function") {
            renderTasbeeh();
        }

        if (
            typeof currentCollection !== "undefined" &&
            currentCollection &&
            typeof renderAzkar === "function"
        ) {
            renderAzkar(currentCollection);
        }

        if (
            typeof calendarPage !== "undefined" &&
            calendarPage &&
            !calendarPage.hidden &&
            typeof renderCalendar === "function"
        ) {
            renderCalendar();
        }
    }

    /* ==========================================
       ERROR TRANSLATION
    ========================================== */

    function translateAuthError(error) {
        const message = String(
            error?.message || ""
        ).toLowerCase();

        if (
            message.includes("invalid login credentials")
        ) {
            return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
        }

        if (
            message.includes("email not confirmed")
        ) {
            return "يجب تأكيد بريدك الإلكتروني أولًا.";
        }

        if (
            message.includes("already registered") ||
            message.includes("user already registered")
        ) {
            return "هذا البريد مسجل بالفعل. جرّب تسجيل الدخول.";
        }

        if (
            message.includes("password should be")
        ) {
            return "كلمة المرور لا تحقق الشروط المطلوبة.";
        }

        if (message.includes("rate limit")) {
            return "حاولت عدة مرات. انتظر قليلًا ثم حاول مجددًا.";
        }

        if (!navigator.onLine) {
            return "لا يوجد اتصال بالإنترنت. حاول مرة أخرى عند الاتصال.";
        }

        console.error(
            "Authentication error:",
            error
        );

        return "حدث خطأ أثناء تنفيذ الطلب. حاول مرة أخرى.";
    }

    /* ==========================================
       APP MESSAGE
    ========================================== */

    function showAppMessage(message) {
        if (typeof showMessage === "function") {
            showMessage(message);
        } else {
            console.log(message);
        }
    }

    /* ==========================================
       PROFILE BUTTON
    ========================================== */

    document.addEventListener(
        "click",
        event => {
            const button = event.target.closest(
                "#profileButton"
            );

            if (!button) return;

            event.preventDefault();
            event.stopImmediatePropagation();

            openModal();
        },
        true
    );

    /* ==========================================
       AUTH STATE
    ========================================== */

    async function initializeAuth() {
        addAuthStyles();
        createModal();

        if (!client) {
            console.error(
                "Supabase client is not available."
            );

            return;
        }

        try {
            const { data, error } =
                await client.auth.getSession();

            if (error) throw error;

            const user =
                data.session?.user || null;

            if (user) {
                await activateUser(user);
            } else {
                currentUser = null;
                lastLoadedUserId = null;

                loadInitialGuestData();

                renderGreeting();
            }

            client.auth.onAuthStateChange(
                (event, session) => {
                    const nextUser =
                        session?.user || null;

                    if (
                        event === "SIGNED_IN" &&
                        nextUser
                    ) {
                        if (
                            currentUser?.id !== nextUser.id
                        ) {
                            setTimeout(() => {
                                activateUser(nextUser);
                            }, 0);
                        }
                    }

                    if (event === "SIGNED_OUT") {
                        activateGuest();
                    }
                }
            );

            console.log(
                "Sakinah authentication initialized."
            );

        } catch (error) {
            console.error(
                "Authentication initialization error:",
                error
            );
        }
    }

    /* ==========================================
       START
    ========================================== */

    if (document.readyState === "loading") {
        document.addEventListener(
            "DOMContentLoaded",
            initializeAuth,
            { once: true }
        );
    } else {
        initializeAuth();
    }

})();
