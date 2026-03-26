// ════════════════════════════════════════════════════════════════════
// УПРАВЛЕНИЕ ДАННЫМИ ПОЛЬЗОВАТЕЛЕЙ И БОТОВ
// ════════════════════════════════════════════════════════════════════

// Данные пользователей (5 тестовых пользователей)
const users = [
    { name: 'Саня', avatar: 'https://i.pravatar.cc/100?u=sanya', nickname: '', birthplace: '', birthyear: '', bio: '' },
    { name: 'Маша', avatar: 'https://i.pravatar.cc/100?u=masha', nickname: '', birthplace: '', birthyear: '', bio: '' },
    { name: 'Тимур', avatar: 'https://i.pravatar.cc/100?u=timur', nickname: '', birthplace: '', birthyear: '', bio: '' },
    { name: 'Александр', avatar: 'https://i.pravatar.cc/100?u=aleksandr', nickname: '', birthplace: '', birthyear: '', bio: '' },
    { name: 'Иван', avatar: 'https://i.pravatar.cc/100?u=ivan', nickname: '', birthplace: '', birthyear: '', bio: '' }
];

// ════ СИСТЕМА УПРАВЛЕНИЯ БОТАМИ ════
// Используем localStorage для хранения списка активных ботов
function getActiveBots() {
    const stored = localStorage.getItem('zapretka_bots');
    return stored ? JSON.parse(stored) : ['Zapret Bot'];
}

function saveBots(botList) {
    localStorage.setItem('zapretka_bots', JSON.stringify(botList));
}

function addBot(botName, botAvatar = 'https://i.pravatar.cc/48?u=bot', botPreview = 'Привет! Я новый бот.') {
    const bots = getActiveBots();
    if (!bots.includes(botName)) {
        bots.push(botName);
        saveBots(bots);
        return true;
    }
    return false; // Уже существует
}

function removeBot(botName) {
    if (botName === 'Zapret Bot') return false; // Нельзя удалить основного бота
    const bots = getActiveBots();
    const idx = bots.indexOf(botName);
    if (idx > -1) {
        bots.splice(idx, 1);
        saveBots(bots);
        return true;
    }
    return false;
}

function removeDuplicateBots() {
    const bots = getActiveBots();
    const unique = [...new Set(bots)];
    if (unique.length < bots.length) {
        saveBots(unique);
        return true;
    }
    return false;
}

// Список чатов — динамически строим из активных ботов
function getChats() {
    const activeBots = getActiveBots();
    return activeBots.map(botName => ({
        id: botName.toLowerCase().replace(/\s+/g, '_'),
        name: botName,
        type: 'channel',
        pinned: botName === 'Zapret Bot', // Основной бот всегда пиннут
        avatar: 'https://i.pravatar.cc/48?u=bot',
        preview: botName === 'Zapret Bot' 
            ? 'Привет! Я Zapret Bot — напиши что-нибудь.' 
            : `Это ${botName}`
    }));
}

// Для совместимости — используем как константу, но динамически обновляем
const chats = getChats();