const fs = require('fs');
const path = require('path');

class Logger {
  constructor() {
    this.logsDir = path.join(__dirname, '..', 'logs');
    this.ensureLogsDir();
  }

  ensureLogsDir() {
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
  }

  getDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  getTimestamp() {
    return new Date().toISOString();
  }

  getLogFilePath(type = 'app') {
    const dateString = this.getDateString();
    return path.join(this.logsDir, `${type}-${dateString}.log`);
  }

  writeToFile(filePath, message) {
    try {
      const timestamp = this.getTimestamp();
      const logMessage = `[${timestamp}] ${message}\n`;
      fs.appendFileSync(filePath, logMessage);
    } catch (error) {
      console.error('Failed to write to log file:', error.message);
    }
  }

  // Log general application messages
  info(message) {
    const logFile = this.getLogFilePath('app');
    this.writeToFile(logFile, `[INFO] ${message}`);
    console.log(`[INFO] ${message}`);
  }

  // Log errors
  error(message) {
    const logFile = this.getLogFilePath('error');
    this.writeToFile(logFile, `[ERROR] ${message}`);
    console.error(`[ERROR] ${message}`);
  }

  // Log LLM request/response data
  llmRequest(data) {
    const logFile = this.getLogFilePath('llm-requests');
    const message = `[LLM-REQUEST] ${JSON.stringify(data, null, 2)}`;
    this.writeToFile(logFile, message);
    console.log(`[LLM-REQUEST] ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }

  llmResponse(data) {
    const logFile = this.getLogFilePath('llm-responses');
    const message = `[LLM-RESPONSE] ${typeof data === 'string' ? data : JSON.stringify(data, null, 2)}`;
    this.writeToFile(logFile, message);
    console.log(`[LLM-RESPONSE] ${typeof data === 'string' ? data.substring(0, 200) + '...' : JSON.stringify(data).substring(0, 200) + '...'}`);
  }

  // Log translation data
  translation(direction, original, translated) {
    const logFile = this.getLogFilePath('translations');
    const message = `[TRANSLATION-${direction}] Original: ${original.substring(0, 100)}... → Translated: ${translated.substring(0, 100)}...`;
    this.writeToFile(logFile, message);
    console.log(`[TRANSLATION-${direction}] ${original.substring(0, 50)}... → ${translated.substring(0, 50)}...`);
  }
}

// Create singleton instance
const logger = new Logger();

module.exports = logger;