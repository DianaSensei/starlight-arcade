/**
 * Tuning of the "Floor collapse" round. Every number is a starting value to be felt out in play.
 * Units: metres, seconds, ticks (the simulation runs at TICK_HZ).
 */
export const TICK_HZ = 30;
/** Seconds per tick. */
export const DT = 1 / TICK_HZ;

/** Seconds to ticks, rounded. */
export const secondsToTicks = (s: number): number => Math.round(s * TICK_HZ);

// Body
/** Body radius, m. */
export const BODY_RADIUS = 0.45;
/** Top running speed, m/s. */
export const MAX_SPEED = 5.5;
/** Acceleration toward the wanted velocity, m/s². */
export const ACCEL = 28;
/** Deceleration when no key is held, m/s². */
export const FRICTION = 22;
/** Fastest turn of the facing, rad/s. */
export const TURN_RATE = 14;
/** Below this speed the facing stays put, m/s. */
export const FACE_MIN_SPEED = 0.5;
/** Gravity once off the floor, m/s². */
export const GRAVITY = 22;
/** A body lower than this is out, m. */
export const ELIMINATION_Y = -4;
/** How much of the closing speed two bodies bounce back (0 = stick, 1 = perfectly springy). */
export const BODY_RESTITUTION = 0.4;

// Shove
/** Centre-to-centre reach of a shove, m. */
export const SHOVE_RANGE = 1.3;
/** Half-angle of the shove cone around the facing, rad (~70°). */
export const SHOVE_HALF_ANGLE = 1.22;
/** Speed added to a shoved body, m/s. */
export const SHOVE_IMPULSE = 9;
/** Ticks before the same body can shove again. */
export const SHOVE_COOLDOWN_TICKS = secondsToTicks(1.0);

// Dash
/** Speed right after a dash, m/s (the top run speed is lower, so it wears off in a moment). */
export const DASH_SPEED = 14;
/** Ticks before the same body can dash again. */
export const DASH_COOLDOWN_TICKS = secondsToTicks(2.5);

// Mid-round events
/** The first event starts this many ticks in... */
export const EVENT_FIRST_TICKS = secondsToTicks(12);
/** ...lasts this long... */
export const EVENT_DURATION_TICKS = secondsToTicks(8);
/** ...and the next comes this long after it ended. */
export const EVENT_GAP_TICKS = secondsToTicks(12);
/** Wind carries a body on the floor along at this speed, m/s (on top of how it runs). */
export const WIND_SPEED = 2.6;
/** Stars are worth this many during a gold event. */
export const GOLD_STAR_VALUE = 2;
/** During a quake one more tile falls this often. */
export const QUAKE_INTERVAL_TICKS = secondsToTicks(1.2);

// Arena
/** Edge of one floor tile, m. */
export const TILE_SIZE = 2;
/** Tiles along each side of the square the arena is cut from (odd, so one tile is in the middle). */
export const ARENA_TILES = 9;
/** A tile belongs to the arena when its centre is within this many tiles of the middle. */
export const ARENA_RADIUS_TILES = 4.3;
/** Spawns sit on a ring of this radius, m. */
export const SPAWN_RADIUS = 5.5;
/** Ticks someone must stay on a tile before it starts to shake (running across does not; lingering does). 0 or 1: at once. */
export const TILE_DWELL_TICKS = secondsToTicks(0.8);
/** Seconds a tile shakes before it falls. */
export const TILE_SHAKE_TICKS = secondsToTicks(0.7);
/** The round forces floor to collapse after this many ticks... */
export const FORCE_START_TICKS = secondsToTicks(40);
/** ...one more tile every this many ticks. */
export const FORCE_INTERVAL_TICKS = secondsToTicks(1.5);
/** A round ends by itself after this many ticks. */
export const ROUND_LIMIT_TICKS = secondsToTicks(120);

/** Players per round. */
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 8;

// Star game ("Tranh sao")
/** The round lasts this long. */
export const STARS_ROUND_TICKS = secondsToTicks(60);
/** A body this close to a star takes it, m. */
export const STAR_PICK_RADIUS = 0.9;
/** Most stars on the floor at once. */
export const STAR_MAX = 6;
/** Stars on the floor when the round starts. */
export const STAR_START = 4;
/** A new star appears this often while there are fewer than STAR_MAX. */
export const STAR_SPAWN_TICKS = secondsToTicks(0.9);

// Sweeper game ("Thanh quét")
/** Turn speed of the bars at the start, rad/s. */
export const SWEEP_W0 = 0.7;
/** How much faster the bars turn each second, rad/s². */
export const SWEEP_ACC = 0.025;
/** The bars start this far from the middle, leaving a hub to stand in, m. */
export const SWEEP_HUB = 2;
/** ...and reach this far, m (past the rim). */
export const SWEEP_REACH = 9;
/** Half the width of a bar, m. */
export const SWEEP_HALF_WIDTH = 0.3;
/** A body touched by a bar is thrown away from it at least this fast, m/s. */
export const SWEEP_KNOCK = 8;
/** The floor starts to fall from the edge after this many ticks, one tile every SWEEP_FORCE_INTERVAL_TICKS. */
export const SWEEP_FORCE_START_TICKS = secondsToTicks(20);
export const SWEEP_FORCE_INTERVAL_TICKS = secondsToTicks(1.5);
/** The round ends by itself after this many ticks. */
export const SWEEP_ROUND_LIMIT_TICKS = secondsToTicks(90);

// Bomb game ("Bom nóng")
/** Time to spread out before the first bomb is handed out... */
export const BOMB_FIRST_TICKS = secondsToTicks(2);
/** ...and between an explosion and the next bomb. */
export const BOMB_GAP_TICKS = secondsToTicks(1.5);
/** The first fuse is this long, each one after it is BOMB_FUSE_STEP_TICKS shorter, down to BOMB_FUSE_MIN_TICKS. */
export const BOMB_FUSE_TICKS = secondsToTicks(10);
export const BOMB_FUSE_STEP_TICKS = secondsToTicks(1);
export const BOMB_FUSE_MIN_TICKS = secondsToTicks(6);
/** Whoever has just been given the bomb must hold it this long before passing it on. */
export const BOMB_LOCK_TICKS = secondsToTicks(0.6);
/** The holder runs faster, or it could never catch anyone. */
export const BOMB_SPEED_FACTOR = 1.12;
/** Shoves are weaker here: the bomb is what puts people out, not a shove near the rim. */
export const BOMB_SHOVE_FACTOR = 0.55;
/** Bodies within this distance of the explosion are thrown, m... */
export const BOMB_BLAST_RADIUS = 3;
/** ...at this speed right next to it, falling to half at the edge, m/s. */
export const BOMB_BLAST_SPEED = 13;
export const BOMB_ROUND_LIMIT_TICKS = secondsToTicks(120);

// Paint game ("Chiếm ô")
export const PAINT_ROUND_TICKS = secondsToTicks(60);

// Football game ("Đá bóng đội"). The pitch is the 7x7 middle of the arena, with a goal 3 tiles wide at each end of x.
/** The goal lines are at x = ±PITCH_HALF, the side lines at z = ±PITCH_HALF, m. */
export const PITCH_HALF = 7;
/** Half the width of a goal, m. */
export const GOAL_HALF = 3;
/** The back of the net, m from the middle. */
export const NET_X = 9;
export const BALL_RADIUS = 0.75;
/** Rolling slows the ball by this much, m/s², and by this share of its speed each second. */
export const BALL_FRICTION = 1.4;
export const BALL_DRAG = 0.45;
export const BALL_MAX_SPEED = 17;
/** What is left of the speed after a bounce off the boards. */
export const BALL_WALL_BOUNCE = 0.72;
/** Running into the ball sends it on this much faster than the runner (0: just carried along). */
export const BALL_TOUCH_BOUNCE = 0.3;
/** Centre-to-centre reach of a kick (the shove key), m, and the speed it gives, m/s. */
export const KICK_RANGE = 2.05;
export const KICK_SPEED = 12.5;
/** A mighty kick, against KICK_SPEED. */
export const KICK_MIGHTY_FACTOR = 1.35;
/** Goals that win at once. */
export const SOCCER_GOALS_TO_WIN = 3;
/** The match clock. A draw then goes on to a golden goal, at the longest until SOCCER_LIMIT_TICKS. */
export const SOCCER_CLOCK_TICKS = secondsToTicks(90);
export const SOCCER_LIMIT_TICKS = secondsToTicks(120);
/** From a goal to the next kick-off. */
export const SOCCER_KICKOFF_TICKS = secondsToTicks(1.5);
/** A ball lying still this long against the boards is rolled back toward the middle. */
export const BALL_STUCK_TICKS = secondsToTicks(4);

// --- Power-ups ---

/** First one after this long, then one this often while fewer than ITEM_MAX lie about. */
export const ITEM_FIRST_TICKS = secondsToTicks(5);
export const ITEM_SPAWN_TICKS = secondsToTicks(6);
export const ITEM_MAX = 3;
export const ITEM_PICK_RADIUS = 0.9;
export const SPEED_POWER_TICKS = secondsToTicks(5);
export const SHIELD_POWER_TICKS = secondsToTicks(6);
export const MIGHTY_POWER_TICKS = secondsToTicks(8);
/** Top speed while the speed power is on. */
export const SPEED_POWER_FACTOR = 1.45;
/** A mighty shove: harder, a little longer, ready again sooner. */
export const MIGHTY_IMPULSE_FACTOR = 1.7;
export const MIGHTY_RANGE_FACTOR = 1.25;
export const MIGHTY_COOLDOWN_FACTOR = 0.5;

/** How long a power lasts in ticks (1 for none, so dividing by it is safe). */
export const powerTicks = (kind: number): number => (kind === 1 ? SPEED_POWER_TICKS : kind === 2 ? SHIELD_POWER_TICKS : kind === 3 ? MIGHTY_POWER_TICKS : 1);

// Floors
/** On ice a body speeds up and slows down this fraction as fast. */
export const ICE_ACCEL_FACTOR = 0.5;
export const ICE_FRICTION_FACTOR = 0.22;
/** A body moving over a pad is sprung up to this speed, m/s, the way it already goes. */
export const PAD_SPEED = 8.5;
/** A pad only springs a body moving faster than this, m/s (so standing next to one is safe). */
export const PAD_MIN_SPEED = 1.5;
