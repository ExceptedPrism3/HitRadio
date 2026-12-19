const fs = require('fs');
const path = require('path');
const util = require('util');

const logsDir = path.join(__dirname, '..', 'logs');
const MAX_LOG_DAYS = 14;

if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
}

function getFormattedDate() {
    const date = new Date();
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
}

function pruneOldLogs() {
    const cutoff = Date.now() - MAX_LOG_DAYS * 24 * 60 * 60 * 1000;
    try {
        for (const file of fs.readdirSync(logsDir)) {
            if (!file.endsWith('.log')) continue;
            const fullPath = path.join(logsDir, file);
            const stat = fs.statSync(fullPath);
            if (stat.mtimeMs < cutoff) {
                fs.unlinkSync(fullPath);
            }
        }
    } catch (_) {
        /* ignore cleanup errors */
    }
}

let currentLogDate = getFormattedDate();
let logStream = fs.createWriteStream(path.join(logsDir, `${currentLogDate}.log`), { flags: 'a' });
pruneOldLogs();

function ensureLogFile() {
    const today = getFormattedDate();
    if (today !== currentLogDate) {
        logStream.end();
        currentLogDate = today;
        logStream = fs.createWriteStream(path.join(logsDir, `${currentLogDate}.log`), {
            flags: 'a',
        });
        pruneOldLogs();
    }
}

const originalConsoleLog = console.log;
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;
const originalConsoleInfo = console.info;

function logToFile(level, args) {
    ensureLogFile();
    const timestamp = new Date().toISOString();
    const message = util.format(...args);
    logStream.write(`[${timestamp}] ${level}: ${message}\n`);
}

console.log = (...args) => {
    logToFile('LOG', args);
    originalConsoleLog.apply(console, args);
};

console.error = (...args) => {
    logToFile('ERROR', args);
    originalConsoleError.apply(console, args);
};

console.warn = (...args) => {
    logToFile('WARN', args);
    originalConsoleWarn.apply(console, args);
};

console.info = (...args) => {
    logToFile('INFO', args);
    originalConsoleInfo.apply(console, args);
};

module.exports = {
    log: console.log,
    error: console.error,
    warn: console.warn,
    info: console.info,
};
