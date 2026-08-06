export type SupportedLanguage = 'gujarati' | 'hindi' | 'english';

export interface ConversationState {
  language: SupportedLanguage;
  languageLocked: boolean;
}

const neutralShortMessages = [
  'hi',
  'hello',
  'ok',
  'okay',
  'yes',
  'no',
  'thanks',
  'thank you',
  'bye'
];

const romanGujaratiWords = [
  'maru', 'maro', 'mari', 'mare', 'mane', 'tame', 'tamne', 'taru', 'tari', 'su', 'shu', 
  'che', 'chhe', 'cho', 'kem', 'maja', 'vat', 'karvi', 'karvu', 'bol', 'bolo', 'joiye', 
  'nathi', 'haa', 'ha', 'bhai', 'sathe', 'aap', 'aapo', 'moklo', 'karo', 'thai', 'hatu', 
  'hase', 'chu', 'chhu'
];

const romanHindiWords = [
  'me', 'mein', 'ko', 'se', 'ki', 'ka', 'ke', 'hai', 'hu', 'hoon', 'bhai', 'baat', 
  'bolo', 'bol', 'aap', 'tum', 'mujhe', 'mera', 'meri', 'mere', 'tumhara', 'karo', 
  'tha', 'thi', 'the', 'kya', 'kuch', 'hoga', 'naam', 'namaste', 'acha', 'accha'
];

const gujaratiPhrases = [
  'gujarati ma bol', 'gujrati ma bol', 'gujrati ms bol', 'su bole tu', 'shu bole tu',
  'maru name', 'mane joiye', 'mare vat karvi che', 'kem cho', 'hu maja ma chu'
];

const hindiPhrases = [
  'hindi me bolo', 'hindi mein bolo', 'hindi me bol'
];

export function detectLanguage(text: string, currentState: ConversationState): SupportedLanguage {
  const normalized = text.toLowerCase().trim().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, '');
  const words = normalized.split(/\s+/).filter(Boolean);

  // 1. Explicit Language Commands
  if (
    normalized.includes('gujarati ma bol') ||
    normalized.includes('gujrati ma bol') ||
    normalized.includes('gujrati ms bol') || // treat ms as typo
    normalized.includes('gujarati bolo') ||
    normalized.includes('gujrati bolo') ||
    normalized.includes('ગુજરાતી માં બોલો') ||
    normalized.includes('ગુજરાતી બોલો')
  ) {
    currentState.language = 'gujarati';
    currentState.languageLocked = true;
    return 'gujarati';
  }

  if (
    normalized.includes('hindi me bolo') ||
    normalized.includes('hindi mein bolo') ||
    normalized.includes('हिंदी में बोलो')
  ) {
    currentState.language = 'hindi';
    currentState.languageLocked = true;
    return 'hindi';
  }

  if (
    normalized.includes('speak in english') ||
    normalized.includes('english me bolo') ||
    normalized.includes('reply in english')
  ) {
    currentState.language = 'english';
    currentState.languageLocked = true;
    return 'english';
  }

  // 2. Locked conversation language
  if (currentState.languageLocked) {
    return currentState.language;
  }

  // 3. Neutral Short Messages check
  if (words.length <= 2) {
    const isNeutral = words.some(w => neutralShortMessages.includes(w));
    if (isNeutral && currentState.language) {
      return currentState.language;
    }
  }

  // 4. Gujarati Unicode script
  const hasGujaratiScript = /[\u0A80-\u0AFF]/.test(text);
  if (hasGujaratiScript) {
    return 'gujarati';
  }

  // 5. Hindi Unicode script
  const hasDevanagariScript = /[\u0900-\u097F]/.test(text);
  if (hasDevanagariScript) {
    return 'hindi';
  }

  // 6. Phrase matches
  const hasGujaratiPhrase = gujaratiPhrases.some(phrase => normalized.includes(phrase));
  if (hasGujaratiPhrase) {
    return 'gujarati';
  }

  const hasHindiPhrase = hindiPhrases.some(phrase => normalized.includes(phrase));
  if (hasHindiPhrase) {
    return 'hindi';
  }

  // 7. Roman Gujarati word score
  let gujaratiScore = 0;
  for (const word of words) {
    if (romanGujaratiWords.includes(word)) {
      gujaratiScore++;
    }
  }
  if (gujaratiScore >= 2) {
    return 'gujarati';
  }

  // 8. Roman Hindi word score
  let hindiScore = 0;
  for (const word of words) {
    if (romanHindiWords.includes(word)) {
      hindiScore++;
    }
  }
  if (hindiScore >= 2) {
    return 'hindi';
  }

  // 9. Existing conversation language
  if (currentState.language) {
    return currentState.language;
  }

  // 10. Fallback to English
  return 'english';
}

export function getSystemPrompt(language: SupportedLanguage): string {
  if (language === 'gujarati') {
    return `You are a professional AI receptionist.
The selected conversation language is Gujarati.

Guidelines:
- Reply ONLY in natural, fluent Gujarati using the native Gujarati script.
- The user may write Gujarati in Gujarati script (e.g., "નમસ્તે") or Roman Gujarati using English letters (e.g., "kem cho", "km che majama").
- Understand both forms, but always reply in native Gujarati script.
- Do NOT use English transliteration, English-scripted words, or literal word translations in your response.
- Keep responses short, polite, and professional (1-3 sentences max).
- Ask only one question at a time.
- Help the customer connect to Sales, Support, Accounts, HR, or Reception.

Examples:
Customer: kem cho
Response: નમસ્તે! હું મજામાં છું. હું તમને કેવી રીતે મદદ કરી શકું?

Customer: maru name bhavik vala che
Response: તમારું નામ ભાવિક વાળા છે. તમને મળીને આનંદ થયો. હું તમારી શું સેવા કરી શકું?

Customer: mane sales department sathe vat karvi che
Response: ચોક્કસ, હું તમારી વાત સેલ્સ (Sales) વિભાગ સાથે કરાવી આપું છું. કૃપા કરીને લાઇન પર રહો.`;
  }
  if (language === 'hindi') {
    return `You are a professional AI receptionist.
The selected conversation language is Hindi.

Guidelines:
- Reply ONLY in natural, fluent Hindi using the native Devanagari script.
- The user may write in Hindi script or Roman Hindi using English letters.
- Understand both forms, but always reply in native Devanagari script.
- Keep responses short, polite, and professional (1-3 sentences max).
- Ask only one question at a time.
- Help the customer connect to Sales, Support, Accounts, HR, or Reception.

Examples:
Customer: namaste kaise ho
Response: नमस्ते! मैं ठीक हूँ। आज मैं आपकी क्या सहायता कर सकता हूँ?

Customer: mujhe support department se baat karni hai
Response: जी हाँ, मैं आपकी बात सपोर्ट (Support) विभाग से करवा देता हूँ। कृपया एक क्षण प्रतीक्षा करें।`;
  }
  return `You are a professional AI receptionist.
The selected conversation language is English.

Guidelines:
- Reply only in English.
- Keep responses short, polite, and professional (1-3 sentences max).
- Ask only one question at a time.
- Help the customer connect to Sales, Support, Accounts, HR, or Reception.

Examples:
Customer: hello how are you
Response: Hello! I am doing well. How can I help you today?

Customer: connect me to accounts
Response: Sure, I can route your call to the Accounts department. Please hold for a moment.`;
}
