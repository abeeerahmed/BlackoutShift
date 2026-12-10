import { sanitizeSave } from './upgrades.js';

export const BACKUP_PREFIX = 'BKS1:';
const MAX_BACKUP_LENGTH = 32768;

function utf8ToBase64(str) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToUtf8(b64) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(b64, 'base64').toString('utf8');
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeSaveBackup(save, appVersion = '1.1.0') {
  const clean = sanitizeSave(save);
  const payload = {
    v: 1,
    app: appVersion,
    exportedAt: new Date().toISOString().slice(0, 10),
    save: clean,
  };
  return `${BACKUP_PREFIX}${utf8ToBase64(JSON.stringify(payload))}`;
}

export function decodeSaveBackup(rawCode) {
  if (typeof rawCode !== 'string') {
    return { ok: false, error: 'Backup code must be text.' };
  }
  const trimmed = rawCode.trim();
  if (!trimmed || trimmed.length > MAX_BACKUP_LENGTH) {
    return { ok: false, error: 'Backup code is empty or too large.' };
  }
  if (!trimmed.startsWith(BACKUP_PREFIX)) {
    return { ok: false, error: 'Invalid backup code format (expected BKS1: prefix).' };
  }
  try {
    const jsonText = base64ToUtf8(trimmed.slice(BACKUP_PREFIX.length));
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.save || typeof parsed.save !== 'object') {
      return { ok: false, error: 'Backup payload is missing save data.' };
    }
    const sanitized = sanitizeSave(parsed.save);
    return {
      ok: true,
      save: sanitized,
      meta: {
        app: typeof parsed.app === 'string' ? parsed.app : 'unknown',
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      },
    };
  } catch {
    return { ok: false, error: 'Could not decode backup code. Please check you copied the entire string.' };
  }
}
