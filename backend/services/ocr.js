const fs = require('fs');
const pdf = require('pdf-parse');
const Tesseract = require('tesseract.js');

/**
 * Extracts text from either a Buffer (preferred for decrypted in-memory streams!)
 * or a file path on disk (fallback).
 */
const extractTextFromBuffer = async (fileBuffer, mimeType = '') => {
  try {
    if (!fileBuffer || fileBuffer.length === 0) {
      return '';
    }

    if (mimeType === 'application/pdf') {
      const data = await pdf(fileBuffer);
      const cleanedText = (data.text || '').trim();
      return cleanedText.length > 20 ? cleanedText : '';
    }

    if (mimeType.startsWith('image/')) {
      const result = await Tesseract.recognize(fileBuffer, 'eng');
      return (result.data.text || '').trim();
    }

    throw new Error(`Unsupported mime type for text extraction: ${mimeType}`);
  } catch (error) {
    console.error('[OCR] Error during buffer text extraction:', error.message);
    return '';
  }
};

const extractText = async (filePath, mimeType) => {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  const buffer = await fs.promises.readFile(filePath);
  return extractTextFromBuffer(buffer, mimeType);
};

module.exports = { extractText, extractTextFromBuffer };
