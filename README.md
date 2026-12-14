# J.A.R.V.I.S. // Affise Sentinel

Мониторинг аффилиата в Affise в стиле JARVIS: новые хосты, регистрации и FTD с эффектами и голосом.

Два способа запуска:
- **A. Через GitHub Pages** (постоянная ссылка, ничего не держать запущенным)
- **B. Локально** (`start.command`, без GitHub и Cloudflare)

---

## A. GitHub Pages + Cloudflare Worker

GitHub Pages отдает только статичные файлы, а Affise не пускает запросы из браузера (CORS). Поэтому между ними стоит маленький бесплатный Cloudflare Worker (файл `worker/worker.js`). Он же проверяет логин и пароль и хранит API-ключ.

### 1. Залить на GitHub

```bash
cd JARVIS-Affise
git init
git add .
git commit -m "JARVIS Affise Sentinel"
git branch -M main
git remote add origin https://github.com/ТВОЙ_НИК/jarvis.git
git push -u origin main
```

(Репозиторий `jarvis` сначала создай на github.com → New repository. Можно приватный, но тогда Pages доступен только на платном GitHub.)

### 2. Включить Pages

Репозиторий → **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main`, папка `/ (root)` → Save.

Через 1-2 минуты страница будет тут: `https://ТВОЙ_НИК.github.io/jarvis/`

### 3. Создать Worker

1. https://dash.cloudflare.com → **Workers & Pages → Create → Create Worker**, имя например `jarvis-proxy` → Deploy.
2. **Edit code** → удали все → вставь содержимое `worker/worker.js` → **Deploy**.
3. Worker → **Settings → Variables and Secrets → Add**:

| Имя | Тип | Значение |
|---|---|---|
| `ALLOWED_ORIGIN` | Text | `https://ТВОЙ_НИК.github.io` (без `/jarvis` и слеша в конце) |
| `AFFISE_BASE` | Text | `https://api-ВАША_СЕТЬ.affise.com` |
| `AFFISE_KEY` | **Secret** | админский API-ключ Affise |
| `JARVIS_USER` | Text | логин для входа |
| `JARVIS_PASS` | **Secret** | пароль (длинный!) |
| `TOKEN_SECRET` | **Secret** | любая случайная строка 40+ символов |
| `TOKEN_DAYS` | Text | необязательно, сколько дней помнить вход (по умолчанию 30) |

4. Скопируй адрес Worker: `https://jarvis-proxy.ТВОЙ_АККАУНТ.workers.dev`

Случайную строку для TOKEN_SECRET можно получить в терминале: `openssl rand -hex 32`

### 4. Войти

Открой страницу Pages → ИНИЦИАЛИЗАЦИЯ → появится экран входа: Proxy URL (адрес Worker), логин, пароль.
Дальше в настройках (S) укажи только **ID аффилиата** и цели. API-ключ в браузере не нужен, он лежит в Worker.

Чтобы на других устройствах не вводить Proxy URL, впиши его в `index.html` в строку `const DEFAULT_PROXY = '';` и сделай push.

### Безопасность

- Страница на github.io публичная, но без входа она пустая: данные отдает только Worker и только с действующим токеном.
- API-ключ и адрес Affise хранятся в секретах Cloudflare, в коде их нет.
- Неверный пароль тормозится на 1,5 сек; ставь длинный пароль.
- Выйти: настройки → ВЫЙТИ. Разлогинить все устройства разом: поменяй `TOKEN_SECRET` в Worker.

### Обновление

Меняешь `index.html` → `git commit -am "update" && git push` → через минуту Pages обновится.

---

## B. Локально

**Mac:** двойной клик по `start.command` (если ругается: правый клик → Открыть).
**Windows:** `start.bat`.
**Вручную:** `python3 jarvis.py` → http://127.0.0.1:8777/

Логин не нужен. В настройках укажи API URL (`https://api-ВАША_СЕТЬ.affise.com`), API-ключ и ID аффа: роль прокси выполняет `jarvis.py`.

---

## Что откуда берется

| Событие | Эндпоинт | Реакция |
|---|---|---|
| Новый хост | `/3.0/stats/custom` (traffic.uniq по часам), гео из `/3.0/stats/clicks` | уведомление + тихий сигнал + радар |
| Регистрация | `/3.0/stats/conversions`, goal из списка REG | баннер + волна + голос |
| FTD | `/3.0/stats/conversions`, goal из списка FTD | полноэкранный алерт, частицы, тряска, голос |

При старте существующие за сегодня конверсии берутся как база, алерты только на новые. Цели (goal) для REG и FTD назначаются в настройках, там же список найденных за сегодня целей.

## Клавиши

`1` тест хоста · `2` тест регистрации · `3` тест FTD · `M` звук · `S` настройки · `F` полный экран

## Советы

- Голос: на Mac скачай русский «Yuri» или «Milena (улучшенный)» в Системных настройках → Универсальный доступ → Устная речь, потом выбери в настройках JARVIS.
- Переменные во фразах: `{offer} {geo} {payout} {currency} {goal} {sub1} {count_reg} {count_ftd} {hosts} {aff} {affname}`.
- Бесплатный тариф Cloudflare: 100 000 запросов в день. При опросе раз в 20 сек это примерно 13 000 в сутки, с запасом.
- DEMO-режим в настройках работает без API.
