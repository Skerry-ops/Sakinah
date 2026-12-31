/* ==========================================
   SAKINAH | MAIN JAVASCRIPT
========================================== */


/* ==========================================
   STORAGE
========================================== */

const STORAGE_KEY = "sakinah_data_v1";

const defaultData = {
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


/* ==========================================
   UUID GENERATOR
========================================== */

function createEventId() {

    if (typeof crypto !== "undefined" && crypto.randomUUID) {
        return crypto.randomUUID();
    }

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(
        /[xy]/g,
        character => {

            const random = Math.random() * 16 | 0;

            const value = character === "x"
                ? random
                : (random & 0x3 | 0x8);

            return value.toString(16);
        }
    );
}


/* ==========================================
   LOAD DATA
========================================== */

function loadData() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));

        if (!saved || typeof saved !== "object") {
            return JSON.parse(JSON.stringify(defaultData));
        }

        return {
            ...JSON.parse(JSON.stringify(defaultData)),
            ...saved,

            favorites: Array.isArray(saved.favorites)
                ? saved.favorites
                : [],

            progress:
                saved.progress &&
                typeof saved.progress === "object"
                    ? saved.progress
                    : {},

            total: Math.max(0, Number(saved.total) || 0),

            pendingEvents: Array.isArray(saved.pendingEvents)
                ? saved.pendingEvents
                : [],

            tasbeeh: {
                ...defaultData.tasbeeh,
                ...(saved.tasbeeh || {}),

                counts:
                    saved.tasbeeh?.counts &&
                    typeof saved.tasbeeh.counts === "object"
                        ? saved.tasbeeh.counts
                        : {}
            }
        };

    } catch (error) {
        console.error("Storage error:", error);
        return JSON.parse(JSON.stringify(defaultData));
    }
}

let appData = loadData();


/* ==========================================
   SAVE DATA + SYNC NOTIFICATION
========================================== */

// الاحتفاظ بآخر نسخة محفوظة لتجنب إشعارات المزامنة المتكررة
let lastSavedSnapshot =
    localStorage.getItem(STORAGE_KEY) || "";

function saveData() {
    try {

        const serializedData = JSON.stringify(appData);

        // لا نحفظ ولا نرسل إشعارًا إذا لم تتغير البيانات
        if (serializedData === lastSavedSnapshot) {
            return;
        }

        localStorage.setItem(STORAGE_KEY, serializedData);

        lastSavedSnapshot = serializedData;

        // إشعار نظام المزامنة بوجود تغيير في البيانات
        window.dispatchEvent(
            new CustomEvent("sakinah:data-changed", {
                detail: {
                    type: "data"
                }
            })
        );

    } catch (error) {
        console.error("Save error:", error);
        showMessage("تعذر حفظ البيانات على هذا الجهاز");
    }
}


/* ==========================================
   RECORD SYNC EVENT
========================================== */

function recordSyncEvent(type, itemId) {

    if (!["azkar", "tasbeeh"].includes(type)) {
        return null;
    }

    const event = {
        event_id: createEventId(),
        event_date: getToday(),
        event_type: type,
        item_id: String(itemId),
        created_at: new Date().toISOString()
    };

    appData.pendingEvents.push(event);

    window.dispatchEvent(
        new CustomEvent("sakinah:data-changed", {
            detail: { event }
        })
    );

    return event;
}


/* ==========================================
   DATE
========================================== */

function getToday() {
    const date = new Date();

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getTodayProgress() {
    const today = getToday();

    if (!appData.progress[today]) {
        appData.progress[today] = {};
    }

    return appData.progress[today];
}

function formatDateKey(year, month, day) {
    return [
        year,
        String(month + 1).padStart(2, "0"),
        String(day).padStart(2, "0")
    ].join("-");
}

function getDateFromKey(dateKey) {
    const [year, month, day] = dateKey.split("-").map(Number);

    return new Date(year, month - 1, day);
}

function getArabicDate(dateKey) {
    return getDateFromKey(dateKey).toLocaleDateString("ar-EG", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric"
    });
}

function getDayTotal(dateKey) {
    const progress = appData.progress[dateKey] || {};

    return Object.values(progress).reduce((sum, value) => {
        return sum + Math.max(0, Number(value) || 0);
    }, 0);
}


/* ==========================================
   ELEMENTS
========================================== */

const profileButton = document.getElementById("profileButton");

const navItems = document.querySelectorAll(".nav-item");
const quickCards = document.querySelectorAll(".quick-card");

const homePage = document.getElementById("homePage");
const azkarPage = document.getElementById("azkarPage");
const azkarCollectionPage = document.getElementById("azkarCollectionPage");

const tasbeehPage = document.getElementById("tasbeehPage");
const calendarPage = document.getElementById("calendarPage");

const libraryGrid = document.getElementById("libraryGrid");
const azkarList = document.getElementById("azkarList");

const backButton = document.getElementById("backToLibrary");

const collectionTitle = document.getElementById("collectionTitle");
const collectionDescription = document.getElementById("collectionDescription");

const dailyTotal = document.getElementById("dailyTotal");
const totalCount = document.getElementById("totalCount");


/* ==========================================
   TASBEEH ELEMENTS
========================================== */

const dhikrSelect = document.getElementById("dhikrSelect");
const currentDhikr = document.getElementById("currentDhikr");

const tasbeehButton = document.getElementById("tasbeehButton");
const tasbeehCount = document.getElementById("tasbeehCount");

const tasbeehTarget = document.getElementById("tasbeehTarget");
const targetInput = document.getElementById("targetInput");

const resetTasbeeh = document.getElementById("resetTasbeeh");


/* ==========================================
   AZKAR DATA
========================================== */

const ayatAlKursi =
    "اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ " +
    "لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ " +
    "لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ " +
    "مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ ۚ " +
    "يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ " +
    "وَلَا يُحِيطُونَ بِشَيْءٍ مِنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ " +
    "وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ " +
    "وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ.";

const sayyidAlIstighfar =
    "اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، " +
    "خَلَقْتَنِي وَأَنَا عَبْدُكَ، " +
    "وَأَنَا عَلَىٰ عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، " +
    "أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، " +
    "أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، " +
    "وَأَبُوءُ بِذَنْبِي، فَاغْفِرْ لِي، " +
    "فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ.";

const azkarData = {

    morning: [
        {
            id: "morning_ayat",
            text: "آية الكرسي",
            details: ayatAlKursi,
            source: "سورة البقرة: 255",
            count: 1
        },
        {
            id: "morning_sayyid",
            text: "سيد الاستغفار",
            details: sayyidAlIstighfar,
            source: "صحيح البخاري",
            count: 1
        },
        {
            id: "morning_radi",
            text: "الرضا بالله ربًا",
            details: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا.",
            source: "سنن أبي داود والترمذي",
            count: 3
        },
        {
            id: "morning_subhan",
            text: "التسبيح والتحميد",
            details: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ.",
            source: "صحيح مسلم",
            count: 100
        }
    ],

    evening: [
        {
            id: "evening_ayat",
            text: "آية الكرسي",
            details: ayatAlKursi,
            source: "سورة البقرة: 255",
            count: 1
        },
        {
            id: "evening_sayyid",
            text: "سيد الاستغفار",
            details: sayyidAlIstighfar,
            source: "صحيح البخاري",
            count: 1
        },
        {
            id: "evening_radi",
            text: "الرضا بالله ربًا",
            details: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا.",
            source: "سنن أبي داود والترمذي",
            count: 3
        },
        {
            id: "evening_subhan",
            text: "التسبيح والتحميد",
            details: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ.",
            source: "صحيح مسلم",
            count: 100
        }
    ],

    prayer: [
        {
            id: "prayer_istighfar",
            text: "الاستغفار بعد الصلاة",
            details: "أَسْتَغْفِرُ اللَّهَ.",
            source: "صحيح مسلم",
            count: 3
        },
        {
            id: "prayer_salam",
            text: "دعاء السلام",
            details: "اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ.",
            source: "صحيح مسلم",
            count: 1
        },
        {
            id: "prayer_tasbeeh",
            text: "التسبيح",
            details: "سُبْحَانَ اللَّهِ.",
            source: "صحيح مسلم",
            count: 33
        },
        {
            id: "prayer_hamd",
            text: "التحميد",
            details: "الْحَمْدُ لِلَّهِ.",
            source: "صحيح مسلم",
            count: 33
        },
        {
            id: "prayer_takbir",
            text: "التكبير",
            details: "اللَّهُ أَكْبَرُ.",
            source: "صحيح مسلم",
            count: 33
        }
    ],

    sleep: [
        {
            id: "sleep_dhikr",
            text: "ذكر النوم",
            details: "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا.",
            source: "صحيح البخاري",
            count: 1
        }
    ],

    waking: [
        {
            id: "waking_dhikr",
            text: "ذكر الاستيقاظ",
            details: "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ.",
            source: "صحيح البخاري",
            count: 1
        }
    ],

    general: [
        {
            id: "general_subhan",
            text: "التسبيح",
            details: "سُبْحَانَ اللَّهِ.",
            source: "ذكر عام",
            count: null
        },
        {
            id: "general_hamd",
            text: "التحميد",
            details: "الْحَمْدُ لِلَّهِ.",
            source: "ذكر عام",
            count: null
        },
        {
            id: "general_takbir",
            text: "التكبير",
            details: "اللَّهُ أَكْبَرُ.",
            source: "ذكر عام",
            count: null
        },
        {
            id: "general_istighfar",
            text: "الاستغفار",
            details: "أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ.",
            source: "ذكر عام",
            count: null
        }
    ],

    quran: [
        {
            id: "quran_good",
            text: "دعاء الخير",
            details: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ.",
            source: "سورة البقرة: 201",
            count: null
        },
        {
            id: "quran_knowledge",
            text: "دعاء العلم",
            details: "رَبِّ زِدْنِي عِلْمًا.",
            source: "سورة طه: 114",
            count: null
        },
        {
            id: "quran_forgiveness",
            text: "دعاء المغفرة",
            details: "رَبَّنَا اغْفِرْ لَنَا ذُنُوبَنَا وَكَفِّرْ عَنَّا سَيِّئَاتِنَا وَتَوَفَّنَا مَعَ الْأَبْرَارِ.",
            source: "سورة آل عمران: 193",
            count: null
        },
        {
            id: "quran_steadfastness",
            text: "دعاء الثبات",
            details: "رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِنْ لَدُنْكَ رَحْمَةً ۚ إِنَّكَ أَنْتَ الْوَهَّابُ.",
            source: "سورة آل عمران: 8",
            count: null

        }

        ],
            duas: [
        {
            id: "dua_001",
            text: "دعاء التيسير",
            details: "اللهم يسّر لي أمري واشرح لي صدري ووفّقني لما تحب وترضى.",
            source: "دعاء عام",
            count: null
        },
        {
            id: "dua_002",
            text: "دعاء الطمأنينة",
            details: "اللهم أنزل السكينة على قلبي واملأ نفسي طمأنينة ورضا.",
            source: "دعاء عام",
            count: null
        },
        {
            id: "dua_003",
            text: "دعاء الهداية",
            details: "اللهم اهدني إلى صراطك المستقيم وثبّت قلبي على طاعتك.",
            source: "دعاء عام",
            count: null
        },
        {
            id: "dua_004",
            text: "دعاء المغفرة",
            details: "اللهم اغفر لي وارحمني وتب عليّ إنك أنت التواب الرحيم.",
            source: "دعاء عام",
            count: null
        },
        {
            id: "dua_005",
            text: "دعاء البركة",
            details: "اللهم بارك لي في وقتي وعملي ورزقي وأهلي.",
            source: "دعاء عام",
            count: null
        }
    ]
    
};


/* ==========================================
   COLLECTION INFORMATION
========================================== */

const collectionInfo = {

    morning: {
        title: "أذكار الصباح",
        description: "ابدأ يومك بذكر الله."
    },

    evening: {
        title: "أذكار المساء",
        description: "اختم يومك بذكر الله."
    },

    prayer: {
        title: "أذكار بعد الصلاة",
        description: "أذكار تقال بعد الصلوات."
    },

    sleep: {
        title: "أذكار النوم",
        description: "أذكار قبل النوم."
    },

    waking: {
        title: "أذكار الاستيقاظ",
        description: "الحمد لله على نعمة الحياة."
    },

    general: {
        title: "الأذكار اليومية",
        description: "اجعل لسانك رطبًا بذكر الله."
    },

    quran: {
        title: "أدعية من القرآن",
        description: "أدعية وردت في كتاب الله."
    },
    duas: {
        title: "أدعية متنوعة",
        description: "أدعية جميلة ترافقك في مختلف أوقات يومك."
    },
    favorites: {
        title: "المفضلة",
        description: "الأذكار التي أضفتها إلى مفضلتك."
    }

};


/* ==========================================
   MESSAGES
========================================== */

let toastTimer = null;

function showMessage(message) {
    const oldMessage = document.querySelector(".toast-message");

    if (oldMessage) {
        oldMessage.remove();
    }

    if (toastTimer) {
        clearTimeout(toastTimer);
    }

    const toast = document.createElement("div");

    toast.className = "toast-message";
    toast.setAttribute("role", "status");
    toast.textContent = message;

    document.body.appendChild(toast);

    toastTimer = setTimeout(() => {
        toast.remove();
        toastTimer = null;
    }, 2800);
}
const completionMessages = [
    "تحفة، اللهم بارك! 🌿",
    "عاش، ما شاء الله حققت الهدف!",
    "تقبّل الله منك وجعل ذكرك نورًا لقلبك.",
    "أحسنت، خطوة جميلة في رحلتك مع سكينة.",
    "بارك الله في وقتك وذكرك.",
    "ما شاء الله، استمر على الخير.",
    "ذكرٌ طيب وقلبٌ مطمئن، تقبّل الله منك.",
    "كل خطوة في الذكر لها أثر جميل.",
    "زادك الله قربًا وطمأنينة.",
    "اللهم اجعل لسانك عامرًا بذكرك دائمًا."
];

const COMPLETION_MESSAGE_KEY = "sakinah_last_completion_message";

function showCompletionMessage(){
console.log("Random message:", Math.random()); 
    const savedIndex = localStorage.getItem(COMPLETION_MESSAGE_KEY);

    let lastIndex = savedIndex === null
        ? -1
        : Number(savedIndex);

    let randomIndex;

    do {
        randomIndex = Math.floor(
            Math.random() * completionMessages.length
        );
    } while (
        completionMessages.length > 1 &&
        randomIndex === lastIndex
    );

    localStorage.setItem(
        COMPLETION_MESSAGE_KEY,
        String(randomIndex)
    );

    showMessage(completionMessages[randomIndex]);
}



/* ==========================================
   PAGE NAVIGATION
========================================== */

function hideAllPages() {
    const pages = [
        homePage,
        azkarPage,
        azkarCollectionPage,
        tasbeehPage,
        calendarPage
    ];

    pages.forEach(page => {
        if (page) {
            page.hidden = true;
            page.classList.add("hidden");
        }
    });
}

function setActiveNav(page) {
    navItems.forEach(item => {
        item.classList.remove("active");

        if (item.dataset.page === page) {
            item.classList.add("active");
        }
    });
}

function showPage(page) {
    hideAllPages();

    let selectedPage = null;

    if (page === "home") {
        selectedPage = homePage;

    } else if (page === "azkar") {
        selectedPage = azkarPage;

    } else if (page === "tasbeeh") {
        selectedPage = tasbeehPage;
        renderTasbeeh();

    } else if (page === "calendar") {
        selectedPage = calendarPage;
        renderCalendar();

    } else if (page === "favorites") {
        openCollection("favorites");
        return;
    }

    if (selectedPage) {
        selectedPage.hidden = false;
        selectedPage.classList.remove("hidden");
    }

    setActiveNav(page);

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* ==========================================
   COLLECTION NAVIGATION
========================================== */

let currentCollection = "";

function openCollection(category) {
    currentCollection = category;

    const info = collectionInfo[category];

    if (!info) return;

    if (collectionTitle) {
        collectionTitle.textContent = info.title;
    }

    if (collectionDescription) {
        collectionDescription.textContent = info.description;
    }

    hideAllPages();

    if (azkarCollectionPage) {
        azkarCollectionPage.hidden = false;
        azkarCollectionPage.classList.remove("hidden");
    }

    setActiveNav("azkar");

    renderAzkar(category);

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* ==========================================
   GET AZKAR ITEM
========================================== */

function getAzkarItem(id) {
    for (const group of Object.values(azkarData)) {
        const found = group.find(item => item.id === id);

        if (found) return found;
    }

    return null;
}


/* ==========================================
   RENDER AZKAR
========================================== */

function renderAzkar(category) {
    if (!azkarList) return;

    azkarList.innerHTML = "";

    let items = [];

    if (category === "favorites") {
        Object.values(azkarData).forEach(group => {
            group.forEach(item => {
                if (appData.favorites.includes(item.id)) {
                    items.push(item);
                }
            });
        });

    } else {
        items = azkarData[category] || [];
    }

    if (items.length === 0) {
        azkarList.innerHTML = `
            <div class="empty-state">
                ${
                    category === "favorites"
                        ? "لم تضف أي أذكار إلى المفضلة بعد."
                        : "لا توجد أذكار هنا حاليًا."
                }
            </div>
        `;

        return;
    }

    const progress = getTodayProgress();

    items.forEach(item => {
        const currentCount = Number(progress[item.id] || 0);

        const hasTarget =
            Number.isInteger(item.count) &&
            item.count > 0;

        const percentage = hasTarget
            ? Math.min(100, (currentCount / item.count) * 100)
            : 0;

        const isFavorite = appData.favorites.includes(item.id);

        const cardWrapper = document.createElement("div");

        cardWrapper.className = "azkar-item";

        cardWrapper.innerHTML = `
            <h3 class="azkar-title">
                ${item.text}
            </h3>

            <div class="azkar-card">

                <p class="azkar-text">
                    ${item.details}
                </p>

                <p class="azkar-source">
                    المصدر: ${item.source}
                </p>

                ${
                    hasTarget
                        ? `
                            <div class="azkar-progress-area">
                                <div class="azkar-progress-info">
                                    <span>التقدم</span>
                                    <span>${Math.min(currentCount, item.count)} من ${item.count}</span>
                                </div>

                                <div class="azkar-progress-track">
                                    <div
                                        class="azkar-progress-fill"
                                        style="width: ${percentage}%"
                                    ></div>
                                </div>
                            </div>
                        `
                        : ""
                }

                <div class="azkar-footer">

                    <div class="azkar-actions">

                        <button
                            class="favorite-button"
                            data-id="${item.id}"
                            type="button"
                            aria-label="إضافة إلى المفضلة"
                        >
                            ${isFavorite ? "★ في المفضلة" : "☆ أضف للمفضلة"}
                        </button>

                    </div>

                    <button
                        class="azkar-counter"
                        data-counter="${item.id}"
                        type="button"
                    >
                        ${
                            hasTarget
                                ? `${Math.min(currentCount, item.count)} / ${item.count}`
                                : `تم ${currentCount} مرة`
                        }
                    </button>

                </div>

                ${
                    hasTarget && currentCount >= item.count
                        ? `<p class="azkar-completed">تم إكمال العدد المحدد ✓</p>`
                        : ""
                }

            </div>
        `;

        azkarList.appendChild(cardWrapper);
    });
}


/* ==========================================
   AZKAR CLICK EVENTS
========================================== */

if (azkarList) {
    azkarList.addEventListener("click", event => {

        const counterButton = event.target.closest("[data-counter]");
        const favoriteButton = event.target.closest(".favorite-button");

        if (counterButton) {
            const id = counterButton.dataset.counter;
            const item = getAzkarItem(id);

            if (!item) return;

            const todayProgress = getTodayProgress();

            const previousCount = Number(todayProgress[id] || 0);

            todayProgress[id] = previousCount + 1;

            appData.total++;

            // تسجيل عملية الذكر للمزامنة
            recordSyncEvent("azkar", id);

            saveData();
            updateStats();
            renderAzkar(currentCollection);

            if (
                Number.isInteger(item.count) &&
                item.count > 0 &&
                previousCount < item.count &&
                todayProgress[id] === item.count
            ) {
               showCompletionMessage(); 
            }

            return;
        }

        if (favoriteButton) {
            const id = favoriteButton.dataset.id;

            if (appData.favorites.includes(id)) {
                appData.favorites = appData.favorites.filter(
                    favorite => favorite !== id
                );

                showMessage("تمت إزالة الذكر من المفضلة");

            } else {
                appData.favorites.push(id);

                showMessage("تمت إضافة الذكر للمفضلة");
            }

            saveData();
            renderAzkar(currentCollection);
        }
    });
}


/* ==========================================
   TASBEEH DATA
========================================== */

const tasbeehData = {

    subhanallah: {
        name: "سُبْحَانَ اللَّهِ",
        target: 33
    },

    alhamdulillah: {
        name: "الْحَمْدُ لِلَّهِ",
        target: 33
    },

    allahuakbar: {
        name: "اللَّهُ أَكْبَرُ",
        target: 33
    },

    astaghfirullah: {
        name: "أَسْتَغْفِرُ اللَّهَ",
        target: 100
    },

    lailahaillallah: {
        name: "لَا إِلَهَ إِلَّا اللَّهُ",
        target: 100
    },

    lahawla: {
        name: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ",
        target: 100
    },

    salawat: {
        name: "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ",
        target: 100
    }

};


/* ==========================================
   TASBEEH SELECT VALUES
========================================== */

const tasbeehValues = {

    "سُبْحَانَ اللَّهِ": "subhanallah",
    "الْحَمْدُ لِلَّهِ": "alhamdulillah",
    "اللَّهُ أَكْبَرُ": "allahuakbar",
    "أَسْتَغْفِرُ اللَّهَ": "astaghfirullah",
    "لَا إِلَهَ إِلَّا اللَّهُ": "lailahaillallah",
    "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ": "lahawla",
    "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ": "salawat"

};


/* ==========================================
   TASBEEH STORAGE HELPERS
========================================== */

function getSelectedDhikr() {
    const value = dhikrSelect?.value;

    if (tasbeehValues[value]) {
        return tasbeehValues[value];
    }

    const saved = appData.tasbeeh.selectedDhikr;

    if (tasbeehData[saved]) {
        return saved;
    }

    return "subhanallah";
}

function getTasbeehRecord(id) {
    let record = appData.tasbeeh.counts[id];

    if (typeof record === "number") {
        record = {
            count: record,
            target: tasbeehData[id]?.target || 33,
            notified: false
        };
    }

    if (!record || typeof record !== "object") {
        record = {
            count: 0,
            target: tasbeehData[id]?.target || 33,
            notified: false
        };
    }

    record.count = Math.max(0, Number(record.count) || 0);

    record.target = Math.max(
        1,
        Number(record.target) || tasbeehData[id]?.target || 33
    );

    record.notified = Boolean(record.notified);

    appData.tasbeeh.counts[id] = record;

    return record;
}


/* ==========================================
   RENDER TASBEEH
========================================== */

function renderTasbeeh() {
    if (!dhikrSelect || !tasbeehCount) return;

    const id = getSelectedDhikr();

    const data = tasbeehData[id];

    if (!data) return;

    const record = getTasbeehRecord(id);

    appData.tasbeeh.selectedDhikr = id;

    const optionValue = Object.keys(tasbeehValues).find(
        key => tasbeehValues[key] === id
    );

    if (optionValue) {
        dhikrSelect.value = optionValue;
    }

    if (currentDhikr) {
        currentDhikr.textContent = data.name;
    }

    tasbeehCount.textContent = record.count;

    if (targetInput) {
        targetInput.value = record.target;
    }

    if (tasbeehTarget) {
        tasbeehTarget.textContent = record.target;
    }

    saveData();
}


/* ==========================================
   TASBEEH COUNT
========================================== */

function incrementTasbeeh() {
    const id = getSelectedDhikr();

    const record = getTasbeehRecord(id);

    if (record.count >= record.target) {
        if (!record.notified) {
            showMessage("لقد أتممت العدد المحدد بالفعل");
            record.notified = true;
            saveData();
        }

        return;
    }

    record.count++;

    // تسجيل عملية التسبيح للمزامنة
    recordSyncEvent("tasbeeh", id);

    const todayProgress = getTodayProgress();

    const progressId = `tasbeeh_${id}`;

    todayProgress[progressId] =
        (todayProgress[progressId] || 0) + 1;

    appData.total++;

    const completed =
        record.count === record.target &&
        !record.notified;

    if (completed) {
        record.notified = true;
    }

    saveData();

    renderTasbeeh();
    updateStats();

    if (completed) {
        showCompletionMessage();
    }
}


/* ==========================================
   CHANGE DHIKR
========================================== */

if (dhikrSelect) {
    dhikrSelect.addEventListener("change", () => {

        appData.tasbeeh.selectedDhikr = getSelectedDhikr();

        saveData();
        renderTasbeeh();

    });
}


/* ==========================================
   TASBEEH BUTTON
========================================== */

if (tasbeehButton) {
    tasbeehButton.addEventListener("click", incrementTasbeeh);
}


/* ==========================================
   CHANGE TARGET
========================================== */

if (targetInput) {
    targetInput.addEventListener("change", () => {

        const value = Number(targetInput.value);

        if (!Number.isInteger(value) || value < 1 || value > 100000) {
            showMessage("اكتب هدفًا صحيحًا");

            renderTasbeeh();

            return;
        }

        const id = getSelectedDhikr();

        const record = getTasbeehRecord(id);

        record.target = value;
        record.notified = false;

        appData.tasbeeh.target = value;

        saveData();
        renderTasbeeh();

        showMessage("تم تحديث الهدف");

    });
}


/* ==========================================
   RESET TASBEEH
========================================== */

if (resetTasbeeh) {
    resetTasbeeh.addEventListener("click", () => {

        const id = getSelectedDhikr();

        const record = getTasbeehRecord(id);

        if (record.count === 0) {
            showMessage("العداد بالفعل صفر");
            return;
        }

        const confirmed = confirm(
            "هل تريد تصفير عداد هذا الذكر؟\n\n" +
            "ملاحظة: سيظل سجل إنجازاتك محفوظًا."
        );

        if (!confirmed) return;

        record.count = 0;
        record.notified = false;

        // تسجيل عملية التصفير للمزامنة
        // بادئة reset: تميز التصفير عن عمليات التسبيح العادية
        recordSyncEvent("tasbeeh", `reset:${id}`);

        saveData();

        renderTasbeeh();

        showMessage("تم تصفير العداد مع الاحتفاظ بإنجازاتك");

    });
}


/* ==========================================
   STATISTICS
========================================== */

function updateStats() {
    const todayProgress = getTodayProgress();

    const todayTotal = Object.values(todayProgress)
        .reduce((sum, value) => {
            return sum + Math.max(0, Number(value) || 0);
        }, 0);

    if (dailyTotal) {
        dailyTotal.textContent = todayTotal;
    }

    if (totalCount) {
        totalCount.textContent = appData.total;
    }

    saveData();
}


/* ==========================================
   CALENDAR DATA
========================================== */

let calendarDate = new Date();

let selectedCalendarDate = getToday();

const arabicMonths = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر"
];

const arabicWeekDays = [
    "الأحد",
    "الاثنين",
    "الثلاثاء",
    "الأربعاء",
    "الخميس",
    "الجمعة",
    "السبت"
];


/* ==========================================
   CALENDAR STYLES
========================================== */

function addCalendarStyles() {
    if (document.getElementById("sakinahCalendarStyles")) return;

    const style = document.createElement("style");

    style.id = "sakinahCalendarStyles";

    style.textContent = `

        .calendar-wrapper {
            width: 100%;
            margin: 15px auto 35px;
        }

        .calendar-heading {
            margin-bottom: 20px;
        }

        .calendar-heading h2 {
            color: #354b3b;
            font-size: 23px;
            margin-bottom: 7px;
        }

        .calendar-heading p {
            color: #7c877d;
            font-size: 14px;
        }

        .calendar-summary {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 20px;
        }

        .calendar-summary-card {
            background: #ffffff;
            border: 1px solid #e9e8df;
            border-radius: 17px;
            padding: 17px 12px;
            text-align: center;
        }

        .calendar-summary-card span {
            display: block;
            color: #7c877d;
            font-size: 13px;
            margin-bottom: 9px;
        }

        .calendar-summary-card strong {
            color: #435c4b;
            font-size: 25px;
        }

        .calendar-box {
            background: #ffffff;
            border: 1px solid #e9e8df;
            border-radius: 20px;
            padding: 17px 12px;
            box-shadow: 0 5px 18px rgba(53, 75, 59, 0.04);
        }

        .calendar-month-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 20px;
        }

        .calendar-month-header h3 {
            color: #354b3b;
            font-size: 17px;
            margin: 0;
        }

        .calendar-month-button {
            width: 36px;
            height: 36px;
            border: none;
            border-radius: 11px;
            background: #e9eee8;
            color: #435c4b;
            font-size: 20px;
            cursor: pointer;
        }

        .calendar-weekdays,
        .calendar-days {
            display: grid;
            grid-template-columns: repeat(7, minmax(0, 1fr));
            gap: 5px;
            text-align: center;
        }

        .calendar-weekdays {
            margin-bottom: 10px;
        }

        .calendar-weekdays span {
            color: #7c877d;
            font-size: 11px;
            font-weight: 600;
        }

        .calendar-day {
            min-height: 43px;
            border: none;
            border-radius: 11px;
            background: transparent;
            color: #354b3b;
            font-family: inherit;
            font-size: 13px;
            position: relative;
            cursor: pointer;
        }

        .calendar-day.has-progress::after {
            content: "";
            position: absolute;
            bottom: 5px;
            left: 50%;
            transform: translateX(-50%);
            width: 5px;
            height: 5px;
            border-radius: 50%;
            background: #78917d;
        }

        .calendar-day.today {
            border: 1px solid #435c4b;
            font-weight: bold;
        }

        .calendar-day.selected {
            background: #435c4b;
            color: #ffffff;
        }

        .calendar-day.selected::after {
            background: #ffffff;
        }

        .calendar-day.empty {
            cursor: default;
        }

        .calendar-legend {
            display: flex;
            align-items: center;
            gap: 7px;
            margin-top: 15px;
            color: #7c877d;
            font-size: 12px;
        }

        .calendar-legend-dot {
            width: 7px;
            height: 7px;
            background: #78917d;
            border-radius: 50%;
        }

        .calendar-details {
            margin-top: 20px;
            padding: 18px;
            border-radius: 18px;
            background: #ffffff;
            border: 1px solid #e9e8df;
        }

        .calendar-details h3 {
            color: #354b3b;
            font-size: 17px;
            margin-bottom: 7px;
        }

        .calendar-details-date {
            color: #7c877d;
            font-size: 12px;
            margin-bottom: 16px;
        }

        .calendar-details-total {
            background: #e9eee8;
            border-radius: 13px;
            padding: 13px;
            margin-bottom: 15px;
            color: #435c4b;
            font-size: 14px;
        }

        .calendar-detail-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 12px 0;
            border-bottom: 1px solid #eeeae0;
            color: #354b3b;
            font-size: 13px;
        }

        .calendar-detail-row:last-child {
            border-bottom: none;
        }

        .calendar-detail-row strong {
            color: #435c4b;
            white-space: nowrap;
        }

        .calendar-empty {
            text-align: center;
            color: #7c877d;
            font-size: 13px;
            line-height: 1.9;
            padding: 15px 5px;
        }

        .calendar-today-button {
            width: 100%;
            margin-top: 15px;
            padding: 12px;
            border: none;
            border-radius: 12px;
            background: #e9eee8;
            color: #435c4b;
            font-family: inherit;
            font-size: 13px;
            cursor: pointer;
        }

        @media (max-width: 360px) {
            .calendar-box {
                padding: 13px 8px;
            }

            .calendar-days,
            .calendar-weekdays {
                gap: 3px;
            }

            .calendar-day {
                min-height: 38px;
                font-size: 12px;
            }
        }

    `;

    document.head.appendChild(style);
}


/* ==========================================
   CALENDAR CONTAINER
========================================== */

function prepareCalendar() {
    if (!calendarPage) return null;

    let container = document.getElementById("calendarApp");

    if (!container) {
        calendarPage.innerHTML = `
            <div id="calendarApp"></div>
        `;

        container = document.getElementById("calendarApp");
    }

    return container;
}


/* ==========================================
   CALENDAR MONTH
========================================== */

function renderCalendar() {
    if (!calendarPage) return;

    addCalendarStyles();

    const container = prepareCalendar();

    if (!container) return;

    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    const firstDay = new Date(year, month, 1).getDay();

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const today = getToday();

    const totalDays = Object.keys(appData.progress)
        .filter(date => getDayTotal(date) > 0)
        .length;

    const allTimeTotal = appData.total;

    let calendarDaysHTML = "";

    for (let i = 0; i < firstDay; i++) {
        calendarDaysHTML += `
            <span class="calendar-day empty"></span>
        `;
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = formatDateKey(year, month, day);

        const dayTotal = getDayTotal(dateKey);

        const isToday = dateKey === today;

        const isSelected = dateKey === selectedCalendarDate;

        const classes = [
            "calendar-day",
            dayTotal > 0 ? "has-progress" : "",
            isToday ? "today" : "",
            isSelected ? "selected" : ""
        ].filter(Boolean).join(" ");

        calendarDaysHTML += `
            <button
                type="button"
                class="${classes}"
                data-calendar-date="${dateKey}"
                aria-label="${day} ${arabicMonths[month]} ${year}"
                aria-pressed="${isSelected}"
            >
                ${day}
            </button>
        `;
    }

    container.innerHTML = `

        <div class="calendar-wrapper">

            <div class="calendar-heading">
                <h2>إنجازاتك</h2>
                <p>كل ذكر هو خطوة جميلة في يومك.</p>
            </div>

            <div class="calendar-summary">

                <div class="calendar-summary-card">
                    <span>إجمالي الأذكار</span>
                    <strong>${allTimeTotal.toLocaleString("ar-EG")}</strong>
                </div>

                <div class="calendar-summary-card">
                    <span>أيام بها إنجاز</span>
                    <strong>${totalDays.toLocaleString("ar-EG")}</strong>
                </div>

            </div>

            <div class="calendar-box">

                <div class="calendar-month-header">

                    <button
                        type="button"
                        class="calendar-month-button"
                        id="calendarPrevMonth"
                        aria-label="الشهر السابق"
                    >
                        ›
                    </button>

                    <h3>
                        ${arabicMonths[month]} ${year}
                    </h3>

                    <button
                        type="button"
                        class="calendar-month-button"
                        id="calendarNextMonth"
                        aria-label="الشهر التالي"
                    >
                        ‹
                    </button>

                </div>

                <div class="calendar-weekdays">
                    ${arabicWeekDays.map(day => `
                        <span>${day.slice(0, 2)}</span>
                    `).join("")}
                </div>

                <div class="calendar-days">
                    ${calendarDaysHTML}
                </div>

                <div class="calendar-legend">
                    <span class="calendar-legend-dot"></span>
                    <span>يوم يحتوي على إنجازات</span>
                </div>

            </div>

            <div id="calendarDetails"></div>

            <button
                type="button"
                class="calendar-today-button"
                id="calendarGoToday"
            >
                العودة إلى اليوم
            </button>

        </div>

    `;

    renderCalendarDetails();

    attachCalendarEvents();
}


/* ==========================================
   CALENDAR DAY DETAILS
========================================== */

function getProgressName(id) {

    if (id.startsWith("tasbeeh_")) {
        const tasbeehId = id.replace("tasbeeh_", "");

        return tasbeehData[tasbeehId]?.name || "ذكر من المسبحة";
    }

    const item = getAzkarItem(id);

    return item?.text || "ذكر";
}

function renderCalendarDetails() {
    const detailsContainer = document.getElementById("calendarDetails");

    if (!detailsContainer) return;

    const dateKey = selectedCalendarDate;

    const progress = appData.progress[dateKey] || {};

    const total = getDayTotal(dateKey);

    const entries = Object.entries(progress)
        .filter(([, value]) => Number(value) > 0);

    let entriesHTML = "";

    if (entries.length > 0) {

        entriesHTML = entries.map(([id, count]) => `
            <div class="calendar-detail-row">
                <span>${getProgressName(id)}</span>
                <strong>${Number(count).toLocaleString("ar-EG")} مرة</strong>
            </div>
        `).join("");

    } else {

        entriesHTML = `
            <div class="calendar-empty">
                لا توجد إنجازات مسجلة في هذا اليوم حتى الآن.
                <br>
                كل يوم فرصة جديدة للذكر.
            </div>
        `;

    }

    detailsContainer.innerHTML = `

        <div class="calendar-details">

            <h3>تفاصيل اليوم</h3>

            <p class="calendar-details-date">
                ${getArabicDate(dateKey)}
            </p>

            <div class="calendar-details-total">
                إجمالي الأذكار:
                <strong>${total.toLocaleString("ar-EG")}</strong>
            </div>

            <div>
                ${entriesHTML}
            </div>

        </div>

    `;
}


/* ==========================================
   CALENDAR EVENTS
========================================== */

function attachCalendarEvents() {

    const previousButton = document.getElementById("calendarPrevMonth");

    const nextButton = document.getElementById("calendarNextMonth");

    const todayButton = document.getElementById("calendarGoToday");

    const container = document.getElementById("calendarApp");

    if (previousButton) {
        previousButton.addEventListener("click", () => {

            calendarDate.setMonth(calendarDate.getMonth() - 1);

            renderCalendar();

        });
    }

    if (nextButton) {
        nextButton.addEventListener("click", () => {

            calendarDate.setMonth(calendarDate.getMonth() + 1);

            renderCalendar();

        });
    }

    if (todayButton) {
        todayButton.addEventListener("click", () => {

            const now = new Date();

            calendarDate = new Date(
                now.getFullYear(),
                now.getMonth(),
                1
            );

            selectedCalendarDate = getToday();

            renderCalendar();

        });
    }

    if (container) {
        container.addEventListener("click", event => {

            const dayButton = event.target.closest("[data-calendar-date]");

            if (!dayButton) return;

            selectedCalendarDate = dayButton.dataset.calendarDate;

            renderCalendar();

        });
    }
}


/* ==========================================
   NAVIGATION EVENTS
========================================== */

navItems.forEach(item => {
    item.addEventListener("click", () => {

        const page = item.dataset.page;

        showPage(page);

    });
});


/* ==========================================
   QUICK CARDS
========================================== */

quickCards.forEach(card => {
    card.addEventListener("click", () => {

        const page = card.dataset.page;

        if (page === "favorites") {
            openCollection("favorites");
        } else {
            showPage(page);
        }

    });
});


/* ==========================================
   CATEGORY BUTTONS
========================================== */

if (libraryGrid) {
    libraryGrid.addEventListener("click", event => {

        const button = event.target.closest("[data-category]");

        if (!button) return;

        openCollection(button.dataset.category);

    });
}


/* ==========================================
   BACK TO AZKAR SECTIONS
========================================== */

if (backButton) {
    backButton.addEventListener("click", () => {
        showPage("azkar");
    });
}


/* ==========================================
   PROFILE BUTTON
========================================== */

if (profileButton) {
    profileButton.addEventListener("click", () => {
        showMessage("الحساب الشخصي سيتم تفعيله في المرحلة القادمة");
    });
}


/* ==========================================
   INITIALIZATION
========================================== */

updateStats();

renderTasbeeh();

showPage("home");
لللل