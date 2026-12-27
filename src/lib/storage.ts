import {
  DEFAULT_AVATAR,
  DEFAULT_HUD_CONFIG,
  createWeeklyTournament,
  generateDailyMissions,
  getTodayKey,
  getWeekKey,
} from '../data/gameCatalog.ts';
import type { SavedProgress, UserAccountRecord } from '../types/game.ts';

const ACCOUNTS_KEY = 'pixgol_accounts_v1';
const SESSION_EMAIL_KEY = 'pixgol_session_email_v1';
const PROGRESS_PREFIX = 'pixgol_progress_v1_';

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic digest if Web Crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function randomSalt(): string {
  const arr = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateMailboxCode(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return String(n);
}

export function loadAccounts(): Record<string, UserAccountRecord> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveAccounts(accounts: Record<string, UserAccountRecord>) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export async function registerAccount(
  emailRaw: string,
  password: string,
  nameRaw: string
): Promise<{ ok: true; account: UserAccountRecord } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase();
  const name = nameRaw.trim() || email.split('@')[0];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Digite um e-mail válido.' };
  }
  if (password.length < 4) {
    return { ok: false, error: 'A senha precisa ter pelo menos 4 caracteres.' };
  }
  const accounts = loadAccounts();
  if (accounts[email]) {
    return { ok: false, error: 'Este e-mail já está cadastrado. Use a aba Entrar.' };
  }
  const salt = randomSalt();
  const passwordHash = await sha256Hex(`${salt}:${password}`);
  const account: UserAccountRecord = {
    email,
    name: name.slice(0, 22),
    passwordHash,
    salt,
    createdAt: Date.now(),
  };
  accounts[email] = account;
  saveAccounts(accounts);
  return { ok: true, account };
}

export async function verifyLogin(
  emailRaw: string,
  password: string
): Promise<{ ok: true; account: UserAccountRecord } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase();
  const accounts = loadAccounts();
  const acc = accounts[email];
  if (!acc) {
    return { ok: false, error: 'Conta não encontrada. Crie seu cadastro primeiro.' };
  }
  const hash = await sha256Hex(`${acc.salt}:${password}`);
  if (hash !== acc.passwordHash) {
    return { ok: false, error: 'Senha incorreta. Tente novamente.' };
  }
  return { ok: true, account: acc };
}

export function setActiveSessionEmail(email: string | null) {
  if (email) localStorage.setItem(SESSION_EMAIL_KEY, email.toLowerCase());
  else localStorage.removeItem(SESSION_EMAIL_KEY);
}

export function getActiveSessionEmail(): string | null {
  try {
    return localStorage.getItem(SESSION_EMAIL_KEY);
  } catch {
    return null;
  }
}

export function createInitialProgress(email: string, name: string): SavedProgress {
  return {
    email: email.toLowerCase(),
    name,
    coins: 250,
    xp: 0,
    level: 1,
    elo: 1200,
    avatar: { ...DEFAULT_AVATAR },
    selectedTeamId: 'bra',
    selectedStadiumId: 'maracana',
    formation: 'balanced',
    squadNumbers: [1, 4, 8, 10],
    hudConfig: JSON.parse(JSON.stringify(DEFAULT_HUD_CONFIG)),
    landscapeLock: true,
    unlockedAccessories: ['none'],
    stats: {
      matchesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsScored: 0,
      goalsConceded: 0,
      powerShotsUsed: 0,
      tacklesWon: 0,
      trainingSessions: 0,
      trainingHighScore: 0,
      tournamentTitles: 0,
      maxGoalsInMatch: 0,
      replaysSaved: 0,
      avatarCustomized: 0,
    },
    missionsDate: getTodayKey(),
    missions: generateDailyMissions(),
    claimedAchievements: [],
    replays: [],
    tournament: createWeeklyTournament(`${name} FC`),
    guildId: null,
    guildName: null,
    guildTag: null,
    friends: [],
    lastSavedAt: Date.now(),
  };
}

export function loadProgress(emailRaw: string, fallbackName: string): SavedProgress {
  const email = emailRaw.toLowerCase();
  try {
    const raw = localStorage.getItem(PROGRESS_PREFIX + email);
    if (!raw) {
      const fresh = createInitialProgress(email, fallbackName);
      saveProgress(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const defaults = createInitialProgress(email, fallbackName);
    const merged: SavedProgress = {
      ...defaults,
      ...parsed,
      email,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : fallbackName,
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? parsed.coins : defaults.coins,
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? parsed.xp : 0,
      level: typeof parsed.level === 'number' && parsed.level >= 1 ? parsed.level : 1,
      elo: typeof parsed.elo === 'number' && Number.isFinite(parsed.elo) ? parsed.elo : defaults.elo,
      avatar: parsed.avatar && typeof parsed.avatar === 'object' ? { ...defaults.avatar, ...parsed.avatar } : defaults.avatar,
      stats: parsed.stats && typeof parsed.stats === 'object' ? { ...defaults.stats, ...parsed.stats } : defaults.stats,
      hudConfig: parsed.hudConfig && typeof parsed.hudConfig === 'object'
        ? {
            joystick: { ...DEFAULT_HUD_CONFIG.joystick, ...parsed.hudConfig.joystick },
            shoot: { ...DEFAULT_HUD_CONFIG.shoot, ...parsed.hudConfig.shoot },
            pass: { ...DEFAULT_HUD_CONFIG.pass, ...parsed.hudConfig.pass },
            tackle: { ...DEFAULT_HUD_CONFIG.tackle, ...parsed.hudConfig.tackle },
            sprint: { ...DEFAULT_HUD_CONFIG.sprint, ...parsed.hudConfig.sprint },
            special: { ...DEFAULT_HUD_CONFIG.special, ...parsed.hudConfig.special },
          }
        : JSON.parse(JSON.stringify(DEFAULT_HUD_CONFIG)),
      selectedTeamId: parsed.selectedTeamId || 'bra',
      selectedStadiumId: parsed.selectedStadiumId || 'maracana',
      formation: parsed.formation || 'balanced',
      squadNumbers: Array.isArray(parsed.squadNumbers) && parsed.squadNumbers.length === 4 ? parsed.squadNumbers : [1, 4, 8, 10],
      landscapeLock: true,
      unlockedAccessories: Array.isArray(parsed.unlockedAccessories) ? parsed.unlockedAccessories : ['none'],
      claimedAchievements: Array.isArray(parsed.claimedAchievements) ? parsed.claimedAchievements : [],
      replays: Array.isArray(parsed.replays) ? parsed.replays : [],
      missions: Array.isArray(parsed.missions) ? parsed.missions : defaults.missions,
      friends: Array.isArray(parsed.friends) ? parsed.friends : [],
      tournament:
        parsed.tournament && Array.isArray(parsed.tournament.matches)
          ? parsed.tournament
          : createWeeklyTournament(`${parsed.name || fallbackName} FC`),
    };
    // Rotate daily missions automatically on new day
    const today = getTodayKey();
    if (merged.missionsDate !== today || merged.missions.length === 0) {
      merged.missionsDate = today;
      merged.missions = generateDailyMissions();
    }
    // Rotate weekly tournament automatically on new week
    const week = getWeekKey();
    if (!merged.tournament || merged.tournament.weekKey !== week) {
      merged.tournament = createWeeklyTournament(`${merged.name || fallbackName} FC`);
    }
    return merged;
  } catch {
    return createInitialProgress(email, fallbackName);
  }
}

export function saveProgress(progress: SavedProgress) {
  try {
    const payload: SavedProgress = {
      ...progress,
      // Keep last 8 replays to stay comfortably inside localStorage quota
      replays: progress.replays.slice(0, 8),
      lastSavedAt: Date.now(),
    };
    localStorage.setItem(PROGRESS_PREFIX + progress.email.toLowerCase(), JSON.stringify(payload));
  } catch (err) {
    // If storage gets tight, prune oldest replays and retry once
    try {
      const pruned = { ...progress, replays: progress.replays.slice(0, 2), lastSavedAt: Date.now() };
      localStorage.setItem(PROGRESS_PREFIX + progress.email.toLowerCase(), JSON.stringify(pruned));
    } catch {
      console.warn('Could not persist progress:', err);
    }
  }
}

export function xpForLevel(level: number): number {
  return 180 + (level - 1) * 90;
}

export function applyXpGain(progress: SavedProgress, amount: number): SavedProgress {
  let xp = progress.xp + amount;
  let level = progress.level;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
  }
  return { ...progress, xp, level };
}
