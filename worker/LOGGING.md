# Система логирования Worker

## Уровни логирования

- **INFO** (Cyan) - Общая информация о процессе
- **SUCCESS** (Green) - Успешные операции
- **WARNING** (Yellow) - Предупреждения
- **ERROR** (Red) - Ошибки
- **DEBUG** (Gray) - Детальная отладочная информация

## Компоненты

- **MAIN** - Главный цикл воркера
- **TG** - Telegram uploader
- **DB** - Операции с базой данных
- **REC-{username}** - Запись конкретной модели

## Что логируется

### При старте:
- 🚀 Инициализация воркера
- ✅ Подключение к БД и загрузка настроек
- 🔧 Настройка MAX_CONCURRENT_FFMPEG
- 📱 Статус Telegram upload

### В основном цикле (каждую минуту):
- 📊 Статистика: потоки, ожидающие задачи, активные ffmpeg

### При записи:
- 🎥 Начало потока записи
- ✅ Получен HLS URL
- 🎬 Запуск ffmpeg
- 📁 Путь к выходному файлу
- ⚙️ Время сегмента
- 📹 Текущий сегмент и размер
- ✅ Завершенные сегменты
- 📤 Постановка в очередь на загрузку
- 📊 Общее количество сегментов
- 🎯 Завершение сессии записи

### Ошибки:
- ❌ Ошибки получения HLS
- ❌ Ошибки ffmpeg
- ⚠️ Нет видео файлов
- 💀 Превышение лимита попыток

## Примеры

```
[13:05:42] [MAIN] INFO: 🚀 Initializing worker...
[13:05:42] [MAIN] SUCCESS: ✅ Database connected and settings loaded
[13:05:42] [MAIN] SUCCESS: 🔧 MAX_CONCURRENT_FFMPEG set to 10
[13:05:42] [MAIN] INFO: 📱 Telegram upload: DISABLED
[13:05:42] [MAIN] INFO: 🔄 Starting main loop...
[13:06:02] [MAIN] INFO: 📊 Loop #3 | Threads: 0/10 | Waiting: 1 | Active ffmpeg: 0
[13:06:02] [MAIN] INFO: 🎥 Starting recording for username (mid: 518c6fcb...)
[13:06:03] [REC-username] INFO: 🎥 Starting recording thread for username
[13:06:05] [REC-username] SUCCESS: ✅ HLS URL found for username: https://...
[13:06:05] [REC-username] INFO: 🎬 Starting ffmpeg recording for username
[13:06:05] [REC-username] INFO: 📁 Output path: /path/to/recordings/username/20260404_130605_username_%03d.mp4
[13:06:05] [REC-username] INFO: ⚙️ Segment time: 300s
[13:06:05] [REC-username] INFO: 🚀 Starting ffmpeg process
[13:06:15] [REC-username] INFO: 📹 Current segment: 20260404_130605_username_000.mp4 (15.3MB)
[13:11:05] [REC-username] SUCCESS: ✅ Segment completed: 20260404_130605_username_000.mp4 (245.7MB)
```
