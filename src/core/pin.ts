export const PIN_MIN_LENGTH = 6;
export const PIN_MAX_LENGTH = 12;

export interface PinValidation {
  valid: boolean;
  message: string | null;
  strength: 'weak' | 'fair' | 'strong';
}

/** The master PIN is numeric so it can be entered on the secure keypad. */
export function validatePin(pin: string): PinValidation {
  if (!/^\d+$/.test(pin)) {
    return { valid: false, message: 'Use numbers only.', strength: 'weak' };
  }
  if (pin.length < PIN_MIN_LENGTH) {
    return {
      valid: false,
      message: `Use at least ${PIN_MIN_LENGTH} digits.`,
      strength: 'weak',
    };
  }
  if (pin.length > PIN_MAX_LENGTH) {
    return {
      valid: false,
      message: `Use no more than ${PIN_MAX_LENGTH} digits.`,
      strength: 'weak',
    };
  }

  const repeated = /^(\d)\1+$/.test(pin);
  const sequential = '01234567890123456789'.includes(pin) || '98765432109876543210'.includes(pin);
  if (pin.length < 8 || repeated || sequential) {
    return {
      valid: true,
      message: sequential || repeated ? 'This PIN is easy to guess.' : null,
      strength: 'fair',
    };
  }
  if (new Set(pin).size < 4) {
    return { valid: true, message: null, strength: 'fair' };
  }
  return { valid: true, message: null, strength: 'strong' };
}

export function pinStrengthLabel(pin: string): string {
  if (pin.length === 0) return '';
  const result = validatePin(pin);
  if (!result.valid) return `${pin.length}/${PIN_MIN_LENGTH} digits minimum`;
  return result.strength === 'strong' ? 'Strong PIN' : 'Fair PIN';
}
