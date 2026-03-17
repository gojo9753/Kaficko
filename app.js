const API_BASE_URL = "https://crm.skch.cz/ajax0/procedure.php";
const API_CMD_GET_USERS = "getPeopleList";
const API_CMD_GET_DRINKS = "getTypesList";
const API_CMD_SAVE = "saveDrinks";

let users = [];
let drinks = [];

const userSelect = document.getElementById('user-select');
const drinksList = document.getElementById('drinks-list');
const saveBtn = document.getElementById('save-btn');
const networkStatus = document.getElementById('network-status');

document.addEventListener('DOMContentLoaded', () => {
    initApp();
    setupNetworkListeners();
    requestNotificationPermission();
});

async function initApp() {
    await fetchUsers();
    await fetchDrinks();
    renderDrinks();
    loadLastUser();
    syncOfflineData();
}

async function fetchUsers() {
    try {
        const res = await fetch(`${API_BASE_URL}?cmd=${API_CMD_GET_USERS}`);
        const data = await res.json();
        users = Object.values(data).map(u => ({ id: u.ID, name: u.name }));

        userSelect.innerHTML = '<option value="">Vyberte uživatele...</option>';
        users.forEach(u => {
            const opt = document.createElement('option');
            opt.value = u.id;
            opt.textContent = u.name;
            userSelect.appendChild(opt);
        });
    } catch (e) {
        console.error("Chyba při načítání uživatelů:", e);
    }
}

async function fetchDrinks() {
    try {
        const res = await fetch(`${API_BASE_URL}?cmd=${API_CMD_GET_DRINKS}`);
        const data = await res.json();
        drinks = Object.values(data).map(d => ({ type: d.typ, value: 0 }));
    } catch (e) {
        console.error("Chyba při načítání nápojů:", e);
        drinks = [
            { type: "Mléko", value: 0 },
            { type: "Espresso", value: 0 },
            { type: "Coffe", value: 0 },
            { type: "Long", value: 0 },
            { type: "Doppio+", value: 0 }
        ];
    }
}

function renderDrinks() {
    drinksList.innerHTML = '';
    drinks.forEach((drink, index) => {
        const item = document.createElement('div');
        item.className = 'drink-item';
        item.innerHTML = `
            <span class="drink-name">${drink.type}</span>
            <div class="controls">
                <button class="ctrl-btn minus" data-index="${index}">-</button>
                <span class="count" id="count-${index}">${drink.value}</span>
                <button class="ctrl-btn plus" data-index="${index}">+</button>
            </div>
        `;
        drinksList.appendChild(item);
    });

    document.querySelectorAll('.ctrl-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const index = e.target.getAttribute('data-index');
            if (e.target.classList.contains('plus')) {
                drinks[index].value++;
            } else if (e.target.classList.contains('minus') && drinks[index].value > 0) {
                drinks[index].value--;
            }
            document.getElementById(`count-${index}`).textContent = drinks[index].value;
        });
    });
}

userSelect.addEventListener('change', (e) => {
    const userId = e.target.value;
    if (userId) {
        localStorage.setItem('lastUserId', userId);
        document.cookie = `lastUserId=${userId}; max-age=31536000; path=/`;
    }
});

function loadLastUser() {
    let savedId = localStorage.getItem('lastUserId');

    if (!savedId) {
        const cookies = document.cookie.split('; ');
        const userCookie = cookies.find(row => row.startsWith('lastUserId='));
        if (userCookie) savedId = userCookie.split('=')[1];
    }

    if (savedId) {
        userSelect.value = savedId;
    }
}

saveBtn.addEventListener('click', () => {
    const selectedUser = userSelect.value;
    if (!selectedUser) {
        alert("Prosím vyberte uživatele!");
        return;
    }

    const payload = {
        user: selectedUser,
        drinks: JSON.parse(JSON.stringify(drinks))
    };

    saveRecord(payload);
});

async function saveRecord(payload) {
    saveToDailyHistory(payload);

    if (navigator.onLine) {
        try {
            const response = await fetch(`${API_BASE_URL}?cmd=${API_CMD_SAVE}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if(!response.ok) throw new Error("Server error");
            console.log("Odesláno na server:", JSON.stringify(payload, null, 2));
            alert("Úspěšně odesláno!");
            resetDrinks();
        } catch (error) {
            console.warn("Chyba při odesílání, ukládám offline:", error);
            saveToOfflineQueue(payload);
        }
    } else {
        saveToOfflineQueue(payload);
    }
}

function resetDrinks() {
    drinks.forEach(d => d.value = 0);
    renderDrinks();
}

function saveToOfflineQueue(payload) {
    const queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
    queue.push(payload);
    localStorage.setItem('offlineQueue', JSON.stringify(queue));
    alert("Jste offline. Útrata byla uložena do zařízení a odešle se automaticky po připojení.");
    resetDrinks();
}

async function syncOfflineData() {
    const queue = JSON.parse(localStorage.getItem('offlineQueue') || '[]');
    if (queue.length === 0 || !navigator.onLine) return;

    let successfulSyncs = 0;
    for (let payload of queue) {
        try {
            const response = await fetch(`${API_BASE_URL}?cmd=${API_CMD_SAVE}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!response.ok) throw new Error("Server error offline sync");
            console.log("Synchronizuji offline data:", payload);
            successfulSyncs++;
        } catch (e) {
            console.error("Chyba synchronizace", e);
            break;
        }
    }

    queue.splice(0, successfulSyncs);
    localStorage.setItem('offlineQueue', JSON.stringify(queue));

    if (successfulSyncs > 0) alert(`Synchronizováno ${successfulSyncs} offline záznamů!`);
}

function setupNetworkListeners() {
    window.addEventListener('online', () => {
        networkStatus.textContent = 'Online';
        networkStatus.className = 'status online';
        syncOfflineData();
    });
    window.addEventListener('offline', () => {
        networkStatus.textContent = 'Offline';
        networkStatus.className = 'status offline';
    });
}

function saveToDailyHistory(payload) {
    const today = new Date().toLocaleDateString();
    let history = JSON.parse(localStorage.getItem('dailyHistory')) || { date: today, totalItems: 0 };

    if (history.date !== today) {
        history = { date: today, totalItems: 0 };
    }

    const addedDrinks = payload.drinks.reduce((sum, d) => sum + d.value, 0);
    history.totalItems += addedDrinks;
    localStorage.setItem('dailyHistory', JSON.stringify(history));

    if (addedDrinks > 0) {
        showNotification(`Útrata uložena! Dnes už máte na kontě ${history.totalItems} nápojů. ☕`);
    }
}

function requestNotificationPermission() {
    if ("Notification" in window && Notification.permission !== "granted") {
        Notification.requestPermission();
    }
}

function showNotification(text) {
    if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Kafíčko", { body: text });
    }
}