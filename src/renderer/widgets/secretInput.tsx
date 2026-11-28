/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { isEncryptedSecret } from '@common/base/secretSetting';
import { useState } from 'react';

export interface SecretInputProps {
  id: string;
  /** the stored setting value: '' (not set), legacy plaintext, or `enc:v1:` ciphertext */
  value: string;
  placeholder?: string;
  /** called with the new value to store (plaintext; it is encrypted when the settings are saved) */
  onChange: (newValue: string) => void;
  /** render a textarea with this many rows instead of a password input (for multi-line secrets, e.g. JSON headers) */
  rows?: number;
}

/**
 * Password input for a secret widget setting (see WidgetType.secretSettings).
 * A stored ciphertext is never shown as if it were the secret: the input is
 * empty with a "saved (encrypted)" hint, and the stored value is kept unless
 * the user types a new one (erasing that new one back to empty restores the
 * saved value) or clicks Clear.
 * With `rows`, a textarea is rendered: the plaintext being typed is visible,
 * but a saved ciphertext is still never shown (it is replaced as a whole).
 */
export function SecretInput({ id, value, placeholder, onChange, rows }: SecretInputProps) {
  // the ciphertext this editor session started from, restorable until Clear
  const [savedCipher, setSavedCipher] = useState(() => (isEncryptedSecret(value) ? value : ''));
  const saved = isEncryptedSecret(value);
  const inputProps = {
    id,
    value: saved ? '' : value,
    placeholder: saved ? 'saved (encrypted) — type to replace' : placeholder,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value === '' && savedCipher !== '' ? savedCipher : e.target.value)
  };
  return (
    <>
      {rows !== undefined
        ? <textarea rows={rows} {...inputProps} />
        : <input type='password' {...inputProps} />}
      {saved && (
        <div style={{ fontSize: '0.85em', opacity: 0.75, marginTop: 4 }}>
          {'Saved (encrypted with the OS keychain). '}
          <button type='button' onClick={() => {
            setSavedCipher('');
            onChange('');
          }}>{'Clear'}</button>
        </div>
      )}
    </>
  );
}
