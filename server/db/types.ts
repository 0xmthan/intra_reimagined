// Row shapes the store reads and writes (db.ts), shared with the services that use them.


export interface Piscine {
  login: string;
  month: string | null;
  year: string | null;
  /** Primary campus, needed to list the rest of the piscine (null on rows saved before it existed). */
  campusId: number | null;
}

export interface PiscineStudent {
  login: string;
  name: string;
  image: string | null;
  active: boolean;
  /** C Piscine level, e.g. 8.07 (null if they have no C Piscine cursus). */
  piscineLevel: number | null;
  /** 42cursus level; null = didn't get into the common core. */
  cursusLevel: number | null;
  /** 42cursus blackhole date (ISO), for versions before 1.0.8. 42 doesn't update it for extra days: use cursusEndAt. */
  blackholedAt: string | null;
  /** When 42 ended their 42cursus (ISO); in the past = blackholed. */
  cursusEndAt: string | null;
}

export interface PiscineList {
  campusId: number;
  year: string;
  month: string;
  students: PiscineStudent[];
  refreshedAt: Date;
}

/** One evaluation: [project id (0 = unknown), filled in at (ms), team id, scale team id]; rows saved earlier lack the ids. */
export type PartnerEval = [project: number, at: number, team?: number, scaleTeam?: number];

/** A 42 project's name and slug (projects.intra.42.fr/<slug>/<login> is a student's page for it). */
export interface ProjectName {
  name: string;
  slug: string;
}

/** Where a campus's active students are on the Common Core (milestones.ts). */
export interface MilestoneStudent {
  login: string;
  image: string | null;
  /**
   * -1 for pisciners; 0–6: one past the highest Common Core rank they validated (rank 00 is optional, so a skipped
   * rank below it doesn't hold them back); 6 when transcended.
   */
  milestone: number;
  /** Done with the Common Core (rank 06 or the Common Core quest validated, or graded Transcender). */
  transcended: boolean;
  /** The day they started the Common Core (UTC, "2026-08-03"), and the month of their piscine ("2026-07"). */
  kickoff?: string | null;
  pool?: string | null;
  /** In the C Piscine now (milestone -1). */
  piscine?: boolean;
  /** An alumnus: done and past their alumni date (42's `alumni?`); transcended too. */
  alumni?: boolean;
  /** When they became an alumnus (ms), if 42 says. */
  alumnizedAt?: number | null;
  /** 'new' (Python) or 'old' (C/C++) Common Core: from new-only projects, else kickoff date; null if unknown. */
  curriculum: 'new' | 'old' | null;
  level: number;
}

/** One gain or loss of coalition points (tournament.ts). `member`: the coalitions_user it's for, if any. */
export interface TournamentPoint {
  id: number;
  member: number | null;
  coalition: number;
  value: number;
  kind: string;
  reason: string;
  at: number; // ms
}

/** A campus's running coalition tournament (tournament.ts). Times in ms. */
export interface Tournament {
  blocId: number;
  start: number;
  refreshedAt: number;
  /** When all the points were last read, not just the new ones. */
  fullAt: number;
  /** `master`: the 42 user id of who leads it. */
  coalitions: { id: number; name: string; slug: string; color: string; image: string | null; cover: string | null; score: number; master: number | null }[];
  /** Every member; `id` is their coalitions_user id, `user` their 42 user id, `photo` a larger `image` (the largest for masters). */
  roster: { id: number; user: number; login: string; name: string; image: string | null; photo: string | null; coalition: number }[];
  rosterAt: number;
  /** Newest first. */
  points: TournamentPoint[];
}

/** What a student did as an evaluator (counts over their filled-in evaluations). */
export interface EvalStats {
  login: string;
  total: number;
  failed: number;
  outstanding: number;
  /** login → how many (filled-in) evaluations this student did of them. */
  partners: Record<string, number>;
  /** login → those evaluations (see PartnerEval). Absent on rows saved before it was kept. */
  partnerEvals?: Record<string, PartnerEval[]> | null;
  /** The newest filled-in evaluation counted (ms): hourly refreshes only ask 42 for later ones. */
  lastFilledAt?: number | null;
  /** When the whole history was last read from 42 (daily, to catch anything changed after the fact). */
  fullAt?: Date | null;
  refreshedAt: Date;
}

/** One logtime session at a campus computer (logtime.ts); endAt null = still logged in. */
export interface Session {
  id: number;
  beginAt: Date;
  endAt: Date | null;
}

/** One patronage (family.ts): `patron` patrons `child`. */
export interface Patronage {
  id: number;
  child: string;
  patron: string;
  childImage: string | null;
  patronImage: string | null;
  ongoing: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IrUser {
  hidden: boolean;
  mode: string | null;
  accent: string | null;
  shareTheme: boolean;
  /** Important announcements pop up. */
  announcementPopups: boolean;
  /** They see every profile in their own theme. */
  ownThemeOnly: boolean;
  intraCoalitions: boolean;
}

/** Where a commenter stood on the project when they wrote (comments.ts). */
export type Standing = { kind: 'validated' | 'failed'; mark: number } | { kind: 'doing' } | { kind: 'none' };

/** One comment under a project page; `parent` = the comment it replies to (one level only). */
export interface ProjectComment {
  id: number;
  parent: number | null;
  login: string;
  body: string;
  standing: Standing;
  /** How many times they had evaluated this project, as a corrector, when they wrote. */
  evaluated: number;
  at: Date;
  editedAt: Date | null;
  deleted: boolean;
  helpful: number;
  /** The viewer marked it helpful. */
  voted: boolean;
}
