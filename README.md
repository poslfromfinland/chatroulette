# Random video chat

Файлы: `index.html`, `server.js`, `package.json`, `README.md`. Папок нет.

## Render
1. Загрузите все 4 файла в репозиторий GitHub (в корень).
2. Render → New → Web Service → выберите репозиторий.
3. Runtime: Node. Build Command: `npm install`. Start Command: `node server.js`.
4. Откройте выданный адрес https://имя.onrender.com с двух устройств.

## Если не соединяется
Добавьте в Render → Environment переменные TURN_URL, TURN_USERNAME, TURN_CREDENTIAL
(TURN-сервер нужен для некоторых сетей).

## Локально
`npm install`, затем `npm start`, адрес http://localhost:3000
