const isPlaceholderGeminiKey = (value = '') => {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;

  const placeholders = [
    'your_gemini_api_key',
    'your_api_key_here',
    'your_gemini_key',
    'gemini_api_key',
    'replace-me',
    'replace_with_real_key',
    'aizasy...',
    'AIzaSy...',
    'your_key_here'
  ];

  return placeholders.some((item) => normalized.includes(item)) || normalized.includes('...');
};

const getGeminiApiKey = () => {
  const candidates = [process.env.GEMINI_API_KEY, process.env.GOOGLE_API_KEY];

  for (const candidate of candidates) {
    if (candidate && !isPlaceholderGeminiKey(candidate)) {
      return candidate.trim();
    }
  }

  return '';
};

module.exports = { getGeminiApiKey };
