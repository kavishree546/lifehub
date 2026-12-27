/**
 * Strategy & Factory Patterns for pluggable OCR, AI, and Notification providers.
 *
 * Eliminates duplicated GoogleGenerativeAI boilerplate across classification,
 * extraction, summary, and chat services while giving a single point for
 * circuit-breaking, timeouts, and honest fallback behavior.
 */
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { getGeminiApiKey } = require('../../services/gemini');
const { geminiBreaker } = require('../security/ResilientHttp');
const config = require('../../config/env');

class GeminiClientFactory {
  static _instance = null;
  static _cachedKey = null;

  static getModel(generationConfig = {}) {
    const apiKey = getGeminiApiKey();
    if (!apiKey) return null;

    if (!this._instance || this._cachedKey !== apiKey) {
      this._instance = new GoogleGenerativeAI(apiKey);
      this._cachedKey = apiKey;
    }

    return this._instance.getGenerativeModel({
      model: config.geminiModel,
      generationConfig
    });
  }

  static async generateText(prompt, options = {}) {
    const model = this.getModel(options.generationConfig || {});
    if (!model) return null;

    return geminiBreaker.execute(
      async () => {
        const result = await model.generateContent(prompt);
        return result.response.text().trim();
      },
      {
        retries: options.retries ?? 1,
        timeoutMs: options.timeoutMs ?? 12000
      }
    );
  }
}

/**
 * Notification Channel Factory (Email / SMS / Mock).
 */
class NotificationChannelFactory {
  static create(type, handlers = {}) {
    switch (String(type).toLowerCase()) {
      case 'email':
        return {
          name: 'email',
          send: ({ to, subject, text, html }) => handlers.sendEmail({ to, subject, text, html })
        };
      case 'sms':
        return {
          name: 'sms',
          send: ({ to, body }) => handlers.sendSms({ to, body })
        };
      default:
        throw new Error(`Unsupported notification channel: ${type}`);
    }
  }
}

module.exports = { GeminiClientFactory, NotificationChannelFactory };
