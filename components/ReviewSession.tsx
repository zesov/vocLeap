"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect, useCallback, useRef, type MouseEvent } from "react";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { parseRating, sm2Algorithm } from "@/lib/srs/sm2";
import { isSessionStateStale } from "@/lib/review-session-state";
import { formatPhonetic } from "@/lib/format/phonetic";
import { useSyncDataVersion } from "@/lib/data/data-version";
import { ApiError } from "@/lib/data";
import { useData } from "@/lib/data/use-data";
import type { DictionaryDefinition } from "@/lib/data/types";

type Rating = "again" | "hard" | "good" | "easy";
type Mode = "review" | "new";

const RATING_CONFIG: Record<Rating, { label: string; color: string; description: string }> = {
  again: { label: "Again", color: "bg-red-600 hover:bg-red-700", description: "Complete blackout" },
  hard: { label: "Hard", color: "bg-orange-600 hover:bg-orange-700", description: "Difficult to recall" },
  good: { label: "Good", color: "bg-blue-600 hover:bg-blue-700", description: "Normal recall" },
  easy: { label: "Easy", color: "bg-green-600 hover:bg-green-700", description: "Instant recall" },
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Legacy position-based storage (for backward compatibility)
type SavedPosition = { wordId: number; position: number };
const POSITION_KEY_PREFIX = "vocleap:review-position";

function positionKey(mode: Mode) {
  return `${POSITION_KEY_PREFIX}:${mode}`;
}

function readSavedPosition(mode: Mode): SavedPosition | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(positionKey(mode));
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("wordId" in parsed) ||
      !("position" in parsed)
    ) {
      return null;
    }

    const { wordId, position } = parsed;
    if (typeof wordId !== "number" || typeof position !== "number") return null;

    return { wordId, position };
  } catch {
    return null;
  }
}

function writeSavedPosition(mode: Mode, position: SavedPosition) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(positionKey(mode), JSON.stringify(position));
  } catch {
    return;
  }
}

function clearSavedPosition(mode: Mode) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(positionKey(mode));
  } catch {
    return;
  }
}

// New per-word position storage for cross-device sync
const POSITIONS_STORAGE_KEY = (mode: Mode) => `review_${mode}_positions`;

const DEVICE_ID_KEY = "vocleap_device_id";

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  let deviceId = localStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    // Fallback for browsers without crypto.randomUUID()
    deviceId = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

// Constants for debouncing
const SYNC_DEBOUNCE_MS = 500;
const LOCAL_STORAGE_DEBOUNCE_MS = 100;

interface FsrsCardState {
  stability: number;
  difficulty: number;
  state: number;
  lapses: number;
  reps: number;
  due: string;
  lastReview: string | null;
}

interface Review {
  wordId: number;
  /** Present on both the local and remote payloads; used for sync ops. */
  uuid?: string;
  word: {
    word: string;
    translation: string;
    definitions: DictionaryDefinition[];
    examples: string[];
    phonetic?: string;
    audioUrl?: string;
    sourceLanguage: string;
    targetLanguage: string;
  };
  easeFactor: number;
  interval: number;
  repetitions: number;
  nextReviewDate: string;
  // Present when the word has FSRS columns in the DB (the queue API maps
  // fsrs_reps/stability/difficulty into this). Absent for new words.
  fsrsState?: FsrsCardState | null;
}

interface Stats {
  due: number;
  total: number;
  newWords: number;
}

/**
 * Local SM-2 preview used while the facade preview (action=intervals) is in
 * flight, and offline for SM-2 users. Only valid for SM-2: in FSRS mode the
 * SM-2 columns are frozen and would echo the same stale interval for every
 * rating, so the UI shows a placeholder until the FSRS preview arrives.
 */
function getNextIntervals(review: Review): Record<Rating, number> {
  const ratings: Rating[] = ["again", "hard", "good", "easy"];
  return Object.fromEntries(
    ratings.map((rating) => [
      rating,
      sm2Algorithm({
        easeFactor: review.easeFactor,
        interval: review.interval,
        repetitions: review.repetitions,
        rating: parseRating(rating),
      }).interval,
    ])
  ) as Record<Rating, number>;
}

interface PositionState {
  positions: Record<number, number>; // wordId -> position in queue
  currentIndex: number; // current index in the remaining queue
  reviewedCount: number; // number of words reviewed in this session
  updatedAt: string;
}

interface ServerState {
  mode: "review" | "new";
  deviceId: string;
  states: Array<{ wordId: number; position: number; updatedAt: string }>;
  meta: { currentIndex: number; reviewedCount: number; updatedAt: string } | null;
}

function readPositionState(mode: Mode): PositionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(POSITIONS_STORAGE_KEY(mode));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.positions || typeof parsed.positions !== "object") return null;
    // Backward compat: add missing fields
    return {
      positions: parsed.positions,
      currentIndex: parsed.currentIndex ?? 0,
      reviewedCount: parsed.reviewedCount ?? 0,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    } as PositionState;
  } catch {
    return null;
  }
}

function writePositionState(mode: Mode, state: PositionState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(POSITIONS_STORAGE_KEY(mode), JSON.stringify(state));
  } catch {
    return;
  }
}

function clearPositionState(mode: Mode) {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(POSITIONS_STORAGE_KEY(mode));
  } catch {
    return;
  }
}

// Merge server state with local state (last-write-wins per word)
function mergeServerState(
  mode: Mode,
  serverData: ServerState,
  localState: PositionState | null
): PositionState {
  const now = new Date().toISOString();
  
  if (!localState) {
    // No local state - use server state
    const positions: Record<number, number> = {};
    for (const s of serverData.states) {
      positions[s.wordId] = s.position;
    }
    const maxUpdatedAt = serverData.states.length > 0
      ? serverData.states.reduce((max, s) => s.updatedAt > max ? s.updatedAt : max, serverData.states[0].updatedAt)
      : now;
    return {
      positions,
      currentIndex: serverData.meta?.currentIndex ?? 0,
      reviewedCount: serverData.meta?.reviewedCount ?? 0,
      updatedAt: maxUpdatedAt,
    };
  }

  // Merge: take latest per word
  const mergedPositions = { ...localState.positions };
  let maxUpdatedAt = localState.updatedAt;

  for (const s of serverData.states) {
    const localUpdated = localState.updatedAt;
    const serverUpdated = s.updatedAt;
    // `in` rather than a truthiness check: position 0 is a valid position.
    if (!(s.wordId in mergedPositions) || (serverUpdated && (!localUpdated || serverUpdated > localUpdated))) {
      mergedPositions[s.wordId] = s.position;
    }
    if (serverUpdated && serverUpdated > maxUpdatedAt) {
      maxUpdatedAt = serverUpdated;
    }
  }

  // Also check meta updatedAt
  if (serverData.meta && serverData.meta.updatedAt && serverData.meta.updatedAt > maxUpdatedAt) {
    maxUpdatedAt = serverData.meta.updatedAt;
  }

  return {
    positions: mergedPositions,
    currentIndex: serverData.meta?.currentIndex ?? localState.currentIndex,
    reviewedCount: serverData.meta?.reviewedCount ?? localState.reviewedCount,
    updatedAt: maxUpdatedAt,
  };
}

export function ReviewSession() {
  const router = useRouter();
  const data = useData();
  // Bumped when a background sync pull merges data. An offline cold start
  // (queue fetched before the first pull landed) re-fetches via syncEpoch
  // below; an active session never re-fetches.
  const dataVersion = useSyncDataVersion();
  const [mode, setMode] = useState<Mode>("review");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [reviewedBeforeBatch, setReviewedBeforeBatch] = useState(0);
  const [loadedMode, setLoadedMode] = useState<Mode | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [stats, setStats] = useState<Stats>({ due: 0, total: 0, newWords: 0 });
  const [loading, setLoading] = useState(true);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [pendingRating, setPendingRating] = useState<Rating | null>(null);
  const [intervalsByWord, setIntervalsByWord] = useState<Map<number, Record<Rating, number>>>(new Map());
  // Active SRS algorithm for the signed-in user. In FSRS mode the SM-2 columns
  // (interval/repetitions/ease_factor) are frozen by the API, so the card stats
  // line must read fsrsState instead.
  const [algorithm, setAlgorithm] = useState<"sm2" | "fsrs">("sm2");

  // Sync state
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [synced, setSynced] = useState(false);
  // Whether the last queue load restored saved progress. If the state fetch
  // lands AFTER the 3s fallback already let the queue load (slow server under
  // load), the merge arrives too late for that first load — syncEpoch bumps
  // once to re-fetch so the late state can still restore the session.
  const restoredRef = useRef(false);
  const syncedRef = useRef(false);
  const [syncEpoch, setSyncEpoch] = useState(0);
  const syncPositionsRef = useRef<Record<Mode, NodeJS.Timeout | null>>({ review: null, new: null });
  const localStorageDebounceRef = useRef<Record<Mode, NodeJS.Timeout | null>>({ review: null, new: null });

  // getData() swaps its facade instance when the local DB publishes its
  // handle (worker boot + best-effort bootstrap pull) — which can happen
  // mid-session. fetchReviews reads the facade through this ref instead of
  // closing over `data`, so that swap does not recreate fetchReviews and
  // re-run the queue effect below (a mid-session re-fetch restores from a
  // position state still inside its debounce window and resets the session).
  const dataRef = useRef(data);
  // Whether a queue load has already completed this mount; gates the
  // facade-flip re-fetch (see the effect after the queue effect).
  const sessionLoadedRef = useRef(false);

  // Keep dataRef current for fetchReviews. Declared before the effects that
  // read it so it is already synced when they run in the same commit.
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Frozen session backlog: "already done in this session + live remaining
  // words" (stats are uncapped), captured whenever the session (re)loads. The
  // queue fetch is capped at 50, so restored-count + queue size would hide the
  // overflow; the backlog must not shrink as the user progresses through it.
  const [sessionTotal, setSessionTotal] = useState(0);

  // Two counters, two scopes: the top bar shows the position inside the
  // currently fetched page (≤50 words), the card header shows the position in
  // the whole session backlog. Cumulative done (restored + this queue) backs
  // the completion message.
  const totalReviews = reviewedBeforeBatch + reviews.length;
  const sessionBacklog = sessionTotal > 0 ? sessionTotal : totalReviews;

  // Interval previews must come from the facade: the active SRS algorithm
  // (SM-2 or FSRS) is a per-user setting. The response also re-syncs
  // `algorithm` for the FSRS stats line.
  useEffect(() => {
    const wordId = reviews[currentIndex]?.wordId;
    if (!wordId) return;
    let cancelled = false;
    data
      .getIntervals(wordId)
      .then((preview: { intervals: Record<string, number>; algorithm: "sm2" | "fsrs" }) => {
        if (cancelled) return;
        setAlgorithm(preview.algorithm);
        setIntervalsByWord((prev) => new Map(prev).set(wordId, preview.intervals as Record<Rating, number>));
      })
      .catch(() => {
        // Keep the local SM-2 fallback preview on fetch failure.
      });
    return () => {
      cancelled = true;
    };
  }, [reviews, currentIndex, data]);

  // Load the algorithm setting up front so the FSRS stats line renders
  // correctly on the first card instead of flashing SM-2 values.
  useEffect(() => {
    let cancelled = false;
    data
      .getSettings()
      .then((settings) => {
        if (cancelled) return;
        setAlgorithm(settings.srsAlgorithm);
      })
      .catch(() => {
        // Keep the "sm2" default on failure.
      });
    return () => {
      cancelled = true;
    };
  }, [data]);

  // Initialize queue order from saved positions (localStorage or server-synced).
  // The queue itself comes from the API (`review` = due, `new` = never
  // reviewed), so saved positions can only reorder it — never add words back.
  const initializeQueueFromPositions = useCallback(
    (reviewsData: Review[], saved: PositionState) => {
      const withPosition = reviewsData
        .filter((r) => saved.positions[r.wordId] !== undefined)
        .sort((a, b) => saved.positions[a.wordId] - saved.positions[b.wordId]);
      // Saved positions that intersect nothing describe a queue this session
      // no longer contains — restoring their reviewedCount would attach
      // someone else's progress to a fresh queue.
      if (withPosition.length === 0) {
        return false;
      }
      const withoutPosition = reviewsData.filter(
        (r) => saved.positions[r.wordId] === undefined
      );

      setReviews([...withPosition, ...withoutPosition]);
      // Words already reviewed in this session are gone from the fresh queue, so
      // the next card is always the first remaining one.
      setCurrentIndex(0);
      setReviewedBeforeBatch(Math.max(0, saved.reviewedCount ?? 0));

      return true;
    },
    []
  );

  // Debounced save positions to server
  const savePositionsToServer = useCallback(
    (mode: Mode, positions: Record<number, number>, currentIndex: number, reviewedCount: number) => {
      if (!synced || !deviceId) return;

      const existing = syncPositionsRef.current[mode];
      if (existing) clearTimeout(existing);

      const timeout = setTimeout(async () => {
        try {
          const states = Object.entries(positions).map(([wordId, position]) => ({
            wordId: Number(wordId),
            position,
            updatedAt: new Date().toISOString(),
          }));

          const meta = {
            currentIndex,
            reviewedCount,
          };

          await fetch("/api/review-state", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ deviceId, mode, states, meta }),
          });

          // Update local updatedAt on success
          const local = readPositionState(mode);
          if (local) {
            local.updatedAt = new Date().toISOString();
            writePositionState(mode, local);
          }
        } catch (e) {
          console.error("Sync save failed:", e);
        }
      }, SYNC_DEBOUNCE_MS);

      syncPositionsRef.current[mode] = timeout;
    },
    [synced, deviceId]
  );

  // Drop the synced session state for this device. Called when a queue is
  // finished or empty so the next session starts from zero progress instead of
  // inheriting a stale reviewed count.
  const clearServerState = useCallback(
    async (mode: Mode) => {
      const pendingSync = syncPositionsRef.current[mode];
      if (pendingSync) clearTimeout(pendingSync);
      const pendingLocal = localStorageDebounceRef.current[mode];
      if (pendingLocal) clearTimeout(pendingLocal);
      if (!deviceId) return;

      try {
        await fetch(
          `/api/review-state?mode=${mode}&deviceId=${encodeURIComponent(deviceId)}`,
          { method: "DELETE" }
        );
      } catch (e) {
        console.error("Sync clear failed:", e);
      }
    },
    [deviceId]
  );

  // Load from server on mount (fetch per-word positions for cross-device sync)
  // Uses allDevices=true on initial load to get latest state across all devices
  useEffect(() => {
    if (!deviceId) return;
    let cancelled = false;

    // Don't block the queue forever if the state request is slow/unreachable.
    // The timeout only flips `synced`; the queue itself then loads from
    // localStorage via the effect below.
    const timeout = setTimeout(() => {
      if (!cancelled) {
        syncedRef.current = true;
        setSynced(true);
      }
    }, 3000);

    async function load() {
      try {
        // On initial load, fetch latest state across ALL devices for cross-device sync
        // Subsequent writes will use the current deviceId
        // The limit mirrors the queue fetch below (limit: "50"): the API only
        // returns positions for words that can appear in the current queue.
        const [reviewRes, newRes] = await Promise.all([
          fetch(`/api/review-state?mode=review&allDevices=true&limit=50`),
          fetch(`/api/review-state?mode=new&allDevices=true&limit=50`),
        ]);

        if (cancelled) return;

        if (reviewRes.ok) {
          const reviewData = await reviewRes.json();
          const localReview = readPositionState("review");
          const merged = mergeServerState("review", reviewData, localReview);
          writePositionState("review", merged);
        }
        if (newRes.ok) {
          const newData = await newRes.json();
          const localNew = readPositionState("new");
          const merged = mergeServerState("new", newData, localNew);
          writePositionState("new", merged);
        }

        // The 3s fallback may already have let the queue load from an empty
        // localStorage (slow state fetch under load). Re-fetch once so the
        // late-arriving state can still restore the session.
        if (syncedRef.current && !restoredRef.current) {
          setSyncEpoch((epoch) => epoch + 1);
        }
      } catch (e) {
        console.error("Sync load failed:", e);
      } finally {
        clearTimeout(timeout);
        if (!cancelled) {
          syncedRef.current = true;
          setSynced(true); // Proceed with localStorage only
        }
      }
    }

    load();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [deviceId]);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    try {
      // Authentication is enforced by app/(app)/layout.tsx; if the session
      // expired while the page was open the API answers 401 and we stop here
      // instead of making a second /api/auth/me round trip first.
      // The queue always comes from the mode endpoint so it only contains
      // words that are actually due (`review`) or never reviewed (`new`).
      // Saved positions are applied afterwards, purely to restore ordering.
      const facade = dataRef.current;
      const [reviewsData, statsData] = await Promise.all([
        mode === "review" ? facade.getDueReviews(50) : facade.getNewWords(50),
        facade.getStats(),
      ]);

      // Auto-switch to new words mode if no due reviews but there are new words
      if (mode === "review" && statsData.due === 0 && statsData.newWords > 0) {
        sessionLoadedRef.current = true;
        setMode("new");
        return;
      }

      // Try to restore queue ordering from saved positions (server-synced)
      setStats(statsData);

      // Session backlog (see sessionTotal): words already done in this session
      // plus the live remaining count from stats, which — unlike the queue
      // fetch — is not capped at 50.
      const remainingLive =
        mode === "review" ? Number(statsData.due) : Number(statsData.newWords);

      const savedState = readPositionState(mode);
      let restored = false;
      let doneSoFar = 0;

      if (savedState && Object.keys(savedState.positions).length > 0) {
        if (isSessionStateStale(savedState)) {
          // A new local day is a new session: yesterday's reviewedCount would
          // only produce phantom totals, so drop it everywhere.
          clearSavedPosition(mode);
          clearPositionState(mode);
          void clearServerState(mode);
        } else {
          restored = initializeQueueFromPositions(reviewsData, savedState);
          if (restored) doneSoFar = Math.max(0, savedState.reviewedCount ?? 0);
        }
      }

      if (!restored) {
        // No synced state - use API order and try legacy restore
        setReviews(reviewsData);

        // Initialize positions from API order for future sync
        const initialPositions: Record<number, number> = {};
        reviewsData.forEach((r: Review, idx: number) => {
          initialPositions[r.wordId] = idx;
        });
        writePositionState(mode, {
          positions: initialPositions,
          currentIndex: 0,
          reviewedCount: 0,
          updatedAt: new Date().toISOString()
        });

        const saved = readSavedPosition(mode);
        const savedIndex = saved
          ? reviewsData.findIndex((review: Review) => review.wordId === saved.wordId)
          : -1;
        const restoredOffset =
          saved && savedIndex >= 0 ? Math.max(0, saved.position - savedIndex - 1) : 0;

        setCurrentIndex(saved && savedIndex >= 0 ? savedIndex : 0);
        setReviewedBeforeBatch(restoredOffset);
        doneSoFar = restoredOffset + (saved && savedIndex >= 0 ? savedIndex : 0);
      }

      setSessionTotal(doneSoFar + remainingLive);
      restoredRef.current = restored;
      sessionLoadedRef.current = true;

      setShowAnswer(false);
      setSessionComplete(reviewsData.length === 0);
      setLoadedMode(mode);

      if (reviewsData.length === 0) {
        setReviewedBeforeBatch(0);
        clearSavedPosition(mode);
        clearPositionState(mode);
        void clearServerState(mode);
      }
    } catch (error) {
      console.error("Failed to fetch reviews:", error);
    } finally {
      setLoading(false);
    }
  }, [mode, initializeQueueFromPositions, clearServerState]);

  // Load the queue once the initial sync has settled, then only again when the
  // mode actually changes. The previous polling loop could call fetchReviews
  // from its 3s timeout path *and* again when `synced` flipped to true, which
  // double-fetched /api/reviews on a slow sync.
  useEffect(() => {
    if (!synced) return;

    let cancelled = false;
    async function run() {
      if (cancelled) return;
      await fetchReviews();
    }
    void run();

    return () => {
      cancelled = true;
    };
  }, [mode, synced, syncEpoch, fetchReviews]);

  // The local DB publishes its handle some time after mount, so getData()
  // swaps facades mid-session. Re-fetch on that swap only while no session
  // has loaded yet: it is the rescue path for an offline cold start (the
  // remote queue fetch failed; the local DB holds the data). Once cards are
  // showing, the swap must not rebuild the queue — the position state it
  // would restore from is still inside its debounce window, so the session
  // would visibly reset and the pending server save would be clobbered.
  const prevDataRef = useRef(data);
  useEffect(() => {
    if (prevDataRef.current === data) return;
    prevDataRef.current = data;
    if (!synced || sessionLoadedRef.current) return;
    void fetchReviews();
  }, [data, synced, fetchReviews]);

  // Same rescue path for a pull that lands after the queue loaded empty: the
  // background sync merges server data into the local file (dataVersion
  // bumps) and the queue re-fetches — but only while no session has started,
  // so an active session is never rebuilt.
  const prevDataVersionRef = useRef(dataVersion);
  useEffect(() => {
    if (prevDataVersionRef.current === dataVersion) return;
    prevDataVersionRef.current = dataVersion;
    if (!synced || sessionLoadedRef.current) return;
    void fetchReviews();
  }, [dataVersion, synced, fetchReviews]);

  // Save position to legacy localStorage (for backward compat)
  useEffect(() => {
    if (loading || sessionComplete || loadedMode !== mode) return;

    const review = reviews[currentIndex];
    if (!review) return;

    writeSavedPosition(mode, {
      wordId: review.wordId,
      position: reviewedBeforeBatch + currentIndex + 1,
    });
  }, [loading, sessionComplete, loadedMode, mode, reviews, currentIndex, reviewedBeforeBatch]);

  // Save per-word positions to localStorage (debounced) and sync to server.
  // Only the current queue is stored, and positions are rebased to 0..n-1, so
  // the synced payload stays bounded by the queue size instead of growing with
  // every word the user has ever seen.
  const savePositionState = useCallback(() => {
    const positions: Record<number, number> = {};
    reviews.forEach((review, idx) => {
      positions[review.wordId] = idx;
    });

    // Words already rated in this session drop out of the API queue, so resume
    // position is tracked by the reviewed count, not by an array index.
    const reviewedCount = reviewedBeforeBatch + currentIndex;

    const state: PositionState = {
      positions,
      currentIndex: 0,
      reviewedCount,
      updatedAt: new Date().toISOString(),
    };

    // Debounced localStorage write
    const existing = localStorageDebounceRef.current[mode];
    if (existing) clearTimeout(existing);
    const timeout = setTimeout(() => {
      writePositionState(mode, state);
    }, LOCAL_STORAGE_DEBOUNCE_MS);
    localStorageDebounceRef.current[mode] = timeout;

    // Server sync (already debounced via savePositionsToServer)
    // Pass current meta directly to avoid race condition with localStorage debounce
    savePositionsToServer(mode, positions, 0, reviewedCount);
  }, [mode, reviews, currentIndex, reviewedBeforeBatch, savePositionsToServer]);

  // Save when currentIndex changes (debounced via savePositionsToServer)
  useEffect(() => {
    if (loading || sessionComplete || !synced) return;
    savePositionState();
  }, [currentIndex, reviewedBeforeBatch, reviews, loading, sessionComplete, synced, savePositionState]);

  const handleRate = useCallback(async (rating: Rating) => {
    const currentReview = reviews[currentIndex];
    if (!currentReview || pendingRating) return;

    setPendingRating(rating);

    try {
      await data.submitReview({
        wordId: currentReview.wordId,
        uuid: currentReview.uuid,
        rating,
      });

      // Update stats
      setStats((prev: Stats) => {
        const next = { ...prev };
        if (mode === "review") {
          next.due = Math.max(0, (next.due || 0) - 1);
        } else {
          next.newWords = Math.max(0, (next.newWords || 0) - 1);
        }
        return next;
      });

      if (currentIndex < reviews.length - 1) {
        setCurrentIndex(currentIndex + 1);
        setShowAnswer(false);
      } else {
        setSessionComplete(true);
        setReviewedBeforeBatch(0);
        clearSavedPosition(mode);
        clearPositionState(mode);
        void clearServerState(mode);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        alert("Please log in to submit reviews.");
        return;
      }
      console.error("Review submission error:", error);
      alert("Failed to submit review. Please try again.");
    } finally {
      setPendingRating(null);
    }
  }, [reviews, currentIndex, pendingRating, mode, clearServerState, data]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === " ") {
        event.preventDefault();
        setShowAnswer((prev) => !prev);
        return;
      }
      if (!showAnswer) return;
      const ratingMap: Record<string, Rating> = {
        1: "again",
        2: "hard",
        3: "good",
        4: "easy",
      };
      const rating = ratingMap[event.key];
      if (rating) {
        handleRate(rating);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleRate, showAnswer]);

  const formatInterval = (interval: number) => {
    // FSRS previews are fractional days; sub-day intervals read as hours.
    if (interval < 1) {
      const hours = Math.max(1, Math.round(interval * 24));
      return `${hours} hour${hours === 1 ? "" : "s"}`;
    }
    if (interval < 7) {
      // Date arithmetic yields 1.999996875 for a 2-day interval; round to 1 dp.
      const days = Math.round(interval * 10) / 10;
      return `${days.toFixed(1)} ${days === 1 ? "day" : "days"}`;
    }
    if (interval < 30) {
      const weeks = Math.round(interval / 7);
      return `${weeks} week${weeks === 1 ? "" : "s"}`;
    }
    if (interval < 365) {
      const months = Math.round(interval / 30);
      return `${months} month${months === 1 ? "" : "s"}`;
    }
    const years = Math.round(interval / 365);
    return `${years} year${years === 1 ? "" : "s"}`;
  };

  const handleCardToggle = (event: MouseEvent<HTMLDivElement>) => {
    if (!window.matchMedia("(max-width: 767px)").matches || pendingRating) return;
    if (!(event.target instanceof HTMLElement)) return;
    if (event.target.closest("button, audio, a, input, select, textarea")) return;
    setShowAnswer((prev) => !prev);
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      </div>
    );
  }

  if (sessionComplete || reviews.length === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-12">
        <Card variant="outlined">
          <CardContent className="py-12">
            <svg className="mx-auto h-16 w-16 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <h2 className="mt-4 text-2xl font-bold text-gray-900 dark:text-white">Session Complete!</h2>
            <p className="mt-2 text-gray-600 dark:text-gray-400">
              {reviews.length === 0
                ? mode === "new"
                  ? "No new words to learn. All words have been reviewed!"
                  : "No words due for review right now. Come back later!"
                : `You reviewed ${totalReviews} word${totalReviews > 1 ? "s" : ""}.`}
            </p>
            <div className="mt-6 flex gap-4 justify-center">
              <Button onClick={() => setMode(mode === "review" ? "new" : "review")} variant="outline">
                Switch to {mode === "review" ? "New Words" : "Review"}
              </Button>
              <Button onClick={fetchReviews} variant="outline">
                Check Again
              </Button>
              <Button onClick={() => router.push("/dictionary")}>
                Look Up New Words
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentReview = reviews[currentIndex];
  if (!currentReview) {
    return (
      <div className="max-w-2xl mx-auto text-center py-12">
        <Card variant="outlined">
          <CardContent className="py-12">
            <h2 className="mt-4 text-2xl font-bold text-gray-900 dark:text-white">No words to review</h2>
          </CardContent>
        </Card>
      </div>
    );
  }

  const currentPosition = reviewedBeforeBatch + currentIndex + 1;
  const progress = reviews.length > 0 ? ((currentIndex + 1) / reviews.length) * 100 : 0;
  // SM-2 gets a local instant preview; FSRS never falls back to the frozen
  // SM-2 math — its buttons show a placeholder until the preview arrives.
  const nextIntervals =
    intervalsByWord.get(currentReview.wordId) ??
    (algorithm === "sm2" ? getNextIntervals(currentReview) : null);

  // In FSRS mode the SM-2 columns (interval/repetitions/ease_factor) are
  // frozen by the API — live state lives in fsrsState (fsrs_reps,
  // stability, difficulty). Derive the card stats line from there, falling
  // back to the SM-2 columns while a migrated word has no FSRS rows yet.
  const fsrsState = algorithm === "fsrs" ? currentReview.fsrsState ?? null : null;
  const repetitionCount = fsrsState ? fsrsState.reps : currentReview.repetitions;
  const lastIntervalDays = fsrsState?.lastReview
    ? (new Date(fsrsState.due).getTime() - new Date(fsrsState.lastReview).getTime()) / DAY_MS
    : currentReview.interval;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between text-sm text-gray-500 dark:text-gray-400 mb-2">
        <span>Card {currentIndex + 1} of {reviews.length}</span>
        <span>{Math.round(progress)}%</span>
        <span className="text-blue-600 dark:text-blue-400 font-medium">{mode === "review" ? "Review" : "New Words"}</span>
      </div>
      <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
        <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>

      <div className="grid grid-cols-3 gap-4 text-center">
        <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
          <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{stats.due}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">Due Now</p>
        </div>
        <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
          <p className="text-2xl font-bold text-green-600 dark:text-green-400">{stats.total}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">Total Saved</p>
        </div>
        <div className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{stats.newWords}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">New Words</p>
        </div>
      </div>

      <Card variant="elevated">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {mode === "review" ? "Review" : "New Word"} {currentPosition} of {sessionBacklog}
            </span>
            {currentReview?.word?.phonetic && (
              <span className="text-gray-500 dark:text-gray-400 text-sm">
                {formatPhonetic(currentReview.word.phonetic)}
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent
          className="pt-0 touch-manipulation cursor-pointer md:cursor-default"
          onClick={handleCardToggle}
        >
          <div className="text-center">
            <div className="relative inline-block px-12 text-center">
              <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-2">
                {currentReview?.word?.word || "Word"}
              </h1>
              {currentReview?.word?.word && (
                <Link
                  href={`/dictionary?word=${encodeURIComponent(currentReview.word.word)}`}
                  aria-label={`Look up ${currentReview.word.word} in the dictionary`}
                  className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-blue-400"
                >
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                </Link>
              )}
            </div>
            {currentReview?.word?.audioUrl && (
              <audio controls src={currentReview?.word?.audioUrl} className="mb-4" />
            )}

            {!showAnswer ? (<div>
              <Button
                onClick={() => setShowAnswer(true)}
                size="lg"
                className="w-full max-w-xs"
                variant="primary"
              >
                Show Answer
              </Button></div>
            ) : (
              <div className="space-y-4">
                <div className="text-2xl text-blue-600 dark:text-blue-400 font-medium">
                  {currentReview?.word?.translation || "No translation"}
                </div>

                {currentReview?.word?.definitions.length > 0 && (
                  <div className="text-left text-sm text-gray-600 dark:text-gray-300 space-y-2">
                    {currentReview?.word?.definitions.slice(0, 3).map((def: DictionaryDefinition, i: number) => (
                      <div key={i} className="space-y-1 pl-3 border-l-2 border-gray-200 dark:border-gray-700">
                        <div className="flex items-baseline gap-2">
                          {def.partOfSpeech && (
                            <span className="text-xs text-gray-500 dark:text-gray-400 font-medium capitalize">
                              {def.partOfSpeech}
                            </span>
                          )}
                          <p className="text-gray-700 dark:text-gray-300">{def.definition}</p>
                        </div>
                        {def.examples.length > 0 && (
                          <div className="text-left text-sm text-gray-500 dark:text-gray-400 italic space-y-1 pl-2">
                            {def.examples.slice(0, 2).map((ex: string, exIdx: number) => (
                              <p key={exIdx} className="text-gray-600 dark:text-gray-300">
                                {`"${ex}"`}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-4">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                    Last interval: <span className="font-medium">{formatInterval(lastIntervalDays)}</span>
                    {repetitionCount > 0 && (
                      <>
                        {" "}• Repetition #{repetitionCount}
                        {fsrsState
                          ? ` • D: ${fsrsState.difficulty.toFixed(1)} • S: ${fsrsState.stability.toFixed(1)}`
                          : ` • EF: ${currentReview.easeFactor.toFixed(2)}`}
                      </>
                    )}
                  </p>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(["again", "hard", "good", "easy"] as Rating[]).map((rating) => (
                      <Button
                        key={rating}
                        onClick={() => handleRate(rating)}
                        variant="primary"
                        aria-label={
                          nextIntervals
                            ? `${RATING_CONFIG[rating].label} - next review in ${formatInterval(nextIntervals[rating])}`
                            : RATING_CONFIG[rating].label
                        }
                        className={`${RATING_CONFIG[rating].color} relative overflow-hidden text-white py-2 text-sm flex-col gap-0.5`}
                        disabled={pendingRating !== null}
                      >
                        <span className={pendingRating === rating ? "invisible" : ""}>
                          {RATING_CONFIG[rating].label}
                        </span>
                        <span
                          className={`text-[11px] font-normal opacity-80 ${
                            pendingRating === rating ? "invisible" : ""
                          }`}
                        >
                          {nextIntervals ? formatInterval(nextIntervals[rating]) : "…"}
                        </span>
                        {pendingRating === rating && (
                          <svg
                            className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-spin"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                        )}
                      </Button>
                    ))}
                  </div>

                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                    {RATING_CONFIG.again.description} → {RATING_CONFIG.easy.description}
                  </p>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="hidden md:block text-center text-xs text-gray-400 dark:text-gray-500">
        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">Space</kbd> Show Answer &nbsp;
        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">1</kbd> Again &nbsp;
        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">2</kbd> Hard &nbsp;
        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">3</kbd> Good &nbsp;
        <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-800 rounded border border-gray-200 dark:border-gray-700">4</kbd> Easy
      </div>
    </div>
  );
}