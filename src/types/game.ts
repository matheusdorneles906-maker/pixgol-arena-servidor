export type JerseyPattern = 'solid' | 'stripes' | 'sash' | 'hoops' | 'halved' | 'cross';
export type HairStyle = 'short' | 'spiky' | 'afro' | 'mohawk' | 'buzz' | 'long';
export type Accessory = 'none' | 'headband' | 'captain' | 'crown' | 'golden_boots';
export type StadiumId = 'maracana' | 'noturna' | 'sol' | 'chuva' | 'fechada';
export type FormationId = 'balanced' | 'attack' | 'defense';

export interface TeamKitDef {
  id: string;
  name: string;
  shortName: string;
  category: 'country' | 'club';
  rating: number; // 1-5
  flagColors: [string, string, string];
  jerseyPrimary: string;
  jerseySecondary: string;
  jerseyPattern: JerseyPattern;
  shortsColor: string;
  socksColor: string;
  bootsColor: string;
  gkPrimary: string;
  gkSecondary: string;
  crestEmoji?: string;
}

export interface StadiumDef {
  id: StadiumId;
  name: string;
  subtitle: string;
  weather: 'clear' | 'night' | 'rain';
  architecture?: 'semi_open' | 'open' | 'covered' | 'rain_open' | 'dome';
  grassA: string;
  grassB: string;
  borderBg: string;
  crowdColors: string[];
  lightingTint: string;
}

export interface HudButtonLayout {
  x: number; // percentage 0-100 from left
  y: number; // percentage 0-100 from top
  scale: number; // 0.65 - 1.4
  opacity: number; // 0.35 - 1.0
}

export interface CustomHudConfig {
  joystick: HudButtonLayout;
  shoot: HudButtonLayout;
  pass: HudButtonLayout;
  tackle: HudButtonLayout;
  sprint: HudButtonLayout;
  special: HudButtonLayout;
}

export interface PlayerAvatar {
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  jerseyPrimary: string;
  jerseySecondary: string;
  jerseyPattern: JerseyPattern;
  shortsColor: string;
  socksColor?: string;
  bootsColor: string;
  number: number;
  accessory: Accessory;
}

export interface UserAccountRecord {
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
  createdAt: number;
}

export interface ReplayEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: 'home' | 'away';
  facing: number;
  isGk?: boolean;
  stamina?: number;
  sliding?: number;
  kickAnim?: number;
  number: number;
  avatar: PlayerAvatar;
  label?: string;
}

export interface ReplayFrame {
  t: number; // ms since match start
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballFlame?: boolean;
  players: ReplayEntity[];
  scoreHome: number;
  scoreAway: number;
  event?: 'goal_home' | 'goal_away' | 'kick' | 'super_shot' | 'tackle';
}

export interface MatchReplay {
  id: string;
  createdAt: number;
  mode: 'quick' | 'tournament' | 'multiplayer' | 'training';
  stadiumId?: StadiumId;
  homeName: string;
  awayName: string;
  homeTeamId?: string;
  awayTeamId?: string;
  scoreHome: number;
  scoreAway: number;
  durationMs: number;
  goalTimes: Array<{ t: number; team: 'home' | 'away'; scorer: string }>;
  frames: ReplayFrame[];
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
  type: 'goals' | 'matches' | 'wins' | 'power_shots' | 'training' | 'avatar' | 'guild';
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  rewardXp: number;
  icon: 'trophy' | 'flame' | 'target' | 'shield' | 'users' | 'palette' | 'star' | 'zap' | 'crown' | 'video' | 'award' | 'swords';
  check: (stats: PlayerStats, progress: SavedProgress) => { current: number; target: number };
}

export interface PlayerStats {
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  goalsScored: number;
  goalsConceded: number;
  powerShotsUsed: number;
  tacklesWon: number;
  trainingSessions: number;
  trainingHighScore: number;
  tournamentTitles: number;
  maxGoalsInMatch: number;
  replaysSaved: number;
  avatarCustomized: number;
}

export interface TournamentMatch {
  id: string;
  round: 'quarter' | 'semi' | 'final';
  home: string;
  away: string;
  homeScore?: number;
  awayScore?: number;
  winner?: string;
  isPlayerMatch?: boolean;
}

export interface WeeklyTournamentState {
  weekKey: string;
  registered: boolean;
  eliminated: boolean;
  champion: boolean;
  rewardClaimed: boolean;
  currentRound: 'quarter' | 'semi' | 'final' | 'done';
  matches: TournamentMatch[];
}

export interface GuildInfo {
  id: string;
  name: string;
  tag: string;
  color: string;
  description: string;
  level: number;
  points: number;
  memberCount: number;
  members: Array<{ name: string; role: 'Líder' | 'Vice' | 'Craque' | 'Membro'; goals: number }>;
}

export interface SavedProgress {
  email: string;
  name: string;
  coins: number;
  xp: number;
  level: number;
  elo: number;
  avatar: PlayerAvatar;
  selectedTeamId?: string;
  selectedStadiumId?: StadiumId;
  formation?: FormationId;
  squadNumbers?: number[];
  hudConfig?: CustomHudConfig;
  landscapeLock?: boolean;
  unlockedAccessories: Accessory[];
  stats: PlayerStats;
  missionsDate: string;
  missions: DailyMission[];
  claimedAchievements: string[];
  replays: MatchReplay[];
  tournament: WeeklyTournamentState;
  guildId: string | null;
  guildName: string | null;
  guildTag: string | null;
  friends?: FriendRecord[];
  lastSavedAt: number;
}

export interface FriendRecord {
  id: string;
  name: string;
  tag?: string | null;
  elo?: number;
  addedAt: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  guildTag: string | null;
  elo: number;
  wins: number;
  goals: number;
  level: number;
  isSelf?: boolean;
}

export interface RoomMemberInfo {
  id: string;
  name: string;
  team: 'home' | 'away';
  ready: boolean;
  muted?: boolean;
  isHost: boolean;
  avatar: PlayerAvatar;
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  status: 'lobby' | 'playing' | 'ended';
  playerCount: number;
  maxPlayers: number;
  scoreHome: number;
  scoreAway: number;
  timeRemaining: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  channel: 'room' | 'guild';
}

export interface LiveMatchSnapshot {
  code: string;
  stadiumId?: StadiumId;
  status: 'lobby' | 'playing' | 'ended';
  timeRemaining: number; // seconds
  scoreHome: number;
  scoreAway: number;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  lastEvent: { type: 'goal' | 'kick' | 'super_shot' | 'tackle' | 'whistle'; team?: 'home' | 'away'; scorer?: string; seq: number } | null;
  players: Array<{
    id: string;
    name: string;
    team: 'home' | 'away';
    x: number;
    y: number;
    vx: number;
    vy: number;
    facing: number;
    stamina: number;
    special: number;
    sliding: number;
    kickAnim?: number;
    isBot?: boolean;
    isGk?: boolean;
    avatar: PlayerAvatar;
    charge: number;
  }>;
}

export interface ControlInput {
  dx: number;
  dy: number;
  sprint: boolean;
  shoot: boolean;
  charge: number;
  pass: boolean;
  tackle: boolean;
  special: boolean;
}

export type GameLaunchConfig =
  | {
      mode: 'quick';
      difficulty: 'easy' | 'normal' | 'hard';
      opponentName: string;
      homeTeamId?: string;
      awayTeamId?: string;
      stadiumId?: StadiumId;
      formation?: FormationId;
    }
  | {
      mode: 'training';
      drill: 'targets' | 'cones' | 'practice';
      homeTeamId?: string;
      stadiumId?: StadiumId;
    }
  | {
      mode: 'tournament';
      matchId: string;
      round: 'quarter' | 'semi' | 'final';
      opponentName: string;
      difficulty: 'easy' | 'normal' | 'hard';
      homeTeamId?: string;
      awayTeamId?: string;
      stadiumId?: StadiumId;
      formation?: FormationId;
    }
  | {
      mode: 'multiplayer';
      roomCode: string;
      playerId: string;
      stadiumId?: StadiumId;
    };
