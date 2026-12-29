const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '09876543',
  '98765432',
  '87654321',
  '987654321',
  '01234567',
  '012345678',
  '00000000',
  '11111111',
  '22222222',
  '33333333',
  '44444444',
  '55555555',
  '66666666',
  '77777777',
  '88888888',
  '99999999',
  '12341234',
  '11223344',
  '12121212',
  'password',
  'password1',
  'password12',
  'password123',
  'pass1234',
  'qwertyui',
  'qwerty123',
  'qwerty12',
  'abc12345',
  'abcd1234',
  'abcdefgh',
  'admin123',
  'admin1234',
  'welcome1',
  'letmein1',
  'nepal123',
  'nepal1234',
  'kathmandu',
  'sahakari',
  'sahakari1',
  'sahakari123',
  'coop1234',
  'bazar123',
]);

function hasSimpleSequence(value: string): boolean {
  const digits = '01234567890';
  const revDigits = '09876543210';
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const revLetters = 'zyxwvutsrqponmlkjihgfedcba';
  const lower = value.toLowerCase();
  if (lower.length < 8) return false;
  if (digits.includes(lower) || revDigits.includes(lower)) return true;
  if (letters.includes(lower) || revLetters.includes(lower)) return true;
  return false;
}

export const MIN_PASSWORD_LENGTH = 8;

export function validateNewPassword(
  password: string,
  lang: 'ne' | 'en' = 'ne'
): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return lang === 'ne'
      ? 'पासवर्ड कम्तीमा ८ अक्षर वा अंकको हुनुपर्छ।'
      : 'Password must be at least 8 characters.';
  }

  if (password.length > 100) {
    return lang === 'ne'
      ? 'पासवर्ड अधिकतम १०० अक्षरको हुनुपर्छ।'
      : 'Password must be at most 100 characters.';
  }

  const trimmedLower = password.trim().toLowerCase();
  if (!trimmedLower) {
    return lang === 'ne'
      ? 'पासवर्ड खाली स्पेस मात्र हुन सक्दैन।'
      : 'Password cannot be only spaces.';
  }

  if (COMMON_WEAK_PASSWORDS.has(trimmedLower)) {
    return lang === 'ne'
      ? 'यो पासवर्ड धेरै सजिलो छ (जस्तै 12345678 वा password)। कृपया अलि बलियो पासवर्ड राख्नुहोस्।'
      : 'This password is too common (like 12345678 or password). Please choose a stronger one.';
  }

  const uniqueChars = new Set(password).size;
  if (uniqueChars <= 2 || /(.)\1{4,}/.test(password)) {
    return lang === 'ne'
      ? 'एउटै अक्षर वा अंक बारम्बार दोहोर्याएर पासवर्ड नराख्नुहोस्।'
      : 'Avoid repeating the same character or digit in your password.';
  }

  if (hasSimpleSequence(trimmedLower)) {
    return lang === 'ne'
      ? 'लगातार क्रममा रहेका अंक वा अक्षर (जस्तै 12345678 वा abcdefgh) पासवर्ड नराख्नुहोस्।'
      : 'Avoid simple sequential digits or letters (like 12345678 or abcdefgh).';
  }

  return null;
}
