// Глобальные переменные
let me = {
    name: "",
    avatar: "",
    nickname: "",
    birthplace: "",
    birthyear: "",
    bio: ""
};
let activeContact = "Zapret Bot";
// `users` объявлен в `data.js` (массив пользователей). Не переобъявляем его здесь — это вызывало ошибку в браузере.
// Используем messages из localStorage как источник правды для истории.
let messages = JSON.parse(localStorage.getItem('zapretka_messages')) || [];

// Микрофон - один раз запрашиваем и переиспользуем
let microphoneStream = null;

// BroadcastChannel для синхронизации между вкладками (реaltime обновления)
const channel = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('zapretka_channel') : null;
if (channel) {
    channel.onmessage = (e) => {
        const data = e.data || {};
        if (data.type === 'messages_update' && Array.isArray(data.messages)) {
            messages = data.messages;
            localStorage.setItem('zapretka_messages', JSON.stringify(messages));
            renderMessages();
            renderContacts();
        } else if (data.type === 'user_update' && Array.isArray(data.users)) {
            // Обновляем содержимое массива users (data.js содержит исходный массив)
            try {
                users.length = 0;
                data.users.forEach(u => users.push(u));
                renderContacts();
            } catch (err) { /* безопасно игнорируем */ }
        } else if (data.type === 'archive_update' && Array.isArray(data.archivedChats)) {
            try {
                archivedChats.length = 0;
                data.archivedChats.forEach(n => archivedChats.push(n));
                localStorage.setItem('zapretka_archived', JSON.stringify(archivedChats));
                renderContacts();
                renderArchivedList();
            } catch (err) { /* игнорируем */ }
        }
    };
}

// WebSocket клиент (для синхронизации между разными браузерами/устройствами)
const WS_URL = 'ws://localhost:3000';
let ws = null;
function initWebSocket() {
    try {
        ws = new WebSocket(WS_URL);
        ws.addEventListener('open', () => console.log('WS connected'));
        ws.addEventListener('close', () => { console.log('WS closed, reconnect in 2s'); setTimeout(initWebSocket, 2000); });
        ws.addEventListener('message', (ev) => {
            try {
                const data = JSON.parse(ev.data);
                if (data && data.type === 'msg' && data.msg) {
                    handleIncomingWsMessage(data.msg);
                }
            } catch (err) { console.warn('WS msg parse', err); }
        });
    } catch (err) {
        console.warn('WS init failed', err);
    }
}
try { initWebSocket(); } catch (e) { /* ignore */ }

function handleIncomingWsMessage(msg) {
    if (!msg || !msg.id) return;
    // Если уже есть такое сообщение — пропускаем
    const exists = messages.find(m => m.id === msg.id);
    if (exists) return;
    messages.push(msg);
    localStorage.setItem('zapretka_messages', JSON.stringify(messages));
    // Уведомляем другие вкладки
    if (channel) channel.postMessage({ type: 'messages_update', messages });
    renderMessages();
}

// Архивированные чаты — список имён контактов
let archivedChats = JSON.parse(localStorage.getItem('zapretka_archived')) || [];
// Следим за тем, сколько сообщений уже отрисовано для каждого чата — используем для incremental rendering
let lastRenderedCount = {};
// Флаг, показывает что пользователь скроллит вручную — тогда не трогаем позицию
let userIsScrolling = false;
let userScrollTimer = null;
// Последний активный чат (чтобы при переключении делать полный ре-рендер)
let lastActiveChat = null;

// Утилита — единый источник URL аватаров по имени контакта
function getAvatarUrl(name, size = 48) {
    if (!name) return `https://i.pravatar.cc/${size}?u=anon`;
    // мой профиль
    if (me && me.name === name && me.avatar) {
        return me.avatar;
    }
    // боты — используем фиксированный seed 'bot' чтобы аватар был всегда одинаковый
    const bots = getActiveBots();
    if (bots.includes(name)) {
        return `https://i.pravatar.cc/${size}?u=bot`;
    }
    // пользователи — найдём в users
    const u = (users || []).find(x => x.name === name);
    if (u && u.avatar) {
        // если в URL есть число размера pravatar, попробуем подменить его, иначе вернём как есть
        try {
            const url = new URL(u.avatar);
            // если hostname содержит pravatar.cc, заменим размер
            if (url.hostname.includes('pravatar.cc')) {
                return `https://i.pravatar.cc/${size}?u=${encodeURIComponent(name)}`;
            }
        } catch (e) {
            // не критично
        }
        return u.avatar;
    }
    // fallback — генерируем по имени
    return `https://i.pravatar.cc/${size}?u=${encodeURIComponent(name)}`;
}

// Инициализация после входа
function initApp() {
    // Установить аватар
    document.getElementById('my-avatar').src = me.avatar || 'https://i.pravatar.cc/40?u=me';
    document.getElementById('my-name').innerText = me.name;

    // Рендер контактов
    renderContacts();

    // Рендер эмодзи
    const emojis = ['😊', '😂', '❤️', '👍', '🔥', '🎉', '😎', '😢', '😡', '👻', '💀', '🤡'];
    const shelf = document.getElementById('emoji-shelf');
    shelf.innerHTML = '';
    emojis.forEach(e => {
        const btn = document.createElement('span');
        btn.className = 'emoji-btn';
        btn.innerText = e;
        btn.onclick = () => addEmoji(e);
        shelf.appendChild(btn);
    });

    // Загрузить сообщения
    // Если сообщений нет — создаём пример для группового чата WW 322 Group
    if (!messages || messages.length === 0) {
        messages = [
            { from: 'ДК', to: 'WW 322 Group', text: 'Пока никак', time: '11:37', type: 'text' },
            { from: 'ДК', to: 'WW 322 Group', text: 'Потом будем делать', time: '11:37', type: 'text' },
            { from: 'Дениска шарага Казах', to: 'WW 322 Group', text: 'Когда останется 1 неделя до сдачи', time: '11:37', type: 'text' },
            { from: me.name, to: 'WW 322 Group', text: 'ну осталось + где то 3 месяца', time: '11:38', type: 'text' }
        ];
        localStorage.setItem('zapretka_messages', JSON.stringify(messages));
    }
    renderMessages();

    // Первичная синхронизация и периодический фолбэк (каждые 5 секунд)
    syncMessages();
    setInterval(syncMessages, 5000);

    // Эффект света за курсором
    initCursorLight();
    
    // Подключаем обработчик прокрутки для области сообщений (покажем/скроем кнопку "вниз")
    const box = document.getElementById('chat-box');
    if (box) {
        box.addEventListener('scroll', (e) => {
            updateScrollButton();
            // помечаем, что пользователь активен — не менять позицию при рендере
            userIsScrolling = true;
            if (userScrollTimer) clearTimeout(userScrollTimer);
            userScrollTimer = setTimeout(() => { userIsScrolling = false; }, 1200);
        });
        // Установим вид кнопки по текущему положению
        updateScrollButton();
    }
    
    // Инициализируем поиск
    setupSearch();
    
    // Инициализируем видимость архива
    const archivedSection = document.querySelector('.archived-section');
    if (archivedSection) {
        const isVisible = JSON.parse(localStorage.getItem('zapretka_archive_visible') || 'false');
        archivedSection.style.display = isVisible ? 'block' : 'none';
    }
    
    // Инициализируем правую панель (эмодзи/стикеры/гифы)
    initRightPanel();
    
    // Инициализируем микрофон (запрашиваем разрешение один раз)
    initMicrophone();
}

function renderContacts() {
    const list = document.getElementById('contacts-list');
    list.innerHTML = '';

    // Получаем активные боты динамически
    const activeBots = getActiveBots();
    
    // Добавляем всех активных ботов в начало списка (используем getAvatarUrl для единого аватара)
    activeBots.forEach(botName => {
        addContactToSidebar(botName, '🤖', getAvatarUrl(botName, 48));
    });

    if (typeof chats !== 'undefined' && Array.isArray(chats)) {
        // Пиннутое вверху (кроме ботов — они уже выше)
        chats.filter(c => c.pinned && !activeBots.includes(c.name)).forEach(c => {
            if (!isArchived(c.name)) addContactToSidebar(c.name, '', (c.avatar || `https://i.pravatar.cc/48?u=${c.id}`), c.preview || '');
        });

        // Папка Избранное
        chats.filter(c => c.type === 'folder').forEach(c => {
            if (!isArchived(c.name)) addContactToSidebar(c.name, '', (c.avatar || `https://i.pravatar.cc/48?u=${c.id}`), c.preview || '');
        });

        // Остальные чаты (которые не в архиве и не системные)
        chats.filter(c => !c.pinned && c.type !== 'system' && c.type !== 'folder').forEach(c => {
            if (!isArchived(c.name)) addContactToSidebar(c.name, '', (c.avatar || `https://i.pravatar.cc/48?u=${c.id}`), c.preview || '');
        });
    } else {
        // Фоллбек — используем users
        users.forEach(u => {
            if (u.name !== me.name && !isArchived(u.name)) {
                addContactToSidebar(u.name, '', u.avatar);
            }
        });
    }

    // Обновить список архивных чатов
    renderArchivedList();
}

function addContactToSidebar(name, emoji, avatarUrl, previewText) {
    const list = document.getElementById('contacts-list');
    const div = document.createElement('div');
    div.className = `chat-row ${activeContact === name ? 'active' : ''}`;
    div.setAttribute('onclick', `setActiveChat('${name}', this)`);
    const lastMsg = getLastMessage(name);
    const fallbackPreview = lastMsg ? (lastMsg.text.length > 20 ? lastMsg.text.substring(0, 20) + '...' : lastMsg.text) : 'Нажмите, чтобы начать чат';
    const preview = previewText || fallbackPreview;

    // Используем getAvatarUrl если avatarUrl не передан или устаревший
    const finalAvatar = avatarUrl || getAvatarUrl(name, 48);
    div.innerHTML = `
        <img src="${finalAvatar}" class="chat-avatar-small" onerror="this.src='${getAvatarUrl(name, 48)}'">
        <div class="chat-info">
            <div class="chat-name">${emoji ? emoji + ' ' : ''}${name}</div>
            <div class="chat-preview">${preview}</div>
        </div>
    `;
    list.appendChild(div);
}

function setActiveChat(name, element) {
    activeContact = name;
    document.getElementById('current-chat-title').innerText = name;

    // Проверяем, это бот или пользователь
    const activeBots = getActiveBots();
    const isBot = activeBots.includes(name);
    
    if (isBot) {
        // Для ботов показываем стандартный аватар бота (единый источник через getAvatarUrl)
        document.getElementById('current-chat-avatar').src = getAvatarUrl(name, 48);
        document.getElementById('current-chat-subtitle').innerText = '🤖 Бот | Статус: онлайн';
    } else {
        // Для пользователей
        const user = (users || []).find(u => u.name === name);
        if (user) {
            document.getElementById('current-chat-avatar').src = user.avatar;
            document.getElementById('current-chat-subtitle').innerText = '● Онлайн';
        } else {
            document.getElementById('current-chat-avatar').src = `https://i.pravatar.cc/48?u=${name}`;
            document.getElementById('current-chat-subtitle').innerText = '';
        }
    }

    document.querySelectorAll('.chat-row').forEach(r => r.classList.remove('active'));
    if (element) element.classList.add('active');
    renderMessages();
}

function getLastMessage(contact) {
    const msgs = messages.filter(m => 
        (m.from === me.name && m.to === contact) || 
        (m.from === contact && m.to === me.name)
    );
    return msgs[msgs.length - 1];
}

function addEmoji(emoji) {
    document.getElementById('msg-input').value += emoji;
}

function checkEnter(e) {
    if (e.key === 'Enter') doSend();
}

function doSend() {
    const input = document.getElementById('msg-input');
    const text = input.value.trim();
    if (!text) return;

    const msg = {
        id: Date.now() + '-' + Math.random().toString(36).substr(2, 5),
        from: me.name,
        to: activeContact,
        text: text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        type: 'text'
    };

    // Сначала локально добавляем и рендерим (быстрый отклик)
    messages.push(msg);
    localStorage.setItem('zapretka_messages', JSON.stringify(messages));
    input.value = '';
    renderMessages();

    // Отправляем на WebSocket сервер, если он доступен — иначе используем BroadcastChannel
    if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'msg', msg })); } catch (e) { console.warn('ws send failed', e); }
    } else {
        if (channel) channel.postMessage({ type: 'messages_update', messages });
    }

    // Логика бота (локальная) — любой бот из списка активных может отвечать
    const activeBots = getActiveBots();
    if (activeBots.includes(activeContact)) {
        handleBotResponse(text);
    }
}

function sendFile(input) {
    if (input.files[0]) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const msg = {
                id: Date.now() + '-' + Math.random().toString(36).substr(2, 5),
                from: me.name,
                to: activeContact,
                text: `<img src="${e.target.result}" style="max-width:200px; border-radius:10px;">`,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                type: 'image'
            };
            messages.push(msg);
            localStorage.setItem('zapretka_messages', JSON.stringify(messages));
            renderMessages();
            if (ws && ws.readyState === WebSocket.OPEN) {
                try { ws.send(JSON.stringify({ type: 'msg', msg })); } catch (e) { /* ignore */ }
            } else if (channel) {
                channel.postMessage({ type: 'messages_update', messages });
            }
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function renderMessages() {
    const box = document.getElementById('chat-box');
    if (!box) return;

    const chatMessages = messages.filter(m => 
        (m.from === me.name && m.to === activeContact) || 
        (m.from === activeContact && m.to === me.name)
    );

    const prevCount = lastRenderedCount[activeContact] || 0;

    // Если переключился чат или ещё ничего не отрисовывали — делаем полный рендер
    if (lastActiveChat !== activeContact || prevCount === 0) {
        box.innerHTML = '';
        chatMessages.forEach(m => {
            const msgDiv = document.createElement('div');
            msgDiv.className = `msg ${m.from === me.name ? 'msg-me' : 'msg-them'}`;

            let avatarHtml = '';
            if (m.from !== me.name) {
                const avatarUrl = getAvatarUrl(m.from, 32);
                avatarHtml = `<div class="msg-meta"><img src="${avatarUrl}" class="msg-avatar"> <span class="msg-sender">${m.from}</span></div>`;
            }

            // Проверяем тип сообщения
            let bodyContent = m.text;
            // Голосовые уже содержат свой стиль, не нужно оборачивать

            msgDiv.innerHTML = `${avatarHtml}<div class="msg-body">${bodyContent}<span class="msg-time">${m.time}</span></div>`;
            box.appendChild(msgDiv);
        });

        // ВСЕГДА скроллим вниз при переключении чата или первом рендере
        setTimeout(() => { box.scrollTop = box.scrollHeight; }, 10);
    } else {
        // Incremental update: добавляем только новые сообщения, не трогаем старые
        if (chatMessages.length > prevCount) {
            const newMsgs = chatMessages.slice(prevCount);
            newMsgs.forEach(m => {
                const msgDiv = document.createElement('div');
                msgDiv.className = `msg ${m.from === me.name ? 'msg-me' : 'msg-them'}`;

                let avatarHtml = '';
                if (m.from !== me.name) {
                    const avatarUrl = getAvatarUrl(m.from, 32);
                    avatarHtml = `<div class="msg-meta"><img src="${avatarUrl}" class="msg-avatar"> <span class="msg-sender">${m.from}</span></div>`;
                }

                // Проверяем тип сообщения
                let bodyContent = m.text;
                // Голосовые уже содержат свой стиль, не нужно оборачивать

                msgDiv.innerHTML = `${avatarHtml}<div class="msg-body">${bodyContent}<span class="msg-time">${m.time}</span></div>`;
                box.appendChild(msgDiv);
            });
            // ВСЕГДА скроллим вниз при новых сообщениях (автоматический скролл)
            setTimeout(() => { box.scrollTop = box.scrollHeight; }, 10);
        }
    }

    lastRenderedCount[activeContact] = chatMessages.length;
    lastActiveChat = activeContact;

    // Обновляем состояние кнопки "вниз"
    updateScrollButton();
}

function syncMessages() {
    const remote = JSON.parse(localStorage.getItem('zapretka_messages')) || [];
    if (remote.length !== messages.length) {
        messages = remote;
        renderMessages();
        renderContacts(); // Обновить превью в списке чатов
    }
}

function handleBotResponse(userMessage) {
    setTimeout(() => {
        let response = "Я тебя не понял. Напиши что-то другое!";
        const msg = userMessage.toLowerCase();

        // ════ КОМАНДЫ УПРАВЛЕНИЯ ════
        if (msg === '/помощь' || msg === '/help' || msg === '/h') {
            response = "📖 Доступные команды:\n" +
                      "/помощь - Показать эту справку\n" +
                      "/боты - Список активных ботов\n" +
                      "/версия - Версия приложения\n\n" +
                      "Напиши обычное сообщение, и я отвечу! 😊";
        } else if (msg === '/боты' || msg === '/bots') {
            const bots = getActiveBots();
            response = "🤖 Активные боты:\n" + bots.map((b, i) => `${i + 1}. ${b}`).join('\n');
        } else if (msg === '/версия' || msg === '/version' || msg === '/v') {
            response = "ℹ️ Zapretgram v1.0\n✨ Облегченный мессенджер\n🔐 Локальное хранилище";
        } 
        // ════ ОБЫЧНЫЕ ОТВЕТЫ ════
        else if (msg.includes('привет')) {
            response = "Привет! Как дела? 😊";
        } else if (msg.includes('как дела')) {
            response = "У меня всё отлично, я же бот! А у тебя как?";
        } else if (msg.includes('пока')) {
            response = "Пока! Заходи ещё! 👋";
        } else if (msg.includes('спасибо')) {
            response = "Пожалуйста! Рад помочь! 😊";
        } else if (msg.includes('кто ты')) {
            response = `Я ${activeContact}, твой виртуальный помощник! Напиши /помощь для команд.`;
        } else if (msg.includes('погода')) {
            response = "☀️ За окном +23°C, солнечно!";
        } else if (msg.includes('имя')) {
            response = `Меня зовут ${activeContact}, а тебя?`;
        } else if (msg.includes('люблю')) {
            response = "Я тебя тоже! ❤️";
        } else if (msg.includes('хорошо')) {
            response = "😄 Спасибо!";
        } else if (msg.includes('время')) {
            response = `🕐 Текущее время: ${new Date().toLocaleTimeString('ru-RU')}`;
        } else if (msg.includes('привет привет') || msg.includes('привет привет привет')) {
            response = "Хватит! 😂";
        }

        const botMsg = {
            id: Date.now() + '-' + Math.random().toString(36).substr(2, 5),
            from: activeContact,
            to: me.name,
            text: response,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            type: 'text'
        };

        messages.push(botMsg);
        localStorage.setItem('zapretka_messages', JSON.stringify(messages));
        renderMessages();
        if (ws && ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'msg', msg: botMsg })); } catch (e) { /* ignore */ }
        } else if (channel) {
            channel.postMessage({ type: 'messages_update', messages });
        }
    }, 500 + Math.random() * 500); // 500-1000ms для более реалистичного ответа
}

function openProfileModal() {
    document.getElementById('profile-modal').style.display = 'flex';

    // Заполнить поля текущими данными
    document.getElementById('profile-name-input').value = me.name || '';
    document.getElementById('profile-nickname').value = me.nickname || '';
    document.getElementById('profile-birthplace').value = me.birthplace || '';
    document.getElementById('profile-birthyear').value = me.birthyear || '';
    document.getElementById('profile-bio').value = me.bio || '';
    document.getElementById('modal-avatar').src = me.avatar || 'https://i.pravatar.cc/100?u=me';
}

function updateAvatarFromModal(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            me.avatar = e.target.result;
            document.getElementById('modal-avatar').src = me.avatar;
            document.getElementById('my-avatar').src = me.avatar;
            localStorage.setItem('zapretka_user_' + me.name, JSON.stringify(me));
        };
        reader.readAsDataURL(file);
    }
}

function saveProfile() {
    me.name = document.getElementById('profile-name-input').value || me.name;
    me.nickname = document.getElementById('profile-nickname').value;
    me.birthplace = document.getElementById('profile-birthplace').value;
    me.birthyear = document.getElementById('profile-birthyear').value;
    me.bio = document.getElementById('profile-bio').value;

    // Сохранить в localStorage
    localStorage.setItem('zapretka_user_' + me.name, JSON.stringify(me));

    // Обновить интерфейс
    document.getElementById('my-name').innerText = me.name;
    closeModal('profile-modal');

    // Обновить список контактов (для других пользователей)
    updateUserInData(me);

    // Рассылаем обновление пользователей в другие вкладки
    if (channel) channel.postMessage({ type: 'user_update', users });
}

function updateUserInData(updatedUser) {
    const userIndex = users.findIndex(u => u.name === updatedUser.name);
    if (userIndex !== -1) {
        users[userIndex] = { ...users[userIndex], ...updatedUser };
    }
}

function logout() {
    // Очищаем сессию
    if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('current_user');
    }
    
    // Очищаем глобальное состояние приложения
    me = null;
    activeContact = null;
    messages = [];
    
    // Показываем экран входа
    document.getElementById('auth-screen').style.display = 'flex';
    document.getElementById('main-app').style.display = 'none';
    
    // Очищаем форму входа
    document.getElementById('username').value = '';
    document.getElementById('password').value = '';
    document.getElementById('username').focus();
    
    // Закрываем модальное окно
    closeModal('profile-modal');
}

function closeModal(id) {
    document.getElementById(id).style.display = 'none';
}

function initCursorLight() {
    const light = document.createElement('div');
    light.className = 'cursor-light';
    document.body.appendChild(light);

    document.addEventListener('mousemove', (e) => {
        light.style.left = e.clientX + 'px';
        light.style.top = e.clientY + 'px';
    });
}

/* ---------- Архив чатов (archive) ---------- */
function isArchived(name) {
    return archivedChats.includes(name);
}

function saveArchived() {
    localStorage.setItem('zapretka_archived', JSON.stringify(archivedChats));
    if (channel) channel.postMessage({ type: 'archive_update', archivedChats });
}

function renderArchivedList() {
    const container = document.getElementById('archived-list');
    if (!container) return;
    container.innerHTML = '';

    // Порядок: самый свежий сверху
    archivedChats.forEach(name => {
        const row = document.createElement('div');
        row.className = 'archived-item';

        const avatarUrl = (users.find(u => u.name === name) || {}).avatar || `https://i.pravatar.cc/48?u=${name}`;

        const left = document.createElement('div');
        left.className = 'archived-left';
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.className = 'chat-avatar-small';
        left.appendChild(img);

        const info = document.createElement('div');
        info.className = 'chat-info';
        const title = document.createElement('div');
        title.className = 'chat-name';
        title.innerText = name;
        const preview = document.createElement('div');
        preview.className = 'chat-preview';
        preview.innerText = 'В архиве';
        info.appendChild(title);
        info.appendChild(preview);

        const unarchiveBtn = document.createElement('button');
        unarchiveBtn.className = 'unarchive-btn';
        unarchiveBtn.innerText = '↩️';
        unarchiveBtn.title = 'Восстановить чат';
        unarchiveBtn.onclick = (e) => { e.stopPropagation(); unarchiveChat(name); };

        row.onclick = function () { setActiveChat(name, this); };
        row.appendChild(img);
        row.appendChild(info);
        row.appendChild(unarchiveBtn);

        container.appendChild(row);
    });
}

function archiveChat(name) {
    const activeBots = getActiveBots();
    if (!name || isArchived(name) || activeBots.includes(name)) return; // Боты не архивируются
    archivedChats.unshift(name);
    saveArchived();
    // Если архивируем текущий активный чат, переключаемся на первого бота
    if (activeContact === name) {
        activeContact = activeBots[0] || 'Zapret Bot';
        document.getElementById('current-chat-title').innerText = activeContact;
        document.getElementById('current-chat-avatar').src = 'https://i.pravatar.cc/48?u=bot';
        renderMessages();
    }
    renderContacts();
}

function unarchiveChat(name) {
    const idx = archivedChats.indexOf(name);
    if (idx === -1) return;
    archivedChats.splice(idx, 1);
    saveArchived();
    renderContacts();
}

function toggleArchiveCurrentChat() {
    const activeBots = getActiveBots();
    if (!activeContact || activeBots.includes(activeContact)) {
        alert('🤖 Боты не могут быть архивированы!');
        return;
    }
    if (isArchived(activeContact)) {
        unarchiveChat(activeContact);
    } else {
        archiveChat(activeContact);
    }
}

/* ---------- Кнопка быстрого скролла вниз и логика показа ---------- */
function scrollToBottom() {
    const box = document.getElementById('chat-box');
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    const btn = document.getElementById('scroll-down-btn');
    if (btn) btn.classList.remove('show');
}

function updateScrollButton() {
    const box = document.getElementById('chat-box');
    const btn = document.getElementById('scroll-down-btn');
    if (!box || !btn) return;
    const atBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 50;
    if (atBottom) {
        btn.classList.remove('show');
    } else {
        btn.classList.add('show');
    }
}

/* ---------- МЕНЮ И ЗВОНКИ ---------- */
function openBurgerMenu() {
    alert('Открыть меню (Настройки, Папки, Создать канал) — заглушка.');
}

function openAppMenu() {
    document.getElementById('app-menu-modal').style.display = 'flex';
}

function handleMenuAction(action) {
    switch(action) {
        case 'settings':
            alert('⚙️ Настройки приложения\n\n• Язык\n• Звуки\n• Уведомления\n• Размер шрифта');
            break;
        case 'theme':
            alert('🎨 Оформление\n\n• Светлая тема\n• Тёмная тема\n• Авто (как в системе)');
            break;
        case 'notifications':
            alert('🔔 Уведомления\n\n• Звуки включены ✓\n• Вибрация\n• Показывать на экране');
            break;
        case 'privacy':
            alert('🔒 Приватность\n\n• Видеть статус "онлайн"\n• Показывать статус печати\n• Скрытые чаты');
            break;
        case 'about':
            alert('ℹ️ О приложении\n\nZapretgram v1.0.0\n© 2026 Zapretka\n\nМессенджер для общения в реальном времени');
            break;
        case 'export':
            alert('📥 Экспортирование данных\n\nВаши сообщения и контакты могут быть экспортированы в формате JSON');
            break;
    }
}

/* ════ ЭМОДЗИ, СТИКЕРЫ, GIF ПАНЕЛЬ ════ */
let currentRightTab = 'emoji';
let allStickers = [];

// Большой набор эмодзи (категории) - 300+ элементов
const emojiCategories = {
    emoji: [
        // Смайлики (60+)
        '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😙',
        '🥲', '😋', '😛', '😜', '🤪', '😌', '😔', '😑', '😐', '😶', '🤐', '🤨', '😏', '😒', '🙄', '😬', '🤥', '😌', '😔', '😪',
        '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '', '🤬', '🤡', '👿', '😈', '👹', '👺', '💀', '☠️', '👻', '👽', '👾', '🤖',
        // Коты (20+)
        '😺', '�', '�', '😻', '😼', '😽', '🙀', '😿', '😾', '�😸', '😹', '😻', '😼', '😽', '🙀', '😿', '😾', '�', '�', '�',
        // Животные (40+)
        '�', '�', '🦊', '�', '�', '�', '�', '🦁', '🐮', '🐷', '🐽', '🐸', '🐵', '🙈', '🙉', '🙊', '🐒', '🐔', '🐧', '🐦',
        '�', '�', '�', '🦆', '🦅', '🦉', '🦇', '�', '�', '�', '�', '�', '🪱', '�', '🦋', '�', '🐞', '🐜', '�', '�',
        // Еда (40+)
        '🍕', '🍔', '🍟', '🍗', '🌭', '🍖', '🌮', '🌯', '�', '�', '�', '�', '🍳', '🍞', '�', '🥖', '🥨', '🧀', '🥚', '🍳',
        '🧈', '🥞', '🥓', '🥩', '🍗', '🍖', '🌭', '🍔', '🍟', '🍕', '�', '�', '🍲', '🍛', '🍜', '🍝', '🍠', '🍢', '🍣', '🍤',
        // Напитки и фрукты (40+)
        '🍥', '🥠', '🥮', '🍱', '🍘', '🍙', '🍚', '🍗', '🍛', '🍜', '🍝', '🍠', '🍢', '🍣', '🍤', '🍥', '�', '�', '🍦', '🍧',
        '🍨', '🍩', '🍪', '🎂', '🍰', '�', '🍫', '🍬', '🍭', '🍮', '🍯', '🍼', '�', '☕', '🍵', '🍶', '🍾', '🍷', '🍸', '🍹',
        // Дополнительно (40+)
        '🍺', '🍻', '🥂', '�', '�', '�', '�', '�', '⚽', '🏀', '🏈', '⚾', '🥎', '🎾', '🏐', '🏉', '�', '🎳', '🏓', '🏸',
        '🏒', '🏑', '�', '🏏', '�', '⛳', '⛸️', '🎣', '🎽', '🎿', '�', '🥌', '🎯', '🪀', '🪃', '🎪', '🎨', '🎬', '🎤', '🎧'
    ],
    stickers: [
        // Праздники и события (60+)
        '🎃', '🎄', '🎆', '🎇', '✨', '🎈', '🎉', '🎊', '🎁', '🎀', '🎗️', '🎯', '🎲', '🎮', '🎰', '🎸', '🎹', '🎺', '🎷', '🥁',
        '🎻', '🎼', '🎤', '�', '📻', '🚗', '🚕', '🚙', '🚌', '🚎', '🏎️', '🚓', '🚑', '🚒', '🚐', '🛻', '🚚', '🚛', '🚜', '🏍️',
        '🛵', '🦯', '🦽', '🦼', '🛺', '🚲', '🛴', '🛹', '🛼', '🚏', '⛽', '🚨', '🚥', '🚦', '🛑', '🚧', '⚓', '⛵', '🛶', '🚤',
        // Технология (60+)
        '⛴️', '🛳️', '⛴️', '🚀', '🛸', '✈️', '🛫', '🛬', '🛰️', '💺', '🛶', '⛵', '🚤', '🛳️', '⛴️', '🚨', '�', '�', '🚘', '�',
        '�', '�', '�', '�', '🚋', '🚞', '🚝', '🚄', '🚅', '🚈', '🚂', '🚆', '🚇', '🚊', '🚉', '✈️', '🛫', '🛬', '🛰️', '💺',
        '�', '💻', '⌨️', '�️', '�️', '🖥️', '�️', '�️', '�', '�', '�', '�', '�', '�', '�', '�', '🎥', '🎬', '📺', '📻',
        // Природа и животные (60+)
        '🌍', '🌎', '🌏', '🌐', '�️', '�', '�', '�', '⛩️', '🏔️', '⛰️', '🌋', '⛰️', '🏕️', '⛺', '🏠', '🏡', '🏢', '🏣', '🏤',
        '🏥', '🏦', '🏧', '🏨', '🏩', '🏪', '🏫', '🏬', '🏭', '🏯', '🏰', '�', '�', '�', '⛪', '⛩️', '�', '�', '�', '⛩️',
        '�️', '�️', '🗾', '⛲', '⛺', '🏕️', '⛰️', '🏔️', '🌋', '⛰️', '🏕️', '⛺', '🏠', '🏡', '🏢', '🏣', '🏤', '🏥', '🏦', '🏧'
    ],
    gif: [
        // Медиа и развлечения (100+)
        '🎬', '📹', '📷', '📸', '🎥', '🎞️', '📽️', '🎦', '📺', '📻', '📡', '📢', '📣', '📯', '📼', '💿', '📀', '🎵', '🎶', '🎼',
        '🎤', '🎧', '🎷', '🎸', '🎹', '🥁', '🎺', '🎻', '🎲', '♟️', '🎯', '🎳', '🎮', '🎰', '🎪', '🎨', '🎭', '�️', '🎞️', '�️',
        '🎬', '🎤', '🎧', '🎼', '🎹', '🎸', '🎺', '🎷', '🥁', '🎻', '🎲', '🎯', '🎳', '🎮', '🎰', '🎪', '🎨', '🎭', '�️', '🎞️',
        '�', '�', '📀', '�', '🎶', '📻', '📡', '📢', '📣', '📯', '🔔', '🔕', '📯', '📻', '📡', '📢', '📣', '📯', '🔔', '🔕',
        '�', '�', '�', '�', '�', '�', '�', '�', '📯', '�', '📡', '📢', '📣', '�', '�', '�', '�', '�', '�', '📢',
        '📣', '�', '�', '�', '�', '�', '📡', '📢', '�', '�', '�', '🔕', '�', '�', '📡', '�', '�', '�', '�', '�',
        // Смайлики в движении (100+)
        '🕺', '�', '�️', '�', '�', '🧘', '🏃', '�', '🤸', '⛹️', '🏋️', '�', '�', '🤾', '🤺', '🏇', '⛷️', '🏂', '�🚂', '🏌️',
        '🎣', '🤼', '🤸', '⛹️', '🏋️', '�', '�', '🤾', '🤺', '🏇', '⛷️', '🏂', '🪂', '🏌️', '🎣', '🤼', '🤸', '⛹️', '🏋️', '�',
        '�', '🤾', '🤺', '🏇', '⛷️', '🏂', '🪂', '🏌️', '🎣', '🤼', '🤸', '⛹️', '🏋️', '�', '�', '🤾', '🤺', '🏇', '⛷️', '🏂',
        '🪂', '🏌️', '🎣', '🤼', '🤸', '⛹️', '🏋️', '�', '�', '🤾', '🤺', '🏇', '⛷️', '🏂', '🪂', '🏌️', '🎣', '🤼', '🤸', '⛹️'
    ]
};

// Инициализируем панель при загрузке
function initRightPanel() {
    renderStickers('emoji');
}

function switchRightTab(tab) {
    currentRightTab = tab;
    
    // Обновляем активный таб
    document.querySelectorAll('.right-tab').forEach(t => t.classList.remove('active'));
    event.target.classList.add('active');
    
    // Очищаем поиск
    const searchInput = document.getElementById('right-search');
    if (searchInput) searchInput.value = '';
    
    // Рендерим нужный контент
    renderStickers(tab);
}

function renderStickers(type) {
    const grid = document.getElementById('sticker-grid');
    if (!grid) return;
    
    grid.innerHTML = '';
    const items = emojiCategories[type] || emojiCategories['emoji'];
    
    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'sticker-item';
        div.innerText = item;
        div.onclick = () => insertSticker(item);
        div.style.cursor = 'pointer';
        grid.appendChild(div);
    });
}

function insertSticker(sticker) {
    const input = document.getElementById('msg-input');
    if (input) {
        input.value += sticker;
        input.focus();
    }
}

function filterStickers() {
    const searchInput = document.getElementById('right-search');
    if (!searchInput) return;
    
    const query = searchInput.value.toLowerCase();
    const items = document.querySelectorAll('.sticker-item');
    
    items.forEach(item => {
        if (!query || item.innerText.includes(query)) {
            item.style.display = 'flex';
        } else {
            item.style.display = 'none';
        }
    });
}
function renderBotsList() {
    const list = document.getElementById('bots-list');
    const bots = getActiveBots();
    
    if (bots.length === 0) {
        list.innerHTML = '<p style="color: #999; text-align: center;">Нет активных ботов</p>';
        return;
    }
    
    list.innerHTML = '';
    bots.forEach(botName => {
        const div = document.createElement('div');
        div.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid #eee; border-radius: 4px; margin-bottom: 5px; background: #f9f9f9;';
        
        const nameSpan = document.createElement('span');
        nameSpan.innerText = botName;
        nameSpan.style.fontWeight = 'bold';
        nameSpan.style.flex = '1';
        
        const deleteBtn = document.createElement('button');
        deleteBtn.innerText = '✕ Удалить';
        deleteBtn.style.cssText = 'padding: 5px 10px; background: #ff6b6b; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 12px;';
        deleteBtn.disabled = botName === 'Zapret Bot'; // Нельзя удалить основного бота
        if (botName === 'Zapret Bot') {
            deleteBtn.style.opacity = '0.5';
            deleteBtn.title = 'Основной бот не может быть удалён';
        }
        deleteBtn.onclick = () => {
            if (confirm(`Удалить бота "${botName}"?`)) {
                if (removeBot(botName)) {
                    renderContacts();
                    renderBotsList();
                }
            }
        };
        
        div.appendChild(nameSpan);
        div.appendChild(deleteBtn);
        list.appendChild(div);
    });
}

function addNewBot() {
    const input = document.getElementById('bot-name-input');
    const botName = input.value.trim();
    
    if (!botName) {
        alert('Введите имя бота');
        return;
    }
    
    if (botName.length > 30) {
        alert('Имя бота слишком длинное (максимум 30 символов)');
        return;
    }
    
    if (getActiveBots().includes(botName)) {
        alert('Бот с таким именем уже существует!');
        return;
    }
    
    addBot(botName);
    input.value = '';
    renderContacts();
    renderBotsList();
}

function removeDuplicates() {
    if (removeDuplicateBots()) {
        alert('✓ Дубликаты удалены!');
        renderContacts();
        renderBotsList();
    } else {
        alert('Дубликаты не найдены');
    }
}

function searchInChat() {
    // Поиск перенесён в setupSearch() — просто сфокусируем поле поиска
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.focus();
}

// Простая реализация модального звонка
let currentCall = null;
function startCall() {
    currentCall = { type: 'audio', peer: activeContact };
    showCallModal('Исходящий звонок: ' + (activeContact || 'Контакт'));
}

function startVideoCall() {
    currentCall = { type: 'video', peer: activeContact };
    showCallModal('Видеозвонок: ' + (activeContact || 'Контакт'));
}

function showCallModal(title) {
    const modal = document.getElementById('call-modal');
    if (!modal) return;
    document.getElementById('call-title').innerText = title;
    document.getElementById('call-status').innerText = 'Инициализация...';
    modal.style.display = 'flex';
}

function acceptCall() {
    const status = document.getElementById('call-status');
    if (!status) return;
    status.innerText = 'Соединено';
}

function hangupCall() {
    const modal = document.getElementById('call-modal');
    if (modal) modal.style.display = 'none';
    currentCall = null;
}

// Голосовая запись (используем MediaRecorder, если доступно)
let mediaRecorder = null;
let audioChunks = [];

// Инициализация микрофона один раз
async function initMicrophone() {
    if (microphoneStream) return; // Уже инициализирован
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        console.warn('getUserMedia не поддерживается');
        return;
    }
    
    try {
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        console.log('Микрофон инициализирован');
    } catch (err) {
        console.error('Ошибка при инициализации микрофона:', err.message);
    }
}

async function toggleRecording() {
    const btn = document.getElementById('voice-btn');
    if (!btn) return;
    
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        // остановить запись
        mediaRecorder.stop();
        btn.classList.remove('recording');
        btn.innerText = '🎙️';
        return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        // fallback: отправить заглушку голосового сообщения
        const msg = {
            from: me.name,
            to: activeContact,
            text: '[Voice message] (не поддерживается браузером)',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            type: 'voice'
        };
        messages.push(msg);
        localStorage.setItem('zapretka_messages', JSON.stringify(messages));
        if (channel) channel.postMessage({ type: 'messages_update', messages });
        renderMessages();
        return;
    }

    try {
        // Инициализируем микрофон если ещё не инициализирован
        if (!microphoneStream) {
            await initMicrophone();
        }
        
        if (!microphoneStream) {
            alert('Не удалось получить доступ к микрофону');
            return;
        }
        
        mediaRecorder = new MediaRecorder(microphoneStream);
        audioChunks = [];
        mediaRecorder.ondataavailable = e => audioChunks.push(e.data);
        mediaRecorder.onstop = () => {
            const blob = new Blob(audioChunks, { type: 'audio/webm' });
            const url = URL.createObjectURL(blob);
            const fileSize = (blob.size / 1024).toFixed(1); // размер в KB
            const voiceId = 'voice_' + Date.now();
            const msg = {
                from: me.name,
                to: activeContact,
                text: `<div class="custom-voice-player" data-voice-id="${voiceId}" data-src="${url}"><div class="voice-play-btn" onclick="playVoice('${voiceId}')">▶</div><div class="voice-content"><div class="voice-progress-container"><input type="range" class="voice-progress" id="progress-${voiceId}" min="0" max="100" value="0" onchange="seekVoice('${voiceId}', this.value)"><div class="voice-waveform"></div></div><div class="voice-info"><span class="voice-time" id="time-${voiceId}">0:00</span><span class="voice-duration" id="duration-${voiceId}">0:00</span></div></div><audio id="audio-${voiceId}" src="${url}" style="display:none;"></audio></div>`,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                type: 'voice'
            };
            messages.push(msg);
            localStorage.setItem('zapretka_messages', JSON.stringify(messages));
            if (channel) channel.postMessage({ type: 'messages_update', messages });
            renderMessages();
            // НЕ останавливаем поток! Оставляем его для следующей записи
        };
        mediaRecorder.start();
        btn.classList.add('recording');
        btn.innerText = '⏺';
    } catch (err) {
        alert('Ошибка при записи: ' + err.message);
    }
}

// Воспроизведение голосового сообщения
function playVoice(voiceId) {
    const audio = document.getElementById('audio-' + voiceId);
    const btn = document.querySelector(`[data-voice-id="${voiceId}"] .voice-play-btn`);
    const timeEl = document.getElementById('time-' + voiceId);
    const progressEl = document.getElementById('progress-' + voiceId);
    const durationEl = document.getElementById('duration-' + voiceId);
    
    if (!audio) return;
    
    if (audio.paused) {
        // Первый раз - загружаем metadata
        if (audio.duration === 0) {
            audio.onloadedmetadata = () => {
                const mins = Math.floor(audio.duration / 60);
                const secs = Math.floor(audio.duration % 60);
                durationEl.innerText = `${mins}:${secs.toString().padStart(2, '0')}`;
            };
        } else {
            const mins = Math.floor(audio.duration / 60);
            const secs = Math.floor(audio.duration % 60);
            durationEl.innerText = `${mins}:${secs.toString().padStart(2, '0')}`;
        }
        
        audio.play();
        btn.classList.add('playing');
        btn.innerText = '⏸';
        
        // Обновляем прогресс и время
        const updateProgress = () => {
            if (audio.duration) {
                const percent = (audio.currentTime / audio.duration) * 100;
                if (progressEl) {
                    progressEl.value = percent;
                    progressEl.style.setProperty('--progress-width', percent + '%');
                }
            }
            
            const mins = Math.floor(audio.currentTime / 60);
            const secs = Math.floor(audio.currentTime % 60);
            timeEl.innerText = `${mins}:${secs.toString().padStart(2, '0')}`;
            
            if (!audio.paused) requestAnimationFrame(updateProgress);
        };
        updateProgress();
        
        audio.onended = () => {
            btn.classList.remove('playing');
            btn.innerText = '▶';
            if (progressEl) progressEl.value = 0;
            timeEl.innerText = '0:00';
        };
    } else {
        audio.pause();
        btn.classList.remove('playing');
        btn.innerText = '▶';
    }
}

// Поиск в голосовом сообщении
function seekVoice(voiceId, value) {
    const audio = document.getElementById('audio-' + voiceId);
    const timeEl = document.getElementById('time-' + voiceId);
    const progressEl = document.getElementById('progress-' + voiceId);
    
    if (!audio || !audio.duration) return;
    
    audio.currentTime = (value / 100) * audio.duration;
    
    // Обновляем отображение времени
    const mins = Math.floor(audio.currentTime / 60);
    const secs = Math.floor(audio.currentTime % 60);
    timeEl.innerText = `${mins}:${secs.toString().padStart(2, '0')}`;
    
    // Обновляем визуальную часть прогресса
    if (progressEl) {
        progressEl.style.setProperty('--progress-width', value + '%');
    }
}

// Вызов игр (можно добавить позже)
function openTTT() { alert('Игра "Крестики-нолики" будет скоро!'); }
function openSlots() { alert('Игровой автомат будет скоро!'); }

/* ---------- ФУНКЦИЯ ПОИСКА ПО СООБЩЕНИЯМ И КОНТАКТАМ ---------- */
function setupSearch() {
    const searchInput = document.getElementById('search-input');
    if (!searchInput) return;
    
    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase().trim();
        
        if (!query) {
            // Если поле пусто — показываем все контакты
            renderContacts();
            return;
        }
        
        // Ищем контакты и сообщения
        const list = document.getElementById('contacts-list');
        if (!list) return;
        list.innerHTML = '';
        
        // 1. Поиск по контактам (имена пользователей)
        const allContacts = [
            { name: 'Zapret Bot', avatar: 'https://i.pravatar.cc/48?u=bot', type: 'bot' },
            ...(users || [])
        ];
        
        const matchedContacts = allContacts.filter(c => 
            c.name.toLowerCase().includes(query)
        );
        
        if (matchedContacts.length > 0) {
            const header = document.createElement('div');
            header.className = 'search-header';
            header.innerText = '👥 Контакты (' + matchedContacts.length + ')';
            list.appendChild(header);
            
            matchedContacts.forEach(c => {
                addContactToSidebar(c.name, '', c.avatar, '');
            });
        }
        
        // 2. Поиск по сообщениям
        const matchedMessages = (messages || []).filter(m =>
            (m.text && m.text.toLowerCase().includes(query)) ||
            (m.from && m.from.toLowerCase().includes(query))
        );
        
        if (matchedMessages.length > 0) {
            const header = document.createElement('div');
            header.className = 'search-header';
            header.style.marginTop = '20px';
            header.innerText = '💬 Сообщения (' + matchedMessages.length + ')';
            list.appendChild(header);
            
            // Группируем сообщения по чату
            const grouped = {};
            matchedMessages.forEach(m => {
                const chat = m.from === me.name ? m.to : m.from;
                if (!grouped[chat]) grouped[chat] = [];
                grouped[chat].push(m);
            });
            
            Object.keys(grouped).forEach(chat => {
                const chatDiv = document.createElement('div');
                chatDiv.className = 'search-chat-group';
                chatDiv.style.padding = '10px 12px';
                chatDiv.style.borderLeft = '3px solid #ff4d6d';
                chatDiv.style.cursor = 'pointer';
                chatDiv.style.marginBottom = '10px';
                chatDiv.style.borderRadius = '6px';
                chatDiv.style.background = 'rgba(255, 77, 109, 0.05)';
                chatDiv.onclick = () => {
                    activeContact = chat;
                    renderContacts();
                    renderMessages();
                    searchInput.value = '';
                    searchInput.focus();
                };
                
                chatDiv.innerHTML = `
                    <strong>${chat}</strong><br>
                    <small style="color: #aaa;">${grouped[chat].length} совпаден${grouped[chat].length === 1 ? 'ие' : 'ий'}</small>
                `;
                list.appendChild(chatDiv);
            });
        }
        
        if (matchedContacts.length === 0 && matchedMessages.length === 0) {
            const noResults = document.createElement('div');
            noResults.style.textAlign = 'center';
            noResults.style.padding = '30px 15px';
            noResults.style.color = '#888';
            noResults.innerText = '❌ Ничего не найдено';
            list.appendChild(noResults);
        }
    });
}

// При загрузке страницы — проверяем сохранённую сессию и восстанавливаем её автоматически
window.addEventListener('load', () => {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('current_user')) {
        const userName = sessionStorage.getItem('current_user');
        const savedUserData = JSON.parse(localStorage.getItem('zapretka_user_' + userName));
        if (savedUserData) {
            me = { name: userName, ...savedUserData };
        } else {
            const userProfile = (users || []).find(u => u.name === userName);
            if (userProfile) me = { ...userProfile };
        }
        if (me.name) {
            // Скрываем экран входа и показываем основное приложение, затем инициализируем
            document.getElementById('auth-screen').style.display = 'none';
            document.getElementById('main-app').style.display = 'grid';
            initApp();
        }
    }
});

/* Переключение видимости архива */
function toggleArchivedSection() {
    const archivedSection = document.querySelector('.archived-section');
    if (!archivedSection) return;
    
    const isHidden = archivedSection.style.display === 'none';
    archivedSection.style.display = isHidden ? 'block' : 'none';
    
    // Сохраняем состояние в localStorage
    localStorage.setItem('zapretka_archive_visible', JSON.stringify(!isHidden));
}

/* ════ КОНТЕКСТНОЕ МЕНЮ (ПРАВАЯ КНОПКА МЫШИ) ════ */
let currentContextChat = null;

// Отключаем браузерное контекстное меню и показываем наше
document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    
    // Проверяем, нажали ли на чат/контакт
    const chatRow = e.target.closest('.chat-row');
    if (chatRow) {
        const chatName = chatRow.querySelector('.chat-name')?.textContent?.trim();
        currentContextChat = chatName ? chatName.replace(/^[🤖⭐📢📥]?\s*/, '') : null;
        
        if (currentContextChat) {
            showContextMenu(e.clientX, e.clientY);
        }
    }
});

// Закрываем контекстное меню при клике
document.addEventListener('click', () => {
    hideContextMenu();
});

function showContextMenu(x, y) {
    const menu = document.getElementById('context-menu');
    if (!menu) return;
    
    menu.classList.add('active');
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
    
    // Убедимся, что меню не выходит за границы экрана
    setTimeout(() => {
        const rect = menu.getBoundingClientRect();
        if (rect.right > window.innerWidth) {
            menu.style.left = (window.innerWidth - rect.width - 10) + 'px';
        }
        if (rect.bottom > window.innerHeight) {
            menu.style.top = (window.innerHeight - rect.height - 10) + 'px';
        }
    }, 0);
}

function hideContextMenu() {
    const menu = document.getElementById('context-menu');
    if (menu) {
        menu.classList.remove('active');
    }
}

function handleContextMenu(action) {
    if (!currentContextChat) return;
    
    hideContextMenu();
    
    switch(action) {
        case 'archive':
            archiveChat(currentContextChat);
            alert(`✅ Чат "${currentContextChat}" архивирован`);
            renderContacts();
            break;
            
        case 'unmute':
            alert(`📌 Чат "${currentContextChat}" откреплен`);
            break;
            
        case 'silent':
            alert(`🔇 Уведомления отключены для "${currentContextChat}"`);
            break;
            
        case 'mark-read':
            alert(`✅ Чат "${currentContextChat}" отмечен как прочитанный`);
            break;
            
        case 'add-folder':
            alert(`📁 Выберите папку для "${currentContextChat}"`);
            break;
            
        case 'clear-history':
            if (confirm(`🧹 Очистить историю чата с "${currentContextChat}"?\n\nЭто нельзя будет отменить!`)) {
                // Удаляем все сообщения с этим контактом
                messages = messages.filter(m => !(
                    (m.from === currentContextChat && m.to === me.name) ||
                    (m.from === me.name && m.to === currentContextChat)
                ));
                localStorage.setItem('zapretka_messages', JSON.stringify(messages));
                renderMessages();
                renderContacts();
                alert(`✅ История чата с "${currentContextChat}" очищена`);
            }
            break;
            
        case 'delete':
            if (confirm(`🗑️ Удалить чат с "${currentContextChat}"?\n\nЭто нельзя будет отменить!`)) {
                // Удаляем все сообщения и архивируем (или можем сделать удаление из бд)
                archiveChat(currentContextChat);
                messages = messages.filter(m => !(
                    (m.from === currentContextChat && m.to === me.name) ||
                    (m.from === me.name && m.to === currentContextChat)
                ));
                localStorage.setItem('zapretka_messages', JSON.stringify(messages));
                renderContacts();
                renderMessages();
                alert(`✅ Чат с "${currentContextChat}" удален`);
            }
            break;
    }
}
